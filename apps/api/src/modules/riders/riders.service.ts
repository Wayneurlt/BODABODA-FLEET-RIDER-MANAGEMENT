import { HttpStatus, Injectable } from '@nestjs/common';
import type { Prisma, RiderDocumentType } from '@endeshapay/database';
import {
  addDays,
  endOfMonth,
  fromCents,
  hasPermission,
  maskNationalId,
  OBLIGATION_ELIGIBLE_RIDER_STATUSES,
  startOfMonth,
  zonedDayRange,
  type ActivityItem,
  type DocumentDto,
  type Paginated,
  type RiderCredentials,
  type RiderDetail,
  type RiderListItem,
  type RiderStatus,
} from '@endeshapay/shared';
import type { z } from 'zod';
import type { auditQuery, createRiderSchema, riderDocumentSchema, riderListQuery, riderStatusSchema, updateRiderSchema } from '@endeshapay/validation';
import { AppException, conflict, notFound } from '../../common/errors';
import type { TenantContext } from '../../common/context';
import { cents, dateOnly, dateOnlyOrNull, iso, money, MOTORBIKE_REF_SELECT, motorbikeRef, orderBy, pageArgs, paged, rate, toDbDate, toDbDateOrNull } from '../../common/format';
import { ClockService, PrismaService, type Tx } from '../../common/prisma.service';
import { AuditService, describeAction } from '../../services/audit.service';
import { CounterService } from '../../services/counter.service';
import { FilesService, type IncomingFile } from '../../services/files.service';
import { LedgerService } from '../../services/ledger.service';
import { LookupService } from '../../services/lookup.service';
import { ASSIGNMENT_INCLUDE, assignmentDto, documentDto, scheduleDto } from '../../services/mappers';
import { hashPassword, temporaryPassword } from '../../services/org-factory.service';
import { PlanLimitsService } from '../../services/plan-limits.service';
import { MessagingService } from '../messaging/messaging.service';
import { appUrl } from '../messaging/links';
import { sms } from '../messaging/templates';

const LIST_INCLUDE = {
  assignments: { where: { endsAt: null }, include: { motorbike: { select: MOTORBIKE_REF_SELECT } }, take: 1 },
  schedules: { where: { effectiveTo: null }, take: 1 },
} satisfies Prisma.RiderInclude;

type RiderWithList = Prisma.RiderGetPayload<{ include: typeof LIST_INCLUDE }>;

