/**
 * Response contracts for /api/v1. Request contracts are the Zod schemas in @endeshapay/validation.
 * Conventions: money = decimal string ("1500.00"); business dates = "YYYY-MM-DD";
 * instants = ISO-8601 UTC strings. Lists are `Paginated<T>` (see errors.ts) unless noted.
 */
import type {
  AdjustmentType,
  AssignmentType,
  AttendanceSource,
  AttendanceStatus,
  BillingCycle,
  DisputeStatus,
  ExpenseCategory,
  IncidentSeverity,
  IncidentStatus,
  IncidentType,
  LeaveStatus,
  MaintenanceStatus,
  MaintenanceType,
  MotorbikeCondition,
  MotorbikeDocumentType,
  MotorbikeStatus,
  ObligationStatus,
  OptionalFeature,
  OrganizationStatus,
  OrgRole,
  PaymentMethod,
  PaymentSource,
  PaymentStatus,
  PlatformRole,
  RemittanceFrequency,
  RiderDocumentType,
  RiderStatus,
  SickOffStatus,
  SubscriptionStatus,
  UserStatus,
} from './enums';
import type { Paginated } from './errors';

type Money = string;
type DateOnly = string;
type Instant = string;

export interface Ref {
  id: string;
  name: string;
}
export interface RiderRef {
  id: string;
  fullName: string;
  riderCode: string;
  photoUrl?: string | null;
}
export interface MotorbikeRef {
  id: string;
  registrationNumber: string;
  make: string;
  model: string;
}

// ── Auth ────────────────────────────────────────────────

export interface SessionUser {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  platformRole: PlatformRole | null;
  mustChangePassword: boolean;
}

export interface AuthResponse {
  accessToken: string;
  expiresIn: number; // seconds
  refreshToken?: string; // only for X-Client: mobile
  user: SessionUser;
  mustChangePassword: boolean;
  /** Same body as GET /auth/me, so clients can skip that extra round trip after login/refresh. */
  me?: MeResponse;
}

export interface MembershipSummary {
  organization: {
    id: string;
    name: string;
    slug: string;
    status: OrganizationStatus;
    timezone: string;
    currency: string;
  };
  role: OrgRole;
}

export interface MeResponse {
  user: SessionUser;
  memberships: MembershipSummary[];
  rider: { id: string; organizationId: string; organizationName: string; timezone: string; status: RiderStatus } | null;
  platformRole: PlatformRole | null;
}

// ── Organisation ────────────────────────────────────────

export interface OrganizationSettingsDto {
  waiveOnApprovedLeave: boolean;
  waiveOnApprovedSickOff: boolean;
  allowCustomAmounts: boolean;
  defaultDueTime: string;
  defaultRestDays: number[];
  receiptPrefix: string;
  expiryReminderDays: number;
  /** Owner-app sections the owner has switched off. */
  hiddenFeatures: OptionalFeature[];
  /** Text the payment reminder to riders who have not turned on phone alerts. */
  smsReminders: boolean;
  /** Whether EndeshaPay can send texts at all (set up by the platform); hide SMS options when false. */
  smsAvailable: boolean;
}

export interface OrganizationDto {
  id: string;
  name: string;
  slug: string;
  status: OrganizationStatus;
  country: string;
  currency: string;
  timezone: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  trialEndsAt: Instant | null;
  settings: OrganizationSettingsDto;
  subscription: SubscriptionSummary | null;
  /** billingEnforced false: EndeshaPay is free for now, so there is no trial end and no plan limit. */
  usage: { motorbikes: number; riders: number; maxMotorbikes: number | null; maxRiders: number | null; billingEnforced: boolean };
}

export interface LeaveTypeDto {
  id: string;
  code: string;
  name: string;
  description: string | null;
  waivesRemittance: boolean;
  maxDaysPerYear: number | null;
  requiresDocument: boolean;
  isActive: boolean;
}

// ── Owner dashboard ─────────────────────────────────────

export interface TrendPoint {
  date: DateOnly;
  expected: Money;
  collected: Money;
}

export interface ActivityItem {
  id: string;
  at: Instant;
  action: string; // e.g. payment.approve
  summary: string; // human readable
  actorName: string | null;
  entityType: string;
  entityId: string | null;
}

