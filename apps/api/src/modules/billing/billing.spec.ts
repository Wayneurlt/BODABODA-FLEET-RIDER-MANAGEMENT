import { createHmac } from 'node:crypto';
import { perBikePrices, proratedCents } from '../../services/plan-limits.service';
import { paystackSignatureValid } from './paystack';

const DAY = 86_400_000;

describe('per-bike pricing', () => {
  const plan = { monthlyPrice: '150.00', annualPrice: '1500.00' };

  it("uses the plan's price unless the admin set one for this owner", () => {
    expect(perBikePrices({ customMonthlyPrice: null, customAnnualPrice: null }, plan)).toEqual({ monthly: 15_000, annual: 150_000, custom: false });
    expect(perBikePrices({ customMonthlyPrice: '100.00', customAnnualPrice: null }, plan)).toEqual({ monthly: 10_000, annual: 150_000, custom: true });
    expect(perBikePrices(null, plan).custom).toBe(false);
  });

  it('charges for the part of the period that is left, rounded up to whole shillings', () => {
    // The period ends 31 Jan; its month is the 31 days from 31 Dec.
    const end = new Date('2027-01-31T00:00:00Z');
    expect(proratedCents(15_000, 'MONTHLY', new Date('2026-12-31T00:00:00Z'), end)).toBe(15_000);
    // 15.5 of 31 days left: exactly half, KES 75.
    expect(proratedCents(15_000, 'MONTHLY', new Date('2027-01-15T12:00:00Z'), end)).toBe(7_500);
    // 10 of 31 days: KES 48.39 rounds up to KES 49.
    const ten = proratedCents(15_000, 'MONTHLY', new Date('2027-01-21T00:00:00Z'), end);
    expect(ten).toBe(4_900);
    // February's period is 28 days: the first day still costs the full price, never more.
    expect(proratedCents(15_000, 'MONTHLY', new Date('2027-02-28T00:00:00Z'), new Date('2027-03-28T00:00:00Z'))).toBe(15_000);
    // Two bikes cost twice as much.
    expect(proratedCents(15_000, 'MONTHLY', new Date('2027-01-21T00:00:00Z'), end, 2)).toBe(9_800);
  });

  it('never charges less than KES 10, or nothing once the period has ended', () => {
    const now = new Date('2027-01-01T00:00:00Z');
    expect(proratedCents(15_000, 'MONTHLY', now, new Date(now.getTime() + 60_000))).toBe(1_000);
    expect(proratedCents(500, 'MONTHLY', now, new Date(now.getTime() + 60_000))).toBe(500);
    expect(proratedCents(15_000, 'MONTHLY', now, new Date(now.getTime() - DAY))).toBe(0);
    expect(proratedCents(0, 'ANNUAL', now, new Date(now.getTime() + 100 * DAY))).toBe(0);
  });

  it('prices a yearly bike by the share of the year left', () => {
    const now = new Date('2027-01-01T00:00:00Z');
    expect(proratedCents(150_000, 'ANNUAL', now, new Date('2028-01-01T00:00:00Z'))).toBe(150_000);
    // 3 months of a 365-day year (90 days): KES 369.86 rounds up to KES 370.
    expect(proratedCents(150_000, 'ANNUAL', new Date('2027-10-03T00:00:00Z'), new Date('2028-01-01T00:00:00Z'))).toBe(37_000);
  });
});

describe('Paystack webhook signature', () => {
  const secret = 'sk_test_abc123';
  const body = Buffer.from('{"event":"charge.success","data":{"reference":"EP-x"}}');
  const good = createHmac('sha512', secret).update(body).digest('hex');

  it('accepts a body signed with the secret key', () => {
    expect(paystackSignatureValid(secret, body, good)).toBe(true);
  });

  it('rejects a changed body, a wrong key, or a missing signature', () => {
    expect(paystackSignatureValid(secret, Buffer.from(body.toString().replace('EP-x', 'EP-y')), good)).toBe(false);
    expect(paystackSignatureValid('sk_test_other', body, good)).toBe(false);
    expect(paystackSignatureValid(secret, body, undefined)).toBe(false);
    expect(paystackSignatureValid(secret, undefined, good)).toBe(false);
    expect(paystackSignatureValid(secret, body, 'not-hex')).toBe(false);
  });
});
