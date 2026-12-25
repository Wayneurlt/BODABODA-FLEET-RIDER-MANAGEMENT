/** Stable error codes returned in `{ error: { code } }`. Clients switch on these, never on messages. */
export const ERROR_CODES = [
  'VALIDATION_FAILED',
  'INVALID_CREDENTIALS',
  'ACCOUNT_DISABLED',
  'PASSWORD_CHANGE_REQUIRED',
  'SESSION_REVOKED',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'ORG_SUSPENDED',
  'ORG_REQUIRED',
  'PLAN_LIMIT_REACHED',
  'SUBSCRIPTION_INACTIVE',
  /** Per-bike billing: every paid bike is in use; pay for one more to add a bike. */
  'BIKE_NOT_PAID',
  /** Paying online is not set up, or Paystack could not be reached. */
  'PAYMENT_PROVIDER_UNAVAILABLE',
  'PAYMENT_ALREADY_PROCESSED',
  'DUPLICATE_REFERENCE',
  'AMOUNT_EXCEEDS_LIMIT',
  'CUSTOM_AMOUNT_NOT_ALLOWED',
  'RIDER_NOT_ELIGIBLE',
  'RIDER_ALREADY_ASSIGNED',
  'MOTORBIKE_NOT_ASSIGNABLE',
  'OVERLAPPING_REQUEST',
  'INVALID_TRANSITION',
  'CONFLICT',
  'RATE_LIMITED',
  'MAINTENANCE_MODE',
  'INTERNAL_ERROR',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ApiErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

export interface Paginated<T> {
  data: T[];
  meta: { page: number; pageSize: number; total: number };
}
