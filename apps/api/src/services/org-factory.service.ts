import { HttpStatus, Injectable } from '@nestjs/common';
import { randomBytes, randomInt } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import type { BillingCycle, SubscriptionPlan } from '@endeshapay/database';
import { slugify } from '@endeshapay/shared';
import { AppException, conflict } from '../common/errors';
import { ClockService, type Tx } from '../common/prisma.service';
import { PER_BIKE_PLAN } from './plan-limits.service';

const ARGON = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (password: string) => hash(password, ARGON);
export const verifyPassword = (passwordHash: string, password: string) => verify(passwordHash, password).catch(() => false);

/** 10-character temporary password (letters + digits, no look-alikes) that satisfies the password policy. */
export function temporaryPassword(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const chars = [
    ...Array.from({ length: 6 }, () => letters[randomInt(letters.length)]),
    ...Array.from({ length: 4 }, () => digits[randomInt(digits.length)]),
  ];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars.join('');
}

export const DEFAULT_LEAVE_TYPES = [
  { code: 'ANNUAL', name: 'Annual leave', waivesRemittance: true, maxDaysPerYear: 21, requiresDocument: false },
  { code: 'SICK', name: 'Sick leave', waivesRemittance: true, maxDaysPerYear: null, requiresDocument: false },
  { code: 'EMERGENCY', name: 'Emergency leave', waivesRemittance: true, maxDaysPerYear: 5, requiresDocument: false },
  { code: 'COMPASSIONATE', name: 'Compassionate leave', waivesRemittance: true, maxDaysPerYear: 7, requiresDocument: false },
  { code: 'UNPAID', name: 'Unpaid leave', waivesRemittance: true, maxDaysPerYear: null, requiresDocument: false },
  { code: 'PARENTAL', name: 'Maternity / paternity leave', waivesRemittance: true, maxDaysPerYear: 90, requiresDocument: true },
];

export interface NewOrganization {
  name: string;
  timezone?: string;
  phone?: string | null;
  email?: string | null;
  owner: { fullName: string; phone: string; email?: string | null; passwordHash: string; mustChangePassword: boolean };
  plan: SubscriptionPlan | null;
  billingCycle?: BillingCycle;
  trialDays?: number;
  createdById?: string | null;
}

@Injectable()
export class OrgFactoryService {
  constructor(private readonly clock: ClockService) {}

  async assertIdentityFree(tx: Tx, phone: string, email?: string | null): Promise<void> {
    const existing = await tx.user.findFirst({ where: { OR: [{ phone }, ...(email ? [{ email }] : [])] }, select: { phone: true, email: true } });
    if (existing) {
      const field = existing.phone === phone ? 'phone' : 'email';
      throw new AppException('CONFLICT', `An account with this ${field} already exists`, HttpStatus.CONFLICT, {
        fields: { [field]: `An account with this ${field} already exists` },
      });
    }
  }

  async uniqueSlug(tx: Tx, name: string): Promise<string> {
    const base = slugify(name) || 'org';
    for (let i = 0; i < 5; i++) {
      const slug = i === 0 ? base : `${base}-${randomBytes(2).toString('hex')}`;
      if (!(await tx.organization.findUnique({ where: { slug } }))) return slug;
    }
    throw conflict('CONFLICT', 'Could not allocate an organisation address. Try a different name.');
  }

  /** Organisation + settings + owner + membership + default leave types + subscription, in the caller's transaction. */
  async create(tx: Tx, input: NewOrganization) {
    await this.assertIdentityFree(tx, input.owner.phone, input.owner.email);
    const now = this.clock.now();
    const trialDays = input.trialDays ?? input.plan?.trialDays ?? 14;
    const trialing = trialDays > 0;
    const trialEndsAt = trialing ? new Date(now.getTime() + trialDays * 86_400_000) : null;

    const org = await tx.organization.create({
      data: {
        name: input.name,
        slug: await this.uniqueSlug(tx, input.name),
        status: trialing ? 'TRIAL' : 'ACTIVE',
        timezone: input.timezone ?? 'Africa/Nairobi',
        phone: input.phone ?? input.owner.phone,
        email: input.email ?? input.owner.email ?? null,
        trialEndsAt,
        createdAt: now,
        settings: { create: {} },
        leaveTypes: { create: DEFAULT_LEAVE_TYPES.map((t) => ({ ...t, createdAt: now })) },
      },
    });
    const owner = await tx.user.create({
      data: {
        fullName: input.owner.fullName,
        phone: input.owner.phone,
        email: input.owner.email ?? null,
        passwordHash: input.owner.passwordHash,
        mustChangePassword: input.owner.mustChangePassword,
        createdAt: now,
      },
    });
    await tx.membership.create({ data: { userId: owner.id, organizationId: org.id, role: 'OWNER', createdAt: now } });

    if (input.plan) {
      const cycle = input.billingCycle ?? 'MONTHLY';
      const periodEnd = trialing ? trialEndsAt! : addCycle(now, cycle);
      await tx.subscription.create({
        data: {
          organizationId: org.id,
          planId: input.plan.id,
          status: trialing ? 'TRIALING' : 'ACTIVE',
          billingCycle: cycle,
          // Per bike: nothing is owed until bikes are paid for after the trial.
          amount: input.plan.code === PER_BIKE_PLAN ? 0 : cycle === 'ANNUAL' ? input.plan.annualPrice : input.plan.monthlyPrice,
          currency: input.plan.currency,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          trialEndsAt,
          createdById: input.createdById ?? null,
          createdAt: now,
        },
      });
    }
    return { org, owner };
  }
}

export function addCycle(from: Date, cycle: BillingCycle): Date {
  const d = new Date(from.getTime());
  if (cycle === 'ANNUAL') d.setUTCFullYear(d.getUTCFullYear() + 1);
  else d.setUTCMonth(d.getUTCMonth() + 1);
  return d;
}
