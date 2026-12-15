import {
  ATTENDANCE_STATUSES,
  EXPENSE_CATEGORIES,
  INCIDENT_SEVERITIES,
  INCIDENT_TYPES,
  MAINTENANCE_STATUSES,
  MAINTENANCE_TYPES,
  MOTORBIKE_CONDITIONS,
  MOTORBIKE_DOCUMENT_TYPES,
  MOTORBIKE_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  RIDER_DOCUMENT_TYPES,
  RIDER_STATUSES,
} from '@bodamanager/shared';

export const humanise = (v: string) => v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, ' ');
const opts = (values: readonly string[], labels: Record<string, string> = {}) => values.map((v) => ({ value: v, label: labels[v] ?? humanise(v) }));

export const METHOD_LABELS: Record<string, string> = { MPESA: 'M-Pesa', CASH: 'Cash', BANK_TRANSFER: 'Bank transfer', OTHER: 'Other' };
export const methodOptions = opts(PAYMENT_METHODS, METHOD_LABELS);
export const paymentStatusOptions = opts(PAYMENT_STATUSES, { PENDING: 'Awaiting confirmation' });
export const riderStatusOptions = opts(RIDER_STATUSES, { SICK_OFF: 'Sick-off' });
export const motorbikeStatusOptions = opts(MOTORBIKE_STATUSES, { UNDER_MAINTENANCE: 'Under maintenance' });
export const conditionOptions = opts(MOTORBIKE_CONDITIONS);
export const expenseCategoryOptions = opts(EXPENSE_CATEGORIES);
export const incidentTypeOptions = opts(INCIDENT_TYPES);
export const severityOptions = opts(INCIDENT_SEVERITIES);
export const maintenanceTypeOptions = opts(MAINTENANCE_TYPES);
export const maintenanceStatusOptions = opts(MAINTENANCE_STATUSES);
export const riderDocumentTypeOptions = opts(RIDER_DOCUMENT_TYPES, { PSV_BADGE: 'PSV badge', GOOD_CONDUCT: 'Certificate of good conduct' });
export const motorbikeDocumentTypeOptions = opts(MOTORBIKE_DOCUMENT_TYPES);
export const attendanceStatuses = ATTENDANCE_STATUSES;
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const weekdayOptions = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((label, value) => ({ label, value }));

export function todayInTz(tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export function addDaysIso(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Money string → number of whole currency units for charts. */
export const num = (v: string | null | undefined) => (v ? Number(v) : 0);
