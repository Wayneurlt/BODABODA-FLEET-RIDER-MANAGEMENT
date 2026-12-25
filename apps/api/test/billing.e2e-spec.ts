import { createHmac } from 'node:crypto';
import request from 'supertest';
import { hashPassword } from '../src/services/org-factory.service';
import { bootApp, login, registerOwner, setBillingEnforced, addManager, type Owner, type TestApp } from './helpers';

// Paystack is never called for real: fetch to api.paystack.co is answered here.
const SECRET = 'sk_test_e2e_billing_secret';
process.env.PAYSTACK_SECRET_KEY = SECRET;

const DAY = 86_400_000;
/** What Paystack's verify answers, per reference: amount in cents. */
const paystack = new Map<string, { status: string; amount: number; currency?: string; channel?: string }>();
const initialized: Array<{ reference: string; amount: string; email: string; callback_url: string }> = [];
const realFetch = global.fetch;

beforeAll(() => {
  jest.spyOn(global, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith('https://api.paystack.co/')) return realFetch(input, init);
    if (url.endsWith('/transaction/initialize')) {
      const body = JSON.parse(String(init?.body));
      initialized.push(body);
      return new Response(JSON.stringify({ status: true, data: { authorization_url: `https://checkout.paystack.com/${body.reference}`, reference: body.reference } }));
    }
    const ref = decodeURIComponent(url.split('/transaction/verify/')[1] ?? '');
    const tx = paystack.get(ref);
    if (!tx) return new Response(JSON.stringify({ status: false, message: 'Transaction reference not found' }), { status: 400 });
    return new Response(
      JSON.stringify({ status: true, data: { reference: ref, status: tx.status, amount: tx.amount, currency: tx.currency ?? 'KES', channel: tx.channel ?? 'mobile_money', paid_at: new Date().toISOString() } }),
    );
  });
});
afterAll(() => jest.restoreAllMocks());

const bike = (owner: Owner, plate: string) => owner.post('/org/motorbikes', { registrationNumber: plate, make: 'TVS', model: 'HLX' });
function webhook(t: TestApp, body: object, secret = SECRET) {
  const raw = JSON.stringify(body);
  return request(t.http)
    .post('/api/v1/billing/paystack/webhook')
    .set('Content-Type', 'application/json')
    .set('x-paystack-signature', createHmac('sha512', secret).update(raw).digest('hex'))
    .send(raw);
}