export interface ExpiryAlert {
  kind: 'INSURANCE' | 'INSPECTION' | 'LICENCE' | 'RIDER_DOCUMENT' | 'MOTORBIKE_DOCUMENT';
  entityType: 'Motorbike' | 'Rider';
  entityId: string;
  label: string; // "KMEA 123B insurance"
  expiresOn: DateOnly;
  daysLeft: number; // negative = expired
}

export interface MaintenanceAlert {
  scheduleId: string;
  motorbike: MotorbikeRef;
  title: string;
  nextDueOn: DateOnly | null;
  nextDueKm: number | null;
  overdue: boolean;
}

export interface NotPaidItem {
  riderId: string;
  riderName: string;
  phone: string;
  motorbike: string | null;
  /** Still owed for today after confirmed payments. */
  left: Money;
  /** Already declared, waiting for the owner. */
  pending: Money;
  dueAt: Instant;
}

export interface OwnerDashboard {
  date: DateOnly;
  motorbikes: { total: number; active: number; inactive: number; underMaintenance: number; unassigned: number };
  riders: { total: number; active: number; onLeave: number; sickOff: number; suspended: number };
  today: {
    expected: Money;
    collected: Money; // approved, reviewed today
    pendingCount: number;
    pendingAmount: Money;
    completionRate: number; // 0–1: settled obligations / due obligations today
  };
  outstanding: Money; // all riders, all time, net of nothing (gross outstanding)
  month: { collected: Money; expenses: Money; netIncome: Money; expected: Money };
  trend: TrendPoint[]; // last 14 days
  recentPayments: PaymentListItem[];
  recentActivity: ActivityItem[];
  pendingLeave: LeaveRequestDto[];
  pendingSickOffs: SickOffDto[];
  /** Declarations waiting for a decision, oldest first. */
  pendingPayments: PaymentListItem[];
  /** Riders with money still due today, after confirmed payments. */
  notPaidToday: NotPaidItem[];
  maintenanceAlerts: MaintenanceAlert[];
  expiringDocuments: ExpiryAlert[];
  onboarding: { hasMotorbike: boolean; hasRider: boolean; hasAssignment: boolean; hasSchedule: boolean; hasApprovedPayment: boolean };
}

// ── Riders ──────────────────────────────────────────────

export interface RiderListItem {
  id: string;
  riderCode: string;
  fullName: string;
  phone: string;
  status: RiderStatus;
  photoUrl: string | null;
  motorbike: MotorbikeRef | null;
  schedule: { frequency: RemittanceFrequency; amount: Money } | null;
  balance: Money; // net: positive owes, negative credit
  pendingCount: number;
  employedOn: DateOnly;
  hasLogin: boolean;
}

export interface RiderDetail extends RiderListItem {
  email: string | null;
  nationalId: string; // masked for managers
  dateOfBirth: DateOnly | null;
  emergencyContactName: string;
  emergencyContactPhone: string;
  emergencyContactRelation: string | null;
  residentialArea: string | null;
  licenceNumber: string | null;
  licenceClass: string | null;
  licenceExpiry: DateOnly | null;
  notes: string | null;
  terminatedOn: DateOnly | null;
  terminationReason: string | null;
  createdAt: Instant;
  currentAssignment: AssignmentDto | null;
  activeSchedule: ScheduleDto | null;
  stats: {
    outstanding: Money;
    credit: Money;
    collectedThisMonth: Money;
    expectedThisMonth: Money;
    attendanceRate30d: number | null; // 0–1
    leaveDaysThisYear: number;
    openIncidents: number;
  };
}

export interface RiderCredentials {
  phone: string;
  temporaryPassword: string;
  /** The app link and these details were also texted to the rider. */
  textSent: boolean;
}

export interface DocumentDto {
  id: string;
  type: RiderDocumentType | MotorbikeDocumentType;
  title: string;
  expiresOn: DateOnly | null;
  fileId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: Instant;
}

// ── Motorbikes ──────────────────────────────────────────

