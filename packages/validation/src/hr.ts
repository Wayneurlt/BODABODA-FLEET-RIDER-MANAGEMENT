import { z } from 'zod';
import {
  ATTENDANCE_STATUSES,
  EXPENSE_CATEGORIES,
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES,
  INCIDENT_TYPES,
  LEAVE_STATUSES,
  MAINTENANCE_STATUSES,
  MAINTENANCE_TYPES,
  SICK_OFF_STATUSES,
} from '@bodamanager/shared';
import {
  dateOnly,
  id,
  isoInstant,
  nonNegativeMoney,
  optionalPhone,
  optionalText,
  pagination,
  positiveMoney,
  reason,
  requiredText,
} from './common';

// ── Attendance ──────────────────────────────────────────

export const attendanceUpsertSchema = z.object({
  date: dateOnly,
  entries: z
    .array(
      z.object({
        riderId: id,
        status: z.enum(ATTENDANCE_STATUSES),
        note: optionalText(300),
      }),
    )
    .min(1)
    .max(500),
});

export const attendanceQuery = z.object({ date: dateOnly.optional() });
export const attendanceSummaryQuery = z.object({
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  riderId: id.optional(),
});

// ── Leave ───────────────────────────────────────────────

export const leaveTypeSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z_]{2,24}$/, 'Use capital letters and underscores'),
  name: requiredText(60, 'Name'),
  description: optionalText(300),
  waivesRemittance: z.boolean().default(true),
  maxDaysPerYear: z.coerce.number().int().min(1).max(365).optional().nullable(),
  requiresDocument: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

export const applyLeaveSchema = z
  .object({
    leaveTypeId: id,
    startDate: dateOnly,
    endDate: dateOnly,
    reason: reason('Reason'),
    attachmentFileIds: z.array(id).max(5).default([]),
  })
  .refine((v) => v.endDate >= v.startDate, { message: 'End date must be on or after the start date', path: ['endDate'] });

export const decideApproveSchema = z.object({ note: optionalText(500) });
export const decideRejectSchema = z.object({ reason: reason('Reason') });

export const leaveListQuery = pagination.extend({
  status: z.enum(LEAVE_STATUSES).optional(),
  riderId: id.optional(),
});

// ── Sick-off ────────────────────────────────────────────

export const reportSickOffSchema = z
  .object({
    startDate: dateOnly,
    expectedReturnDate: dateOnly,
    description: optionalText(1000),
    attachmentFileIds: z.array(id).max(5).default([]),
  })
  .refine((v) => v.expectedReturnDate >= v.startDate, {
    message: 'Return date must be on or after the start date',
    path: ['expectedReturnDate'],
  });

export const clarificationSchema = z.object({ note: reason('Question') });
export const sickOffResponseSchema = z.object({
  note: reason('Response'),
  attachmentFileIds: z.array(id).max(5).default([]),
});
export const recordReturnSchema = z.object({ actualReturnDate: dateOnly });

export const sickOffListQuery = pagination.extend({
  status: z.enum(SICK_OFF_STATUSES).optional(),
  riderId: id.optional(),
});

// ── Maintenance ─────────────────────────────────────────

export const maintenanceScheduleSchema = z
  .object({
    motorbikeId: id,
    title: requiredText(80, 'Title'),
    intervalKm: z.coerce.number().int().min(100).max(100_000).optional().nullable(),
    intervalDays: z.coerce.number().int().min(1).max(730).optional().nullable(),
    lastServiceOn: dateOnly.optional().nullable(),
    lastServiceKm: z.coerce.number().int().min(0).optional().nullable(),
    isActive: z.boolean().default(true),
  })
  .refine((v) => v.intervalKm || v.intervalDays, {
    message: 'Set a distance or a time interval',
    path: ['intervalDays'],
  });

export const maintenanceRecordSchema = z.object({
  motorbikeId: id,
  scheduleId: id.optional().nullable(),
  type: z.enum(MAINTENANCE_TYPES),
  status: z.enum(MAINTENANCE_STATUSES).default('COMPLETED'),
  title: requiredText(120, 'Title'),
  description: optionalText(1000),
  serviceDate: dateOnly,
  odometerKm: z.coerce.number().int().min(0).optional().nullable(),
  mechanicName: optionalText(80),
  mechanicPhone: optionalPhone,
  garage: optionalText(80),
  labourCost: nonNegativeMoney.default('0.00'),
  parts: z
    .array(
      z.object({
        name: requiredText(80, 'Part name'),
        quantity: z.coerce.number().int().min(1).max(1000).default(1),
        unitCost: nonNegativeMoney,
      }),
    )
    .max(50)
    .default([]),
  downtimeStart: isoInstant.optional().nullable(),
  downtimeEnd: isoInstant.optional().nullable(),
});

export const updateMaintenanceRecordSchema = z.object({
  status: z.enum(MAINTENANCE_STATUSES).optional(),
  downtimeEnd: isoInstant.optional().nullable(),
  description: optionalText(1000),
});

// ── Expenses ────────────────────────────────────────────

export const expenseSchema = z.object({
  motorbikeId: id.optional().nullable(),
  category: z.enum(EXPENSE_CATEGORIES),
  description: requiredText(200, 'Description'),
  amount: positiveMoney,
  expenseDate: dateOnly,
  receiptFileId: id.optional().nullable(),
});

export const voidExpenseSchema = z.object({ reason: reason('Reason') });

export const expenseListQuery = pagination.extend({
  category: z.enum(EXPENSE_CATEGORIES).optional(),
  motorbikeId: id.optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  includeVoided: z.enum(['true', 'false']).optional(),
});

// ── Incidents ───────────────────────────────────────────

export const incidentSchema = z
  .object({
    riderId: id.optional().nullable(),
    motorbikeId: id.optional().nullable(),
    type: z.enum(INCIDENT_TYPES),
    severity: z.enum(INCIDENT_SEVERITIES).default('MEDIUM'),
    occurredAt: isoInstant,
    location: optionalText(120),
    description: requiredText(2000, 'Description'),
    actionTaken: optionalText(1000),
    costAmount: nonNegativeMoney.optional().nullable(),
  })
  .refine((v) => v.riderId || v.motorbikeId, { message: 'Link the incident to a rider or a motorbike', path: ['riderId'] });

export const updateIncidentSchema = z.object({
  status: z.enum(INCIDENT_STATUSES).optional(),
  actionTaken: optionalText(1000),
  severity: z.enum(INCIDENT_SEVERITIES).optional(),
});

export const incidentListQuery = pagination.extend({
  status: z.enum(INCIDENT_STATUSES).optional(),
  riderId: id.optional(),
  motorbikeId: id.optional(),
});

export type ApplyLeaveInput = z.input<typeof applyLeaveSchema>;
export type ReportSickOffInput = z.input<typeof reportSickOffSchema>;