describe('Per-bike billing with Paystack', () => {
  let t: TestApp;
  let owner: Owner;

  beforeAll(async () => {
    t = await bootApp();
    await setBillingEnforced(t, true);
    owner = await registerOwner(t, 'Billing Fleet');
  });
  afterAll(async () => {
    await setBillingEnforced(t, false);
    await t.close();
  });

  it('a new owner starts a free trial on the per-bike price and can add any number of bikes', async () => {
    const b = await owner.get('/org/billing').expect(200);
    expect(b.body).toMatchObject({ enforced: true, onlinePayments: true, status: 'TRIALING', canAddBikeFree: true, pricePerBike: { monthly: '150.00', annual: '1500.00' } });
    await bike(owner, 'KMBA 001A').expect(201);
    await bike(owner, 'KMBA 002A').expect(201);
    const org = await owner.get('/org').expect(200);
    expect(org.body.subscription.plan.code).toBe('PER_BIKE');
  });

  it('after the trial the owner pays for at least the bikes they have, and the payment is checked with Paystack', async () => {
    await t.prisma.subscription.updateMany({ where: { organizationId: owner.orgId }, data: { status: 'EXPIRED', currentPeriodEnd: new Date(t.clock.now().getTime() - DAY) } });
    await bike(owner, 'KMBA 003A').expect(402);

    const tooFew = await owner.post('/org/billing/checkout', { kind: 'RENEW', billingCycle: 'MONTHLY', bikes: 1 }).expect(400);
    expect(tooFew.body.error.code).toBe('VALIDATION_FAILED');

    const res = await owner.post('/org/billing/checkout', { kind: 'RENEW', billingCycle: 'MONTHLY', bikes: 2 }).expect(201);
    expect(res.body).toMatchObject({ amount: '300.00' });
    expect(res.body.authorizationUrl).toMatch(/^https:\/\/checkout\.paystack\.com\//);
    const sent = initialized.at(-1)!;
    expect(sent).toMatchObject({ amount: '30000', reference: res.body.reference });
    expect(sent.callback_url).toMatch(/\/billing$/);
    // No e-mail on the account: Paystack gets a label address, never nothing.
    expect(sent.email).toMatch(/@owners\.endeshapay\.com$/);

    // Owner back from Paystack before the money settled: still pending, nothing applied.
    paystack.set(res.body.reference, { status: 'ongoing', amount: 30_000 });
    const pending = await owner.post('/org/billing/verify', { reference: res.body.reference }).expect(200);
    expect(pending.body.status).toBe('PENDING');

    paystack.set(res.body.reference, { status: 'success', amount: 30_000 });
    const paid = await owner.post('/org/billing/verify', { reference: res.body.reference }).expect(200);
    expect(paid.body.status).toBe('PAID');
    expect(paid.body.billing).toMatchObject({ status: 'ACTIVE', bikesPaid: 2, bikesInUse: 2, canAddBikeFree: false, billingCycle: 'MONTHLY' });
    expect(paid.body.billing.payments[0]).toMatchObject({ amount: '300.00', method: 'MPESA', provider: 'paystack', bikes: 2 });

    // Verifying again (or the webhook arriving later) never applies it twice.
    await owner.post('/org/billing/verify', { reference: res.body.reference }).expect(200);
    await webhook(t, { event: 'charge.success', data: { reference: res.body.reference } }).expect(200);
    expect(await t.prisma.subscriptionPayment.count({ where: { organizationId: owner.orgId } })).toBe(1);
    const sub = await t.prisma.subscription.findFirstOrThrow({ where: { organizationId: owner.orgId, status: 'ACTIVE' } });
    expect(Math.round((sub.currentPeriodEnd.getTime() - t.clock.now().getTime()) / DAY)).toBeGreaterThanOrEqual(28);
    expect(sub.bikes).toBe(2);
  });

  it('a bike beyond those paid for is blocked until it is paid for, for the rest of the period', async () => {
    const blocked = await bike(owner, 'KMBA 003A').expect(402);
    expect(blocked.body.error.code).toBe('BIKE_NOT_PAID');

    const b = await owner.get('/org/billing').expect(200);
    expect(Number(b.body.addBikePrice)).toBeGreaterThan(0);
    expect(Number(b.body.addBikePrice)).toBeLessThanOrEqual(150);

    const res = await owner.post('/org/billing/checkout', { kind: 'ADD_BIKES', bikes: 1, returnTo: 'add-bike' }).expect(201);
    expect(res.body.amount).toBe(b.body.addBikePrice);
    expect(initialized.at(-1)!.callback_url).toMatch(/\/motorbikes\/new$/);

    // Paystack's webhook applies it, even if the owner never comes back to the app.
    paystack.set(res.body.reference, { status: 'success', amount: Math.round(Number(res.body.amount) * 100), channel: 'card' });
    await webhook(t, { event: 'charge.success', data: { reference: res.body.reference } }).expect(200);
    const after = await owner.get('/org/billing').expect(200);
    expect(after.body).toMatchObject({ bikesPaid: 3, canAddBikeFree: true });
    await bike(owner, 'KMBA 003A').expect(201);
    await bike(owner, 'KMBA 004A').expect(402);
  });

  it('paying ahead covers the bikes already paid for; more bikes are added first, never free until the next period', async () => {
    const more = await owner.post('/org/billing/checkout', { kind: 'RENEW', billingCycle: 'MONTHLY', bikes: 4 }).expect(400);
    expect(more.body.error.code).toBe('VALIDATION_FAILED');
    await owner.post('/org/billing/checkout', { kind: 'RENEW', billingCycle: 'MONTHLY', bikes: 3 }).expect(201);
  });

  it('an owner on an older plan paid a year ahead who moves to per-bike starts a fresh month, so an extra bike costs at most a month', async () => {
    const older = await registerOwner(t, 'Older Plan Fleet');
    const growth = await t.prisma.subscriptionPlan.findUniqueOrThrow({ where: { code: 'GROWTH' } });
    const yearOut = new Date(t.clock.now().getTime() + 355 * DAY);
    await t.prisma.subscription.updateMany({ where: { organizationId: older.orgId }, data: { planId: growth.id, status: 'ACTIVE', billingCycle: 'ANNUAL', currentPeriodEnd: yearOut } });
    await bike(older, 'KOLD 001A').expect(201);

    const res = await older.post('/org/billing/checkout', { kind: 'RENEW', billingCycle: 'MONTHLY', bikes: 1 }).expect(201);
    paystack.set(res.body.reference, { status: 'success', amount: 15_000 });
    const paid = await older.post('/org/billing/verify', { reference: res.body.reference }).expect(200);
    expect(paid.body.status).toBe('PAID');
    const days = (new Date(paid.body.billing.currentPeriodEnd).getTime() - t.clock.now().getTime()) / DAY;
    expect(days).toBeGreaterThanOrEqual(27);
    expect(days).toBeLessThanOrEqual(32);
    expect(Number(paid.body.billing.addBikePrice)).toBeLessThanOrEqual(150);
  });

  it('rejects a forged webhook and never applies a payment for the wrong amount', async () => {
    const res = await owner.post('/org/billing/checkout', { kind: 'ADD_BIKES', bikes: 1 }).expect(201);
    await webhook(t, { event: 'charge.success', data: { reference: res.body.reference } }, 'sk_test_someone_else').expect(401);

    paystack.set(res.body.reference, { status: 'success', amount: 100 }); // KES 1 paid instead of the price
    const v = await owner.post('/org/billing/verify', { reference: res.body.reference }).expect(200);
    expect(v.body.status).toBe('FAILED');
    expect(v.body.billing.bikesPaid).toBe(3);
  });

  it('only the owner pays; another business cannot see or confirm this payment', async () => {
    const manager = await addManager(t, owner);
    await manager.get('/org/billing').expect(200);
    await manager.post('/org/billing/checkout', { kind: 'ADD_BIKES', bikes: 1 }).expect(403);

    const other = await registerOwner(t, 'Other Fleet');
    const mine = await t.prisma.billingCheckout.findFirstOrThrow({ where: { organizationId: owner.orgId } });
    await other.post('/org/billing/verify', { reference: mine.reference }).expect(404);
  });

  it("the admin sets a special price per bike, the bikes paid for and free days for one owner", async () => {
    const email = `billing-admin-${Date.now()}@example.com`;
    await t.prisma.user.create({ data: { email, fullName: 'Admin', passwordHash: await hashPassword('Admin2026pass'), platformRole: 'SUPER_ADMIN' } });
    const token = await login(t, email, 'Admin2026pass', 'admin');
    const sub = await t.prisma.subscription.findFirstOrThrow({ where: { organizationId: owner.orgId, status: 'ACTIVE' } });

    await request(t.http)
      .patch(`/api/v1/admin/subscriptions/${sub.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ customMonthlyPrice: '100', customAnnualPrice: null, bikes: 5, freeDays: 10 })
      .expect(200);
    const b = await owner.get('/org/billing').expect(200);
    expect(b.body).toMatchObject({ bikesPaid: 5, pricePerBike: { monthly: '100.00', annual: '1500.00' }, canAddBikeFree: true });
    const updated = await t.prisma.subscription.findUniqueOrThrow({ where: { id: sub.id } });
    expect(updated.currentPeriodEnd.getTime() - sub.currentPeriodEnd.getTime()).toBe(10 * DAY);
    expect(String(updated.amount)).toBe('500');

    // Back to the normal price.
    await request(t.http).patch(`/api/v1/admin/subscriptions/${sub.id}`).set('Authorization', `Bearer ${token}`).send({ customMonthlyPrice: null }).expect(200);
    expect((await owner.get('/org/billing').expect(200)).body.pricePerBike.monthly).toBe('150.00');
  });

  it('changing only the prices keeps the free trial and the rest of the price list as they are', async () => {
    const email = `pricing-admin-${Date.now()}@example.com`;
    await t.prisma.user.create({ data: { email, fullName: 'Admin', passwordHash: await hashPassword('Admin2026pass'), platformRole: 'SUPER_ADMIN' } });
    const token = await login(t, email, 'Admin2026pass', 'admin');
    const plan = await t.prisma.subscriptionPlan.findUniqueOrThrow({ where: { code: 'PER_BIKE' } });
    const patch = (body: object) => request(t.http).patch(`/api/v1/admin/plans/${plan.id}`).set('Authorization', `Bearer ${token}`).send(body).expect(200);
    await patch({ trialDays: 3 });
    const res = await patch({ monthlyPrice: '100', annualPrice: '1000' });
    expect(res.body).toMatchObject({ monthlyPrice: '100.00', annualPrice: '1000.00', trialDays: 3, isActive: true, sortOrder: plan.sortOrder });
    // Put the price list back for the other tests.
    await patch({ monthlyPrice: '150', annualPrice: '1500', trialDays: plan.trialDays });
  });

  it('while billing is off there is nothing to pay', async () => {
    await setBillingEnforced(t, false);
    const res = await owner.post('/org/billing/checkout', { kind: 'RENEW', billingCycle: 'ANNUAL', bikes: 5 }).expect(409);
    expect(res.body.error.code).toBe('CONFLICT');
    expect((await owner.get('/org/billing').expect(200)).body).toMatchObject({ enforced: false, canAddBikeFree: true });
    await setBillingEnforced(t, true);
  });
});
