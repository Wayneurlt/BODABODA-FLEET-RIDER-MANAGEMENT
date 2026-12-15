import request from 'supertest';
import { addManager, bootApp, login, PASSWORD, phone, registerOwner, riderWithSchedule, type Owner, type TestApp } from './helpers';

describe('team members', () => {
  let t: TestApp;
  let owner: Owner;
  beforeAll(async () => {
    t = await bootApp();
    owner = await registerOwner(t, 'Team Fleet');
  });
  afterAll(() => t.close());

  it('an owner adds a manager, who signs in with the one-time password and must change it', async () => {
    const managerPhone = phone('74');
    const res = await owner.post('/org/members', { fullName: 'Grace Achieng', phone: managerPhone }).expect(201);
    expect(res.body.member).toMatchObject({ fullName: 'Grace Achieng', role: 'MANAGER', status: 'ACTIVE', canResetPassword: true });
    expect(res.body.credentials).toMatchObject({ phone: managerPhone });

    const token = await login(t, managerPhone, res.body.credentials.temporaryPassword, 'owner');
    const blocked = await request(t.http).get('/api/v1/org/riders').set('Authorization', `Bearer ${token}`).set('X-Organization-Id', owner.orgId).expect(403);
    expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');

    const list = await owner.get('/org/members').expect(200);
    expect(list.body.map((m: { role: string }) => m.role).sort()).toEqual(['MANAGER', 'OWNER']);

    // Adding the same person twice is refused.
    const again = await owner.post('/org/members', { fullName: 'Grace Achieng', phone: managerPhone }).expect(409);
    expect(again.body.error.code).toBe('CONFLICT');
  });

  it('links an owner of another organisation without a new password, and never resets theirs', async () => {
    const other = await registerOwner(t, 'Other Fleet');
    const res = await owner.post('/org/members', { fullName: 'Other Owner', phone: other.phone }).expect(201);
    expect(res.body.credentials).toBeNull();
    expect(res.body.member.canResetPassword).toBe(false);
    await owner.post(`/org/members/${res.body.member.id}/reset-password`, {}).expect(403);
    // Their own sign-in still works and now reaches both organisations.
    const token = await login(t, other.phone, PASSWORD, 'owner');
    await request(t.http).get('/api/v1/org').set('Authorization', `Bearer ${token}`).set('X-Organization-Id', owner.orgId).expect(200);
  });

  it('refuses rider phone numbers', async () => {
    const r = await riderWithSchedule(t, owner);
    const res = await owner.post('/org/members', { fullName: 'Test Rider', phone: r.phone }).expect(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('removing a manager ends their access at once; owners and self cannot be removed', async () => {
    const manager = await addManager(t, owner);
    const list = await owner.get('/org/members').expect(200);
    const m = list.body.find((x: { userId: string }) => x.userId === manager.userId);
    const ownerRow = list.body.find((x: { role: string }) => x.role === 'OWNER');

    // Managers can see the team but not change it.
    await manager.get('/org/members').expect(200);
    await manager.post(`/org/members/${m.id}/revoke`, {}).expect(403);
    await manager.post('/org/members', { fullName: 'Sneaky', phone: phone('74') }).expect(403);

    await owner.post(`/org/members/${ownerRow.id}/revoke`, {}).expect(403);
    const revoked = await owner.post(`/org/members/${m.id}/revoke`, {}).expect(200);
    expect(revoked.body.status).toBe('REVOKED');
    await owner.post(`/org/members/${m.id}/revoke`, {}).expect(409);
    // Their only workplace: signed out everywhere.
    await manager.get('/org/riders').expect(401);

    // Adding them back restores the same membership.
    const back = await owner.post('/org/members', { fullName: 'Test Manager', phone: manager.phone }).expect(201);
    expect(back.body.member.id).toBe(m.id);
    expect(back.body.credentials).toBeNull();
  });

  it('an owner can reset a manager’s password; their sessions end', async () => {
    const manager = await addManager(t, owner);
    const m = (await owner.get('/org/members').expect(200)).body.find((x: { userId: string }) => x.userId === manager.userId);
    const res = await owner.post(`/org/members/${m.id}/reset-password`, {}).expect(200);
    expect(res.body).toMatchObject({ phone: manager.phone });
    await manager.get('/org/riders').expect(401);
    await login(t, manager.phone, res.body.temporaryPassword, 'owner');
  });
});
