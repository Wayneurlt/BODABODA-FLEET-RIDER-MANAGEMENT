import { HttpStatus, Injectable } from '@nestjs/common';
import type { Prisma } from '@bodamanager/database';
import type { AddMemberResponse, MemberDto } from '@bodamanager/shared';
import type { z } from 'zod';
import type { addMemberSchema } from '@bodamanager/validation';
import type { TenantContext } from '../../common/context';
import { AppException, forbidden, invalidTransition, notFound } from '../../common/errors';
import { iso, isoOrNull } from '../../common/format';
import { ClockService, PrismaService, type Tx } from '../../common/prisma.service';
import { AuditService } from '../../services/audit.service';
import { hashPassword, temporaryPassword } from '../../services/org-factory.service';

const MEMBER_INCLUDE = {
  user: {
    select: {
      id: true,
      fullName: true,
      phone: true,
      email: true,
      lastLoginAt: true,
      platformRole: true,
      rider: { select: { id: true } },
      _count: { select: { memberships: { where: { status: 'ACTIVE' } } } },
    },
  },
} satisfies Prisma.MembershipInclude;

type MemberRow = Prisma.MembershipGetPayload<{ include: typeof MEMBER_INCLUDE }>;

const taken = (field: 'phone' | 'email', message: string) =>
  new AppException('CONFLICT', message, HttpStatus.CONFLICT, { fields: { [field]: message } });

/**
 * The organisation's team: owners and managers (rule: only owners manage members). Removing a
 * manager revokes the membership, never the account, which may belong to other organisations.
 */