export interface MotorbikeListItem {
  id: string;
  registrationNumber: string;
  make: string;
  model: string;
  year: number | null;
  status: MotorbikeStatus;
  condition: MotorbikeCondition;
  riders: RiderRef[]; // active assignments
  insuranceExpiry: DateOnly | null;
  inspectionExpiry: DateOnly | null;
  collectedThisMonth: Money;
}

export interface MotorbikeDetail extends MotorbikeListItem {
  colour: string | null;
  chassisNumber: string | null;
  engineNumber: string | null;
  purchaseDate: DateOnly | null;
  purchasePrice: Money | null;
  insuranceProvider: string | null;
  insurancePolicyNumber: string | null;
  odometerKm: number | null;
  branch: Ref | null;
  notes: string | null;
  createdAt: Instant;
  activeAssignments: AssignmentDto[];
  stats: { collectedAllTime: Money; expensesAllTime: Money; netAllTime: Money; collectedThisMonth: Money; expensesThisMonth: Money; openIncidents: number };
}

export interface MotorbikePerformance {
  from: DateOnly;
  to: DateOnly;
  expected: Money;
  collected: Money;
  expenses: Money;
  net: Money;
  series: Array<{ date: DateOnly; collected: Money; expenses: Money }>;
}

// ── Assignments ─────────────────────────────────────────

export interface AssignmentDto {
  id: string;
  rider: RiderRef;
  motorbike: MotorbikeRef;
  type: AssignmentType;
  startsAt: Instant;
  endsAt: Instant | null;
  plannedEndAt: Instant | null;
  endedReason: string | null;
  notes: string | null;
  createdByName: string | null;
  active: boolean;
}

// ── Remittance ──────────────────────────────────────────

export interface ScheduleDto {
  id: string;
  frequency: RemittanceFrequency;
  amount: Money;
  restDays: number[];
  weeklyDueDay: number | null;
  customIntervalDays: number | null;
  dueTime: string;
  effectiveFrom: DateOnly;
  effectiveTo: DateOnly | null;
  notes: string | null;
  active: boolean;
  createdAt: Instant;
}

export interface ObligationDto {
  id: string;
  rider: RiderRef;
  motorbike: MotorbikeRef | null;
  periodStart: DateOnly;
  periodEnd: DateOnly;
  dueAt: Instant;
  amountDue: Money;
  amountAdjusted: Money;
  amountSettled: Money;
  outstanding: Money;
  status: ObligationStatus;
  waivedReason: string | null;
  overdue: boolean;
}

export interface AdjustmentDto {
  id: string;
  type: AdjustmentType;
  amount: Money; // signed
  reason: string;
  obligationId: string | null;
  paymentId: string | null;
  createdByName: string | null;
  createdAt: Instant;
}

// ── Payments ────────────────────────────────────────────

export interface PaymentListItem {
  id: string;
  rider: RiderRef;
  motorbike: MotorbikeRef | null;
  amount: Money;
  method: PaymentMethod;
  transactionReference: string | null;
  note: string | null;
  paidOn: DateOnly;
  status: PaymentStatus;
  source: PaymentSource;
  submittedAt: Instant;
  reviewedAt: Instant | null;
  reviewedByName: string | null;
  rejectionReason: string | null;
  receiptNumber: string | null;
  unallocatedAmount: Money;
  /** Another payment in this org uses the same reference (pending or approved). */
  duplicateReference: boolean;
}

export interface AllocationDto {
  id: string;
  obligationId: string;
  periodStart: DateOnly;
  periodEnd: DateOnly;
  amount: Money;
  createdAt: Instant;
  reversedAt: Instant | null;
}

export interface DisputeDto {
  id: string;
  reason: string;
  status: DisputeStatus;
  resolution: string | null;
  createdAt: Instant;
  resolvedAt: Instant | null;
}

export interface PaymentDetail extends PaymentListItem {
  submittedByName: string | null;
  reversedAt: Instant | null;
  reversedByName: string | null;
  reversalReason: string | null;
  allocations: AllocationDto[];
  adjustments: AdjustmentDto[];
  disputes: DisputeDto[];
  history: ActivityItem[];
  riderBalance: Money; // rider's current net balance, for context when approving
}

export interface PaymentSummary {
  from: DateOnly;
  to: DateOnly;
  byStatus: Record<PaymentStatus, { count: number; amount: Money }>;
}

