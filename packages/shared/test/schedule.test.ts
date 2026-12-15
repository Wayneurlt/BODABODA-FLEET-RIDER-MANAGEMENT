import { describe, expect, it } from 'vitest';
import { dailyRateCents, periodAmountCents, periodLength, planPeriods, type SchedulePlanInput } from '../src/schedule';
import { orgToday, zonedDateTimeToInstant, zonedDayRange } from '../src/dates';

const daily: SchedulePlanInput = {
  frequency: 'DAILY',
  amountCents: 50_000,
  restDays: [0], // Sunday
  effectiveFrom: '2026-03-02', // Monday
};

describe('planPeriods — DAILY', () => {
  it('creates one period per working day and skips rest days', () => {
    const p = planPeriods(daily, { from: '2026-03-02', to: '2026-03-08' });
    expect(p.map((x) => x.periodStart)).toEqual([
      '2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06', '2026-03-07',
    ]); // 2026-03-08 is a Sunday
    expect(p.every((x) => x.amountCents === 50_000 && !x.waived)).toBe(true);
  });

  it('does not create periods before effectiveFrom or after effectiveTo', () => {
    const p = planPeriods({ ...daily, effectiveTo: '2026-03-03' }, { from: '2026-02-20', to: '2026-03-10' });
    expect(p.map((x) => x.periodStart)).toEqual(['2026-03-02', '2026-03-03']);
  });

  it('marks approved-leave days as waived with zero amount', () => {
    const p = planPeriods(daily, { from: '2026-03-02', to: '2026-03-04', waivedDates: new Set(['2026-03-03']) });
    expect(p[1]).toMatchObject({ periodStart: '2026-03-03', waived: true, amountCents: 0 });
    expect(p[0]!.waived).toBe(false);
  });

  it('returns nothing for an empty window', () => {
    expect(planPeriods(daily, { from: '2026-03-05', to: '2026-03-04' })).toEqual([]);
  });
});

describe('planPeriods — WEEKLY', () => {
  const weekly: SchedulePlanInput = {
    frequency: 'WEEKLY',
    amountCents: 350_000,
    restDays: [],
    weeklyDueDay: 6, // Saturday
    effectiveFrom: '2026-03-04', // Wednesday
  };

  it('pro-rates the partial first week and then charges full weeks', () => {
    const p = planPeriods(weekly, { from: '2026-03-01', to: '2026-03-14' });
    expect(p).toHaveLength(2);
    expect(p[0]).toMatchObject({ periodStart: '2026-03-04', periodEnd: '2026-03-07', dueDate: '2026-03-07', amountCents: 200_000 });
    expect(p[1]).toMatchObject({ periodStart: '2026-03-08', periodEnd: '2026-03-14', amountCents: 350_000 });
  });

  it('materialises the current week once it has started (not future weeks)', () => {
    const p = planPeriods(weekly, { from: '2026-03-01', to: '2026-03-09' });
    expect(p.map((x) => x.periodStart)).toEqual(['2026-03-04', '2026-03-08']);
  });

  it('reduces a week partially covered by leave', () => {
    const waived = new Set(['2026-03-09', '2026-03-10']);
    const p = planPeriods(weekly, { from: '2026-03-08', to: '2026-03-08', waivedDates: waived });
    expect(p[0]).toMatchObject({ amountCents: 250_000, waivedDays: 2, waived: false });
  });
});

describe('planPeriods — superseded schedule', () => {
  it('clips the last WEEKLY period to effectiveTo, pro-rated and due that day', () => {
    const ended: SchedulePlanInput = {
      frequency: 'WEEKLY',
      amountCents: 350_000,
      restDays: [],
      weeklyDueDay: 6,
      effectiveFrom: '2026-03-01',
      effectiveTo: '2026-03-10', // Tuesday
    };
    const p = planPeriods(ended, { from: '2026-03-08', to: '2026-03-20' });
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ periodStart: '2026-03-08', periodEnd: '2026-03-10', dueDate: '2026-03-10', amountCents: 150_000 });
  });

  it('clips the last CUSTOM period to effectiveTo', () => {
    const p = planPeriods(
      { frequency: 'CUSTOM', amountCents: 100_000, restDays: [], customIntervalDays: 4, effectiveFrom: '2026-03-01', effectiveTo: '2026-03-06' },
      { from: '2026-03-01', to: '2026-03-10' },
    );
    expect(p.map((x) => [x.periodStart, x.periodEnd, x.amountCents])).toEqual([
      ['2026-03-01', '2026-03-04', 100_000],
      ['2026-03-05', '2026-03-06', 50_000],
    ]);
  });
});

