import { HttpStatus, Injectable } from '@nestjs/common';
import type { Prisma } from '@bodamanager/database';
import {
  addDays,
  dateToDateOnly,
  dayOfWeek,
  eachDay,
  hasPermission,
  maxDate,
  minDate,
  type DateOnly,
  type LeaveRequestDto,
  type Paginated,
  type SickOffDto,
} from '@bodamanager/shared';
import type { z } from 'zod';
import type { applyLeaveSchema, leaveListQuery, reportSickOffSchema, sickOffListQuery } from '@bodamanager/validation';
import { AppException, conflict, fieldError, notFound } from '../../common/errors';
import type { ActorContext, RiderContext, TenantContext } from '../../common/context';
import { pageArgs, paged, toDbDate } from '../../common/format';
import { ClockService, PrismaService, type Tx } from '../../common/prisma.service';
import { AuditService } from '../../services/audit.service';
import { FilesService } from '../../services/files.service';
import { LedgerService, sickOffRange } from '../../services/ledger.service';
import { LookupService } from '../../services/lookup.service';
import { LEAVE_INCLUDE, leaveDto, SICKOFF_INCLUDE, sickOffDto } from '../../services/mappers';
import { NotificationService } from '../../services/notification.service';
import { AttendanceService } from '../attendance/attendance.service';

