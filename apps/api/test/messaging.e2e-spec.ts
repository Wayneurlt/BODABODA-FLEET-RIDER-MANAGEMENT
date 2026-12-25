import request from 'supertest';
import { zonedDateTimeToInstant } from '@endeshapay/shared';
import { JobsService } from '../src/modules/jobs/jobs.service';
import { MessagingService } from '../src/modules/messaging/messaging.service';
import type { EmailMessage, EmailProvider, SmsProvider } from '../src/modules/messaging/providers';
import { hashPassword } from '../src/services/org-factory.service';
import { bootApp, login, phone, registerOwner, riderWithSchedule, PASSWORD, type Owner, type TestApp } from './helpers';

/** Stands in for textbee / Resend: keeps what would have been sent. */
class FakeSms implements SmsProvider {
  readonly name = 'fake-sms';
  sent: Array<{ to: string; text: string }> = [];
  failWith: string | null = null;
  async send(to: string, text: string) {
    if (this.failWith) throw new Error(this.failWith);
    this.sent.push({ to, text });
    return { providerMessageId: `sms-${this.sent.length}` };
  }
  to(number: string) {
    return this.sent.filter((m) => m.to === number);
  }
}
class FakeEmail implements EmailProvider {
  readonly name = 'fake-email';
  sent: EmailMessage[] = [];
  async send(m: EmailMessage) {
    this.sent.push(m);
    return { providerMessageId: `mail-${this.sent.length}` };
  }
  to(address: string) {
    return this.sent.filter((m) => m.to === address);
  }
}

/** Sending happens just after the request answers; wait for it. */
async function eventually<T>(read: () => T | Promise<T>, ok: (v: T) => boolean = (v) => !!v): Promise<T> {
  for (let i = 0; i < 50; i++) {
    const v = await read();
    if (ok(v)) return v;
    await new Promise((r) => setTimeout(r, 20));
  }
  return read();
}
const settle = () => new Promise((r) => setTimeout(r, 150));

