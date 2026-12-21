import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  distanceKm,
  insideCircle,
  routeDistanceKm,
  zonedDayRange,
  type MyTrackingDto,
  type TrackingHistory,
  type TrackingLiveItem,
  type TrackingSettingsDto,
} from '@endeshapay/shared';
import type { z } from 'zod';
import type { locationBatchSchema, trackingHistoryQuery, trackingSettingsSchema } from '@endeshapay/validation';
import type { RiderContext, TenantContext } from '../../common/context';
import { AppException, notFound } from '../../common/errors';
import { iso } from '../../common/format';
import { AuditService } from '../../services/audit.service';
import { ClockService, PrismaService } from '../../common/prisma.service';
import { NotificationService } from '../../services/notification.service';

/** Fixes worse than this are too vague to place a bike on a street, so they are dropped. */
const MAX_ACCURACY_M = 250;
/** A rider counts as having moved (ending a "not moving" spell) beyond this distance. */
const MOVED_KM = 0.2;
/** Positions are kept this long, then deleted by the nightly job. */
export const LOCATION_RETENTION_DAYS = 90;
const MAX_HISTORY_POINTS = 2_000;

type Settings = { trackingEnabled: boolean; trackingZoneLat: number | null; trackingZoneLng: number | null; trackingZoneRadiusKm: number | null; idleAlertHours: number | null };

function settingsDto(s: Settings | null): TrackingSettingsDto {
  const zone =
    s && s.trackingZoneLat !== null && s.trackingZoneLng !== null && s.trackingZoneRadiusKm !== null
      ? { lat: s.trackingZoneLat, lng: s.trackingZoneLng, radiusKm: s.trackingZoneRadiusKm }
      : null;
  return { enabled: !!s?.trackingEnabled, zone, idleAlertHours: s?.idleAlertHours ?? null };
}

/**
 * Location tracking from riders' phones. The fleet owner turns it on; each rider then chooses to
 * share while they work (consent is recorded). Phones send the positions they collected about once
 * a minute, and only while the rider app is open: browsers do not share location in the background.
 */