@Injectable()
export class LeaveService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
    private readonly ledger: LedgerService,
    private readonly lookup: LookupService,
    private readonly notifications: NotificationService,
    private readonly files: FilesService,
    private readonly attendance: AttendanceService,
  ) {}

  // ── Reads ───────────────────────────────────────────────

  async listLeave(ctx: TenantContext | RiderContext, q: z.output<typeof leaveListQuery>): Promise<Paginated<LeaveRequestDto>> {
    const riderId = ctx.kind === 'rider' ? ctx.riderId : q.riderId;
    const where: Prisma.LeaveRequestWhereInput = {
      organizationId: ctx.organizationId,
      ...(riderId ? { riderId } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.q ? { rider: { fullName: { contains: q.q, mode: 'insensitive' } } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.leaveRequest.findMany({ where, include: LEAVE_INCLUDE, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.leaveRequest.count({ where }),
    ]);
    return paged(await this.leaveDtos(rows), total, q);
  }

  private async leaveDtos(rows: Prisma.LeaveRequestGetPayload<{ include: typeof LEAVE_INCLUDE }>[]): Promise<LeaveRequestDto[]> {
    const [names, files] = await Promise.all([
      this.lookup.userNames(rows.map((r) => r.decidedById)),
      this.lookup.files(rows.flatMap((r) => r.attachments.map((a) => a.fileId))),
    ]);
    return rows.map((r) => leaveDto(r, names, files));
  }

  async listSickOffs(ctx: TenantContext | RiderContext, q: z.output<typeof sickOffListQuery>): Promise<Paginated<SickOffDto>> {
    const riderId = ctx.kind === 'rider' ? ctx.riderId : q.riderId;
    const where: Prisma.SickOffRequestWhereInput = {
      organizationId: ctx.organizationId,
      ...(riderId ? { riderId } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.q ? { rider: { fullName: { contains: q.q, mode: 'insensitive' } } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.sickOffRequest.findMany({ where, include: SICKOFF_INCLUDE, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.sickOffRequest.count({ where }),
    ]);
    return paged(await this.sickDtos(ctx, rows), total, q);
  }

  private async sickDtos(ctx: TenantContext | RiderContext, rows: Prisma.SickOffRequestGetPayload<{ include: typeof SICKOFF_INCLUDE }>[]): Promise<SickOffDto[]> {
    const canSee = ctx.kind === 'rider' || hasPermission(ctx.role, 'medical.read');
    const [names, files] = await Promise.all([
      this.lookup.userNames(rows.map((r) => r.decidedById)),
      this.lookup.files(canSee ? rows.flatMap((r) => r.attachments.map((a) => a.fileId)) : []),
    ]);
    return rows.map((r) => sickOffDto(r, names, files, canSee));
  }

  private async getLeave(organizationId: string, id: string, riderId?: string) {
    const r = await this.prisma.leaveRequest.findFirst({ where: { id, organizationId, ...(riderId ? { riderId } : {}) }, include: LEAVE_INCLUDE });
    if (!r) throw notFound('Leave request');
    return r;
  }

  private async getSick(organizationId: string, id: string, riderId?: string) {
    const r = await this.prisma.sickOffRequest.findFirst({ where: { id, organizationId, ...(riderId ? { riderId } : {}) }, include: SICKOFF_INCLUDE });
    if (!r) throw notFound('Sick-off request');
    return r;
  }

  // ── Shared checks ───────────────────────────────────────

  private assertCanAct(ctx: RiderContext): void {
    if (ctx.riderStatus === 'TERMINATED') {
      throw new AppException('RIDER_NOT_ELIGIBLE', 'Your account is closed. You can still view your history.', HttpStatus.FORBIDDEN);
    }
  }

  /** Rule H2: no overlapping pending/approved leave or sick-off. */
  private async assertNoOverlap(tx: Tx, riderId: string, start: DateOnly, end: DateOnly, except?: { leaveId?: string; sickId?: string }): Promise<void> {
    const leave = await tx.leaveRequest.findFirst({
      where: {
        riderId,
        status: { in: ['PENDING', 'APPROVED'] },
        startDate: { lte: toDbDate(end) },
        endDate: { gte: toDbDate(start) },
        ...(except?.leaveId ? { id: { not: except.leaveId } } : {}),
      },
    });
    if (leave) throw conflict('OVERLAPPING_REQUEST', `You already have leave from ${dateToDateOnly(leave.startDate)} to ${dateToDateOnly(leave.endDate)}`);
    const sick = await tx.sickOffRequest.findMany({
      where: { riderId, status: { in: ['PENDING', 'CLARIFICATION_REQUESTED', 'APPROVED'] }, startDate: { lte: toDbDate(end) }, ...(except?.sickId ? { id: { not: except.sickId } } : {}) },
    });
    for (const s of sick) {
      const [ss, se] = sickOffRange(s);
      if (ss <= end && se >= start) throw conflict('OVERLAPPING_REQUEST', `You already have a sick-off from ${ss} to ${se}`);
    }
  }

  /** Rule H1: inclusive days, excluding scheduled rest days. */
  private async workingDays(riderId: string, start: DateOnly, end: DateOnly): Promise<number> {
    const schedule = await this.prisma.remittanceSchedule.findFirst({ where: { riderId, effectiveTo: null } });
    const rest = schedule?.frequency === 'DAILY' ? schedule.restDays : [];
    return eachDay(start, end).filter((d) => !rest.includes(dayOfWeek(d))).length;
  }

  private async attach(tx: Tx, organizationId: string, fileIds: string[], parent: { leaveRequestId?: string; sickOffRequestId?: string }): Promise<void> {
    if (!fileIds.length) return;
    await tx.requestAttachment.createMany({ data: fileIds.map((fileId) => ({ organizationId, fileId, ...parent, createdAt: this.clock.now() })) });
    if (parent.sickOffRequestId) await tx.storedFile.updateMany({ where: { id: { in: fileIds } }, data: { sensitivity: 'MEDICAL' } });
  }

  private async notifyManagers(organizationId: string, type: string, title: string, body: string, entityType: string, entityId: string): Promise<void> {
    await this.notifications.notify({ organizationId, userIds: await this.notifications.managersOf(organizationId), type, title, body, entityType, entityId });
  }

  private async notifyRider(riderId: string, organizationId: string, type: string, title: string, body: string, entityType: string, entityId: string): Promise<void> {
    const userId = await this.notifications.riderUserId(riderId);
    if (userId) await this.notifications.notify({ organizationId, userIds: [userId], type, title, body, entityType, entityId });
  }

  private async settingsOf(tx: Tx, organizationId: string) {
    return (await tx.organizationSettings.findUnique({ where: { organizationId } })) ?? { waiveOnApprovedLeave: true, waiveOnApprovedSickOff: true };
  }

  /** Bring rider status in line with today (ON_LEAVE / SICK_OFF / ACTIVE). Rule H3/H4. */
  async syncRiderStatus(db: Tx | PrismaService, ctx: ActorContext, organizationId: string, riderId: string, timezone: string): Promise<void> {
    const rider = await db.rider.findFirst({ where: { id: riderId, organizationId } });
    if (!rider || !['ACTIVE', 'ON_LEAVE', 'SICK_OFF'].includes(rider.status)) return;
    const today = toDbDate(this.ledger.today(timezone));
    const onLeave = await db.leaveRequest.count({ where: { riderId, status: 'APPROVED', startDate: { lte: today }, endDate: { gte: today } } });
    const sick = await db.sickOffRequest.count({ where: { riderId, status: 'APPROVED', startDate: { lte: today } } });
    const target = sick ? 'SICK_OFF' : onLeave ? 'ON_LEAVE' : 'ACTIVE';
    if (target !== rider.status) {
      await db.rider.update({ where: { id: riderId }, data: { status: target } });
      await this.audit.record(db, ctx, { action: 'rider.status', entityType: 'Rider', entityId: riderId, before: { status: rider.status }, after: { status: target, reason: 'Leave / sick-off schedule' } });
    }
  }

  // ── Leave: rider ────────────────────────────────────────

  async applyLeave(ctx: RiderContext, input: z.output<typeof applyLeaveSchema>): Promise<LeaveRequestDto> {
    this.assertCanAct(ctx);
    const type = await this.prisma.leaveType.findFirst({ where: { id: input.leaveTypeId, organizationId: ctx.organizationId, isActive: true } });
    if (!type) throw fieldError('leaveTypeId', 'Choose a leave type');
    if (type.requiresDocument && !input.attachmentFileIds.length) throw fieldError('attachmentFileIds', `${type.name} needs a supporting document`);
    await this.files.assertOwned(ctx.organizationId, input.attachmentFileIds, ctx.userId);
    const days = await this.workingDays(ctx.riderId, input.startDate, input.endDate);
    if (days === 0) throw fieldError('endDate', 'These dates are all rest days');
    if (type.maxDaysPerYear) {
      const year = input.startDate.slice(0, 4);
      const used = await this.prisma.leaveRequest.aggregate({
        where: { riderId: ctx.riderId, leaveTypeId: type.id, status: { in: ['APPROVED', 'PENDING'] }, startDate: { gte: toDbDate(`${year}-01-01`), lte: toDbDate(`${year}-12-31`) } },
        _sum: { days: true },
      });
      const left = type.maxDaysPerYear - (used._sum.days ?? 0);
      if (days > left) throw fieldError('endDate', `You have ${Math.max(0, left)} day(s) of ${type.name.toLowerCase()} left this year`);
    }
    const id = await this.prisma.tx(async (tx) => {
      await this.ledger.lockRider(tx, ctx.riderId);
      await this.assertNoOverlap(tx, ctx.riderId, input.startDate, input.endDate);
      const now = this.clock.now();
      const l = await tx.leaveRequest.create({
        data: {
          organizationId: ctx.organizationId,
          riderId: ctx.riderId,
          leaveTypeId: type.id,
          startDate: toDbDate(input.startDate),
          endDate: toDbDate(input.endDate),
          days,
          reason: input.reason,
          createdAt: now,
        },
      });
      await this.attach(tx, ctx.organizationId, input.attachmentFileIds, { leaveRequestId: l.id });
      await this.audit.record(tx, ctx, { action: 'leave.apply', entityType: 'LeaveRequest', entityId: l.id, after: { ...l, riderId: ctx.riderId } });
      return l.id;
    });
    const rider = await this.prisma.rider.findUniqueOrThrow({ where: { id: ctx.riderId }, select: { fullName: true } });
    await this.notifyManagers(ctx.organizationId, 'LEAVE_REQUESTED', 'Leave request', `${rider.fullName} asked for ${type.name.toLowerCase()} from ${input.startDate} to ${input.endDate} (${days} day${days === 1 ? '' : 's'}).`, 'LeaveRequest', id);
    return (await this.leaveDtos([await this.getLeave(ctx.organizationId, id)]))[0]!;
  }

  async cancelLeave(ctx: RiderContext, id: string): Promise<LeaveRequestDto> {
    await this.getLeave(ctx.organizationId, id, ctx.riderId);
    await this.prisma.tx(async (tx) => {
      const moved = await tx.leaveRequest.updateMany({ where: { id, riderId: ctx.riderId, status: 'PENDING' }, data: { status: 'CANCELLED' } });
      if (moved.count !== 1) throw conflict('INVALID_TRANSITION', 'Only pending requests can be cancelled');
      await this.audit.record(tx, ctx, { action: 'leave.cancel', entityType: 'LeaveRequest', entityId: id, after: { riderId: ctx.riderId, status: 'CANCELLED' } });
    });
    return (await this.leaveDtos([await this.getLeave(ctx.organizationId, id)]))[0]!;
  }

  // ── Leave: owner ────────────────────────────────────────

  async approveLeave(ctx: TenantContext, id: string, note?: string | null): Promise<LeaveRequestDto> {
    const l = await this.getLeave(ctx.organizationId, id);
    await this.ledger.ensureObligations(ctx.organizationId, { riderId: l.riderId, timezone: ctx.timezone });
    await this.prisma.tx(async (tx) => {
      await this.ledger.lockRider(tx, l.riderId);
      const moved = await tx.leaveRequest.updateMany({
        where: { id, organizationId: ctx.organizationId, status: 'PENDING' },
        data: { status: 'APPROVED', decidedById: ctx.userId, decidedAt: this.clock.now(), decisionNote: note ?? null },
      });
      if (moved.count !== 1) throw conflict('INVALID_TRANSITION', `This request is already ${l.status.toLowerCase()}`);
      const start = dateToDateOnly(l.startDate);
      const end = dateToDateOnly(l.endDate);
      const schedule = await tx.remittanceSchedule.findFirst({ where: { riderId: l.riderId, effectiveTo: null } });
      const rest = schedule?.frequency === 'DAILY' ? schedule.restDays : [];
      for (const d of eachDay(start, end)) {
        if (!rest.includes(dayOfWeek(d))) await this.attendance.write(tx, ctx, l.riderId, d, 'APPROVED_LEAVE', 'LEAVE', `${l.leaveType.name}`);
      }
      const leaveType = await tx.leaveType.findUniqueOrThrow({ where: { id: l.leaveTypeId } });
      const settings = await this.settingsOf(tx, ctx.organizationId);
      if (leaveType.waivesRemittance && settings.waiveOnApprovedLeave) {
        await this.ledger.waiveRange(tx, ctx, ctx.organizationId, l.riderId, start, end, `Approved ${leaveType.name.toLowerCase()} ${start} → ${end}`);
      }
      await this.syncRiderStatus(tx, ctx, ctx.organizationId, l.riderId, ctx.timezone);
      await this.audit.record(tx, ctx, { action: 'leave.approve', entityType: 'LeaveRequest', entityId: id, before: { status: 'PENDING' }, after: { status: 'APPROVED', riderId: l.riderId, note: note ?? null } });
    });
    await this.notifyRider(l.riderId, ctx.organizationId, 'LEAVE_APPROVED', 'Leave approved', `Your ${l.leaveType.name.toLowerCase()} from ${dateToDateOnly(l.startDate)} to ${dateToDateOnly(l.endDate)} was approved.${note ? ` ${note}` : ''}`, 'LeaveRequest', id);
    return (await this.leaveDtos([await this.getLeave(ctx.organizationId, id)]))[0]!;
  }

  async rejectLeave(ctx: TenantContext, id: string, reason: string): Promise<LeaveRequestDto> {
    const l = await this.getLeave(ctx.organizationId, id);
    await this.prisma.tx(async (tx) => {
      const moved = await tx.leaveRequest.updateMany({
        where: { id, organizationId: ctx.organizationId, status: 'PENDING' },
        data: { status: 'REJECTED', decidedById: ctx.userId, decidedAt: this.clock.now(), decisionNote: reason },
      });
      if (moved.count !== 1) throw conflict('INVALID_TRANSITION', `This request is already ${l.status.toLowerCase()}`);
      await this.audit.record(tx, ctx, { action: 'leave.reject', entityType: 'LeaveRequest', entityId: id, before: { status: 'PENDING' }, after: { status: 'REJECTED', riderId: l.riderId, reason } });
    });
    await this.notifyRider(l.riderId, ctx.organizationId, 'LEAVE_REJECTED', 'Leave not approved', `Your leave request was not approved. Reason: ${reason}`, 'LeaveRequest', id);
    return (await this.leaveDtos([await this.getLeave(ctx.organizationId, id)]))[0]!;
  }

  // ── Sick-off: rider ─────────────────────────────────────

  async reportSickOff(ctx: RiderContext, input: z.output<typeof reportSickOffSchema>): Promise<SickOffDto> {
    this.assertCanAct(ctx);
    const today = this.ledger.today(ctx.timezone);
    if (input.startDate > addDays(today, 7)) throw fieldError('startDate', 'Report sickness when it starts (up to a week ahead)');
    await this.files.assertOwned(ctx.organizationId, input.attachmentFileIds, ctx.userId);
    const end = maxDate(input.startDate, addDays(input.expectedReturnDate, -1));
    const id = await this.prisma.tx(async (tx) => {
      await this.ledger.lockRider(tx, ctx.riderId);
      await this.assertNoOverlap(tx, ctx.riderId, input.startDate, end);
      const s = await tx.sickOffRequest.create({
        data: {
          organizationId: ctx.organizationId,
          riderId: ctx.riderId,
          startDate: toDbDate(input.startDate),
          expectedReturnDate: toDbDate(input.expectedReturnDate),
          description: input.description,
          createdAt: this.clock.now(),
        },
      });
      await this.attach(tx, ctx.organizationId, input.attachmentFileIds, { sickOffRequestId: s.id });
      await this.audit.record(tx, ctx, { action: 'sickoff.report', entityType: 'SickOffRequest', entityId: s.id, after: { riderId: ctx.riderId, startDate: input.startDate, expectedReturnDate: input.expectedReturnDate } });
      return s.id;
    });
    const rider = await this.prisma.rider.findUniqueOrThrow({ where: { id: ctx.riderId }, select: { fullName: true } });
    await this.notifyManagers(ctx.organizationId, 'SICKOFF_REPORTED', 'Sick-off reported', `${rider.fullName} reported sick from ${input.startDate}, expecting to return ${input.expectedReturnDate}.`, 'SickOffRequest', id);
    return (await this.sickDtos(ctx, [await this.getSick(ctx.organizationId, id)]))[0]!;
  }

  async respondSickOff(ctx: RiderContext, id: string, note: string, fileIds: string[]): Promise<SickOffDto> {
    const s = await this.getSick(ctx.organizationId, id, ctx.riderId);
    await this.files.assertOwned(ctx.organizationId, fileIds, ctx.userId);
    await this.prisma.tx(async (tx) => {
      const moved = await tx.sickOffRequest.updateMany({
        where: { id, riderId: ctx.riderId, status: 'CLARIFICATION_REQUESTED' },
        data: { status: 'PENDING', description: [s.description, `Rider response: ${note}`].filter(Boolean).join('\n\n') },
      });
      if (moved.count !== 1) throw conflict('INVALID_TRANSITION', 'There is no question to answer on this request');
      await this.attach(tx, ctx.organizationId, fileIds, { sickOffRequestId: id });
      await this.audit.record(tx, ctx, { action: 'sickoff.respond', entityType: 'SickOffRequest', entityId: id, after: { riderId: ctx.riderId, note } });
    });
    await this.notifyManagers(ctx.organizationId, 'SICKOFF_RESPONDED', 'Sick-off: rider replied', `${s.rider.fullName} answered your question: “${note}”`, 'SickOffRequest', id);
    return (await this.sickDtos(ctx, [await this.getSick(ctx.organizationId, id)]))[0]!;
  }

  async cancelSickOff(ctx: RiderContext, id: string): Promise<SickOffDto> {
    await this.getSick(ctx.organizationId, id, ctx.riderId);
    await this.prisma.tx(async (tx) => {
      const moved = await tx.sickOffRequest.updateMany({ where: { id, riderId: ctx.riderId, status: { in: ['PENDING', 'CLARIFICATION_REQUESTED'] } }, data: { status: 'CANCELLED' } });
      if (moved.count !== 1) throw conflict('INVALID_TRANSITION', 'Only pending requests can be cancelled');
      await this.audit.record(tx, ctx, { action: 'sickoff.cancel', entityType: 'SickOffRequest', entityId: id, after: { riderId: ctx.riderId } });
    });
    return (await this.sickDtos(ctx, [await this.getSick(ctx.organizationId, id)]))[0]!;
  }

  // ── Sick-off: owner ─────────────────────────────────────

  async approveSickOff(ctx: TenantContext, id: string, note?: string | null): Promise<SickOffDto> {
    const s = await this.getSick(ctx.organizationId, id);
    await this.ledger.ensureObligations(ctx.organizationId, { riderId: s.riderId, timezone: ctx.timezone });
    await this.prisma.tx(async (tx) => {
      await this.ledger.lockRider(tx, s.riderId);
      const moved = await tx.sickOffRequest.updateMany({
        where: { id, organizationId: ctx.organizationId, status: { in: ['PENDING', 'CLARIFICATION_REQUESTED'] } },
        data: { status: 'APPROVED', decidedById: ctx.userId, decidedAt: this.clock.now(), decisionNote: note ?? null },
      });
      if (moved.count !== 1) throw conflict('INVALID_TRANSITION', `This request is already ${s.status.toLowerCase().replace('_', ' ')}`);
      const [start, end] = sickOffRange({ ...s, status: 'APPROVED' });
      for (const d of eachDay(start, end)) await this.attendance.write(tx, ctx, s.riderId, d, 'SICK_OFF', 'SICK_OFF', 'Approved sick-off');
      const settings = await this.settingsOf(tx, ctx.organizationId);
      if (settings.waiveOnApprovedSickOff) await this.ledger.waiveRange(tx, ctx, ctx.organizationId, s.riderId, start, end, `Approved sick-off ${start} → ${end}`);
      await this.syncRiderStatus(tx, ctx, ctx.organizationId, s.riderId, ctx.timezone);
      await this.audit.record(tx, ctx, { action: 'sickoff.approve', entityType: 'SickOffRequest', entityId: id, before: { status: s.status }, after: { status: 'APPROVED', riderId: s.riderId } });
    });
    await this.notifyRider(s.riderId, ctx.organizationId, 'SICKOFF_APPROVED', 'Sick-off approved', `Your sick-off from ${dateToDateOnly(s.startDate)} was approved. Get well soon.`, 'SickOffRequest', id);
    return (await this.sickDtos(ctx, [await this.getSick(ctx.organizationId, id)]))[0]!;
  }

  async rejectSickOff(ctx: TenantContext, id: string, reason: string): Promise<SickOffDto> {
    const s = await this.getSick(ctx.organizationId, id);
    await this.prisma.tx(async (tx) => {
      const moved = await tx.sickOffRequest.updateMany({
        where: { id, organizationId: ctx.organizationId, status: { in: ['PENDING', 'CLARIFICATION_REQUESTED'] } },
        data: { status: 'REJECTED', decidedById: ctx.userId, decidedAt: this.clock.now(), decisionNote: reason },
      });
      if (moved.count !== 1) throw conflict('INVALID_TRANSITION', `This request is already ${s.status.toLowerCase()}`);
      await this.audit.record(tx, ctx, { action: 'sickoff.reject', entityType: 'SickOffRequest', entityId: id, before: { status: s.status }, after: { status: 'REJECTED', riderId: s.riderId, reason } });
    });
    await this.notifyRider(s.riderId, ctx.organizationId, 'SICKOFF_REJECTED', 'Sick-off not approved', `Your sick-off request was not approved. Reason: ${reason}`, 'SickOffRequest', id);
    return (await this.sickDtos(ctx, [await this.getSick(ctx.organizationId, id)]))[0]!;
  }

  async requestClarification(ctx: TenantContext, id: string, note: string): Promise<SickOffDto> {
    const s = await this.getSick(ctx.organizationId, id);
    await this.prisma.tx(async (tx) => {
      const moved = await tx.sickOffRequest.updateMany({ where: { id, organizationId: ctx.organizationId, status: 'PENDING' }, data: { status: 'CLARIFICATION_REQUESTED', clarificationNote: note } });
      if (moved.count !== 1) throw conflict('INVALID_TRANSITION', 'You can only ask about pending requests');
      await this.audit.record(tx, ctx, { action: 'sickoff.clarify', entityType: 'SickOffRequest', entityId: id, after: { riderId: s.riderId, note } });
    });
    await this.notifyRider(s.riderId, ctx.organizationId, 'SICKOFF_CLARIFICATION', 'Question about your sick-off', note, 'SickOffRequest', id);
    return (await this.sickDtos(ctx, [await this.getSick(ctx.organizationId, id)]))[0]!;
  }

  /** Rule H4: closes the sick-off, restores ACTIVE, and waives any extra days beyond the expected return. */
  async recordReturn(ctx: TenantContext, id: string, actualReturnDate: DateOnly): Promise<SickOffDto> {
    const s = await this.getSick(ctx.organizationId, id);
    const start = dateToDateOnly(s.startDate);
    if (actualReturnDate < start) throw fieldError('actualReturnDate', 'The return date cannot be before the sick-off started');
    if (actualReturnDate > addDays(this.ledger.today(ctx.timezone), 1)) throw fieldError('actualReturnDate', 'Record the return once the rider is back');
    await this.ledger.ensureObligations(ctx.organizationId, { riderId: s.riderId, timezone: ctx.timezone });
    await this.prisma.tx(async (tx) => {
      await this.ledger.lockRider(tx, s.riderId);
      const moved = await tx.sickOffRequest.updateMany({ where: { id, organizationId: ctx.organizationId, status: 'APPROVED' }, data: { status: 'CLOSED', actualReturnDate: toDbDate(actualReturnDate) } });
      if (moved.count !== 1) throw conflict('INVALID_TRANSITION', 'Only approved sick-offs can be closed');
      const expectedEnd = sickOffRange({ ...s, status: 'APPROVED' })[1];
      const actualEnd = sickOffRange({ ...s, status: 'CLOSED', actualReturnDate: toDbDate(actualReturnDate) })[1];
      if (actualEnd > expectedEnd) {
        const from = addDays(expectedEnd, 1);
        for (const d of eachDay(from, actualEnd)) await this.attendance.write(tx, ctx, s.riderId, d, 'SICK_OFF', 'SICK_OFF', 'Sick-off extended');
        const settings = await this.settingsOf(tx, ctx.organizationId);
        if (settings.waiveOnApprovedSickOff) await this.ledger.waiveRange(tx, ctx, ctx.organizationId, s.riderId, from, actualEnd, `Sick-off extended to ${actualReturnDate}`);
      } else if (actualEnd < expectedEnd) {
        // Returned early: future planned sick-off attendance rows are cleared.
        const from = addDays(maxDate(actualEnd, addDays(start, -1)), 1);
        await tx.attendance.deleteMany({ where: { riderId: s.riderId, source: 'SICK_OFF', date: { gte: toDbDate(minDate(from, expectedEnd)), lte: toDbDate(expectedEnd) } } });
        // Days that were waived for the planned sick-off are owed again (ones not generated yet
        // simply come out un-waived, since the closed sick-off now ends on actualEnd).
        const settings = await this.settingsOf(tx, ctx.organizationId);
        if (settings.waiveOnApprovedSickOff) {
          await this.ledger.reinstateRange(tx, ctx, {
            organizationId: ctx.organizationId,
            riderId: s.riderId,
            from,
            to: expectedEnd,
            policy: { leave: settings.waiveOnApprovedLeave, sickOff: true },
            reason: `Returned from sick-off on ${actualReturnDate}, earlier than planned`,
          });
        }
      }
      await this.syncRiderStatus(tx, ctx, ctx.organizationId, s.riderId, ctx.timezone);
      await this.audit.record(tx, ctx, { action: 'sickoff.return', entityType: 'SickOffRequest', entityId: id, before: { status: 'APPROVED' }, after: { status: 'CLOSED', riderId: s.riderId, actualReturnDate } });
    });
    return (await this.sickDtos(ctx, [await this.getSick(ctx.organizationId, id)]))[0]!;
  }
}
