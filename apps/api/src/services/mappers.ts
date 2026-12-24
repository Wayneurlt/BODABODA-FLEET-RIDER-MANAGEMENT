/** Prisma row → contract DTO mappers shared across modules. Includes are declared next to each mapper. */
import type { Prisma } from '@endeshapay/database';
import { toCents, fromCents } from '@endeshapay/shared';
import type {
  AssignmentDto,
  AttachmentDto,
  DocumentDto,
  LeaveRequestDto,
  ObligationDto,
  PaymentListItem,
  ScheduleDto,
  SickOffDto,
} from '@endeshapay/shared';
import {
  dateOnly,
  dateOnlyOrNull,
  iso,
  isoOrNull,
  money,
  MOTORBIKE_REF_SELECT,
  motorbikeRef,
  motorbikeRefOrNull,
  RIDER_REF_SELECT,
  riderRef,
} from '../common/format';

// ── Assignments ─────────────────────────────────────────

export const ASSIGNMENT_INCLUDE = {
  rider: { select: RIDER_REF_SELECT },
  motorbike: { select: MOTORBIKE_REF_SELECT },
} satisfies Prisma.RiderAssignmentInclude;

export function assignmentDto(
  a: Prisma.RiderAssignmentGetPayload<{ include: typeof ASSIGNMENT_INCLUDE }>,
  names?: Map<string, string>,
): AssignmentDto {
  return {
    id: a.id,
    rider: riderRef(a.rider),
    motorbike: motorbikeRef(a.motorbike),
    type: a.type,
    startsAt: iso(a.startsAt),
    endsAt: isoOrNull(a.endsAt),
    plannedEndAt: isoOrNull(a.plannedEndAt),
    endedReason: a.endedReason,
    notes: a.notes,
    createdByName: names?.get(a.createdById) ?? null,
    active: !a.endsAt,
  };
}

// ── Schedules & obligations ─────────────────────────────

export function scheduleDto(s: Prisma.RemittanceScheduleGetPayload<object>): ScheduleDto {
  return {
    id: s.id,
    frequency: s.frequency,
    amount: money(s.amount),
    restDays: s.restDays,
    weeklyDueDay: s.weeklyDueDay,
    customIntervalDays: s.customIntervalDays,
    dueTime: s.dueTime,
    effectiveFrom: dateOnly(s.effectiveFrom),
    effectiveTo: dateOnlyOrNull(s.effectiveTo),
    notes: s.notes,
    active: !s.effectiveTo,
    createdAt: iso(s.createdAt),
  };
}

export const OBLIGATION_INCLUDE = {
  rider: { select: RIDER_REF_SELECT },
  motorbike: { select: MOTORBIKE_REF_SELECT },
} satisfies Prisma.PaymentObligationInclude;

export function obligationDto(o: Prisma.PaymentObligationGetPayload<{ include: typeof OBLIGATION_INCLUDE }>, now: Date): ObligationDto {
  const outstanding = Math.max(0, toCents(o.amountDue) + toCents(o.amountAdjusted) - toCents(o.amountSettled));
  return {
    id: o.id,
    rider: riderRef(o.rider),
    motorbike: motorbikeRefOrNull(o.motorbike),
    periodStart: dateOnly(o.periodStart),
    periodEnd: dateOnly(o.periodEnd),
    dueAt: iso(o.dueAt),
    amountDue: money(o.amountDue),
    amountAdjusted: money(o.amountAdjusted),
    amountSettled: money(o.amountSettled),
    outstanding: fromCents(outstanding),
    status: o.status,
    waivedReason: o.waivedReason,
    overdue: outstanding > 0 && o.dueAt < now && (o.status === 'OPEN' || o.status === 'PARTIALLY_SETTLED'),
  };
}

// ── Payments ────────────────────────────────────────────

export const PAYMENT_INCLUDE = {
  rider: { select: RIDER_REF_SELECT },
  motorbike: { select: MOTORBIKE_REF_SELECT },
} satisfies Prisma.PaymentInclude;

export type PaymentRow = Prisma.PaymentGetPayload<{ include: typeof PAYMENT_INCLUDE }>;