export interface BulkApproveResult {
  results: Array<{ id: string; ok: boolean; code?: string; message?: string }>;
}

// ── Attendance ──────────────────────────────────────────

export interface AttendanceRegisterRow {
  rider: RiderRef;
  riderStatus: RiderStatus;
  motorbike: MotorbikeRef | null;
  status: AttendanceStatus | null; // stored value
  suggested: AttendanceStatus | null; // from rest day / leave / sick-off / suspension when nothing stored
  source: AttendanceSource | null;
  note: string | null;
  updatedAt: Instant | null;
}

export interface AttendanceRegister {
  date: DateOnly;
  rows: AttendanceRegisterRow[];
  counts: Record<AttendanceStatus | 'UNMARKED', number>;
}

export interface AttendanceSummary {
  from: DateOnly;
  to: DateOnly;
  rows: Array<{ rider: RiderRef; present: number; absent: number; leave: number; sickOff: number; restDays: number; suspended: number; rate: number | null }>;
}

export interface AttendanceRecordDto {
  id: string;
  date: DateOnly;
  status: AttendanceStatus;
  source: AttendanceSource;
  note: string | null;
}

// ── Leave & sick-off ────────────────────────────────────

export interface AttachmentDto {
  id: string;
  fileId: string;
  fileName: string;
  mimeType: string;
}

export interface LeaveRequestDto {
  id: string;
  rider: RiderRef;
  leaveType: { id: string; name: string; code: string };
  startDate: DateOnly;
  endDate: DateOnly;
  days: number;
  reason: string;
  status: LeaveStatus;
  decidedByName: string | null;
  decidedAt: Instant | null;
  decisionNote: string | null;
  createdAt: Instant;
  attachments: AttachmentDto[];
}

export interface SickOffDto {
  id: string;
  rider: RiderRef;
  startDate: DateOnly;
  expectedReturnDate: DateOnly;
  actualReturnDate: DateOnly | null;
  description: string | null;
  status: SickOffStatus;
  clarificationNote: string | null;
  decidedByName: string | null;
  decidedAt: Instant | null;
  decisionNote: string | null;
  createdAt: Instant;
  /** Empty unless the viewer may see medical files. */
  attachments: AttachmentDto[];
  attachmentCount: number;
}

// ── Fleet ops ───────────────────────────────────────────

export interface MaintenanceScheduleDto {
  id: string;
  motorbike: MotorbikeRef;
  title: string;
  intervalKm: number | null;
  intervalDays: number | null;
  lastServiceOn: DateOnly | null;
  lastServiceKm: number | null;
  nextDueOn: DateOnly | null;
  nextDueKm: number | null;
  isActive: boolean;
  overdue: boolean;
}

export interface MaintenanceRecordDto {
  id: string;
  motorbike: MotorbikeRef;
  scheduleId: string | null;
  type: MaintenanceType;
  status: MaintenanceStatus;
  title: string;
  description: string | null;
  serviceDate: DateOnly;
  odometerKm: number | null;
  mechanicName: string | null;
  mechanicPhone: string | null;
  garage: string | null;
  labourCost: Money;
  partsCost: Money;
  totalCost: Money;
  parts: Array<{ id: string; name: string; quantity: number; unitCost: Money }>;
  downtimeStart: Instant | null;
  downtimeEnd: Instant | null;
  expenseId: string | null;
  recordedByName: string | null;
  /** The rider who logged it in the Rider app; its cost is not in expenses until the owner adds it. */
  reportedByRider: RiderRef | null;
  attachments: AttachmentDto[];
  createdAt: Instant;
}

export interface ExpenseDto {
  id: string;
  motorbike: MotorbikeRef | null;
  category: ExpenseCategory;
  description: string;
  amount: Money;
  expenseDate: DateOnly;
  receiptFileId: string | null;
  recordedByName: string | null;
  voidedAt: Instant | null;
  voidReason: string | null;
  createdAt: Instant;
}

