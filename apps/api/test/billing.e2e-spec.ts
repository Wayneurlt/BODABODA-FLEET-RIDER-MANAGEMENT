import { createHmac } from 'node:crypto';
import request from 'supertest';
import { addCycle, hashPassword } from '../src/services/org-factory.service';
import { bootApp, declare, login, registerOwner, riderWithSchedule, setBillingEnforced, addManager, type Owner, type RiderFixture, type TestApp } from './helpers';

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
/** Pays for the bikes through the mocked Paystack and confirms it from the browser. */
async function pay(owner: Owner, motorbikeIds: string[], billingCycle: 'MONTHLY' | 'ANNUAL' = 'MONTHLY') {
  const res = await owner.post('/org/billing/checkout', { motorbikeIds, billingCycle }).expect(201);
  paystack.set(res.body.reference, { status: 'success', amount: Math.round(Number(res.body.amount) * 100) });
  const v = await owner.post('/org/billing/verify', { reference: res.body.reference }).expect(200);
  expect(v.body.status).toBe('PAID');
  return v.body;
}
type Billing = { bikes: Array<{ id: string; state: string; paidUntil: string | null; graceEndsAt: string | null }> };
const stateOf = (billing: Billing, id: string) => billing.bikes.find((b) => b.id === id)!;
/** Ends the owner's free trial (as if its last day has passed). */
const endTrial = (t: TestApp, owner: Owner) =>
  t.prisma.subscription.updateMany({ where: { organizationId: owner.orgId }, data: { currentPeriodEnd: new Date(t.clock.now().getTime() - DAY) } });

