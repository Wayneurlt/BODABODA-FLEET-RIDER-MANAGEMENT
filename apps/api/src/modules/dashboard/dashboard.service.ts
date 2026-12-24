import { Injectable } from '@nestjs/common';
import {
  addDays,
  dayOfWeek,
  diffDays,
  endOfMonth,
  fromCents,
  instantToDateOnly,
  startOfMonth,
  zonedDayRange,
  type DateOnly,
  type ExpiryAlert,
  type OwnerDashboard,
  type RiderDashboard,
} from '@endeshapay/shared';
import { leaveListQuery, paymentListQuery, sickOffListQuery } from '@endeshapay/validation';
import type { RiderContext, TenantContext } from '../../common/context';
import { cents, dateOnly, iso, isoOrNull, money, motorbikeRef, MOTORBIKE_REF_SELECT, rate, toDbDate } from '../../common/format';
import { ClockService, PrismaService } from '../../common/prisma.service';
import { FilesService } from '../../services/files.service';
import { LedgerService } from '../../services/ledger.service';
import { LookupService } from '../../services/lookup.service';
import { FleetOpsService } from '../fleet-ops/fleet-ops.service';
import { LeaveService } from '../leave/leave.service';
import { PaymentsService } from '../payments/payments.service';
import { activityItem } from '../riders/riders.service';

