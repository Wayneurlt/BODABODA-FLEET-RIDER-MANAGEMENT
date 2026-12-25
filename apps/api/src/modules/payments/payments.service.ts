import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '@endeshapay/database';
import {
  dailyRateCents,
  dateToDateOnly,
  declarationLimits,
  formatMoney,
  fromCents,
  paymentSuggestions,
  startOfMonth,
  toCents,
  zonedDayRange,
  type BulkApproveResult,
  type Paginated,
  type PaymentDetail,
  type PaymentListItem,
  type PaymentStatus,
  type PaymentSuggestionsDto,
  type PaymentSummary,
} from '@endeshapay/shared';
import type { z } from 'zod';
import type { declarePaymentSchema, paymentListQuery, recordPaymentSchema } from '@endeshapay/validation';
import { AppException, conflict, fieldError, notFound, unprocessable } from '../../common/errors';
import type { ActorContext, RiderContext, TenantContext } from '../../common/context';
import { cents, dateOnly, iso, isoOrNull, money, orderBy, pageArgs, paged, toDbDate } from '../../common/format';
import { ClockService, PrismaService, type Tx } from '../../common/prisma.service';
import { AuditService } from '../../services/audit.service';
import { CounterService } from '../../services/counter.service';
import { LedgerService } from '../../services/ledger.service';
import { LookupService } from '../../services/lookup.service';
import { PAYMENT_INCLUDE, paymentListItem, type PaymentRow } from '../../services/mappers';
import { NotificationService } from '../../services/notification.service';
import { PlanLimitsService } from '../../services/plan-limits.service';
import { activityItem } from '../riders/riders.service';
import { RemittanceService } from '../remittance/remittance.service';

