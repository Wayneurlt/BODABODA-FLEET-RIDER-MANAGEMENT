import { HttpStatus, Injectable } from '@nestjs/common';
import type { Prisma } from '@endeshapay/database';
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
  type OptionalFeature,
  type Paginated,
} from '@endeshapay/shared';
import type { z } from 'zod';
import type {
  expenseListQuery,
  expenseSchema,
  incidentListQuery,
  incidentSchema,
  maintenanceRecordSchema,
  maintenanceScheduleSchema,
  riderIncidentSchema,
  riderMaintenanceSchema,
  riderReportListQuery,
  updateIncidentSchema,
  updateMaintenanceRecordSchema,
} from '@endeshapay/validation';
import { AppException, conflict, fieldError, forbidden, notFound } from '../../common/errors';
import type { RiderContext, TenantContext } from '../../common/context';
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
import { FilesService } from '../../services/files.service';
import { LedgerService } from '../../services/ledger.service';
import { LookupService } from '../../services/lookup.service';
import { attachmentDto } from '../../services/mappers';
import { NotificationService } from '../../services/notification.service';

const KM_WARNING = 300;

const RECORD_INCLUDE = {
  motorbike: { select: MOTORBIKE_REF_SELECT },
  parts: true,
  reportedByRider: { select: RIDER_REF_SELECT },
  attachments: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.MaintenanceRecordInclude;
const SCHEDULE_INCLUDE = { motorbike: { select: { ...MOTORBIKE_REF_SELECT, odometerKm: true } } } satisfies Prisma.MaintenanceScheduleInclude;
const INCIDENT_INCLUDE = {
  rider: { select: RIDER_REF_SELECT },
  motorbike: { select: MOTORBIKE_REF_SELECT },
  attachments: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.IncidentInclude;
/** A rider may say when something happened up to this far ahead of the server clock (phone clocks drift). */
const CLOCK_SKEW_MS = 10 * 60_000;

type FileNames = Map<string, { originalName: string; mimeType: string }>;

@Injectable()
export class FleetOpsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
    private readonly ledger: LedgerService,
    private readonly lookup: LookupService,
    private readonly notifications: NotificationService,
    private readonly files: FilesService,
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

  private recordDto(r: Prisma.MaintenanceRecordGetPayload<{ include: typeof RECORD_INCLUDE }>, names: Map<string, string>, files: FileNames): MaintenanceRecordDto {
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
      reportedByRider: r.reportedByRider ? riderRef(r.reportedByRider) : null,
      attachments: r.attachments.map((a) => attachmentDto(a, files)),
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
    return paged(await this.recordDtos(rows), total, q);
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
    return (await this.recordDtos([r]))[0];
  }

  private async recordDtos(rows: Prisma.MaintenanceRecordGetPayload<{ include: typeof RECORD_INCLUDE }>[]): Promise<MaintenanceRecordDto[]> {
    const [names, files] = await Promise.all([
      this.lookup.userNames(rows.map((r) => r.recordedById)),
      this.lookup.files(rows.flatMap((r) => r.attachments.map((a) => a.fileId))),
    ]);
    return rows.map((r) => this.recordDto(r, names, files));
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

  private incidentDto(i: Prisma.IncidentGetPayload<{ include: typeof INCIDENT_INCLUDE }>, names: Map<string, string>, files: FileNames, reporterIsRider: Set<string>): IncidentDto {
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
      reportedByRider: reporterIsRider.has(i.id),
      resolvedAt: isoOrNull(i.resolvedAt),
      attachments: i.attachments.map((a) => attachmentDto(a, files)),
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
    return paged(await this.incidentDtos(rows), total, q);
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
    return (await this.incidentDtos([i]))[0];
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
    return (await this.incidentDtos([i]))[0];
  }

  private async incidentDtos(rows: Prisma.IncidentGetPayload<{ include: typeof INCIDENT_INCLUDE }>[]): Promise<IncidentDto[]> {
    const [names, files, riderUsers] = await Promise.all([
      this.lookup.userNames(rows.map((r) => r.reportedById)),
      this.lookup.files(rows.flatMap((r) => r.attachments.map((a) => a.fileId))),
      // Reported by the rider named on it: their user account is the reporter.
      this.prisma.rider.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.riderId).filter((x): x is string => !!x))] } }, select: { id: true, userId: true } }),
    ]);
    const userOf = new Map(riderUsers.map((r) => [r.id, r.userId]));
    const byRider = new Set(rows.filter((r) => r.riderId && userOf.get(r.riderId) === r.reportedById).map((r) => r.id));
    return rows.map((i) => this.incidentDto(i, names, files, byRider));
  }

  // ── Rider reports (Rider app) ─────────────────────────
  // The rider, their bike and the reporter always come from the session.

  /** Refuse when the owner has switched this section off. */
  private async assertFeatureOn(organizationId: string, feature: OptionalFeature): Promise<void> {
    const s = await this.prisma.organizationSettings.findUnique({ where: { organizationId }, select: { hiddenFeatures: true } });
    if (s?.hiddenFeatures.includes(feature)) throw forbidden('Your boss has switched this off');
  }

  private async currentBike(riderId: string) {
    const a = await this.prisma.riderAssignment.findFirst({ where: { riderId, endsAt: null }, select: { motorbikeId: true } });
    return a?.motorbikeId ?? null;
  }

  private async attachEvidence(tx: Tx, organizationId: string, fileIds: string[], parent: { incidentId: string } | { maintenanceRecordId: string }): Promise<void> {
    if (!fileIds.length) return;
    const now = this.clock.now();
    await tx.requestAttachment.createMany({ data: [...new Set(fileIds)].map((fileId) => ({ organizationId, fileId, ...parent, createdAt: now })) });
  }

  async riderIncidents(ctx: RiderContext, q: z.output<typeof riderReportListQuery>): Promise<Paginated<IncidentDto>> {
    const where: Prisma.IncidentWhereInput = { organizationId: ctx.organizationId, riderId: ctx.riderId };
    const [rows, total] = await Promise.all([
      this.prisma.incident.findMany({ where, include: INCIDENT_INCLUDE, orderBy: { occurredAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.incident.count({ where }),
    ]);
    return paged(await this.incidentDtos(rows), total, q);
  }

  async reportIncident(ctx: RiderContext, input: z.output<typeof riderIncidentSchema>): Promise<IncidentDto> {
    await this.assertFeatureOn(ctx.organizationId, 'incidents');
    if (new Date(input.occurredAt).getTime() > this.clock.now().getTime() + CLOCK_SKEW_MS) throw fieldError('occurredAt', 'Cannot be in the future');
    await this.files.assertOwned(ctx.organizationId, input.attachmentFileIds, ctx.userId);
    const motorbikeId = await this.currentBike(ctx.riderId);
    const row = await this.prisma.tx(async (tx) => {
      const i = await tx.incident.create({
        data: {
          organizationId: ctx.organizationId,
          riderId: ctx.riderId,
          motorbikeId,
          type: input.type,
          severity: input.severity,
          occurredAt: new Date(input.occurredAt),
          location: input.location,
          description: input.description,
          costAmount: input.costAmount ?? null,
          reportedById: ctx.userId,
          createdAt: this.clock.now(),
        },
      });
      await this.attachEvidence(tx, ctx.organizationId, input.attachmentFileIds, { incidentId: i.id });
      await this.audit.record(tx, ctx, { action: 'incident.create', entityType: 'Incident', entityId: i.id, after: { ...i, photos: input.attachmentFileIds.length } });
      return tx.incident.findUniqueOrThrow({ where: { id: i.id }, include: INCIDENT_INCLUDE });
    });
    const photos = input.attachmentFileIds.length ? ` (${input.attachmentFileIds.length} photo${input.attachmentFileIds.length > 1 ? 's' : ''})` : '';
    await this.notifications.notify({
      organizationId: ctx.organizationId,
      userIds: await this.notifications.managersOf(ctx.organizationId),
      type: 'INCIDENT_REPORTED',
      title: `${row.rider?.fullName ?? 'A rider'} reported: ${row.type.toLowerCase().replace('_', ' ')}`,
      body: `${row.motorbike ? `${row.motorbike.registrationNumber}: ` : ''}${row.description.slice(0, 200)}${photos}`,
      entityType: 'Incident',
      entityId: row.id,
    });
    return (await this.incidentDtos([row]))[0];
  }

  async riderMaintenance(ctx: RiderContext, q: z.output<typeof riderReportListQuery>): Promise<Paginated<MaintenanceRecordDto>> {
    const where: Prisma.MaintenanceRecordWhereInput = { organizationId: ctx.organizationId, reportedByRiderId: ctx.riderId };
    const [rows, total] = await Promise.all([
      this.prisma.maintenanceRecord.findMany({ where, include: RECORD_INCLUDE, orderBy: [{ serviceDate: 'desc' }, { createdAt: 'desc' }], ...pageArgs(q) }),
      this.prisma.maintenanceRecord.count({ where }),
    ]);
    return paged(await this.recordDtos(rows), total, q);
  }

  /** Logged against the rider's current bike. What they paid is noted on the record, not booked as an expense. */
  async reportMaintenance(ctx: RiderContext, input: z.output<typeof riderMaintenanceSchema>): Promise<MaintenanceRecordDto> {
    await this.assertFeatureOn(ctx.organizationId, 'maintenance');
    const today = this.ledger.today(ctx.timezone);
    if (input.status === 'COMPLETED' && input.serviceDate > today) throw fieldError('serviceDate', 'Cannot be in the future');
    const motorbikeId = await this.currentBike(ctx.riderId);
    if (!motorbikeId) throw new AppException('VALIDATION_FAILED', 'You have no bike assigned, so there is nothing to log it against', HttpStatus.BAD_REQUEST);
    await this.files.assertOwned(ctx.organizationId, input.attachmentFileIds, ctx.userId);
    const paid = input.amountPaid ?? '0.00';
    const r = await this.prisma.tx(async (tx) => {
      const rec = await tx.maintenanceRecord.create({
        data: {
          organizationId: ctx.organizationId,
          motorbikeId,
          type: input.type,
          status: input.status,
          title: input.title,
          description: input.description,
          serviceDate: toDbDate(input.serviceDate),
          odometerKm: input.odometerKm ?? null,
          garage: input.garage,
          labourCost: paid,
          partsCost: '0.00',
          totalCost: paid,
          recordedById: ctx.userId,
          reportedByRiderId: ctx.riderId,
          createdAt: this.clock.now(),
        },
      });
      await this.attachEvidence(tx, ctx.organizationId, input.attachmentFileIds, { maintenanceRecordId: rec.id });
      await this.audit.record(tx, ctx, { action: 'maintenance.rider_report', entityType: 'MaintenanceRecord', entityId: rec.id, after: { ...rec, photos: input.attachmentFileIds.length } });
      return tx.maintenanceRecord.findUniqueOrThrow({ where: { id: rec.id }, include: RECORD_INCLUDE });
    });
    const cost = toCents(paid) > 0 ? ` · paid ${paid}` : '';
    await this.notifications.notify({
      organizationId: ctx.organizationId,
      userIds: await this.notifications.managersOf(ctx.organizationId),
      type: 'MAINTENANCE_REPORTED',
      title: `${r.reportedByRider?.fullName ?? 'A rider'} ${input.status === 'COMPLETED' ? 'logged' : 'says the bike needs'}: ${r.title}`,
      body: `${r.motorbike.registrationNumber}${cost}${input.attachmentFileIds.length ? ` · ${input.attachmentFileIds.length} photo(s)` : ''}`,
      entityType: 'MaintenanceRecord',
      entityId: r.id,
    });
    return (await this.recordDtos([r]))[0];
  }

  /** Owner accepts what a rider says they paid: it becomes an expense, once. */
  async addRecordToExpenses(ctx: TenantContext, id: string): Promise<MaintenanceRecordDto> {
    await this.prisma.tx(async (tx) => {
      const r = await tx.maintenanceRecord.findFirst({ where: { id, organizationId: ctx.organizationId }, include: { motorbike: true } });
      if (!r) throw notFound('Maintenance record');
      if (r.expenseId) throw conflict('INVALID_TRANSITION', 'This cost is already in expenses');
      if (r.status === 'CANCELLED') throw conflict('INVALID_TRANSITION', 'This record is cancelled');
      if (toCents(money(r.totalCost)) <= 0) throw conflict('INVALID_TRANSITION', 'There is no cost to add');
      const e = await tx.expense.create({
        data: {
          organizationId: ctx.organizationId,
          motorbikeId: r.motorbikeId,
          category: 'MAINTENANCE',
          description: `${r.title} (${r.motorbike.registrationNumber})`,
          amount: r.totalCost,
          expenseDate: r.serviceDate,
          recordedById: ctx.userId,
          createdAt: this.clock.now(),
        },
      });
      // The guard on expenseId makes a double click (two requests at once) add it only once.
      const moved = await tx.maintenanceRecord.updateMany({ where: { id, expenseId: null }, data: { expenseId: e.id } });
      if (moved.count !== 1) throw conflict('INVALID_TRANSITION', 'This cost is already in expenses');
      await this.audit.record(tx, ctx, { action: 'maintenance.add_expense', entityType: 'MaintenanceRecord', entityId: id, after: { expenseId: e.id, amount: money(r.totalCost) } });
    });
    return this.record(ctx, id);
  }
}