export interface IncidentDto {
  id: string;
  rider: RiderRef | null;
  motorbike: MotorbikeRef | null;
  type: IncidentType;
  severity: IncidentSeverity;
  status: IncidentStatus;
  occurredAt: Instant;
  location: string | null;
  description: string;
  actionTaken: string | null;
  costAmount: Money | null;
  reportedByName: string | null;
  /** True when the rider reported it themselves from the Rider app. */
  reportedByRider: boolean;
  resolvedAt: Instant | null;
  attachments: AttachmentDto[];
  createdAt: Instant;
}

// ── Communication ───────────────────────────────────────

export interface NotificationDto {
  id: string;
  type: string;
  title: string;
  body: string;
  entityType: string | null;
  entityId: string | null;
  readAt: Instant | null;
  createdAt: Instant;
}

export interface NotificationList extends Paginated<NotificationDto> {
  unread: number;
}

export interface AnnouncementDto {
  id: string;
  title: string;
  body: string;
  publishedAt: Instant;
  createdByName: string | null;
}

export interface AuditLogDto {
  id: string;
  createdAt: Instant;
  action: string;
  entityType: string;
  entityId: string | null;
  actorName: string | null;
  actorRole: string | null;
  organizationName?: string | null;
  before: unknown;
  after: unknown;
  ip: string | null;
}

export interface FileUrl {
  url: string;
  expiresAt: Instant;
}

export interface UploadedFile {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
}

// ── Reports ─────────────────────────────────────────────

export interface CollectionsReport {
  from: DateOnly;
  to: DateOnly;
  groupBy: 'day' | 'week' | 'month';
  rows: Array<{ period: DateOnly; expected: Money; collected: Money; pending: Money; rejected: Money; completionRate: number | null }>;
  totals: { expected: Money; collected: Money; pending: Money; rejected: Money; completionRate: number | null };
}

export interface RiderPerformanceReport {
  from: DateOnly;
  to: DateOnly;
  rows: Array<{
    rider: RiderRef;
    motorbike: MotorbikeRef | null;
    expected: Money;
    collected: Money;
    outstanding: Money;
    completionRate: number | null;
    onTimeRate: number | null;
    rejectedCount: number;
  }>;
}

export interface OutstandingReport {
  asOf: DateOnly;
  rows: Array<{ rider: RiderRef; motorbike: MotorbikeRef | null; outstanding: Money; credit: Money; net: Money; oldestDue: DateOnly | null; daysOverdue: number }>;
  totals: { outstanding: Money; credit: Money; net: Money };
}

export interface ExpenseReport {
  from: DateOnly;
  to: DateOnly;
  groupBy: 'category' | 'motorbike';
  rows: Array<{ key: string; label: string; amount: Money; count: number }>;
  total: Money;
}

export interface ProfitabilityReport {
  from: DateOnly;
  to: DateOnly;
  rows: Array<{ motorbike: MotorbikeRef; expected: Money; collected: Money; expenses: Money; net: Money; margin: number | null }>;
  totals: { expected: Money; collected: Money; expenses: Money; net: Money };
}

export interface NetIncomeReport {
  from: DateOnly;
  to: DateOnly;
  rows: Array<{ period: DateOnly; collected: Money; expenses: Money; net: Money }>;
  totals: { collected: Money; expenses: Money; net: Money };
}

/** Payment approvals/rejections report (additive, Fork A). Rows filtered by paidOn within the range. */
export interface PaymentsReport {
  from: DateOnly;
  to: DateOnly;
  rows: PaymentListItem[];
  totals: { count: number; amount: Money; byStatus: Array<{ status: PaymentStatus; count: number; amount: Money }> };
  truncated: boolean;
}

export interface ReconciliationReport {
  checkedObligations: number;
  mismatches: Array<{ obligationId: string; cachedSettled: Money; allocated: Money; cachedAdjusted: Money; adjusted: Money }>;
}

// ── Rider self-service ──────────────────────────────────