export function paymentListItem(p: PaymentRow, names: Map<string, string>, duplicates: Set<string>): PaymentListItem {
  return {
    id: p.id,
    rider: riderRef(p.rider),
    motorbike: motorbikeRefOrNull(p.motorbike),
    amount: money(p.amount),
    method: p.method,
    transactionReference: p.transactionReference,
    note: p.note,
    paidOn: dateOnly(p.paidOn),
    status: p.status,
    source: p.source,
    submittedAt: iso(p.submittedAt),
    reviewedAt: isoOrNull(p.reviewedAt),
    reviewedByName: p.reviewedById ? names.get(p.reviewedById) ?? null : null,
    rejectionReason: p.rejectionReason,
    receiptNumber: p.receiptNumber,
    unallocatedAmount: money(p.unallocatedAmount),
    duplicateReference: duplicates.has(p.id),
  };
}

// ── Leave & sick-off ────────────────────────────────────

export const ATTACHMENT_INCLUDE = { attachments: true } as const;

export const LEAVE_INCLUDE = {
  rider: { select: RIDER_REF_SELECT },
  leaveType: { select: { id: true, name: true, code: true } },
  attachments: true,
} satisfies Prisma.LeaveRequestInclude;

export function leaveDto(
  l: Prisma.LeaveRequestGetPayload<{ include: typeof LEAVE_INCLUDE }>,
  names: Map<string, string>,
  files: Map<string, { originalName: string; mimeType: string }>,
): LeaveRequestDto {
  return {
    id: l.id,
    rider: riderRef(l.rider),
    leaveType: l.leaveType,
    startDate: dateOnly(l.startDate),
    endDate: dateOnly(l.endDate),
    days: l.days,
    reason: l.reason,
    status: l.status,
    decidedByName: l.decidedById ? names.get(l.decidedById) ?? null : null,
    decidedAt: isoOrNull(l.decidedAt),
    decisionNote: l.decisionNote,
    createdAt: iso(l.createdAt),
    attachments: l.attachments.map((a) => attachmentDto(a, files)),
  };
}

export const SICKOFF_INCLUDE = {
  rider: { select: RIDER_REF_SELECT },
  attachments: true,
} satisfies Prisma.SickOffRequestInclude;

export function sickOffDto(
  s: Prisma.SickOffRequestGetPayload<{ include: typeof SICKOFF_INCLUDE }>,
  names: Map<string, string>,
  files: Map<string, { originalName: string; mimeType: string }>,
  canSeeAttachments: boolean,
): SickOffDto {
  return {
    id: s.id,
    rider: riderRef(s.rider),
    startDate: dateOnly(s.startDate),
    expectedReturnDate: dateOnly(s.expectedReturnDate),
    actualReturnDate: dateOnlyOrNull(s.actualReturnDate),
    description: s.description,
    status: s.status,
    clarificationNote: s.clarificationNote,
    decidedByName: s.decidedById ? names.get(s.decidedById) ?? null : null,
    decidedAt: isoOrNull(s.decidedAt),
    decisionNote: s.decisionNote,
    createdAt: iso(s.createdAt),
    attachments: canSeeAttachments ? s.attachments.map((a) => attachmentDto(a, files)) : [],
    attachmentCount: s.attachments.length,
  };
}

export function attachmentDto(a: { id: string; fileId: string }, files: Map<string, { originalName: string; mimeType: string }>): AttachmentDto {
  const f = files.get(a.fileId);
  return { id: a.id, fileId: a.fileId, fileName: f?.originalName ?? 'attachment', mimeType: f?.mimeType ?? 'application/octet-stream' };
}

// ── Documents ───────────────────────────────────────────

export function documentDto(
  d: { id: string; type: DocumentDto['type']; title: string; expiresOn: Date | null; fileId: string; createdAt: Date },
  file: { originalName: string; mimeType: string; sizeBytes: number } | undefined,
): DocumentDto {
  return {
    id: d.id,
    type: d.type,
    title: d.title,
    expiresOn: dateOnlyOrNull(d.expiresOn),
    fileId: d.fileId,
    fileName: file?.originalName ?? 'document',
    mimeType: file?.mimeType ?? 'application/octet-stream',
    sizeBytes: file?.sizeBytes ?? 0,
    createdAt: iso(d.createdAt),
  };
}
