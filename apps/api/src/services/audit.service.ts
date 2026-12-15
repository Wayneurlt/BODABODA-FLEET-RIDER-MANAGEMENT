import { Injectable } from '@nestjs/common';
import type { Prisma } from '@bodamanager/database';
import { actorRole, actorUserId, type ActorContext } from '../common/context';
import { snapshot } from '../common/format';
import { PrismaService, type Db } from '../common/prisma.service';

export interface AuditEntry {
  action: string; // e.g. payment.approve
  entityType: string; // e.g. Payment
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  /** Override organisation (platform actions on an org). */
  organizationId?: string | null;
}

/** Append-only audit trail. Call inside the caller's transaction so the log commits with the change. */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(db: Db, ctx: ActorContext, entry: AuditEntry): Promise<void> {
    const organizationId =
      entry.organizationId !== undefined ? entry.organizationId : ctx.kind === 'platform' ? null : ctx.organizationId;
    await db.auditLog.create({
      data: {
        organizationId,
        actorUserId: actorUserId(ctx),
        actorRole: actorRole(ctx),
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        before: (snapshot(entry.before) ?? undefined) as Prisma.InputJsonValue | undefined,
        after: (snapshot(entry.after) ?? undefined) as Prisma.InputJsonValue | undefined,
        ip: ctx.meta.ip,
        userAgent: ctx.meta.userAgent,
        requestId: ctx.meta.requestId,
      },
    });
  }
}

const ACTION_LABELS: Record<string, string> = {
  'rider.create': 'registered rider',
  'rider.update': 'updated rider',
  'rider.status': 'changed rider status',
  'rider.reset_password': 'reset rider password',
  'rider.photo': 'updated rider photo',
  'rider.document.upload': 'uploaded a rider document',
  'motorbike.create': 'registered motorbike',
  'motorbike.update': 'updated motorbike',
  'motorbike.status': 'changed motorbike status',
  'motorbike.document.upload': 'uploaded a motorbike document',
  'assignment.create': 'assigned rider to motorbike',
  'assignment.end': 'ended assignment',
  'schedule.create': 'set remittance schedule',
  'obligation.adjust': 'adjusted an obligation',
  'payment.declare': 'declared a payment',
  'payment.record': 'recorded a payment',
  'payment.approve': 'approved a payment',
  'payment.reject': 'rejected a payment',
  'payment.dispute': 'disputed a payment',
  'payment.uphold': 'upheld a rejection',
  'payment.reverse': 'reversed a payment',
  'payment.credit_applied': 'applied rider credit',
  'attendance.mark': 'marked attendance',
  'attendance.correct': 'corrected attendance',
  'leave.apply': 'applied for leave',
  'leave.approve': 'approved leave',
  'leave.reject': 'rejected leave',
  'leave.cancel': 'cancelled leave',
  'sickoff.report': 'reported sick',
  'sickoff.approve': 'approved sick-off',
  'sickoff.reject': 'rejected sick-off',
  'sickoff.clarify': 'asked for sick-off details',
  'sickoff.respond': 'answered a sick-off question',
  'sickoff.return': 'recorded return from sick-off',
  'maintenance.record': 'recorded maintenance',
  'maintenance.update': 'updated maintenance',
  'maintenance.schedule': 'set a service schedule',
  'expense.create': 'recorded an expense',
  'expense.void': 'voided an expense',
  'incident.create': 'reported an incident',
  'incident.update': 'updated an incident',
  'announcement.create': 'posted an announcement',
  'org.update': 'updated organisation details',
  'org.settings': 'changed settings',
  'leavetype.create': 'added a leave type',
  'leavetype.update': 'updated a leave type',
  'file.medical_access': 'opened a medical document',
};

export function describeAction(action: string): string {
  return ACTION_LABELS[action] ?? action.replace(/[._]/g, ' ');
}