const effective = (o: { amountDue: unknown; amountAdjusted: unknown }) => cents(o.amountDue as never) + cents(o.amountAdjusted as never);

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly ledger: LedgerService,
    private readonly payments: PaymentsService,
    private readonly leave: LeaveService,
    private readonly ops: FleetOpsService,
    private readonly files: FilesService,
    private readonly lookup: LookupService,
  ) {}

  // ── Owner ─────────────────────────────────────────────

  async owner(ctx: TenantContext, date?: DateOnly): Promise<OwnerDashboard> {
    const orgId = ctx.organizationId;
    const today = this.ledger.today(ctx.timezone);
    const day = date && date <= today ? date : today;
    await this.ledger.ensureObligations(orgId, { timezone: ctx.timezone });

    const dayRange = zonedDayRange(day, ctx.timezone);
    const monthFrom = startOfMonth(day);
    const monthTo = endOfMonth(day);
    const monthRange = { start: zonedDayRange(monthFrom, ctx.timezone).start, end: zonedDayRange(monthTo, ctx.timezone).end };
    const trendFrom = addDays(day, -13);
    const trendRange = { start: zonedDayRange(trendFrom, ctx.timezone).start, end: dayRange.end };

    // Lists and alerts don't depend on the figures below, so they start now and run alongside them
    // (each sequential round trip costs ~180ms against a hosted database).
    const lists = Promise.all([
      this.payments.list(ctx, paymentListQuery.parse({ pageSize: 6 })),
      this.leave.listLeave(ctx, leaveListQuery.parse({ status: 'PENDING', pageSize: 5 })),
      this.leave.listSickOffs(ctx, sickOffListQuery.parse({ status: 'PENDING', pageSize: 5 })),
      this.ops.alerts(ctx),
      this.expiring(orgId, today),
      this.onboarding(orgId),
      this.payments.list(ctx, paymentListQuery.parse({ status: 'PENDING', pageSize: 25 })),
    ]);
    lists.catch(() => undefined); // awaited below; avoid an unhandled rejection if the batch above throws first

    const [bikeGroups, riderGroups, dueToday, approvedToday, pendingAgg, balances, monthApproved, monthExpenses, monthObligations, trendObligations, trendPayments, [audit, auditNames]] =
      await Promise.all([
        this.prisma.motorbike.groupBy({ by: ['status'], where: { organizationId: orgId, archivedAt: null }, _count: true }),
        this.prisma.rider.groupBy({ by: ['status'], where: { organizationId: orgId, archivedAt: null }, _count: true }),
        this.prisma.paymentObligation.findMany({ where: { organizationId: orgId, dueAt: { gte: dayRange.start, lt: dayRange.end } } }),
        this.prisma.payment.aggregate({ where: { organizationId: orgId, status: 'APPROVED', reviewedAt: { gte: dayRange.start, lt: dayRange.end } }, _sum: { amount: true } }),
        this.prisma.payment.aggregate({ where: { organizationId: orgId, status: 'PENDING' }, _sum: { amount: true }, _count: true }),
        this.ledger.balances(this.prisma, orgId),
        this.prisma.payment.aggregate({ where: { organizationId: orgId, status: 'APPROVED', reviewedAt: { gte: monthRange.start, lt: monthRange.end } }, _sum: { amount: true } }),
        this.prisma.expense.aggregate({ where: { organizationId: orgId, voidedAt: null, expenseDate: { gte: toDbDate(monthFrom), lte: toDbDate(monthTo) } }, _sum: { amount: true } }),
        this.prisma.paymentObligation.aggregate({
          where: { organizationId: orgId, periodStart: { gte: toDbDate(monthFrom), lte: toDbDate(monthTo) } },
          _sum: { amountDue: true, amountAdjusted: true },
        }),
        this.prisma.paymentObligation.findMany({
          where: { organizationId: orgId, dueAt: { gte: trendRange.start, lt: trendRange.end } },
          select: { dueAt: true, amountDue: true, amountAdjusted: true },
        }),
        this.prisma.payment.findMany({
          where: { organizationId: orgId, status: 'APPROVED', reviewedAt: { gte: trendRange.start, lt: trendRange.end } },
          select: { reviewedAt: true, amount: true },
        }),
        this.prisma.auditLog
          .findMany({ where: { organizationId: orgId }, orderBy: { createdAt: 'desc' }, take: 10 })
          .then(async (rows) => [rows, await this.lookup.userNames(rows.map((a) => a.actorUserId))] as const),
      ]);

    const bikeCount = (s: string) => bikeGroups.find((g) => g.status === s)?._count ?? 0;
    const riderCount = (s: string) => riderGroups.find((g) => g.status === s)?._count ?? 0;

    const dueEligible = dueToday.filter((o) => o.status !== 'WAIVED');
    const expectedToday = dueEligible.reduce((s, o) => s + effective(o), 0);
    const settledCount = dueEligible.filter((o) => o.status === 'SETTLED').length;

    const outstanding = [...balances.values()].reduce((s, b) => s + b.outstandingCents, 0);
    const monthCollected = cents(monthApproved._sum.amount);
    const monthExp = cents(monthExpenses._sum.amount);

    const trendExpected = new Map<DateOnly, number>();
    const trendCollected = new Map<DateOnly, number>();
    for (const o of trendObligations) {
      const d = instantToDateOnly(o.dueAt, ctx.timezone);
      trendExpected.set(d, (trendExpected.get(d) ?? 0) + effective(o));
    }
    for (const p of trendPayments) {
      const d = instantToDateOnly(p.reviewedAt!, ctx.timezone);
      trendCollected.set(d, (trendCollected.get(d) ?? 0) + cents(p.amount));
    }
    const trend = Array.from({ length: 14 }, (_, i) => addDays(trendFrom, i)).map((d) => ({
      date: d,
      expected: fromCents(trendExpected.get(d) ?? 0),
      collected: fromCents(trendCollected.get(d) ?? 0),
    }));

    const [recentPayments, pendingLeave, pendingSick, maintenanceAlerts, expiringDocuments, onboarding, pendingPayments] = await lists;
    const notPaidToday = day === today ? await this.notPaid(orgId, dueToday) : [];

    return {
      date: day,
      motorbikes: {
        total: bikeGroups.filter((g) => !['SOLD', 'RETIRED'].includes(g.status)).reduce((s, g) => s + g._count, 0),
        active: bikeCount('ACTIVE'),
        inactive: bikeCount('INACTIVE'),
        underMaintenance: bikeCount('UNDER_MAINTENANCE'),
        unassigned: bikeCount('UNASSIGNED'),
      },
      riders: {
        total: riderGroups.filter((g) => g.status !== 'TERMINATED').reduce((s, g) => s + g._count, 0),
        active: riderCount('ACTIVE'),
        onLeave: riderCount('ON_LEAVE'),
        sickOff: riderCount('SICK_OFF'),
        suspended: riderCount('SUSPENDED'),
      },
      today: {
        expected: fromCents(expectedToday),
        collected: money(approvedToday._sum.amount ?? 0),
        pendingCount: pendingAgg._count,
        pendingAmount: money(pendingAgg._sum.amount ?? 0),
        completionRate: rate(settledCount, dueEligible.length) ?? 0,
      },
      outstanding: fromCents(outstanding),
      month: {
        collected: fromCents(monthCollected),
        expenses: fromCents(monthExp),
        netIncome: fromCents(monthCollected - monthExp),
        expected: fromCents(cents(monthObligations._sum.amountDue) + cents(monthObligations._sum.amountAdjusted)),
      },
      trend,
      recentPayments: recentPayments.data,
      recentActivity: audit.map((a) => activityItem(a, auditNames)),
      pendingLeave: pendingLeave.data,
      pendingSickOffs: pendingSick.data,
      maintenanceAlerts,
      expiringDocuments,
      onboarding,
      pendingPayments: pendingPayments.data,
      notPaidToday,
    };
  }

  /** Figures for the owner's evening summary. */
  async daySummary(organizationId: string, timezone: string): Promise<{ date: DateOnly; expected: number; collected: number; notPaid: number; toConfirm: number }> {
    await this.ledger.ensureObligations(organizationId, { timezone });
    const date = this.ledger.today(timezone);
    const range = zonedDayRange(date, timezone);
    const [due, approved, toConfirm] = await Promise.all([
      this.prisma.paymentObligation.findMany({ where: { organizationId, dueAt: { gte: range.start, lt: range.end }, status: { not: 'WAIVED' } } }),
      this.prisma.payment.aggregate({ where: { organizationId, status: 'APPROVED', reviewedAt: { gte: range.start, lt: range.end } }, _sum: { amount: true } }),
      this.prisma.payment.count({ where: { organizationId, status: 'PENDING' } }),
    ]);
    const owing = new Set(due.filter((o) => effective(o) - cents(o.amountSettled) > 0).map((o) => o.riderId));
    return { date, expected: due.reduce((s, o) => s + effective(o), 0), collected: cents(approved._sum.amount), notPaid: owing.size, toConfirm };
  }

  /** Riders who still owe money for today's obligations, with what they have declared so far. */
  private async notPaid(
    organizationId: string,
    dueToday: Array<{ riderId: string; status: string; dueAt: Date; amountDue: unknown; amountAdjusted: unknown; amountSettled: unknown }>,
  ): Promise<OwnerDashboard['notPaidToday']> {
    const open = dueToday.filter((o) => o.status === 'OPEN' || o.status === 'PARTIALLY_SETTLED');
    const byRider = new Map<string, { left: number; dueAt: Date }>();
    for (const o of open) {
      const left = effective(o) - cents(o.amountSettled as never);
      if (left <= 0) continue;
      const prev = byRider.get(o.riderId);
      byRider.set(o.riderId, { left: (prev?.left ?? 0) + left, dueAt: prev && prev.dueAt < o.dueAt ? prev.dueAt : o.dueAt });
    }
    if (!byRider.size) return [];
    const ids = [...byRider.keys()];
    const [riders, pending] = await Promise.all([
      this.prisma.rider.findMany({
        where: { organizationId, id: { in: ids } },
        select: {
          id: true,
          fullName: true,
          phone: true,
          assignments: { where: { endsAt: null }, take: 1, select: { motorbike: { select: { registrationNumber: true } } } },
        },
      }),
      this.prisma.payment.groupBy({ by: ['riderId'], where: { organizationId, riderId: { in: ids }, status: 'PENDING' }, _sum: { amount: true } }),
    ]);
    const pendingBy = new Map(pending.map((p) => [p.riderId, cents(p._sum.amount)]));
    return riders
      .map((r) => {
        const x = byRider.get(r.id)!;
        return {
          riderId: r.id,
          riderName: r.fullName,
          phone: r.phone,
          motorbike: r.assignments[0]?.motorbike.registrationNumber ?? null,
          left: fromCents(x.left),
          pending: fromCents(pendingBy.get(r.id) ?? 0),
          dueAt: iso(x.dueAt),
        };
      })
      .sort((a, b) => cents(b.left as never) - cents(a.left as never) || a.riderName.localeCompare(b.riderName));
  }

  private async onboarding(organizationId: string): Promise<OwnerDashboard['onboarding']> {
    const [bikes, riders, assignments, schedules, approved] = await Promise.all([
      this.prisma.motorbike.count({ where: { organizationId } }),
      this.prisma.rider.count({ where: { organizationId } }),
      this.prisma.riderAssignment.count({ where: { organizationId } }),
      this.prisma.remittanceSchedule.count({ where: { organizationId } }),
      this.prisma.payment.count({ where: { organizationId, status: 'APPROVED' } }),
    ]);
    return { hasMotorbike: bikes > 0, hasRider: riders > 0, hasAssignment: assignments > 0, hasSchedule: schedules > 0, hasApprovedPayment: approved > 0 };
  }

  /** Documents expiring within the org's reminder window, plus anything already expired. */
  async expiring(organizationId: string, today: DateOnly): Promise<ExpiryAlert[]> {
    const settings = await this.prisma.organizationSettings.findUnique({ where: { organizationId } });
    const horizon = toDbDate(addDays(today, settings?.expiryReminderDays ?? 30));
    const liveBike = { archivedAt: null, status: { notIn: ['SOLD', 'RETIRED'] as never[] } };
    const liveRider = { archivedAt: null, status: { not: 'TERMINATED' as never } };
    const [bikes, riders, riderDocs, bikeDocs] = await Promise.all([
      this.prisma.motorbike.findMany({
        where: { organizationId, ...liveBike, OR: [{ insuranceExpiry: { lte: horizon } }, { inspectionExpiry: { lte: horizon } }] },
        select: { id: true, registrationNumber: true, insuranceExpiry: true, inspectionExpiry: true },
      }),
      this.prisma.rider.findMany({ where: { organizationId, ...liveRider, licenceExpiry: { lte: horizon } }, select: { id: true, fullName: true, licenceExpiry: true } }),
      this.prisma.riderDocument.findMany({
        where: { organizationId, deletedAt: null, expiresOn: { lte: horizon }, rider: liveRider },
        include: { rider: { select: { fullName: true } } },
      }),
      this.prisma.motorbikeDocument.findMany({
        where: { organizationId, deletedAt: null, expiresOn: { lte: horizon }, motorbike: liveBike },
        include: { motorbike: { select: { registrationNumber: true } } },
      }),
    ]);
    const out: ExpiryAlert[] = [];
    const push = (a: Omit<ExpiryAlert, 'daysLeft' | 'expiresOn'> & { expiresOn: Date }) => {
      const expiresOn = dateOnly(a.expiresOn);
      out.push({ ...a, expiresOn, daysLeft: diffDays(expiresOn, today) });
    };
    for (const b of bikes) {
      if (b.insuranceExpiry && b.insuranceExpiry <= horizon) push({ kind: 'INSURANCE', entityType: 'Motorbike', entityId: b.id, label: `${b.registrationNumber} insurance`, expiresOn: b.insuranceExpiry });
      if (b.inspectionExpiry && b.inspectionExpiry <= horizon) push({ kind: 'INSPECTION', entityType: 'Motorbike', entityId: b.id, label: `${b.registrationNumber} inspection`, expiresOn: b.inspectionExpiry });
    }
    for (const r of riders) push({ kind: 'LICENCE', entityType: 'Rider', entityId: r.id, label: `${r.fullName} riding licence`, expiresOn: r.licenceExpiry! });
    for (const d of riderDocs) push({ kind: 'RIDER_DOCUMENT', entityType: 'Rider', entityId: d.riderId, label: `${d.rider.fullName}: ${d.title}`, expiresOn: d.expiresOn! });
    for (const d of bikeDocs) push({ kind: 'MOTORBIKE_DOCUMENT', entityType: 'Motorbike', entityId: d.motorbikeId, label: `${d.motorbike.registrationNumber}: ${d.title}`, expiresOn: d.expiresOn! });
    return out.sort((a, b) => a.daysLeft - b.daysLeft);
  }

  // ── Rider ─────────────────────────────────────────────

  async rider(ctx: RiderContext): Promise<RiderDashboard> {
    await this.ledger.ensureObligations(ctx.organizationId, { riderId: ctx.riderId, timezone: ctx.timezone });
    const today = this.ledger.today(ctx.timezone);
    const now = this.clock.now();
    const where = { organizationId: ctx.organizationId, riderId: ctx.riderId };

    const [rider, org, owner, schedule, assignment, todayObligations, pendingAgg, balance, nextOpen, pending, payments, leaves, sicks, unread, [announcement, announcementNames], settings] =
      await Promise.all([
        this.prisma.rider.findUniqueOrThrow({ where: { id: ctx.riderId } }),
        this.prisma.organization.findUniqueOrThrow({ where: { id: ctx.organizationId } }),
        this.prisma.membership.findFirst({ where: { organizationId: ctx.organizationId, role: 'OWNER', status: 'ACTIVE' }, include: { user: { select: { fullName: true } } }, orderBy: { createdAt: 'asc' } }),
        this.prisma.remittanceSchedule.findFirst({ where: { riderId: ctx.riderId, effectiveTo: null } }),
        this.prisma.riderAssignment.findFirst({ where: { riderId: ctx.riderId, endsAt: null }, include: { motorbike: { select: MOTORBIKE_REF_SELECT } } }),
        this.prisma.paymentObligation.findMany({ where: { ...where, periodStart: { lte: toDbDate(today) }, periodEnd: { gte: toDbDate(today) } } }),
        this.prisma.payment.aggregate({ where: { ...where, status: { in: ['PENDING', 'DISPUTED'] } }, _sum: { amount: true } }),
        this.ledger.balance(this.prisma, ctx.organizationId, ctx.riderId),
        this.prisma.paymentObligation.findFirst({ where: { ...where, status: { in: ['OPEN', 'PARTIALLY_SETTLED'] }, dueAt: { gte: now } }, orderBy: { dueAt: 'asc' } }),
        this.payments.list(ctx, paymentListQuery.parse({ status: 'PENDING', pageSize: 10 })),
        this.prisma.payment.findMany({ where, orderBy: { submittedAt: 'desc' }, take: 6 }),
        this.prisma.leaveRequest.findMany({ where, orderBy: { createdAt: 'desc' }, take: 3, include: { leaveType: { select: { name: true } } } }),
        this.prisma.sickOffRequest.findMany({ where, orderBy: { createdAt: 'desc' }, take: 3 }),
        this.prisma.notification.count({ where: { userId: ctx.userId, readAt: null } }),
        // Author name resolved inside the batch so it doesn't add a round trip at the end.
        this.prisma.announcement
          .findFirst({ where: { organizationId: ctx.organizationId }, orderBy: { publishedAt: 'desc' } })
          .then(async (a) => [a, a ? await this.lookup.userNames([a.createdById]) : new Map<string, string>()] as const),
        this.prisma.organizationSettings.findUnique({ where: { organizationId: ctx.organizationId }, select: { hiddenFeatures: true } }),
      ]);

    const live = todayObligations.filter((o) => o.status !== 'WAIVED');
    const todayDue = live.reduce((s, o) => s + effective(o), 0);
    const todayApproved = live.reduce((s, o) => s + cents(o.amountSettled), 0);
    const ob = todayObligations[0];
    const isRestDay = !!schedule && schedule.frequency === 'DAILY' && schedule.restDays.includes(dayOfWeek(today)) && todayObligations.length === 0;

    const activity: RiderDashboard['recentActivity'] = [
      ...payments.map((p) => ({ id: p.id, at: iso(p.submittedAt), kind: 'payment' as const, title: `Payment of ${money(p.amount)}`, status: p.status, amount: money(p.amount) })),
      ...leaves.map((l) => ({ id: l.id, at: iso(l.createdAt), kind: 'leave' as const, title: `${l.leaveType.name} (${dateOnly(l.startDate)} to ${dateOnly(l.endDate)})`, status: l.status })),
      ...sicks.map((s) => ({ id: s.id, at: iso(s.createdAt), kind: 'sickoff' as const, title: `Sick-off from ${dateOnly(s.startDate)}`, status: s.status })),
      ...(announcement ? [{ id: announcement.id, at: iso(announcement.publishedAt), kind: 'announcement' as const, title: announcement.title, status: 'PUBLISHED' }] : []),
    ]
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 10);


    return {
      rider: {
        id: rider.id,
        fullName: rider.fullName,
        riderCode: rider.riderCode,
        status: rider.status,
        photoUrl: this.files.photoUrl(rider.photoFileId),
        canAct: rider.status !== 'TERMINATED',
      },
      organization: { name: org.name, timezone: org.timezone, currency: org.currency, ownerName: owner?.user.fullName ?? null },
      motorbike: assignment ? motorbikeRef(assignment.motorbike) : null,
      schedule: schedule ? { frequency: schedule.frequency, amount: money(schedule.amount), restDays: schedule.restDays, dueTime: schedule.dueTime } : null,
      today: {
        date: today,
        due: fromCents(todayDue),
        approved: fromCents(todayApproved),
        pending: money(pendingAgg._sum.amount ?? 0),
        isRestDay,
        status: ob ? ob.status : null,
      },
      outstanding: fromCents(balance.outstandingCents),
      credit: fromCents(balance.creditCents),
      net: fromCents(balance.netCents),
      nextDeadline: isoOrNull(nextOpen?.dueAt),
      pendingDeclarations: pending.data,
      recentActivity: activity,
      unreadNotifications: unread,
      latestAnnouncement: announcement
        ? { id: announcement.id, title: announcement.title, body: announcement.body, publishedAt: iso(announcement.publishedAt), createdByName: announcementNames.get(announcement.createdById) ?? null }
        : null,
      features: { incidents: !settings?.hiddenFeatures.includes('incidents'), maintenance: !settings?.hiddenFeatures.includes('maintenance') },
    };
  }
}
