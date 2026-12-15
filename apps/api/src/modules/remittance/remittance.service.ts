import { HttpStatus, Injectable } from '@nestjs/common';
import type { Prisma } from '@bodamanager/database';
import { addDays, dateToDateOnly, fromCents, toCents, zonedDayRange, type AdjustmentDto, type ObligationDto, type Paginated, type ScheduleDto } from '@bodamanager/shared';
import type { z } from 'zod';
import type { adjustmentSchema, createScheduleSchema, obligationListQuery } from '@bodamanager/validation';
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
}
