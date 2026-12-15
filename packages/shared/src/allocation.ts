/**
 * Allocation engine (rules P3–P5). Pure functions: the API wraps them in a DB transaction
 * with row locks; tests exercise them directly.
 */
import type { Cents } from './money';

export type ObligationStatusValue = 'OPEN' | 'PARTIALLY_SETTLED' | 'SETTLED' | 'WAIVED';

export interface OpenObligation {
  id: string;
  /** ISO instant or YYYY-MM-DD; only used for ordering. */
  dueAt: string;
  amountDueCents: Cents;
  amountAdjustedCents: Cents;
  amountSettledCents: Cents;
}

export interface AllocationLine {
  obligationId: string;
  amountCents: Cents;
}

export interface AllocationResult {
  allocations: AllocationLine[];
  remainderCents: Cents;
}

export function effectiveDueCents(o: Pick<OpenObligation, 'amountDueCents' | 'amountAdjustedCents'>): Cents {
  return Math.max(0, o.amountDueCents + o.amountAdjustedCents);
}

export function outstandingCents(o: Pick<OpenObligation, 'amountDueCents' | 'amountAdjustedCents' | 'amountSettledCents'>): Cents {
  return Math.max(0, effectiveDueCents(o) - o.amountSettledCents);
}

/**
 * Allocate `amountCents` to obligations oldest-first. Obligations with nothing outstanding
 * are skipped. Anything left over is returned as `remainderCents` (rider credit).
 */
export function allocateFifo(amountCents: Cents, obligations: OpenObligation[]): AllocationResult {
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    throw new Error('Allocation amount must be a positive integer number of cents');
  }
  const ordered = [...obligations].sort((a, b) =>
    a.dueAt === b.dueAt ? a.id.localeCompare(b.id) : a.dueAt < b.dueAt ? -1 : 1,
  );
  let remaining = amountCents;
  const allocations: AllocationLine[] = [];
  for (const o of ordered) {
    if (remaining === 0) break;
    const open = outstandingCents(o);
    if (open <= 0) continue;
    const take = Math.min(open, remaining);
    allocations.push({ obligationId: o.id, amountCents: take });
    remaining -= take;
  }
  return { allocations, remainderCents: remaining };
}

/**
 * Status after caches change. `wasWaived` keeps a fully waived obligation in WAIVED
 * (rather than SETTLED) so reports can tell "forgiven" from "paid".
 */
export function deriveObligationStatus(
  o: Pick<OpenObligation, 'amountDueCents' | 'amountAdjustedCents' | 'amountSettledCents'>,
  wasWaived = false,
): ObligationStatusValue {
  const due = effectiveDueCents(o);
  if (due === 0) return o.amountSettledCents > 0 ? 'SETTLED' : wasWaived || o.amountDueCents === 0 ? 'WAIVED' : 'SETTLED';
  if (o.amountSettledCents >= due) return 'SETTLED';
  if (o.amountSettledCents > 0) return 'PARTIALLY_SETTLED';
  return 'OPEN';
}

export interface BalanceSummary {
  outstandingCents: Cents;
  creditCents: Cents;
  /** outstanding − credit. Positive = rider owes; negative = rider is in credit. */
  netCents: Cents;
}

export function computeBalance(
  obligations: Pick<OpenObligation, 'amountDueCents' | 'amountAdjustedCents' | 'amountSettledCents'>[],
  creditCents: Cents,
): BalanceSummary {
  const outstanding = obligations.reduce((sum, o) => sum + outstandingCents(o), 0);
  return { outstandingCents: outstanding, creditCents, netCents: outstanding - creditCents };
}

export const MIN_DECLARATION_CENTS = 100; // KES 1
export const DECLARATION_FLOOR_MAX_CENTS = 5_000_000; // KES 50,000

/** Rule P5: max = max(outstanding + 7 × daily rate, KES 50,000). */
export function declarationLimits(input: { outstandingCents: Cents; dailyRateCents: Cents }): { minCents: Cents; maxCents: Cents } {
  return {
    minCents: MIN_DECLARATION_CENTS,
    maxCents: Math.max(input.outstandingCents + 7 * input.dailyRateCents, DECLARATION_FLOOR_MAX_CENTS),
  };
}

export interface SuggestionChip {
  key: 'today' | 'today_plus_balance' | 'balance' | 'week';
  label: string;
  amountCents: Cents;
}

/** Suggested amounts for the rider "I've paid" screen. Deduplicated, positive only. */
export function paymentSuggestions(input: {
  todayRemainingCents: Cents;
  outstandingCents: Cents;
  dailyRateCents: Cents;
  pendingCents: Cents;
}): SuggestionChip[] {
  const owedAfterPending = Math.max(0, input.outstandingCents - input.pendingCents);
  const candidates: SuggestionChip[] = [
    { key: 'today', label: "Today's target", amountCents: Math.min(input.todayRemainingCents, owedAfterPending || input.todayRemainingCents) },
    { key: 'balance', label: 'Clear my balance', amountCents: owedAfterPending },
    { key: 'week', label: 'One week ahead', amountCents: input.dailyRateCents * 7 },
  ];
  const seen = new Set<number>();
  return candidates.filter((c) => {
    if (c.amountCents <= 0 || seen.has(c.amountCents)) return false;
    seen.add(c.amountCents);
    return true;
  });
}
