import request from 'supertest';
import { addManager, bootApp, declare, login, PASSWORD, registerOwner, riderWithSchedule, setBillingEnforced, type Owner, type RiderFixture, type TestApp } from './helpers';
import { hashPassword } from '../src/services/org-factory.service';

describe('tenant isolation', () => {
  let t: TestApp;
  let a: Owner;
  let b: Owner;
  let riderA: RiderFixture;
  let riderB: RiderFixture;
  let paymentA: string;

  beforeAll(async () => {
    t = await bootApp();
    a = await registerOwner(t, 'Fleet A');
    b = await registerOwner(t, 'Fleet B');
    riderA = await riderWithSchedule(t, a);
    riderB = await riderWithSchedule(t, b);
    paymentA = (await declare(riderA, '100.00')).id;
  });
  afterAll(() => t.close());

  it('requires X-Organization-Id on /org routes', async () => {
    const res = await request(t.http).get('/api/v1/org/riders').set('Authorization', `Bearer ${a.token}`).expect(400);
    expect(res.body.error.code).toBe('ORG_REQUIRED');
  });

  it("refuses another organisation's header even with a valid token", async () => {
    await request(t.http).get('/api/v1/org/riders').set('Authorization', `Bearer ${b.token}`).set('X-Organization-Id', a.orgId).expect(403);
  });

  it('cross-tenant ids look like missing records (404), for reads and writes', async () => {
    await b.get(`/org/riders/${riderA.riderId}`).expect(404);
    await b.get(`/org/motorbikes/${riderA.motorbikeId}`).expect(404);
    await b.get(`/org/payments/${paymentA}`).expect(404);
    await b.post(`/org/payments/${paymentA}/approve`, {}).expect(404);
    await b.post('/org/payments', { riderId: riderA.riderId, amount: '100.00', method: 'CASH' }).expect(404);
    await b.post('/org/assignments', { riderId: riderB.riderId, motorbikeId: riderA.motorbikeId }).expect(404);
    const list = await b.get('/org/riders').expect(200);
    expect(list.body.data.map((r: { id: string }) => r.id)).not.toContain(riderA.riderId);
  });

  it("riders only ever see their own records", async () => {
    await riderB.me.get(`/me/payments/${paymentA}`).expect(404);
    await riderB.me.post(`/me/payments/${paymentA}/dispute`, { reason: 'Not mine at all' }).expect(404);
    const mine = await riderB.me.get('/me/payments').expect(200);
    expect(mine.body.data.every((p: { rider: { id: string } }) => p.rider.id === riderB.riderId)).toBe(true);
  });

  it('riders cannot use owner routes and owners cannot use /me', async () => {
    await request(t.http).get('/api/v1/org/riders').set('Authorization', `Bearer ${riderA.token}`).set('X-Organization-Id', a.orgId).expect(403);
    await a.get('/me/dashboard').expect(403);
  });

  it('notification lists use the { data, meta, unread } shape and stay per-user', async () => {
    const n = await a.get('/org/notifications').expect(200);
    expect(n.body).toEqual(expect.objectContaining({ data: expect.any(Array), meta: expect.any(Object), unread: expect.any(Number) }));
    expect(n.body.data.some((x: { body: string }) => x.body.includes('100'))).toBe(true); // A was told about the declaration
    const nb = await b.get('/org/notifications').expect(200);
    expect(nb.body.data.some((x: { entityId: string }) => x.entityId === paymentA)).toBe(false);
  });
});

