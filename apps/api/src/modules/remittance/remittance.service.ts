import { HttpStatus, Injectable } from '@nestjs/common';
import type { Prisma } from '@endeshapay/database';
import {
  addDays,
  dateToDateOnly,
  dayOfWeek,
  eachDay,
  endOfMonth,
  fromCents,
  instantToDateOnly,
  toCents,
  zonedDayRange,
  type AdjustmentDto,
  type CalendarDayState,
  type ObligationDto,
  type Paginated,
  type PaymentCalendar,
  type PaymentCalendarDay,
  type ScheduleDto,
} from '@endeshapay/shared';
import type { z } from 'zod';
import type { adjustmentSchema, createScheduleSchema, obligationListQuery } from '@endeshapay/validation';
import { AppException, fieldError, notFound } from '../../common/errors';
import type { RiderContext, TenantContext } from '../../common/context';
import { cents, iso, money, pageArgs, paged, toDbDate } from '../../common/format';
import { ClockService, PrismaService } from '../../common/prisma.service';
import { AuditService } from '../../services/audit.service';
import { LedgerService } from '../../services/ledger.service';
import { LookupService } from '../../services/lookup.service';
import { OBLIGATION_INCLUDE, obligationDto, scheduleDto } from '../../services/mappers';

@Injectable()
export class RemittanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
    private readonly ledger: LedgerService,
    private readonly lookup: LookupService,
  ) {}

  async schedules(ctx: TenantContext, riderId: string): Promise<ScheduleDto[]> {
    const rider = await this.prisma.rider.findFirst({ where: { id: riderId, organizationId: ctx.organizationId, archivedAt: null } });
    if (!rider) throw notFound('Rider');
    const rows = await this.prisma.remittanceSchedule.findMany({
      where: { organizationId: ctx.organizationId, riderId },
      orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
    });
    return rows.map(scheduleDto).sort((a, b) => Number(b.active) - Number(a.active));
  }

  /** Versioned schedule change (rule R1): ends the current schedule the day before the new one starts. */
  async createSchedule(ctx: TenantContext, riderId: string, input: z.output<typeof createScheduleSchema>): Promise<ScheduleDto> {
    const today = this.ledger.today(ctx.timezone);
    if (input.effectiveFrom < today) throw fieldError('effectiveFrom', 'A new schedule can start today or later, not in the past');
    await this.ledger.ensureObligations(ctx.organizationId, { riderId, timezone: ctx.timezone });
    const created = await this.prisma.tx(async (tx) => {
      await this.ledger.lockRider(tx, riderId);
      const rider = await tx.rider.findFirst({ where: { id: riderId, organizationId: ctx.organizationId, archivedAt: null } });
      if (!rider) throw notFound('Rider');
      if (rider.status === 'TERMINATED') {
        throw new AppException('RIDER_NOT_ELIGIBLE', 'This rider has been terminated', HttpStatus.UNPROCESSABLE_ENTITY);
      }
      const current = await tx.remittanceSchedule.findFirst({ where: { riderId, effectiveTo: null } });
      let generatedThrough: Date | null = null;
      if (current) {
        const lastGenerated = await tx.paymentObligation.findFirst({ where: { scheduleId: current.id }, orderBy: { periodStart: 'desc' } });
        if (lastGenerated && dateToDateOnly(lastGenerated.periodStart) >= input.effectiveFrom) {
          throw fieldError(
            'effectiveFrom',
            `This rider already has a target for ${dateToDateOnly(lastGenerated.periodStart)}. The new schedule can start from ${addDays(dateToDateOnly(lastGenerated.periodStart), 1)}.`,
          );
        }
        const lastDay = addDays(input.effectiveFrom, -1);
        await tx.remittanceSchedule.update({ where: { id: current.id }, data: { effectiveTo: toDbDate(lastDay) } });
        // A period already generated past lastDay (the current week of a weekly target) is cut short.
        const settings = await tx.organizationSettings.findUnique({ where: { organizationId: ctx.organizationId } });
        await this.ledger.endScheduleOn(tx, ctx, {
          organizationId: ctx.organizationId,
          scheduleId: current.id,
          lastDay,
          timezone: ctx.timezone,
          policy: { leave: settings?.waiveOnApprovedLeave ?? true, sickOff: settings?.waiveOnApprovedSickOff ?? true },
        });
        // The old schedule generated through yesterday at most; the new one starts fresh.
        generatedThrough = null;
      }
      const assignment = await tx.riderAssignment.findFirst({ where: { riderId, endsAt: null } });
      const s = await tx.remittanceSchedule.create({
        data: {
          organizationId: ctx.organizationId,
          riderId,
          motorbikeId: assignment?.motorbikeId ?? null,
          frequency: input.frequency,
          amount: input.amount,
          restDays: input.frequency === 'DAILY' ? input.restDays : [],
          weeklyDueDay: input.frequency === 'WEEKLY' ? input.weeklyDueDay : null,
          customIntervalDays: input.frequency === 'CUSTOM' ? input.customIntervalDays : null,
          dueTime: input.dueTime,
          effectiveFrom: toDbDate(input.effectiveFrom),
          generatedThrough,
          notes: input.notes,
          createdById: ctx.userId,
          createdAt: this.clock.now(),
        },
      });
      await this.audit.record(tx, ctx, {
        action: 'schedule.create',
        entityType: 'RemittanceSchedule',
        entityId: s.id,
        before: current ?? null,
        after: { ...s, riderId },
      });
      return s;
    });
    await this.ledger.ensureObligations(ctx.organizationId, { riderId, timezone: ctx.timezone });
    return scheduleDto(created);
  }

  async obligations(
    ctx: TenantContext | RiderContext,
    q: z.output<typeof obligationListQuery>,
  ): Promise<Paginated<ObligationDto>> {
    const riderId = ctx.kind === 'rider' ? ctx.riderId : q.riderId;
    await this.ledger.ensureObligations(ctx.organizationId, { ...(riderId ? { riderId } : {}), timezone: ctx.timezone });
    const where: Prisma.PaymentObligationWhereInput = {
      organizationId: ctx.organizationId,
      ...(riderId ? { riderId } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.date ? { dueAt: { gte: zonedDayRange(q.date, ctx.timezone).start, lt: zonedDayRange(q.date, ctx.timezone).end } } : {}),
      ...(q.from || q.to
        ? {
            periodStart: { ...(q.from ? { gte: toDbDate(q.from) } : {}), ...(q.to ? { lte: toDbDate(q.to) } : {}) },
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.paymentObligation.findMany({ where, include: OBLIGATION_INCLUDE, orderBy: [{ dueAt: 'desc' }, { id: 'asc' }], ...pageArgs(q) }),
      this.prisma.paymentObligation.count({ where }),
    ]);
    const now = this.clock.now();
    return paged(rows.map((o) => obligationDto(o, now)), total, q);
  }

  /** Waiver / penalty / correction on one obligation (owner only). */
  async adjust(ctx: TenantContext, obligationId: string, input: z.output<typeof adjustmentSchema>): Promise<ObligationDto> {
    const o = await this.prisma.paymentObligation.findFirst({ where: { id: obligationId, organizationId: ctx.organizationId } });
    if (!o) throw notFound('Obligation');
    const amount = toCents(input.amount);
    const reduces = input.type === 'WAIVER' || input.type === 'CORRECTION_CREDIT';
    const effective = cents(o.amountDue) + cents(o.amountAdjusted);
    if (reduces && amount > effective) {
      throw fieldError('amount', `You can reduce this target by at most KES ${fromCents(effective)}`);
    }
    await this.prisma.tx(async (tx) => {
      await this.ledger.lockRider(tx, o.riderId);
      const adjId = await this.ledger.applyAdjustment(tx, ctx, {
        organizationId: ctx.organizationId,
        riderId: o.riderId,
        obligationId,
        type: input.type,
        signedCents: reduces ? -amount : amount,
        reason: input.reason,
      });
      await this.audit.record(tx, ctx, {
        action: 'obligation.adjust',
        entityType: 'PaymentObligation',
        entityId: obligationId,
        before: { amountAdjusted: money(o.amountAdjusted), amountSettled: money(o.amountSettled), status: o.status },
        after: { riderId: o.riderId, adjustmentId: adjId, type: input.type, amount: input.amount, reason: input.reason },
      });
    });
    const row = await this.prisma.paymentObligation.findUniqueOrThrow({ where: { id: obligationId }, include: OBLIGATION_INCLUDE });
    return obligationDto(row, this.clock.now());
  }

  async adjustments(organizationId: string, where: { paymentId?: string; obligationId?: string; riderId?: string }): Promise<AdjustmentDto[]> {
    const rows = await this.prisma.paymentAdjustment.findMany({ where: { organizationId, ...where }, orderBy: { createdAt: 'desc' } });
    const names = await this.lookup.userNames(rows.map((r) => r.createdById));
    return rows.map((a) => ({
      id: a.id,
      type: a.type,
      amount: money(a.amount),
      reason: a.reason,
      obligationId: a.obligationId,
      paymentId: a.paymentId,
      createdByName: names.get(a.createdById) ?? null,
      createdAt: iso(a.createdAt),
    }));
  }

  // ── Payment calendar ──────────────────────────────────

  /**
   * One month of a rider's targets, day by day, from the ledger: what the boss confirmed against what
   * was due. Money the rider sent but the boss has not confirmed shows as waiting on the day it was
   * sent and never counts as paid. Weekly and custom targets show on their due date.
   */
  async calendar(ctx: TenantContext | RiderContext, riderId: string, month?: string): Promise<PaymentCalendar> {
    const tz = ctx.timezone;
    const today = this.ledger.today(tz);
    const m = month ?? today.slice(0, 7);
    const first = `${m}-01`;
    const last = endOfMonth(first);
    await this.ledger.ensureObligations(ctx.organizationId, { riderId, timezone: tz });
    const where = { organizationId: ctx.organizationId, riderId };
    const [obligations, pendingPays, schedules, everScheduled] = await Promise.all([
      this.prisma.paymentObligation.findMany({ where: { ...where, dueAt: { gte: zonedDayRange(first, tz).start, lt: zonedDayRange(last, tz).end } } }),
      this.prisma.payment.findMany({
        where: { ...where, status: { in: ['PENDING', 'DISPUTED'] }, paidOn: { gte: toDbDate(first), lte: toDbDate(last) } },
        select: { amount: true, paidOn: true },
      }),
      this.prisma.remittanceSchedule.findMany({
        where: { riderId, effectiveFrom: { lte: toDbDate(last) }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: toDbDate(first) } }] },
      }),
      this.prisma.remittanceSchedule.count({ where: { riderId } }),
    ]);

    const byDay = new Map<string, typeof obligations>();
    for (const o of obligations) {
      const d = instantToDateOnly(o.dueAt, tz);
      byDay.set(d, [...(byDay.get(d) ?? []), o]);
    }
    const pendingByDay = new Map<string, number>();
    for (const p of pendingPays) {
      const d = dateToDateOnly(p.paidOn);
      pendingByDay.set(d, (pendingByDay.get(d) ?? 0) + cents(p.amount));
    }
    const scheduleOn = (d: string) =>
      schedules.find((s) => dateToDateOnly(s.effectiveFrom) <= d && (!s.effectiveTo || dateToDateOnly(s.effectiveTo) >= d));

    const now = this.clock.now();
    const sum = { expected: 0, collected: 0, pending: 0, daysPaid: 0, daysPartial: 0, daysMissed: 0, daysOff: 0 };
    const days: PaymentCalendarDay[] = eachDay(first, last).map((date) => {
      const obs = byDay.get(date) ?? [];
      const pending = pendingByDay.get(date) ?? 0;
      const base = { date, pending: fromCents(pending), waivedReason: null as string | null, isToday: date === today };
      sum.pending += pending;

      if (obs.length) {
        const live = obs.filter((o) => o.status !== 'WAIVED');
        const due = live.reduce((t, o) => t + Math.max(0, cents(o.amountDue) + cents(o.amountAdjusted)), 0);
        const paid = live.reduce((t, o) => t + cents(o.amountSettled), 0);
        if (!live.length || due <= 0) {
          sum.daysOff += 1;
          return { ...base, state: 'off', percent: 0, due: fromCents(0), paid: fromCents(0), offReason: 'waived', waivedReason: obs.find((o) => o.waivedReason)?.waivedReason ?? null };
        }
        const percent = Math.min(100, Math.floor((paid * 100) / due));
        const deadlinePassed = live.every((o) => o.dueAt <= now);
        const state: CalendarDayState =
          paid >= due ? 'paid' : paid > 0 ? 'partial' : pending > 0 ? 'pending' : deadlinePassed ? 'missed' : 'due';
        sum.expected += due;
        sum.collected += Math.min(paid, due);
        if (state === 'paid') sum.daysPaid += 1;
        else if (state === 'partial') sum.daysPartial += 1;
        else if (state === 'missed') sum.daysMissed += 1;
        return { ...base, state, percent, due: fromCents(due), paid: fromCents(paid), offReason: null };
      }

      const s = scheduleOn(date);
      if (s && s.frequency === 'DAILY' && s.restDays.includes(dayOfWeek(date))) {
        sum.daysOff += 1;
        return { ...base, state: 'off', percent: 0, due: fromCents(0), paid: fromCents(0), offReason: 'rest' };
      }
      // Targets are created up to today; a future working day shows what will be due.
      const upcoming = !!s && s.frequency === 'DAILY' && date > today;
      return { ...base, state: upcoming ? 'upcoming' : pending > 0 ? 'pending' : 'none', percent: 0, due: upcoming ? money(s!.amount) : fromCents(0), paid: fromCents(0), offReason: null };
    });

    return {
      month: m,
      today,
      hasTarget: everScheduled > 0,
      days,
      summary: {
        expected: fromCents(sum.expected),
        collected: fromCents(sum.collected),
        pending: fromCents(sum.pending),
        daysPaid: sum.daysPaid,
        daysPartial: sum.daysPartial,
        daysMissed: sum.daysMissed,
        daysOff: sum.daysOff,
      },
    };
  }
}