export interface RiderDashboard {
  rider: { id: string; fullName: string; riderCode: string; status: RiderStatus; photoUrl: string | null; canAct: boolean };
  organization: { name: string; timezone: string; currency: string; ownerName: string | null };
  motorbike: MotorbikeRef | null;
  schedule: { frequency: RemittanceFrequency; amount: Money; restDays: number[]; dueTime: string } | null;
  today: { date: DateOnly; due: Money; approved: Money; pending: Money; isRestDay: boolean; status: ObligationStatus | null };
  outstanding: Money;
  credit: Money;
  net: Money;
  nextDeadline: Instant | null;
  pendingDeclarations: PaymentListItem[];
  recentActivity: Array<{ id: string; at: Instant; kind: 'payment' | 'leave' | 'sickoff' | 'announcement'; title: string; status: string; amount?: Money }>;
  unreadNotifications: number;
  latestAnnouncement: AnnouncementDto | null;
  /** Rider-app sections the owner has left on. */
  features: { incidents: boolean; maintenance: boolean };
}

/**
 * One day on the payment calendar.
 *  paid     the boss confirmed the whole target       pending  nothing confirmed yet, money sent and waiting
 *  partial  part of the target confirmed (percent)    missed   deadline passed, nothing confirmed or sent
 *  due      today's target, deadline not reached     off      rest day, or the target was waived (leave, sick)
 *  upcoming a future working day with a target        none     no target that day (before it started, no schedule)
 */
export type CalendarDayState = 'paid' | 'partial' | 'pending' | 'missed' | 'due' | 'off' | 'upcoming' | 'none';

export interface PaymentCalendarDay {
  date: DateOnly;
  state: CalendarDayState;
  /** Share of the day's target the boss confirmed, 0 to 100 (capped). */
  percent: number;
  due: Money;
  paid: Money;
  /** Sent by the rider on this date, not yet confirmed. */
  pending: Money;
  offReason: 'rest' | 'waived' | null;
  waivedReason: string | null;
  isToday: boolean;
}

export interface PaymentCalendar {
  /** YYYY-MM */
  month: string;
  today: DateOnly;
  /** False when the rider has never had a target: the calendar has nothing to show. */
  hasTarget: boolean;
  days: PaymentCalendarDay[];
  summary: { expected: Money; collected: Money; pending: Money; daysPaid: number; daysPartial: number; daysMissed: number; daysOff: number };
}

export interface PaymentSuggestionsDto {
  chips: Array<{ key: string; label: string; amount: Money }>;
  min: Money;
  max: Money;
  allowCustom: boolean;
  outstanding: Money;
  pending: Money;
}

export interface RiderProfileDto {
  id: string;
  riderCode: string;
  fullName: string;
  phone: string;
  email: string | null;
  nationalIdMasked: string;
  dateOfBirth: DateOnly | null;
  emergencyContactName: string;
  emergencyContactPhone: string;
  emergencyContactRelation: string | null;
  residentialArea: string | null;
  employedOn: DateOnly;
  status: RiderStatus;
  licenceNumber: string | null;
  licenceExpiry: DateOnly | null;
  motorbike: MotorbikeRef | null;
  schedule: ScheduleDto | null;
  organizationName: string;
  documents: DocumentDto[];
}

// ── Platform admin ──────────────────────────────────────

export interface SubscriptionSummary {
  id: string;
  plan: { id: string; code: string; name: string };
  status: SubscriptionStatus;
  billingCycle: BillingCycle;
  amount: Money;
  currentPeriodStart: Instant;
  currentPeriodEnd: Instant;
  trialEndsAt: Instant | null;
  /** Per-bike billing: bikes this period is paid for (0 during the trial). */
  bikes: number;
  /** Price per bike: the admin's price for this owner if set, else the plan's. */
  pricePerBike: { monthly: Money; annual: Money };
  /** True when the admin set a special price per bike for this owner. */
  customPrice: boolean;
}

/** GET /org/billing: everything the owner's Billing page and the add-a-bike check need. */
/** Where one bike stands on per-bike billing. */
export type BikeBillingState =
  /** In the free trial: nothing to pay yet. */
  | 'TRIAL'
  /** Paid for, more than 3 days left. */
  | 'PAID'
  /** Paid for, runs out within 3 days. */
  | 'DUE_SOON'
  /** Ran out: still works for a few days (until graceEndsAt), then it is locked. */
  | 'GRACE'
  /** Never paid for, or ran out past the grace: locked until it is paid for. */
  | 'LOCKED';

export interface BillingBike {
  id: string;
  registrationNumber: string;
  make: string;
  model: string;
  paidUntil: Instant | null;
  /** Ran out but not locked yet: locked after this. */
  graceEndsAt: Instant | null;
  state: BikeBillingState;
}

