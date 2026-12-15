import { describe, expect, it } from 'vitest';
import { formatMoney, fromCents, normaliseMoney, sumCents, toCents } from '../src/money';

describe('money', () => {
  it('parses decimal strings into integer cents without float drift', () => {
    expect(toCents('1500')).toBe(150_000);
    expect(toCents('1500.5')).toBe(150_050);
    expect(toCents('0.10')).toBe(10);
    expect(toCents('-20.05')).toBe(-2005);
    expect(toCents(0.1 + 0.2)).toBe(30); // number input rounded to 2dp first
    expect(toCents({ toString: () => '99.99' })).toBe(9999);
  });

  it('rejects malformed or over-precise amounts', () => {
    expect(() => toCents('12.345')).toThrow();
    expect(() => toCents('abc')).toThrow();
    expect(() => toCents('1e5')).toThrow();
  });

  it('round-trips cents to canonical strings', () => {
    expect(fromCents(150_000)).toBe('1500.00');
    expect(fromCents(5)).toBe('0.05');
    expect(fromCents(-2005)).toBe('-20.05');
    expect(normaliseMoney('7')).toBe('7.00');
    expect(() => fromCents(1.5)).toThrow();
  });

  it('sums exactly', () => {
    // 0.1 + 0.2 in floats is 0.30000000000000004; in cents it is exact.
    expect(fromCents(sumCents([toCents('0.10'), toCents('0.20')]))).toBe('0.30');
  });

  it('formats KES for display', () => {
    expect(formatMoney('1500.00')).toBe('KES 1,500');
    expect(formatMoney('1500.50')).toBe('KES 1,500.50');
    expect(formatMoney('-200')).toBe('−KES 200');
    expect(formatMoney('200', { signed: true })).toBe('+KES 200');
    expect(formatMoney(null)).toBe('—');
  });
});