@Injectable()
export class TrackingService {
  private readonly logger = new Logger(TrackingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  // ── Settings (owner) ──────────────────────────────────

  async settings(ctx: TenantContext): Promise<TrackingSettingsDto> {
    return settingsDto(await this.prisma.organizationSettings.findUnique({ where: { organizationId: ctx.organizationId } }));
  }

  async updateSettings(ctx: TenantContext, input: z.output<typeof trackingSettingsSchema>): Promise<TrackingSettingsDto> {
    const data = {
      trackingEnabled: input.enabled,
      trackingZoneLat: input.zone?.lat ?? null,
      trackingZoneLng: input.zone?.lng ?? null,
      trackingZoneRadiusKm: input.zone?.radiusKm ?? null,
      idleAlertHours: input.idleAlertHours,
    };
    const saved = await this.prisma.tx(async (tx) => {
      const before = await tx.organizationSettings.findUnique({ where: { organizationId: ctx.organizationId } });
      const s = await tx.organizationSettings.upsert({ where: { organizationId: ctx.organizationId }, create: { organizationId: ctx.organizationId, ...data }, update: data });
      // A new or removed area starts fresh: nobody is "outside" until their next position says so.
      if (before?.trackingZoneLat !== data.trackingZoneLat || before?.trackingZoneLng !== data.trackingZoneLng || before?.trackingZoneRadiusKm !== data.trackingZoneRadiusKm) {
        await tx.riderLocation.updateMany({ where: { organizationId: ctx.organizationId }, data: { outsideZone: false } });
      }
      await this.audit.record(tx, ctx, { action: 'tracking.settings.update', entityType: 'Organization', entityId: ctx.organizationId, before: before ? settingsDto(before) : null, after: settingsDto(s) });
      return s;
    });
    return settingsDto(saved);
  }

  // ── Rider ─────────────────────────────────────────────

  async mine(ctx: RiderContext): Promise<MyTrackingDto> {
    const [s, rider] = await Promise.all([
      this.prisma.organizationSettings.findUnique({ where: { organizationId: ctx.organizationId }, select: { trackingEnabled: true } }),
      this.prisma.rider.findUniqueOrThrow({ where: { id: ctx.riderId }, select: { locationConsentAt: true } }),
    ]);
    return { enabled: !!s?.trackingEnabled, consent: !!rider.locationConsentAt };
  }

  async setConsent(ctx: RiderContext, consent: boolean): Promise<MyTrackingDto> {
    await this.prisma.tx(async (tx) => {
      await tx.rider.update({ where: { id: ctx.riderId }, data: { locationConsentAt: consent ? this.clock.now() : null } });
      // Stopping sharing also removes the rider from the live map at once.
      if (!consent) await tx.riderLocation.deleteMany({ where: { riderId: ctx.riderId } });
      await this.audit.record(tx, ctx, { action: consent ? 'tracking.consent.given' : 'tracking.consent.withdrawn', entityType: 'Rider', entityId: ctx.riderId });
    });
    return this.mine(ctx);
  }

  /** Stores a batch from the rider's phone and raises an alert when the rider leaves the work area. */
  async record(ctx: RiderContext, input: z.output<typeof locationBatchSchema>): Promise<{ accepted: number }> {
    if (ctx.riderStatus === 'TERMINATED') throw new AppException('RIDER_NOT_ELIGIBLE', 'Your account is closed.', HttpStatus.FORBIDDEN);
    const now = this.clock.now();
    const [settings, rider, assignment, last] = await Promise.all([
      this.prisma.organizationSettings.findUnique({ where: { organizationId: ctx.organizationId } }),
      this.prisma.rider.findUniqueOrThrow({ where: { id: ctx.riderId }, select: { locationConsentAt: true, fullName: true } }),
      this.prisma.riderAssignment.findFirst({
        where: { organizationId: ctx.organizationId, riderId: ctx.riderId, endsAt: null },
        orderBy: { startsAt: 'desc' },
        select: { motorbikeId: true, motorbike: { select: { registrationNumber: true } } },
      }),
      this.prisma.riderLocation.findUnique({ where: { riderId: ctx.riderId } }),
    ]);
    if (!settings?.trackingEnabled) throw new AppException('CONFLICT', 'Your fleet has turned location sharing off.', HttpStatus.CONFLICT);
    if (!rider.locationConsentAt) throw new AppException('FORBIDDEN', 'Turn on location sharing first.', HttpStatus.FORBIDDEN);

    // Keep plausible fixes only: accurate enough, not from the future, not older than a day.
    const oldest = now.getTime() - 24 * 3_600_000;
    const newest = now.getTime() + 2 * 60_000;
    const points = input.points
      .map((p) => ({ ...p, at: new Date(p.recordedAt) }))
      .filter((p) => (p.accuracyM ?? 0) <= MAX_ACCURACY_M && p.at.getTime() >= oldest && p.at.getTime() <= newest)
      .sort((a, b) => a.at.getTime() - b.at.getTime());
    if (!points.length) return { accepted: 0 };

    const motorbikeId = assignment?.motorbikeId ?? null;
    await this.prisma.locationPing.createMany({
      data: points.map((p) => ({
        organizationId: ctx.organizationId,
        riderId: ctx.riderId,
        motorbikeId,
        lat: p.lat,
        lng: p.lng,
        accuracyM: p.accuracyM ?? null,
        speedKmh: p.speedKmh ?? null,
        recordedAt: p.at,
      })),
    });

    const latest = points[points.length - 1]!;
    if (last && last.recordedAt >= latest.at) return { accepted: points.length };

    const zone = settingsDto(settings).zone;
    const outsideZone = zone ? !insideCircle(latest, zone, zone.radiusKm) : false;
    const moved = !last || distanceKm(last, latest) > MOVED_KM;
    const data = {
      organizationId: ctx.organizationId,
      motorbikeId,
      lat: latest.lat,
      lng: latest.lng,
      accuracyM: latest.accuracyM ?? null,
      speedKmh: latest.speedKmh ?? null,
      recordedAt: latest.at,
      outsideZone,
      ...(moved ? { idleAlertedAt: null } : {}),
    };
    await this.prisma.riderLocation.upsert({ where: { riderId: ctx.riderId }, create: { riderId: ctx.riderId, ...data }, update: data });

    if (outsideZone && !last?.outsideZone) {
      const bike = assignment?.motorbike.registrationNumber;
      await this.notifications.notify({
        organizationId: ctx.organizationId,
        userIds: await this.notifications.managersOf(ctx.organizationId),
        type: 'TRACKING_LEFT_AREA',
        title: `${rider.fullName} left the work area`,
        body: `${bike ? `${bike} is` : 'They are'} about ${distanceKm(latest, zone!).toFixed(1)} km from the centre of your area.`,
        entityType: 'Rider',
        entityId: ctx.riderId,
      });
    }
    return { accepted: points.length };
  }

  // ── Owner views ───────────────────────────────────────

  async live(ctx: TenantContext): Promise<TrackingLiveItem[]> {
    const riders = await this.prisma.rider.findMany({
      where: { organizationId: ctx.organizationId, archivedAt: null, status: { not: 'TERMINATED' } },
      orderBy: { fullName: 'asc' },
      select: {
        id: true,
        fullName: true,
        riderCode: true,
        locationConsentAt: true,
        lastLocation: true,
        assignments: { where: { endsAt: null }, take: 1, orderBy: { startsAt: 'desc' }, select: { motorbike: { select: { id: true, registrationNumber: true } } } },
      },
    });
    return riders.map((r) => ({
      riderId: r.id,
      riderName: r.fullName,
      riderCode: r.riderCode,
      sharing: !!r.locationConsentAt,
      motorbike: r.assignments[0]?.motorbike ?? null,
      location: r.lastLocation
        ? {
            lat: r.lastLocation.lat,
            lng: r.lastLocation.lng,
            accuracyM: r.lastLocation.accuracyM,
            speedKmh: r.lastLocation.speedKmh,
            recordedAt: iso(r.lastLocation.recordedAt),
            outsideZone: r.lastLocation.outsideZone,
          }
        : null,
    }));
  }

  /** Where a rider (or a motorbike, whoever rode it) went on one day, in the organisation's time zone. */
  async history(ctx: TenantContext, q: z.output<typeof trackingHistoryQuery>): Promise<TrackingHistory> {
    if (q.riderId && !(await this.prisma.rider.findFirst({ where: { id: q.riderId, organizationId: ctx.organizationId }, select: { id: true } }))) throw notFound('Rider');
    if (q.motorbikeId && !(await this.prisma.motorbike.findFirst({ where: { id: q.motorbikeId, organizationId: ctx.organizationId }, select: { id: true } }))) throw notFound('Motorbike');
    const { start, end } = zonedDayRange(q.date, ctx.timezone);
    const rows = await this.prisma.locationPing.findMany({
      where: {
        organizationId: ctx.organizationId,
        ...(q.riderId ? { riderId: q.riderId } : { motorbikeId: q.motorbikeId }),
        recordedAt: { gte: start, lt: end },
      },
      orderBy: { recordedAt: 'asc' },
      select: { lat: true, lng: true, recordedAt: true },
    });
    const step = Math.max(1, Math.ceil(rows.length / MAX_HISTORY_POINTS));
    const thinned = rows.filter((_, i) => i % step === 0 || i === rows.length - 1);
    return {
      date: q.date,
      riderId: q.riderId ?? null,
      motorbikeId: q.motorbikeId ?? null,
      points: thinned.map((r) => [r.lat, r.lng, iso(r.recordedAt)]),
      summary: {
        distanceKm: Math.round(routeDistanceKm(rows) * 10) / 10,
        firstAt: rows[0] ? iso(rows[0].recordedAt) : null,
        lastAt: rows.length ? iso(rows[rows.length - 1]!.recordedAt) : null,
        pointCount: rows.length,
      },
    };
  }

  // ── Jobs ──────────────────────────────────────────────

  /**
   * "Not moving" alerts: a rider whose phone is still sending positions (within the last 30
   * minutes) but who has stayed within 200 m for the organisation's idle-alert hours. One alert per
   * spell; it re-arms once the rider moves. Riders whose phone stopped sending are not alerted:
   * a closed app is not the same as a parked bike.
   */
  async idleAlerts(): Promise<number> {
    const now = this.clock.now();
    const orgs = await this.prisma.organizationSettings.findMany({
      where: { trackingEnabled: true, idleAlertHours: { not: null }, organization: { status: { in: ['TRIAL', 'ACTIVE'] } } },
      select: { organizationId: true, idleAlertHours: true },
    });
    let sent = 0;
    for (const org of orgs) {
      const hours = org.idleAlertHours!;
      const since = new Date(now.getTime() - hours * 3_600_000);
      const candidates = await this.prisma.riderLocation.findMany({
        where: { organizationId: org.organizationId, idleAlertedAt: null, recordedAt: { gte: new Date(now.getTime() - 30 * 60_000) } },
        select: { riderId: true, lat: true, lng: true, rider: { select: { fullName: true } } },
      });
      for (const c of candidates) {
        const pings = await this.prisma.locationPing.findMany({
          where: { organizationId: org.organizationId, riderId: c.riderId, recordedAt: { gte: new Date(since.getTime() - 15 * 60_000) } },
          orderBy: { recordedAt: 'asc' },
          select: { lat: true, lng: true, recordedAt: true },
        });
        // Needs positions covering the whole spell, all close to where the rider is now.
        if (!pings.length || pings[0]!.recordedAt > new Date(since.getTime() + 10 * 60_000)) continue;
        if (pings.some((p) => distanceKm(p, c) > MOVED_KM)) continue;
        await this.prisma.riderLocation.update({ where: { riderId: c.riderId }, data: { idleAlertedAt: now } });
        await this.notifications.notify({
          organizationId: org.organizationId,
          userIds: await this.notifications.managersOf(org.organizationId),
          type: 'TRACKING_NOT_MOVING',
          title: `${c.rider.fullName} has not moved for ${hours} hour${hours === 1 ? '' : 's'}`,
          body: 'Their phone is still sharing a position, but it has stayed in one place.',
          entityType: 'Rider',
          entityId: c.riderId,
        });
        sent++;
      }
    }
    return sent;
  }

  /** Deletes positions older than the retention period. */
  async purgeOld(): Promise<number> {
    const cutoff = new Date(this.clock.now().getTime() - LOCATION_RETENTION_DAYS * 86_400_000);
    const { count } = await this.prisma.locationPing.deleteMany({ where: { recordedAt: { lt: cutoff } } });
    if (count) this.logger.log(`Deleted ${count} location points older than ${LOCATION_RETENTION_DAYS} days`);
    return count;
  }

}
