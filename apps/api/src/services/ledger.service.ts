import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@bodamanager/database';
import {
  addDays,
  allocateFifo,
  dateToDateOnly,
  deriveObligationStatus,
  diffDays,
  eachDay,
  fromCents,
  maxDate,
  minDate,
  OBLIGATION_ELIGIBLE_RIDER_STATUSES,
  orgToday,
  periodAmountCents,
  planPeriods,
  toCents,
  zonedDateTimeToInstant,
  zonedDayRange,
  type AdjustmentType,
  type DateOnly,
  type ObligationStatusValue,
  type RiderStatus,
} from '@bodamanager/shared';
import { actorUserId, SYSTEM_META, type ActorContext, type SystemContext } from '../common/context';
import { cents, toDbDate } from '../common/format';
import { ClockService, PrismaService, type Db, type Tx } from '../common/prisma.service';
import { AuditService } from './audit.service';

export interface LockedObligation {
  id: string;
  dueAt: Date;
  amountDue: number; // cents
  amountAdjusted: number;
  amountSettled: number;
  status: ObligationStatusValue;
}

export interface RiderBalance {
  outstandingCents: number;
  creditCents: number;
  netCents: number;
}

/** Reason prefix of the correction made when a schedule is superseded mid-period. */
export const SCHEDULE_END_REASON = 'Target changed from';

type ScheduleRow = { frequency: 'DAILY' | 'WEEKLY' | 'CUSTOM'; amount: Prisma.Decimal; customIntervalDays: number | null };

function planInput(s: ScheduleRow) {
  return { frequency: s.frequency, amountCents: toCents(s.amount), customIntervalDays: s.customIntervalDays };
}

const OPEN_STATUSES = ['OPEN', 'PARTIALLY_SETTLED'] as const;

/**
 * The ledger: obligations, allocations, adjustments, credit. Every mutation runs inside a
 * transaction holding a per-rider advisory lock, so concurrent approvals, credit
 * application and adjustments for one rider are serialised (rule P2/P3, no deadlocks).
 */
