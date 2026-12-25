import { Injectable, Logger } from '@nestjs/common';
import { env } from '../../config/env';
import { ClockService, PrismaService } from '../../common/prisma.service';
import { sendWebPush, type VapidKeys } from './web-push';

export type PushApp = 'owner' | 'rider' | 'admin';

export interface PushMessage {
  type: string;
  title: string;
  body: string;
  entityType?: string | null;
  entityId?: string | null;
}

/** Where a tap on the notification lands, per app. Mirrors the notifications pages. */
export function pushUrl(app: string, entityType?: string | null, entityId?: string | null): string {
  if (app === 'owner') {
    if (entityType === 'Payment') return entityId ? `/payments?tab=all&open=${encodeURIComponent(entityId)}` : '/payments';
    if ((entityType === 'Rider' || entityType === 'Motorbike') && entityId) return `/${entityType === 'Rider' ? 'riders' : 'motorbikes'}/${encodeURIComponent(entityId)}`;
    const owner: Record<string, string> = { Billing: '/billing', DailySummary: '/', LeaveRequest: '/leave', SickOffRequest: '/leave?tab=sickoff', Incident: '/incidents', MaintenanceSchedule: '/maintenance', Announcement: '/announcements' };
    return (entityType && owner[entityType]) || '/notifications';
  }
  if (app === 'rider') {
    const rider: Record<string, string> = { PaymentObligation: '/pay', Payment: '/payments', LeaveRequest: '/leave', SickOffRequest: '/sick-off', Announcement: '/announcements' };
    return (entityType && rider[entityType]) || '/notifications';
  }
  return '/';
}

/**
 * Web Push to the phones a user has turned notifications on for. Disabled (silently) until
 * VAPID keys are configured. Dead subscriptions (404/410 from the push service) are removed;
 * a subscription that keeps failing for other reasons is dropped after MAX_FAILURES.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger('Push');
  static readonly MAX_FAILURES = 20;

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
  ) {}

  get vapid(): VapidKeys | null {
    const e = env();
    if (!e.VAPID_PUBLIC_KEY || !e.VAPID_PRIVATE_KEY) return null;
    return { publicKey: e.VAPID_PUBLIC_KEY, privateKey: e.VAPID_PRIVATE_KEY, subject: e.VAPID_SUBJECT };
  }

  config(): { enabled: boolean; publicKey: string | null } {
    const v = this.vapid;
    return { enabled: !!v, publicKey: v?.publicKey ?? null };
  }

  async subscribe(userId: string, input: { endpoint: string; keys: { p256dh: string; auth: string }; app: PushApp }, userAgent: string | null): Promise<void> {
    const data = { userId, app: input.app, p256dh: input.keys.p256dh, auth: input.keys.auth, userAgent, failureCount: 0 };
    // One row per browser; a different person signing in on the same phone takes it over.
    await this.prisma.pushSubscription.upsert({ where: { endpoint: input.endpoint }, create: { endpoint: input.endpoint, ...data }, update: data });
  }

  async unsubscribe(userId: string, endpoint: string): Promise<void> {
    await this.prisma.pushSubscription.deleteMany({ where: { endpoint, userId } });
  }

  async count(userId: string): Promise<number> {
    return this.prisma.pushSubscription.count({ where: { userId } });
  }

  /** Fire and forget: called after the in-app notification rows are written. */
  deliverLater(userIds: string[], message: PushMessage): void {
    if (!this.vapid || !userIds.length) return;
    setTimeout(() => {
      this.deliver(userIds, message).catch((err) => this.logger.error(`Push failed (${message.type}): ${(err as Error).message}`));
    }, 1500).unref();
  }

  /** Sends to every subscription of the users. Returns how many were delivered. */
  async deliver(userIds: string[], message: PushMessage): Promise<number> {
    const vapid = this.vapid;
    if (!vapid) return 0;
    const subs = await this.prisma.pushSubscription.findMany({ where: { userId: { in: userIds } } });
    if (!subs.length) return 0;
    const unread = await this.prisma.notification.groupBy({ by: ['userId'], where: { userId: { in: [...new Set(subs.map((s) => s.userId))] }, readAt: null }, _count: { _all: true } });
    const badge = new Map(unread.map((u) => [u.userId, u._count._all]));

    let delivered = 0;
    await Promise.all(
      subs.map(async (s) => {
        const payload = {
          title: message.title,
          body: message.body,
          url: pushUrl(s.app, message.entityType, message.entityId),
          tag: message.entityId ? `${message.entityType}:${message.entityId}` : message.type,
          badge: badge.get(s.userId) ?? 0,
        };
        const res = await sendWebPush(s, payload, vapid, { urgency: 'high' });
        if (res.status >= 200 && res.status < 300) {
          delivered++;
          await this.prisma.pushSubscription.update({ where: { id: s.id }, data: { lastSuccessAt: this.clock.now(), failureCount: 0 } }).catch(() => undefined);
        } else if (res.gone || s.failureCount + 1 >= PushService.MAX_FAILURES) {
          await this.prisma.pushSubscription.deleteMany({ where: { id: s.id } });
        } else {
          this.logger.warn(`Push to ${new URL(s.endpoint).host} failed: ${res.status} ${res.error ?? ''}`.trim());
          await this.prisma.pushSubscription.update({ where: { id: s.id }, data: { failureCount: { increment: 1 } } }).catch(() => undefined);
        }
      }),
    );
    return delivered;
  }
}
