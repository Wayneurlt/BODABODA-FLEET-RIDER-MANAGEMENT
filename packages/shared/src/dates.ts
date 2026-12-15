/**
 * Business-date helpers. A "business date" is a plain calendar date string (YYYY-MM-DD)
 * interpreted in the organisation's timezone. Postgres `date` columns map to JS Dates at
 * UTC midnight, so conversion is lossless via `dateOnlyToDate` / `dateToDateOnly`.
 */

export type DateOnly = string; // YYYY-MM-DD

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isDateOnly(value: unknown): value is DateOnly {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value);
}

/** The calendar date "now" in a given IANA timezone. */
export function orgToday(timezone: string, now: Date = new Date()): DateOnly {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Business date of an instant, in a timezone. */
export function instantToDateOnly(instant: Date, timezone: string): DateOnly {
  return orgToday(timezone, instant);
}

export function dateOnlyToDate(value: DateOnly): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

export function dateToDateOnly(value: Date): DateOnly {
  return value.toISOString().slice(0, 10);
}

export function addDays(value: DateOnly, days: number): DateOnly {
  const d = dateOnlyToDate(value);
  d.setUTCDate(d.getUTCDate() + days);
  return dateToDateOnly(d);
}

/** 0 = Sunday … 6 = Saturday */
export function dayOfWeek(value: DateOnly): number {
  return dateOnlyToDate(value).getUTCDay();
}

/** Whole days from a to b (b − a). */
export function diffDays(a: DateOnly, b: DateOnly): number {
  return Math.round((dateOnlyToDate(b).getTime() - dateOnlyToDate(a).getTime()) / 86_400_000);
}

/** Inclusive list of dates from `from` to `to`. */
export function eachDay(from: DateOnly, to: DateOnly): DateOnly[] {
  const out: DateOnly[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export function maxDate(a: DateOnly, b: DateOnly): DateOnly {
  return a > b ? a : b;
}

export function minDate(a: DateOnly, b: DateOnly): DateOnly {
  return a < b ? a : b;
}

/** Monday-based start of week. */
export function startOfWeek(value: DateOnly): DateOnly {
  const dow = dayOfWeek(value);
  return addDays(value, dow === 0 ? -6 : 1 - dow);
}

export function startOfMonth(value: DateOnly): DateOnly {
  return `${value.slice(0, 7)}-01`;
}

export function endOfMonth(value: DateOnly): DateOnly {
  const [y, m] = value.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${value.slice(0, 7)}-${String(last).padStart(2, '0')}`;
}

/**
 * Offset in minutes of `timezone` from UTC at `instant` (e.g. Africa/Nairobi → +180).
 */
export function timezoneOffsetMinutes(timezone: string, instant: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((asUtc - Math.floor(instant.getTime() / 1000) * 1000) / 60_000);
}

/** The UTC instant for a local wall-clock time (HH:mm) on a business date in a timezone. */
export function zonedDateTimeToInstant(date: DateOnly, time: string, timezone: string): Date {
  const [hh, mm] = time.split(':').map(Number) as [number, number];
  const naiveUtc = Date.UTC(
    Number(date.slice(0, 4)),
    Number(date.slice(5, 7)) - 1,
    Number(date.slice(8, 10)),
    hh,
    mm,
  );
  // Two-pass to handle DST transitions correctly.
  const offset1 = timezoneOffsetMinutes(timezone, new Date(naiveUtc));
  const guess = naiveUtc - offset1 * 60_000;
  const offset2 = timezoneOffsetMinutes(timezone, new Date(guess));
  return new Date(naiveUtc - offset2 * 60_000);
}

/** UTC instants bounding a business day in a timezone: [start, end). */
export function zonedDayRange(date: DateOnly, timezone: string): { start: Date; end: Date } {
  return {
    start: zonedDateTimeToInstant(date, '00:00', timezone),
    end: zonedDateTimeToInstant(addDays(date, 1), '00:00', timezone),
  };
}