@Injectable()
export class LedgerService {
  private readonly logger = new Logger('Ledger');

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
  ) {}

  today(timezone: string): DateOnly {
    return orgToday(timezone, this.clock.now());
  }

  systemContext(organizationId: string, timezone: string): SystemContext {
    return { kind: 'system', organizationId, timezone, meta: SYSTEM_META };
  }

  /** Serialise ledger work for one rider for the rest of the transaction. */
  async lockRider(tx: Tx, riderId: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${riderId}, 0))`;
  }

  // ── Obligation generation (rules R1–R6) ───────────────────────────

  /**
   * Materialise obligations for every period that has started, up to `upTo` (default: today in
   * the org timezone). Idempotent (unique scheduleId+periodStart). Returns rows created.
   */
  async ensureObligations(organizationId: string, opts: { riderId?: string; upTo?: DateOnly; timezone?: string } = {}): Promise<number> {
    // Callers that already know the org timezone (every request context does) save a round trip:
    // the organisation row is only needed once there is something to generate.
    const loadOrg = () =>
      this.prisma.organization.findUnique({
        where: { id: organizationId },
        select: { timezone: true, settings: true },
      });
    const timezone = opts.timezone ?? (await loadOrg())?.timezone;
    if (!timezone) return 0;
    const today = this.today(timezone);
    const upTo = opts.upTo && opts.upTo < today ? opts.upTo : today;
    const upToDate = toDbDate(upTo);

    const schedules = await this.prisma.remittanceSchedule.findMany({
      where: {
        organizationId,
        ...(opts.riderId ? { riderId: opts.riderId } : {}),
        effectiveFrom: { lte: upToDate },
        OR: [{ generatedThrough: null }, { generatedThrough: { lt: upToDate } }],
      },
      include: { rider: { select: { id: true, status: true, archivedAt: true } } },
    });

    if (!schedules.length) return 0;
    const org = await loadOrg();
    if (!org) return 0;

    let created = 0;
    const ridersWithNew = new Set<string>();
    for (const s of schedules) {
      const effectiveFrom = dateToDateOnly(s.effectiveFrom);
      const effectiveTo = s.effectiveTo ? dateToDateOnly(s.effectiveTo) : null;
      const from = s.generatedThrough ? addDays(dateToDateOnly(s.generatedThrough), 1) : effectiveFrom;
      const to = effectiveTo ? minDate(upTo, effectiveTo) : upTo;
      if (from > to) {
        // Superseded/ended schedule fully generated: pin generatedThrough so it is not revisited.
        if (effectiveTo && (!s.generatedThrough || dateToDateOnly(s.generatedThrough) < upTo)) {
          await this.prisma.remittanceSchedule.update({ where: { id: s.id }, data: { generatedThrough: upToDate } });
        }
        continue;
      }
      const eligible = !s.rider.archivedAt && OBLIGATION_ELIGIBLE_RIDER_STATUSES.includes(s.rider.status as RiderStatus);
      const n = await this.prisma.tx(async (tx) => {
        let count = 0;
        if (eligible) {
          const waived = await this.waivedDates(tx, organizationId, s.riderId, from, to, {
            leave: org.settings?.waiveOnApprovedLeave ?? true,
            sickOff: org.settings?.waiveOnApprovedSickOff ?? true,
          });
          const periods = planPeriods(
            {
              frequency: s.frequency,
              amountCents: toCents(s.amount),
              restDays: s.restDays,
              weeklyDueDay: s.weeklyDueDay,
              customIntervalDays: s.customIntervalDays,
              effectiveFrom,
              effectiveTo,
            },
            { from, to, waivedDates: waived },
          );
          if (periods.length) {
            const assignments = await this.assignmentsBetween(tx, s.riderId, from, to, org.timezone);
            const result = await tx.paymentObligation.createMany({
              skipDuplicates: true,
              data: periods.map((p) => {
                const a = this.assignmentOn(assignments, p.periodStart, org.timezone);
                return {
                  organizationId,
                  riderId: s.riderId,
                  scheduleId: s.id,
                  motorbikeId: a?.motorbikeId ?? s.motorbikeId ?? null,
                  assignmentId: a?.id ?? null,
                  periodStart: toDbDate(p.periodStart),
                  periodEnd: toDbDate(p.periodEnd),
                  dueAt: zonedDateTimeToInstant(p.dueDate, s.dueTime, org.timezone),
                  amountDue: fromCents(p.amountCents),
                  status: p.waived ? ('WAIVED' as const) : ('OPEN' as const),
                  waivedReason: p.waived ? 'Approved leave / sick-off' : null,
                };
              }),
            });
            count = result.count;
          }
        }
        await tx.remittanceSchedule.update({ where: { id: s.id }, data: { generatedThrough: toDbDate(to) } });
        return count;
      });
      if (n > 0) ridersWithNew.add(s.riderId);
      created += n;
    }

    // New obligations may be settled by existing rider credit (advances / overpayments).
    for (const riderId of ridersWithNew) {
      await this.prisma.tx(async (tx) => {
        await this.lockRider(tx, riderId);
        await this.applyCredit(tx, this.systemContext(organizationId, org.timezone), riderId);
      });
    }
    return created;
  }

  /** Dates in [from, to] covered by approved leave / sick-off whose policy waives remittance. */
  async waivedDates(
    db: Db,
    organizationId: string,
    riderId: string,
    from: DateOnly,
    to: DateOnly,
    policy: { leave: boolean; sickOff: boolean },
  ): Promise<Set<DateOnly>> {
    const out = new Set<DateOnly>();
    const fromDate = toDbDate(from);
    const toDate = toDbDate(to);
    if (policy.leave) {
      const leaves = await db.leaveRequest.findMany({
        where: { organizationId, riderId, status: 'APPROVED', startDate: { lte: toDate }, endDate: { gte: fromDate }, leaveType: { waivesRemittance: true } },
        select: { startDate: true, endDate: true },
      });
      for (const l of leaves) {
        for (const d of eachDay(maxDate(from, dateToDateOnly(l.startDate)), minDate(to, dateToDateOnly(l.endDate)))) out.add(d);
      }
    }
    if (policy.sickOff) {
      const sick = await db.sickOffRequest.findMany({
        where: { organizationId, riderId, status: { in: ['APPROVED', 'CLOSED'] }, startDate: { lte: toDate } },
        select: { startDate: true, expectedReturnDate: true, actualReturnDate: true, status: true },
      });
      for (const s of sick) {
        const [start, end] = sickOffRange(s);
        for (const d of eachDay(maxDate(from, start), minDate(to, end))) out.add(d);
      }
    }
    return out;
  }

  private async assignmentsBetween(db: Db, riderId: string, from: DateOnly, to: DateOnly, tz: string) {
    const start = zonedDayRange(from, tz).start;
    const end = zonedDayRange(to, tz).end;
    return db.riderAssignment.findMany({
      where: { riderId, startsAt: { lt: end }, OR: [{ endsAt: null }, { endsAt: { gt: start } }] },
      orderBy: { startsAt: 'desc' },
      select: { id: true, motorbikeId: true, startsAt: true, endsAt: true },
    });
  }

  private assignmentOn<T extends { startsAt: Date; endsAt: Date | null }>(rows: T[], day: DateOnly, tz: string): T | undefined {
    const { start, end } = zonedDayRange(day, tz);
    // rows are newest-first: prefer the assignment that started most recently and overlaps the day
    return rows.find((a) => a.startsAt < end && (!a.endsAt || a.endsAt > start));
  }

  // ── Locks & allocation ─────────────────────────────────────────────

  async lockOpenObligations(tx: Tx, organizationId: string, riderId: string): Promise<LockedObligation[]> {
    const rows = await tx.$queryRaw<
      Array<{ id: string; dueAt: Date; amountDue: Prisma.Decimal; amountAdjusted: Prisma.Decimal; amountSettled: Prisma.Decimal; status: ObligationStatusValue }>
    >`SELECT id, "dueAt", "amountDue", "amountAdjusted", "amountSettled", status::text AS status
      FROM "PaymentObligation"
      WHERE "organizationId" = ${organizationId} AND "riderId" = ${riderId}
        AND status IN ('OPEN', 'PARTIALLY_SETTLED')
      ORDER BY "dueAt", id
      FOR UPDATE`;
    return rows.map(toLocked);
  }

  async lockObligation(tx: Tx, organizationId: string, obligationId: string): Promise<LockedObligation | null> {
    const rows = await tx.$queryRaw<
      Array<{ id: string; dueAt: Date; amountDue: Prisma.Decimal; amountAdjusted: Prisma.Decimal; amountSettled: Prisma.Decimal; status: ObligationStatusValue }>
    >`SELECT id, "dueAt", "amountDue", "amountAdjusted", "amountSettled", status::text AS status
      FROM "PaymentObligation"
      WHERE "organizationId" = ${organizationId} AND id = ${obligationId}
      FOR UPDATE`;
    return rows[0] ? toLocked(rows[0]) : null;
  }

  /**
   * Allocate `amountCents` of a payment FIFO across the locked obligations (mutating them in
   * place so callers can continue allocating). Returns the unallocated remainder.
   */
  async allocate(
    tx: Tx,
    ctx: ActorContext,
    organizationId: string,
    paymentId: string,
    amountCents: number,
    obligations: LockedObligation[],
  ): Promise<{ remainderCents: number; lines: Array<{ obligationId: string; amountCents: number }> }> {
    if (amountCents <= 0) return { remainderCents: 0, lines: [] };
    const result = allocateFifo(
      amountCents,
      obligations.map((o) => ({
        id: o.id,
        dueAt: o.dueAt.toISOString(),
        amountDueCents: o.amountDue,
        amountAdjustedCents: o.amountAdjusted,
        amountSettledCents: o.amountSettled,
      })),
    );
    const now = this.clock.now();
    for (const line of result.allocations) {
      const o = obligations.find((x) => x.id === line.obligationId)!;
      await tx.paymentAllocation.create({
        data: {
          organizationId,
          paymentId,
          obligationId: o.id,
          amount: fromCents(line.amountCents),
          createdById: actorUserId(ctx) ?? 'SYSTEM',
          createdAt: now,
        },
      });
      o.amountSettled += line.amountCents;
      o.status = deriveObligationStatus({ amountDueCents: o.amountDue, amountAdjustedCents: o.amountAdjusted, amountSettledCents: o.amountSettled });
      await tx.paymentObligation.update({
        where: { id: o.id },
        data: { amountSettled: fromCents(o.amountSettled), status: o.status },
      });
    }
    return { remainderCents: result.remainderCents, lines: result.allocations };
  }

  /** Apply approved-but-unallocated money (credit) to open obligations, oldest credit first. */
  async applyCredit(tx: Tx, ctx: ActorContext, riderId: string): Promise<number> {
    const organizationId = ctx.kind === 'platform' ? null : ctx.organizationId;
    if (!organizationId) return 0;
    const credits = await tx.$queryRaw<Array<{ id: string; unallocatedAmount: Prisma.Decimal }>>`
      SELECT id, "unallocatedAmount" FROM "Payment"
      WHERE "organizationId" = ${organizationId} AND "riderId" = ${riderId}
        AND status = 'APPROVED' AND "unallocatedAmount" > 0
      ORDER BY "reviewedAt", id
      FOR UPDATE`;
    if (!credits.length) return 0;
    const open = await this.lockOpenObligations(tx, organizationId, riderId);
    if (!open.length) return 0;
    let applied = 0;
    for (const c of credits) {
      if (!open.some((o) => o.status === 'OPEN' || o.status === 'PARTIALLY_SETTLED')) break;
      const available = cents(c.unallocatedAmount);
      const { remainderCents, lines } = await this.allocate(tx, ctx, organizationId, c.id, available, open);
      if (!lines.length) continue;
      await tx.payment.update({ where: { id: c.id }, data: { unallocatedAmount: fromCents(remainderCents) } });
      applied += available - remainderCents;
      await this.audit.record(tx, ctx, {
        action: 'payment.credit_applied',
        entityType: 'Payment',
        entityId: c.id,
        after: { riderId, allocated: fromCents(available - remainderCents), remaining: fromCents(remainderCents), lines },
      });
    }
    return applied;
  }

  /** Recompute an obligation's caches from allocations + adjustments (authoritative). */
  async recompute(tx: Tx, obligationId: string): Promise<void> {
    const o = await tx.paymentObligation.findUniqueOrThrow({ where: { id: obligationId } });
    const [alloc, adj, waivers] = await Promise.all([
      tx.paymentAllocation.aggregate({ where: { obligationId, reversedAt: null }, _sum: { amount: true } }),
      tx.paymentAdjustment.aggregate({ where: { obligationId }, _sum: { amount: true } }),
      tx.paymentAdjustment.count({ where: { obligationId, type: 'WAIVER' } }),
    ]);
    const settled = cents(alloc._sum.amount);
    const adjusted = cents(adj._sum.amount);
    const status = deriveObligationStatus(
      { amountDueCents: cents(o.amountDue), amountAdjustedCents: adjusted, amountSettledCents: settled },
      o.status === 'WAIVED' || waivers > 0,
    );
    await tx.paymentObligation.update({
      where: { id: obligationId },
      data: { amountSettled: fromCents(settled), amountAdjusted: fromCents(adjusted), status },
    });
  }

  /**
   * Record an immutable adjustment on an obligation. If it leaves the obligation over-settled,
   * the excess is handed back to the originating payments as credit by stamping the newest
   * allocations reversed (and re-creating any kept portion), then credit is re-applied.
   */
  async applyAdjustment(
    tx: Tx,
    ctx: ActorContext,
    input: { organizationId: string; riderId: string; obligationId: string; type: AdjustmentType; signedCents: number; reason: string; paymentId?: string | null },
  ): Promise<string> {
    const o = await this.lockObligation(tx, input.organizationId, input.obligationId);
    if (!o) throw new Error('Obligation not found');
    const now = this.clock.now();
    const adj = await tx.paymentAdjustment.create({
      data: {
        organizationId: input.organizationId,
        riderId: input.riderId,
        obligationId: input.obligationId,
        paymentId: input.paymentId ?? null,
        type: input.type,
        amount: fromCents(input.signedCents),
        reason: input.reason,
        createdById: actorUserId(ctx) ?? 'SYSTEM',
        createdAt: now,
      },
    });
    const effective = Math.max(0, o.amountDue + o.amountAdjusted + input.signedCents);
    let excess = o.amountSettled - effective;
    if (excess > 0) {
      const allocations = await tx.paymentAllocation.findMany({
        where: { obligationId: o.id, reversedAt: null },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
      for (const a of allocations) {
        if (excess <= 0) break;
        const amount = cents(a.amount);
        const take = Math.min(amount, excess);
        await tx.paymentAllocation.update({ where: { id: a.id }, data: { reversedAt: now, reversedById: actorUserId(ctx) ?? 'SYSTEM' } });
        if (take < amount) {
          await tx.paymentAllocation.create({
            data: {
              organizationId: input.organizationId,
              paymentId: a.paymentId,
              obligationId: o.id,
              amount: fromCents(amount - take),
              createdById: actorUserId(ctx) ?? 'SYSTEM',
              createdAt: now,
            },
          });
        }
        await tx.payment.update({ where: { id: a.paymentId }, data: { unallocatedAmount: { increment: fromCents(take) } } });
        excess -= take;
      }
    }
    await this.recompute(tx, o.id);
    await this.applyCredit(tx, ctx, input.riderId);
    return adj.id;
  }

  /**
   * Waive what a rider owes for dates [from, to] (approved leave / sick-off after obligations
   * already exist). Multi-day periods are waived pro-rata.
   */
  async waiveRange(tx: Tx, ctx: ActorContext, organizationId: string, riderId: string, from: DateOnly, to: DateOnly, reason: string): Promise<number> {
    const rows = await tx.paymentObligation.findMany({
      where: {
        organizationId,
        riderId,
        status: { not: 'WAIVED' },
        periodStart: { lte: toDbDate(to) },
        periodEnd: { gte: toDbDate(from) },
      },
      orderBy: { periodStart: 'asc' },
      include: { schedule: true },
    });
    let count = 0;
    for (const o of rows) {
      const ps = dateToDateOnly(o.periodStart);
      const pe = dateToDateOnly(o.periodEnd);
      const effective = cents(o.amountDue) + cents(o.amountAdjusted);
      if (effective <= 0) continue;
      const length = diffDays(ps, pe) + 1;
      const overlapFrom = maxDate(ps, from);
      const overlapTo = minDate(pe, to);
      const overlap = diffDays(overlapFrom, overlapTo) + 1;
      // Priced from the schedule, not amountDue / length: a period cut short by a target change
      // keeps its original amountDue (immutable) but covers fewer days.
      const waiver = overlap >= length ? effective : Math.min(effective, periodAmountCents(planInput(o.schedule), overlapFrom, overlapTo));
      if (waiver <= 0) continue;
      await this.applyAdjustment(tx, ctx, { organizationId, riderId, obligationId: o.id, type: 'WAIVER', signedCents: -waiver, reason });
      count++;
    }
    return count;
  }

  /**
   * A schedule superseded mid-period (rule R1) stops on `lastDay`. Its obligation that runs past
   * that day is shortened to end, and fall due, on `lastDay`, and the days it no longer covers
   * are credited back with an audited CORRECTION_CREDIT (amountDue itself never changes).
   * Without this a weekly target changed on a Wednesday charges the old full week on top of
   * the new schedule's days. Caller holds the rider lock.
   */
  async endScheduleOn(
    tx: Tx,
    ctx: ActorContext,
    input: { organizationId: string; scheduleId: string; lastDay: DateOnly; timezone: string; policy: { leave: boolean; sickOff: boolean } },
  ): Promise<number> {
    const lastDate = toDbDate(input.lastDay);
    const o = await tx.paymentObligation.findFirst({
      where: { organizationId: input.organizationId, scheduleId: input.scheduleId, periodStart: { lte: lastDate }, periodEnd: { gt: lastDate } },
      include: { schedule: true },
    });
    if (!o) return 0;
    const ps = dateToDateOnly(o.periodStart);
    const pe = dateToDateOnly(o.periodEnd);
    const nextDay = addDays(input.lastDay, 1);
    const waived = await this.waivedDates(tx, input.organizationId, o.riderId, ps, pe, input.policy);
    const plan = planInput(o.schedule);
    const removed = periodAmountCents(plan, ps, pe, waived) - periodAmountCents(plan, ps, input.lastDay, waived);
    const dueAt = zonedDateTimeToInstant(input.lastDay, o.schedule.dueTime, input.timezone);
    await tx.paymentObligation.update({
      where: { id: o.id },
      data: { periodEnd: lastDate, ...(dueAt < o.dueAt ? { dueAt } : {}) },
    });
    const credit = Math.min(removed, Math.max(0, cents(o.amountDue) + cents(o.amountAdjusted)));
    if (credit > 0) {
      await this.applyAdjustment(tx, ctx, {
        organizationId: input.organizationId,
        riderId: o.riderId,
        obligationId: o.id,
        type: 'CORRECTION_CREDIT',
        signedCents: -credit,
        reason: `${SCHEDULE_END_REASON} ${nextDay}: ${nextDay} → ${pe} no longer on the old target`,
      });
    }
    return credit;
  }

  /**
   * The reverse of waiveRange: dates [from, to] are no longer waived (a sick-off ended early),
   * so obligations that were reduced for them are charged again with an audited
   * CORRECTION_DEBIT. Days still waived for another reason (approved leave, another sick-off)
   * stay free; nothing is charged beyond what the schedule prices those days at.
   * Call after the leave / sick-off row has changed, inside the rider lock.
   */
  async reinstateRange(
    tx: Tx,
    ctx: ActorContext,
    input: { organizationId: string; riderId: string; from: DateOnly; to: DateOnly; policy: { leave: boolean; sickOff: boolean }; reason: string },
  ): Promise<number> {
    if (input.to < input.from) return 0;
    const rows = await tx.paymentObligation.findMany({
      where: {
        organizationId: input.organizationId,
        riderId: input.riderId,
        periodStart: { lte: toDbDate(input.to) },
        periodEnd: { gte: toDbDate(input.from) },
      },
      orderBy: { periodStart: 'asc' },
      include: {
        schedule: true,
        adjustments: { where: { OR: [{ type: 'WAIVER' }, { type: 'CORRECTION_CREDIT', reason: { startsWith: SCHEDULE_END_REASON } }] }, select: { amount: true } },
      },
    });
    let count = 0;
    for (const o of rows) {
      const ps = dateToDateOnly(o.periodStart);
      const pe = dateToDateOnly(o.periodEnd);
      const waived = await this.waivedDates(tx, input.organizationId, input.riderId, ps, pe, input.policy);
      const plan = planInput(o.schedule);
      // What the period should cost now, against what it costs after waivers (other adjustments
      // such as penalties are left out of the comparison).
      const target = periodAmountCents(plan, ps, pe, waived);
      const charged = cents(o.amountDue) + o.adjustments.reduce((sum, a) => sum + cents(a.amount), 0);
      const reinstated = periodAmountCents(plan, maxDate(ps, input.from), minDate(pe, input.to), waived);
      const debit = Math.min(target - charged, reinstated);
      if (debit <= 0) continue;
      await this.applyAdjustment(tx, ctx, {
        organizationId: input.organizationId,
        riderId: input.riderId,
        obligationId: o.id,
        type: 'CORRECTION_DEBIT',
        signedCents: debit,
        reason: input.reason,
      });
      count++;
    }
    return count;
  }

  // ── Balances ───────────────────────────────────────────────────────

  async balances(db: Db, organizationId: string, riderIds?: string[]): Promise<Map<string, RiderBalance>> {
    const riderFilter = riderIds ? { riderId: { in: riderIds } } : {};
    const [obl, credit] = await Promise.all([
      db.paymentObligation.groupBy({
        by: ['riderId'],
        where: { organizationId, status: { in: [...OPEN_STATUSES] }, ...riderFilter },
        _sum: { amountDue: true, amountAdjusted: true, amountSettled: true },
      }),
      db.payment.groupBy({
        by: ['riderId'],
        where: { organizationId, status: 'APPROVED', unallocatedAmount: { gt: 0 }, ...riderFilter },
        _sum: { unallocatedAmount: true },
      }),
    ]);
    const map = new Map<string, RiderBalance>();
    const get = (id: string) => map.get(id) ?? { outstandingCents: 0, creditCents: 0, netCents: 0 };
    for (const r of obl) {
      const b = get(r.riderId);
      b.outstandingCents = Math.max(0, cents(r._sum.amountDue) + cents(r._sum.amountAdjusted) - cents(r._sum.amountSettled));
      map.set(r.riderId, b);
    }
    for (const r of credit) {
      const b = get(r.riderId);
      b.creditCents = cents(r._sum.unallocatedAmount);
      map.set(r.riderId, b);
    }
    for (const b of map.values()) b.netCents = b.outstandingCents - b.creditCents;
    return map;
  }

  async balance(db: Db, organizationId: string, riderId: string): Promise<RiderBalance> {
    return (await this.balances(db, organizationId, [riderId])).get(riderId) ?? { outstandingCents: 0, creditCents: 0, netCents: 0 };
  }
}

function toLocked(r: { id: string; dueAt: Date; amountDue: Prisma.Decimal; amountAdjusted: Prisma.Decimal; amountSettled: Prisma.Decimal; status: ObligationStatusValue }): LockedObligation {
  return {
    id: r.id,
    dueAt: r.dueAt,
    amountDue: cents(r.amountDue),
    amountAdjusted: cents(r.amountAdjusted),
    amountSettled: cents(r.amountSettled),
    status: r.status,
  };
}

/** Days a sick-off covers: start → (return date − 1), at least the start day. */
export function sickOffRange(s: { startDate: Date; expectedReturnDate: Date; actualReturnDate: Date | null; status: string }): [DateOnly, DateOnly] {
  const start = dateToDateOnly(s.startDate);
  const ret = s.status === 'CLOSED' && s.actualReturnDate ? dateToDateOnly(s.actualReturnDate) : dateToDateOnly(s.expectedReturnDate);
  return [start, maxDate(start, addDays(ret, -1))];
}
