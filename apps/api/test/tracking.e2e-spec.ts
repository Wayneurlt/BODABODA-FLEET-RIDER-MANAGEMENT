import { TrackingService } from '../src/modules/tracking/tracking.service';
import { addManager, bootApp, registerOwner, riderWithSchedule, type Owner, type RiderFixture, type TestApp } from './helpers';

const cbd = { lat: -1.2864, lng: 36.8172 }; // Nairobi CBD
const westlands = { lat: -1.2676, lng: 36.8108 }; // ~2 km away
const thika = { lat: -1.0333, lng: 37.0693 }; // ~40 km away

describe('tracking', () => {
  let t: TestApp;
  let owner: Owner;
  let rider: RiderFixture;
  const at = (minutesAgo: number) => new Date(t.clock.now().getTime() - minutesAgo * 60_000).toISOString();

  beforeAll(async () => {
    t = await bootApp();
    owner = await registerOwner(t, 'Tracking Fleet');
    rider = await riderWithSchedule(t, owner);
  });
  afterAll(() => t.close());

  it('is off until the owner turns it on, and a rider shares only after agreeing', async () => {
    expect((await rider.me.get('/me/tracking').expect(200)).body).toEqual({ enabled: false, consent: false });
    await rider.me.post('/me/tracking/points', { points: [{ ...cbd, recordedAt: at(1) }] }).expect(409);

    await owner.put('/org/tracking/settings', { enabled: true, zone: { ...cbd, radiusKm: 10 }, idleAlertHours: 1 }).expect(200);
    expect((await rider.me.get('/me/tracking').expect(200)).body).toEqual({ enabled: true, consent: false });
    await rider.me.post('/me/tracking/points', { points: [{ ...cbd, recordedAt: at(1) }] }).expect(403);

    await rider.me.post('/me/tracking/consent', { consent: true }).expect(200);
    const res = await rider.me
      .post('/me/tracking/points', {
        points: [
          { ...westlands, recordedAt: at(1), accuracyM: 12 },
          { ...cbd, recordedAt: at(5), accuracyM: 10 },
          { ...cbd, recordedAt: at(3), accuracyM: 5000 }, // too vague: dropped
        ],
      })
      .expect(200);
    expect(res.body.accepted).toBe(2);
  });

  it('shows the latest position on the live map and keeps the route for the day', async () => {
    const live = await owner.get('/org/tracking/live').expect(200);
    const me = live.body.find((r: { riderId: string }) => r.riderId === rider.riderId);
    expect(me.sharing).toBe(true);
    expect(me.motorbike.id).toBe(rider.motorbikeId);
    expect(me.location).toMatchObject({ lat: westlands.lat, lng: westlands.lng, outsideZone: false });

    const byRider = await owner.get(`/org/tracking/history?date=${t.today}&riderId=${rider.riderId}`).expect(200);
    expect(byRider.body.points).toHaveLength(2);
    expect(byRider.body.summary.distanceKm).toBeGreaterThan(1.5);
    const byBike = await owner.get(`/org/tracking/history?date=${t.today}&motorbikeId=${rider.motorbikeId}`).expect(200);
    expect(byBike.body.summary.pointCount).toBe(2);
    await owner.get(`/org/tracking/history?date=${t.today}`).expect(400);
  });

  it('alerts owners and managers once when a rider leaves the work area', async () => {
    const manager = await addManager(t, owner);
    await rider.me.post('/me/tracking/points', { points: [{ ...thika, recordedAt: at(0) }] }).expect(200);
    await rider.me.post('/me/tracking/points', { points: [{ ...thika, recordedAt: new Date(t.clock.now().getTime() + 30_000).toISOString() }] }).expect(200);
    const alerts = await t.prisma.notification.findMany({ where: { type: 'TRACKING_LEFT_AREA', entityId: rider.riderId } });
    expect(alerts.map((a) => a.userId).sort()).toEqual([owner.userId, manager.userId].sort());

    // Managers can look but not change the settings.
    await manager.get('/org/tracking/live').expect(200);
    await manager.put('/org/tracking/settings', { enabled: false, zone: null, idleAlertHours: null }).expect(403);
  });

  it('keeps fleets apart', async () => {
    const other = await registerOwner(t, 'Other Tracking Fleet');
    const live = await other.get('/org/tracking/live').expect(200);
    expect(live.body.find((r: { riderId: string }) => r.riderId === rider.riderId)).toBeUndefined();
    await other.get(`/org/tracking/history?date=${t.today}&riderId=${rider.riderId}`).expect(404);
  });

  it('sends one "not moving" alert when a sharing rider stays put for the set hours', async () => {
    const r2 = await riderWithSchedule(t, owner);
    await r2.me.post('/me/tracking/consent', { consent: true }).expect(200);
    const points = [80, 60, 40, 20, 1].map((m) => ({ ...cbd, lat: cbd.lat + (m % 3) * 0.00003, recordedAt: at(m) }));
    await r2.me.post('/me/tracking/points', { points }).expect(200);
    const tracking = t.app.get(TrackingService);
    expect(await tracking.idleAlerts()).toBeGreaterThanOrEqual(1);
    expect(await t.prisma.notification.count({ where: { type: 'TRACKING_NOT_MOVING', entityId: r2.riderId } })).toBe(2); // owner + manager
    await tracking.idleAlerts();
    expect(await t.prisma.notification.count({ where: { type: 'TRACKING_NOT_MOVING', entityId: r2.riderId } })).toBe(2);
  });

  it('stops sharing at once when the rider withdraws consent', async () => {
    await rider.me.post('/me/tracking/consent', { consent: false }).expect(200);
    const live = await owner.get('/org/tracking/live').expect(200);
    const me = live.body.find((r: { riderId: string }) => r.riderId === rider.riderId);
    expect(me).toMatchObject({ sharing: false, location: null });
    await rider.me.post('/me/tracking/points', { points: [{ ...cbd, recordedAt: at(0) }] }).expect(403);
  });
});
