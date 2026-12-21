import { Injectable, Logger } from '@nestjs/common';
import type { NotificationChannel } from '@endeshapay/database';
import { isoOrNull, iso, pageArgs, paged } from '../common/format';
import { ClockService, PrismaService, type Db } from '../common/prisma.service';
import type { NotificationDto, NotificationList } from '@endeshapay/shared';
import { PushService } from '../modules/push/push.service';

export interface NotifyInput {
  organizationId: string | null;
  userIds: string[];
  type: string; // template key, e.g. PAYMENT_APPROVED
  title: string;
  body: string;
  entityType?: string;
  entityId?: string;
}

/**
 * Channel adapters deliver a notification outside the app. Release 1 ships IN_APP (the
 * Notification row) plus Web Push to phones (PushService, called directly); SMS (Africa's Talking) and WhatsApp Cloud API adapters
 * implement this interface later and are registered in `adapters` without touching callers.
 */
export interface ChannelAdapter {
  channel: NotificationChannel;
  /** Return true when the template key should be sent on this channel. */
  supports(type: string): boolean;
  send(delivery: { notificationId: string; userId: string; title: string; body: string; type: string }): Promise<{ providerMessageId?: string }>;
}

@Injectable()
export class NotificationService {
  private readonly logger = new Logger('Notifications');
  private readonly adapters: ChannelAdapter[] = [];

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly push: PushService,
  ) {}

  registerAdapter(adapter: ChannelAdapter): void {
    this.adapters.push(adapter);
  }

  /** Writes in-app notifications. Best effort: never fails the business operation that triggered it. */
  async notify(input: NotifyInput, db: Db = this.prisma): Promise<void> {
    const userIds = [...new Set(input.userIds)].filter(Boolean);
    if (!userIds.length) return;
    try {
      const createdAt = this.clock.now();
      await db.notification.createMany({
        data: userIds.map((userId) => ({
          organizationId: input.organizationId,
          userId,
          type: input.type,
          title: input.title,
          body: input.body,
          entityType: input.entityType ?? null,
          entityId: input.entityId ?? null,
          createdAt,
        })),
      });
      // Phone notifications: sent a moment later, off the request, after the caller's transaction commits.
      this.push.deliverLater(userIds, input);
      // Other external channels (none registered yet).
      for (const adapter of this.adapters.filter((a) => a.supports(input.type))) {
        this.logger.debug(`Channel ${adapter.channel} would deliver ${input.type}`);
      }
    } catch (err) {
      this.logger.error(`Failed to notify (${input.type}): ${(err as Error).message}`);
    }
  }

  /** Active owners and managers of an organisation. */
  async managersOf(organizationId: string, db: Db = this.prisma): Promise<string[]> {
    const rows = await db.membership.findMany({
      where: { organizationId, status: 'ACTIVE' },
      select: { userId: true },
    });
    return rows.map((r) => r.userId);
  }

  async riderUserId(riderId: string, db: Db = this.prisma): Promise<string | null> {
    const r = await db.rider.findUnique({ where: { id: riderId }, select: { userId: true } });
    return r?.userId ?? null;
  }

  async list(userId: string, q: { page: number; pageSize: number; unreadOnly?: boolean }): Promise<NotificationList> {
    const where = { userId, ...(q.unreadOnly ? { readAt: null } : {}) };
    const [rows, total, unread] = await Promise.all([
      this.prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    const data: NotificationDto[] = rows.map((n) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      entityType: n.entityType,
      entityId: n.entityId,
      readAt: isoOrNull(n.readAt),
      createdAt: iso(n.createdAt),
    }));
    return { ...paged(data, total, q), unread };
  }

  async markRead(userId: string, id: string): Promise<void> {
    await this.prisma.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: this.clock.now() } });
  }

  async markAllRead(userId: string): Promise<void> {
    await this.prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: this.clock.now() } });
  }
}
