import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '@endeshapay/database';
import { ASSIGNABLE_MOTORBIKE_STATUSES, type AssignmentDto, type Paginated } from '@endeshapay/shared';
import type { z } from 'zod';
import type { assignmentListQuery, createAssignmentSchema, endAssignmentSchema } from '@endeshapay/validation';
import { AppException, conflict, notFound } from '../../common/errors';
import type { TenantContext } from '../../common/context';
import { pageArgs, paged } from '../../common/format';
import { ClockService, PrismaService } from '../../common/prisma.service';
import { AuditService } from '../../services/audit.service';
import { LookupService } from '../../services/lookup.service';
import { ASSIGNMENT_INCLUDE, assignmentDto } from '../../services/mappers';
import { PlanLimitsService } from '../../services/plan-limits.service';
import { RidersService } from '../riders/riders.service';

@Injectable()
export class AssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
    private readonly lookup: LookupService,
    private readonly riders: RidersService,
    private readonly limits: PlanLimitsService,
  ) {}

  async list(ctx: TenantContext, q: z.output<typeof assignmentListQuery>): Promise<Paginated<AssignmentDto>> {
    const where: Prisma.RiderAssignmentWhereInput = {
      organizationId: ctx.organizationId,
      ...(q.active === 'true' ? { endsAt: null } : q.active === 'false' ? { endsAt: { not: null } } : {}),
      ...(q.riderId ? { riderId: q.riderId } : {}),
      ...(q.motorbikeId ? { motorbikeId: q.motorbikeId } : {}),
      ...(q.q
        ? {
            OR: [
              { rider: { fullName: { contains: q.q, mode: 'insensitive' } } },
              { motorbike: { registrationNumber: { contains: q.q.toUpperCase() } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.riderAssignment.findMany({ where, include: ASSIGNMENT_INCLUDE, orderBy: { startsAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.riderAssignment.count({ where }),
    ]);
    const names = await this.lookup.userNames(rows.map((r) => r.createdById));
    return paged(rows.map((a) => assignmentDto(a, names)), total, q);
  }

  async create(ctx: TenantContext, input: z.output<typeof createAssignmentSchema>): Promise<AssignmentDto> {
    const now = this.clock.now();
    const startsAt = input.startsAt ? new Date(input.startsAt) : now;
    try {
      const id = await this.prisma.tx(async (tx) => {
        const rider = await tx.rider.findFirst({ where: { id: input.riderId, organizationId: ctx.organizationId, archivedAt: null } });
        if (!rider) throw notFound('Rider');
        const bike = await tx.motorbike.findFirst({ where: { id: input.motorbikeId, organizationId: ctx.organizationId, archivedAt: null } });
        if (!bike) throw notFound('Motorbike');
        if (!['ACTIVE', 'ON_LEAVE', 'SICK_OFF'].includes(rider.status)) {
          throw new AppException('RIDER_NOT_ELIGIBLE', `${rider.fullName} is ${rider.status.toLowerCase().replace('_', ' ')} and cannot be assigned`, HttpStatus.UNPROCESSABLE_ENTITY);
        }
        await this.limits.assertBikeUsable(tx, ctx.organizationId, bike);
        if (!ASSIGNABLE_MOTORBIKE_STATUSES.includes(bike.status)) {
          throw new AppException(
            'MOTORBIKE_NOT_ASSIGNABLE',
            `${bike.registrationNumber} is ${bike.status.toLowerCase().replace('_', ' ')} and cannot be assigned`,
            HttpStatus.UNPROCESSABLE_ENTITY,
          );
        }
        const current = await tx.riderAssignment.findFirst({ where: { riderId: rider.id, endsAt: null } });
        if (current) {
          if (current.motorbikeId === bike.id) throw conflict('RIDER_ALREADY_ASSIGNED', `${rider.fullName} is already riding ${bike.registrationNumber}`);
          if (!input.replaceExisting) {
            throw conflict('RIDER_ALREADY_ASSIGNED', `${rider.fullName} already has a motorbike. Choose “replace” to reassign.`, { currentAssignmentId: current.id });
          }
          await tx.riderAssignment.update({ where: { id: current.id }, data: { endsAt: startsAt < current.startsAt ? current.startsAt : startsAt, endedById: ctx.userId, endedReason: 'Reassigned' } });
          await this.audit.record(tx, ctx, { action: 'assignment.end', entityType: 'RiderAssignment', entityId: current.id, after: { riderId: rider.id, reason: 'Reassigned' } });
          await this.riders.syncMotorbikeStatus(tx, current.motorbikeId);
        }
        const a = await tx.riderAssignment.create({
          data: {
            organizationId: ctx.organizationId,
            riderId: rider.id,
            motorbikeId: bike.id,
            type: input.type,
            startsAt,
            plannedEndAt: input.plannedEndAt ? new Date(input.plannedEndAt) : null,
            notes: input.notes,
            createdById: ctx.userId,
            createdAt: now,
          },
        });
        await this.riders.syncMotorbikeStatus(tx, bike.id);
        // Point the active schedule at the new bike for future obligations.
        await tx.remittanceSchedule.updateMany({ where: { riderId: rider.id, effectiveTo: null }, data: { motorbikeId: bike.id } });
        await this.audit.record(tx, ctx, { action: 'assignment.create', entityType: 'RiderAssignment', entityId: a.id, after: { ...a, riderId: rider.id } });
        return a.id;
      });
      return this.get(ctx, id);
    } catch (e) {
      // Partial unique index (one active assignment per rider) caught a concurrent request.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw conflict('RIDER_ALREADY_ASSIGNED', 'This rider was just assigned by someone else. Refresh and try again.');
      }
      throw e;
    }
  }

  async end(ctx: TenantContext, id: string, input: z.output<typeof endAssignmentSchema>): Promise<AssignmentDto> {
    await this.prisma.tx(async (tx) => {
      const a = await tx.riderAssignment.findFirst({ where: { id, organizationId: ctx.organizationId } });
      if (!a) throw notFound('Assignment');
      if (a.endsAt) throw conflict('INVALID_TRANSITION', 'This assignment has already ended');
      const endsAt = input.endsAt ? new Date(input.endsAt) : this.clock.now();
      if (endsAt < a.startsAt) {
        throw new AppException('VALIDATION_FAILED', 'The end time is before the assignment started', HttpStatus.BAD_REQUEST, { fields: { endsAt: 'Must be after the start' } });
      }
      const ended = await tx.riderAssignment.updateMany({ where: { id, endsAt: null }, data: { endsAt, endedById: ctx.userId, endedReason: input.reason } });
      if (ended.count !== 1) throw conflict('INVALID_TRANSITION', 'This assignment has already ended');
      await this.riders.syncMotorbikeStatus(tx, a.motorbikeId);
      await this.audit.record(tx, ctx, { action: 'assignment.end', entityType: 'RiderAssignment', entityId: id, before: { endsAt: null }, after: { riderId: a.riderId, endsAt, reason: input.reason } });
    });
    return this.get(ctx, id);
  }

  async get(ctx: TenantContext, id: string): Promise<AssignmentDto> {
    const a = await this.prisma.riderAssignment.findFirst({ where: { id, organizationId: ctx.organizationId }, include: ASSIGNMENT_INCLUDE });
    if (!a) throw notFound('Assignment');
    return assignmentDto(a, await this.lookup.userNames([a.createdById]));
  }
}