@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
  ) {}

  async list(ctx: TenantContext): Promise<MemberDto[]> {
    const rows = await this.prisma.membership.findMany({
      where: { organizationId: ctx.organizationId, status: { in: ['ACTIVE', 'REVOKED'] } },
      include: MEMBER_INCLUDE,
      orderBy: [{ status: 'asc' }, { role: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map((m) => memberDto(m, ctx.organizationId));
  }

  async add(ctx: TenantContext, input: z.output<typeof addMemberSchema>): Promise<AddMemberResponse> {
    let password: string | null = null;
    const membershipId = await this.prisma.tx(async (tx) => {
      const existing = await tx.user.findFirst({ where: { phone: input.phone }, include: { rider: { select: { id: true } } } });
      if (input.email) {
        const emailOwner = await tx.user.findFirst({ where: { email: input.email }, select: { id: true } });
        if (emailOwner && emailOwner.id !== existing?.id) throw taken('email', 'Another account already uses this email');
      }
      let userId: string;
      if (existing) {
        if (existing.platformRole) throw taken('phone', 'This phone number belongs to a platform staff account');
        if (existing.rider) throw taken('phone', 'This phone number belongs to a rider account');
        userId = existing.id;
      } else {
        password = temporaryPassword();
        const user = await tx.user.create({
          data: {
            fullName: input.fullName,
            phone: input.phone,
            email: input.email ?? null,
            passwordHash: await hashPassword(password),
            mustChangePassword: true,
            createdAt: this.clock.now(),
          },
        });
        userId = user.id;
      }

      const prior = await tx.membership.findUnique({ where: { userId_organizationId: { userId, organizationId: ctx.organizationId } } });
      if (prior?.status === 'ACTIVE') throw taken('phone', 'This person is already on your team');
      const m = prior
        ? await tx.membership.update({ where: { id: prior.id }, data: { status: 'ACTIVE', role: 'MANAGER' } })
        : await tx.membership.create({ data: { userId, organizationId: ctx.organizationId, role: 'MANAGER', createdAt: this.clock.now() } });
      await this.audit.record(tx, ctx, {
        action: 'member.add',
        entityType: 'Membership',
        entityId: m.id,
        before: prior ? { status: prior.status } : null,
        after: { userId, role: 'MANAGER', status: 'ACTIVE', newAccount: !existing },
      });
      return m.id;
    });
    const m = await this.prisma.membership.findUniqueOrThrow({ where: { id: membershipId }, include: MEMBER_INCLUDE });
    return { member: memberDto(m, ctx.organizationId), credentials: password ? { phone: input.phone, temporaryPassword: password } : null };
  }

  async revoke(ctx: TenantContext, id: string): Promise<MemberDto> {
    await this.prisma.tx(async (tx) => {
      const m = await this.member(tx, ctx, id);
      if (m.role === 'OWNER') throw forbidden('Owners cannot be removed from the team');
      if (m.userId === ctx.userId) throw forbidden('You cannot remove yourself');
      if (m.status !== 'ACTIVE') throw invalidTransition('This person has already been removed');
      await tx.membership.update({ where: { id }, data: { status: 'REVOKED' } });
      // Access to this organisation ends on the next request (the scope guard checks the
      // membership). Someone with nowhere else to work is also signed out everywhere.
      if (m.user._count.memberships <= 1 && !m.user.platformRole && !m.user.rider) {
        await tx.session.updateMany({ where: { userId: m.userId, revokedAt: null }, data: { revokedAt: this.clock.now() } });
      }
      await this.audit.record(tx, ctx, { action: 'member.revoke', entityType: 'Membership', entityId: id, before: { status: 'ACTIVE' }, after: { status: 'REVOKED', userId: m.userId } });
    });
    return this.get(ctx, id);
  }

  /** Only for a manager whose sole workplace is this organisation: never someone else's owner. */
  async resetPassword(ctx: TenantContext, id: string): Promise<{ phone: string | null; temporaryPassword: string }> {
    const password = temporaryPassword();
    let phone: string | null = null;
    await this.prisma.tx(async (tx) => {
      const m = await this.member(tx, ctx, id);
      if (!memberDto(m, ctx.organizationId).canResetPassword) {
        throw forbidden('This person also works with another organisation; they can reset their own password from the sign-in page');
      }
      phone = m.user.phone;
      await tx.user.update({ where: { id: m.userId }, data: { passwordHash: await hashPassword(password), mustChangePassword: true, status: 'ACTIVE' } });
      await tx.session.updateMany({ where: { userId: m.userId, revokedAt: null }, data: { revokedAt: this.clock.now() } });
      await this.audit.record(tx, ctx, { action: 'member.reset_password', entityType: 'Membership', entityId: id, after: { userId: m.userId } });
    });
    return { phone, temporaryPassword: password };
  }

  private async get(ctx: TenantContext, id: string): Promise<MemberDto> {
    const m = await this.prisma.membership.findFirst({ where: { id, organizationId: ctx.organizationId }, include: MEMBER_INCLUDE });
    if (!m) throw notFound('Team member');
    return memberDto(m, ctx.organizationId);
  }

  private async member(tx: Tx, ctx: TenantContext, id: string): Promise<MemberRow> {
    const m = await tx.membership.findFirst({ where: { id, organizationId: ctx.organizationId }, include: MEMBER_INCLUDE });
    if (!m) throw notFound('Team member');
    return m;
  }
}

function memberDto(m: MemberRow, organizationId: string): MemberDto {
  const onlyHere = m.user._count.memberships <= (m.status === 'ACTIVE' ? 1 : 0);
  return {
    id: m.id,
    userId: m.user.id,
    fullName: m.user.fullName,
    phone: m.user.phone,
    email: m.user.email,
    role: m.role,
    status: m.status === 'ACTIVE' ? 'ACTIVE' : 'REVOKED',
    lastLoginAt: isoOrNull(m.user.lastLoginAt),
    createdAt: iso(m.createdAt),
    canResetPassword:
      m.organizationId === organizationId && m.role === 'MANAGER' && m.status === 'ACTIVE' && onlyHere && !m.user.platformRole && !m.user.rider,
  };
}