export interface BillingOverview {
  /** Billing switched on by the admin. While false EndeshaPay is free and nothing below is enforced. */
  enforced: boolean;
  /** Paying online (Paystack) is set up on this server. */
  onlinePayments: boolean;
  /** On the per-bike price: each bike is paid for on its own. False on an older whole-business plan. */
  perBike: boolean;
  /** In the free trial: every bike works without paying until trialEndsAt. */
  trial: boolean;
  trialEndsAt: Instant | null;
  /** Older whole-business plan still paid for: its name and the date it is paid until. */
  olderPlan: { name: string; paidUntil: Instant } | null;
  currency: string;
  pricePerBike: { monthly: Money; annual: Money };
  /** The admin set a special price for this owner. */
  customPrice: boolean;
  /** Days a bike keeps working after its time runs out, before it is locked. */
  graceDays: number;
  /** The business's bikes (not sold or retired), the ones needing payment first. */
  bikes: BillingBike[];
  /** Bikes locked, in grace, or running out within 3 days. */
  needsPayment: number;
  payments: SubscriptionPaymentDto[];
}

export interface BillingCheckoutResult {
  reference: string;
  /** Paystack's payment page. Send the browser here. */
  authorizationUrl: string;
  amount: Money;
}

export interface BillingVerifyResult {
  status: 'PAID' | 'PENDING' | 'FAILED';
  /** The bikes this payment was for. */
  motorbikeIds: string[];
  billing: BillingOverview;
}

export interface AdminDashboard {
  organizations: { total: number; trial: number; active: number; suspended: number; deactivated: number };
  owners: number;
  riders: number;
  motorbikes: number;
  newRegistrations: Array<{ date: DateOnly; count: number }>; // last 30 days
  revenue: { thisMonth: Money; lastMonth: Money; mrr: Money; arr: Money };
  subscriptions: { trialing: number; active: number; pastDue: number; expired: number; renewalsDue14d: number };
  recentOrganizations: AdminOrganizationListItem[];
  recentAuthAlerts: Array<{ id: string; type: string; identifier: string | null; ip: string | null; at: Instant }>;
}

export interface AdminOrganizationListItem {
  id: string;
  name: string;
  slug: string;
  status: OrganizationStatus;
  owner: { id: string; fullName: string; phone: string | null; email: string | null } | null;
  motorbikeCount: number;
  riderCount: number;
  subscription: SubscriptionSummary | null;
  createdAt: Instant;
  lastActivityAt: Instant | null;
}

export interface AdminOrganizationDetail extends AdminOrganizationListItem {
  country: string;
  currency: string;
  timezone: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  suspendedAt: Instant | null;
  suspendedReason: string | null;
  owners: Array<{ id: string; fullName: string; phone: string | null; email: string | null; role: OrgRole; lastLoginAt: Instant | null }>;
  subscriptionHistory: Array<SubscriptionSummary & { createdAt: Instant; payments: SubscriptionPaymentDto[] }>;
  activity: { paymentsLast30d: number; activeRiders: number; lastLoginAt: Instant | null };
}

export interface AdminCreatedOrganization {
  organization: AdminOrganizationListItem;
  ownerCredentials: { identifier: string; temporaryPassword: string };
}

export interface SubscriptionPaymentDto {
  id: string;
  amount: Money;
  method: PaymentMethod;
  reference: string | null;
  paidAt: Instant;
  periodStart: Instant;
  periodEnd: Instant;
  /** 'paystack' for online payments; null when recorded by hand. */
  provider: string | null;
  bikes: number | null;
}

export interface AdminSubscriptionListItem extends SubscriptionSummary {
  organization: { id: string; name: string; status: OrganizationStatus };
  createdAt: Instant;
}

export interface PlanDto {
  id: string;
  code: string;
  name: string;
  description: string | null;
  monthlyPrice: Money;
  annualPrice: Money;
  currency: string;
  maxMotorbikes: number | null;
  maxRiders: number | null;
  trialDays: number;
  isActive: boolean;
  sortOrder: number;
  activeSubscriptions: number;
}

