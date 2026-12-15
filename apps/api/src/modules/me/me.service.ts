import { Injectable } from '@nestjs/common';
import { maskNationalId, type RiderProfileDto } from '@bodamanager/shared';
import type { z } from 'zod';
import type { updateOwnProfileSchema } from '@bodamanager/validation';
import type { RiderContext } from '../../common/context';
import { conflict, notFound } from '../../common/errors';
import { dateOnly, dateOnlyOrNull, motorbikeRef, MOTORBIKE_REF_SELECT } from '../../common/format';
import { PrismaService } from '../../common/prisma.service';
import { AuditService } from '../../services/audit.service';
import { scheduleDto } from '../../services/mappers';
import { RidersService } from '../riders/riders.service';

@Injectable()
export class MeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly riders: RidersService,
  ) {}

  async profile(ctx: RiderContext): Promise<RiderProfileDto> {
    const r = await this.prisma.rider.findFirst({
      where: { id: ctx.riderId, organizationId: ctx.organizationId },
      include: {
        organization: { select: { name: true } },
        assignments: { where: { endsAt: null }, include: { motorbike: { select: MOTORBIKE_REF_SELECT } }, take: 1 },
        schedules: { where: { effectiveTo: null }, take: 1 },
      },
    });
    if (!r) throw notFound('Rider');
    // Riders never see medical documents through the profile; those live on their sick-off requests.
    const documents = await this.riders.documents(ctx, r.id, false);
    return {
      id: r.id,
      riderCode: r.riderCode,
      fullName: r.fullName,
      phone: r.phone,
      email: r.email,
      nationalIdMasked: maskNationalId(r.nationalId),
      dateOfBirth: dateOnlyOrNull(r.dateOfBirth),
      emergencyContactName: r.emergencyContactName,
      emergencyContactPhone: r.emergencyContactPhone,
      emergencyContactRelation: r.emergencyContactRelation,
      residentialArea: r.residentialArea,
      employedOn: dateOnly(r.employedOn),
      status: r.status,
      licenceNumber: r.licenceNumber,
      licenceExpiry: dateOnlyOrNull(r.licenceExpiry),
      motorbike: r.assignments[0] ? motorbikeRef(r.assignments[0].motorbike) : null,
      schedule: r.schedules[0] ? scheduleDto(r.schedules[0]) : null,
      organizationName: r.organization.name,
      documents,
    };
  }

  /** A rider may change contact details only (USER_ROLES §3). Phone/email are also their sign-in identity. */
  async updateProfile(ctx: RiderContext, input: z.output<typeof updateOwnProfileSchema>): Promise<RiderProfileDto> {
    await this.prisma.tx(async (tx) => {
      const before = await tx.rider.findUniqueOrThrow({ where: { id: ctx.riderId } });
      if (input.phone && input.phone !== before.phone) {
        const [riderClash, userClash] = await Promise.all([
          tx.rider.findFirst({ where: { organizationId: ctx.organizationId, phone: input.phone, id: { not: ctx.riderId } } }),
          tx.user.findFirst({ where: { phone: input.phone, id: { not: ctx.userId } } }),
        ]);
        if (riderClash || userClash) throw conflict('CONFLICT', 'That phone number is already in use', { fields: { phone: 'That phone number is already in use' } });
      }
      if (input.email && input.email !== before.email) {
        const clash = await tx.user.findFirst({ where: { email: input.email, id: { not: ctx.userId } } });
        if (clash) throw conflict('CONFLICT', 'That email is already in use', { fields: { email: 'That email is already in use' } });
      }
      const data = {
        ...(input.phone ? { phone: input.phone } : {}),
        ...(input.email !== undefined ? { email: input.email || null } : {}),
        ...(input.emergencyContactName ? { emergencyContactName: input.emergencyContactName } : {}),
        ...(input.emergencyContactPhone ? { emergencyContactPhone: input.emergencyContactPhone } : {}),
        ...(input.emergencyContactRelation !== undefined ? { emergencyContactRelation: input.emergencyContactRelation || null } : {}),
        ...(input.residentialArea !== undefined ? { residentialArea: input.residentialArea || null } : {}),
      };
      const after = await tx.rider.update({ where: { id: ctx.riderId }, data });
      if (data.phone || data.email !== undefined) {
        await tx.user.update({ where: { id: ctx.userId }, data: { ...(data.phone ? { phone: data.phone } : {}), ...(data.email !== undefined ? { email: data.email } : {}) } });
      }
      await this.audit.record(tx, ctx, {
        action: 'rider.profile.update',
        entityType: 'Rider',
        entityId: ctx.riderId,
        before: { ...before, nationalId: maskNationalId(before.nationalId) },
        after: { ...after, nationalId: maskNationalId(after.nationalId) },
      });
    });
    return this.profile(ctx);
  }
}
