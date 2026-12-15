/**
 * Allowed status transitions. The API enforces them with conditional updates
 * (`UPDATE … WHERE status IN (from…)`), so concurrent requests cannot both succeed.
 */

type Machine<S extends string, A extends string> = Record<A, { from: readonly S[]; to: S }>;

export type PaymentStatusValue = 'PENDING' | 'APPROVED' | 'REJECTED' | 'DISPUTED' | 'REVERSED';
export type PaymentAction = 'approve' | 'reject' | 'dispute' | 'uphold' | 'reverse';

export const PAYMENT_TRANSITIONS: Machine<PaymentStatusValue, PaymentAction> = {
  approve: { from: ['PENDING', 'DISPUTED'], to: 'APPROVED' },
  reject: { from: ['PENDING'], to: 'REJECTED' },
  dispute: { from: ['REJECTED'], to: 'DISPUTED' },
  uphold: { from: ['DISPUTED'], to: 'REJECTED' },
  reverse: { from: ['APPROVED'], to: 'REVERSED' },
};

export type LeaveStatusValue = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
export type LeaveAction = 'approve' | 'reject' | 'cancel';

export const LEAVE_TRANSITIONS: Machine<LeaveStatusValue, LeaveAction> = {
  approve: { from: ['PENDING'], to: 'APPROVED' },
  reject: { from: ['PENDING'], to: 'REJECTED' },
  cancel: { from: ['PENDING'], to: 'CANCELLED' },
};

export type SickOffStatusValue =
  | 'PENDING'
  | 'CLARIFICATION_REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'CLOSED'
  | 'CANCELLED';
export type SickOffAction = 'approve' | 'reject' | 'requestClarification' | 'respond' | 'recordReturn' | 'cancel';

export const SICK_OFF_TRANSITIONS: Machine<SickOffStatusValue, SickOffAction> = {
  approve: { from: ['PENDING', 'CLARIFICATION_REQUESTED'], to: 'APPROVED' },
  reject: { from: ['PENDING', 'CLARIFICATION_REQUESTED'], to: 'REJECTED' },
  requestClarification: { from: ['PENDING'], to: 'CLARIFICATION_REQUESTED' },
  respond: { from: ['CLARIFICATION_REQUESTED'], to: 'PENDING' },
  recordReturn: { from: ['APPROVED'], to: 'CLOSED' },
  cancel: { from: ['PENDING', 'CLARIFICATION_REQUESTED'], to: 'CANCELLED' },
};

export function canTransition<S extends string, A extends string>(
  machine: Machine<S, A>,
  action: A,
  current: S,
): boolean {
  return machine[action].from.includes(current);
}