describe('periodAmountCents', () => {
  const weekly = { frequency: 'WEEKLY' as const, amountCents: 350_000 };

  it('matches planPeriods for a full and a partial week', () => {
    expect(periodAmountCents(weekly, '2026-03-08', '2026-03-14')).toBe(350_000);
    expect(periodAmountCents(weekly, '2026-03-08', '2026-03-10')).toBe(150_000);
  });

  it('skips waived days and returns 0 for an empty range', () => {
    expect(periodAmountCents(weekly, '2026-03-08', '2026-03-14', new Set(['2026-03-09']))).toBe(300_000);
    expect(periodAmountCents(weekly, '2026-03-10', '2026-03-09')).toBe(0);
  });

  it('counts non-waived days for DAILY', () => {
    expect(periodAmountCents({ frequency: 'DAILY', amountCents: 50_000 }, '2026-03-02', '2026-03-04', new Set(['2026-03-03']))).toBe(100_000);
  });

  it('knows period lengths', () => {
    expect(periodLength({ frequency: 'DAILY' })).toBe(1);
    expect(periodLength({ frequency: 'WEEKLY' })).toBe(7);
    expect(periodLength({ frequency: 'CUSTOM', customIntervalDays: 5 })).toBe(5);
  });
});

describe('planPeriods — CUSTOM', () => {
  it('creates a period every N days from effectiveFrom', () => {
    const p = planPeriods(
      { frequency: 'CUSTOM', amountCents: 100_000, restDays: [], customIntervalDays: 3, effectiveFrom: '2026-03-01' },
      { from: '2026-03-02', to: '2026-03-10' },
    );
    expect(p.map((x) => [x.periodStart, x.periodEnd])).toEqual([
      ['2026-03-04', '2026-03-06'],
      ['2026-03-07', '2026-03-09'],
      ['2026-03-10', '2026-03-12'],
    ]);
  });
});

describe('dailyRateCents', () => {
  it('normalises frequencies to a daily figure', () => {
    expect(dailyRateCents({ frequency: 'DAILY', amountCents: 50_000 })).toBe(50_000);
    expect(dailyRateCents({ frequency: 'WEEKLY', amountCents: 350_000 })).toBe(50_000);
    expect(dailyRateCents({ frequency: 'CUSTOM', amountCents: 90_000, customIntervalDays: 3 })).toBe(30_000);
  });
});

describe('timezone helpers (Africa/Nairobi, UTC+3)', () => {
  it('resolves "today" in the organisation timezone around midnight', () => {
    // 21:30 UTC on 1 Mar is 00:30 on 2 Mar in Nairobi
    expect(orgToday('Africa/Nairobi', new Date('2026-03-01T21:30:00Z'))).toBe('2026-03-02');
    expect(orgToday('Africa/Nairobi', new Date('2026-03-01T20:59:00Z'))).toBe('2026-03-01');
  });

  it('converts a local due time to a UTC instant', () => {
    expect(zonedDateTimeToInstant('2026-03-02', '21:00', 'Africa/Nairobi').toISOString()).toBe('2026-03-02T18:00:00.000Z');
  });

  it('computes local day boundaries', () => {
    const r = zonedDayRange('2026-03-02', 'Africa/Nairobi');
    expect(r.start.toISOString()).toBe('2026-03-01T21:00:00.000Z');
    expect(r.end.toISOString()).toBe('2026-03-02T21:00:00.000Z');
  });
});
