import { addDays, zonedDateTimeToInstant, type DateOnly } from '@bodamanager/shared';
import { bootApp, registerOwner, riderWithSchedule, TZ, type Owner, type TestApp } from './helpers';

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
});