describe('permissions', () => {
  let t: TestApp;
  let owner: Owner;
  let manager: Owner;
  let rider: RiderFixture;

  beforeAll(async () => {
    t = await bootApp();
    owner = await registerOwner(t, 'Perm Fleet');
    manager = await addManager(t, owner);
    rider = await riderWithSchedule(t, owner);
  });
  afterAll(() => t.close());

  it('managers approve payments but cannot reverse or adjust', async () => {
    const p = await declare(rider, '500.00');
    await manager.post(`/org/payments/${p.id}/approve`, {}).expect(200);
    const rev = await manager.post(`/org/payments/${p.id}/reverse`, { reason: 'Trying to reverse' }).expect(403);
    expect(rev.body.error.code).toBe('FORBIDDEN');
    const ob = await t.prisma.paymentObligation.findFirstOrThrow({ where: { riderId: rider.riderId } });
    await manager.post(`/org/obligations/${ob.id}/adjustments`, { type: 'WAIVER', amount: '100.00', reason: 'Goodwill' }).expect(403);
  });

  it('managers see masked national IDs; owners see them in full', async () => {
    const asManager = await manager.get(`/org/riders/${rider.riderId}`).expect(200);
    const asOwner = await owner.get(`/org/riders/${rider.riderId}`).expect(200);
    expect(asManager.body.nationalId).toMatch(/^•+ \d{4}$/);
    expect(asOwner.body.nationalId).toMatch(/^\d+$/);
  });

  it('managers cannot read audit logs, change settings or void expenses', async () => {
    await manager.get('/org/audit-logs').expect(403);
    await manager.patch('/org/settings', { allowCustomAmounts: false }).expect(403);
    const e = await owner.post('/org/expenses', { category: 'FUEL', description: 'Fuel for the pickup', amount: '1000.00', expenseDate: t.today }).expect(201);
    await manager.post(`/org/expenses/${e.body.id}/void`, { reason: 'Entered twice' }).expect(403);
    await owner.post(`/org/expenses/${e.body.id}/void`, { reason: 'Entered twice' }).expect(200);
  });

  it('platform routes need a platform role; admin sees counts, not tenant records', async () => {
    await owner.get('/admin/dashboard').expect(403);
    const email = `admin-${Date.now()}@endeshapay.local`;
    await t.prisma.user.create({ data: { email, fullName: 'Admin', passwordHash: await hashPassword('Admin2026pass'), platformRole: 'SUPER_ADMIN' } });
    const token = await login(t, email, 'Admin2026pass', 'admin');
    const auth = { Authorization: `Bearer ${token}` };
    const dash = await request(t.http).get('/api/v1/admin/dashboard').set(auth).expect(200);
    expect(dash.body.organizations.total).toBeGreaterThan(0);
    const detail = await request(t.http).get(`/api/v1/admin/organizations/${owner.orgId}`).set(auth).expect(200);
    expect(detail.body.riderCount).toBe(1);
    expect(JSON.stringify(detail.body)).not.toContain('nationalId');
    // Platform staff cannot step into a tenant.
    await request(t.http).get('/api/v1/org/riders').set(auth).set('X-Organization-Id', owner.orgId).expect(403);
  });

  it('platform admins reset owner passwords, but not their own or a rider password', async () => {
    const email = `reset-admin-${Date.now()}@endeshapay.local`;
    const admin = await t.prisma.user.create({ data: { email, fullName: 'Admin', passwordHash: await hashPassword('Admin2026pass'), platformRole: 'SUPER_ADMIN' } });
    const auth = { Authorization: `Bearer ${await login(t, email, 'Admin2026pass', 'admin')}` };
    const target = await registerOwner(t, 'Reset Fleet');

    const res = await request(t.http).post(`/api/v1/admin/users/${target.userId}/reset-password`).set(auth).send({}).expect(200);
    expect(res.body.login).toBe(target.phone);
    // Old sessions end, the old password stops working and the one-time password must be replaced.
    await target.get('/org/riders').expect(401);
    await request(t.http).post('/api/v1/auth/login').send({ identifier: target.phone, password: PASSWORD, app: 'owner' }).expect(401);
    const fresh = await request(t.http).post('/api/v1/auth/login').send({ identifier: target.phone, password: res.body.temporaryPassword, app: 'owner' }).expect(200);
    expect(fresh.body.user.mustChangePassword).toBe(true);
    expect(await t.prisma.auditLog.count({ where: { action: 'admin.user.reset_password', entityId: target.userId } })).toBe(1);

    await request(t.http).post(`/api/v1/admin/users/${admin.id}/reset-password`).set(auth).send({}).expect(403);
    const riderUser = await t.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId }, select: { userId: true } });
    await request(t.http).post(`/api/v1/admin/users/${riderUser.userId}/reset-password`).set(auth).send({}).expect(403);
    await owner.post(`/admin/users/${target.userId}/reset-password`, {}).expect(403);
  });

  it('plan limits return 402 PLAN_LIMIT_REACHED', async () => {
    await setBillingEnforced(t, true);
    const small = await registerOwner(t, 'Tiny Fleet');
    const plan = await t.prisma.subscriptionPlan.create({ data: { code: `TINY${Date.now() % 100000}`, name: 'Tiny', monthlyPrice: '100.00', annualPrice: '1000.00', maxMotorbikes: 1 } });
    await t.prisma.subscription.updateMany({ where: { organizationId: small.orgId }, data: { planId: plan.id } });
    await small.post('/org/motorbikes', { registrationNumber: 'KMZZ 001Z', make: 'TVS', model: 'HLX' }).expect(201);
    const res = await small.post('/org/motorbikes', { registrationNumber: 'KMZZ 002Z', make: 'TVS', model: 'HLX' }).expect(402);
    expect(res.body.error.code).toBe('PLAN_LIMIT_REACHED');
  });

  it('an ended trial or subscription blocks adding riders and motorbikes (402 SUBSCRIPTION_INACTIVE)', async () => {
    const lapsed = await registerOwner(t, 'Lapsed Fleet');
    // The trial ran out yesterday but the expiry job has not run yet: still blocked.
    await t.prisma.subscription.updateMany({ where: { organizationId: lapsed.orgId }, data: { currentPeriodEnd: new Date(t.clock.now().getTime() - 86_400_000) } });
    const res = await lapsed.post('/org/motorbikes', { registrationNumber: 'KMZY 001Z', make: 'TVS', model: 'HLX' }).expect(402);
    expect(res.body.error.code).toBe('SUBSCRIPTION_INACTIVE');

    // A paid subscription within its grace week still works; past it, it does not.
    // (Per-bike plan: the lapsed period had bikes paid for.)
    await t.prisma.subscription.updateMany({ where: { organizationId: lapsed.orgId }, data: { status: 'PAST_DUE', bikes: 5 } });
    await lapsed.post('/org/motorbikes', { registrationNumber: 'KMZY 002Z', make: 'TVS', model: 'HLX' }).expect(201);
    await t.prisma.subscription.updateMany({ where: { organizationId: lapsed.orgId }, data: { status: 'EXPIRED' } });
    await lapsed.post('/org/motorbikes', { registrationNumber: 'KMZY 003Z', make: 'TVS', model: 'HLX' }).expect(402);
    // Existing data stays readable.
    await lapsed.get('/org/motorbikes').expect(200);
    await setBillingEnforced(t, false);
  });

  it('while billing is off (the default), ended trials and plan sizes block nothing', async () => {
    await setBillingEnforced(t, false);
    const free = await registerOwner(t, 'Free Fleet');
    const plan = await t.prisma.subscriptionPlan.create({ data: { code: `FREE${Date.now() % 100000}`, name: 'Tiny', monthlyPrice: '100.00', annualPrice: '1000.00', maxMotorbikes: 1 } });
    await t.prisma.subscription.updateMany({ where: { organizationId: free.orgId }, data: { planId: plan.id, currentPeriodEnd: new Date(t.clock.now().getTime() - 86_400_000) } });
    await free.post('/org/motorbikes', { registrationNumber: 'KMZX 001Z', make: 'TVS', model: 'HLX' }).expect(201);
    await free.post('/org/motorbikes', { registrationNumber: 'KMZX 002Z', make: 'TVS', model: 'HLX' }).expect(201);
    const org = await free.get('/org').expect(200);
    expect(org.body.usage).toMatchObject({ billingEnforced: false, maxMotorbikes: null });
  });

  it('maintenance mode blocks tenants with 503 but not platform staff or auth', async () => {
    await t.prisma.platformSetting.upsert({
      where: { key: 'platform' },
      create: { key: 'platform', value: { platformName: 'EndeshaPay', defaultCurrency: 'KES', defaultCountry: 'KE', defaultTimezone: 'Africa/Nairobi', maintenanceMode: true, maintenanceMessage: 'Back soon', notifications: { ownerNewDeclaration: true, riderDecision: true, expiryReminders: true } } },
      update: { value: { platformName: 'EndeshaPay', defaultCurrency: 'KES', defaultCountry: 'KE', defaultTimezone: 'Africa/Nairobi', maintenanceMode: true, maintenanceMessage: 'Back soon', notifications: { ownerNewDeclaration: true, riderDecision: true, expiryReminders: true } } },
    });
    await new Promise((r) => setTimeout(r, 5_200)); // settings cache TTL
    try {
      const res = await owner.get('/org').expect(503);
      expect(res.body.error.code).toBe('MAINTENANCE_MODE');
      await owner.get('/auth/me').expect(200);
      const status = await request(t.http).get('/api/v1/public/status').expect(200);
      expect(status.body.maintenanceMode).toBe(true);
    } finally {
      await t.prisma.platformSetting.delete({ where: { key: 'platform' } });
      await new Promise((r) => setTimeout(r, 5_200));
    }
  });
});
