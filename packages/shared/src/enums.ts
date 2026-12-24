/**
 * Domain enums mirrored from schema.prisma so front-ends (and future mobile clients)
 * do not depend on @prisma/client. A unit test keeps them in sync with the schema.
 */

const e = <T extends string>(...values: T[]) => values;

export const PLATFORM_ROLES = e('SUPER_ADMIN', 'SUPPORT');
export const ORG_ROLES = e('OWNER', 'MANAGER');
export const USER_STATUSES = e('PENDING_ACTIVATION', 'ACTIVE', 'DISABLED');
export const ORGANIZATION_STATUSES = e('TRIAL', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED');
export const BILLING_CYCLES = e('MONTHLY', 'ANNUAL');
export const SUBSCRIPTION_STATUSES = e('TRIALING', 'ACTIVE', 'PAST_DUE', 'EXPIRED', 'CANCELLED');
export const RIDER_STATUSES = e('ACTIVE', 'INACTIVE', 'ON_LEAVE', 'SICK_OFF', 'SUSPENDED', 'TERMINATED');
export const MOTORBIKE_STATUSES = e('ACTIVE', 'INACTIVE', 'UNDER_MAINTENANCE', 'UNASSIGNED', 'SOLD', 'RETIRED');
export const MOTORBIKE_CONDITIONS = e('NEW', 'EXCELLENT', 'GOOD', 'FAIR', 'POOR');
export const ASSIGNMENT_TYPES = e('PERMANENT', 'TEMPORARY');
export const REMITTANCE_FREQUENCIES = e('DAILY', 'WEEKLY', 'CUSTOM');
export const OBLIGATION_STATUSES = e('OPEN', 'PARTIALLY_SETTLED', 'SETTLED', 'WAIVED');
export const PAYMENT_STATUSES = e('PENDING', 'APPROVED', 'REJECTED', 'DISPUTED', 'REVERSED');
export const PAYMENT_METHODS = e('MPESA', 'CASH', 'BANK_TRANSFER', 'OTHER');
export const PAYMENT_SOURCES = e('RIDER_DECLARATION', 'OWNER_RECORDED');
export const ADJUSTMENT_TYPES = e('WAIVER', 'PENALTY', 'CORRECTION_CREDIT', 'CORRECTION_DEBIT', 'REVERSAL');
export const DISPUTE_STATUSES = e('OPEN', 'RESOLVED_APPROVED', 'RESOLVED_UPHELD');
export const ATTENDANCE_STATUSES = e('PRESENT', 'ABSENT', 'APPROVED_LEAVE', 'SICK_OFF', 'REST_DAY', 'SUSPENDED');
export const ATTENDANCE_SOURCES = e('MANUAL', 'LEAVE', 'SICK_OFF', 'SYSTEM');
export const LEAVE_STATUSES = e('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');
export const SICK_OFF_STATUSES = e('PENDING', 'CLARIFICATION_REQUESTED', 'APPROVED', 'REJECTED', 'CLOSED', 'CANCELLED');
export const FILE_SENSITIVITIES = e('STANDARD', 'RESTRICTED', 'MEDICAL');
export const RIDER_DOCUMENT_TYPES = e('NATIONAL_ID', 'DRIVING_LICENCE', 'EMPLOYMENT_AGREEMENT', 'PSV_BADGE', 'GOOD_CONDUCT', 'MEDICAL', 'OTHER');
export const MOTORBIKE_DOCUMENT_TYPES = e('LOGBOOK', 'INSURANCE', 'INSPECTION', 'PURCHASE_AGREEMENT', 'OTHER');
export const MAINTENANCE_TYPES = e('SERVICE', 'REPAIR', 'INSPECTION', 'TYRES', 'OTHER');
export const MAINTENANCE_STATUSES = e('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');
export const EXPENSE_CATEGORIES = e('MAINTENANCE', 'SPARE_PARTS', 'INSURANCE', 'LICENSING', 'PARKING', 'FUEL', 'OTHER');
export const INCIDENT_TYPES = e('ACCIDENT', 'TRAFFIC_OFFENCE', 'THEFT', 'DAMAGE', 'DISCIPLINARY', 'COMPLAINT', 'OTHER');
/** What a rider can report from the Rider app (disciplinary matters and complaints are the owner's to log). */
export const RIDER_INCIDENT_TYPES = e('ACCIDENT', 'THEFT', 'DAMAGE', 'TRAFFIC_OFFENCE', 'OTHER');
/** A rider logs work already done, or work the bike needs. */
export const RIDER_MAINTENANCE_STATUSES = e('COMPLETED', 'SCHEDULED');
export const INCIDENT_SEVERITIES = e('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
export const INCIDENT_STATUSES = e('OPEN', 'UNDER_REVIEW', 'RESOLVED');

export type PlatformRole = (typeof PLATFORM_ROLES)[number];
export type OrgRole = (typeof ORG_ROLES)[number];
export type UserStatus = (typeof USER_STATUSES)[number];
export type OrganizationStatus = (typeof ORGANIZATION_STATUSES)[number];
export type BillingCycle = (typeof BILLING_CYCLES)[number];
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];
export type RiderStatus = (typeof RIDER_STATUSES)[number];
export type MotorbikeStatus = (typeof MOTORBIKE_STATUSES)[number];
export type MotorbikeCondition = (typeof MOTORBIKE_CONDITIONS)[number];
export type AssignmentType = (typeof ASSIGNMENT_TYPES)[number];
export type RemittanceFrequency = (typeof REMITTANCE_FREQUENCIES)[number];
export type ObligationStatus = (typeof OBLIGATION_STATUSES)[number];
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export type PaymentSource = (typeof PAYMENT_SOURCES)[number];
export type AdjustmentType = (typeof ADJUSTMENT_TYPES)[number];
export type DisputeStatus = (typeof DISPUTE_STATUSES)[number];
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];
export type AttendanceSource = (typeof ATTENDANCE_SOURCES)[number];
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];
export type SickOffStatus = (typeof SICK_OFF_STATUSES)[number];
export type FileSensitivity = (typeof FILE_SENSITIVITIES)[number];
export type RiderDocumentType = (typeof RIDER_DOCUMENT_TYPES)[number];
export type MotorbikeDocumentType = (typeof MOTORBIKE_DOCUMENT_TYPES)[number];
export type MaintenanceType = (typeof MAINTENANCE_TYPES)[number];
export type MaintenanceStatus = (typeof MAINTENANCE_STATUSES)[number];
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export type IncidentType = (typeof INCIDENT_TYPES)[number];
export type IncidentSeverity = (typeof INCIDENT_SEVERITIES)[number];
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];

/** Rider statuses for which obligations are generated (rule R5). */
export const OBLIGATION_ELIGIBLE_RIDER_STATUSES: readonly RiderStatus[] = ['ACTIVE', 'ON_LEAVE', 'SICK_OFF'];
/** Motorbike statuses that may receive a new assignment (rule F3). */
export const ASSIGNABLE_MOTORBIKE_STATUSES: readonly MotorbikeStatus[] = ['ACTIVE', 'UNASSIGNED', 'INACTIVE'];

/** Parts of the owner app an owner can switch off under Settings → What I use. */
export const OPTIONAL_FEATURES = e('attendance', 'tracking', 'maintenance', 'expenses', 'incidents', 'announcements');
export type OptionalFeature = (typeof OPTIONAL_FEATURES)[number];
