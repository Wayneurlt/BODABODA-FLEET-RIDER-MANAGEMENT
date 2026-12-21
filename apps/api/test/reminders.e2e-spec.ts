import { zonedDateTimeToInstant } from '@endeshapay/shared';
import { JobsService } from '../src/modules/jobs/jobs.service';
import { bootApp, declare, registerOwner, riderWithSchedule, type Owner, type RiderFixture, type TestApp } from './helpers';

describe('payment due reminders', () => {
  let t: TestApp;
  let owner: Owner;
  let jobs: JobsService;
  const at = (time: string) => t.clock.set(zonedDateTimeToInstant(t.today, time, 'Africa/Nairobi'));
  const reminders = (riderId: string) =>
    t.prisma.notification.count({ where: { type: 'PAYMENT_DUE_SOON', user: { rider: { id: riderId } } } });

  beforeAll(async () => {
    t = await bootApp();
    owner = await registerOwner(t);
    jobs = t.app.get(JobsService);
  });
  afterAll(() => t.close());

  it('reminds once in the hour before the due time, only riders with money still to send', async () => {
    const unpaid: RiderFixture = await riderWithSchedule(t, owner);
    const declared: RiderFixture = await riderWithSchedule(t, owner);
    // Reads create today's obligations.
    await unpaid.me.get('/me/dashboard').expect(200);
    await declared.me.get('/me/dashboard').expect(200);
    await declare(declared, '500.00');

    at('08:00');
    await jobs.sendDueReminders();
    expect(await reminders(unpaid.riderId)).toBe(0); // too early

    at('20:15'); // due 21:00 (other suites share this database, so count per rider)
    expect(await jobs.sendDueReminders()).toBeGreaterThanOrEqual(1);
    expect(await reminders(unpaid.riderId)).toBe(1);
    expect(await reminders(declared.riderId)).toBe(0);

    const n = await t.prisma.notification.findFirstOrThrow({ where: { type: 'PAYMENT_DUE_SOON', user: { rider: { id: unpaid.riderId } } } });
    expect(n.title).toContain('KES 500');
    expect(n.title).toContain('21:00');
    expect(n.entityType).toBe('PaymentObligation');

    at('20:45');
    expect(await jobs.sendDueReminders()).toBe(0); // never twice
    expect(await reminders(unpaid.riderId)).toBe(1);
  });
});
