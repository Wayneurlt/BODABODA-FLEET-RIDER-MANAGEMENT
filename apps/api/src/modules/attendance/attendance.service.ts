import { Injectable } from '@nestjs/common';
import type { AttendanceSource, Prisma } from '@bodamanager/database';
import {
  addDays,
  ATTENDANCE_STATUSES,
  dayOfWeek,
  startOfMonth,
  type AttendanceRecordDto,
  type AttendanceRegister,
  type AttendanceStatus,
  type AttendanceSummary,
  type DateOnly,
  type Paginated,
} from '@bodamanager/shared';
import type { z } from 'zod';
import type { attendanceUpsertSchema } from '@bodamanager/validation';
import { fieldError, notFound } from '../../common/errors';
import type { ActorContext, TenantContext } from '../../common/context';
import { dateOnly, isoOrNull, MOTORBIKE_REF_SELECT, motorbikeRef, pageArgs, paged, rate, riderRef, toDbDate } from '../../common/format';
import { ClockService, PrismaService, type Db } from '../../common/prisma.service';
import { AuditService } from '../../services/audit.service';
import { LedgerService, sickOffRange } from '../../services/ledger.service';

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
    private readonly ledger: LedgerService,
  ) {}

  /** Daily register: every working rider, with the stored status or a suggestion. */
  async register(ctx: TenantContext, date?: DateOnly): Promise<AttendanceRegister> {
    const day = date ?? this.ledger.today(ctx.timezone);
    const d = toDbDate(day);
    const riders = await this.prisma.rider.findMany({
      where: {
        organizationId: ctx.organizationId,
        archivedAt: null,
        employedOn: { lte: d },
        OR: [{ status: { not: 'TERMINATED' } }, { terminatedOn: { gt: d } }],
      },
      include: {
        attendance: { where: { date: d } },
        assignments: { where: { endsAt: null }, include: { motorbike: { select: MOTORBIKE_REF_SELECT } }, take: 1 },
        schedules: { where: { effectiveFrom: { lte: d }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: d } }] }, take: 1 },
        leaveRequests: { where: { status: 'APPROVED', startDate: { lte: d }, endDate: { gte: d } }, take: 1 },
        sickOffs: { where: { status: { in: ['APPROVED', 'CLOSED'] }, startDate: { lte: d } } },
      },
      orderBy: { fullName: 'asc' },
    });
    const counts = Object.fromEntries([...ATTENDANCE_STATUSES, 'UNMARKED'].map((s) => [s, 0])) as AttendanceRegister['counts'];
    const rows = riders.map((r) => {
      const stored = r.attendance[0] ?? null;
      let suggested: AttendanceStatus | null = null;
      const sick = r.sickOffs.some((s) => {
        const [start, end] = sickOffRange(s);
        return start <= day && day <= end;
      });
      if (r.status === 'SUSPENDED') suggested = 'SUSPENDED';
      else if (r.leaveRequests.length) suggested = 'APPROVED_LEAVE';
      else if (sick) suggested = 'SICK_OFF';
      else if (r.schedules[0]?.frequency === 'DAILY' && r.schedules[0].restDays.includes(dayOfWeek(day))) suggested = 'REST_DAY';
      counts[stored?.status ?? 'UNMARKED']++;
      return {
        rider: riderRef(r),
        riderStatus: r.status,
        motorbike: r.assignments[0] ? motorbikeRef(r.assignments[0].motorbike) : null,
        status: stored?.status ?? null,
        suggested,
        source: stored?.source ?? null,
        note: stored?.note ?? null,
        updatedAt: isoOrNull(stored?.updatedAt),
      };
    });
    return { date: day, rows, counts };
  }

  async upsert(ctx: TenantContext, input: z.output<typeof attendanceUpsertSchema>): Promise<AttendanceRegister> {
    const today = this.ledger.today(ctx.timezone);
    if (input.date > addDays(today, 0) && input.entries.some((e) => e.status === 'PRESENT' || e.status === 'ABSENT')) {
      throw fieldError('date', 'You cannot mark present or absent for a future date');
    }
    await this.prisma.tx(async (tx) => {
      const ids = [...new Set(input.entries.map((e) => e.riderId))];
      const riders = await tx.rider.findMany({ where: { id: { in: ids }, organizationId: ctx.organizationId, archivedAt: null }, select: { id: true } });
      if (riders.length !== ids.length) throw notFound('Rider');
      for (const e of input.entries) await this.write(tx, ctx, e.riderId, input.date, e.status, 'MANUAL', e.note ?? null);
    });
    return this.register(ctx, input.date);
  }

  /** Upsert one attendance row, auditing corrections with before/after. */
  async write(db: Db, ctx: ActorContext, riderId: string, date: DateOnly, status: AttendanceStatus, source: AttendanceSource, note: string | null): Promise<void> {
    const d = toDbDate(date);
    const organizationId = ctx.kind === 'platform' ? '' : ctx.organizationId;
    const existing = await db.attendance.findUnique({ where: { riderId_date: { riderId, date: d } } });
    const userId = ctx.kind === 'system' ? null : ctx.userId;
    if (existing) {
      if (existing.status === status && existing.note === note) return;
      const after = await db.attendance.update({ where: { id: existing.id }, data: { status, source, note, recordedById: userId } });
      await this.audit.record(db, ctx, { action: 'attendance.correct', entityType: 'Attendance', entityId: existing.id, before: existing, after: { ...after, riderId } });
      return;
    }
    const assignment = await db.riderAssignment.findFirst({ where: { riderId, endsAt: null }, select: { motorbikeId: true } });
    const row = await db.attendance.create({
      data: { organizationId, riderId, motorbikeId: assignment?.motorbikeId ?? null, date: d, status, source, note, recordedById: userId, createdAt: this.clock.now() },
    });
    if (source === 'MANUAL') await this.audit.record(db, ctx, { action: 'attendance.mark', entityType: 'Attendance', entityId: row.id, after: { ...row, riderId } });
  }

  async summary(ctx: TenantContext, q: { from?: DateOnly; to?: DateOnly; riderId?: string }): Promise<AttendanceSummary> {
    const today = this.ledger.today(ctx.timezone);
    const from = q.from ?? startOfMonth(today);
    const to = q.to ?? today;
    const rows = await this.prisma.attendance.groupBy({
      by: ['riderId', 'status'],
      where: { organizationId: ctx.organizationId, date: { gte: toDbDate(from), lte: toDbDate(to) }, ...(q.riderId ? { riderId: q.riderId } : {}) },
      _count: { _all: true },
    });
    const riders = await this.prisma.rider.findMany({
      where: { organizationId: ctx.organizationId, archivedAt: null, ...(q.riderId ? { id: q.riderId } : { OR: [{ status: { not: 'TERMINATED' } }, { id: { in: rows.map((r) => r.riderId) } }] }) },
      select: { id: true, fullName: true, riderCode: true },
      orderBy: { fullName: 'asc' },
    });
    return {
      from,
      to,
      rows: riders.map((r) => {
        const c = (s: AttendanceStatus) => rows.find((x) => x.riderId === r.id && x.status === s)?._count._all ?? 0;
        const present = c('PRESENT');
        const absent = c('ABSENT');
        return {
          rider: riderRef(r),
          present,
          absent,
          leave: c('APPROVED_LEAVE'),
          sickOff: c('SICK_OFF'),
          restDays: c('REST_DAY'),
          suspended: c('SUSPENDED'),
          rate: rate(present, present + absent),
        };
      }),
    };
  }

  async history(organizationId: string, riderId: string, q: { from?: DateOnly; to?: DateOnly; page: number; pageSize: number }): Promise<Paginated<AttendanceRecordDto>> {
    const where: Prisma.AttendanceWhereInput = {
      organizationId,
      riderId,
      ...(q.from || q.to ? { date: { ...(q.from ? { gte: toDbDate(q.from) } : {}), ...(q.to ? { lte: toDbDate(q.to) } : {}) } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.attendance.findMany({ where, orderBy: { date: 'desc' }, ...pageArgs(q) }),
      this.prisma.attendance.count({ where }),
    ]);
    return paged(rows.map((a) => ({ id: a.id, date: dateOnly(a.date), status: a.status, source: a.source, note: a.note })), total, q);
  }
}
