import { Injectable } from '@nestjs/common';
import type { z } from 'zod';
import type {
  announcementSchema,
  auditQuery,
  leaveTypeSchema,
  updateOrganizationSchema,
  updateOrgSettingsSchema,
} from '@endeshapay/validation';
import { OPTIONAL_FEATURES, type AnnouncementDto, type AuditLogDto, type LeaveTypeDto, type OptionalFeature, type OrganizationDto, type Paginated } from '@endeshapay/shared';
import type { RiderContext, TenantContext } from '../../common/context';
import { notFound } from '../../common/errors';
import { iso, isoOrNull, pageArgs, paged } from '../../common/format';
import { ClockService, PrismaService } from '../../common/prisma.service';
import { AuditService } from '../../services/audit.service';
import { NotificationService } from '../../services/notification.service';
import { PlanLimitsService, subscriptionSummary } from '../../services/plan-limits.service';
import { MessagingService } from '../messaging/messaging.service';

@Injectable()
export class OrganizationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
    private readonly limits: PlanLimitsService,
    private readonly messaging: MessagingService,
  ) {}

  async get(ctx: TenantContext): Promise<OrganizationDto> {
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: ctx.organizationId }, include: { settings: true } });
    const settings = org.settings ?? (await this.prisma.organizationSettings.create({ data: { organizationId: org.id } }));
    const [sub, usage] = await Promise.all([this.limits.currentSubscription(this.prisma, org.id), this.limits.usage(this.prisma, org.id)]);
    return {
      id: org.id,
      name: org.name,
      slug: org.slug,
      status: org.status,
      country: org.country,
      currency: org.currency,
      timezone: org.timezone,
      phone: org.phone,
      email: org.email,
      address: org.address,
      trialEndsAt: isoOrNull(org.trialEndsAt),
      settings: {
        waiveOnApprovedLeave: settings.waiveOnApprovedLeave,
        waiveOnApprovedSickOff: settings.waiveOnApprovedSickOff,
        allowCustomAmounts: settings.allowCustomAmounts,
        defaultDueTime: settings.defaultDueTime,
        defaultRestDays: settings.defaultRestDays,
        receiptPrefix: settings.receiptPrefix,
        expiryReminderDays: settings.expiryReminderDays,
        hiddenFeatures: settings.hiddenFeatures.filter((f): f is OptionalFeature => (OPTIONAL_FEATURES as readonly string[]).includes(f)),
        smsReminders: settings.smsReminders,
        smsAvailable: this.messaging.smsEnabled,
      },
      subscription: sub ? subscriptionSummary(sub) : null,
      usage,
    };
  }

  async update(ctx: TenantContext, input: z.output<typeof updateOrganizationSchema>): Promise<OrganizationDto> {
    await this.prisma.tx(async (tx) => {
      const before = await tx.organization.findUniqueOrThrow({ where: { id: ctx.organizationId } });
      const data = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
      const after = await tx.organization.update({ where: { id: ctx.organizationId }, data });
      await this.audit.record(tx, ctx, { action: 'org.update', entityType: 'Organization', entityId: after.id, before, after });
    });
    return this.get(ctx);
  }

  async updateSettings(ctx: TenantContext, input: z.output<typeof updateOrgSettingsSchema>): Promise<OrganizationDto> {
    await this.prisma.tx(async (tx) => {
      const before = await tx.organizationSettings.upsert({ where: { organizationId: ctx.organizationId }, create: { organizationId: ctx.organizationId }, update: {} });
      const after = await tx.organizationSettings.update({ where: { organizationId: ctx.organizationId }, data: input });
      await this.audit.record(tx, ctx, { action: 'org.settings', entityType: 'OrganizationSettings', entityId: ctx.organizationId, before, after });
    });
    return this.get(ctx);
  }

  // ── Leave types ───────────────────────────────────────

  async leaveTypes(organizationId: string, activeOnly = false): Promise<LeaveTypeDto[]> {
    const rows = await this.prisma.leaveType.findMany({
      where: { organizationId, ...(activeOnly ? { isActive: true } : {}) },
      orderBy: { name: 'asc' },
    });
    return rows.map((t) => ({
      id: t.id,
      code: t.code,
      name: t.name,
      description: t.description,
      waivesRemittance: t.waivesRemittance,
      maxDaysPerYear: t.maxDaysPerYear,
      requiresDocument: t.requiresDocument,
      isActive: t.isActive,
    }));
  }

  async createLeaveType(ctx: TenantContext, input: z.output<typeof leaveTypeSchema>): Promise<LeaveTypeDto> {
    const row = await this.prisma.tx(async (tx) => {
      const t = await tx.leaveType.create({ data: { ...input, organizationId: ctx.organizationId, createdAt: this.clock.now() } });
      await this.audit.record(tx, ctx, { action: 'leavetype.create', entityType: 'LeaveType', entityId: t.id, after: t });
      return t;
    });
    return (await this.leaveTypes(ctx.organizationId)).find((t) => t.id === row.id)!;
  }

  async updateLeaveType(ctx: TenantContext, id: string, input: Partial<z.output<typeof leaveTypeSchema>>): Promise<LeaveTypeDto> {
    await this.prisma.tx(async (tx) => {
      const before = await tx.leaveType.findFirst({ where: { id, organizationId: ctx.organizationId } });
      if (!before) throw notFound('Leave type');
      const after = await tx.leaveType.update({ where: { id }, data: input });
      await this.audit.record(tx, ctx, { action: 'leavetype.update', entityType: 'LeaveType', entityId: id, before, after });
    });
    return (await this.leaveTypes(ctx.organizationId)).find((t) => t.id === id)!;
  }

  // ── Announcements ─────────────────────────────────────

  async announcements(organizationId: string, q: { page: number; pageSize: number }): Promise<Paginated<AnnouncementDto>> {
    const where = { organizationId };
    const [rows, total] = await Promise.all([
      this.prisma.announcement.findMany({ where, orderBy: { publishedAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.announcement.count({ where }),
    ]);
    const names = await this.userNames(rows.map((r) => r.createdById));
    return paged(
      rows.map((a) => ({ id: a.id, title: a.title, body: a.body, publishedAt: iso(a.publishedAt), createdByName: names.get(a.createdById) ?? null })),
      total,
      q,
    );
  }

  async announce(ctx: TenantContext, input: z.output<typeof announcementSchema>): Promise<AnnouncementDto> {
    const now = this.clock.now();
    const a = await this.prisma.tx(async (tx) => {
      const row = await tx.announcement.create({
        data: { organizationId: ctx.organizationId, title: input.title, body: input.body, createdById: ctx.userId, publishedAt: now, createdAt: now },
      });
      await this.audit.record(tx, ctx, { action: 'announcement.create', entityType: 'Announcement', entityId: row.id, after: row });
      return row;
    });
    const riders = await this.prisma.rider.findMany({
      where: { organizationId: ctx.organizationId, userId: { not: null }, status: { not: 'TERMINATED' }, archivedAt: null },
      select: { userId: true },
    });
    await this.notifications.notify({
      organizationId: ctx.organizationId,
      userIds: riders.map((r) => r.userId!),
      type: 'ANNOUNCEMENT',
      title: input.title,
      body: input.body.slice(0, 280),
      entityType: 'Announcement',
      entityId: a.id,
    });
    const names = await this.userNames([ctx.userId]);
    return { id: a.id, title: a.title, body: a.body, publishedAt: iso(a.publishedAt), createdByName: names.get(ctx.userId) ?? null };
  }

  async riderAnnouncements(ctx: RiderContext, q: { page: number; pageSize: number }) {
    return this.announcements(ctx.organizationId, q);
  }

  // ── Audit log ─────────────────────────────────────────

  async auditLogs(ctx: TenantContext, q: z.output<typeof auditQuery>): Promise<Paginated<AuditLogDto>> {
    const where = {
      organizationId: ctx.organizationId,
      ...(q.action ? { action: { startsWith: q.action } } : {}),
      ...(q.entityType ? { entityType: q.entityType } : {}),
      ...(q.actorUserId ? { actorUserId: q.actorUserId } : {}),
      ...(q.from || q.to
        ? { createdAt: { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(q.to) } : {}) } }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.auditLog.count({ where }),
    ]);
    const names = await this.userNames(rows.map((r) => r.actorUserId));
    return paged(rows.map((r) => auditDto(r, names)), total, q);
  }

  async userNames(ids: Array<string | null | undefined>): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter((x): x is string => !!x))];
    if (!unique.length) return new Map();
    const users = await this.prisma.user.findMany({ where: { id: { in: unique } }, select: { id: true, fullName: true } });
    return new Map(users.map((u) => [u.id, u.fullName]));
  }
}

export function auditDto(
  r: { id: string; createdAt: Date; action: string; entityType: string; entityId: string | null; actorUserId: string | null; actorRole: string | null; before: unknown; after: unknown; ip: string | null },
  names: Map<string, string>,
  organizationName?: string | null,
): AuditLogDto {
  return {
    id: r.id,
    createdAt: iso(r.createdAt),
    action: r.action,
    entityType: r.entityType,
    entityId: r.entityId,
    actorName: r.actorUserId ? names.get(r.actorUserId) ?? null : r.actorRole === 'SYSTEM' ? 'System' : null,
    actorRole: r.actorRole,
    ...(organizationName !== undefined ? { organizationName } : {}),
    before: r.before ?? null,
    after: r.after ?? null,
    ip: r.ip,
  };
}