export interface AdminUserListItem {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  /** Rider-only account: name, phone and email are masked for platform staff. */
  masked: boolean;
  status: UserStatus;
  type: 'owner' | 'rider' | 'platform';
  platformRole: PlatformRole | null;
  organizations: Array<{ id: string; name: string; role: OrgRole | 'RIDER' }>;
  lastLoginAt: Instant | null;
  createdAt: Instant;
}

/** One-time sign-in details after platform staff reset someone's password. */
export interface AdminPasswordReset {
  login: string;
  temporaryPassword: string;
}

export interface AdminUserDetail extends AdminUserListItem {
  authEvents: Array<{ id: string; type: string; ip: string | null; userAgent: string | null; at: Instant }>;
  activeSessions: number;
}

export interface AuthEventDto {
  id: string;
  type: string;
  identifier: string | null;
  userId: string | null;
  userName: string | null;
  ip: string | null;
  userAgent: string | null;
  at: Instant;
}

export interface PublicStatus {
  platformName: string;
  maintenanceMode: boolean;
  maintenanceMessage: string | null;
}

// ── Team (owners & managers) ───────────────────────────

export interface MemberDto {
  /** Membership id. */
  id: string;
  userId: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  role: OrgRole;
  status: 'ACTIVE' | 'REVOKED';
  lastLoginAt: Instant | null;
  createdAt: Instant;
  /** The owner can reset this person's password (their only workplace is this organisation). */
  canResetPassword: boolean;
}

export interface AddMemberResponse {
  member: MemberDto;
  /** Set only when a new account was created: shown once, like rider credentials. */
  credentials: { phone: string; temporaryPassword: string } | null;
}

// ── Tracking ──────────────────────────────────────────────

export interface TrackingSettingsDto {
  enabled: boolean;
  /** Work area: leaving it alerts owners and managers. Null = no area. */
  zone: { lat: number; lng: number; radiusKm: number } | null;
  /** Alert when a sharing rider has not moved for this many hours. Null = off. */
  idleAlertHours: number | null;
}

/** One rider on the live map. `location` is null until their phone has shared a position. */
export interface TrackingLiveItem {
  riderId: string;
  riderName: string;
  riderCode: string;
  sharing: boolean;
  motorbike: { id: string; registrationNumber: string } | null;
  location: { lat: number; lng: number; accuracyM: number | null; speedKmh: number | null; recordedAt: Instant; outsideZone: boolean } | null;
}

export interface TrackingHistory {
  date: DateOnly;
  riderId: string | null;
  motorbikeId: string | null;
  /** [lat, lng, ISO time] in time order, thinned to at most 2,000 points. */
  points: Array<[number, number, Instant]>;
  summary: { distanceKm: number; firstAt: Instant | null; lastAt: Instant | null; pointCount: number };
}

/** What the rider app needs to decide whether to share location. */
export interface MyTrackingDto {
  /** The fleet has turned tracking on. */
  enabled: boolean;
  /** The rider has agreed to share while working. */
  consent: boolean;
}

// ── Texts and e-mails (admin) ──────────────────────────────

export type MessageChannel = 'SMS' | 'EMAIL';
export type MessageStatus = 'QUEUED' | 'SENT' | 'DELIVERED' | 'FAILED' | 'SKIPPED';

export interface MessagingStatusDto {
  sms: {
    enabled: boolean;
    provider: string | null;
    /** The sending phone as the provider last saw it; null when unknown. */
    device: { id: string; enabled: boolean; lastSeenAt: string | null; network: string | null } | null;
    /** Why the phone or account could not be checked (bad key, provider down). */
    deviceError: string | null;
    /** Credit left with the SMS provider, in KES, when it reports one. */
    balance: number | null;
  };
  email: { enabled: boolean; provider: string | null; from: string };
  /** The last 24 hours, by outcome. */
  last24h: { sent: number; failed: number; skipped: number };
}

/** One text or e-mail attempt. The message text itself is never stored. */
export interface OutboundMessageDto {
  id: string;
  channel: MessageChannel;
  purpose: string;
  recipient: string;
  status: MessageStatus;
  provider: string | null;
  error: string | null;
  organizationName: string | null;
  createdAt: Instant;
  sentAt: Instant | null;
}
