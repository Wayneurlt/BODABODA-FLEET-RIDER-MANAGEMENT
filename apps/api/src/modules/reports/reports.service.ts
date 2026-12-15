import { Injectable } from '@nestjs/common';
import { Prisma } from '@bodamanager/database';
import {
  diffDays,
  eachDay,
  fromCents,
  startOfMonth,
  startOfWeek,
  zonedDayRange,
  type CollectionsReport,
  type DateOnly,
  type ExpenseReport,
  type MotorbikeRef,
  type NetIncomeReport,
  type OutstandingReport,
  type PaymentsReport,
  type PaymentStatus,
  type ProfitabilityReport,
  type ReconciliationReport,
  type RiderPerformanceReport,
} from '@bodamanager/shared';
import type { z } from 'zod';
import type { reportQuery } from '@bodamanager/validation';
import type { TenantContext } from '../../common/context';
import { fieldError } from '../../common/errors';
import { cents, dateOnly, motorbikeRef, MOTORBIKE_REF_SELECT, rate, RIDER_REF_SELECT, riderRef, toDbDate } from '../../common/format';
import { ClockService, PrismaService } from '../../common/prisma.service';
import type { TableColumn } from '../../services/documents';
import { LedgerService } from '../../services/ledger.service';
import { PAYMENT_INCLUDE } from '../../services/mappers';
import { PaymentsService } from '../payments/payments.service';

export type ReportQuery = z.output<typeof reportQuery>;
export type ReportKind = 'collections' | 'rider-performance' | 'outstanding' | 'payments' | 'expenses' | 'motorbike-profitability' | 'net-income' | 'reconciliation';
export const REPORT_KINDS: ReportKind[] = ['collections', 'rider-performance', 'outstanding', 'payments', 'expenses', 'motorbike-profitability', 'net-income', 'reconciliation'];

/** A report as JSON plus a tabular rendering for CSV/PDF export. */
export interface ReportResult<T = unknown> {
  json: T;
  title: string;
  subtitle: string;
  columns: TableColumn[];
  rows: Array<Record<string, string>>;
  totals?: Record<string, string>;
}

const MAX_RANGE_DAYS = 400;
const PAYMENT_ROW_CAP = 5000;
const pct = (r: number | null) => (r === null ? '' : `${Math.round(r * 1000) / 10}%`);
const effective = (o: { amountDue: Prisma.Decimal; amountAdjusted: Prisma.Decimal }) => cents(o.amountDue) + cents(o.amountAdjusted);