async function admin(t: TestApp) {
  const email = `billing-admin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
  await t.prisma.user.create({ data: { email, fullName: 'Admin', passwordHash: await hashPassword('Admin2026pass'), platformRole: 'SUPER_ADMIN' } });
  const token = await login(t, email, 'Admin2026pass', 'admin');
  return {
    patch: (path: string, body: object) => request(t.http).patch(`/api/v1${path}`).set('Authorization', `Bearer ${token}`).send(body),
    post: (path: string, body: object) => request(t.http).post(`/api/v1${path}`).set('Authorization', `Bearer ${token}`).send(body),
  };
}

describe('Per-bike billing: each bike paid for on its own', () => {
  let t: TestApp;
  let owner: Owner;
  let rider: RiderFixture;
  let newBike: string;

  beforeAll(async () => {
    t = await bootApp();
    await setBillingEnforced(t, true);
    owner = await registerOwner(t, 'Billing Fleet');
  });
  afterAll(async () => {
    await setBillingEnforced(t, false);
    await t.close();
  });

  it('in the free trial every bike works without paying', async () => {
    rider = await riderWithSchedule(t, owner);
    const b = await owner.get('/org/billing').expect(200);
    expect(b.body).toMatchObject({ enforced: true, onlinePayments: true, perBike: true, trial: true, needsPayment: 0, pricePerBike: { monthly: '150.00', annual: '1500.00' } });
    expect(stateOf(b.body, rider.motorbikeId).state).toBe('TRIAL');
    expect((await owner.get('/org').expect(200)).body.subscription.plan.code).toBe('PER_BIKE');
  });

  it('after the trial a bike not paid for is locked: no rider and no payments, but it can still be added', async () => {
    await endTrial(t, owner);
    const b = await owner.get('/org/billing').expect(200);
    expect(b.body).toMatchObject({ trial: false, needsPayment: 1 });
    expect(stateOf(b.body, rider.motorbikeId).state).toBe('LOCKED');

    // The rider cannot send a payment, and the owner cannot record one, for a locked bike.
    const sent = await rider.me.post('/me/payments', { amount: '500.00', method: 'MPESA', transactionReference: 'QWE1234567' }).expect(402);
    expect(sent.body.error.code).toBe('BIKE_NOT_PAID');
    expect((await owner.post('/org/payments', { riderId: rider.riderId, amount: '500.00', method: 'CASH' }).expect(402)).body.error.code).toBe('BIKE_NOT_PAID');

    // Adding a bike is never refused; it starts locked, so it cannot be given to a rider yet.
    const added = await bike(owner, 'KMBA 001A').expect(201);
    newBike = added.body.id;
    const riderB = await owner
      .post('/org/riders', {
        fullName: 'Second Rider',
        phone: `+2547${String(Date.now()).slice(-8)}`,
        nationalId: String(20_000_000 + Math.floor(Math.random() * 9_999_999)),
        emergencyContactName: 'Kin',
        emergencyContactPhone: '+254799000111',
        employedOn: t.today,
      })
      .expect(201);
    const assign = await owner.post('/org/assignments', { riderId: riderB.body.rider.id, motorbikeId: newBike }).expect(402);
    expect(assign.body.error.code).toBe('BIKE_NOT_PAID');
  });

  it('a bike paid for on its own runs a month from the day it is paid for, and is unlocked', async () => {
    const res = await owner.post('/org/billing/checkout', { motorbikeIds: [newBike], billingCycle: 'MONTHLY', returnTo: 'bike' }).expect(201);
    expect(res.body.amount).toBe('150.00');
    const sent = initialized.at(-1)!;
    expect(sent).toMatchObject({ amount: '15000', reference: res.body.reference });
    expect(sent.callback_url).toMatch(new RegExp(`/motorbikes/${newBike}$`));
    expect(sent.email).toMatch(/@owners\.endeshapay\.com$/);

    // Back from Paystack before the money settled: nothing applied yet.
    paystack.set(res.body.reference, { status: 'ongoing', amount: 15_000 });
    expect((await owner.post('/org/billing/verify', { reference: res.body.reference }).expect(200)).body.status).toBe('PENDING');

    paystack.set(res.body.reference, { status: 'success', amount: 15_000 });
    const v = await owner.post('/org/billing/verify', { reference: res.body.reference }).expect(200);
    expect(v.body).toMatchObject({ status: 'PAID', motorbikeIds: [newBike] });
    const paid = stateOf(v.body.billing, newBike);
    expect(paid.state).toBe('PAID');
    expect(paid.paidUntil).toBe(addCycle(t.clock.now(), 'MONTHLY').toISOString());
    // The other bike is still locked.
    expect(stateOf(v.body.billing, rider.motorbikeId).state).toBe('LOCKED');
    expect(v.body.billing.payments[0]).toMatchObject({ amount: '150.00', method: 'MPESA', provider: 'paystack', bikes: 1 });

    // Applied once, however often it is confirmed.
    await owner.post('/org/billing/verify', { reference: res.body.reference }).expect(200);
    await webhook(t, { event: 'charge.success', data: { reference: res.body.reference } }).expect(200);
    expect(await t.prisma.subscriptionPayment.count({ where: { organizationId: owner.orgId } })).toBe(1);
  });

  it('the owner chooses which bikes to pay for, several at once; a bike paid early carries on from its own date', async () => {
    const before = (await t.prisma.motorbike.findUniqueOrThrow({ where: { id: newBike } })).paidUntil!;
    const v = await pay(owner, [rider.motorbikeId, newBike]);
    expect(v.billing.payments[0]).toMatchObject({ amount: '300.00', bikes: 2 });
    expect(stateOf(v.billing, rider.motorbikeId).paidUntil).toBe(addCycle(t.clock.now(), 'MONTHLY').toISOString());
    expect(stateOf(v.billing, newBike).paidUntil).toBe(addCycle(before, 'MONTHLY').toISOString());
    expect(v.billing.needsPayment).toBe(0);

    // Unlocked: payments go through again.
    await declare(rider, '500.00');
  });

  it('a bike whose time ran out keeps working for 3 days, then it is locked', async () => {
    await t.prisma.motorbike.update({ where: { id: rider.motorbikeId }, data: { paidUntil: new Date(t.clock.now().getTime() - DAY) } });
    const grace = stateOf((await owner.get('/org/billing').expect(200)).body, rider.motorbikeId);
    expect(grace.state).toBe('GRACE');
    expect(grace.graceEndsAt).toBe(new Date(t.clock.now().getTime() + 2 * DAY).toISOString());
    await declare(rider, '100.00');

    await t.prisma.motorbike.update({ where: { id: rider.motorbikeId }, data: { paidUntil: new Date(t.clock.now().getTime() - 4 * DAY) } });
    expect(stateOf((await owner.get('/org/billing').expect(200)).body, rider.motorbikeId).state).toBe('LOCKED');
    await rider.me.post('/me/payments', { amount: '100.00', method: 'MPESA', transactionReference: 'QWE7654321' }).expect(402);

    // Paid late: the time starts on the day it is paid for.
    const v = await pay(owner, [rider.motorbikeId], 'ANNUAL');
    expect(v.billing.payments[0]).toMatchObject({ amount: '1500.00' });
    expect(stateOf(v.billing, rider.motorbikeId).paidUntil).toBe(addCycle(t.clock.now(), 'ANNUAL').toISOString());
  });

  it('refuses bikes that are not in the fleet or listed twice, a forged webhook and a payment for the wrong amount', async () => {
    const other = await registerOwner(t, 'Other Fleet');
    const theirs = await bike(other, 'KOTH 001A').expect(201);
    await owner.post('/org/billing/checkout', { motorbikeIds: [theirs.body.id] }).expect(404);
    await owner.post('/org/billing/checkout', { motorbikeIds: [newBike, newBike] }).expect(400);
    await owner.post('/org/billing/checkout', { motorbikeIds: [] }).expect(400);

    const res = await owner.post('/org/billing/checkout', { motorbikeIds: [newBike] }).expect(201);
    await webhook(t, { event: 'charge.success', data: { reference: res.body.reference } }, 'sk_test_someone_else').expect(401);
    const before = (await t.prisma.motorbike.findUniqueOrThrow({ where: { id: newBike } })).paidUntil!;
    paystack.set(res.body.reference, { status: 'success', amount: 100 }); // KES 1 paid instead of the price
    expect((await owner.post('/org/billing/verify', { reference: res.body.reference }).expect(200)).body.status).toBe('FAILED');
    expect((await t.prisma.motorbike.findUniqueOrThrow({ where: { id: newBike } })).paidUntil).toEqual(before);

    // Paystack's webhook applies a payment even if the owner never comes back to the app.
    const hook = await owner.post('/org/billing/checkout', { motorbikeIds: [newBike] }).expect(201);
    paystack.set(hook.body.reference, { status: 'success', amount: 15_000, channel: 'card' });
    await webhook(t, { event: 'charge.success', data: { reference: hook.body.reference } }).expect(200);
    expect((await t.prisma.motorbike.findUniqueOrThrow({ where: { id: newBike } })).paidUntil).toEqual(addCycle(before, 'MONTHLY'));
  });

  it('only the owner pays; another business cannot see or confirm this payment', async () => {
    const manager = await addManager(t, owner);
    await manager.get('/org/billing').expect(200);
    await manager.post('/org/billing/checkout', { motorbikeIds: [newBike] }).expect(403);

    const other = await registerOwner(t, 'Third Fleet');
    const mine = await t.prisma.billingCheckout.findFirstOrThrow({ where: { organizationId: owner.orgId } });
    await other.post('/org/billing/verify', { reference: mine.reference }).expect(404);
  });

  it('paying in the free trial starts the month when the trial ends, so no free day is lost', async () => {
    const trialOwner = await registerOwner(t, 'Trial Payer');
    const b = await bike(trialOwner, 'KTRI 001A').expect(201);
    const sub = await t.prisma.subscription.findFirstOrThrow({ where: { organizationId: trialOwner.orgId } });
    const v = await pay(trialOwner, [b.body.id]);
    expect(stateOf(v.billing, b.body.id).paidUntil).toBe(addCycle(sub.currentPeriodEnd, 'MONTHLY').toISOString());
    expect(v.billing.trial).toBe(true);
  });

  it('the admin sets a special price per bike, adds free days to every bike, and records a cash payment', async () => {
    const a = await admin(t);
    const sub = await t.prisma.subscription.findFirstOrThrow({ where: { organizationId: owner.orgId, status: { not: 'CANCELLED' } } });
    const before = await t.prisma.motorbike.findMany({ where: { organizationId: owner.orgId }, select: { id: true, paidUntil: true } });

    await a.patch(`/admin/subscriptions/${sub.id}`, { customMonthlyPrice: '100', customAnnualPrice: null, freeDays: 10 }).expect(200);
    const b = await owner.get('/org/billing').expect(200);
    expect(b.body).toMatchObject({ customPrice: true, pricePerBike: { monthly: '100.00', annual: '1500.00' } });
    for (const x of before) {
      const after = await t.prisma.motorbike.findUniqueOrThrow({ where: { id: x.id } });
      expect(after.paidUntil!.getTime() - x.paidUntil!.getTime()).toBe(10 * DAY);
    }
    expect((await owner.post('/org/billing/checkout', { motorbikeIds: [newBike] }).expect(201)).body.amount).toBe('100.00');
    await a.patch(`/admin/subscriptions/${sub.id}`, { customMonthlyPrice: null }).expect(200);

    // Cash for one bike covers the bike running out first: a new, never-paid one.
    const unpaid = await bike(owner, 'KMBA 002A').expect(201);
    await a.post(`/admin/subscriptions/${sub.id}/payments`, { amount: '150', method: 'CASH', paidAt: t.clock.now().toISOString(), bikes: 1 }).expect(201);
    const after = await t.prisma.motorbike.findUniqueOrThrow({ where: { id: unpaid.body.id } });
    expect(after.paidUntil).toEqual(addCycle(t.clock.now(), sub.billingCycle));
  });

  it('changing only the prices keeps the free trial and the rest of the price list as they are', async () => {
    const a = await admin(t);
    const plan = await t.prisma.subscriptionPlan.findUniqueOrThrow({ where: { code: 'PER_BIKE' } });
    await a.patch(`/admin/plans/${plan.id}`, { trialDays: 3 }).expect(200);
    const res = await a.patch(`/admin/plans/${plan.id}`, { monthlyPrice: '100', annualPrice: '1000' }).expect(200);
    expect(res.body).toMatchObject({ monthlyPrice: '100.00', annualPrice: '1000.00', trialDays: 3, isActive: true, sortOrder: plan.sortOrder });
    await a.patch(`/admin/plans/${plan.id}`, { monthlyPrice: '150', annualPrice: '1500', trialDays: plan.trialDays }).expect(200);
  });

  it('while an older plan is paid for, nothing is locked and there is nothing to pay; once it ends, bikes are paid for one by one', async () => {
    const older = await registerOwner(t, 'Older Plan Fleet');
    const growth = await t.prisma.subscriptionPlan.findUniqueOrThrow({ where: { code: 'GROWTH' } });
    await t.prisma.subscription.updateMany({ where: { organizationId: older.orgId }, data: { planId: growth.id, status: 'ACTIVE', currentPeriodEnd: new Date(t.clock.now().getTime() + 100 * DAY) } });
    const b = await bike(older, 'KOLD 001A').expect(201);
    const live = await older.get('/org/billing').expect(200);
    expect(live.body).toMatchObject({ perBike: false, needsPayment: 0, olderPlan: { name: 'GROWTH' } });
    expect((await older.post('/org/billing/checkout', { motorbikeIds: [b.body.id] }).expect(409)).body.error.message).toMatch(/GROWTH plan is paid until/);

    await t.prisma.subscription.updateMany({ where: { organizationId: older.orgId }, data: { status: 'EXPIRED', currentPeriodEnd: new Date(t.clock.now().getTime() - 10 * DAY) } });
    const ended = await older.get('/org/billing').expect(200);
    expect(ended.body).toMatchObject({ perBike: true, olderPlan: null });
    expect(stateOf(ended.body, b.body.id).state).toBe('LOCKED');
    const v = await pay(older, [b.body.id]);
    expect(stateOf(v.billing, b.body.id).state).toBe('PAID');
    expect((await older.get('/org').expect(200)).body.subscription).toMatchObject({ status: 'ACTIVE', plan: { code: 'PER_BIKE' } });
  });

  it('while billing is off there is nothing to pay and nothing is locked', async () => {
    await setBillingEnforced(t, false);
    await t.prisma.motorbike.update({ where: { id: rider.motorbikeId }, data: { paidUntil: null } });
    expect((await owner.post('/org/billing/checkout', { motorbikeIds: [rider.motorbikeId] }).expect(409)).body.error.code).toBe('CONFLICT');
    const b = await owner.get('/org/billing').expect(200);
    expect(b.body).toMatchObject({ enforced: false, needsPayment: 0 });
    await declare(rider, '100.00');
    await setBillingEnforced(t, true);
  });
});
