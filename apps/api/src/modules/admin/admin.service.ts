import { HttpStatus, Injectable } from '@nestjs/common';
import type { Organization, Prisma } from '@endeshapay/database';
import {
  addDays,
  fromCents,
  instantToDateOnly,
  normalisePhone,
  orgToday,
  startOfMonth,
  zonedDayRange,
  type AdminCreatedOrganization,
  type AdminPasswordReset,
  type AdminDashboard,
  type AdminOrganizationDetail,
  type AdminOrganizationListItem,
  type AdminSubscriptionListItem,
  type AdminUserDetail,
  type AdminUserListItem,
  type AuthEventDto,
  type DateOnly,
  type Paginated,
  type PlanDto,
  type SubscriptionPaymentDto,
} from '@endeshapay/shared';
import type { z } from 'zod';
import type {
  adminCreateOrganizationSchema,
  adminOrgListQuery,
  adminOrgStatusSchema,
  adminUpdateOrganizationSchema,
  adminUserListQuery,
  adminUserStatusSchema,
  adjustSubscriptionSchema,
  assignSubscriptionSchema,
  auditQuery,
  planSchema,
  PlatformSettings,
  subscriptionListQuery,
  subscriptionPaymentSchema,
  updatePlanSchema,
} from '@endeshapay/validation';
import type { PlatformContext } from '../../common/context';
import { AppException, conflict, fieldError, forbidden, invalidTransition, notFound } from '../../common/errors';
import { cents, iso, isoOrNull, money, pageArgs, paged } from '../../common/format';
import { PlatformSettingsCache } from '../../common/platform-settings.cache';
import { ClockService, PrismaService } from '../../common/prisma.service';
import { AuditService } from '../../services/audit.service';
import { addCycle, hashPassword, OrgFactoryService, temporaryPassword } from '../../services/org-factory.service';
import { billableBikesWhere, PER_BIKE_PLAN, perBikePrices, subscriptionSummary } from '../../services/plan-limits.service';
import { bikesRunningOutFirst, extendBikes, paymentDto } from '../billing/billing.service';
import { auditDto } from '../organization/organization.service';

const LIVE_SUBSCRIPTION = ['TRIALING', 'ACTIVE', 'PAST_DUE'] as const;
const AUTH_ALERT_TYPES = ['LOGIN_FAILED', 'REFRESH_REUSE_DETECTED'] as const;

export interface AuthEventQuery {
  page: number;
  pageSize: number;
  type?: string;
  from?: DateOnly;
  to?: DateOnly;
}

/**
 * Platform administration. By design this service reads tenant data only as counts and
 * subscription/billing facts: never rider payments, balances, national IDs or medical files.
 */
