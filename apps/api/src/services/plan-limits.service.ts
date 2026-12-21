import { HttpStatus, Injectable } from '@nestjs/common';
import type { SubscriptionSummary } from '@endeshapay/shared';
import { AppException } from '../common/errors';
import { iso, isoOrNull, money } from '../common/format';
import { PlatformSettingsCache } from '../common/platform-settings.cache';
import { ClockService, type Db } from '../common/prisma.service';

/** A lapsed paid period stays usable (PAST_DUE) for this long before it expires. */
export const PAST_DUE_GRACE_DAYS = 7;

/**
 * Whether a subscription still counts at `now`, judged from its dates as well as its status:
 * the job that moves lapsed subscriptions to EXPIRED runs periodically (and not at all where
 * jobs are disabled), so the status alone can lag.
 */
export function subscriptionLive(s: { status: string; currentPeriodEnd: Date }, now: Date): boolean {
  if (s.status === 'TRIALING') return s.currentPeriodEnd >= now;
  if (s.status === 'ACTIVE' || s.status === 'PAST_DUE') return s.currentPeriodEnd.getTime() + PAST_DUE_GRACE_DAYS * 86_400_000 >= now.getTime();
  return false;
}

@Injectable()
export class PlanLimitsService {
  constructor(
    private readonly clock: ClockService,
    private readonly settings: PlatformSettingsCache,
  ) {}

  async currentSubscription(db: Db, organizationId: string) {
    return db.subscription.findFirst({
      where: { organizationId, status: { in: ['TRIALING', 'ACTIVE', 'PAST_DUE'] } },
      orderBy: { createdAt: 'desc' },
      include: { plan: true },
    });
  }

  async usage(db: Db, organizationId: string) {
    const [motorbikes, riders, sub, platform] = await Promise.all([
      db.motorbike.count({ where: { organizationId, archivedAt: null, status: { notIn: ['SOLD', 'RETIRED'] } } }),
      db.rider.count({ where: { organizationId, archivedAt: null, status: { not: 'TERMINATED' } } }),
      this.currentSubscription(db, organizationId),
      this.settings.get(),
    ]);
    // While billing is off (EndeshaPay is free for now) nothing expires and plans set no limits.
    const enforced = platform.billingEnforced;
    return {
      motorbikes,
      riders,
      live: !enforced || (!!sub && subscriptionLive(sub, this.clock.now())),
      maxMotorbikes: enforced ? (sub?.plan.maxMotorbikes ?? null) : null,
      maxRiders: enforced ? (sub?.plan.maxRiders ?? null) : null,
      billingEnforced: enforced,
    };
  }

  /**
   * 402 SUBSCRIPTION_INACTIVE when the trial or subscription has ended (existing riders and
   * motorbikes keep working; nothing new is added), and 402 PLAN_LIMIT_REACHED when adding
   * one more would exceed the plan.
   */
  async assertCanAdd(db: Db, organizationId: string, what: 'riders' | 'motorbikes'): Promise<void> {
    const u = await this.usage(db, organizationId);
    if (!u.live) {
      throw new AppException(
        'SUBSCRIPTION_INACTIVE',
        `Your subscription has ended. Renew it to add ${what === 'riders' ? 'riders' : 'motorbikes'}.`,
        HttpStatus.PAYMENT_REQUIRED,
      );
    }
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
