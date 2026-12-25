import { createHmac } from 'node:crypto';
import { bikeBillingState, bikeGraceEnds, perBikePrices } from '../../services/plan-limits.service';
import { paystackSignatureValid } from './paystack';

const DAY = 86_400_000;

describe('per-bike pricing', () => {
  const plan = { monthlyPrice: '150.00', annualPrice: '1500.00' };

  it("uses the plan's price unless the admin set one for this owner", () => {
    expect(perBikePrices({ customMonthlyPrice: null, customAnnualPrice: null }, plan)).toEqual({ monthly: 15_000, annual: 150_000, custom: false });
    expect(perBikePrices({ customMonthlyPrice: '100.00', customAnnualPrice: null }, plan)).toEqual({ monthly: 10_000, annual: 150_000, custom: true });
    expect(perBikePrices(null, plan).custom).toBe(false);
  });

  it('a bike paid for is PAID, then DUE_SOON in its last 3 days', () => {
    const now = new Date('2026-12-11T09:00:00Z');
    const c = { enforced: true, perBike: true, trial: false, trialEndsAt: null, now };
    expect(bikeBillingState(new Date('2027-01-11T09:00:00Z'), c)).toBe('PAID');
    expect(bikeBillingState(new Date(now.getTime() + 2 * DAY), c)).toBe('DUE_SOON');
  });

  it('once its time runs out a bike keeps working for 3 days, then it is locked; never paid for is locked at once', () => {
    const now = new Date('2027-01-12T09:00:00Z');
    const c = { enforced: true, perBike: true, trial: false, trialEndsAt: null, now };
    expect(bikeBillingState(new Date(now.getTime() - DAY), c)).toBe('GRACE');
    expect(bikeGraceEnds(new Date(now.getTime() - DAY), 'GRACE')).toEqual(new Date(now.getTime() + 2 * DAY));
    expect(bikeBillingState(new Date(now.getTime() - 4 * DAY), c)).toBe('LOCKED');
    expect(bikeBillingState(null, c)).toBe('LOCKED');
  });

  it('nothing is locked in the free trial, while billing is off, or while an older plan is paid for', () => {
    const now = new Date('2027-01-12T09:00:00Z');
    const base = { enforced: true, perBike: true, trial: false, trialEndsAt: null, now };
    expect(bikeBillingState(null, { ...base, trial: true })).toBe('TRIAL');
    expect(bikeBillingState(null, { ...base, enforced: false })).toBe('TRIAL');
    expect(bikeBillingState(null, { ...base, perBike: false })).toBe('TRIAL');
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
