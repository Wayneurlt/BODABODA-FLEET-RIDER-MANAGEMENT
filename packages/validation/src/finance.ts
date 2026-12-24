import { z } from 'zod';
import {
  ADJUSTMENT_TYPES,
  OBLIGATION_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  REMITTANCE_FREQUENCIES,
} from '@endeshapay/shared';
import { dateOnly, dateRange, id, optionalText, pagination, positiveMoney, reason, reference, timeOfDay, weekday } from './common';

// ── Remittance schedules ────────────────────────────────

export const createScheduleSchema = z
  .object({
    frequency: z.enum(REMITTANCE_FREQUENCIES),
    amount: positiveMoney,
    restDays: z.array(weekday).max(6, 'A rider must work at least one day a week').default([]),
    weeklyDueDay: weekday.optional().nullable(),
    customIntervalDays: z.coerce.number().int().min(1).max(31).optional().nullable(),
    dueTime: timeOfDay.default('21:00'),
    effectiveFrom: dateOnly,
    notes: optionalText(500),
  })
  .superRefine((v, ctx) => {
    if (v.frequency === 'WEEKLY' && (v.weeklyDueDay === null || v.weeklyDueDay === undefined)) {
      ctx.addIssue({ code: 'custom', message: 'Choose the day the weekly payment is due', path: ['weeklyDueDay'] });
    }
    if (v.frequency === 'CUSTOM' && !v.customIntervalDays) {
      ctx.addIssue({ code: 'custom', message: 'Enter how many days each period lasts', path: ['customIntervalDays'] });
    }
    if (new Set(v.restDays).size !== v.restDays.length) {
      ctx.addIssue({ code: 'custom', message: 'Rest days contain duplicates', path: ['restDays'] });
    }
  });

export const adjustmentSchema = z.object({
  type: z.enum(ADJUSTMENT_TYPES).exclude(['REVERSAL']),
  amount: positiveMoney, // sign is derived from type
  reason: reason(),
});

export const obligationListQuery = pagination.extend({
  date: dateOnly.optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  riderId: id.optional(),
  status: z.enum(OBLIGATION_STATUSES).optional(),
});

/** One calendar month, e.g. 2026-12. Defaults to the current month. */
export const calendarQuery = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM').optional() });

// ── Payments ────────────────────────────────────────────

const paymentCore = {
  amount: positiveMoney,
  method: z.enum(PAYMENT_METHODS),
  transactionReference: reference,
  note: optionalText(300),
  paidOn: dateOnly.optional(),
};

const mpesaNeedsReference = (v: { method: string; transactionReference: string | null }) =>
  v.method !== 'MPESA' || !v.transactionReference || /^[A-Z0-9]{8,12}$/.test(v.transactionReference);

/** Rider declares money already sent. */
export const declarePaymentSchema = z.object(paymentCore).refine(mpesaNeedsReference, {
  message: 'M-Pesa codes are 10 letters and numbers, e.g. SGK7H2LQ4P',
  path: ['transactionReference'],
});

/** Owner records money received directly (created APPROVED). */
export const recordPaymentSchema = z
  .object({ ...paymentCore, riderId: id })
  .refine(mpesaNeedsReference, {
    message: 'M-Pesa codes are 10 letters and numbers, e.g. SGK7H2LQ4P',
    path: ['transactionReference'],
  });

export const approvePaymentSchema = z.object({ note: optionalText(300) });
export const rejectPaymentSchema = z.object({ reason: reason('Rejection reason') });
export const reversePaymentSchema = z.object({ reason: reason('Reversal reason') });
export const disputePaymentSchema = z.object({ reason: reason('Dispute reason') });
export const upholdRejectionSchema = z.object({ resolution: reason('Resolution') });
export const bulkApproveSchema = z.object({ ids: z.array(id).min(1).max(100) });

export const paymentListQuery = pagination.extend({
  status: z.enum(PAYMENT_STATUSES).optional(),
  riderId: id.optional(),
  motorbikeId: id.optional(),
  method: z.enum(PAYMENT_METHODS).optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
});

export const reportQuery = dateRange.and(
  z.object({
    riderId: id.optional(),
    motorbikeId: id.optional(),
    branchId: id.optional(),
    status: z.enum(PAYMENT_STATUSES).optional(),
    groupBy: z.enum(['day', 'week', 'month', 'category', 'motorbike']).optional(),
    format: z.enum(['json', 'csv', 'pdf']).default('json'),
  }),
);

export type CreateScheduleInput = z.input<typeof createScheduleSchema>;
export type DeclarePaymentInput = z.input<typeof declarePaymentSchema>;
export type RecordPaymentInput = z.input<typeof recordPaymentSchema>;
