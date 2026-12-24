import { addDays } from '@endeshapay/shared';
import { bootApp, registerOwner, riderWithSchedule, type Owner, type TestApp } from './helpers';

/** Smallest valid JPEG header: the upload check sniffs the bytes, not the name. */
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);

describe('rider reports: incidents and maintenance with photos', () => {
  let t: TestApp;
  let owner: Owner;
  beforeAll(async () => {
    t = await bootApp();
    owner = await registerOwner(t, 'Reports Fleet');
  });
  afterAll(() => t.close());

  it('a rider reports an accident with photos; the owner sees it, the evidence and gets told', async () => {
    const r = await riderWithSchedule(t, owner);
    const photo = await r.me.upload('/me/files', { purpose: 'incident' }, { buffer: jpeg, name: 'crash.jpg' }).expect(201);

    const res = await r.me
      .post('/me/incidents', {
        type: 'ACCIDENT',
        severity: 'HIGH',
        occurredAt: t.clock.now().toISOString(),
        location: 'Thika Road, Roysambu',
        description: 'A matatu hit my back wheel at the stage',
        attachmentFileIds: [photo.body.id],
        // Ignored: the rider and bike always come from the session.
        riderId: 'someone-else',
        motorbikeId: 'another-bike',
      })
      .expect(201);
    expect(res.body).toMatchObject({ type: 'ACCIDENT', status: 'OPEN', reportedByRider: true, rider: { id: r.riderId }, motorbike: { id: r.motorbikeId } });
    expect(res.body.attachments).toEqual([expect.objectContaining({ fileId: photo.body.id, fileName: 'crash.jpg', mimeType: 'image/jpeg' })]);

    const mine = await r.me.get('/me/incidents').expect(200);
    expect(mine.body.data.map((i: { id: string }) => i.id)).toEqual([res.body.id]);

    const list = await owner.get(`/org/incidents?riderId=${r.riderId}`).expect(200);
    expect(list.body.data[0]).toMatchObject({ id: res.body.id, reportedByRider: true });
    expect(list.body.data[0].attachments).toHaveLength(1);
    await owner.get(`/org/files/${photo.body.id}/url`).expect(200);
    expect(await t.prisma.notification.count({ where: { type: 'INCIDENT_REPORTED', entityId: res.body.id } })).toBeGreaterThan(0);

    // The rider can open their evidence; another rider cannot.
    await r.me.get(`/me/files/${photo.body.id}/url`).expect(200);
    const other = await riderWithSchedule(t, owner);
    await other.me.get(`/me/files/${photo.body.id}/url`).expect(404);
    expect((await other.me.get('/me/incidents').expect(200)).body.data).toEqual([]);
  });

  it('refuses photos another person uploaded, future times, and incident types riders cannot log', async () => {
    const r = await riderWithSchedule(t, owner);
    const other = await riderWithSchedule(t, owner);
    const theirs = await other.me.upload('/me/files', { purpose: 'incident' }, { buffer: jpeg, name: 'x.jpg' }).expect(201);
    const base = { type: 'THEFT', occurredAt: t.clock.now().toISOString(), description: 'Side mirror stolen while parked' };

    await r.me.post('/me/incidents', { ...base, attachmentFileIds: [theirs.body.id] }).expect(404);
    const future = new Date(t.clock.now().getTime() + 3 * 3_600_000).toISOString();
    const late = await r.me.post('/me/incidents', { ...base, occurredAt: future }).expect(400);
    expect(late.body.error.details.fields.occurredAt).toBeDefined();
    await r.me.post('/me/incidents', { ...base, type: 'DISCIPLINARY' }).expect(400);
    await r.me.post('/me/incidents', { ...base, attachmentFileIds: Array.from({ length: 7 }, (_, i) => `f${i}`) }).expect(400);
  });

  it('a rider logs a service they paid for; it reaches expenses only when the owner adds it, once', async () => {
    const r = await riderWithSchedule(t, owner);
    const receipt = await r.me.upload('/me/files', { purpose: 'maintenance' }, { buffer: jpeg, name: 'receipt.jpg' }).expect(201);
    const res = await r.me
      .post('/me/maintenance', {
        type: 'SERVICE',
        title: 'Oil change and chain tightening',
        serviceDate: t.today,
        odometerKm: '12450',
        garage: 'Kamau Motors',
        amountPaid: '850',
        attachmentFileIds: [receipt.body.id],
      })
      .expect(201);
    expect(res.body).toMatchObject({ status: 'COMPLETED', totalCost: '850.00', expenseId: null, reportedByRider: { id: r.riderId }, motorbike: { id: r.motorbikeId } });
    expect(res.body.attachments).toHaveLength(1);
    expect(await t.prisma.expense.count({ where: { motorbikeId: r.motorbikeId } })).toBe(0);

    const mine = await r.me.get('/me/maintenance').expect(200);
    expect(mine.body.data[0].id).toBe(res.body.id);
    await r.me.get(`/me/files/${receipt.body.id}/url`).expect(200);

    const added = await owner.post(`/org/maintenance/records/${res.body.id}/add-to-expenses`, {}).expect(200);
    expect(added.body.expenseId).toEqual(expect.any(String));
    const expense = await t.prisma.expense.findUniqueOrThrow({ where: { id: added.body.expenseId } });
    expect(expense.amount.toFixed(2)).toBe('850.00');
    await owner.post(`/org/maintenance/records/${res.body.id}/add-to-expenses`, {}).expect(409);
    expect(await t.prisma.expense.count({ where: { motorbikeId: r.motorbikeId } })).toBe(1);
  });

  it('"needs doing" may be dated ahead; "done" may not; nothing to add when nothing was paid', async () => {
    const r = await riderWithSchedule(t, owner);
    const base = { type: 'REPAIR', title: 'Front brake pads worn out' };
    await r.me.post('/me/maintenance', { ...base, serviceDate: addDays(t.today, 2) }).expect(400);
    const due = await r.me.post('/me/maintenance', { ...base, status: 'SCHEDULED', serviceDate: addDays(t.today, 2) }).expect(201);
    expect(due.body.status).toBe('SCHEDULED');
    await r.me.post('/me/maintenance', { ...base, status: 'IN_PROGRESS', serviceDate: t.today }).expect(400);
    await owner.post(`/org/maintenance/records/${due.body.id}/add-to-expenses`, {}).expect(409);
  });

  it('follows the owner switching incidents or maintenance off', async () => {
    const r = await riderWithSchedule(t, owner);
    await owner.patch('/org/settings', { hiddenFeatures: ['incidents', 'maintenance'] }).expect(200);
    try {
      expect((await r.me.get('/me/dashboard').expect(200)).body.features).toEqual({ incidents: false, maintenance: false });
      await r.me.post('/me/incidents', { type: 'OTHER', occurredAt: t.clock.now().toISOString(), description: 'Something happened' }).expect(403);
      await r.me.post('/me/maintenance', { type: 'OTHER', title: 'Something done', serviceDate: t.today }).expect(403);
    } finally {
      await owner.patch('/org/settings', { hiddenFeatures: [] }).expect(200);
    }
    expect((await r.me.get('/me/dashboard').expect(200)).body.features).toEqual({ incidents: true, maintenance: true });
  });
});