/**
 * Definitions (documented in API_SPECIFICATION §4.11):
 * - expected  = Σ effective due (amountDue + adjustments) of obligations whose period starts in range
 * - collected = Σ APPROVED payments whose paidOn falls in range (reversed payments are excluded)
 * - pending   = Σ PENDING/DISPUTED declarations by paidOn; rejected = Σ REJECTED by paidOn
 * Collections never include pending or rejected money (rule P1).
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly payments: PaymentsService,
    private readonly clock: ClockService,
  ) {}

  async run(ctx: TenantContext, kind: ReportKind, q: ReportQuery): Promise<ReportResult> {
    await this.ledger.ensureObligations(ctx.organizationId, { timezone: ctx.timezone });
    const today = this.ledger.today(ctx.timezone);
    const to = q.to ?? today;
    const from = q.from ?? startOfMonth(to);
    if (diffDays(to, from) > MAX_RANGE_DAYS) throw fieldError('from', `Reports cover at most ${MAX_RANGE_DAYS} days`);
    const r = { ...q, from, to };
    switch (kind) {
      case 'collections':
        return this.collections(ctx, r);
      case 'rider-performance':
        return this.riderPerformance(ctx, r);
      case 'outstanding':
        return this.outstanding(ctx, r, today);
      case 'payments':
        return this.paymentsReport(ctx, r);
      case 'expenses':
        return this.expenses(ctx, r);
      case 'motorbike-profitability':
        return this.profitability(ctx, r);
      case 'net-income':
        return this.netIncome(ctx, r);
      case 'reconciliation':
        return this.reconciliation(ctx);
    }
  }

  private range(from: DateOnly, to: DateOnly) {
    return { gte: toDbDate(from), lte: toDbDate(to) };
  }

  private bucket(d: DateOnly, groupBy: 'day' | 'week' | 'month'): DateOnly {
    return groupBy === 'day' ? d : groupBy === 'week' ? startOfWeek(d) : startOfMonth(d);
  }

  private buckets(from: DateOnly, to: DateOnly, groupBy: 'day' | 'week' | 'month'): DateOnly[] {
    return [...new Set(eachDay(from, to).map((d) => this.bucket(d, groupBy)))];
  }

  private obligationWhere(ctx: TenantContext, q: ReportQuery & { from: DateOnly; to: DateOnly }): Prisma.PaymentObligationWhereInput {
    return {
      organizationId: ctx.organizationId,
      periodStart: this.range(q.from, q.to),
      ...(q.riderId ? { riderId: q.riderId } : {}),
      ...(q.motorbikeId ? { motorbikeId: q.motorbikeId } : {}),
      ...(q.branchId ? { motorbike: { branchId: q.branchId } } : {}),
    };
  }

  private paymentWhere(ctx: TenantContext, q: ReportQuery & { from: DateOnly; to: DateOnly }): Prisma.PaymentWhereInput {
    return {
      organizationId: ctx.organizationId,
      paidOn: this.range(q.from, q.to),
      ...(q.riderId ? { riderId: q.riderId } : {}),
      ...(q.motorbikeId ? { motorbikeId: q.motorbikeId } : {}),
      ...(q.branchId ? { motorbike: { branchId: q.branchId } } : {}),
    };
  }

  // ── Collections ───────────────────────────────────────

  private async collections(ctx: TenantContext, q: ReportQuery & { from: DateOnly; to: DateOnly }): Promise<ReportResult<CollectionsReport>> {
    const groupBy = q.groupBy === 'week' || q.groupBy === 'month' ? q.groupBy : 'day';
    const [obligations, payments] = await Promise.all([
      this.prisma.paymentObligation.findMany({ where: this.obligationWhere(ctx, q), select: { periodStart: true, amountDue: true, amountAdjusted: true } }),
      this.prisma.payment.findMany({ where: { ...this.paymentWhere(ctx, q), status: { in: ['APPROVED', 'PENDING', 'DISPUTED', 'REJECTED'] } }, select: { paidOn: true, amount: true, status: true } }),
    ]);
    const acc = new Map(this.buckets(q.from, q.to, groupBy).map((b) => [b, { expected: 0, collected: 0, pending: 0, rejected: 0 }]));
    for (const o of obligations) acc.get(this.bucket(dateOnly(o.periodStart), groupBy))!.expected += effective(o);
    for (const p of payments) {
      const row = acc.get(this.bucket(dateOnly(p.paidOn), groupBy))!;
      const c = cents(p.amount);
      if (p.status === 'APPROVED') row.collected += c;
      else if (p.status === 'REJECTED') row.rejected += c;
      else row.pending += c;
    }
    const totals = { expected: 0, collected: 0, pending: 0, rejected: 0 };
    const rows = [...acc.entries()].map(([period, v]) => {
      totals.expected += v.expected;
      totals.collected += v.collected;
      totals.pending += v.pending;
      totals.rejected += v.rejected;
      return {
        period,
        expected: fromCents(v.expected),
        collected: fromCents(v.collected),
        pending: fromCents(v.pending),
        rejected: fromCents(v.rejected),
        completionRate: rate(v.collected, v.expected),
      };
    });
    const json: CollectionsReport = {
      from: q.from,
      to: q.to,
      groupBy,
      rows,
      totals: {
        expected: fromCents(totals.expected),
        collected: fromCents(totals.collected),
        pending: fromCents(totals.pending),
        rejected: fromCents(totals.rejected),
        completionRate: rate(totals.collected, totals.expected),
      },
    };
    return {
      json,
      title: 'Collections',
      subtitle: `${q.from} to ${q.to}, by ${groupBy}`,
      columns: [
        { key: 'period', label: groupBy === 'day' ? 'Date' : groupBy === 'week' ? 'Week of' : 'Month', width: 90 },
        { key: 'expected', label: 'Expected', align: 'right', width: 85 },
        { key: 'collected', label: 'Collected', align: 'right', width: 85 },
        { key: 'pending', label: 'Pending', align: 'right', width: 80 },
        { key: 'rejected', label: 'Rejected', align: 'right', width: 80 },
        { key: 'completion', label: 'Completion', align: 'right', width: 70 },
      ],
      rows: rows.map(({ completionRate, ...r }) => ({ ...r, period: groupBy === 'month' ? r.period.slice(0, 7) : r.period, completion: pct(completionRate) })),
      totals: { period: 'Total', expected: json.totals.expected, collected: json.totals.collected, pending: json.totals.pending, rejected: json.totals.rejected, completion: pct(json.totals.completionRate) },
    };
  }

  // ── Rider performance ─────────────────────────────────

  private async riderPerformance(ctx: TenantContext, q: ReportQuery & { from: DateOnly; to: DateOnly }): Promise<ReportResult<RiderPerformanceReport>> {
    const [obligations, approved, rejected] = await Promise.all([
      this.prisma.paymentObligation.findMany({
        where: this.obligationWhere(ctx, q),
        select: { id: true, riderId: true, periodEnd: true, status: true, amountDue: true, amountAdjusted: true, allocations: { where: { reversedAt: null }, select: { payment: { select: { paidOn: true } } } } },
      }),
      this.prisma.payment.groupBy({ by: ['riderId'], where: { ...this.paymentWhere(ctx, q), status: 'APPROVED' }, _sum: { amount: true } }),
      this.prisma.payment.groupBy({ by: ['riderId'], where: { ...this.paymentWhere(ctx, q), status: 'REJECTED' }, _count: true }),
    ]);
    const riderIds = [...new Set([...obligations.map((o) => o.riderId), ...approved.map((a) => a.riderId), ...rejected.map((r) => r.riderId)])];
    const [riders, balances] = await Promise.all([
      this.prisma.rider.findMany({
        where: { organizationId: ctx.organizationId, id: { in: riderIds } },
        select: { ...RIDER_REF_SELECT, assignments: { where: { endsAt: null }, select: { motorbike: { select: MOTORBIKE_REF_SELECT } }, take: 1 } },
        orderBy: { fullName: 'asc' },
      }),
      this.ledger.balances(this.prisma, ctx.organizationId, riderIds),
    ]);
    const rows: RiderPerformanceReport['rows'] = riders.map((r) => {
      const mine = obligations.filter((o) => o.riderId === r.id && o.status !== 'WAIVED');
      const expected = mine.reduce((s, o) => s + effective(o), 0);
      const settled = mine.filter((o) => o.status === 'SETTLED');
      const onTime = settled.filter((o) => o.allocations.every((a) => a.payment.paidOn <= o.periodEnd)).length;
      const collected = cents(approved.find((a) => a.riderId === r.id)?._sum.amount);
      return {
        rider: riderRef(r),
        motorbike: r.assignments[0] ? motorbikeRef(r.assignments[0].motorbike) : null,
        expected: fromCents(expected),
        collected: fromCents(collected),
        outstanding: fromCents(balances.get(r.id)?.outstandingCents ?? 0),
        completionRate: rate(settled.length, mine.length),
        onTimeRate: rate(onTime, settled.length),
        rejectedCount: rejected.find((x) => x.riderId === r.id)?._count ?? 0,
      };
    });
    return {
      json: { from: q.from, to: q.to, rows },
      title: 'Rider performance',
      subtitle: `${q.from} to ${q.to}`,
      columns: [
        { key: 'rider', label: 'Rider', width: 120 },
        { key: 'motorbike', label: 'Motorbike', width: 70 },
        { key: 'expected', label: 'Expected', align: 'right', width: 65 },
        { key: 'collected', label: 'Collected', align: 'right', width: 65 },
        { key: 'outstanding', label: 'Outstanding', align: 'right', width: 65 },
        { key: 'completion', label: 'Completion', align: 'right', width: 55 },
        { key: 'onTime', label: 'On time', align: 'right', width: 45 },
        { key: 'rejected', label: 'Rejected', align: 'right', width: 45 },
      ],
      rows: rows.map((r) => ({
        rider: `${r.rider.fullName} (${r.rider.riderCode})`,
        motorbike: r.motorbike?.registrationNumber ?? '',
        expected: r.expected,
        collected: r.collected,
        outstanding: r.outstanding,
        completion: pct(r.completionRate),
        onTime: pct(r.onTimeRate),
        rejected: String(r.rejectedCount),
      })),
    };
  }

  // ── Outstanding ───────────────────────────────────────

  /**
   * Balances as they stood at the end of `to` (or now, for today). Rebuilt from dated ledger rows
   * rather than the obligation caches: adjustments made by then, allocations made by then and not
   * reversed by then, and credit on payments that were approved (and not yet reversed) by then.
   * Later approvals, reversals and corrections do not rewrite a past report.
   */
  private async outstanding(ctx: TenantContext, q: ReportQuery & { from: DateOnly; to: DateOnly }, today: DateOnly): Promise<ReportResult<OutstandingReport>> {
    const asOf = q.to > today ? today : q.to;
    const dayEnd = zonedDayRange(asOf, ctx.timezone).end;
    const now = this.clock.now();
    const at = dayEnd < now ? dayEnd : now;
    const org = ctx.organizationId;
    const riderFilter = q.riderId ? Prisma.sql`AND o."riderId" = ${q.riderId}` : Prisma.empty;
    const bikeFilter = q.motorbikeId ? Prisma.sql`AND o."motorbikeId" = ${q.motorbikeId}` : Prisma.empty;
    const [owed, credits] = await Promise.all([
      this.prisma.$queryRaw<Array<{ riderId: string; owed: Prisma.Decimal; oldest: Date }>>`
        SELECT o."riderId", SUM(o.owed) AS owed, MIN(o."periodEnd") AS oldest
        FROM (
          SELECT o."riderId", o."periodEnd",
            o."amountDue"
              + COALESCE((SELECT SUM(a.amount) FROM "PaymentAdjustment" a
                          WHERE a."obligationId" = o.id AND a."createdAt" < ${at}), 0)
              - COALESCE((SELECT SUM(l.amount) FROM "PaymentAllocation" l
                          WHERE l."obligationId" = o.id AND l."createdAt" < ${at}
                            AND (l."reversedAt" IS NULL OR l."reversedAt" >= ${at})), 0) AS owed
          FROM "PaymentObligation" o
          WHERE o."organizationId" = ${org} AND o."periodStart" <= ${toDbDate(asOf)} ${riderFilter} ${bikeFilter}
        ) o
        WHERE o.owed > 0
        GROUP BY o."riderId"`,
      this.prisma.$queryRaw<Array<{ riderId: string; credit: Prisma.Decimal }>>`
        SELECT p."riderId", SUM(p.credit) AS credit
        FROM (
          SELECT p."riderId",
            p.amount - COALESCE((SELECT SUM(l.amount) FROM "PaymentAllocation" l
                                 WHERE l."paymentId" = p.id AND l."createdAt" < ${at}
                                   AND (l."reversedAt" IS NULL OR l."reversedAt" >= ${at})), 0) AS credit
          FROM "Payment" p
          WHERE p."organizationId" = ${org} AND p."reviewedAt" < ${at}
            AND (p.status = 'APPROVED' OR (p.status = 'REVERSED' AND p."reversedAt" >= ${at}))
            ${q.riderId ? Prisma.sql`AND p."riderId" = ${q.riderId}` : Prisma.empty}
        ) p
        WHERE p.credit > 0
        GROUP BY p."riderId"`,
    ]);
    const owedBy = new Map(owed.map((o) => [o.riderId, o]));
    // A motorbike filter scopes obligations; credit belongs to the rider, so it is shown only for riders in scope.
    const creditBy = new Map(credits.filter((c) => !q.motorbikeId || owedBy.has(c.riderId)).map((c) => [c.riderId, cents(c.credit)]));
    const riderIds = [...new Set([...owedBy.keys(), ...creditBy.keys()])];
    const riders = await this.prisma.rider.findMany({
      where: { organizationId: ctx.organizationId, id: { in: riderIds } },
      select: { ...RIDER_REF_SELECT, assignments: { where: { endsAt: null }, select: { motorbike: { select: MOTORBIKE_REF_SELECT } }, take: 1 } },
    });
    const totals = { outstanding: 0, credit: 0 };
    const rows: OutstandingReport['rows'] = riders
      .map((r) => {
        const mine = owedBy.get(r.id);
        const outstanding = mine ? cents(mine.owed) : 0;
        const credit = creditBy.get(r.id) ?? 0;
        const oldest = mine ? dateOnly(mine.oldest) : null;
        totals.outstanding += outstanding;
        totals.credit += credit;
        return {
          rider: riderRef(r),
          motorbike: r.assignments[0] ? motorbikeRef(r.assignments[0].motorbike) : (null as MotorbikeRef | null),
          outstanding: fromCents(outstanding),
          credit: fromCents(credit),
          net: fromCents(outstanding - credit),
          oldestDue: oldest,
          daysOverdue: oldest ? Math.max(0, diffDays(asOf, oldest)) : 0,
        };
      })
      .filter((r) => r.outstanding !== '0.00' || r.credit !== '0.00')
      .sort((a, b) => cents(b.net) - cents(a.net));
    const json: OutstandingReport = {
      asOf,
      rows,
      totals: { outstanding: fromCents(totals.outstanding), credit: fromCents(totals.credit), net: fromCents(totals.outstanding - totals.credit) },
    };
    return {
      json,
      title: 'Outstanding balances',
      subtitle: `As of ${asOf}`,
      columns: [
        { key: 'rider', label: 'Rider', width: 140 },
        { key: 'motorbike', label: 'Motorbike', width: 75 },
        { key: 'outstanding', label: 'Outstanding', align: 'right', width: 75 },
        { key: 'credit', label: 'Credit', align: 'right', width: 65 },
        { key: 'net', label: 'Net', align: 'right', width: 70 },
        { key: 'oldestDue', label: 'Oldest due', width: 65 },
        { key: 'daysOverdue', label: 'Days', align: 'right', width: 35 },
      ],
      rows: rows.map((r) => ({
        rider: `${r.rider.fullName} (${r.rider.riderCode})`,
        motorbike: r.motorbike?.registrationNumber ?? '',
        outstanding: r.outstanding,
        credit: r.credit,
        net: r.net,
        oldestDue: r.oldestDue ?? '',
        daysOverdue: String(r.daysOverdue),
      })),
      totals: { rider: 'Total', ...json.totals },
    };
  }

  // ── Payments ──────────────────────────────────────────

  private async paymentsReport(ctx: TenantContext, q: ReportQuery & { from: DateOnly; to: DateOnly }): Promise<ReportResult<PaymentsReport>> {
    const where: Prisma.PaymentWhereInput = { ...this.paymentWhere(ctx, q), ...(q.status ? { status: q.status } : {}) };
    const [rows, groups] = await Promise.all([
      this.prisma.payment.findMany({ where, include: PAYMENT_INCLUDE, orderBy: [{ paidOn: 'desc' }, { submittedAt: 'desc' }], take: PAYMENT_ROW_CAP + 1 }),
      this.prisma.payment.groupBy({ by: ['status'], where, _sum: { amount: true }, _count: true }),
    ]);
    const truncated = rows.length > PAYMENT_ROW_CAP;
    const items = await this.payments.toItems(ctx.organizationId, rows.slice(0, PAYMENT_ROW_CAP));
    const byStatus = groups.map((g) => ({ status: g.status as PaymentStatus, count: g._count, amount: fromCents(cents(g._sum.amount)) }));
    const json: PaymentsReport = {
      from: q.from,
      to: q.to,
      rows: items,
      totals: { count: groups.reduce((s, g) => s + g._count, 0), amount: fromCents(groups.reduce((s, g) => s + cents(g._sum.amount), 0)), byStatus },
      truncated,
    };
    return {
      json,
      title: 'Payments',
      subtitle: `${q.from} to ${q.to}${q.status ? `, ${q.status.toLowerCase()}` : ''}`,
      columns: [
        { key: 'paidOn', label: 'Paid on', width: 60 },
        { key: 'rider', label: 'Rider', width: 110 },
        { key: 'method', label: 'Method', width: 50 },
        { key: 'reference', label: 'Reference', width: 75 },
        { key: 'amount', label: 'Amount', align: 'right', width: 60 },
        { key: 'status', label: 'Status', width: 60 },
        { key: 'receipt', label: 'Receipt', width: 70 },
      ],
      rows: items.map((p) => ({
        paidOn: p.paidOn,
        rider: p.rider.fullName,
        method: p.method,
        reference: p.transactionReference ?? '',
        amount: p.amount,
        status: p.status,
        receipt: p.receiptNumber ?? '',
      })),
      totals: { paidOn: 'Total', amount: json.totals.amount, status: `${json.totals.count} payments` },
    };
  }

  // ── Expenses ──────────────────────────────────────────

  private async expenses(ctx: TenantContext, q: ReportQuery & { from: DateOnly; to: DateOnly }): Promise<ReportResult<ExpenseReport>> {
    const groupBy = q.groupBy === 'motorbike' ? 'motorbike' : 'category';
    const rowsRaw = await this.prisma.expense.findMany({
      where: {
        organizationId: ctx.organizationId,
        voidedAt: null,
        expenseDate: this.range(q.from, q.to),
        ...(q.motorbikeId ? { motorbikeId: q.motorbikeId } : {}),
        ...(q.branchId ? { motorbike: { branchId: q.branchId } } : {}),
      },
      select: { category: true, amount: true, motorbikeId: true, motorbike: { select: { registrationNumber: true } } },
    });
    const acc = new Map<string, { label: string; amount: number; count: number }>();
    for (const e of rowsRaw) {
      const key = groupBy === 'category' ? e.category : (e.motorbikeId ?? 'general');
      const label = groupBy === 'category' ? e.category.replace('_', ' ').toLowerCase() : (e.motorbike?.registrationNumber ?? 'General (no motorbike)');
      const row = acc.get(key) ?? { label, amount: 0, count: 0 };
      row.amount += cents(e.amount);
      row.count += 1;
      acc.set(key, row);
    }
    const rows = [...acc.entries()].map(([key, v]) => ({ key, label: v.label, amount: fromCents(v.amount), count: v.count })).sort((a, b) => cents(b.amount) - cents(a.amount));
    const total = fromCents(rowsRaw.reduce((s, e) => s + cents(e.amount), 0));
    return {
      json: { from: q.from, to: q.to, groupBy, rows, total },
      title: 'Expenses',
      subtitle: `${q.from} to ${q.to}, by ${groupBy}`,
      columns: [
        { key: 'label', label: groupBy === 'category' ? 'Category' : 'Motorbike', width: 200 },
        { key: 'count', label: 'Entries', align: 'right', width: 80 },
        { key: 'amount', label: 'Amount', align: 'right', width: 120 },
      ],
      rows: rows.map((r) => ({ label: r.label, count: String(r.count), amount: r.amount })),
      totals: { label: 'Total', amount: total },
    };
  }

  // ── Profitability ─────────────────────────────────────

  private async profitability(ctx: TenantContext, q: ReportQuery & { from: DateOnly; to: DateOnly }): Promise<ReportResult<ProfitabilityReport>> {
    const bikeFilter = { ...(q.motorbikeId ? { motorbikeId: q.motorbikeId } : {}), ...(q.branchId ? { motorbike: { branchId: q.branchId } } : {}) };
    const [obl, paid, exp] = await Promise.all([
      this.prisma.paymentObligation.groupBy({
        by: ['motorbikeId'],
        where: { organizationId: ctx.organizationId, periodStart: this.range(q.from, q.to), motorbikeId: { not: null }, ...bikeFilter },
        _sum: { amountDue: true, amountAdjusted: true },
      }),
      this.prisma.payment.groupBy({
        by: ['motorbikeId'],
        where: { organizationId: ctx.organizationId, status: 'APPROVED', paidOn: this.range(q.from, q.to), motorbikeId: { not: null }, ...bikeFilter },
        _sum: { amount: true },
      }),
      this.prisma.expense.groupBy({
        by: ['motorbikeId'],
        where: { organizationId: ctx.organizationId, voidedAt: null, expenseDate: this.range(q.from, q.to), motorbikeId: { not: null }, ...bikeFilter },
        _sum: { amount: true },
      }),
    ]);
    const bikes = await this.prisma.motorbike.findMany({
      where: {
        organizationId: ctx.organizationId,
        ...(q.motorbikeId ? { id: q.motorbikeId } : {}),
        ...(q.branchId ? { branchId: q.branchId } : {}),
        OR: [{ archivedAt: null }, { id: { in: [...obl, ...paid, ...exp].map((x) => x.motorbikeId!) } }],
      },
      select: MOTORBIKE_REF_SELECT,
      orderBy: { registrationNumber: 'asc' },
    });
    const totals = { expected: 0, collected: 0, expenses: 0 };
    const rows: ProfitabilityReport['rows'] = bikes.map((b) => {
      const o = obl.find((x) => x.motorbikeId === b.id);
      const expected = o ? cents(o._sum.amountDue) + cents(o._sum.amountAdjusted) : 0;
      const collected = cents(paid.find((x) => x.motorbikeId === b.id)?._sum.amount);
      const expenses = cents(exp.find((x) => x.motorbikeId === b.id)?._sum.amount);
      totals.expected += expected;
      totals.collected += collected;
      totals.expenses += expenses;
      return {
        motorbike: motorbikeRef(b),
        expected: fromCents(expected),
        collected: fromCents(collected),
        expenses: fromCents(expenses),
        net: fromCents(collected - expenses),
        margin: rate(collected - expenses, collected),
      };
    });
    const json: ProfitabilityReport = {
      from: q.from,
      to: q.to,
      rows,
      totals: { expected: fromCents(totals.expected), collected: fromCents(totals.collected), expenses: fromCents(totals.expenses), net: fromCents(totals.collected - totals.expenses) },
    };
    return {
      json,
      title: 'Motorbike profitability',
      subtitle: `${q.from} to ${q.to}`,
      columns: [
        { key: 'motorbike', label: 'Motorbike', width: 130 },
        { key: 'expected', label: 'Expected', align: 'right', width: 75 },
        { key: 'collected', label: 'Collected', align: 'right', width: 75 },
        { key: 'expenses', label: 'Expenses', align: 'right', width: 75 },
        { key: 'net', label: 'Net', align: 'right', width: 75 },
        { key: 'margin', label: 'Margin', align: 'right', width: 55 },
      ],
      rows: rows.map((r) => ({ motorbike: `${r.motorbike.registrationNumber} ${r.motorbike.make}`, expected: r.expected, collected: r.collected, expenses: r.expenses, net: r.net, margin: pct(r.margin) })),
      totals: { motorbike: 'Total', ...json.totals },
    };
  }

  // ── Net income ────────────────────────────────────────

  private async netIncome(ctx: TenantContext, q: ReportQuery & { from: DateOnly; to: DateOnly }): Promise<ReportResult<NetIncomeReport>> {
    const groupBy = q.groupBy === 'day' || q.groupBy === 'week' ? q.groupBy : 'month';
    const [paid, exp] = await Promise.all([
      this.prisma.payment.findMany({ where: { ...this.paymentWhere(ctx, q), status: 'APPROVED' }, select: { paidOn: true, amount: true } }),
      this.prisma.expense.findMany({
        where: { organizationId: ctx.organizationId, voidedAt: null, expenseDate: this.range(q.from, q.to), ...(q.motorbikeId ? { motorbikeId: q.motorbikeId } : {}) },
        select: { expenseDate: true, amount: true },
      }),
    ]);
    const acc = new Map(this.buckets(q.from, q.to, groupBy).map((b) => [b, { collected: 0, expenses: 0 }]));
    for (const p of paid) acc.get(this.bucket(dateOnly(p.paidOn), groupBy))!.collected += cents(p.amount);
    for (const e of exp) acc.get(this.bucket(dateOnly(e.expenseDate), groupBy))!.expenses += cents(e.amount);
    const t = { collected: 0, expenses: 0 };
    const rows = [...acc.entries()].map(([period, v]) => {
      t.collected += v.collected;
      t.expenses += v.expenses;
      return { period, collected: fromCents(v.collected), expenses: fromCents(v.expenses), net: fromCents(v.collected - v.expenses) };
    });
    const json: NetIncomeReport = { from: q.from, to: q.to, rows, totals: { collected: fromCents(t.collected), expenses: fromCents(t.expenses), net: fromCents(t.collected - t.expenses) } };
    return {
      json,
      title: 'Net operating income',
      subtitle: `${q.from} to ${q.to}, by ${groupBy}`,
      columns: [
        { key: 'period', label: groupBy === 'month' ? 'Month' : groupBy === 'week' ? 'Week of' : 'Date', width: 110 },
        { key: 'collected', label: 'Collected', align: 'right', width: 110 },
        { key: 'expenses', label: 'Expenses', align: 'right', width: 110 },
        { key: 'net', label: 'Net', align: 'right', width: 110 },
      ],
      rows: rows.map((r) => ({ ...r, period: groupBy === 'month' ? r.period.slice(0, 7) : r.period })),
      totals: { period: 'Total', ...json.totals },
    };
  }

  // ── Reconciliation ────────────────────────────────────

  /** Cached obligation totals vs the ledger rows they summarise. Any row returned is a bug. */
  async reconciliation(ctx: { organizationId: string }): Promise<ReportResult<ReconciliationReport>> {
    const [obligations, allocations, adjustments] = await Promise.all([
      this.prisma.paymentObligation.findMany({ where: { organizationId: ctx.organizationId }, select: { id: true, amountSettled: true, amountAdjusted: true } }),
      this.prisma.paymentAllocation.groupBy({ by: ['obligationId'], where: { organizationId: ctx.organizationId, reversedAt: null }, _sum: { amount: true } }),
      this.prisma.paymentAdjustment.groupBy({ by: ['obligationId'], where: { organizationId: ctx.organizationId, obligationId: { not: null } }, _sum: { amount: true } }),
    ]);
    const alloc = new Map(allocations.map((a) => [a.obligationId, cents(a._sum.amount)]));
    const adj = new Map(adjustments.map((a) => [a.obligationId!, cents(a._sum.amount)]));
    const mismatches: ReconciliationReport['mismatches'] = [];
    for (const o of obligations) {
      const a = alloc.get(o.id) ?? 0;
      const d = adj.get(o.id) ?? 0;
      if (a !== cents(o.amountSettled) || d !== cents(o.amountAdjusted)) {
        mismatches.push({ obligationId: o.id, cachedSettled: fromCents(cents(o.amountSettled)), allocated: fromCents(a), cachedAdjusted: fromCents(cents(o.amountAdjusted)), adjusted: fromCents(d) });
      }
    }
    return {
      json: { checkedObligations: obligations.length, mismatches },
      title: 'Ledger reconciliation',
      subtitle: `${obligations.length} obligations checked, ${mismatches.length} mismatches`,
      columns: [
        { key: 'obligationId', label: 'Obligation', width: 150 },
        { key: 'cachedSettled', label: 'Cached settled', align: 'right', width: 85 },
        { key: 'allocated', label: 'Allocated', align: 'right', width: 80 },
        { key: 'cachedAdjusted', label: 'Cached adjusted', align: 'right', width: 85 },
        { key: 'adjusted', label: 'Adjusted', align: 'right', width: 80 },
      ],
      rows: mismatches.map((m) => ({ ...m })),
    };
  }
}
