import request from 'supertest';
import { REFRESH_REUSE_GRACE_MS } from '../src/modules/auth/auth.service';
import { bootApp, login, PASSWORD, phone, registerOwner, riderWithSchedule, type TestApp } from './helpers';

describe('auth', () => {
  let t: TestApp;
  let pinned: Date;
  beforeAll(async () => {
    t = await bootApp();
    pinned = t.clock.now();
  });
  // Some tests move the clock past the refresh grace window; put it back for the next one.
  afterEach(() => t.clock.set(pinned));
  afterAll(() => t.close());

  it('serves health and public status outside auth', async () => {
    await request(t.http).get('/healthz').expect(200, { status: 'ok' });
    await request(t.http).get('/readyz').expect(200);
    const s = await request(t.http).get('/api/v1/public/status').expect(200);
    expect(s.body).toMatchObject({ maintenanceMode: false });
    expect(s.headers['x-request-id']).toBeDefined();
  });

  it('register-owner creates an organisation with a trial subscription and default leave types', async () => {
    const owner = await registerOwner(t, 'Auth Fleet');
    const org = await owner.get('/org').expect(200);
    expect(org.body).toMatchObject({ name: 'Auth Fleet', status: 'TRIAL' });
    const types = await owner.get('/org/leave-types').expect(200);
    expect(Array.isArray(types.body)).toBe(true); // plain array, not paginated
    expect(types.body.length).toBeGreaterThanOrEqual(5);
    const sub = await t.prisma.subscription.findFirst({ where: { organizationId: owner.orgId } });
    expect(sub?.status).toBe('TRIALING');
  });

  it('rejects wrong passwords and mismatched apps with the same error', async () => {
    const owner = await registerOwner(t);
    const bad = await request(t.http).post('/api/v1/auth/login').send({ identifier: owner.phone, password: 'wrong-pass-1', app: 'owner' }).expect(401);
    expect(bad.body.error.code).toBe('INVALID_CREDENTIALS');
    const wrongApp = await request(t.http).post('/api/v1/auth/login').send({ identifier: owner.phone, password: PASSWORD, app: 'rider' }).expect(401);
    expect(wrongApp.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(await t.prisma.authEvent.count({ where: { identifier: owner.phone, type: 'LOGIN_FAILED' } })).toBe(2);
  });

  it('returns the documented validation error shape', async () => {
    const res = await request(t.http).post('/api/v1/auth/register-owner').send({ fullName: '', phone: '123', password: 'short' }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(res.body.error.details.fields).toHaveProperty('phone');
    expect(res.body.error.details.fields).toHaveProperty('organizationName');
    expect(res.body.error.requestId).toBeDefined();
  });

  it('rotates refresh tokens and revokes the family when a used token is replayed', async () => {
    const owner = await registerOwner(t);
    const first = await request(t.http).post('/api/v1/auth/login').set('X-Client', 'mobile').send({ identifier: owner.phone, password: PASSWORD, app: 'owner' }).expect(200);
    const rt1 = first.body.refreshToken as string;
    expect(rt1).toBeTruthy();
    const second = await request(t.http).post('/api/v1/auth/refresh').set('X-Client', 'mobile').send({ refreshToken: rt1 }).expect(200);
    const rt2 = second.body.refreshToken as string;
    expect(rt2).not.toBe(rt1);

    // Past the grace window, presenting the old token again is treated as theft.
    t.clock.set(new Date(t.clock.now().getTime() + REFRESH_REUSE_GRACE_MS + 1_000));
    const replay = await request(t.http).post('/api/v1/auth/refresh').set('X-Client', 'mobile').send({ refreshToken: rt1 }).expect(401);
    expect(replay.body.error.code).toBe('SESSION_REVOKED');
    // The legitimate newer token died with its family, and so did its access token.
    await request(t.http).post('/api/v1/auth/refresh').set('X-Client', 'mobile').send({ refreshToken: rt2 }).expect(401);
    await request(t.http).get('/api/v1/auth/me').set('Authorization', `Bearer ${second.body.accessToken}`).expect(401);
    expect(await t.prisma.authEvent.count({ where: { userId: owner.userId, type: 'REFRESH_REUSE_DETECTED' } })).toBe(1);
  });

  it('lets a just-rotated token be retried within the grace window without signing anyone out', async () => {
    const owner = await registerOwner(t);
    const first = await request(t.http).post('/api/v1/auth/login').set('X-Client', 'mobile').send({ identifier: owner.phone, password: PASSWORD, app: 'owner' }).expect(200);
    const rt1 = first.body.refreshToken as string;
    const second = await request(t.http).post('/api/v1/auth/refresh').set('X-Client', 'mobile').send({ refreshToken: rt1 }).expect(200);
    // The response was "lost" (e.g. the API restarted): the client retries with the old token.
    t.clock.set(new Date(t.clock.now().getTime() + 5_000));
    const retry = await request(t.http).post('/api/v1/auth/refresh').set('X-Client', 'mobile').send({ refreshToken: rt1 }).expect(200);
    expect(retry.body.refreshToken).not.toBe(second.body.refreshToken);
    // Nothing was revoked: both successors still work and no reuse alert was raised.
    await request(t.http).post('/api/v1/auth/refresh').set('X-Client', 'mobile').send({ refreshToken: retry.body.refreshToken }).expect(200);
    await request(t.http).post('/api/v1/auth/refresh').set('X-Client', 'mobile').send({ refreshToken: second.body.refreshToken }).expect(200);
    expect(await t.prisma.authEvent.count({ where: { userId: owner.userId, type: 'REFRESH_REUSE_DETECTED' } })).toBe(0);
  });

  it('uses an httpOnly cookie scoped to /api/v1/auth for browsers', async () => {
    const owner = await registerOwner(t);
    const res = await request(t.http).post('/api/v1/auth/login').send({ identifier: owner.phone, password: PASSWORD, app: 'owner' }).expect(200);
    expect(res.body.refreshToken).toBeUndefined();
    const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('bm_rt='));
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth/);
    await request(t.http).post('/api/v1/auth/refresh').set('Cookie', cookie!.split(';')[0]!).expect(200);
  });

  it('forces a password change for new riders and blocks everything else until then', async () => {
    const owner = await registerOwner(t);
    const riderPhone = phone('71');
    const created = await owner
      .post('/org/riders', { fullName: 'New Rider', phone: riderPhone, nationalId: '24681357', emergencyContactName: 'Kin', emergencyContactPhone: phone('79'), employedOn: t.today })
      .expect(201);
    const token = await login(t, riderPhone, created.body.credentials.temporaryPassword, 'rider');
    const blocked = await request(t.http).get('/api/v1/me/dashboard').set('Authorization', `Bearer ${token}`).expect(403);
    expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
    await request(t.http).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`).expect(200);
  });

  it('forgot-password always answers 202 and does not reveal accounts', async () => {
    await request(t.http).post('/api/v1/auth/forgot-password').send({ identifier: '+254799999999' }).expect(202);
    const owner = await registerOwner(t);
    await request(t.http).post('/api/v1/auth/forgot-password').send({ identifier: owner.phone }).expect(202);
  });

  it('logout revokes the session', async () => {
    const owner = await registerOwner(t);
    await request(t.http).post('/api/v1/auth/logout').set('Authorization', `Bearer ${owner.token}`).expect(204);
    const after = await request(t.http).get('/api/v1/auth/me').set('Authorization', `Bearer ${owner.token}`).expect(401);
    expect(after.body.error.code).toBe('SESSION_REVOKED');
  });

  it('rider app sign-in works for riders with logins', async () => {
    const owner = await registerOwner(t);
    const r = await riderWithSchedule(t, owner);
    const me = await r.me.get('/auth/me').expect(200);
    expect(me.body.rider.id).toBe(r.riderId);
  });
});
