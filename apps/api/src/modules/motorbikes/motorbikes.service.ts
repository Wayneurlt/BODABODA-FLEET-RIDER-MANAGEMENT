import { HttpStatus, Injectable } from '@nestjs/common';
import type { MotorbikeDocumentType, Prisma } from '@bodamanager/database';
import {
  addDays,
  eachDay,
  endOfMonth,
  fromCents,
  instantToDateOnly,
  startOfMonth,
  zonedDayRange,
  type DocumentDto,
  type MotorbikeDetail,
  type MotorbikeListItem,
  type MotorbikePerformance,
  type Paginated,
} from '@bodamanager/shared';
import type { z } from 'zod';
import type { createMotorbikeSchema, motorbikeDocumentSchema, motorbikeListQuery, motorbikeStatusSchema, updateMotorbikeSchema } from '@bodamanager/validation';
import { AppException, notFound } from '../../common/errors';
import type { TenantContext } from '../../common/context';
import { cents, dateOnly, dateOnlyOrNull, iso, money, moneyOrNull, orderBy, pageArgs, paged, RIDER_REF_SELECT, riderRef, toDbDate, toDbDateOrNull } from '../../common/format';
import { ClockService, PrismaService, type Tx } from '../../common/prisma.service';
import { AuditService } from '../../services/audit.service';
import { FilesService, type IncomingFile } from '../../services/files.service';
import { LedgerService } from '../../services/ledger.service';
import { LookupService } from '../../services/lookup.service';
import { ASSIGNMENT_INCLUDE, assignmentDto, documentDto } from '../../services/mappers';
import { PlanLimitsService } from '../../services/plan-limits.service';

const LIST_INCLUDE = {
  assignments: { where: { endsAt: null }, include: { rider: { select: RIDER_REF_SELECT } } },
} satisfies Prisma.MotorbikeInclude;