const LIVE_STATUSES: PaymentStatus[] = ['PENDING', 'DISPUTED'];

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
    private readonly ledger: LedgerService,
    private readonly counters: CounterService,
    private readonly lookup: LookupService,
    private readonly notifications: NotificationService,
    private readonly remittance: RemittanceService,
    private readonly limits: PlanLimitsService,
  ) {}

  // ── Reads ───────────────────────────────────────────────

  async toItems(organizationId: string, rows: PaymentRow[]): Promise<PaymentListItem[]> {
    const [names, dupes] = await Promise.all([
      this.lookup.userNames(rows.map((r) => r.reviewedById)),
      this.lookup.duplicateReferences(organizationId, rows),
    ]);
    return rows.map((p) => paymentListItem(p, names, dupes));
  }

  async list(ctx: TenantContext | RiderContext, q: z.output<typeof paymentListQuery>): Promise<Paginated<PaymentListItem>> {
    const riderId = ctx.kind === 'rider' ? ctx.riderId : q.riderId;
    const where: Prisma.PaymentWhereInput = {
      organizationId: ctx.organizationId,
      ...(riderId ? { riderId } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.motorbikeId ? { motorbikeId: q.motorbikeId } : {}),
      ...(q.method ? { method: q.method } : {}),
      ...(q.from || q.to
        ? {
            submittedAt: {
              ...(q.from ? { gte: zonedDayRange(q.from, ctx.timezone).start } : {}),
              ...(q.to ? { lt: zonedDayRange(q.to, ctx.timezone).end } : {}),
            },
          }
        : {}),
      ...(q.q
        ? {
            OR: [
              { rider: { fullName: { contains: q.q, mode: 'insensitive' } } },
              { transactionReference: { contains: q.q.toUpperCase().replace(/\s+/g, '') } },
              { receiptNumber: { contains: q.q.toUpperCase() } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.payment.findMany({
        where,
        include: PAYMENT_INCLUDE,
        orderBy: orderBy(q.sort, ['submittedAt', 'amount', 'reviewedAt', 'paidOn'], q.status === 'PENDING' ? { submittedAt: 'asc' } : { submittedAt: 'desc' }),
        ...pageArgs(q),
      }),
      this.prisma.payment.count({ where }),
    ]);
    return paged(await this.toItems(ctx.organizationId, rows), total, q);
  }

  async summary(ctx: TenantContext, from?: string, to?: string): Promise<PaymentSummary> {
    const today = this.ledger.today(ctx.timezone);
    const f = from ?? startOfMonth(today);
    const t = to ?? today;
    const rows = await this.prisma.payment.groupBy({
      by: ['status'],
      where: { organizationId: ctx.organizationId, submittedAt: { gte: zonedDayRange(f, ctx.timezone).start, lt: zonedDayRange(t, ctx.timezone).end } },
      _count: { _all: true },
      _sum: { amount: true },
    });
    const byStatus = Object.fromEntries(
      (['PENDING', 'APPROVED', 'REJECTED', 'DISPUTED', 'REVERSED'] as const).map((s) => {
        const r = rows.find((x) => x.status === s);
        return [s, { count: r?._count._all ?? 0, amount: money(r?._sum.amount ?? 0) }];
      }),
    ) as PaymentSummary['byStatus'];
    return { from: f, to: t, byStatus };
  }

  async detail(ctx: TenantContext | RiderContext, id: string): Promise<PaymentDetail> {
    const p = await this.prisma.payment.findFirst({
      where: { id, organizationId: ctx.organizationId, ...(ctx.kind === 'rider' ? { riderId: ctx.riderId } : {}) },
      include: {
        ...PAYMENT_INCLUDE,
        allocations: { include: { obligation: { select: { periodStart: true, periodEnd: true } } }, orderBy: { createdAt: 'asc' } },
        disputes: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!p) throw notFound('Payment');
    const [[item], names, adjustments, history, balance] = await Promise.all([
      this.toItems(ctx.organizationId, [p]),
      this.lookup.userNames([p.submittedById, p.reversedById]),
      this.remittance.adjustments(ctx.organizationId, { paymentId: id }),
      this.prisma.auditLog.findMany({ where: { organizationId: ctx.organizationId, entityType: 'Payment', entityId: id }, orderBy: { createdAt: 'asc' } }),
      this.ledger.balance(this.prisma, ctx.organizationId, p.riderId),
    ]);
    const historyNames = await this.lookup.userNames(history.map((h) => h.actorUserId));
    return {
      ...item!,
      submittedByName: names.get(p.submittedById) ?? null,
      reversedAt: isoOrNull(p.reversedAt),
      reversedByName: p.reversedById ? names.get(p.reversedById) ?? null : null,
      reversalReason: p.reversalReason,
      allocations: p.allocations.map((a) => ({
        id: a.id,
        obligationId: a.obligationId,
        periodStart: dateOnly(a.obligation.periodStart),
        periodEnd: dateOnly(a.obligation.periodEnd),
        amount: money(a.amount),
        createdAt: iso(a.createdAt),
        reversedAt: isoOrNull(a.reversedAt),
      })),
      adjustments,
      disputes: p.disputes.map((d) => ({
        id: d.id,
        reason: d.reason,
        status: d.status,
        resolution: d.resolution,
        createdAt: iso(d.createdAt),
        resolvedAt: isoOrNull(d.resolvedAt),
      })),
      history: history.map((h) => activityItem(h, historyNames)),
      riderBalance: fromCents(balance.netCents),
    };
  }

  private async item(organizationId: string, id: string): Promise<PaymentListItem> {
    const row = await this.prisma.payment.findUniqueOrThrow({ where: { id }, include: PAYMENT_INCLUDE });
    return (await this.toItems(organizationId, [row]))[0]!;
  }

  // ── Rider declarations ──────────────────────────────────

  /** What the rider owes today, used for suggestions and limits. */
  private async riderPosition(ctx: RiderContext) {
    await this.ledger.ensureObligations(ctx.organizationId, { riderId: ctx.riderId, timezone: ctx.timezone });
    const today = this.ledger.today(ctx.timezone);
    const [balance, schedule, todayObligations, pending, settings] = await Promise.all([
      this.ledger.balance(this.prisma, ctx.organizationId, ctx.riderId),
      this.prisma.remittanceSchedule.findFirst({ where: { riderId: ctx.riderId, effectiveTo: null } }),
      this.prisma.paymentObligation.findMany({
        where: { organizationId: ctx.organizationId, riderId: ctx.riderId, periodStart: { lte: toDbDate(today) }, periodEnd: { gte: toDbDate(today) } },
      }),
      this.prisma.payment.aggregate({ where: { organizationId: ctx.organizationId, riderId: ctx.riderId, status: { in: LIVE_STATUSES } }, _sum: { amount: true } }),
      this.prisma.organizationSettings.findUnique({ where: { organizationId: ctx.organizationId } }),
    ]);
    const daily = schedule
      ? dailyRateCents({ frequency: schedule.frequency, amountCents: toCents(schedule.amount), customIntervalDays: schedule.customIntervalDays })
      : 0;
    const todayRemaining = todayObligations.reduce(
      (s, o) => s + Math.max(0, cents(o.amountDue) + cents(o.amountAdjusted) - cents(o.amountSettled)),
      0,
    );
    return { balance, daily, todayRemaining, pendingCents: cents(pending._sum.amount), allowCustom: settings?.allowCustomAmounts ?? true };
  }

  async suggestions(ctx: RiderContext): Promise<PaymentSuggestionsDto> {
    const pos = await this.riderPosition(ctx);
    const chips = paymentSuggestions({
      todayRemainingCents: pos.todayRemaining,
      outstandingCents: pos.balance.outstandingCents,
      dailyRateCents: pos.daily,
      pendingCents: pos.pendingCents,
    });
    const limits = declarationLimits({ outstandingCents: pos.balance.outstandingCents, dailyRateCents: pos.daily });
    return {
      chips: chips.map((c) => ({ key: c.key, label: c.label, amount: fromCents(c.amountCents) })),
      min: fromCents(limits.minCents),
      max: fromCents(limits.maxCents),
      allowCustom: pos.allowCustom,
      outstanding: fromCents(pos.balance.outstandingCents),
      pending: fromCents(pos.pendingCents),
    };
  }

  async declare(ctx: RiderContext, input: z.output<typeof declarePaymentSchema>, idempotencyKey?: string): Promise<PaymentListItem> {
    if (ctx.riderStatus === 'TERMINATED') {
      throw new AppException('RIDER_NOT_ELIGIBLE', 'Your account is closed. You can still view your history.', HttpStatus.FORBIDDEN);
    }
    const key = normaliseKey(idempotencyKey);
    if (key) {
      const existing = await this.prisma.payment.findUnique({ where: { organizationId_idempotencyKey: { organizationId: ctx.organizationId, idempotencyKey: key } } });
      if (existing) {
        if (existing.riderId !== ctx.riderId) throw conflict('CONFLICT', 'Duplicate request key');
        return this.item(ctx.organizationId, existing.id);
      }
    }
    const today = this.ledger.today(ctx.timezone);
    if (input.paidOn && input.paidOn > today) throw fieldError('paidOn', 'The payment date cannot be in the future');
    const pos = await this.riderPosition(ctx);
    const amount = toCents(input.amount);
    const limits = declarationLimits({ outstandingCents: pos.balance.outstandingCents, dailyRateCents: pos.daily });
    if (amount < limits.minCents || amount > limits.maxCents) {
      throw unprocessable('AMOUNT_EXCEEDS_LIMIT', `Enter an amount between ${formatMoney(fromCents(limits.minCents))} and ${formatMoney(fromCents(limits.maxCents))}`, {
        fields: { amount: `Maximum ${formatMoney(fromCents(limits.maxCents))}` },
        min: fromCents(limits.minCents),
        max: fromCents(limits.maxCents),
      });
    }
    if (!pos.allowCustom) {
      const chips = paymentSuggestions({ todayRemainingCents: pos.todayRemaining, outstandingCents: pos.balance.outstandingCents, dailyRateCents: pos.daily, pendingCents: pos.pendingCents });
      if (!chips.some((c) => c.amountCents === amount)) {
        throw unprocessable('CUSTOM_AMOUNT_NOT_ALLOWED', 'Choose one of the suggested amounts', { fields: { amount: 'Choose one of the suggested amounts' } });
      }
    }
    const assignment = await this.prisma.riderAssignment.findFirst({ where: { riderId: ctx.riderId, endsAt: null } });
    await this.assertBikeUsable(ctx.organizationId, assignment?.motorbikeId, 'rider');
    const now = this.clock.now();
    try {
      const p = await this.prisma.tx(async (tx) => {
        const row = await tx.payment.create({
          data: {
            organizationId: ctx.organizationId,
            riderId: ctx.riderId,
            motorbikeId: assignment?.motorbikeId ?? null,
            amount: input.amount,
            method: input.method,
            transactionReference: input.transactionReference,
            note: input.note,
            paidOn: toDbDate(input.paidOn ?? today),
            status: 'PENDING',
            source: 'RIDER_DECLARATION',
            submittedById: ctx.userId,
            submittedAt: now,
            idempotencyKey: key,
            createdAt: now,
          },
        });
        await this.audit.record(tx, ctx, { action: 'payment.declare', entityType: 'Payment', entityId: row.id, after: row });
        return row;
      });
      const rider = await this.prisma.rider.findUniqueOrThrow({ where: { id: ctx.riderId }, select: { fullName: true } });
      await this.notifications.notify({
        organizationId: ctx.organizationId,
        userIds: await this.notifications.managersOf(ctx.organizationId),
        type: 'PAYMENT_DECLARED',
        title: 'Payment to confirm',
        body: `${rider.fullName} says they sent ${formatMoney(input.amount)} by ${methodLabel(input.method)}${input.transactionReference ? ` (${input.transactionReference})` : ''}.`,
        entityType: 'Payment',
        entityId: p.id,
      });
      return this.item(ctx.organizationId, p.id);
    } catch (e) {
      if (key && e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const existing = await this.prisma.payment.findUnique({ where: { organizationId_idempotencyKey: { organizationId: ctx.organizationId, idempotencyKey: key } } });
        if (existing) return this.item(ctx.organizationId, existing.id);
      }
      throw e;
    }
  }

  async dispute(ctx: RiderContext, id: string, reason: string): Promise<PaymentListItem> {
    await this.prisma.tx(async (tx) => {
      const p = await tx.payment.findFirst({ where: { id, organizationId: ctx.organizationId, riderId: ctx.riderId } });
      if (!p) throw notFound('Payment');
      if (await tx.paymentDispute.count({ where: { paymentId: id } })) throw conflict('INVALID_TRANSITION', 'You have already disputed this payment');
      const moved = await tx.payment.updateMany({ where: { id, status: 'REJECTED' }, data: { status: 'DISPUTED', version: { increment: 1 } } });
      if (moved.count !== 1) throw conflict('INVALID_TRANSITION', 'Only payments that were not accepted can be disputed');
      const d = await tx.paymentDispute.create({ data: { organizationId: ctx.organizationId, paymentId: id, raisedById: ctx.userId, reason, createdAt: this.clock.now() } });
      await this.audit.record(tx, ctx, { action: 'payment.dispute', entityType: 'Payment', entityId: id, before: { status: 'REJECTED' }, after: { status: 'DISPUTED', riderId: ctx.riderId, disputeId: d.id, reason } });
    });
    const rider = await this.prisma.rider.findUniqueOrThrow({ where: { id: ctx.riderId }, select: { fullName: true } });
    await this.notifications.notify({
      organizationId: ctx.organizationId,
      userIds: await this.notifications.managersOf(ctx.organizationId),
      type: 'PAYMENT_DISPUTED',
      title: 'Payment disputed',
      body: `${rider.fullName} disputes a rejected payment: “${reason}”`,
      entityType: 'Payment',
      entityId: id,
    });
    return this.item(ctx.organizationId, id);
  }

  // ── Owner decisions ─────────────────────────────────────

  /**
   * Approve (rule P2/P3): conditional status change (exactly one winner), per-rider lock, FIFO
   * allocation, credit for any remainder, receipt number, audit — all in one transaction.
   */
  async approve(ctx: TenantContext, id: string, note?: string | null): Promise<PaymentListItem> {
    const p = await this.prisma.payment.findFirst({ where: { id, organizationId: ctx.organizationId } });
    if (!p) throw notFound('Payment');
    if (!LIVE_STATUSES.includes(p.status)) throw this.alreadyProcessed(p.status);
    await this.ledger.ensureObligations(ctx.organizationId, { riderId: p.riderId, timezone: ctx.timezone });

    await this.prisma.tx(async (tx) => {
      await this.ledger.lockRider(tx, p.riderId);
      await this.assertReferenceFree(tx, ctx.organizationId, p.transactionReference, p.id);
      const now = this.clock.now();
      const won = await tx.payment.updateMany({
        where: { id, organizationId: ctx.organizationId, status: { in: LIVE_STATUSES } },
        data: { status: 'APPROVED', reviewedById: ctx.userId, reviewedAt: now, rejectionReason: null, version: { increment: 1 } },
      });
      if (won.count !== 1) throw this.alreadyProcessed();
      await this.settle(tx, ctx, { id, riderId: p.riderId, amountCents: toCents(p.amount) });
      if (p.status === 'DISPUTED') {
        await tx.paymentDispute.updateMany({
          where: { paymentId: id, status: 'OPEN' },
          data: { status: 'RESOLVED_APPROVED', resolution: note ?? 'Approved after review', resolvedById: ctx.userId, resolvedAt: now },
        });
      }
      const after = await tx.payment.findUniqueOrThrow({ where: { id } });
      await this.audit.record(tx, ctx, {
        action: 'payment.approve',
        entityType: 'Payment',
        entityId: id,
        before: { status: p.status },
        after: { status: after.status, riderId: p.riderId, amount: money(after.amount), receiptNumber: after.receiptNumber, unallocatedAmount: money(after.unallocatedAmount), note: note ?? null },
      });
    });
    const after = await this.prisma.payment.findUniqueOrThrow({ where: { id } });
    await this.notifyRider(p.riderId, ctx.organizationId, {
      type: 'PAYMENT_APPROVED',
      title: 'Payment confirmed',
      body: `Your payment of ${formatMoney(after.amount)} was confirmed. Receipt ${after.receiptNumber}.`,
      entityId: id,
    });
    return this.item(ctx.organizationId, id);
  }

  /** Allocate an approved payment and assign its receipt number (inside the caller's transaction). */
  private async settle(tx: Tx, ctx: ActorContext & { organizationId: string }, p: { id: string; riderId: string; amountCents: number }): Promise<void> {
    const open = await this.ledger.lockOpenObligations(tx, ctx.organizationId, p.riderId);
    const { remainderCents } = await this.ledger.allocate(tx, ctx, ctx.organizationId, p.id, p.amountCents, open);
    const settings = await tx.organizationSettings.findUnique({ where: { organizationId: ctx.organizationId } });
    const receiptNumber = await this.counters.formatted(tx, ctx.organizationId, 'receipt', settings?.receiptPrefix ?? 'RCP', 6);
    await tx.payment.update({ where: { id: p.id }, data: { unallocatedAmount: fromCents(remainderCents), receiptNumber } });
  }

  private alreadyProcessed(status?: PaymentStatus) {
    return conflict(
      'PAYMENT_ALREADY_PROCESSED',
      status ? `This payment is already ${status.toLowerCase()}.` : 'This payment was already processed by someone else. Refresh to see the latest.',
    );
  }

  /** Rule P6: an M-Pesa/bank reference can be approved only once per organisation. */
  private async assertReferenceFree(tx: Tx, organizationId: string, reference: string | null, exceptId?: string): Promise<void> {
    if (!reference) return;
    // The rider lock does not cover two riders' payments carrying one reference: without this
    // both approvals could pass the check before either commits. Held until the transaction ends;
    // always taken after the rider lock, so the order is consistent.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${organizationId}:ref:${reference}`}, 0))`;
    const clash = await tx.payment.findFirst({
      where: { organizationId, transactionReference: reference, status: 'APPROVED', ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true, receiptNumber: true },
    });
    if (clash) {
      throw conflict('DUPLICATE_REFERENCE', `Reference ${reference} is already on approved payment ${clash.receiptNumber ?? clash.id}.`, { paymentId: clash.id });
    }
  }

  async reject(ctx: TenantContext, id: string, reason: string): Promise<PaymentListItem> {
    const p = await this.prisma.payment.findFirst({ where: { id, organizationId: ctx.organizationId } });
    if (!p) throw notFound('Payment');
    await this.prisma.tx(async (tx) => {
      const moved = await tx.payment.updateMany({
        where: { id, organizationId: ctx.organizationId, status: 'PENDING' },
        data: { status: 'REJECTED', reviewedById: ctx.userId, reviewedAt: this.clock.now(), rejectionReason: reason, version: { increment: 1 } },
      });
      if (moved.count !== 1) throw this.alreadyProcessed(p.status === 'PENDING' ? undefined : p.status);
      await this.audit.record(tx, ctx, { action: 'payment.reject', entityType: 'Payment', entityId: id, before: { status: p.status }, after: { status: 'REJECTED', riderId: p.riderId, amount: money(p.amount), reason } });
    });
    await this.notifyRider(p.riderId, ctx.organizationId, {
      type: 'PAYMENT_REJECTED',
      title: 'Payment not accepted',
      body: `Your payment of ${formatMoney(p.amount)} was not accepted. Reason: ${reason}`,
      entityId: id,
    });
    return this.item(ctx.organizationId, id);
  }

  async upholdRejection(ctx: TenantContext, id: string, resolution: string): Promise<PaymentListItem> {
    const p = await this.prisma.payment.findFirst({ where: { id, organizationId: ctx.organizationId } });
    if (!p) throw notFound('Payment');
    await this.prisma.tx(async (tx) => {
      const now = this.clock.now();
      const moved = await tx.payment.updateMany({ where: { id, status: 'DISPUTED' }, data: { status: 'REJECTED', reviewedById: ctx.userId, reviewedAt: now, version: { increment: 1 } } });
      if (moved.count !== 1) throw conflict('INVALID_TRANSITION', 'Only disputed payments can be resolved this way');
      await tx.paymentDispute.updateMany({ where: { paymentId: id, status: 'OPEN' }, data: { status: 'RESOLVED_UPHELD', resolution, resolvedById: ctx.userId, resolvedAt: now } });
      await this.audit.record(tx, ctx, { action: 'payment.uphold', entityType: 'Payment', entityId: id, before: { status: 'DISPUTED' }, after: { status: 'REJECTED', riderId: p.riderId, resolution } });
    });
    await this.notifyRider(p.riderId, ctx.organizationId, {
      type: 'PAYMENT_DISPUTE_UPHELD',
      title: 'Dispute reviewed',
      body: `Your dispute for ${formatMoney(p.amount)} was reviewed and the payment remains not accepted. ${resolution}`,
      entityId: id,
    });
    return this.item(ctx.organizationId, id);
  }

  /** Rule P7: authorised correction. Allocations are stamped reversed, never deleted. */
  async reverse(ctx: TenantContext, id: string, reason: string): Promise<PaymentListItem> {
    const p = await this.prisma.payment.findFirst({ where: { id, organizationId: ctx.organizationId } });
    if (!p) throw notFound('Payment');
    await this.prisma.tx(async (tx) => {
      await this.ledger.lockRider(tx, p.riderId);
      const now = this.clock.now();
      const moved = await tx.payment.updateMany({
        where: { id, organizationId: ctx.organizationId, status: 'APPROVED' },
        data: { status: 'REVERSED', reversedById: ctx.userId, reversedAt: now, reversalReason: reason, unallocatedAmount: '0.00', version: { increment: 1 } },
      });
      if (moved.count !== 1) throw conflict('INVALID_TRANSITION', 'Only approved payments can be reversed');
      const allocations = await tx.paymentAllocation.findMany({ where: { paymentId: id, reversedAt: null } });
      await tx.paymentAllocation.updateMany({ where: { paymentId: id, reversedAt: null }, data: { reversedAt: now, reversedById: ctx.userId } });
      const obligationIds = [...new Set(allocations.map((a) => a.obligationId))];
      for (const oid of obligationIds) {
        await this.ledger.lockObligation(tx, ctx.organizationId, oid);
        await this.ledger.recompute(tx, oid);
      }
      const reopened = allocations.reduce((s, a) => s + cents(a.amount), 0);
      await tx.paymentAdjustment.create({
        data: {
          organizationId: ctx.organizationId,
          riderId: p.riderId,
          paymentId: id,
          type: 'REVERSAL',
          amount: fromCents(reopened),
          reason,
          createdById: ctx.userId,
          createdAt: now,
        },
      });
      // Other credit the rider holds may now cover the re-opened obligations.
      await this.ledger.applyCredit(tx, ctx, p.riderId);
      await this.audit.record(tx, ctx, {
        action: 'payment.reverse',
        entityType: 'Payment',
        entityId: id,
        before: { status: 'APPROVED', unallocatedAmount: money(p.unallocatedAmount) },
        after: { status: 'REVERSED', riderId: p.riderId, amount: money(p.amount), reopened: fromCents(reopened), reason },
      });
    });
    await this.notifyRider(p.riderId, ctx.organizationId, {
      type: 'PAYMENT_REVERSED',
      title: 'Payment reversed',
      body: `A confirmed payment of ${formatMoney(p.amount)} (${p.receiptNumber}) was reversed. Reason: ${reason}`,
      entityId: id,
    });
    return this.item(ctx.organizationId, id);
  }

  /** Rule P10: owner records money received directly; created APPROVED and allocated at once. */
  async record(ctx: TenantContext, input: z.output<typeof recordPaymentSchema>, idempotencyKey?: string): Promise<PaymentListItem> {
    const key = normaliseKey(idempotencyKey);
    if (key) {
      const existing = await this.prisma.payment.findUnique({ where: { organizationId_idempotencyKey: { organizationId: ctx.organizationId, idempotencyKey: key } } });
      if (existing) return this.item(ctx.organizationId, existing.id);
    }
    const rider = await this.prisma.rider.findFirst({ where: { id: input.riderId, organizationId: ctx.organizationId, archivedAt: null } });
    if (!rider) throw notFound('Rider');
    const today = this.ledger.today(ctx.timezone);
    if (input.paidOn && input.paidOn > today) throw fieldError('paidOn', 'The payment date cannot be in the future');
    await this.ledger.ensureObligations(ctx.organizationId, { riderId: rider.id, timezone: ctx.timezone });
    const assignment = await this.prisma.riderAssignment.findFirst({ where: { riderId: rider.id, endsAt: null } });
    await this.assertBikeUsable(ctx.organizationId, assignment?.motorbikeId, 'owner');
    const id = await this.prisma.tx(async (tx) => {
      await this.ledger.lockRider(tx, rider.id);
      await this.assertReferenceFree(tx, ctx.organizationId, input.transactionReference);
      const now = this.clock.now();
      const p = await tx.payment.create({
        data: {
          organizationId: ctx.organizationId,
          riderId: rider.id,
          motorbikeId: assignment?.motorbikeId ?? null,
          amount: input.amount,
          method: input.method,
          transactionReference: input.transactionReference,
          note: input.note,
          paidOn: toDbDate(input.paidOn ?? today),
          status: 'APPROVED',
          source: 'OWNER_RECORDED',
          submittedById: ctx.userId,
          submittedAt: now,
          reviewedById: ctx.userId,
          reviewedAt: now,
          idempotencyKey: key,
          createdAt: now,
        },
      });
      await this.settle(tx, ctx, { id: p.id, riderId: rider.id, amountCents: toCents(input.amount) });
      const after = await tx.payment.findUniqueOrThrow({ where: { id: p.id } });
      await this.audit.record(tx, ctx, { action: 'payment.record', entityType: 'Payment', entityId: p.id, after: { ...after, riderId: rider.id } });
      return p.id;
    });
    const after = await this.prisma.payment.findUniqueOrThrow({ where: { id } });
    await this.notifyRider(rider.id, ctx.organizationId, {
      type: 'PAYMENT_RECORDED',
      title: 'Payment received',
      body: `Your boss recorded ${formatMoney(after.amount)} received by ${methodLabel(after.method)}. Receipt ${after.receiptNumber}.`,
      entityId: id,
    });
    return this.item(ctx.organizationId, id);
  }

  /** A bike locked for not being paid for takes no payments (per-bike billing). */
  private async assertBikeUsable(organizationId: string, motorbikeId: string | null | undefined, who: 'owner' | 'rider'): Promise<void> {
    if (!motorbikeId) return;
    const bike = await this.prisma.motorbike.findUnique({ where: { id: motorbikeId }, select: { registrationNumber: true, paidUntil: true } });
    if (bike) await this.limits.assertBikeUsable(this.prisma, organizationId, bike, who);
  }

  async bulkApprove(ctx: TenantContext, ids: string[]): Promise<BulkApproveResult> {
    const results: BulkApproveResult['results'] = [];
    for (const id of [...new Set(ids)]) {
      try {
        await this.approve(ctx, id);
        results.push({ id, ok: true });
      } catch (e) {
        if (e instanceof AppException) results.push({ id, ok: false, code: e.code, message: e.message });
        else results.push({ id, ok: false, code: 'INTERNAL_ERROR', message: 'Could not approve this payment' });
      }
    }
    return { results };
  }

  private async notifyRider(riderId: string, organizationId: string, n: { type: string; title: string; body: string; entityId: string }): Promise<void> {
    const userId = await this.notifications.riderUserId(riderId);
    if (userId) await this.notifications.notify({ organizationId, userIds: [userId], ...n, entityType: 'Payment' });
  }

  /** Rider-facing or owner-facing receipt data (approved payments only). */
  async receiptData(ctx: TenantContext | RiderContext, id: string) {
    const p = await this.prisma.payment.findFirst({
      where: { id, organizationId: ctx.organizationId, ...(ctx.kind === 'rider' ? { riderId: ctx.riderId } : {}) },
      include: { ...PAYMENT_INCLUDE, allocations: { where: { reversedAt: null }, include: { obligation: true } }, rider: true },
    });
    if (!p) throw notFound('Payment');
    if (p.status !== 'APPROVED' && p.status !== 'REVERSED') {
      throw conflict('INVALID_TRANSITION', 'Receipts are only available for confirmed payments');
    }
    const [org, names] = await Promise.all([
      this.prisma.organization.findUniqueOrThrow({ where: { id: ctx.organizationId } }),
      this.lookup.userNames([p.reviewedById]),
    ]);
    return {
      organization: { name: org.name, phone: org.phone, email: org.email, address: org.address, timezone: org.timezone },
      receiptNumber: p.receiptNumber ?? '—',
      status: p.status,
      rider: { fullName: p.rider.fullName, riderCode: p.rider.riderCode, phone: p.rider.phone },
      motorbike: p.motorbike?.registrationNumber ?? null,
      amount: money(p.amount),
      method: methodLabel(p.method),
      reference: p.transactionReference,
      paidOn: dateToDateOnly(p.paidOn),
      approvedAt: p.reviewedAt,
      approvedBy: p.reviewedById ? names.get(p.reviewedById) ?? null : null,
      credit: money(p.unallocatedAmount),
      allocations: p.allocations.map((a) => ({ period: dateToDateOnly(a.obligation.periodStart), periodEnd: dateToDateOnly(a.obligation.periodEnd), amount: money(a.amount) })),
    };
  }
}

function normaliseKey(key?: string): string | null {
  if (!key) return null;
  const k = key.trim();
  return /^[\w-]{8,100}$/.test(k) ? k : null;
}

export function methodLabel(m: string): string {
  return ({ MPESA: 'M-Pesa', CASH: 'cash', BANK_TRANSFER: 'bank transfer', OTHER: 'other' } as Record<string, string>)[m] ?? m;
}
