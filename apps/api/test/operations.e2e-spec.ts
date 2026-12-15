import { addDays, zonedDateTimeToInstant } from '@bodamanager/shared';
import { bootApp, declare, registerOwner, riderWithSchedule, TZ, type Owner, type TestApp } from './helpers';

describe('leave and sick-off', () => {
  let t: TestApp;
  let owner: Owner;
  beforeAll(async () => {
    t = await bootApp();
    owner = await registerOwner(t, 'Leave Fleet');
  });
  afterEach(() => t.clock.set(zonedDateTimeToInstant(t.today, '08:00', TZ)));
  afterAll(() => t.close());

  it('approved leave waives remittance for those days and marks attendance', async () => {
    const r = await riderWithSchedule(t, owner, { amount: '500.00' });
    const types = await r.me.get('/me/leave-types').expect(200);
    expect(Array.isArray(types.body)).toBe(true);
    const annual = types.body.find((x: { code: string }) => x.code === 'ANNUAL');
    const leave = await r.me.post('/me/leave', { leaveTypeId: annual.id, startDate: addDays(t.today, 1), endDate: addDays(t.today, 2), reason: 'Family wedding upcountry' }).expect(201);
    expect(leave.body.status).toBe('PENDING');

    const overlap = await r.me.post('/me/leave', { leaveTypeId: annual.id, startDate: addDays(t.today, 2), endDate: addDays(t.today, 3), reason: 'Overlapping request' }).expect(409);
    expect(overlap.body.error.code).toBe('OVERLAPPING_REQUEST');

    await owner.post(`/org/leave/${leave.body.id}/approve`, { note: 'Approved' }).expect(200);
    await owner.post(`/org/leave/${leave.body.id}/approve`, {}).expect(409); // never decided twice

    t.clock.set(zonedDateTimeToInstant(addDays(t.today, 3), '08:00', TZ));
    const obligations = await r.me.get('/me/obligations?pageSize=10').expect(200);
    const byDate = new Map(obligations.body.data.map((o: { periodStart: string; status: string }) => [o.periodStart, o.status]));
    expect(byDate.get(addDays(t.today, 1))).toBe('WAIVED');
    expect(byDate.get(addDays(t.today, 2))).toBe('WAIVED');
    expect(byDate.get(addDays(t.today, 3))).toBe('OPEN');

    const att = await t.prisma.attendance.findMany({ where: { riderId: r.riderId } });
    expect(att.filter((a) => a.status === 'APPROVED_LEAVE')).toHaveLength(2);
  });

  it('approving leave after obligations exist waives them with an audited adjustment', async () => {
    const r = await riderWithSchedule(t, owner, { amount: '500.00' });
    await r.me.get('/me/dashboard').expect(200); // generates today's obligation
    const types = (await r.me.get('/me/leave-types').expect(200)).body;
    const leave = await r.me.post('/me/leave', { leaveTypeId: types[0].id, startDate: t.today, endDate: t.today, reason: 'Sudden family emergency' }).expect(201);
    await owner.post(`/org/leave/${leave.body.id}/approve`, {}).expect(200);
    const d = (await r.me.get('/me/dashboard').expect(200)).body;
    expect(d.outstanding).toBe('0.00');
    expect(await t.prisma.paymentAdjustment.count({ where: { riderId: r.riderId, type: 'WAIVER' } })).toBe(1);
  });

  it('sick-off: clarification, response, approval; medical files are restricted', async () => {
    const r = await riderWithSchedule(t, owner);
    const sick = await r.me.post('/me/sick-offs', { startDate: t.today, expectedReturnDate: addDays(t.today, 2), description: 'Malaria' }).expect(201);
    await owner.post(`/org/sick-offs/${sick.body.id}/request-clarification`, { note: 'Please share the clinic note' }).expect(200);
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
    const upload = await r.me.upload('/me/files', { purpose: 'sickoff' }, { buffer: pdf, name: 'note.pdf' }).expect(201);
    await r.me.post(`/me/sick-offs/${sick.body.id}/respond`, { note: 'Attached the clinic note', attachmentFileIds: [upload.body.id] }).expect(200);
    const file = await t.prisma.storedFile.findUniqueOrThrow({ where: { id: upload.body.id } });
    expect(file.sensitivity).toBe('MEDICAL');

    // Rider can open their own attachment; access is audited.
    const url = await r.me.get(`/me/files/${upload.body.id}/url`).expect(200);
    expect(url.body.url).toMatch(/^\/api\/v1\/files\/signed\//);
    expect(await t.prisma.auditLog.count({ where: { entityId: upload.body.id, action: 'file.medical_access' } })).toBe(1);

    // Another rider in the same organisation gets a 404.
    const other = await riderWithSchedule(t, owner);
    await other.me.get(`/me/files/${upload.body.id}/url`).expect(404);

    await owner.post(`/org/sick-offs/${sick.body.id}/approve`, {}).expect(200);
    const rider = await t.prisma.rider.findUniqueOrThrow({ where: { id: r.riderId } });
    expect(rider.status).toBe('SICK_OFF');
  });
});

describe('attendance', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await bootApp();
  });
  afterAll(() => t.close());

  it('records the register and audits corrections', async () => {
    const owner = await registerOwner(t, 'Attendance Fleet');
    const r = await riderWithSchedule(t, owner);
    const reg = await owner.get(`/org/attendance?date=${t.today}`).expect(200);
    expect(reg.body.rows.some((x: { rider: { id: string } }) => x.rider.id === r.riderId)).toBe(true);

    await owner.put('/org/attendance', { date: t.today, entries: [{ riderId: r.riderId, status: 'PRESENT' }] }).expect(200);
    await owner.put('/org/attendance', { date: t.today, entries: [{ riderId: r.riderId, status: 'ABSENT', note: 'Bike breakdown' }] }).expect(200);
    const rows = await t.prisma.attendance.findMany({ where: { riderId: r.riderId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe('ABSENT');
    expect(await t.prisma.auditLog.count({ where: { organizationId: owner.orgId, action: { startsWith: 'attendance' } } })).toBeGreaterThanOrEqual(2);

    const summary = await owner.get(`/org/attendance/summary?from=${t.today}&to=${t.today}`).expect(200);
    expect(summary.body).toBeDefined();
  });

  it("other organisations' riders cannot be marked", async () => {
    const a = await registerOwner(t, 'Att A');
    const b = await registerOwner(t, 'Att B');
    const rb = await riderWithSchedule(t, b);
    await a.put('/org/attendance', { date: t.today, entries: [{ riderId: rb.riderId, status: 'PRESENT' }] }).expect(404);
  });
});

describe('reports reconcile with the ledger', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await bootApp();
  });
  afterAll(() => t.close());

  it('collections count only approved money and the ledger cache matches allocations', async () => {
    const owner = await registerOwner(t, 'Report Fleet');
    const r1 = await riderWithSchedule(t, owner, { amount: '500.00' });
    const r2 = await riderWithSchedule(t, owner, { amount: '400.00' });
    const p1 = await declare(r1, '500.00');
    const p2 = await declare(r2, '600.00'); // 200 credit
    const p3 = await declare(r2, '150.00');
    await declare(r1, '75.00'); // stays pending
    await owner.post(`/org/payments/${p1.id}/approve`, {}).expect(200);
    await owner.post(`/org/payments/${p2.id}/approve`, {}).expect(200);
    await owner.post(`/org/payments/${p3.id}/reject`, { reason: 'Not on the statement' }).expect(200);
    await owner.post('/org/payments', { riderId: r1.riderId, amount: '50.00', method: 'CASH' }).expect(201);
    const ob = await t.prisma.paymentObligation.findFirstOrThrow({ where: { riderId: r1.riderId } });
    await owner.post(`/org/obligations/${ob.id}/adjustments`, { type: 'WAIVER', amount: '100.00', reason: 'Puncture on the way' }).expect(201);

    const col = await owner.get(`/org/reports/collections?from=${t.today}&to=${t.today}`).expect(200);
    expect(col.body.totals.collected).toBe('1150.00');
    expect(col.body.totals.pending).toBe('75.00');
    expect(col.body.totals.rejected).toBe('150.00');
    expect(col.body.totals.expected).toBe('800.00'); // 500 + 400 − 100 waiver

    const recon = await owner.get('/org/reports/reconciliation').expect(200);
    expect(recon.body.checkedObligations).toBe(2);
    expect(recon.body.mismatches).toEqual([]);

    const outstanding = await owner.get(`/org/reports/outstanding?to=${t.today}`).expect(200);
    expect(outstanding.body.totals.credit).toBe('350.00'); // r1: 550 paid vs 400 due → 150; r2: 200
    expect(outstanding.body.totals.outstanding).toBe('0.00');

    const csv = await owner.get(`/org/reports/collections?from=${t.today}&to=${t.today}&format=csv`).expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    const pdf = await owner.get(`/org/reports/outstanding?format=pdf`).expect(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');

    const dash = await owner.get('/org/dashboard').expect(200);
    expect(dash.body.today.collected).toBe('1150.00');
    expect(dash.body.today.pendingCount).toBe(1);
  });
});
