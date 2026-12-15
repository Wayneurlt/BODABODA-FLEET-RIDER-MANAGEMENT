/**
 * Pure remittance-period planner (rules R1–R6 in PRODUCT_REQUIREMENTS.md).
 * Given a schedule and a date window, returns the obligation periods that should exist.
 * The API's generator persists them idempotently (unique scheduleId + periodStart).
 */
import { addDays, dayOfWeek, diffDays, eachDay, maxDate, minDate, type DateOnly } from './dates';
import type { Cents } from './money';

export type Frequency = 'DAILY' | 'WEEKLY' | 'CUSTOM';

export interface SchedulePlanInput {
  frequency: Frequency;
  amountCents: Cents;
  restDays: number[]; // DAILY only
  weeklyDueDay?: number | null; // WEEKLY only, 0–6
  customIntervalDays?: number | null; // CUSTOM only
  effectiveFrom: DateOnly;
  effectiveTo?: DateOnly | null;
}

export interface PlannedPeriod {
  periodStart: DateOnly;
  periodEnd: DateOnly;
  dueDate: DateOnly;
  /** Scheduled amount after pro-rating partial periods and pre-known waivers. */
  amountCents: Cents;
  /** True when every working day in the period is waived (leave/sick-off). */
  waived: boolean;
  /** Working days in the period that were waived. */
  waivedDays: number;
}

export interface PlanOptions {
  /** Inclusive window of period starts to materialise. `to` is normally "today". */
  from: DateOnly;
  to: DateOnly;
  /** Dates fully covered by approved leave / sick-off whose policy waives remittance. */
  waivedDates?: ReadonlySet<DateOnly>;
}

export function planPeriods(schedule: SchedulePlanInput, opts: PlanOptions): PlannedPeriod[] {
  const windowFrom = maxDate(opts.from, schedule.effectiveFrom);
  const windowTo = schedule.effectiveTo ? minDate(opts.to, schedule.effectiveTo) : opts.to;
  if (windowFrom > windowTo || schedule.amountCents <= 0) return [];
  const waived = opts.waivedDates ?? new Set<DateOnly>();

  switch (schedule.frequency) {
    case 'DAILY':
      return eachDay(windowFrom, windowTo)
        .filter((d) => !schedule.restDays.includes(dayOfWeek(d)))
        .map((d) => {
          const isWaived = waived.has(d);
          return {
            periodStart: d,
            periodEnd: d,
            dueDate: d,
            amountCents: isWaived ? 0 : schedule.amountCents,
            waived: isWaived,
            waivedDays: isWaived ? 1 : 0,
          };
        });

    case 'WEEKLY': {
      const dueDay = schedule.weeklyDueDay ?? 0;
      // First due date on/after effectiveFrom.
      const offset = (dueDay - dayOfWeek(schedule.effectiveFrom) + 7) % 7;
      const periods: PlannedPeriod[] = [];
      for (let end = addDays(schedule.effectiveFrom, offset); ; end = addDays(end, 7)) {
        const start = maxDate(addDays(end, -6), schedule.effectiveFrom);
        if (start > windowTo) break;
        if (start < windowFrom) continue;
        periods.push(buildMultiDayPeriod(schedule.amountCents, start, clipToSchedule(end, schedule), 7, waived));
      }
      return periods;
    }

    case 'CUSTOM': {
      const n = Math.max(1, schedule.customIntervalDays ?? 1);
      const periods: PlannedPeriod[] = [];
      // Jump to the first period whose start is >= windowFrom.
      const skip = Math.max(0, Math.ceil(diffDays(schedule.effectiveFrom, windowFrom) / n));
      for (let start = addDays(schedule.effectiveFrom, skip * n); start <= windowTo; start = addDays(start, n)) {
        periods.push(buildMultiDayPeriod(schedule.amountCents, start, clipToSchedule(addDays(start, n - 1), schedule), n, waived));
      }
      return periods;
    }
  }
}

/**
 * A schedule that ends mid-period (it was superseded by a new target) only covers its own days:
 * the last period is shortened to end on effectiveTo, is due that day and is pro-rated.
 */
function clipToSchedule(end: DateOnly, schedule: SchedulePlanInput): DateOnly {
  return schedule.effectiveTo ? minDate(end, schedule.effectiveTo) : end;
}

/** Days in a full period of this schedule (1 for DAILY). */
export function periodLength(schedule: Pick<SchedulePlanInput, 'frequency' | 'customIntervalDays'>): number {
  return schedule.frequency === 'DAILY' ? 1 : schedule.frequency === 'WEEKLY' ? 7 : Math.max(1, schedule.customIntervalDays ?? 1);
}

/**
 * What the days [start, end] of one period should cost under this schedule, skipping waived
 * dates. Same rounding as planPeriods (whole shillings), so ledger corrections made after the
 * fact land exactly where a fresh plan would.
 */
export function periodAmountCents(
  schedule: Pick<SchedulePlanInput, 'frequency' | 'amountCents' | 'customIntervalDays'>,
  start: DateOnly,
  end: DateOnly,
  waived: ReadonlySet<DateOnly> = new Set(),
): Cents {
  if (end < start) return 0;
  if (schedule.frequency === 'DAILY') return eachDay(start, end).filter((d) => !waived.has(d)).length * schedule.amountCents;
  return buildMultiDayPeriod(schedule.amountCents, start, end, periodLength(schedule), waived).amountCents;
}

function buildMultiDayPeriod(
  fullAmount: Cents,
  start: DateOnly,
  end: DateOnly,
  fullLength: number,
  waived: ReadonlySet<DateOnly>,
): PlannedPeriod {
  const days = eachDay(start, end);
  const waivedDays = days.filter((d) => waived.has(d)).length;
  const payableDays = days.length - waivedDays;
  // Pro-rate partial first periods and partially waived periods; round to whole shillings.
  const amount = payableDays === fullLength
    ? fullAmount
    : Math.round((fullAmount * payableDays) / fullLength / 100) * 100;
  return {
    periodStart: start,
    periodEnd: end,
    dueDate: end,
    amountCents: amount,
    waived: payableDays === 0,
    waivedDays,
  };
}

/** Daily-equivalent rate, used for declaration limits and suggestions. */
export function dailyRateCents(schedule: Pick<SchedulePlanInput, 'frequency' | 'amountCents' | 'customIntervalDays'>): Cents {
  switch (schedule.frequency) {
    case 'DAILY':
      return schedule.amountCents;
    case 'WEEKLY':
      return Math.round(schedule.amountCents / 7);
    case 'CUSTOM':
      return Math.round(schedule.amountCents / Math.max(1, schedule.customIntervalDays ?? 1));
  }
}
