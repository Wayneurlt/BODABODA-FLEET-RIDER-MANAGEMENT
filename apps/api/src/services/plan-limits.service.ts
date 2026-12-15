import { HttpStatus, Injectable } from '@nestjs/common';
import type { SubscriptionSummary } from '@bodamanager/shared';
import { AppException } from '../common/errors';
import { iso, isoOrNull, money } from '../common/format';
import type { Db } from '../common/prisma.service';

@Injectable()
export class PlanLimitsService {
  async currentSubscription(db: Db, organizationId: string) {
    return db.subscription.findFirst({
      where: { organizationId, status: { in: ['TRIALING', 'ACTIVE', 'PAST_DUE'] } },
      orderBy: { createdAt: 'desc' },
      include: { plan: true },
    });
  }

  async usage(db: Db, organizationId: string) {
    const [motorbikes, riders, sub] = await Promise.all([
      db.motorbike.count({ where: { organizationId, archivedAt: null, status: { notIn: ['SOLD', 'RETIRED'] } } }),
      db.rider.count({ where: { organizationId, archivedAt: null, status: { not: 'TERMINATED' } } }),
      this.currentSubscription(db, organizationId),
    ]);
    return { motorbikes, riders, maxMotorbikes: sub?.plan.maxMotorbikes ?? null, maxRiders: sub?.plan.maxRiders ?? null };
  }

  /** 402 PLAN_LIMIT_REACHED when adding one more would exceed the plan. */
  async assertCanAdd(db: Db, organizationId: string, what: 'riders' | 'motorbikes'): Promise<void> {
    const u = await this.usage(db, organizationId);
    const max = what === 'riders' ? u.maxRiders : u.maxMotorbikes;
    const current = what === 'riders' ? u.riders : u.motorbikes;
    if (max !== null && current >= max) {
      throw new AppException(
        'PLAN_LIMIT_REACHED',
        `Your plan allows ${max} ${what === 'riders' ? 'riders' : 'motorbikes'}. Upgrade your plan to add more.`,
        HttpStatus.PAYMENT_REQUIRED,
        { limit: max, current },
      );
    }
  }
}

export function subscriptionSummary(s: {
  id: string;
  status: SubscriptionSummary['status'];
  billingCycle: SubscriptionSummary['billingCycle'];
  amount: { toString(): string };
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  trialEndsAt: Date | null;
  plan: { id: string; code: string; name: string };
}): SubscriptionSummary {
  return {
    id: s.id,
    plan: { id: s.plan.id, code: s.plan.code, name: s.plan.name },
    status: s.status,
    billingCycle: s.billingCycle,
    amount: money(s.amount),
    currentPeriodStart: iso(s.currentPeriodStart),
    currentPeriodEnd: iso(s.currentPeriodEnd),
    trialEndsAt: isoOrNull(s.trialEndsAt),
  };
}
