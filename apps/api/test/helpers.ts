import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addDays, orgToday, zonedDateTimeToInstant, type DateOnly } from '@endeshapay/shared';
import { createApp } from '../src/bootstrap';
import { ClockService, PrismaService } from '../src/common/prisma.service';
import { hashPassword } from '../src/services/org-factory.service';
import { DEFAULT_PLATFORM_SETTINGS, PlatformSettingsCache } from '../src/common/platform-settings.cache';

export const TZ = 'Africa/Nairobi';
export const PASSWORD = 'Owner2026pass';
export const RIDER_PASSWORD = 'Rider2026pass';

export interface TestApp {
  app: INestApplication;
  http: ReturnType<INestApplication['getHttpServer']>;
  prisma: PrismaService;
  clock: ClockService;
  /** The business date the clock is pinned to. */
  today: DateOnly;
  close(): Promise<void>;
}

/** Boots the full app (same stack as main.ts) with the clock pinned to 08:00 Nairobi today. */
export async function bootApp(): Promise<TestApp> {
  const app = await createApp({ logger: false });
  await app.init();
  const prisma = app.get(PrismaService);
  const clock = app.get(ClockService);
  const today = orgToday(TZ);
  clock.set(zonedDateTimeToInstant(today, '08:00', TZ));
  await ensurePlans(prisma);
  return { app, http: app.getHttpServer(), prisma, clock, today, close: () => app.close() };
}

async function ensurePlans(prisma: PrismaService): Promise<void> {
  for (const [code, price, max] of [
    ['STARTER', '1500.00', 10],
    ['GROWTH', '3500.00', 30],
  ] as const) {
    await prisma.subscriptionPlan.upsert({
      where: { code },
      create: { code, name: code, monthlyPrice: price, annualPrice: (Number(price) * 10).toFixed(2), maxMotorbikes: max, trialDays: 14 },
      update: {},
    });
  }
}

let seq = 0;
/** Unique Kenyan mobile numbers per test run. */
export function phone(prefix = '7'): string {
  seq += 1;
  const width = 9 - prefix.length; // +254 followed by exactly 9 digits
  const n = ((Date.now() % 100_000) * 1000 + (seq % 1000)) % 10 ** width;
  return `+254${prefix}${String(n).padStart(width, '0')}`;
}

