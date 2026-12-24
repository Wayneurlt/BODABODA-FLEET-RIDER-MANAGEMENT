import { addDays, dayOfWeek, zonedDateTimeToInstant } from '@endeshapay/shared';
import { bootApp, declare, registerOwner, riderWithSchedule, TZ, type Owner, type TestApp } from './helpers';

type Day = { date: string; state: string; percent: number; due: string; paid: string; pending: string; offReason: string | null };

describe('payment calendar', () => {
  let t: TestApp;
  let owner: Owner;
  beforeAll(async () => {
    t = await bootApp();
    owner = await registerOwner(t, 'Calendar Fleet');
  });
  afterEach(() => t.clock.set(zonedDateTimeToInstant(t.today, '08:00', TZ)));
  afterAll(() => t.close());

  const dayOf = (body: { days: Day[] }, date: string) => body.days.find((d) => d.date === date)!;

  it('fills days by what the boss confirmed: partial with a percentage, then paid; waiting money never counts', async () => {
    const r = await riderWithSchedule(t, owner, { amount: '500.00' });
    const month = t.today.slice(0, 7);

    const p1 = await declare(r, '300');
    let cal = (await r.me.get(`/me/calendar?month=${month}`).expect(200)).body;
    expect(cal).toMatchObject({ month, today: t.today, hasTarget: true });
    expect(dayOf(cal, t.today)).toMatchObject({ state: 'pending', percent: 0, due: '500.00', paid: '0.00', pending: '300.00' });

    await owner.post(`/org/payments/${p1.id}/approve`, {}).expect(200);
    cal = (await r.me.get(`/me/calendar?month=${month}`).expect(200)).body;
    expect(dayOf(cal, t.today)).toMatchObject({ state: 'partial', percent: 60, paid: '300.00', pending: '0.00' });

    const p2 = await declare(r, '200');
    await owner.post(`/org/payments/${p2.id}/approve`, {}).expect(200);
    cal = (await owner.get(`/org/riders/${r.riderId}/calendar?month=${month}`).expect(200)).body;
    expect(dayOf(cal, t.today)).toMatchObject({ state: 'paid', percent: 100, paid: '500.00' });
    expect(cal.summary).toMatchObject({ daysPaid: 1, collected: '500.00' });
    expect(cal.days).toHaveLength(Number(new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate()));
  });

  it('a past day with nothing sent is missed; rest days are off; future working days are upcoming', async () => {
    const tomorrow = addDays(t.today, 1);
    const rest = dayOfWeek(addDays(t.today, 2));
    const r = await riderWithSchedule(t, owner, { amount: '400.00', restDays: [rest] });

    // Two days later, tomorrow's deadline has passed with nothing sent.
    t.clock.set(zonedDateTimeToInstant(addDays(t.today, 3), '08:00', TZ));
    const months = [...new Set([t.today, tomorrow, addDays(t.today, 2), addDays(t.today, 10)].map((d) => d.slice(0, 7)))];
    const days = new Map<string, Day>();
    for (const m of months) for (const d of (await r.me.get(`/me/calendar?month=${m}`).expect(200)).body.days as Day[]) days.set(d.date, d);

    expect(days.get(tomorrow)).toMatchObject({ state: 'missed', due: '400.00', percent: 0 });
    expect(days.get(addDays(t.today, 2))).toMatchObject({ state: 'off', offReason: 'rest' });
    const future = [...days.values()].find((d) => d.date > addDays(t.today, 3) && dayOfWeek(d.date) !== rest);
    if (future) expect(future).toMatchObject({ state: 'upcoming', due: '400.00' });
    const before = [...days.values()].find((d) => d.date < t.today);
    if (before) expect(before.state).toBe('none');
  });

  it('rejects a bad month and hides other riders', async () => {
    const r = await riderWithSchedule(t, owner);
    await r.me.get('/me/calendar?month=2026-13').expect(400);
    const other = await registerOwner(t, 'Other Fleet');
    await other.get(`/org/riders/${r.riderId}/calendar`).expect(404);
  });
});
