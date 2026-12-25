import { z } from 'zod';
import { BILLING_CYCLES, OPTIONAL_FEATURES, ORGANIZATION_STATUSES, PAYMENT_METHODS, USER_STATUSES } from '@endeshapay/shared';
import {
  email,
  id,
  isoInstant,
  nonNegativeMoney,
  optionalEmail,
  optionalPhone,
  optionalText,
  pagination,
  phone,
  positiveMoney,
  reason,
  requiredText,
  timeOfDay,
  weekday,
} from './common';

const timezone = z
  .string()
  .trim()
  .refine((tz) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, 'Unknown timezone');

// ── Organisation (owner) ────────────────────────────────

export const updateOrganizationSchema = z.object({
  name: requiredText(120, 'Business name').optional(),
  phone: optionalPhone,
  email: optionalEmail,
  address: optionalText(200),
  timezone: timezone.optional(),
});

export const updateOrgSettingsSchema = z
  .object({
    waiveOnApprovedLeave: z.boolean(),
    waiveOnApprovedSickOff: z.boolean(),
    allowCustomAmounts: z.boolean(),
    defaultDueTime: timeOfDay,
    defaultRestDays: z.array(weekday).max(6),
    expiryReminderDays: z.coerce.number().int().min(1).max(90),
    hiddenFeatures: z.array(z.enum(OPTIONAL_FEATURES)).max(OPTIONAL_FEATURES.length).transform((a) => [...new Set(a)]),
    smsReminders: z.boolean(),
  })
  .partial();

export const announcementSchema = z.object({
  title: requiredText(120, 'Title'),
  body: requiredText(2000, 'Message'),
});

// ── Platform admin ──────────────────────────────────────

export const adminCreateOrganizationSchema = z.object({
  name: requiredText(120, 'Organisation name'),
  ownerFullName: requiredText(120, 'Owner name'),
  ownerPhone: phone,
  ownerEmail: optionalEmail,
  planId: id,
  billingCycle: z.enum(BILLING_CYCLES).default('MONTHLY'),
  trialDays: z.coerce.number().int().min(0).max(90).optional(),
  timezone: timezone.default('Africa/Nairobi'),
});

export const adminUpdateOrganizationSchema = z.object({
  name: requiredText(120, 'Organisation name').optional(),
  phone: optionalPhone,
  email: optionalEmail,
  address: optionalText(200),
});

export const adminOrgStatusSchema = z.object({
  status: z.enum(ORGANIZATION_STATUSES).exclude(['TRIAL']),
  reason: reason(),
});

export const adminOrgListQuery = pagination.extend({
  status: z.enum(ORGANIZATION_STATUSES).optional(),
  planId: id.optional(),
});

export const adminUserListQuery = pagination.extend({
  type: z.enum(['owner', 'rider', 'platform']).optional(),
  status: z.enum(USER_STATUSES).optional(),
});

export const adminUserStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'DISABLED']),
  reason: reason(),
});

export const planSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_]{2,24}$/, 'Use capital letters, numbers and underscores'),
  name: requiredText(60, 'Name'),
  description: optionalText(300),
  monthlyPrice: nonNegativeMoney,
  annualPrice: nonNegativeMoney,
  maxMotorbikes: z.coerce.number().int().min(1).optional().nullable(),
  maxRiders: z.coerce.number().int().min(1).optional().nullable(),
  trialDays: z.coerce.number().int().min(0).max(90).default(14),
  isActive: z.boolean().default(true),
  sortOrder: z.coerce.number().int().default(0),
});

export const updatePlanSchema = planSchema.partial().omit({ code: true });

export const assignSubscriptionSchema = z.object({
  planId: id,
  billingCycle: z.enum(BILLING_CYCLES),
  startsAt: isoInstant.optional(),
});

export const subscriptionPaymentSchema = z.object({
  amount: positiveMoney,
  method: z.enum(PAYMENT_METHODS),
  reference: optionalText(60),
  paidAt: isoInstant,
});

export const subscriptionListQuery = pagination.extend({
  status: z.enum(['TRIALING', 'ACTIVE', 'PAST_DUE', 'EXPIRED', 'CANCELLED']).optional(),
  expiringWithinDays: z.coerce.number().int().min(1).max(365).optional(),
});

export const platformSettingsSchema = z.object({
  platformName: requiredText(60, 'Platform name'),
  defaultCurrency: z.string().length(3).toUpperCase(),
  defaultCountry: z.string().length(2).toUpperCase(),
  defaultTimezone: timezone,
  maintenanceMode: z.boolean(),
  maintenanceMessage: optionalText(300),
  /** Off while EndeshaPay is free: trials never end and plan size limits are not applied. */
  billingEnforced: z.boolean().default(false),
  notifications: z.object({
    ownerNewDeclaration: z.boolean(),
    riderDecision: z.boolean(),
    expiryReminders: z.boolean(),
  }),
});

export const auditQuery = pagination.extend({
  action: z.string().trim().max(64).optional(),
  entityType: z.string().trim().max(64).optional(),
  actorUserId: id.optional(),
  from: z.string().optional(),
  to: z.string().optional(),
});

export type PlatformSettings = z.infer<typeof platformSettingsSchema>;

/** An owner adds a manager by phone; an existing owner/manager account elsewhere is linked, not duplicated. */
export const addMemberSchema = z.object({
  fullName: requiredText(120, 'Full name'),
  phone,
  email: optionalEmail,
});

export type AddMemberInput = z.input<typeof addMemberSchema>;

export const outboundMessageQuery = pagination.extend({
  channel: z.enum(['SMS', 'EMAIL']).optional(),
  status: z.enum(['QUEUED', 'SENT', 'DELIVERED', 'FAILED', 'SKIPPED']).optional(),
});

/** Admin "send a test": a phone number for SMS, an address for e-mail. */
export const testMessageSchema = z.discriminatedUnion('channel', [
  z.object({ channel: z.literal('SMS'), to: phone }),
  z.object({ channel: z.literal('EMAIL'), to: email }),
]);