@Injectable()
export class MotorbikesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
    private readonly ledger: LedgerService,
    private readonly limits: PlanLimitsService,
    private readonly lookup: LookupService,
    private readonly files: FilesService,
  ) {}

  async find(ctx: { organizationId: string }, id: string, db: Tx | PrismaService = this.prisma) {
    const m = await db.motorbike.findFirst({ where: { id, organizationId: ctx.organizationId, archivedAt: null } });
    if (!m) throw notFound('Motorbike');
    return m;
  }

  private monthRange(ctx: TenantContext) {
    const today = this.ledger.today(ctx.timezone);
    return { gte: zonedDayRange(startOfMonth(today), ctx.timezone).start, lt: zonedDayRange(endOfMonth(today), ctx.timezone).end };
  }

  async list(ctx: TenantContext, q: z.output<typeof motorbikeListQuery>): Promise<Paginated<MotorbikeListItem>> {
    const where: Prisma.MotorbikeWhereInput = {
      organizationId: ctx.organizationId,
      archivedAt: null,
      ...(q.status ? { status: q.status } : {}),
      ...(q.q
        ? {
            OR: [
              { registrationNumber: { contains: q.q.toUpperCase().replace(/\s+/g, ' ') } },
              { make: { contains: q.q, mode: 'insensitive' } },
              { model: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.motorbike.findMany({
        where,
        include: LIST_INCLUDE,
        orderBy: orderBy(q.sort, ['registrationNumber', 'make', 'createdAt', 'status', 'insuranceExpiry'], { registrationNumber: 'asc' }),
        ...pageArgs(q),
      }),
      this.prisma.motorbike.count({ where }),
    ]);
    const collected = await this.prisma.payment.groupBy({
      by: ['motorbikeId'],
      where: { organizationId: ctx.organizationId, motorbikeId: { in: rows.map((r) => r.id) }, status: 'APPROVED', reviewedAt: this.monthRange(ctx) },
      _sum: { amount: true },
    });
    const byBike = new Map(collected.map((c) => [c.motorbikeId, c._sum.amount]));
    return paged(rows.map((m) => this.listItem(m, byBike.get(m.id) ?? 0)), total, q);
  }

  private listItem(m: Prisma.MotorbikeGetPayload<{ include: typeof LIST_INCLUDE }>, collected: { toString(): string } | number): MotorbikeListItem {
    return {
      id: m.id,
      registrationNumber: m.registrationNumber,
      make: m.make,
      model: m.model,
      year: m.year,
      status: m.status,
      condition: m.condition,
      riders: m.assignments.map((a) => riderRef(a.rider)),
      insuranceExpiry: dateOnlyOrNull(m.insuranceExpiry),
      inspectionExpiry: dateOnlyOrNull(m.inspectionExpiry),
      collectedThisMonth: money(collected),
    };
  }

  async detail(ctx: TenantContext, id: string): Promise<MotorbikeDetail> {
    const m = await this.prisma.motorbike.findFirst({
      where: { id, organizationId: ctx.organizationId, archivedAt: null },
      include: { ...LIST_INCLUDE, branch: true },
    });
    if (!m) throw notFound('Motorbike');
    const month = this.monthRange(ctx);
    const [allCollected, allExpenses, monthCollected, monthExpenses, openIncidents, assignments] = await Promise.all([
      this.prisma.payment.aggregate({ where: { organizationId: ctx.organizationId, motorbikeId: id, status: 'APPROVED' }, _sum: { amount: true } }),
      this.prisma.expense.aggregate({ where: { organizationId: ctx.organizationId, motorbikeId: id, voidedAt: null }, _sum: { amount: true } }),
      this.prisma.payment.aggregate({ where: { organizationId: ctx.organizationId, motorbikeId: id, status: 'APPROVED', reviewedAt: month }, _sum: { amount: true } }),
      this.prisma.expense.aggregate({
        where: {
          organizationId: ctx.organizationId,
          motorbikeId: id,
          voidedAt: null,
          expenseDate: { gte: toDbDate(startOfMonth(this.ledger.today(ctx.timezone))), lte: toDbDate(endOfMonth(this.ledger.today(ctx.timezone))) },
        },
        _sum: { amount: true },
      }),
      this.prisma.incident.count({ where: { organizationId: ctx.organizationId, motorbikeId: id, status: { not: 'RESOLVED' } } }),
      this.prisma.riderAssignment.findMany({ where: { organizationId: ctx.organizationId, motorbikeId: id, endsAt: null }, include: ASSIGNMENT_INCLUDE }),
    ]);
    const names = await this.lookup.userNames(assignments.map((a) => a.createdById));
    const collectedAll = cents(allCollected._sum.amount);
    const expensesAll = cents(allExpenses._sum.amount);
    return {
      ...this.listItem(m, monthCollected._sum.amount ?? 0),
      colour: m.colour,
      chassisNumber: m.chassisNumber,
      engineNumber: m.engineNumber,
      purchaseDate: dateOnlyOrNull(m.purchaseDate),
      purchasePrice: moneyOrNull(m.purchasePrice),
      insuranceProvider: m.insuranceProvider,
      insurancePolicyNumber: m.insurancePolicyNumber,
      odometerKm: m.odometerKm,
      branch: m.branch ? { id: m.branch.id, name: m.branch.name } : null,
      notes: m.notes,
      createdAt: iso(m.createdAt),
      activeAssignments: assignments.map((a) => assignmentDto(a, names)),
      stats: {
        collectedAllTime: fromCents(collectedAll),
        expensesAllTime: fromCents(expensesAll),
        netAllTime: fromCents(collectedAll - expensesAll),
        collectedThisMonth: money(monthCollected._sum.amount ?? 0),
        expensesThisMonth: money(monthExpenses._sum.amount ?? 0),
        openIncidents,
      },
    };
  }

  private data(input: Partial<z.output<typeof createMotorbikeSchema>>): Prisma.MotorbikeUncheckedUpdateInput {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input)) {
      if (v === undefined) continue;
      if (['purchaseDate', 'insuranceExpiry', 'inspectionExpiry'].includes(k)) out[k] = toDbDateOrNull(v as string | null);
      else out[k] = v;
    }
    return out;
  }

  private async assertBranch(tx: Tx, organizationId: string, branchId: string | null | undefined): Promise<void> {
    if (branchId && !(await tx.branch.findFirst({ where: { id: branchId, organizationId } }))) throw notFound('Branch');
  }

  private async assertRegistrationFree(tx: Tx, organizationId: string, registrationNumber: string | undefined, exceptId?: string): Promise<void> {
    if (!registrationNumber) return;
    const clash = await tx.motorbike.findFirst({ where: { organizationId, registrationNumber, ...(exceptId ? { id: { not: exceptId } } : {}) } });
    if (clash) {
      throw new AppException('CONFLICT', 'A motorbike with this registration number already exists', HttpStatus.CONFLICT, {
        fields: { registrationNumber: 'A motorbike with this registration number already exists' },
      });
    }
  }

  async create(ctx: TenantContext, input: z.output<typeof createMotorbikeSchema>): Promise<MotorbikeDetail> {
    const id = await this.prisma.tx(async (tx) => {
      await this.limits.assertCanAdd(tx, ctx.organizationId, 'motorbikes');
      await this.assertRegistrationFree(tx, ctx.organizationId, input.registrationNumber);
      await this.assertBranch(tx, ctx.organizationId, input.branchId);
      const m = await tx.motorbike.create({
        data: { ...(this.data(input) as Prisma.MotorbikeUncheckedCreateInput), organizationId: ctx.organizationId, status: 'UNASSIGNED', createdAt: this.clock.now() },
      });
      await this.audit.record(tx, ctx, { action: 'motorbike.create', entityType: 'Motorbike', entityId: m.id, after: m });
      return m.id;
    });
    return this.detail(ctx, id);
  }

  async update(ctx: TenantContext, id: string, input: z.output<typeof updateMotorbikeSchema>): Promise<MotorbikeDetail> {
    await this.prisma.tx(async (tx) => {
      const before = await this.find(ctx, id, tx);
      await this.assertRegistrationFree(tx, ctx.organizationId, input.registrationNumber, id);
      await this.assertBranch(tx, ctx.organizationId, input.branchId);
      const after = await tx.motorbike.update({ where: { id }, data: this.data(input) });
      await this.audit.record(tx, ctx, { action: 'motorbike.update', entityType: 'Motorbike', entityId: id, before, after });
    });
    return this.detail(ctx, id);
  }

  async changeStatus(ctx: TenantContext, id: string, input: z.output<typeof motorbikeStatusSchema>): Promise<MotorbikeDetail> {
    await this.prisma.tx(async (tx) => {
      const before = await this.find(ctx, id, tx);
      const active = await tx.riderAssignment.count({ where: { motorbikeId: id, endsAt: null } });
      if ((input.status === 'SOLD' || input.status === 'RETIRED') && active > 0) {
        throw new AppException('INVALID_TRANSITION', 'End this motorbike’s active assignments before marking it sold or retired.', HttpStatus.CONFLICT);
      }
      if (input.status === 'UNASSIGNED' && active > 0) {
        throw new AppException('INVALID_TRANSITION', 'This motorbike still has riders assigned.', HttpStatus.CONFLICT);
      }
      if (input.status === 'ACTIVE' && active === 0) {
        throw new AppException('INVALID_TRANSITION', 'Assign a rider to make this motorbike active.', HttpStatus.CONFLICT);
      }
      const after = await tx.motorbike.update({ where: { id }, data: { status: input.status } });
      await this.audit.record(tx, ctx, {
        action: 'motorbike.status',
        entityType: 'Motorbike',
        entityId: id,
        before: { status: before.status },
        after: { status: after.status, reason: input.reason ?? null },
      });
    });
    return this.detail(ctx, id);
  }

  async documents(ctx: TenantContext, id: string): Promise<DocumentDto[]> {
    await this.find(ctx, id);
    const docs = await this.prisma.motorbikeDocument.findMany({ where: { organizationId: ctx.organizationId, motorbikeId: id, deletedAt: null }, orderBy: { createdAt: 'desc' } });
    const files = await this.lookup.files(docs.map((d) => d.fileId));
    return docs.map((d) => documentDto(d, files.get(d.fileId)));
  }

  async addDocument(ctx: TenantContext, id: string, file: IncomingFile | undefined, input: z.output<typeof motorbikeDocumentSchema>): Promise<DocumentDto> {
    await this.find(ctx, id);
    const uploaded = await this.files.upload(file, { organizationId: ctx.organizationId, uploadedById: ctx.userId });
    const doc = await this.prisma.tx(async (tx) => {
      const d = await tx.motorbikeDocument.create({
        data: {
          organizationId: ctx.organizationId,
          motorbikeId: id,
          fileId: uploaded.id,
          type: input.type as MotorbikeDocumentType,
          title: input.title,
          expiresOn: toDbDateOrNull(input.expiresOn),
          uploadedById: ctx.userId,
          createdAt: this.clock.now(),
        },
      });
      // Keep the bike's headline expiry dates in step with the latest insurance / inspection document.
      if (input.expiresOn && (input.type === 'INSURANCE' || input.type === 'INSPECTION')) {
        await tx.motorbike.update({
          where: { id },
          data: input.type === 'INSURANCE' ? { insuranceExpiry: toDbDate(input.expiresOn) } : { inspectionExpiry: toDbDate(input.expiresOn) },
        });
      }
      await this.audit.record(tx, ctx, { action: 'motorbike.document.upload', entityType: 'Motorbike', entityId: id, after: { documentId: d.id, type: d.type } });
      return d;
    });
    return documentDto(doc, uploaded);
  }

  async performance(ctx: TenantContext, id: string, from?: string, to?: string): Promise<MotorbikePerformance> {
    await this.find(ctx, id);
    const today = this.ledger.today(ctx.timezone);
    const end = to ?? today;
    const start = from ?? addDays(end, -29);
    const range = { gte: zonedDayRange(start, ctx.timezone).start, lt: zonedDayRange(end, ctx.timezone).end };
    const [obligations, payments, expenses] = await Promise.all([
      this.prisma.paymentObligation.findMany({
        where: { organizationId: ctx.organizationId, motorbikeId: id, status: { not: 'WAIVED' }, dueAt: range },
        select: { amountDue: true, amountAdjusted: true },
      }),
      this.prisma.payment.findMany({
        where: { organizationId: ctx.organizationId, motorbikeId: id, status: 'APPROVED', reviewedAt: range },
        select: { amount: true, reviewedAt: true },
      }),
      this.prisma.expense.findMany({
        where: { organizationId: ctx.organizationId, motorbikeId: id, voidedAt: null, expenseDate: { gte: toDbDate(start), lte: toDbDate(end) } },
        select: { amount: true, expenseDate: true },
      }),
    ]);
    const series = new Map(eachDay(start, end).map((d) => [d, { collected: 0, expenses: 0 }]));
    for (const p of payments) {
      const d = instantToDateOnly(p.reviewedAt!, ctx.timezone);
      const s = series.get(d);
      if (s) s.collected += cents(p.amount);
    }
    for (const e of expenses) {
      const s = series.get(dateOnly(e.expenseDate));
      if (s) s.expenses += cents(e.amount);
    }
    const expected = obligations.reduce((a, o) => a + cents(o.amountDue) + cents(o.amountAdjusted), 0);
    const collected = payments.reduce((a, p) => a + cents(p.amount), 0);
    const expenseTotal = expenses.reduce((a, e) => a + cents(e.amount), 0);
    return {
      from: start,
      to: end,
      expected: fromCents(expected),
      collected: fromCents(collected),
      expenses: fromCents(expenseTotal),
      net: fromCents(collected - expenseTotal),
      series: [...series.entries()].map(([date, v]) => ({ date, collected: fromCents(v.collected), expenses: fromCents(v.expenses) })),
    };
  }
}