describe('texts and e-mails', () => {
  let t: TestApp;
  let messaging: MessagingService;
  let sms: FakeSms;
  let mail: FakeEmail;
  const post = (path: string, body: object) => request(t.http).post(`/api/v1${path}`).send(body);

  beforeAll(async () => {
    t = await bootApp();
    messaging = t.app.get(MessagingService);
  });
  beforeEach(() => {
    sms = new FakeSms();
    mail = new FakeEmail();
    messaging.useProviders({ sms, email: mail });
  });
  afterAll(() => t.close());

  const codeIn = (text: string) => /\b(\d{6})\b/.exec(text)?.[1] ?? '';

  it('a phone number gets a 6-digit code by text, which resets the password once', async () => {
    const owner = await registerOwner(t);
    await post('/auth/forgot-password', { identifier: owner.phone, app: 'owner' }).expect(202);
    const [text] = await eventually(() => sms.to(owner.phone), (v) => v.length > 0);
    const code = codeIn(text!.text);
    expect(code).toMatch(/^\d{6}$/);
    expect(text!.text).toContain('15 minutes');

    const wrong = code === '000000' ? '111111' : '000000';
    const bad = await post('/auth/reset-password', { identifier: owner.phone, code: wrong, newPassword: 'NewPass2026' }).expect(400);
    expect(bad.body.error.details.fields.code).toBeTruthy();

    // The local form of the number works too: that's how people type it.
    const local = `0${owner.phone.slice(4)}`;
    await post('/auth/reset-password', { identifier: local, code, newPassword: 'NewPass2026' }).expect(204);
    await login(t, owner.phone, 'NewPass2026', 'owner');
    await post('/auth/reset-password', { identifier: owner.phone, code, newPassword: 'Another2026' }).expect(400);
  });

  it('a code stops working after five wrong guesses', async () => {
    const owner = await registerOwner(t);
    await post('/auth/forgot-password', { identifier: owner.phone }).expect(202);
    const [text] = await eventually(() => sms.to(owner.phone), (v) => v.length > 0);
    const code = codeIn(text!.text);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await post('/auth/reset-password', { identifier: owner.phone, code: wrong, newPassword: 'NewPass2026' }).expect(400);
    await post('/auth/reset-password', { identifier: owner.phone, code, newPassword: 'NewPass2026' }).expect(400);
  });

  it('only the newest code works, and a number gets at most five codes an hour', async () => {
    const owner = await registerOwner(t);
    for (let i = 0; i < 7; i++) await post('/auth/forgot-password', { identifier: owner.phone }).expect(202);
    await settle();
    const texts = sms.to(owner.phone);
    expect(texts).toHaveLength(5);
    const first = codeIn(texts[0]!.text);
    const last = codeIn(texts[4]!.text);
    if (first !== last) await post('/auth/reset-password', { identifier: owner.phone, code: first, newPassword: 'NewPass2026' }).expect(400);
    await post('/auth/reset-password', { identifier: owner.phone, code: last, newPassword: 'NewPass2026' }).expect(204);
  });

  it('an e-mail address gets a link to the right app', async () => {
    const email = `owner-${Date.now()}@example.com`;
    const ownerPhone = phone('70');
    await post('/auth/register-owner', { fullName: 'Mail Owner', phone: ownerPhone, email, password: PASSWORD, organizationName: 'Mail Fleet' }).expect(201);
    const [welcome] = await eventually(() => mail.to(email), (v) => v.length > 0);
    expect(welcome!.subject).toContain('Welcome');

    await post('/auth/forgot-password', { identifier: email.toUpperCase() }).expect(202);
    const reset = await eventually(() => mail.to(email).find((m) => m.subject.includes('Reset')));
    const link = /https:\/\/app\.endeshapay\.com\/reset-password\?token=([A-Za-z0-9_-]+)/.exec(reset!.text);
    expect(link).toBeTruthy();
    expect(reset!.html).toContain(link![0]);
    expect(sms.to(ownerPhone)).toHaveLength(0);

    await post('/auth/reset-password', { token: link![1], newPassword: 'NewPass2026' }).expect(204);
    await login(t, email, 'NewPass2026', 'owner');
  });

  it('falls back to the other channel when one is off, and records it when neither can send', async () => {
    const email = `fallback-${Date.now()}@example.com`;
    const ownerPhone = phone('70');
    await post('/auth/register-owner', { fullName: 'Fallback Owner', phone: ownerPhone, email, password: PASSWORD, organizationName: 'Fallback Fleet' }).expect(201);
    messaging.useProviders({ sms: null });
    await post('/auth/forgot-password', { identifier: ownerPhone }).expect(202);
    const reset = await eventually(() => mail.to(email).find((m) => m.subject.includes('Reset')));
    expect(reset).toBeTruthy();

    // No e-mail on the account and texts off: nothing goes out, the attempt is on record.
    const owner = await registerOwner(t);
    await post('/auth/forgot-password', { identifier: owner.phone }).expect(202);
    const skipped = await eventually(() => t.prisma.outboundMessage.findFirst({ where: { recipient: owner.phone, purpose: 'PASSWORD_RESET' } }));
    expect(skipped?.status).toBe('SKIPPED');
  });

  it('unknown numbers get nothing, and the answer looks the same', async () => {
    const res = await post('/auth/forgot-password', { identifier: '+254799000111' }).expect(202);
    expect(res.body).toEqual({ ok: true });
    await settle();
    expect(sms.sent).toHaveLength(0);
  });

  it('a new rider is texted the app link and login; so is a password reset by the owner', async () => {
    const owner: Owner = await registerOwner(t, 'Kamau Fleet');
    const r = await riderWithSchedule(t, owner);
    const [text] = await eventually(() => sms.to(r.phone), (v) => v.length > 0);
    expect(text!.text).toContain('Kamau Fleet added you');
    expect(text!.text).toContain(`https://rider.endeshapay.com/get?phone=0${r.phone.slice(4)}`);
    expect(text!.text).toMatch(/Password: \S{8,}/);

    const reset = await owner.post(`/org/riders/${r.riderId}/reset-password`).expect(200);
    expect(reset.body.textSent).toBe(true);
    const texts = await eventually(() => sms.to(r.phone), (v) => v.length > 1);
    expect(texts[1]!.text).toContain(`Password: ${reset.body.temporaryPassword}`);
    const row = await t.prisma.outboundMessage.findFirstOrThrow({ where: { recipient: r.phone, purpose: 'RIDER_LOGIN' }, orderBy: { createdAt: 'desc' } });
    expect(row).toMatchObject({ status: 'SENT', organizationId: owner.orgId, provider: 'fake-sms' });
  });

  it('a provider failure never fails the action and is recorded with the reason', async () => {
    sms.failWith = 'textbee answered 400: No enabled device found';
    const owner = await registerOwner(t);
    const reset = await owner.post('/org/riders', {
      fullName: 'Fail Rider',
      phone: phone('71'),
      nationalId: String(10_000_000 + Math.floor(Math.random() * 89_999_999)),
      emergencyContactName: 'Kin',
      emergencyContactPhone: phone('79'),
      employedOn: t.today,
    }).expect(201);
    const row = await eventually(() => t.prisma.outboundMessage.findFirst({ where: { recipient: reset.body.credentials.phone, status: 'FAILED' } }));
    expect(row?.error).toContain('No enabled device found');
  });

  it('texts the payment reminder only when the owner turned it on, and only to riders without phone alerts', async () => {
    const owner = await registerOwner(t);
    const quiet = await riderWithSchedule(t, owner);
    const withAlerts = await riderWithSchedule(t, owner);
    await quiet.me.get('/me/dashboard').expect(200);
    await withAlerts.me.get('/me/dashboard').expect(200);
    const withAlertsUser = await t.prisma.rider.findUniqueOrThrow({ where: { id: withAlerts.riderId }, select: { userId: true } });
    await t.prisma.pushSubscription.create({
      data: { userId: withAlertsUser.userId!, app: 'rider', endpoint: `https://push.example.com/${Date.now()}`, p256dh: 'k', auth: 'a' },
    });
    const reminders = (n: string) => sms.to(n).filter((m) => m.text.includes('is due by'));

    const org = await owner.get('/org').expect(200);
    expect(org.body.settings).toMatchObject({ smsReminders: false, smsAvailable: true });

    const jobs = t.app.get(JobsService);
    t.clock.set(zonedDateTimeToInstant(t.today, '20:15', 'Africa/Nairobi'));
    try {
      await jobs.sendDueReminders();
      expect(reminders(quiet.phone)).toHaveLength(0); // owner has not switched it on

      // The in-app reminder already went out, so a second run sends nothing; use fresh riders.
      await owner.patch('/org/settings', { smsReminders: true }).expect(200);
      const quiet2 = await riderWithSchedule(t, owner);
      await quiet2.me.get('/me/dashboard').expect(200);
      await jobs.sendDueReminders();
      expect(reminders(quiet2.phone)).toHaveLength(1);
      expect(reminders(quiet2.phone)[0]!.text).toContain('KES 500 is due by 21:00');
      expect(reminders(withAlerts.phone)).toHaveLength(0);
    } finally {
      t.clock.set(zonedDateTimeToInstant(t.today, '08:00', 'Africa/Nairobi'));
    }
  });

  it('the admin console shows the set-up, the messages, and sends a test', async () => {
    const email = `msg-admin-${Date.now()}@endeshapay.local`;
    await t.prisma.user.create({ data: { email, fullName: 'Admin', passwordHash: await hashPassword('Admin2026pass'), platformRole: 'SUPER_ADMIN' } });
    const token = await login(t, email, 'Admin2026pass', 'admin');
    const as = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);

    const status = await as(request(t.http).get('/api/v1/admin/messaging/status')).expect(200);
    expect(status.body.sms).toMatchObject({ enabled: true, provider: 'fake-sms' });
    expect(status.body.email).toMatchObject({ enabled: true, provider: 'fake-email' });

    const to = phone('72');
    const sent = await as(request(t.http).post('/api/v1/admin/messaging/test')).send({ channel: 'SMS', to: `0${to.slice(4)}` }).expect(200);
    expect(sent.body).toEqual({ status: 'SENT', error: null });
    expect(sms.to(to)).toHaveLength(1);
    await as(request(t.http).post('/api/v1/admin/messaging/test')).send({ channel: 'EMAIL', to: 'not-an-address' }).expect(400);

    sms.failWith = 'textbee answered 401: Invalid API key';
    const failed = await as(request(t.http).post('/api/v1/admin/messaging/test')).send({ channel: 'SMS', to }).expect(200);
    expect(failed.body).toEqual({ status: 'FAILED', error: 'textbee answered 401: Invalid API key' });

    const list = await as(request(t.http).get('/api/v1/admin/messaging/messages?status=FAILED&channel=SMS')).expect(200);
    expect(list.body.data.some((m: { recipient: string; purpose: string }) => m.recipient === to && m.purpose === 'TEST')).toBe(true);

    const owner = await registerOwner(t);
    await owner.get('/admin/messaging/status').expect(403);
  });
});
