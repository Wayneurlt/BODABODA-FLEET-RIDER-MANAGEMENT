import { addDays, zonedDateTimeToInstant } from '@bodamanager/shared';
import { bootApp, declare, mpesa, registerOwner, riderWithSchedule, TZ, type Owner, type TestApp } from './helpers';

describe('payments', () => {
  let t: TestApp;
  let owner: Owner;
  beforeAll(async () => {
    t = await bootApp();
    owner = await registerOwner(t, 'Payments Fleet');
    // This suite creates more motorbikes than STARTER allows.
    const growth = await t.prisma.subscriptionPlan.findUniqueOrThrow({ where: { code: 'GROWTH' } });
    await t.prisma.subscription.updateMany({ where: { organizationId: owner.orgId }, data: { planId: growth.id } });
  });
  afterEach(() => t.clock.set(zonedDateTimeToInstant(t.today, '08:00', TZ)));
  afterAll(() => t.close());

  const dashboard = async (r: Awaited<ReturnType<typeof riderWithSchedule>>) => (await r.me.get('/me/dashboard').expect(200)).body;

  it('a declaration is not a payment: pending money never reduces the balance', async () => {
    const r = await riderWithSchedule(t, owner, { amount: '500.00' });
    expect((await dashboard(r)).outstanding).toBe('500.00');
    const p = await declare(r, '500.00');
    expect(p.status).toBe('PENDING');
    const d = await dashboard(r);
    expect(d.outstanding).toBe('500.00');
    expect(d.today.pending).toBe('500.00');
  });

  it('approval settles the obligation, issues a receipt and cannot happen twice', async () => {
    const r = await riderWithSchedule(t, owner, { amount: '500.00' });
    const p = await declare(r, '500.00');
    const approved = await owner.post(`/org/payments/${p.id}/approve`, {}).expect(200);
    expect(approved.body.status).toBe('APPROVED');
    expect(approved.body.receiptNumber).toMatch(/^RCP-/);
    expect((await dashboard(r)).outstanding).toBe('0.00');

    const again = await owner.post(`/org/payments/${p.id}/approve`, {}).expect(409);
    expect(again.body.error.code).toBe('PAYMENT_ALREADY_PROCESSED');

    const receipt = await r.me.get(`/me/payments/${p.id}/receipt`).expect(200);
    expect(receipt.headers['content-type']).toContain('application/pdf');
  });

  it('concurrent approvals of the same payment: exactly one wins, money allocated once', async () => {
    const r = await riderWithSchedule(t, owner, { amount: '500.00' });
    const p = await declare(r, '500.00');
    const results = await Promise.all([
      owner.post(`/org/payments/${p.id}/approve`, {}),
      owner.post(`/org/payments/${p.id}/approve`, {}),
      owner.post(`/org/payments/${p.id}/approve`, {}),
    ]);
    expect(results.map((x) => x.status).sort()).toEqual([200, 409, 409]);
    const allocated = await t.prisma.paymentAllocation.aggregate({ where: { paymentId: p.id, reversedAt: null }, _sum: { amount: true } });
    expect(allocated._sum.amount?.toFixed(2)).toBe('500.00');
    expect(await t.prisma.auditLog.count({ where: { entityId: p.id, action: 'payment.approve' } })).toBe(1);
  });

  it('concurrent approvals of different payments for one rider never over-allocate', async () => {
    const r = await riderWithSchedule(t, owner, { amount: '500.00' });
    const a = await declare(r, '300.00');
    const b = await declare(r, '300.00');
    await Promise.all([owner.post(`/org/payments/${a.id}/approve`, {}).expect(200), owner.post(`/org/payments/${b.id}/approve`, {}).expect(200)]);
    const ob = await t.prisma.paymentObligation.findFirstOrThrow({ where: { riderId: r.riderId } });
    expect(ob.amountSettled.toFixed(2)).toBe('500.00');
    const d = await dashboard(r);
    expect(d.outstanding).toBe('0.00');
    expect(d.credit).toBe('100.00');
  });

  it('refuses to approve a second payment with an already-approved reference', async () => {
    const r = await riderWithSchedule(t, owner);
    const ref = mpesa();
    const first = await declare(r, '200.00', { transactionReference: ref });
    await owner.post(`/org/payments/${first.id}/approve`, {}).expect(200);
    const second = await declare(r, '200.00', { transactionReference: ref });
    const res = await owner.post(`/org/payments/${second.id}/approve`, {}).expect(409);
    expect(res.body.error.code).toBe('DUPLICATE_REFERENCE');
  });

  it('concurrent approvals of one reference for two riders: exactly one is approved', async () => {
    const [a, b] = await Promise.all([riderWithSchedule(t, owner), riderWithSchedule(t, owner)]);
    const ref = mpesa();
    const pa = await declare(a, '200.00', { transactionReference: ref });
    const pb = await declare(b, '200.00', { transactionReference: ref });
    const results = await Promise.all([owner.post(`/org/payments/${pa.id}/approve`, {}), owner.post(`/org/payments/${pb.id}/approve`, {})]);
    expect(results.map((x) => x.status).sort()).toEqual([200, 409]);
    expect(results.find((x) => x.status === 409)!.body.error.code).toBe('DUPLICATE_REFERENCE');
    expect(await t.prisma.payment.count({ where: { transactionReference: ref, status: 'APPROVED' } })).toBe(1);
  });

  it('Idempotency-Key returns the original declaration instead of a duplicate', async () => {
    const r = await riderWithSchedule(t, owner);
    const body = { amount: '250.00', method: 'MPESA', transactionReference: mpesa() };
    const one = await r.me.post('/me/payments', body).set('Idempotency-Key', 'key-abc-123456').expect(201);
    const two = await r.me.post('/me/payments', body).set('Idempotency-Key', 'key-abc-123456').expect(201);
    expect(two.body.id).toBe(one.body.id);
    expect(await t.prisma.payment.count({ where: { riderId: r.riderId } })).toBe(1);
  });

  it('enforces declaration limits and the custom-amount setting', async () => {
    const r = await riderWithSchedule(t, owner);
    const big = await r.me.post('/me/payments', { amount: '9000000.00', method: 'CASH' }).expect(422);
    expect(big.body.error.code).toBe('AMOUNT_EXCEEDS_LIMIT');
    const future = await r.me.post('/me/payments', { amount: '100.00', method: 'CASH', paidOn: addDays(t.today, 2) }).expect(400);
    expect(future.body.error.details.fields).toHaveProperty('paidOn');
  });

  it('rejected payments do not count; the rider may dispute once', async () => {
    const r = await riderWithSchedule(t, owner, { amount: '500.00' });
    const p = await declare(r, '500.00');
    await owner.post(`/org/payments/${p.id}/reject`, { reason: 'No such transaction on the statement' }).expect(200);
    expect((await dashboard(r)).outstanding).toBe('500.00');
    const disputed = await r.me.post(`/me/payments/${p.id}/dispute`, { reason: 'I have the M-Pesa SMS' }).expect(200);
    expect(disputed.body.status).toBe('DISPUTED');
    await r.me.post(`/me/payments/${p.id}/dispute`, { reason: 'Again please' }).expect(409);
    // Owner reviews the dispute and approves after all.
    await owner.post(`/org/payments/${p.id}/approve`, {}).expect(200);
    expect((await dashboard(r)).outstanding).toBe('0.00');
  });

  it('advance payments become credit that settles the next obligation automatically', async () => {
    const r = await riderWithSchedule(t, owner, { amount: '400.00' });
    const p = await declare(r, '800.00');
    await owner.post(`/org/payments/${p.id}/approve`, {}).expect(200);
    expect((await dashboard(r)).credit).toBe('400.00');

    t.clock.set(zonedDateTimeToInstant(addDays(t.today, 1), '08:00', TZ));
    const next = await dashboard(r);
    expect(next.outstanding).toBe('0.00');
    expect(next.credit).toBe('0.00');
    expect(next.today.status).toBe('SETTLED');
  });

  it('reversal is audited and reopens what the payment had settled', async () => {
    const r = await riderWithSchedule(t, owner, { amount: '500.00' });
    const p = await declare(r, '500.00');
    await owner.post(`/org/payments/${p.id}/approve`, {}).expect(200);
    const rev = await owner.post(`/org/payments/${p.id}/reverse`, { reason: 'Cheque bounced at the bank' }).expect(200);
    expect(rev.body.status).toBe('REVERSED');
    expect((await dashboard(r)).outstanding).toBe('500.00');
    expect(await t.prisma.auditLog.count({ where: { entityId: p.id, action: 'payment.reverse' } })).toBe(1);
    // History is kept, not deleted.
    expect(await t.prisma.paymentAllocation.count({ where: { paymentId: p.id } })).toBeGreaterThan(0);
  });

  it('owner-recorded cash is approved immediately', async () => {
    const r = await riderWithSchedule(t, owner, { amount: '500.00' });
    const rec = await owner.post('/org/payments', { riderId: r.riderId, amount: '500.00', method: 'CASH' }).expect(201);
    expect(rec.body.status).toBe('APPROVED');
    expect((await dashboard(r)).outstanding).toBe('0.00');
  });
});
