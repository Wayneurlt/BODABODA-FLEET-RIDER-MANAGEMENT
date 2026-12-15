import { z } from 'zod';
import { fromCents, isDateOnly, normalisePhone, normaliseReference, toCents } from '@bodamanager/shared';

export const id = z.string().trim().min(1, 'Required').max(64);

export const requiredText = (max = 200, label = 'This field') =>
  z.string().trim().min(1, `${label} is required`).max(max, `${label} is too long`);

export const optionalText = (max = 500) =>
  z
    .string()
    .trim()
    .max(max, 'Too long')
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

/** Money accepted as "1500", "1500.50" or 1500 → canonical "1500.00". */
export const money = z
  .union([z.string().trim(), z.number()])
  .refine((v) => {
    try {
      toCents(v);
      return true;
    } catch {
      return false;
    }
  }, 'Enter a valid amount, e.g. 500 or 500.50')
  .transform((v) => fromCents(toCents(v)));

export const positiveMoney = money.refine((v) => toCents(v) > 0, 'Amount must be greater than zero');
export const nonNegativeMoney = money.refine((v) => toCents(v) >= 0, 'Amount cannot be negative');

export const dateOnly = z.string().trim().refine(isDateOnly, 'Enter a valid date (YYYY-MM-DD)');

export const isoInstant = z
  .string()
  .trim()
  .refine((v) => !Number.isNaN(Date.parse(v)), 'Enter a valid date and time');

export const phone = z
  .string()
  .trim()
  .min(1, 'Phone number is required')
  .transform((v, ctx) => {
    const n = normalisePhone(v);
    if (!n) {
      ctx.addIssue({ code: 'custom', message: 'Enter a valid phone number, e.g. 0712 345 678' });
      return z.NEVER;
    }
    return n;
  });

export const optionalPhone = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v, ctx) => {
    if (!v) return null;
    const n = normalisePhone(v);
    if (!n) {
      ctx.addIssue({ code: 'custom', message: 'Enter a valid phone number' });
      return z.NEVER;
    }
    return n;
  });

export const email = z.string().trim().toLowerCase().email('Enter a valid email address').max(254);
export const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .optional()
  .nullable()
  .transform((v) => (v ? v : null))
  .pipe(z.string().email('Enter a valid email address').max(254).nullable());

export const password = z
  .string()
  .min(8, 'Use at least 8 characters')
  .max(128, 'Use at most 128 characters')
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), 'Use at least one letter and one number');

export const reference = z
  .string()
  .max(40, 'Reference is too long')
  .optional()
  .nullable()
  .transform((v) => normaliseReference(v));

export const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time, e.g. 21:00');

export const weekday = z.number().int().min(0).max(6);

export const pagination = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  q: z.string().trim().max(100).optional(),
  sort: z.string().trim().max(64).optional(),
});

export const dateRange = z
  .object({
    from: dateOnly.optional(),
    to: dateOnly.optional(),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { message: '"From" must be before "to"', path: ['to'] });

export const reason = (label = 'Reason') => requiredText(500, label).refine((v) => v.length >= 3, `${label} must be at least 3 characters`);

export type Pagination = z.infer<typeof pagination>;
