import { HttpStatus, Injectable } from '@nestjs/common';
import type { Prisma } from '@bodamanager/database';
import {
  addDays,
  fromCents,
  toCents,
  type DateOnly,
  type ExpenseDto,
  type IncidentDto,
  type MaintenanceAlert,
  type MaintenanceRecordDto,
  type MaintenanceScheduleDto,
  type Paginated,
} from '@bodamanager/shared';
import type { z } from 'zod';
import type {
  expenseListQuery,
  expenseSchema,
  incidentListQuery,
  incidentSchema,
  maintenanceRecordSchema,
  maintenanceScheduleSchema,
  updateIncidentSchema,
  updateMaintenanceRecordSchema,
} from '@bodamanager/validation';
import { AppException, conflict, notFound } from '../../common/errors';
import type { TenantContext } from '../../common/context';
import {
  dateOnly,
  dateOnlyOrNull,
  iso,
  isoOrNull,
  money,
  moneyOrNull,
  MOTORBIKE_REF_SELECT,
  motorbikeRef,
  motorbikeRefOrNull,
  pageArgs,
  paged,
  RIDER_REF_SELECT,
  riderRef,
  toDbDate,
  toDbDateOrNull,
} from '../../common/format';
import { ClockService, PrismaService, type Tx } from '../../common/prisma.service';
import { AuditService } from '../../services/audit.service';
import { LedgerService } from '../../services/ledger.service';
import { LookupService } from '../../services/lookup.service';
import { NotificationService } from '../../services/notification.service';

const KM_WARNING = 300;

const RECORD_INCLUDE = { motorbike: { select: MOTORBIKE_REF_SELECT }, parts: true } satisfies Prisma.MaintenanceRecordInclude;
const SCHEDULE_INCLUDE = { motorbike: { select: { ...MOTORBIKE_REF_SELECT, odometerKm: true } } } satisfies Prisma.MaintenanceScheduleInclude;
const INCIDENT_INCLUDE = { rider: { select: RIDER_REF_SELECT }, motorbike: { select: MOTORBIKE_REF_SELECT } } satisfies Prisma.IncidentInclude;

