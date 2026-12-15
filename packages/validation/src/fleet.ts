import { z } from 'zod';
import {
  ASSIGNMENT_TYPES,
  MOTORBIKE_CONDITIONS,
  MOTORBIKE_DOCUMENT_TYPES,
  MOTORBIKE_STATUSES,
  RIDER_DOCUMENT_TYPES,
  RIDER_STATUSES,
  normaliseRegistration,
} from '@bodamanager/shared';
import {
  dateOnly,
  id,
  isoInstant,
  nonNegativeMoney,
  optionalEmail,
  optionalPhone,
  optionalText,
  pagination,
  phone,
  reason,
  requiredText,
} from './common';

// ── Riders ──────────────────────────────────────────────

const riderBase = {
  fullName: requiredText(120, 'Full name'),
  phone,
  email: optionalEmail,
  nationalId: z.string().trim().regex(/^[A-Za-z0-9]{5,12}$/, 'Enter a valid national ID number'),
  dateOfBirth: dateOnly.optional().nullable(),
  emergencyContactName: requiredText(120, 'Emergency contact name'),
  emergencyContactPhone: phone,
  emergencyContactRelation: optionalText(60),
  residentialArea: optionalText(120),
  employedOn: dateOnly,
  licenceNumber: optionalText(40),
  licenceClass: optionalText(20),
  licenceExpiry: dateOnly.optional().nullable(),
  notes: optionalText(1000),
};

export const createRiderSchema = z.object({
  ...riderBase,
  /** Create a login for the rider now (default true). */
  createLogin: z.boolean().default(true),
});

export const updateRiderSchema = z.object(riderBase).partial();

export const riderStatusSchema = z
  .object({
    status: z.enum(RIDER_STATUSES),
    reason: optionalText(500),
    effectiveOn: dateOnly.optional(),
  })
  .refine((v) => !['SUSPENDED', 'TERMINATED'].includes(v.status) || (v.reason && v.reason.length >= 3), {
    message: 'Give a reason for suspending or terminating a rider',
    path: ['reason'],
  });

export const riderListQuery = pagination.extend({
  status: z.enum(RIDER_STATUSES).optional(),
  assigned: z.enum(['true', 'false']).optional(),
});

export const riderDocumentSchema = z.object({
  type: z.enum(RIDER_DOCUMENT_TYPES),
  title: requiredText(120, 'Title'),
  expiresOn: dateOnly.optional().nullable(),
});

// ── Motorbikes ──────────────────────────────────────────

const currentYear = new Date().getFullYear();

const motorbikeBase = {
  registrationNumber: z
    .string()
    .trim()
    .min(5, 'Enter the registration number, e.g. KMEA 123B')
    .max(12)
    .transform(normaliseRegistration),
  make: requiredText(60, 'Make'),
  model: requiredText(60, 'Model'),
  year: z.coerce.number().int().min(1980).max(currentYear + 1).optional().nullable(),
  colour: optionalText(30),
  chassisNumber: optionalText(40),
  engineNumber: optionalText(40),
  purchaseDate: dateOnly.optional().nullable(),
  purchasePrice: nonNegativeMoney.optional().nullable(),
  condition: z.enum(MOTORBIKE_CONDITIONS).default('GOOD'),
  insuranceProvider: optionalText(80),
  insurancePolicyNumber: optionalText(60),
  insuranceExpiry: dateOnly.optional().nullable(),
  inspectionExpiry: dateOnly.optional().nullable(),
  odometerKm: z.coerce.number().int().min(0).max(2_000_000).optional().nullable(),
  branchId: id.optional().nullable(),
  notes: optionalText(1000),
};

export const createMotorbikeSchema = z.object(motorbikeBase);
export const updateMotorbikeSchema = z.object(motorbikeBase).partial();

export const motorbikeStatusSchema = z.object({
  status: z.enum(MOTORBIKE_STATUSES),
  reason: optionalText(500),
});

export const motorbikeListQuery = pagination.extend({
  status: z.enum(MOTORBIKE_STATUSES).optional(),
});

export const motorbikeDocumentSchema = z.object({
  type: z.enum(MOTORBIKE_DOCUMENT_TYPES),
  title: requiredText(120, 'Title'),
  expiresOn: dateOnly.optional().nullable(),
});

// ── Assignments ─────────────────────────────────────────

export const createAssignmentSchema = z
  .object({
    riderId: id,
    motorbikeId: id,
    type: z.enum(ASSIGNMENT_TYPES).default('PERMANENT'),
    startsAt: isoInstant.optional(),
    plannedEndAt: isoInstant.optional().nullable(),
    notes: optionalText(500),
    /** End the rider's current assignment in the same transaction (reassignment). */
    replaceExisting: z.boolean().default(false),
  })
  .refine((v) => v.type !== 'TEMPORARY' || !!v.plannedEndAt, {
    message: 'Temporary assignments need a planned end date',
    path: ['plannedEndAt'],
  });

export const endAssignmentSchema = z.object({
  reason: reason('Reason'),
  endsAt: isoInstant.optional(),
});

export const assignmentListQuery = pagination.extend({
  active: z.enum(['true', 'false']).optional(),
  riderId: id.optional(),
  motorbikeId: id.optional(),
});

export type CreateRiderInput = z.input<typeof createRiderSchema>;
export type CreateMotorbikeInput = z.input<typeof createMotorbikeSchema>;
export type CreateAssignmentInput = z.input<typeof createAssignmentSchema>;
