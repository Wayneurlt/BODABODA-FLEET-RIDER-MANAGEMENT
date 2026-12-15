/** Mapping helpers from Prisma rows to the wire contracts in @bodamanager/shared/api-types. */
import { dateOnlyToDate, dateToDateOnly, fromCents, toCents, type DateOnly } from '@bodamanager/shared';
import type { MotorbikeRef, Paginated, RiderRef } from '@bodamanager/shared';

type DecimalLike = { toString(): string } | string | number;

/** Decimal → canonical "1500.00". */
export const money = (d: DecimalLike): string => fromCents(toCents(d));
export const moneyOrNull = (d: DecimalLike | null | undefined): string | null => (d === null || d === undefined ? null : money(d));
export const cents = (d: DecimalLike | null | undefined): number => (d === null || d === undefined ? 0 : toCents(d));

export const dateOnly = (d: Date): DateOnly => dateToDateOnly(d);
export const dateOnlyOrNull = (d: Date | null | undefined): DateOnly | null => (d ? dateToDateOnly(d) : null);
export const toDbDate = (d: DateOnly): Date => dateOnlyToDate(d);
export const toDbDateOrNull = (d: DateOnly | null | undefined): Date | null => (d ? dateOnlyToDate(d) : null);
export const iso = (d: Date): string => d.toISOString();
export const isoOrNull = (d: Date | null | undefined): string | null => (d ? d.toISOString() : null);

export const riderRef = (r: { id: string; fullName: string; riderCode: string }): RiderRef => ({
  id: r.id,
  fullName: r.fullName,
  riderCode: r.riderCode,
  photoUrl: null,
});

export const motorbikeRef = (m: { id: string; registrationNumber: string; make: string; model: string }): MotorbikeRef => ({
  id: m.id,
  registrationNumber: m.registrationNumber,
  make: m.make,
  model: m.model,
});

export const motorbikeRefOrNull = (m: Parameters<typeof motorbikeRef>[0] | null | undefined): MotorbikeRef | null =>
  m ? motorbikeRef(m) : null;

export const RIDER_REF_SELECT = { id: true, fullName: true, riderCode: true } as const;
export const MOTORBIKE_REF_SELECT = { id: true, registrationNumber: true, make: true, model: true } as const;

export function pageArgs(q: { page: number; pageSize: number }): { skip: number; take: number } {
  return { skip: (q.page - 1) * q.pageSize, take: q.pageSize };
}

export function paged<T>(data: T[], total: number, q: { page: number; pageSize: number }): Paginated<T> {
  return { data, meta: { page: q.page, pageSize: q.pageSize, total } };
}

/** Parse "field:dir" against a whitelist into a Prisma orderBy. */
export function orderBy(sort: string | undefined, allowed: string[], fallback: Record<string, 'asc' | 'desc'>): Record<string, 'asc' | 'desc'> {
  if (!sort) return fallback;
  const [field, dir] = sort.split(':');
  if (!field || !allowed.includes(field)) return fallback;
  return { [field]: dir === 'asc' ? 'asc' : 'desc' };
}

/** JSON-safe snapshot of a row for audit before/after (Decimals → strings, Dates → ISO). */
export function snapshot<T>(value: T): unknown {
  if (value === null || value === undefined) return null;
  return JSON.parse(JSON.stringify(value));
}

export function rate(numerator: number, denominator: number): number | null {
  return denominator > 0 ? Math.round((numerator / denominator) * 1000) / 1000 : null;
}
