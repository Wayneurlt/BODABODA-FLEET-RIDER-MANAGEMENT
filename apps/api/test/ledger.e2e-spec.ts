import { addDays, zonedDateTimeToInstant, type DateOnly } from '@bodamanager/shared';
import { bootApp, declare, registerOwner, riderWithSchedule, TZ, type Owner, type TestApp } from './helpers';

const dow = (d: DateOnly) => new Date(`${d}T12:00:00Z`).getUTCDay();

interface Ob {
  periodStart: string;
  periodEnd: string;
  amountDue: string;
  amountAdjusted: string;
  outstanding: string;
  status: string;
}

describe('ledger corrections', () => {
  let t: TestApp;
  let owner: Owner;
  beforeAll(async () => {
    t = await bootApp();
    owner = await registerOwner(t, 'Ledger Fleet');
  });
  afterEach(() => t.clock.set(zonedDateTimeToInstant(t.today, '08:00', TZ)));
  afterAll(() => t.close());

  const at = (d: DateOnly) => t.clock.set(zonedDateTimeToInstant(d, '08:00', TZ));
  const obligations = async (riderId: string): Promise<Ob[]> =>
    (await owner.get(`/org/obligations?riderId=${riderId}&pageSize=50`).expect(200)).body.data;

  it('a weekly target changed mid-week only charges the old target for the days it covered', async () => {
    const r = await riderWithSchedule(t, owner, { amount: '500.00' });
    const weekStart = addDays(t.today, 1);
    // Weekly KES 3,500 due on the same weekday as today: the first week is weekStart → today + 7.
    await owner
      .post(`/org/riders/${r.riderId}/schedules`, { frequency: 'WEEKLY', amount: '3500.00', weeklyDueDay: dow(t.today), effectiveFrom: weekStart })
      .expect(201);
    at(addDays(t.today, 2));
    let week = (await obligations(r.riderId)).find((o) => o.periodStart === weekStart)!;
    expect(week).toMatchObject({ periodEnd: addDays(t.today, 7), amountDue: '3500.00' });

    // Two days into the week the owner moves the rider to a daily target from tomorrow.
    const changeFrom = addDays(t.today, 3);
    await owner.post(`/org/riders/${r.riderId}/schedules`, { frequency: 'DAILY', amount: '400.00', restDays: [], effectiveFrom: changeFrom }).expect(201);

    week = (await obligations(r.riderId)).find((o) => o.periodStart === weekStart)!;
    // amountDue is never rewritten; the five days moved to the new target are credited back.
    expect(week).toMatchObject({ periodEnd: addDays(t.today, 2), amountDue: '3500.00', amountAdjusted: '-2500.00', outstanding: '1000.00' });

    const adjustments = await t.prisma.paymentAdjustment.findMany({ where: { riderId: r.riderId } });
    expect(adjustments).toHaveLength(1);
    expect(adjustments[0]).toMatchObject({ type: 'CORRECTION_CREDIT' });

    // Once the new target runs, each day is charged once, by the new schedule only.
    at(addDays(t.today, 4));
    const all = await obligations(r.riderId);
    expect(all.filter((o) => o.periodStart >= changeFrom).map((o) => [o.periodStart, o.amountDue])).toEqual(
      expect.arrayContaining([
        [changeFrom, '400.00'],
        [addDays(t.today, 4), '400.00'],
      ]),
    );
    expect(all.filter((o) => o.periodStart >= changeFrom)).toHaveLength(2);
  });

  it('returning early from sick-off makes the days after the return owed again', async () => {
    const r = await riderWithSchedule(t, owner, { amount: '500.00' });
    // Sick today through today + 3 (back on today + 4).
    const sick = await r.me.post('/me/sick-offs', { startDate: t.today, expectedReturnDate: addDays(t.today, 4), description: 'Malaria' }).expect(201);
    await owner.post(`/org/sick-offs/${sick.body.id}/approve`, {}).expect(200);

    at(addDays(t.today, 2));
    let byDay = new Map((await obligations(r.riderId)).map((o) => [o.periodStart, o]));
    expect(byDay.get(addDays(t.today, 2))).toMatchObject({ status: 'WAIVED', outstanding: '0.00' });

    // Back at work on today + 2: today and tomorrow stay waived, today + 2 is owed again.
    await owner.post(`/org/sick-offs/${sick.body.id}/record-return`, { actualReturnDate: addDays(t.today, 2) }).expect(200);
    byDay = new Map((await obligations(r.riderId)).map((o) => [o.periodStart, o]));
    expect(byDay.get(t.today)).toMatchObject({ status: 'WAIVED', outstanding: '0.00' });
    expect(byDay.get(addDays(t.today, 1))).toMatchObject({ status: 'WAIVED', outstanding: '0.00' });
    expect(byDay.get(addDays(t.today, 2))).toMatchObject({ status: 'OPEN', amountAdjusted: '500.00', outstanding: '500.00' });

    // Days not generated yet are simply charged as normal.
    at(addDays(t.today, 3));
    byDay = new Map((await obligations(r.riderId)).map((o) => [o.periodStart, o]));
    expect(byDay.get(addDays(t.today, 3))).toMatchObject({ status: 'OPEN', amountDue: '500.00', outstanding: '500.00' });

    const debits = await t.prisma.paymentAdjustment.findMany({ where: { riderId: r.riderId, type: 'CORRECTION_DEBIT' } });
    expect(debits).toHaveLength(1);
  });
  it('the outstanding report as of a past day ignores later approvals and reversals', async () => {
    const r = await riderWithSchedule(t, owner, { amount: '500.00' });
    const report = async (asOf: DateOnly) =>
      (await owner.get(`/org/reports/outstanding?from=${asOf}&to=${asOf}&riderId=${r.riderId}`).expect(200)).body;

    // Day 0: KES 500 owed. Day 1: the rider pays 1,200, which settles both days with 200 left over.
    at(addDays(t.today, 1));
    const p = await declare(r, '1200.00');
    await owner.post(`/org/payments/${p.id}/approve`, {}).expect(200);

    const past = await report(t.today);
    expect(past.rows).toHaveLength(1);
    expect(past.rows[0]).toMatchObject({ outstanding: '500.00', credit: '0.00', oldestDue: t.today });
    const now = await report(addDays(t.today, 1));
    expect(now.rows[0]).toMatchObject({ outstanding: '0.00', credit: '200.00' });

    // Reversing the payment on day 2 leaves day 1's picture as it was.
    at(addDays(t.today, 2));
    await owner.post(`/org/payments/${p.id}/reverse`, { reason: 'Customer chargeback' }).expect(200);
    expect((await report(addDays(t.today, 1))).rows[0]).toMatchObject({ outstanding: '0.00', credit: '200.00' });
    expect((await report(addDays(t.today, 2))).rows[0]).toMatchObject({ outstanding: '1500.00', credit: '0.00' });
  });
});