@Injectable()
export class FleetOpsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
    private readonly ledger: LedgerService,
    private readonly lookup: LookupService,
    private readonly notifications: NotificationService,
  ) {}

  private async bike(tx: Tx | PrismaService, organizationId: string, id: string) {
    const b = await tx.motorbike.findFirst({ where: { id, organizationId, archivedAt: null } });
    if (!b) throw notFound('Motorbike');
    return b;
  }

  // ── Maintenance schedules ─────────────────────────────

  private scheduleDto(s: Prisma.MaintenanceScheduleGetPayload<{ include: typeof SCHEDULE_INCLUDE }>, today: DateOnly): MaintenanceScheduleDto {
    const nextDueOn = dateOnlyOrNull(s.nextDueOn);
    const odo = s.motorbike.odometerKm;
    return {
      id: s.id,
      motorbike: motorbikeRef(s.motorbike),
      title: s.title,
      intervalKm: s.intervalKm,
      intervalDays: s.intervalDays,
      lastServiceOn: dateOnlyOrNull(s.lastServiceOn),
      lastServiceKm: s.lastServiceKm,
      nextDueOn,
      nextDueKm: s.nextDueKm,
      isActive: s.isActive,
      overdue: s.isActive && ((!!nextDueOn && nextDueOn < today) || (s.nextDueKm !== null && odo !== null && odo >= s.nextDueKm)),
    };
  }

  private nextDue(input: { intervalDays?: number | null; intervalKm?: number | null; lastServiceOn?: DateOnly | null; lastServiceKm?: number | null }, today: DateOnly) {
    return {
      nextDueOn: input.intervalDays ? toDbDate(addDays(input.lastServiceOn ?? today, input.intervalDays)) : null,
      nextDueKm: input.intervalKm && input.lastServiceKm !== null && input.lastServiceKm !== undefined ? input.lastServiceKm + input.intervalKm : null,
    };
  }

  async schedules(ctx: TenantContext, motorbikeId?: string): Promise<MaintenanceScheduleDto[]> {
    const rows = await this.prisma.maintenanceSchedule.findMany({
      where: { organizationId: ctx.organizationId, ...(motorbikeId ? { motorbikeId } : {}) },
      include: SCHEDULE_INCLUDE,
      orderBy: [{ isActive: 'desc' }, { nextDueOn: 'asc' }],
    });
    const today = this.ledger.today(ctx.timezone);
    return rows.map((r) => this.scheduleDto(r, today));
  }

  async createSchedule(ctx: TenantContext, input: z.output<typeof maintenanceScheduleSchema>): Promise<MaintenanceScheduleDto> {
    const today = this.ledger.today(ctx.timezone);
    const row = await this.prisma.tx(async (tx) => {
      const bike = await this.bike(tx, ctx.organizationId, input.motorbikeId);
      const lastServiceKm = input.lastServiceKm ?? bike.odometerKm ?? null;
      const s = await tx.maintenanceSchedule.create({
        data: {
          organizationId: ctx.organizationId,
          motorbikeId: bike.id,
          title: input.title,
          intervalKm: input.intervalKm ?? null,
          intervalDays: input.intervalDays ?? null,
          lastServiceOn: toDbDateOrNull(input.lastServiceOn),
          lastServiceKm,
          isActive: input.isActive,
          ...this.nextDue({ ...input, lastServiceKm }, today),
          createdAt: this.clock.now(),
        },
        include: SCHEDULE_INCLUDE,
      });
      await this.audit.record(tx, ctx, { action: 'maintenance.schedule', entityType: 'MaintenanceSchedule', entityId: s.id, after: s });
      return s;
    });
    return this.scheduleDto(row, today);
  }

  async updateSchedule(ctx: TenantContext, id: string, input: Partial<z.output<typeof maintenanceScheduleSchema>>): Promise<MaintenanceScheduleDto> {
    const today = this.ledger.today(ctx.timezone);
    const row = await this.prisma.tx(async (tx) => {
      const before = await tx.maintenanceSchedule.findFirst({ where: { id, organizationId: ctx.organizationId } });
      if (!before) throw notFound('Service schedule');
      const merged = {
        intervalDays: input.intervalDays !== undefined ? input.intervalDays : before.intervalDays,
        intervalKm: input.intervalKm !== undefined ? input.intervalKm : before.intervalKm,
        lastServiceOn: input.lastServiceOn !== undefined ? input.lastServiceOn : dateOnlyOrNull(before.lastServiceOn),
        lastServiceKm: input.lastServiceKm !== undefined ? input.lastServiceKm : before.lastServiceKm,
      };
      const s = await tx.maintenanceSchedule.update({
        where: { id },
        data: {
          ...(input.title ? { title: input.title } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          intervalDays: merged.intervalDays,
          intervalKm: merged.intervalKm,
          lastServiceOn: toDbDateOrNull(merged.lastServiceOn),
          lastServiceKm: merged.lastServiceKm,
          ...this.nextDue(merged, today),
        },
        include: SCHEDULE_INCLUDE,
      });
      await this.audit.record(tx, ctx, { action: 'maintenance.schedule', entityType: 'MaintenanceSchedule', entityId: id, before, after: s });
      return s;
    });
    return this.scheduleDto(row, today);
  }

  async alerts(ctx: TenantContext, withinDays = 14): Promise<MaintenanceAlert[]> {
    const today = this.ledger.today(ctx.timezone);
    const rows = await this.prisma.maintenanceSchedule.findMany({
      where: { organizationId: ctx.organizationId, isActive: true, motorbike: { archivedAt: null, status: { notIn: ['SOLD', 'RETIRED'] } } },
      include: SCHEDULE_INCLUDE,
    });
    return rows
      .map((s) => {
        const dto = this.scheduleDto(s, today);
        const dueSoonByDate = !!dto.nextDueOn && dto.nextDueOn <= addDays(today, withinDays);
        const dueSoonByKm = dto.nextDueKm !== null && s.motorbike.odometerKm !== null && s.motorbike.odometerKm >= dto.nextDueKm - KM_WARNING;
        return dueSoonByDate || dueSoonByKm
          ? { scheduleId: s.id, motorbike: dto.motorbike, title: s.title, nextDueOn: dto.nextDueOn, nextDueKm: dto.nextDueKm, overdue: dto.overdue }
          : null;
      })
      .filter((x): x is MaintenanceAlert => !!x)
      .sort((a, b) => Number(b.overdue) - Number(a.overdue) || (a.nextDueOn ?? '9999').localeCompare(b.nextDueOn ?? '9999'));
  }

  // ── Maintenance records ───────────────────────────────

  private recordDto(r: Prisma.MaintenanceRecordGetPayload<{ include: typeof RECORD_INCLUDE }>, names: Map<string, string>): MaintenanceRecordDto {
    return {
      id: r.id,
      motorbike: motorbikeRef(r.motorbike),
      scheduleId: r.scheduleId,
      type: r.type,
      status: r.status,
      title: r.title,
      description: r.description,
      serviceDate: dateOnly(r.serviceDate),
      odometerKm: r.odometerKm,
      mechanicName: r.mechanicName,
      mechanicPhone: r.mechanicPhone,
      garage: r.garage,
      labourCost: money(r.labourCost),
      partsCost: money(r.partsCost),
      totalCost: money(r.totalCost),
      parts: r.parts.map((p) => ({ id: p.id, name: p.name, quantity: p.quantity, unitCost: money(p.unitCost) })),
      downtimeStart: isoOrNull(r.downtimeStart),
      downtimeEnd: isoOrNull(r.downtimeEnd),
      expenseId: r.expenseId,
      recordedByName: names.get(r.recordedById) ?? null,
      createdAt: iso(r.createdAt),
    };
  }

  async records(ctx: TenantContext, q: { page: number; pageSize: number; motorbikeId?: string; q?: string }): Promise<Paginated<MaintenanceRecordDto>> {
    const where: Prisma.MaintenanceRecordWhereInput = {
      organizationId: ctx.organizationId,
      ...(q.motorbikeId ? { motorbikeId: q.motorbikeId } : {}),
      ...(q.q ? { OR: [{ title: { contains: q.q, mode: 'insensitive' } }, { motorbike: { registrationNumber: { contains: q.q.toUpperCase() } } }] } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.maintenanceRecord.findMany({ where, include: RECORD_INCLUDE, orderBy: [{ serviceDate: 'desc' }, { createdAt: 'desc' }], ...pageArgs(q) }),
      this.prisma.maintenanceRecord.count({ where }),
    ]);
    const names = await this.lookup.userNames(rows.map((r) => r.recordedById));
    return paged(rows.map((r) => this.recordDto(r, names)), total, q);
  }

  async createRecord(ctx: TenantContext, input: z.output<typeof maintenanceRecordSchema>): Promise<MaintenanceRecordDto> {
    const partsCents = input.parts.reduce((s, p) => s + toCents(p.unitCost) * p.quantity, 0);
    const totalCents = partsCents + toCents(input.labourCost);
    const id = await this.prisma.tx(async (tx) => {
      const bike = await this.bike(tx, ctx.organizationId, input.motorbikeId);
      if (input.scheduleId && !(await tx.maintenanceSchedule.findFirst({ where: { id: input.scheduleId, organizationId: ctx.organizationId, motorbikeId: bike.id } }))) {
        throw notFound('Service schedule');
      }
      const now = this.clock.now();
      let expenseId: string | null = null;
      if (totalCents > 0 && input.status !== 'CANCELLED') {
        const e = await tx.expense.create({
          data: {
            organizationId: ctx.organizationId,
            motorbikeId: bike.id,
            category: input.parts.length && toCents(input.labourCost) === 0 ? 'SPARE_PARTS' : 'MAINTENANCE',
            description: `${input.title} (${bike.registrationNumber})`,
            amount: fromCents(totalCents),
            expenseDate: toDbDate(input.serviceDate),
            recordedById: ctx.userId,
            createdAt: now,
          },
        });
        expenseId = e.id;
      }
      const r = await tx.maintenanceRecord.create({
        data: {
          organizationId: ctx.organizationId,
          motorbikeId: bike.id,
          scheduleId: input.scheduleId ?? null,
          type: input.type,
          status: input.status,
          title: input.title,
          description: input.description,
          serviceDate: toDbDate(input.serviceDate),
          odometerKm: input.odometerKm ?? null,
          mechanicName: input.mechanicName,
          mechanicPhone: input.mechanicPhone,
          garage: input.garage,
          labourCost: input.labourCost,
          partsCost: fromCents(partsCents),
          totalCost: fromCents(totalCents),
          downtimeStart: input.downtimeStart ? new Date(input.downtimeStart) : null,
          downtimeEnd: input.downtimeEnd ? new Date(input.downtimeEnd) : null,
          expenseId,
          recordedById: ctx.userId,
          createdAt: now,
          parts: { create: input.parts.map((p) => ({ name: p.name, quantity: p.quantity, unitCost: p.unitCost })) },
        },
      });
      if (input.odometerKm && (bike.odometerKm ?? 0) < input.odometerKm) {
        await tx.motorbike.update({ where: { id: bike.id }, data: { odometerKm: input.odometerKm } });
      }
      if (input.scheduleId && input.status === 'COMPLETED') {
        const s = await tx.maintenanceSchedule.findUniqueOrThrow({ where: { id: input.scheduleId } });
        await tx.maintenanceSchedule.update({
          where: { id: s.id },
          data: {
            lastServiceOn: toDbDate(input.serviceDate),
            lastServiceKm: input.odometerKm ?? s.lastServiceKm,
            ...this.nextDue({ intervalDays: s.intervalDays, intervalKm: s.intervalKm, lastServiceOn: input.serviceDate, lastServiceKm: input.odometerKm ?? s.lastServiceKm }, input.serviceDate),
          },
        });
      }
      await this.syncBikeMaintenance(tx, bike.id);
      await this.audit.record(tx, ctx, { action: 'maintenance.record', entityType: 'MaintenanceRecord', entityId: r.id, after: { ...r, motorbikeId: bike.id, amount: fromCents(totalCents) } });
      return r.id;
    });
    return this.record(ctx, id);
  }

  async updateRecord(ctx: TenantContext, id: string, input: z.output<typeof updateMaintenanceRecordSchema>): Promise<MaintenanceRecordDto> {
    await this.prisma.tx(async (tx) => {
      const before = await tx.maintenanceRecord.findFirst({ where: { id, organizationId: ctx.organizationId } });
      if (!before) throw notFound('Maintenance record');
      const after = await tx.maintenanceRecord.update({
        where: { id },
        data: {
          ...(input.status ? { status: input.status } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.downtimeEnd !== undefined ? { downtimeEnd: input.downtimeEnd ? new Date(input.downtimeEnd) : null } : {}),
          ...(input.status === 'COMPLETED' && !before.downtimeEnd && before.downtimeStart ? { downtimeEnd: this.clock.now() } : {}),
        },
      });
      if (input.status === 'CANCELLED' && before.expenseId) {
        await tx.expense.updateMany({ where: { id: before.expenseId, voidedAt: null }, data: { voidedAt: this.clock.now(), voidedById: ctx.userId, voidReason: 'Maintenance cancelled' } });
      }
      await this.syncBikeMaintenance(tx, before.motorbikeId);
      await this.audit.record(tx, ctx, { action: 'maintenance.update', entityType: 'MaintenanceRecord', entityId: id, before, after });
    });
    return this.record(ctx, id);
  }

  /** In-progress work puts the bike UNDER_MAINTENANCE; finishing it restores ACTIVE/UNASSIGNED. */
  private async syncBikeMaintenance(tx: Tx, motorbikeId: string): Promise<void> {
    const bike = await tx.motorbike.findUniqueOrThrow({ where: { id: motorbikeId } });
    const inProgress = await tx.maintenanceRecord.count({ where: { motorbikeId, status: 'IN_PROGRESS' } });
    if (inProgress > 0 && ['ACTIVE', 'UNASSIGNED', 'INACTIVE'].includes(bike.status)) {
      await tx.motorbike.update({ where: { id: motorbikeId }, data: { status: 'UNDER_MAINTENANCE' } });
    } else if (inProgress === 0 && bike.status === 'UNDER_MAINTENANCE') {
      const assigned = await tx.riderAssignment.count({ where: { motorbikeId, endsAt: null } });
      await tx.motorbike.update({ where: { id: motorbikeId }, data: { status: assigned ? 'ACTIVE' : 'UNASSIGNED' } });
    }
  }

  private async record(ctx: TenantContext, id: string): Promise<MaintenanceRecordDto> {
    const r = await this.prisma.maintenanceRecord.findFirst({ where: { id, organizationId: ctx.organizationId }, include: RECORD_INCLUDE });
    if (!r) throw notFound('Maintenance record');
    return this.recordDto(r, await this.lookup.userNames([r.recordedById]));
  }

  // ── Expenses ──────────────────────────────────────────

  async expenses(ctx: TenantContext, q: z.output<typeof expenseListQuery>): Promise<Paginated<ExpenseDto>> {
    const where: Prisma.ExpenseWhereInput = {
      organizationId: ctx.organizationId,
      ...(q.includeVoided === 'true' ? {} : { voidedAt: null }),
      ...(q.category ? { category: q.category } : {}),
      ...(q.motorbikeId ? { motorbikeId: q.motorbikeId } : {}),
      ...(q.from || q.to ? { expenseDate: { ...(q.from ? { gte: toDbDate(q.from) } : {}), ...(q.to ? { lte: toDbDate(q.to) } : {}) } } : {}),
      ...(q.q ? { description: { contains: q.q, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.expense.findMany({ where, include: { motorbike: { select: MOTORBIKE_REF_SELECT } }, orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }], ...pageArgs(q) }),
      this.prisma.expense.count({ where }),
    ]);
    const names = await this.lookup.userNames(rows.map((r) => r.recordedById));
    return paged(rows.map((e) => this.expenseDto(e, names)), total, q);
  }

  private expenseDto(e: Prisma.ExpenseGetPayload<{ include: { motorbike: { select: typeof MOTORBIKE_REF_SELECT } } }>, names: Map<string, string>): ExpenseDto {
    return {
      id: e.id,
      motorbike: motorbikeRefOrNull(e.motorbike),
      category: e.category,
      description: e.description,
      amount: money(e.amount),
      expenseDate: dateOnly(e.expenseDate),
      receiptFileId: e.receiptFileId,
      recordedByName: names.get(e.recordedById) ?? null,
      voidedAt: isoOrNull(e.voidedAt),
      voidReason: e.voidReason,
      createdAt: iso(e.createdAt),
    };
  }

  async createExpense(ctx: TenantContext, input: z.output<typeof expenseSchema>): Promise<ExpenseDto> {
    const today = this.ledger.today(ctx.timezone);
    if (input.expenseDate > today) throw new AppException('VALIDATION_FAILED', 'Expense date cannot be in the future', HttpStatus.BAD_REQUEST, { fields: { expenseDate: 'Cannot be in the future' } });
    const e = await this.prisma.tx(async (tx) => {
      if (input.motorbikeId) await this.bike(tx, ctx.organizationId, input.motorbikeId);
      if (input.receiptFileId && !(await tx.storedFile.findFirst({ where: { id: input.receiptFileId, organizationId: ctx.organizationId } }))) throw notFound('Receipt');
      const row = await tx.expense.create({
        data: {
          organizationId: ctx.organizationId,
          motorbikeId: input.motorbikeId ?? null,
          category: input.category,
          description: input.description,
          amount: input.amount,
          expenseDate: toDbDate(input.expenseDate),
          receiptFileId: input.receiptFileId ?? null,
          recordedById: ctx.userId,
          createdAt: this.clock.now(),
        },
        include: { motorbike: { select: MOTORBIKE_REF_SELECT } },
      });
      await this.audit.record(tx, ctx, { action: 'expense.create', entityType: 'Expense', entityId: row.id, after: row });
      return row;
    });
    return this.expenseDto(e, await this.lookup.userNames([ctx.userId]));
  }

  async voidExpense(ctx: TenantContext, id: string, reason: string): Promise<ExpenseDto> {
    const e = await this.prisma.tx(async (tx) => {
      const before = await tx.expense.findFirst({ where: { id, organizationId: ctx.organizationId } });
      if (!before) throw notFound('Expense');
      const moved = await tx.expense.updateMany({ where: { id, voidedAt: null }, data: { voidedAt: this.clock.now(), voidedById: ctx.userId, voidReason: reason } });
      if (moved.count !== 1) throw conflict('INVALID_TRANSITION', 'This expense is already voided');
      await this.audit.record(tx, ctx, { action: 'expense.void', entityType: 'Expense', entityId: id, before, after: { voidReason: reason, amount: money(before.amount) } });
      return tx.expense.findUniqueOrThrow({ where: { id }, include: { motorbike: { select: MOTORBIKE_REF_SELECT } } });
    });
    return this.expenseDto(e, await this.lookup.userNames([e.recordedById]));
  }

  // ── Incidents ─────────────────────────────────────────

  private incidentDto(i: Prisma.IncidentGetPayload<{ include: typeof INCIDENT_INCLUDE }>, names: Map<string, string>): IncidentDto {
    return {
      id: i.id,
      rider: i.rider ? riderRef(i.rider) : null,
      motorbike: motorbikeRefOrNull(i.motorbike),
      type: i.type,
      severity: i.severity,
      status: i.status,
      occurredAt: iso(i.occurredAt),
      location: i.location,
      description: i.description,
      actionTaken: i.actionTaken,
      costAmount: moneyOrNull(i.costAmount),
      reportedByName: names.get(i.reportedById) ?? null,
      resolvedAt: isoOrNull(i.resolvedAt),
      createdAt: iso(i.createdAt),
    };
  }

  async incidents(ctx: TenantContext, q: z.output<typeof incidentListQuery>): Promise<Paginated<IncidentDto>> {
    const where: Prisma.IncidentWhereInput = {
      organizationId: ctx.organizationId,
      ...(q.status ? { status: q.status } : {}),
      ...(q.riderId ? { riderId: q.riderId } : {}),
      ...(q.motorbikeId ? { motorbikeId: q.motorbikeId } : {}),
      ...(q.q ? { description: { contains: q.q, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.incident.findMany({ where, include: INCIDENT_INCLUDE, orderBy: { occurredAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.incident.count({ where }),
    ]);
    const names = await this.lookup.userNames(rows.map((r) => r.reportedById));
    return paged(rows.map((i) => this.incidentDto(i, names)), total, q);
  }

  async createIncident(ctx: TenantContext, input: z.output<typeof incidentSchema>): Promise<IncidentDto> {
    const i = await this.prisma.tx(async (tx) => {
      if (input.riderId && !(await tx.rider.findFirst({ where: { id: input.riderId, organizationId: ctx.organizationId } }))) throw notFound('Rider');
      if (input.motorbikeId) await this.bike(tx, ctx.organizationId, input.motorbikeId);
      const row = await tx.incident.create({
        data: {
          organizationId: ctx.organizationId,
          riderId: input.riderId ?? null,
          motorbikeId: input.motorbikeId ?? null,
          type: input.type,
          severity: input.severity,
          occurredAt: new Date(input.occurredAt),
          location: input.location,
          description: input.description,
          actionTaken: input.actionTaken,
          costAmount: input.costAmount ?? null,
          reportedById: ctx.userId,
          createdAt: this.clock.now(),
        },
        include: INCIDENT_INCLUDE,
      });
      await this.audit.record(tx, ctx, { action: 'incident.create', entityType: 'Incident', entityId: row.id, after: { ...row, riderId: row.riderId } });
      return row;
    });
    const others = (await this.notifications.managersOf(ctx.organizationId)).filter((u) => u !== ctx.userId);
    await this.notifications.notify({
      organizationId: ctx.organizationId,
      userIds: others,
      type: 'INCIDENT_REPORTED',
      title: `Incident: ${i.type.toLowerCase().replace('_', ' ')}`,
      body: `${i.rider?.fullName ?? i.motorbike?.registrationNumber ?? 'Fleet'}: ${i.description.slice(0, 200)}`,
      entityType: 'Incident',
      entityId: i.id,
    });
    return this.incidentDto(i, await this.lookup.userNames([ctx.userId]));
  }

  async updateIncident(ctx: TenantContext, id: string, input: z.output<typeof updateIncidentSchema>): Promise<IncidentDto> {
    const i = await this.prisma.tx(async (tx) => {
      const before = await tx.incident.findFirst({ where: { id, organizationId: ctx.organizationId } });
      if (!before) throw notFound('Incident');
      const resolving = input.status === 'RESOLVED' && before.status !== 'RESOLVED';
      const after = await tx.incident.update({
        where: { id },
        data: {
          ...input,
          ...(resolving ? { resolvedAt: this.clock.now(), resolvedById: ctx.userId } : {}),
          ...(input.status && input.status !== 'RESOLVED' ? { resolvedAt: null, resolvedById: null } : {}),
        },
        include: INCIDENT_INCLUDE,
      });
      await this.audit.record(tx, ctx, { action: 'incident.update', entityType: 'Incident', entityId: id, before, after: { ...after, riderId: after.riderId } });
      return after;
    });
    return this.incidentDto(i, await this.lookup.userNames([i.reportedById]));
  }
}
