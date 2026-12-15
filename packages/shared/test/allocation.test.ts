import { describe, expect, it } from 'vitest';
import {
  allocateFifo,
  computeBalance,
  declarationLimits,
  deriveObligationStatus,
  paymentSuggestions,
  type OpenObligation,
} from '../src/allocation';

const ob = (id: string, dueAt: string, due: number, settled = 0, adjusted = 0): OpenObligation => ({
  id,
  dueAt,
  amountDueCents: due,
  amountAdjustedCents: adjusted,
  amountSettledCents: settled,
});

describe('allocateFifo', () => {
  const obligations = [
    ob('c', '2026-03-03', 50_000),
    ob('a', '2026-03-01', 50_000),
    ob('b', '2026-03-02', 50_000, 20_000),
  ];

  it('settles the oldest obligation first', () => {
    const r = allocateFifo(50_000, obligations);
    expect(r.allocations).toEqual([{ obligationId: 'a', amountCents: 50_000 }]);
    expect(r.remainderCents).toBe(0);
  });

  it('splits a payment across obligations (partial payment of the last one)', () => {
    const r = allocateFifo(70_000, obligations);
    expect(r.allocations).toEqual([
      { obligationId: 'a', amountCents: 50_000 },
      { obligationId: 'b', amountCents: 20_000 }, // b had 300 KES open; 200 KES fits
    ]);
    expect(r.remainderCents).toBe(0);
  });

  it('respects existing partial settlements', () => {
    const r = allocateFifo(130_000, obligations);
    expect(r.allocations).toEqual([
      { obligationId: 'a', amountCents: 50_000 },
      { obligationId: 'b', amountCents: 30_000 },
      { obligationId: 'c', amountCents: 50_000 },
    ]);
    expect(r.remainderCents).toBe(0);
  });

  it('returns overpayments as credit (advance payment)', () => {
    const r = allocateFifo(200_000, obligations);
    expect(r.remainderCents).toBe(200_000 - 130_000);
  });

  it('treats a payment with no open obligations as pure credit', () => {
    expect(allocateFifo(10_000, [])).toEqual({ allocations: [], remainderCents: 10_000 });
  });

  it('skips waived / fully adjusted obligations', () => {
    const r = allocateFifo(10_000, [ob('w', '2026-03-01', 50_000, 0, -50_000), ob('x', '2026-03-02', 10_000)]);
    expect(r.allocations).toEqual([{ obligationId: 'x', amountCents: 10_000 }]);
  });

  it('is deterministic for equal due dates (tie-break by id)', () => {
    const r = allocateFifo(10_000, [ob('z', '2026-03-01', 10_000), ob('m', '2026-03-01', 10_000)]);
    expect(r.allocations[0]!.obligationId).toBe('m');
  });

  it('rejects non-positive or fractional amounts', () => {
    expect(() => allocateFifo(0, obligations)).toThrow();
    expect(() => allocateFifo(-5, obligations)).toThrow();
    expect(() => allocateFifo(1.5, obligations)).toThrow();
  });

  it('never allocates more than the payment amount', () => {
    for (const amount of [1, 999, 50_000, 50_001, 129_999, 500_000]) {
      const r = allocateFifo(amount, obligations);
      const allocated = r.allocations.reduce((s, a) => s + a.amountCents, 0);
      expect(allocated + r.remainderCents).toBe(amount);
      expect(r.allocations.every((a) => a.amountCents > 0)).toBe(true);
    }
  });
});

describe('deriveObligationStatus', () => {
  it('maps settlement levels to statuses', () => {
    expect(deriveObligationStatus(ob('a', 'x', 50_000))).toBe('OPEN');
    expect(deriveObligationStatus(ob('a', 'x', 50_000, 1))).toBe('PARTIALLY_SETTLED');
    expect(deriveObligationStatus(ob('a', 'x', 50_000, 50_000))).toBe('SETTLED');
    expect(deriveObligationStatus(ob('a', 'x', 50_000, 0, -50_000), true)).toBe('WAIVED');
    expect(deriveObligationStatus(ob('a', 'x', 0))).toBe('WAIVED');
  });

  it('accounts for penalties (positive adjustments)', () => {
    expect(deriveObligationStatus(ob('a', 'x', 50_000, 50_000, 10_000))).toBe('PARTIALLY_SETTLED');
  });

  it('re-opens after a reversal removes the settlement', () => {
    expect(deriveObligationStatus(ob('a', 'x', 50_000, 0))).toBe('OPEN');
  });
});

describe('computeBalance', () => {
  it('nets outstanding against credit', () => {
    const b = computeBalance([ob('a', 'x', 50_000, 20_000), ob('b', 'y', 50_000)], 10_000);
    expect(b).toEqual({ outstandingCents: 80_000, creditCents: 10_000, netCents: 70_000 });
  });

  it('reports credit as a negative net', () => {
    expect(computeBalance([], 25_000).netCents).toBe(-25_000);
  });
});

describe('declaration limits and suggestions', () => {
  it('applies the KES 50,000 floor and the 7-day headroom', () => {
    expect(declarationLimits({ outstandingCents: 0, dailyRateCents: 50_000 }).maxCents).toBe(5_000_000);
    expect(declarationLimits({ outstandingCents: 5_000_000, dailyRateCents: 100_000 }).maxCents).toBe(5_700_000);
  });

  it('suggests today, balance and a week ahead without duplicates', () => {
    const chips = paymentSuggestions({ todayRemainingCents: 50_000, outstandingCents: 70_000, dailyRateCents: 50_000, pendingCents: 0 });
    expect(chips.map((c) => [c.key, c.amountCents])).toEqual([
      ['today', 50_000],
      ['balance', 70_000],
      ['week', 350_000],
    ]);
  });

  it('subtracts pending declarations from the balance chip', () => {
    const chips = paymentSuggestions({ todayRemainingCents: 50_000, outstandingCents: 70_000, dailyRateCents: 50_000, pendingCents: 70_000 });
    expect(chips.find((c) => c.key === 'balance')).toBeUndefined();
  });
});