@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
    private readonly factory: OrgFactoryService,
    private readonly settingsCache: PlatformSettingsCache,
  ) {}

  // ── Dashboard ─────────────────────────────────────────

  async dashboard(): Promise<AdminDashboard> {
    const settings = await this.settingsCache.get();
    const tz = settings.defaultTimezone;
    const now = this.clock.now();
    const today = orgToday(tz, now);
    const thisMonthStart = zonedDayRange(startOfMonth(today), tz).start;
    const lastMonthStart = zonedDayRange(startOfMonth(addDays(startOfMonth(today), -1)), tz).start;
    const seriesFrom = addDays(today, -29);
    const seriesStart = zonedDayRange(seriesFrom, tz).start;

    const [orgGroups, owners, riders, motorbikes, newOrgs, thisMonth, lastMonth, liveSubs, subGroups, renewals, recent, alerts] = await Promise.all([
      this.prisma.organization.groupBy({ by: ['status'], _count: true }),
      this.prisma.membership.findMany({ where: { role: 'OWNER', status: 'ACTIVE' }, distinct: ['userId'], select: { userId: true } }),
      this.prisma.rider.count({ where: { archivedAt: null, status: { not: 'TERMINATED' } } }),
      this.prisma.motorbike.count({ where: { archivedAt: null, status: { notIn: ['SOLD', 'RETIRED'] } } }),
      this.prisma.organization.findMany({ where: { createdAt: { gte: seriesStart } }, select: { createdAt: true } }),
      this.prisma.subscriptionPayment.aggregate({ where: { paidAt: { gte: thisMonthStart } }, _sum: { amount: true } }),
      this.prisma.subscriptionPayment.aggregate({ where: { paidAt: { gte: lastMonthStart, lt: thisMonthStart } }, _sum: { amount: true } }),
      this.prisma.subscription.findMany({ where: { status: { in: ['ACTIVE', 'PAST_DUE'] } }, select: { amount: true, billingCycle: true } }),
      this.prisma.subscription.groupBy({ by: ['status'], _count: true }),
      this.prisma.subscription.count({ where: { status: { in: ['ACTIVE', 'PAST_DUE', 'TRIALING'] }, currentPeriodEnd: { gte: now, lte: new Date(now.getTime() + 14 * 86_400_000) } } }),
      this.prisma.organization.findMany({ orderBy: { createdAt: 'desc' }, take: 5 }),
      this.prisma.authEvent.findMany({ where: { type: { in: [...AUTH_ALERT_TYPES] } }, orderBy: { createdAt: 'desc' }, take: 10 }),
    ]);

    const orgCount = (s: string) => orgGroups.find((g) => g.status === s)?._count ?? 0;
    const subCount = (s: string) => subGroups.find((g) => g.status === s)?._count ?? 0;
    const perDay = new Map<DateOnly, number>();
    for (const o of newOrgs) {
      const d = instantToDateOnly(o.createdAt, tz);
      perDay.set(d, (perDay.get(d) ?? 0) + 1);
    }
    const mrrCents = liveSubs.reduce((s, x) => s + (x.billingCycle === 'ANNUAL' ? Math.round(cents(x.amount) / 12) : cents(x.amount)), 0);

    return {
      organizations: {
        total: orgGroups.reduce((s, g) => s + g._count, 0),
        trial: orgCount('TRIAL'),
        active: orgCount('ACTIVE'),
        suspended: orgCount('SUSPENDED'),
        deactivated: orgCount('DEACTIVATED'),
      },
      owners: owners.length,
      riders,
      motorbikes,
      newRegistrations: Array.from({ length: 30 }, (_, i) => addDays(seriesFrom, i)).map((date) => ({ date, count: perDay.get(date) ?? 0 })),
      revenue: {
        thisMonth: money(thisMonth._sum.amount ?? 0),
        lastMonth: money(lastMonth._sum.amount ?? 0),
        mrr: fromCents(mrrCents),
        arr: fromCents(mrrCents * 12),
      },
      subscriptions: {
        trialing: subCount('TRIALING'),
        active: subCount('ACTIVE'),
        pastDue: subCount('PAST_DUE'),
        expired: subCount('EXPIRED'),
        renewalsDue14d: renewals,
      },
      recentOrganizations: await this.orgItems(recent),
      recentAuthAlerts: alerts.map((a) => ({ id: a.id, type: a.type, identifier: a.identifier, ip: a.ip, at: iso(a.createdAt) })),
    };
  }

  // ── Organisations ─────────────────────────────────────

  private async orgItems(rows: Organization[]): Promise<AdminOrganizationListItem[]> {
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const [owners, bikes, riders, subs, activity] = await Promise.all([
      this.prisma.membership.findMany({
        where: { organizationId: { in: ids }, role: 'OWNER', status: 'ACTIVE' },
        include: { user: { select: { id: true, fullName: true, phone: true, email: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.motorbike.groupBy({ by: ['organizationId'], where: { organizationId: { in: ids }, archivedAt: null, status: { notIn: ['SOLD', 'RETIRED'] } }, _count: true }),
      this.prisma.rider.groupBy({ by: ['organizationId'], where: { organizationId: { in: ids }, archivedAt: null, status: { not: 'TERMINATED' } }, _count: true }),
      this.prisma.subscription.findMany({
        where: { organizationId: { in: ids }, status: { in: [...LIVE_SUBSCRIPTION] } },
        include: { plan: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.auditLog.groupBy({ by: ['organizationId'], where: { organizationId: { in: ids } }, _max: { createdAt: true } }),
    ]);
    return rows.map((o) => {
      const owner = owners.find((m) => m.organizationId === o.id)?.user ?? null;
      const sub = subs.find((s) => s.organizationId === o.id);
      return {
        id: o.id,
        name: o.name,
        slug: o.slug,
        status: o.status,
        owner: owner ? { id: owner.id, fullName: owner.fullName, phone: owner.phone, email: owner.email } : null,
        motorbikeCount: bikes.find((b) => b.organizationId === o.id)?._count ?? 0,
        riderCount: riders.find((r) => r.organizationId === o.id)?._count ?? 0,
        subscription: sub ? subscriptionSummary(sub) : null,
        createdAt: iso(o.createdAt),
        lastActivityAt: isoOrNull(activity.find((a) => a.organizationId === o.id)?._max.createdAt),
      };
    });
  }

  async organizations(q: z.output<typeof adminOrgListQuery>): Promise<Paginated<AdminOrganizationListItem>> {
    const where: Prisma.OrganizationWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.planId ? { subscriptions: { some: { planId: q.planId, status: { in: [...LIVE_SUBSCRIPTION] } } } } : {}),
      ...(q.q
        ? {
            OR: [
              { name: { contains: q.q, mode: 'insensitive' } },
              { slug: { contains: q.q.toLowerCase() } },
              { memberships: { some: { role: 'OWNER', user: { OR: [{ fullName: { contains: q.q, mode: 'insensitive' } }, { phone: { contains: q.q } }, { email: { contains: q.q.toLowerCase() } }] } } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.organization.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.organization.count({ where }),
    ]);
    return paged(await this.orgItems(rows), total, q);
  }

  async createOrganization(ctx: PlatformContext, input: z.output<typeof adminCreateOrganizationSchema>): Promise<AdminCreatedOrganization> {
    const plan = await this.prisma.subscriptionPlan.findUnique({ where: { id: input.planId } });
    if (!plan || !plan.isActive) throw new AppException('VALIDATION_FAILED', 'Choose an active plan', HttpStatus.BAD_REQUEST, { fields: { planId: 'Choose an active plan' } });
    const password = temporaryPassword();
    const passwordHash = await hashPassword(password);
    const org = await this.prisma.tx(async (tx) => {
      const { org: created } = await this.factory.create(tx, {
        name: input.name,
        timezone: input.timezone,
        owner: { fullName: input.ownerFullName, phone: input.ownerPhone, email: input.ownerEmail ?? null, passwordHash, mustChangePassword: true },
        plan,
        billingCycle: input.billingCycle,
        trialDays: input.trialDays,
        createdById: ctx.userId,
      });
      await this.audit.record(tx, ctx, { organizationId: null, action: 'admin.organization.create', entityType: 'Organization', entityId: created.id, after: { name: created.name, planId: plan.id } });
      return created;
    });
    const [item] = await this.orgItems([org]);
    return { organization: item!, ownerCredentials: { identifier: input.ownerPhone, temporaryPassword: password } };
  }

  async organization(id: string): Promise<AdminOrganizationDetail> {
    const org = await this.prisma.organization.findUnique({ where: { id } });
    if (!org) throw notFound('Organisation');
    const since = new Date(this.clock.now().getTime() - 30 * 86_400_000);
    const [[item], members, history, paymentsLast30d, activeRiders] = await Promise.all([
      this.orgItems([org]),
      this.prisma.membership.findMany({
        where: { organizationId: id, status: 'ACTIVE' },
        include: { user: { select: { id: true, fullName: true, phone: true, email: true, lastLoginAt: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.subscription.findMany({ where: { organizationId: id }, include: { plan: true, payments: { orderBy: { paidAt: 'desc' } } }, orderBy: { createdAt: 'desc' } }),
      this.prisma.payment.count({ where: { organizationId: id, createdAt: { gte: since } } }),
      this.prisma.rider.count({ where: { organizationId: id, status: 'ACTIVE', archivedAt: null } }),
    ]);
    const lastLogins = members.map((m) => m.user.lastLoginAt).filter((d): d is Date => !!d);
    return {
      ...item!,
      country: org.country,
      currency: org.currency,
      timezone: org.timezone,
      phone: org.phone,
      email: org.email,
      address: org.address,
      suspendedAt: isoOrNull(org.suspendedAt),
      suspendedReason: org.suspendedReason,
      owners: members.map((m) => ({ id: m.user.id, fullName: m.user.fullName, phone: m.user.phone, email: m.user.email, role: m.role, lastLoginAt: isoOrNull(m.user.lastLoginAt) })),
      subscriptionHistory: history.map((s) => ({ ...subscriptionSummary(s), createdAt: iso(s.createdAt), payments: s.payments.map(subscriptionPaymentDto) })),
      activity: {
        paymentsLast30d,
        activeRiders,
        lastLoginAt: lastLogins.length ? iso(new Date(Math.max(...lastLogins.map((d) => d.getTime())))) : null,
      },
    };
  }

  async updateOrganization(ctx: PlatformContext, id: string, input: z.output<typeof adminUpdateOrganizationSchema>): Promise<AdminOrganizationDetail> {
    await this.prisma.tx(async (tx) => {
      const before = await tx.organization.findUnique({ where: { id } });
      if (!before) throw notFound('Organisation');
      const after = await tx.organization.update({
        where: { id },
        data: {
          ...(input.name ? { name: input.name } : {}),
          ...(input.phone !== undefined ? { phone: input.phone || null } : {}),
          ...(input.email !== undefined ? { email: input.email || null } : {}),
          ...(input.address !== undefined ? { address: input.address || null } : {}),
        },
      });
      await this.audit.record(tx, ctx, { organizationId: null, action: 'admin.organization.update', entityType: 'Organization', entityId: id, before, after });
    });
    return this.organization(id);
  }

  /** Suspended orgs become read-only; deactivated orgs are blocked entirely (enforced in ScopeGuard). */
  async setOrganizationStatus(ctx: PlatformContext, id: string, input: z.output<typeof adminOrgStatusSchema>): Promise<AdminOrganizationDetail> {
    await this.prisma.tx(async (tx) => {
      const before = await tx.organization.findUnique({ where: { id } });
      if (!before) throw notFound('Organisation');
      if (before.status === input.status) throw invalidTransition(`This organisation is already ${input.status.toLowerCase()}`);
      const now = this.clock.now();
      const moved = await tx.organization.updateMany({
        where: { id, status: before.status },
        data: {
          status: input.status,
          suspendedAt: input.status === 'ACTIVE' ? null : now,
          suspendedReason: input.status === 'ACTIVE' ? null : input.reason,
        },
      });
      if (moved.count !== 1) throw conflict('CONFLICT', 'The organisation changed while you were editing. Refresh and try again.');
      await this.audit.record(tx, ctx, {
        organizationId: null,
        action: `admin.organization.${input.status.toLowerCase()}`,
        entityType: 'Organization',
        entityId: id,
        before: { status: before.status },
        after: { status: input.status, reason: input.reason },
      });
    });
    return this.organization(id);
  }

  // ── Users ─────────────────────────────────────────────

  private readonly USER_INCLUDE = {
    memberships: { where: { status: 'ACTIVE' }, include: { organization: { select: { id: true, name: true } } } },
    rider: { select: { organization: { select: { id: true, name: true } } } },
  } satisfies Prisma.UserInclude;

  /**
   * Riders are their fleet's employees, not platform customers: the console shows a rider-only
   * account with its name and contact details masked (enough to confirm a match when helping
   * with a sign-in), never the full record.
   */
  private userItem(u: Prisma.UserGetPayload<{ include: AdminService['USER_INCLUDE'] }>): AdminUserListItem {
    const masked = isRiderOnly(u);
    return {
      id: u.id,
      fullName: masked ? maskName(u.fullName) : u.fullName,
      email: masked ? maskEmail(u.email) : u.email,
      phone: masked ? maskPhone(u.phone) : u.phone,
      masked,
      status: u.status,
      type: u.platformRole ? 'platform' : u.rider ? 'rider' : 'owner',
      platformRole: u.platformRole,
      organizations: [
        ...u.memberships.map((m) => ({ id: m.organization.id, name: m.organization.name, role: m.role })),
        ...(u.rider ? [{ id: u.rider.organization.id, name: u.rider.organization.name, role: 'RIDER' as const }] : []),
      ],
      lastLoginAt: isoOrNull(u.lastLoginAt),
      createdAt: iso(u.createdAt),
    };
  }

  async users(q: z.output<typeof adminUserListQuery>): Promise<Paginated<AdminUserListItem>> {
    const where: Prisma.UserWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.type === 'platform' ? { platformRole: { not: null } } : {}),
      ...(q.type === 'rider' ? { rider: { isNot: null } } : {}),
      ...(q.type === 'owner' ? { platformRole: null, memberships: { some: {} } } : {}),
      ...(q.q ? { OR: userSearch(q.q) } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({ where, include: this.USER_INCLUDE, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.user.count({ where }),
    ]);
    return paged(rows.map((u) => this.userItem(u)), total, q);
  }

  async user(id: string): Promise<AdminUserDetail> {
    const u = await this.prisma.user.findUnique({ where: { id }, include: this.USER_INCLUDE });
    if (!u) throw notFound('User');
    const [events, activeSessions] = await Promise.all([
      this.prisma.authEvent.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' }, take: 50 }),
      this.prisma.session.count({ where: { userId: id, revokedAt: null, rotatedAt: null, expiresAt: { gt: this.clock.now() } } }),
    ]);
    return {
      ...this.userItem(u),
      authEvents: events.map((e) => ({ id: e.id, type: e.type, ip: e.ip, userAgent: e.userAgent, at: iso(e.createdAt) })),
      activeSessions,
    };
  }

  /** Disabling a user revokes every session immediately. Staff cannot disable themselves. */
  async setUserStatus(ctx: PlatformContext, id: string, input: z.output<typeof adminUserStatusSchema>): Promise<AdminUserDetail> {
    if (id === ctx.userId) throw forbidden('You cannot change the status of your own account');
    await this.prisma.tx(async (tx) => {
      const before = await tx.user.findUnique({ where: { id } });
      if (!before) throw notFound('User');
      if (before.status === input.status) throw invalidTransition(`This account is already ${input.status.toLowerCase()}`);
      const now = this.clock.now();
      await tx.user.update({ where: { id }, data: { status: input.status } });
      if (input.status === 'DISABLED') await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: now } });
      await this.audit.record(tx, ctx, {
        organizationId: null,
        action: input.status === 'DISABLED' ? 'admin.user.disable' : 'admin.user.enable',
        entityType: 'User',
        entityId: id,
        before: { status: before.status },
        after: { status: input.status, reason: input.reason },
      });
    });
    return this.user(id);
  }

  /**
   * Gives an owner, manager or staff member a one-time password. They must choose their own at the
   * next sign in, and every existing session ends. Not for your own account (use Change password)
   * and not for riders: a rider's password is reset by their fleet, which knows how to reach them.
   */
  async resetUserPassword(ctx: PlatformContext, id: string): Promise<AdminPasswordReset> {
    if (id === ctx.userId) throw forbidden('Use Change password to change your own password');
    const password = temporaryPassword();
    let login = '';
    await this.prisma.tx(async (tx) => {
      const u = await tx.user.findUnique({ where: { id }, include: this.USER_INCLUDE });
      if (!u) throw notFound('User');
      if (isRiderOnly(u)) throw forbidden("A rider's password is reset by their fleet owner from the rider's page");
      login = u.email ?? u.phone ?? '';
      await tx.user.update({ where: { id }, data: { passwordHash: await hashPassword(password), mustChangePassword: true } });
      await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: this.clock.now() } });
      await this.audit.record(tx, ctx, { organizationId: null, action: 'admin.user.reset_password', entityType: 'User', entityId: id });
    });
    return { login, temporaryPassword: password };
  }

  // ── Plans ─────────────────────────────────────────────

  async plans(): Promise<PlanDto[]> {
    const [plans, counts] = await Promise.all([
      this.prisma.subscriptionPlan.findMany({ orderBy: [{ sortOrder: 'asc' }, { monthlyPrice: 'asc' }] }),
      this.prisma.subscription.groupBy({ by: ['planId'], where: { status: { in: [...LIVE_SUBSCRIPTION] } }, _count: true }),
    ]);
    return plans.map((p) => planDto(p, counts.find((c) => c.planId === p.id)?._count ?? 0));
  }

  async createPlan(ctx: PlatformContext, input: z.output<typeof planSchema>): Promise<PlanDto> {
    const plan = await this.prisma.tx(async (tx) => {
      if (await tx.subscriptionPlan.findUnique({ where: { code: input.code } })) {
        throw conflict('CONFLICT', 'A plan with this code already exists', { fields: { code: 'A plan with this code already exists' } });
      }
      const p = await tx.subscriptionPlan.create({
        data: {
          code: input.code,
          name: input.name,
          description: input.description ?? null,
          monthlyPrice: input.monthlyPrice,
          annualPrice: input.annualPrice,
          maxMotorbikes: input.maxMotorbikes ?? null,
          maxRiders: input.maxRiders ?? null,
          trialDays: input.trialDays,
          isActive: input.isActive,
          sortOrder: input.sortOrder,
          createdAt: this.clock.now(),
        },
      });
      await this.audit.record(tx, ctx, { organizationId: null, action: 'admin.plan.create', entityType: 'SubscriptionPlan', entityId: p.id, after: p });
      return p;
    });
    return planDto(plan, 0);
  }

  /** Plans are never deleted; deactivate instead. Price changes apply to new subscriptions only. */
  async updatePlan(ctx: PlatformContext, id: string, input: z.output<typeof updatePlanSchema>): Promise<PlanDto> {
    const plan = await this.prisma.tx(async (tx) => {
      const before = await tx.subscriptionPlan.findUnique({ where: { id } });
      if (!before) throw notFound('Plan');
      const after = await tx.subscriptionPlan.update({
        where: { id },
        data: {
          ...(input.name ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description || null } : {}),
          ...(input.monthlyPrice !== undefined ? { monthlyPrice: input.monthlyPrice } : {}),
          ...(input.annualPrice !== undefined ? { annualPrice: input.annualPrice } : {}),
          ...(input.maxMotorbikes !== undefined ? { maxMotorbikes: input.maxMotorbikes } : {}),
          ...(input.maxRiders !== undefined ? { maxRiders: input.maxRiders } : {}),
          ...(input.trialDays !== undefined ? { trialDays: input.trialDays } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        },
      });
      await this.audit.record(tx, ctx, { organizationId: null, action: 'admin.plan.update', entityType: 'SubscriptionPlan', entityId: id, before, after });
      return after;
    });
    const live = await this.prisma.subscription.count({ where: { planId: id, status: { in: [...LIVE_SUBSCRIPTION] } } });
    return planDto(plan, live);
  }

  // ── Subscriptions ─────────────────────────────────────

  async subscriptions(q: z.output<typeof subscriptionListQuery>): Promise<Paginated<AdminSubscriptionListItem>> {
    const now = this.clock.now();
    const where: Prisma.SubscriptionWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.expiringWithinDays ? { currentPeriodEnd: { gte: now, lte: new Date(now.getTime() + q.expiringWithinDays * 86_400_000) } } : {}),
      ...(q.q ? { organization: { name: { contains: q.q, mode: 'insensitive' } } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.subscription.findMany({
        where,
        include: { plan: true, organization: { select: { id: true, name: true, status: true } } },
        orderBy: q.expiringWithinDays ? { currentPeriodEnd: 'asc' } : { createdAt: 'desc' },
        ...pageArgs(q),
      }),
      this.prisma.subscription.count({ where }),
    ]);
    return paged(
      rows.map((s) => ({ ...subscriptionSummary(s), organization: s.organization, createdAt: iso(s.createdAt) })),
      total,
      q,
    );
  }

  /** Assign or change plan: ends any live subscription and starts a paid period. */
  async assignSubscription(ctx: PlatformContext, organizationId: string, input: z.output<typeof assignSubscriptionSchema>): Promise<AdminOrganizationDetail> {
    const plan = await this.prisma.subscriptionPlan.findUnique({ where: { id: input.planId } });
    if (!plan || !plan.isActive) throw new AppException('VALIDATION_FAILED', 'Choose an active plan', HttpStatus.BAD_REQUEST, { fields: { planId: 'Choose an active plan' } });
    await this.prisma.tx(async (tx) => {
      const org = await tx.organization.findUnique({ where: { id: organizationId } });
      if (!org) throw notFound('Organisation');
      const now = this.clock.now();
      const start = input.startsAt ? new Date(input.startsAt) : now;
      await tx.subscription.updateMany({ where: { organizationId, status: { in: [...LIVE_SUBSCRIPTION] } }, data: { status: 'CANCELLED', cancelledAt: now } });
      const sub = await tx.subscription.create({
        data: {
          organizationId,
          planId: plan.id,
          status: 'ACTIVE',
          billingCycle: input.billingCycle,
          amount: input.billingCycle === 'ANNUAL' ? plan.annualPrice : plan.monthlyPrice,
          currency: plan.currency,
          currentPeriodStart: start,
          currentPeriodEnd: addCycle(start, input.billingCycle),
          createdById: ctx.userId,
          createdAt: now,
        },
      });
      if (org.status === 'TRIAL') await tx.organization.update({ where: { id: organizationId }, data: { status: 'ACTIVE' } });
      await this.audit.record(tx, ctx, { organizationId: null, action: 'admin.subscription.assign', entityType: 'Subscription', entityId: sub.id, after: { organizationId, planId: plan.id, billingCycle: input.billingCycle } });
    });
    return this.organization(organizationId);
  }

  /** Records a subscription payment and extends the paid period by one billing cycle. */
  async recordSubscriptionPayment(ctx: PlatformContext, id: string, input: z.output<typeof subscriptionPaymentSchema>): Promise<SubscriptionPaymentDto> {
    return this.prisma.tx(async (tx) => {
      const sub = await tx.subscription.findUnique({ where: { id }, include: { plan: true } });
      if (!sub) throw notFound('Subscription');
      if (sub.status === 'CANCELLED') throw invalidTransition('This subscription was cancelled. Assign a new plan instead.');
      const paidAt = new Date(input.paidAt);
      let periodStart: Date;
      let periodEnd: Date;
      let bikes: number | null = null;
      if (sub.plan.code === PER_BIKE_PLAN) {
        // Per bike: the payment gives a period to that many bikes, the ones running out first.
        const count = input.bikes ?? (await tx.motorbike.count({ where: billableBikesWhere(sub.organizationId) }));
        if (count < 1) throw fieldError('bikes', 'Say how many bikes this payment is for');
        const ids = await bikesRunningOutFirst(tx, sub.organizationId, count);
        const trialEnds = sub.status === 'TRIALING' && sub.currentPeriodEnd > paidAt ? sub.currentPeriodEnd : null;
        const period = await extendBikes(tx, sub.organizationId, ids, sub.billingCycle, paidAt, trialEnds);
        periodStart = period.start;
        periodEnd = period.end;
        bikes = period.count;
        if (sub.status !== 'TRIALING') await tx.subscription.update({ where: { id }, data: { status: 'ACTIVE' } });
      } else {
        const lapsed = sub.status === 'EXPIRED' || sub.currentPeriodEnd <= paidAt;
        periodStart = lapsed ? paidAt : sub.currentPeriodEnd;
        periodEnd = addCycle(periodStart, sub.billingCycle);
        await tx.subscription.update({
          where: { id },
          data: { status: 'ACTIVE', currentPeriodEnd: periodEnd, ...(lapsed ? { currentPeriodStart: periodStart } : {}) },
        });
      }
      const payment = await tx.subscriptionPayment.create({
        data: {
          subscriptionId: sub.id,
          organizationId: sub.organizationId,
          amount: input.amount,
          currency: sub.currency,
          method: input.method,
          reference: input.reference ?? null,
          paidAt,
          periodStart,
          periodEnd,
          recordedById: ctx.userId,
          bikes,
          createdAt: this.clock.now(),
        },
      });
      await tx.organization.updateMany({ where: { id: sub.organizationId, status: 'TRIAL' }, data: { status: 'ACTIVE' } });
      await this.audit.record(tx, ctx, { organizationId: null, action: 'admin.subscription.payment', entityType: 'Subscription', entityId: id, after: { amount: money(payment.amount), bikes, periodEnd: iso(periodEnd) } });
      return subscriptionPaymentDto(payment);
    });
  }

  /**
   * A special price per bike for one owner (null = back to the plan's price), and free days. In
   * the trial the free days lengthen the trial; per bike they are added to every bike (from today
   * for a bike that has run out); on an older plan they lengthen the paid period.
   */
  async adjustSubscription(ctx: PlatformContext, id: string, input: z.output<typeof adjustSubscriptionSchema>): Promise<AdminOrganizationDetail> {
    const organizationId = await this.prisma.tx(async (tx) => {
      const sub = await tx.subscription.findUnique({ where: { id }, include: { plan: true } });
      if (!sub) throw notFound('Subscription');
      if (sub.status === 'CANCELLED') throw invalidTransition('This subscription was cancelled. Assign a new plan instead.');
      const now = this.clock.now();
      const data: Prisma.SubscriptionUpdateInput = {};
      if (input.customMonthlyPrice !== undefined) data.customMonthlyPrice = input.customMonthlyPrice;
      if (input.customAnnualPrice !== undefined) data.customAnnualPrice = input.customAnnualPrice;
      if (input.freeDays) {
        const days = input.freeDays * 86_400_000;
        if (sub.status === 'TRIALING') {
          const from = sub.currentPeriodEnd > now ? sub.currentPeriodEnd : now;
          data.currentPeriodEnd = new Date(from.getTime() + days);
          data.trialEndsAt = data.currentPeriodEnd;
        } else if (sub.plan.code === PER_BIKE_PLAN) {
          const bikes = await tx.motorbike.findMany({ where: billableBikesWhere(sub.organizationId), select: { id: true, paidUntil: true } });
          for (const b of bikes) {
            const from = b.paidUntil && b.paidUntil > now ? b.paidUntil : now;
            await tx.motorbike.update({ where: { id: b.id }, data: { paidUntil: new Date(from.getTime() + days) } });
          }
          data.status = 'ACTIVE';
        } else {
          const from = sub.currentPeriodEnd > now ? sub.currentPeriodEnd : now;
          data.currentPeriodEnd = new Date(from.getTime() + days);
          data.status = 'ACTIVE';
          if (sub.currentPeriodEnd <= now) data.currentPeriodStart = now;
        }
      }
      await tx.subscription.update({ where: { id }, data });
      await this.audit.record(tx, ctx, { organizationId: null, action: 'admin.subscription.adjust', entityType: 'Subscription', entityId: id, before: sub, after: input });
      return sub.organizationId;
    });
    return this.organization(organizationId);
  }

  async cancelSubscription(ctx: PlatformContext, id: string): Promise<AdminSubscriptionListItem> {
    await this.prisma.tx(async (tx) => {
      const moved = await tx.subscription.updateMany({ where: { id, status: { in: [...LIVE_SUBSCRIPTION] } }, data: { status: 'CANCELLED', cancelledAt: this.clock.now() } });
      if (moved.count !== 1) {
        if (!(await tx.subscription.findUnique({ where: { id } }))) throw notFound('Subscription');
        throw invalidTransition('This subscription is no longer active');
      }
      await this.audit.record(tx, ctx, { organizationId: null, action: 'admin.subscription.cancel', entityType: 'Subscription', entityId: id });
    });
    const s = await this.prisma.subscription.findUniqueOrThrow({ where: { id }, include: { plan: true, organization: { select: { id: true, name: true, status: true } } } });
    return { ...subscriptionSummary(s), organization: s.organization, createdAt: iso(s.createdAt) };
  }

  // ── Settings, audit, auth events ──────────────────────

  settings(): Promise<PlatformSettings> {
    return this.settingsCache.get();
  }

  async updateSettings(ctx: PlatformContext, input: PlatformSettings): Promise<PlatformSettings> {
    await this.prisma.tx(async (tx) => {
      const before = await tx.platformSetting.findUnique({ where: { key: 'platform' } });
      await tx.platformSetting.upsert({
        where: { key: 'platform' },
        create: { key: 'platform', value: input as unknown as Prisma.InputJsonValue },
        update: { value: input as unknown as Prisma.InputJsonValue },
      });
      await this.audit.record(tx, ctx, { organizationId: null, action: 'admin.settings.update', entityType: 'PlatformSetting', entityId: 'platform', before: before?.value ?? null, after: input });
    });
    this.settingsCache.invalidate();
    return this.settingsCache.get();
  }

  /** Platform-level actions only (organizationId = null). Tenant audit trails stay with the tenant. */
  async auditLogs(q: z.output<typeof auditQuery>) {
    const where: Prisma.AuditLogWhereInput = {
      organizationId: null,
      ...(q.action ? { action: { startsWith: q.action } } : {}),
      ...(q.entityType ? { entityType: q.entityType } : {}),
      ...(q.actorUserId ? { actorUserId: q.actorUserId } : {}),
      ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(q.to) } : {}) } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.auditLog.count({ where }),
    ]);
    const ids = [...new Set(rows.map((r) => r.actorUserId).filter((x): x is string => !!x))];
    const users = await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } });
    const names = new Map(users.map((u) => [u.id, u.fullName]));
    return paged(rows.map((r) => auditDto(r, names)), total, q);
  }

  async authEvents(q: AuthEventQuery): Promise<Paginated<AuthEventDto>> {
    const tz = (await this.settingsCache.get()).defaultTimezone;
    const where: Prisma.AuthEventWhereInput = {
      ...(q.type ? { type: q.type as never } : {}),
      ...(q.from || q.to
        ? { createdAt: { ...(q.from ? { gte: zonedDayRange(q.from, tz).start } : {}), ...(q.to ? { lt: zonedDayRange(q.to, tz).end } : {}) } }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.authEvent.findMany({ where, include: { user: { select: { fullName: true } } }, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.authEvent.count({ where }),
    ]);
    return paged(
      rows.map((e) => ({ id: e.id, type: e.type, identifier: e.identifier, userId: e.userId, userName: e.user?.fullName ?? null, ip: e.ip, userAgent: e.userAgent, at: iso(e.createdAt) })),
      total,
      q,
    );
  }
}

function planDto(
  p: { id: string; code: string; name: string; description: string | null; monthlyPrice: Prisma.Decimal; annualPrice: Prisma.Decimal; currency: string; maxMotorbikes: number | null; maxRiders: number | null; trialDays: number; isActive: boolean; sortOrder: number },
  activeSubscriptions: number,
): PlanDto {
  return {
    id: p.id,
    code: p.code,
    name: p.name,
    description: p.description,
    monthlyPrice: money(p.monthlyPrice),
    annualPrice: money(p.annualPrice),
    currency: p.currency,
    maxMotorbikes: p.maxMotorbikes,
    maxRiders: p.maxRiders,
    trialDays: p.trialDays,
    isActive: p.isActive,
    sortOrder: p.sortOrder,
    activeSubscriptions,
  };
}

const subscriptionPaymentDto = (p: Parameters<typeof paymentDto>[0]): SubscriptionPaymentDto => paymentDto(p);

const RIDER_ONLY: Prisma.UserWhereInput = { platformRole: null, rider: { isNot: null }, memberships: { none: { status: 'ACTIVE' } } };

/** Free-text search covers owners, managers and staff; a rider is found only by their full phone number. */
function userSearch(text: string): Prisma.UserWhereInput[] {
  const phone = normalisePhone(text);
  return [
    {
      NOT: RIDER_ONLY,
      OR: [{ fullName: { contains: text, mode: 'insensitive' } }, { email: { contains: text.toLowerCase() } }, { phone: { contains: text } }],
    },
    ...(phone ? [{ ...RIDER_ONLY, phone }] : []),
  ];
}

function isRiderOnly(u: { platformRole: unknown; rider: unknown; memberships: unknown[] }): boolean {
  return !u.platformRole && !!u.rider && u.memberships.length === 0;
}

/** "Jane Wanjiku Mwangi" → "Jane M." */
export function maskName(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return `${parts[0]?.[0] ?? ''}•••`;
  return `${parts[0]} ${parts[parts.length - 1]![0]}.`;
}

/** "+254712345678" → "+2547•••••678" */
export function maskPhone(phone: string | null): string | null {
  if (!phone) return null;
  return phone.length > 8 ? `${phone.slice(0, 5)}${'•'.repeat(phone.length - 8)}${phone.slice(-3)}` : '•••';
}

/** "jane.m@example.com" → "j•••@example.com" */
export function maskEmail(email: string | null): string | null {
  if (!email) return null;
  const at = email.indexOf('@');
  return at > 0 ? `${email[0]}•••${email.slice(at)}` : '•••';
}