export function mpesa(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789';
  return 'S' + Array.from({ length: 9 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

export interface Owner {
  token: string;
  orgId: string;
  userId: string;
  phone: string;
  /** Authenticated request builder scoped to this owner's organisation. */
  get(path: string): request.Test;
  post(path: string, body?: object): request.Test;
  patch(path: string, body?: object): request.Test;
  put(path: string, body?: object): request.Test;
  upload(path: string, fields: Record<string, string>, file: { buffer: Buffer; name: string }): request.Test;
}

function scoped(t: TestApp, token: string, orgId?: string) {
  const h = (r: request.Test) => {
    r.set('Authorization', `Bearer ${token}`);
    if (orgId) r.set('X-Organization-Id', orgId);
    return r;
  };
  return {
    get: (p: string) => h(request(t.http).get(`/api/v1${p}`)),
    post: (p: string, body?: object) => h(request(t.http).post(`/api/v1${p}`)).send(body ?? {}),
    patch: (p: string, body?: object) => h(request(t.http).patch(`/api/v1${p}`)).send(body ?? {}),
    put: (p: string, body?: object) => h(request(t.http).put(`/api/v1${p}`)).send(body ?? {}),
    /** Multipart upload (no JSON body). */
    upload: (p: string, fields: Record<string, string>, file: { buffer: Buffer; name: string }) => {
      const r = h(request(t.http).post(`/api/v1${p}`));
      for (const [k, v] of Object.entries(fields)) r.field(k, v);
      return r.attach('file', file.buffer, file.name);
    },
  };
}

export async function registerOwner(t: TestApp, organizationName = 'Test Fleet'): Promise<Owner> {
  const ownerPhone = phone('70');
  const res = await request(t.http)
    .post('/api/v1/auth/register-owner')
    .send({ fullName: 'Test Owner', phone: ownerPhone, password: PASSWORD, organizationName })
    .expect(201);
  const token = res.body.accessToken as string;
  const me = await request(t.http).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`).expect(200);
  const orgId = me.body.memberships[0].organization.id as string;
  return { token, orgId, userId: me.body.user.id, phone: ownerPhone, ...scoped(t, token, orgId) };
}

/** Adds a MANAGER to the owner's organisation and signs them in. */
export async function addManager(t: TestApp, owner: Owner): Promise<Owner> {
  const managerPhone = phone('72');
  const user = await t.prisma.user.create({ data: { fullName: 'Test Manager', phone: managerPhone, passwordHash: await hashPassword(PASSWORD) } });
  await t.prisma.membership.create({ data: { userId: user.id, organizationId: owner.orgId, role: 'MANAGER' } });
  const token = await login(t, managerPhone, PASSWORD, 'owner');
  return { token, orgId: owner.orgId, userId: user.id, phone: managerPhone, ...scoped(t, token, owner.orgId) };
}

export async function login(t: TestApp, identifier: string, password: string, app: 'owner' | 'rider' | 'admin'): Promise<string> {
  const res = await request(t.http).post('/api/v1/auth/login').send({ identifier, password, app }).expect(200);
  return res.body.accessToken as string;
}

export interface RiderFixture {
  riderId: string;
  motorbikeId: string;
  phone: string;
  token: string;
  me: ReturnType<typeof scoped>;
}

/** Motorbike + rider with login + assignment + daily schedule starting today, signed in as the rider. */
export async function riderWithSchedule(t: TestApp, owner: Owner, opts: { amount?: string; restDays?: number[] } = {}): Promise<RiderFixture> {
  const reg = `KM${String.fromCharCode(65 + (seq % 26))}${String.fromCharCode(65 + ((seq * 7) % 26))} ${100 + (seq % 900)}${String.fromCharCode(65 + ((seq * 3) % 26))}`;
  seq += 1;
  const bike = await owner.post('/org/motorbikes', { registrationNumber: reg, make: 'Bajaj', model: 'Boxer BM150' }).expect(201);
  const riderPhone = phone('71');
  const created = await owner
    .post('/org/riders', {
      fullName: 'Test Rider',
      phone: riderPhone,
      nationalId: String(10_000_000 + Math.floor(Math.random() * 89_999_999)),
      emergencyContactName: 'Next Of Kin',
      emergencyContactPhone: phone('79'),
      employedOn: t.today,
    })
    .expect(201);
  const riderId = created.body.rider.id as string;
  const temp = created.body.credentials.temporaryPassword as string;
  await owner.post('/org/assignments', { riderId, motorbikeId: bike.body.id }).expect(201);
  await owner
    .post(`/org/riders/${riderId}/schedules`, { frequency: 'DAILY', amount: opts.amount ?? '500.00', restDays: opts.restDays ?? [], effectiveFrom: t.today })
    .expect(201);

  let token = await login(t, riderPhone, temp, 'rider');
  await request(t.http).post('/api/v1/auth/change-password').set('Authorization', `Bearer ${token}`).send({ currentPassword: temp, newPassword: RIDER_PASSWORD }).expect(204);
  token = await login(t, riderPhone, RIDER_PASSWORD, 'rider');
  return { riderId, motorbikeId: bike.body.id, phone: riderPhone, token, me: scoped(t, token) };
}

export async function declare(r: RiderFixture, amount: string, extra: object = {}): Promise<{ id: string; status: string }> {
  const res = await r.me.post('/me/payments', { amount, method: 'MPESA', transactionReference: mpesa(), ...extra }).expect(201);
  return res.body;
}

export { addDays };

/** Turns subscription enforcement (trial end, plan limits) on or off; it is off by default. */
export async function setBillingEnforced(t: TestApp, on: boolean): Promise<void> {
  const value = { ...DEFAULT_PLATFORM_SETTINGS, billingEnforced: on };
  await t.prisma.platformSetting.upsert({ where: { key: 'platform' }, create: { key: 'platform', value }, update: { value } });
  t.app.get(PlatformSettingsCache).invalidate();
}
