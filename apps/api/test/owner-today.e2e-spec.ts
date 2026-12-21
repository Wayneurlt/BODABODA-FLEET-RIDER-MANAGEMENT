import { JobsService } from '../src/modules/jobs/jobs.service';
import { bootApp, declare, registerOwner, riderWithSchedule, type Owner, type TestApp } from './helpers';

describe('owner today page and evening summary', () => {
  let t: TestApp;
  let owner: Owner;

  beforeAll(async () => {
    t = await bootApp();
    owner = await registerOwner(t);
  });
  afterAll(() => t.close());

  it('lists payments to confirm and riders who have not paid, then sends one evening summary', async () => {
    const quiet = await riderWithSchedule(t, owner);
    const payer = await riderWithSchedule(t, owner);
    const sent = await declare(payer, '200.00');

    let d = (await owner.get('/org/dashboard').expect(200)).body;
    expect(d.pendingPayments.map((p: { id: string }) => p.id)).toEqual([sent.id]);
    const byRider = Object.fromEntries(d.notPaidToday.map((n: { riderId: string }) => [n.riderId, n]));
    expect(byRider[quiet.riderId]).toMatchObject({ left: '500.00', pending: '0.00' });
    expect(byRider[payer.riderId]).toMatchObject({ left: '500.00', pending: '200.00' });
    expect(byRider[quiet.riderId].phone).toBe(quiet.phone);

    await owner.post(`/org/payments/${sent.id}/approve`, {}).expect(200);
    const full = await declare(payer, '300.00');
    await owner.post(`/org/payments/${full.id}/approve`, {}).expect(200);
    d = (await owner.get('/org/dashboard').expect(200)).body;
    expect(d.pendingPayments).toHaveLength(0);
    expect(d.notPaidToday.map((n: { riderId: string }) => n.riderId)).toEqual([quiet.riderId]);

    const jobs = t.app.get(JobsService);
    const summaries = () =>
      t.prisma.notification.findMany({ where: { type: 'DAILY_SUMMARY', entityId: { startsWith: `${owner.orgId}:` }, userId: owner.userId } });
    await jobs.sendDailySummaries(8); // the test clock is 08:00 Nairobi
    const [n] = await summaries();
    expect(n?.title).toBe('Today: KES 500 of KES 1,000 collected');
    expect(n?.body).toBe('1 rider still to pay.');
    await jobs.sendDailySummaries(8);
    expect(await summaries()).toHaveLength(1);
  });

  it('lets the owner switch off parts of the app they do not use', async () => {
    const res = await owner.patch('/org/settings', { hiddenFeatures: ['maintenance', 'incidents', 'maintenance'] }).expect(200);
    expect(res.body.settings.hiddenFeatures).toEqual(['maintenance', 'incidents']);
    await owner.patch('/org/settings', { hiddenFeatures: ['spaceships'] }).expect(400);
    expect((await owner.get('/org').expect(200)).body.settings.hiddenFeatures).toEqual(['maintenance', 'incidents']);
  });
});