@Injectable()
export class RidersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
    private readonly counters: CounterService,
    private readonly ledger: LedgerService,
    private readonly limits: PlanLimitsService,
    private readonly lookup: LookupService,
    private readonly files: FilesService,
    private readonly messaging: MessagingService,
  ) {}

  /**
   * Texts a rider the app link and their one-time login, when texts are set up. Reports whether
   * a text was queued so the owner knows not to send it again by hand.
   */
  private async textLogin(ctx: TenantContext, rider: { fullName: string; phone: string; userId: string | null }, password: string): Promise<boolean> {
    if (!this.messaging.smsEnabled) return false;
    const org = await this.prisma.organization.findUnique({ where: { id: ctx.organizationId }, select: { name: true } });
    const text = sms.riderLogin({ riderName: rider.fullName, orgName: org?.name ?? 'Your boss', appUrl: appUrl('rider'), phone: rider.phone, password });
    this.messaging.sendSmsLater(rider.phone, text, { purpose: 'RIDER_LOGIN', userId: rider.userId, organizationId: ctx.organizationId });
    return true;
  }

  /** Load a rider inside the tenant or 404. */
  async find(ctx: { organizationId: string }, id: string, db: Tx | PrismaService = this.prisma) {
    const r = await db.rider.findFirst({ where: { id, organizationId: ctx.organizationId, archivedAt: null } });
    if (!r) throw notFound('Rider');
    return r;
  }

  async list(ctx: TenantContext, q: z.output<typeof riderListQuery>): Promise<Paginated<RiderListItem>> {
    await this.ledger.ensureObligations(ctx.organizationId, { timezone: ctx.timezone });
    const where: Prisma.RiderWhereInput = {
      organizationId: ctx.organizationId,
      archivedAt: null,
      ...(q.status ? { status: q.status } : {}),
      ...(q.assigned === 'true' ? { assignments: { some: { endsAt: null } } } : {}),
      ...(q.assigned === 'false' ? { assignments: { none: { endsAt: null } } } : {}),
      ...(q.q
        ? {
            OR: [
              { fullName: { contains: q.q, mode: 'insensitive' } },
              { phone: { contains: q.q.replace(/^0/, '') } },
              { riderCode: { contains: q.q, mode: 'insensitive' } },
              { nationalId: { contains: q.q } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.rider.findMany({
        where,
        include: LIST_INCLUDE,
        orderBy: orderBy(q.sort, ['fullName', 'employedOn', 'createdAt', 'riderCode', 'status'], { fullName: 'asc' }),
        ...pageArgs(q),
      }),
      this.prisma.rider.count({ where }),
    ]);
    return paged(await this.toListItems(ctx.organizationId, rows), total, q);
  }

  private async toListItems(organizationId: string, rows: RiderWithList[]): Promise<RiderListItem[]> {
    const ids = rows.map((r) => r.id);
    const [balances, pending] = await Promise.all([
      this.ledger.balances(this.prisma, organizationId, ids),
      this.prisma.payment.groupBy({
        by: ['riderId'],
        where: { organizationId, riderId: { in: ids }, status: { in: ['PENDING', 'DISPUTED'] } },
        _count: { _all: true },
      }),
    ]);
    const pendingMap = new Map(pending.map((p) => [p.riderId, p._count._all]));
    return rows.map((r) => ({
      id: r.id,
      riderCode: r.riderCode,
      fullName: r.fullName,
      phone: r.phone,
      status: r.status,
      photoUrl: this.files.photoUrl(r.photoFileId),
      motorbike: r.assignments[0] ? motorbikeRef(r.assignments[0].motorbike) : null,
      schedule: r.schedules[0] ? { frequency: r.schedules[0].frequency, amount: money(r.schedules[0].amount) } : null,
      balance: fromCents(balances.get(r.id)?.netCents ?? 0),
      pendingCount: pendingMap.get(r.id) ?? 0,
      employedOn: dateOnly(r.employedOn),
      hasLogin: !!r.userId,
    }));
  }

  async detail(ctx: TenantContext, id: string): Promise<RiderDetail> {
    await this.ledger.ensureObligations(ctx.organizationId, { riderId: id, timezone: ctx.timezone });
    const r = await this.prisma.rider.findFirst({ where: { id, organizationId: ctx.organizationId, archivedAt: null }, include: LIST_INCLUDE });
    if (!r) throw notFound('Rider');
    const [item] = await this.toListItems(ctx.organizationId, [r]);
    const today = this.ledger.today(ctx.timezone);
    const monthStart = startOfMonth(today);
    const monthRange = { gte: zonedDayRange(monthStart, ctx.timezone).start, lt: zonedDayRange(endOfMonth(today), ctx.timezone).end };
    const yearStart = toDbDate(`${today.slice(0, 4)}-01-01`);
    const thirtyAgo = toDbDate(addDays(today, -30));

    const [assignment, balance, collected, expected, attendance, leaveDays, openIncidents] = await Promise.all([
      this.prisma.riderAssignment.findFirst({ where: { riderId: id, organizationId: ctx.organizationId, endsAt: null }, include: ASSIGNMENT_INCLUDE }),
      this.ledger.balance(this.prisma, ctx.organizationId, id),
      this.prisma.payment.aggregate({ where: { organizationId: ctx.organizationId, riderId: id, status: 'APPROVED', reviewedAt: monthRange }, _sum: { amount: true } }),
      this.prisma.paymentObligation.aggregate({
        where: { organizationId: ctx.organizationId, riderId: id, status: { not: 'WAIVED' }, dueAt: monthRange },
        _sum: { amountDue: true, amountAdjusted: true },
      }),
      this.prisma.attendance.groupBy({
        by: ['status'],
        where: { organizationId: ctx.organizationId, riderId: id, date: { gte: thirtyAgo, lte: toDbDate(today) } },
        _count: { _all: true },
      }),
      this.prisma.leaveRequest.aggregate({
        where: { organizationId: ctx.organizationId, riderId: id, status: 'APPROVED', startDate: { gte: yearStart } },
        _sum: { days: true },
      }),
      this.prisma.incident.count({ where: { organizationId: ctx.organizationId, riderId: id, status: { not: 'RESOLVED' } } }),
    ]);
    const att = new Map(attendance.map((a) => [a.status, a._count._all]));
    const present = att.get('PRESENT') ?? 0;
    const absent = att.get('ABSENT') ?? 0;
    const names = await this.lookup.userNames([assignment?.createdById]);
    return {
      ...item!,
      email: r.email,
      nationalId: hasPermission(ctx.role, 'riders.sensitive') ? r.nationalId : maskNationalId(r.nationalId),
      dateOfBirth: dateOnlyOrNull(r.dateOfBirth),
      emergencyContactName: r.emergencyContactName,
      emergencyContactPhone: r.emergencyContactPhone,
      emergencyContactRelation: r.emergencyContactRelation,
      residentialArea: r.residentialArea,
      licenceNumber: r.licenceNumber,
      licenceClass: r.licenceClass,
      licenceExpiry: dateOnlyOrNull(r.licenceExpiry),
      notes: r.notes,
      terminatedOn: dateOnlyOrNull(r.terminatedOn),
      terminationReason: r.terminationReason,
      createdAt: iso(r.createdAt),
      currentAssignment: assignment ? assignmentDto(assignment, names) : null,
      activeSchedule: r.schedules[0] ? scheduleDto(r.schedules[0]) : null,
      stats: {
        outstanding: fromCents(balance.outstandingCents),
        credit: fromCents(balance.creditCents),
        collectedThisMonth: money(collected._sum.amount ?? 0),
        expectedThisMonth: fromCents(cents(expected._sum.amountDue) + cents(expected._sum.amountAdjusted)),
        attendanceRate30d: rate(present, present + absent),
        leaveDaysThisYear: leaveDays._sum.days ?? 0,
        openIncidents,
      },
    };
  }

  async create(ctx: TenantContext, input: z.output<typeof createRiderSchema>): Promise<{ rider: RiderDetail; credentials: RiderCredentials | null }> {
    const password = input.createLogin ? temporaryPassword() : null;
    const passwordHash = password ? await hashPassword(password) : null;
    const created = await this.prisma.tx(async (tx) => {
      await this.limits.assertCanAdd(tx, ctx.organizationId, 'riders');
      await this.assertUnique(tx, ctx.organizationId, { phone: input.phone, nationalId: input.nationalId });
      let userId: string | null = null;
      if (passwordHash) userId = await this.createLogin(tx, input.fullName, input.phone, input.email, passwordHash);
      const settings = await tx.organizationSettings.findUnique({ where: { organizationId: ctx.organizationId } });
      const riderCode = await this.counters.formatted(tx, ctx.organizationId, 'rider', settings?.riderCodePrefix ?? 'R', 4);
      const now = this.clock.now();
      const rider = await tx.rider.create({
        data: {
          organizationId: ctx.organizationId,
          userId,
          riderCode,
          fullName: input.fullName,
          phone: input.phone,
          email: input.email,
          nationalId: input.nationalId.toUpperCase(),
          dateOfBirth: toDbDateOrNull(input.dateOfBirth),
          emergencyContactName: input.emergencyContactName,
          emergencyContactPhone: input.emergencyContactPhone,
          emergencyContactRelation: input.emergencyContactRelation,
          residentialArea: input.residentialArea,
          employedOn: toDbDate(input.employedOn),
          licenceNumber: input.licenceNumber,
          licenceClass: input.licenceClass,
          licenceExpiry: toDbDateOrNull(input.licenceExpiry),
          notes: input.notes,
          createdAt: now,
        },
      });
      await this.audit.record(tx, ctx, { action: 'rider.create', entityType: 'Rider', entityId: rider.id, after: { ...rider, nationalId: maskNationalId(rider.nationalId) } });
      return { id: rider.id, userId };
    });
    const textSent = password ? await this.textLogin(ctx, { fullName: input.fullName, phone: input.phone, userId: created.userId }, password) : false;
    return { rider: await this.detail(ctx, created.id), credentials: password ? { phone: input.phone, temporaryPassword: password, textSent } : null };
  }

  private async createLogin(tx: Tx, fullName: string, phone: string, email: string | null | undefined, passwordHash: string): Promise<string> {
    const clash = await tx.user.findFirst({ where: { OR: [{ phone }, ...(email ? [{ email }] : [])] }, select: { phone: true } });
    if (clash) {
      const field = clash.phone === phone ? 'phone' : 'email';
      throw new AppException('CONFLICT', `Another account already uses this ${field}`, HttpStatus.CONFLICT, {
        fields: { [field]: `Another account already uses this ${field}` },
      });
    }
    const user = await tx.user.create({
      data: { fullName, phone, email: email ?? null, passwordHash, mustChangePassword: true, createdAt: this.clock.now() },
    });
    return user.id;
  }

  private async assertUnique(tx: Tx, organizationId: string, v: { phone?: string; nationalId?: string }, exceptId?: string): Promise<void> {
    const fields: Record<string, string> = {};
    if (v.phone && (await tx.rider.findFirst({ where: { organizationId, phone: v.phone, id: exceptId ? { not: exceptId } : undefined } }))) {
      fields.phone = 'Another rider already uses this phone number';
    }
    if (
      v.nationalId &&
      (await tx.rider.findFirst({ where: { organizationId, nationalId: v.nationalId.toUpperCase(), id: exceptId ? { not: exceptId } : undefined } }))
    ) {
      fields.nationalId = 'Another rider already has this national ID';
    }
    if (Object.keys(fields).length) {
      throw new AppException('CONFLICT', Object.values(fields)[0]!, HttpStatus.CONFLICT, { fields });
    }
  }

  async update(ctx: TenantContext, id: string, input: z.output<typeof updateRiderSchema>): Promise<RiderDetail> {
    await this.prisma.tx(async (tx) => {
      const before = await this.find(ctx, id, tx);
      await this.assertUnique(tx, ctx.organizationId, { phone: input.phone, nationalId: input.nationalId }, id);
      const data: Prisma.RiderUpdateInput = {};
      for (const [k, v] of Object.entries(input)) {
        if (v === undefined) continue;
        if (k === 'dateOfBirth' || k === 'employedOn' || k === 'licenceExpiry') (data as Record<string, unknown>)[k] = toDbDateOrNull(v as string | null);
        else if (k === 'nationalId') data.nationalId = (v as string).toUpperCase();
        else (data as Record<string, unknown>)[k] = v;
      }
      const after = await tx.rider.update({ where: { id }, data });
      if (before.userId && (input.phone || input.fullName || input.email !== undefined)) {
        if (input.phone && input.phone !== before.phone && (await tx.user.findFirst({ where: { phone: input.phone, id: { not: before.userId } } }))) {
          throw new AppException('CONFLICT', 'Another account already uses this phone number', HttpStatus.CONFLICT, {
            fields: { phone: 'Another account already uses this phone number' },
          });
        }
        await tx.user.update({
          where: { id: before.userId },
          data: { ...(input.phone ? { phone: input.phone } : {}), ...(input.fullName ? { fullName: input.fullName } : {}) },
        });
      }
      await this.audit.record(tx, ctx, {
        action: 'rider.update',
        entityType: 'Rider',
        entityId: id,
        before: { ...before, nationalId: maskNationalId(before.nationalId) },
        after: { ...after, nationalId: maskNationalId(after.nationalId) },
      });
    });
    return this.detail(ctx, id);
  }

  async changeStatus(ctx: TenantContext, id: string, input: z.output<typeof riderStatusSchema>): Promise<RiderDetail> {
    const rider = await this.find(ctx, id);
    if (rider.status === input.status) return this.detail(ctx, id);
    const today = this.ledger.today(ctx.timezone);
    const wasEligible = OBLIGATION_ELIGIBLE_RIDER_STATUSES.includes(rider.status as RiderStatus);
    const willBeEligible = OBLIGATION_ELIGIBLE_RIDER_STATUSES.includes(input.status);
    if (rider.status === 'TERMINATED') {
      throw new AppException('INVALID_TRANSITION', 'A terminated rider cannot be reactivated. Register them again instead.', HttpStatus.CONFLICT);
    }
    // Rule R5: settle generation up to yesterday before obligations stop.
    if (wasEligible && !willBeEligible) await this.ledger.ensureObligations(ctx.organizationId, { riderId: id, upTo: addDays(today, -1), timezone: ctx.timezone });

    await this.prisma.tx(async (tx) => {
      const now = this.clock.now();
      const data: Prisma.RiderUpdateInput = { status: input.status };
      if (input.status === 'TERMINATED') {
        data.terminatedOn = toDbDate(input.effectiveOn ?? today);
        data.terminationReason = input.reason;
        const active = await tx.riderAssignment.findMany({ where: { riderId: id, endsAt: null } });
        for (const a of active) {
          await tx.riderAssignment.update({ where: { id: a.id }, data: { endsAt: now, endedById: ctx.userId, endedReason: 'Rider terminated' } });
          await this.syncMotorbikeStatus(tx, a.motorbikeId);
        }
        await tx.remittanceSchedule.updateMany({ where: { riderId: id, effectiveTo: null }, data: { effectiveTo: toDbDate(addDays(today, -1)) } });
        if (rider.userId) await tx.session.updateMany({ where: { userId: rider.userId, revokedAt: null }, data: { revokedAt: now } });
      }
      if (!wasEligible && willBeEligible) {
        // No backfill for the time the rider was not working.
        await tx.remittanceSchedule.updateMany({
          where: { riderId: id, effectiveTo: null },
          data: { generatedThrough: toDbDate(addDays(today, -1)) },
        });
      }
      const after = await tx.rider.update({ where: { id }, data });
      await this.audit.record(tx, ctx, {
        action: 'rider.status',
        entityType: 'Rider',
        entityId: id,
        before: { status: rider.status },
        after: { status: after.status, reason: input.reason ?? null },
      });
    });
    return this.detail(ctx, id);
  }

  /** Recompute ACTIVE/UNASSIGNED for a bike after assignment changes (rule F3). */
  async syncMotorbikeStatus(tx: Tx, motorbikeId: string): Promise<void> {
    const bike = await tx.motorbike.findUniqueOrThrow({ where: { id: motorbikeId } });
    const active = await tx.riderAssignment.count({ where: { motorbikeId, endsAt: null } });
    if (active === 0 && bike.status === 'ACTIVE') await tx.motorbike.update({ where: { id: motorbikeId }, data: { status: 'UNASSIGNED' } });
    if (active > 0 && (bike.status === 'UNASSIGNED' || bike.status === 'INACTIVE')) {
      await tx.motorbike.update({ where: { id: motorbikeId }, data: { status: 'ACTIVE' } });
    }
  }

  async resetPassword(ctx: TenantContext, id: string): Promise<RiderCredentials> {
    const rider = await this.find(ctx, id);
    const password = temporaryPassword();
    const passwordHash = await hashPassword(password);
    const userId = await this.prisma.tx(async (tx) => {
      let userId = rider.userId;
      if (rider.userId) {
        await tx.user.update({ where: { id: rider.userId }, data: { passwordHash, mustChangePassword: true, status: 'ACTIVE' } });
        await tx.session.updateMany({ where: { userId: rider.userId, revokedAt: null }, data: { revokedAt: this.clock.now() } });
      } else {
        userId = await this.createLogin(tx, rider.fullName, rider.phone, rider.email, passwordHash);
        await tx.rider.update({ where: { id }, data: { userId } });
      }
      await this.audit.record(tx, ctx, { action: 'rider.reset_password', entityType: 'Rider', entityId: id });
      return userId;
    });
    const textSent = await this.textLogin(ctx, { fullName: rider.fullName, phone: rider.phone, userId }, password);
    return { temporaryPassword: password, phone: rider.phone, textSent };
  }

  async setPhoto(ctx: TenantContext, id: string, file: IncomingFile | undefined): Promise<RiderDetail> {
    await this.find(ctx, id);
    const uploaded = await this.files.upload(file, { organizationId: ctx.organizationId, uploadedById: ctx.userId });
    if (!uploaded.mimeType.startsWith('image/')) throw new AppException('VALIDATION_FAILED', 'The photo must be an image', HttpStatus.BAD_REQUEST);
    await this.prisma.tx(async (tx) => {
      await tx.rider.update({ where: { id }, data: { photoFileId: uploaded.id } });
      await this.audit.record(tx, ctx, { action: 'rider.photo', entityType: 'Rider', entityId: id, after: { photoFileId: uploaded.id } });
    });
    return this.detail(ctx, id);
  }

  // ── Documents ─────────────────────────────────────────

  async documents(ctx: { organizationId: string }, riderId: string, includeMedical: boolean): Promise<DocumentDto[]> {
    await this.find(ctx, riderId);
    const docs = await this.prisma.riderDocument.findMany({
      where: { organizationId: ctx.organizationId, riderId, deletedAt: null, ...(includeMedical ? {} : { type: { not: 'MEDICAL' } }) },
      orderBy: { createdAt: 'desc' },
    });
    const files = await this.lookup.files(docs.map((d) => d.fileId));
    return docs.map((d) => documentDto(d, files.get(d.fileId)));
  }

  async addDocument(ctx: TenantContext, riderId: string, file: IncomingFile | undefined, input: z.output<typeof riderDocumentSchema>): Promise<DocumentDto> {
    await this.find(ctx, riderId);
    if (input.type === 'MEDICAL' && !hasPermission(ctx.role, 'medical.read')) {
      throw new AppException('FORBIDDEN', 'Only owners can upload medical documents', HttpStatus.FORBIDDEN);
    }
    const uploaded = await this.files.upload(
      file,
      { organizationId: ctx.organizationId, uploadedById: ctx.userId },
      input.type === 'MEDICAL' ? 'MEDICAL' : input.type === 'NATIONAL_ID' ? 'RESTRICTED' : 'STANDARD',
    );
    const doc = await this.prisma.tx(async (tx) => {
      const d = await tx.riderDocument.create({
        data: {
          organizationId: ctx.organizationId,
          riderId,
          fileId: uploaded.id,
          type: input.type as RiderDocumentType,
          title: input.title,
          expiresOn: toDbDateOrNull(input.expiresOn),
          uploadedById: ctx.userId,
          createdAt: this.clock.now(),
        },
      });
      await this.audit.record(tx, ctx, { action: 'rider.document.upload', entityType: 'Rider', entityId: riderId, after: { documentId: d.id, type: d.type, title: d.title } });
      return d;
    });
    return documentDto(doc, { originalName: uploaded.originalName, mimeType: uploaded.mimeType, sizeBytes: uploaded.sizeBytes });
  }

  async activity(ctx: TenantContext, riderId: string, q: z.output<typeof auditQuery>): Promise<Paginated<ActivityItem>> {
    await this.find(ctx, riderId);
    const where: Prisma.AuditLogWhereInput = {
      organizationId: ctx.organizationId,
      OR: [{ entityType: 'Rider', entityId: riderId }, { after: { path: ['riderId'], equals: riderId } }],
    };
    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.auditLog.count({ where }),
    ]);
    const names = await this.lookup.userNames(rows.map((r) => r.actorUserId));
    return paged(rows.map((r) => activityItem(r, names)), total, q);
  }
}

export function activityItem(
  r: { id: string; createdAt: Date; action: string; entityType: string; entityId: string | null; actorUserId: string | null; actorRole: string | null; after?: unknown },
  names: Map<string, string>,
): ActivityItem {
  const actorName = r.actorUserId ? names.get(r.actorUserId) ?? null : r.actorRole === 'SYSTEM' ? 'System' : null;
  const after = (r.after ?? {}) as Record<string, unknown>;
  const amount = typeof after.amount === 'string' ? ` (KES ${Number(after.amount).toLocaleString('en-KE')})` : '';
  return {
    id: r.id,
    at: iso(r.createdAt),
    action: r.action,
    summary: `${actorName ?? 'Someone'} ${describeAction(r.action)}${amount}`,
    actorName,
    entityType: r.entityType,
    entityId: r.entityId,
  };
}
