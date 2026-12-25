import { HttpStatus, Injectable } from '@nestjs/common';
import { fromCents, toCents, type Cents, type SubscriptionSummary } from '@endeshapay/shared';
import type { BillingCycle } from '@endeshapay/database';
import { AppException } from '../common/errors';
import { iso, isoOrNull, money } from '../common/format';
import { PlatformSettingsCache } from '../common/platform-settings.cache';
import { ClockService, type Db } from '../common/prisma.service';

/** A lapsed paid period stays usable (PAST_DUE) for this long before it expires. */
export const PAST_DUE_GRACE_DAYS = 7;

/** The plan owners pay on: a price per bike, monthly or yearly. */
export const PER_BIKE_PLAN = 'PER_BIKE';

/** The smallest online charge (KES 10), unless a bike costs less than that. */
const MIN_CHARGE_CENTS = 1_000;

type DecimalLike = { toString(): string };

/** Price per bike: the admin's special price for this owner where set, else the plan's. */
export function perBikePrices(
  sub: { customMonthlyPrice: DecimalLike | null; customAnnualPrice: DecimalLike | null } | null,
  plan: { monthlyPrice: DecimalLike; annualPrice: DecimalLike },
): { monthly: Cents; annual: Cents; custom: boolean } {
  return {
    monthly: toCents(sub?.customMonthlyPrice ?? plan.monthlyPrice),
    annual: toCents(sub?.customAnnualPrice ?? plan.annualPrice),
    custom: !!(sub && (sub.customMonthlyPrice !== null || sub.customAnnualPrice !== null)),
  };
}

/**
 * What `bikes` more bikes cost from `now` to the end of the paid period: the per-bike price for
 * the cycle times the share of the owner's own month (or year) that is left, rounded up to whole
 * shillings. The month is the real one that ends with the period (28 to 31 days), so a bike added
 * on the first day of a period costs exactly the monthly price.
 */
export function proratedCents(unitCents: Cents, cycle: BillingCycle, now: Date, periodEnd: Date, bikes = 1): Cents {
  const left = periodEnd.getTime() - now.getTime();
  if (left <= 0 || unitCents <= 0) return 0;
  const cycleStart = new Date(periodEnd.getTime());
  if (cycle === 'ANNUAL') cycleStart.setUTCFullYear(cycleStart.getUTCFullYear() - 1);
  else cycleStart.setUTCMonth(cycleStart.getUTCMonth() - 1);
  const cycleMs = periodEnd.getTime() - cycleStart.getTime();
  const each = Math.ceil((unitCents * left) / cycleMs / 100) * 100;
  return Math.max(Math.min(MIN_CHARGE_CENTS, unitCents), each) * bikes;
}

/** Bikes that count for billing: in the fleet, not sold or retired. */
export const billableBikesWhere = (organizationId: string) => ({ organizationId, archivedAt: null, status: { notIn: ['SOLD' as const, 'RETIRED' as const] } });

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
      db.motorbike.count({ where: billableBikesWhere(organizationId) }),
      db.rider.count({ where: { organizationId, archivedAt: null, status: { not: 'TERMINATED' } } }),
      this.currentSubscription(db, organizationId),
      this.settings.get(),
    ]);
    // While billing is off (EndeshaPay is free for now) nothing expires and plans set no limits.
    const enforced = platform.billingEnforced;
    // Per-bike plan: unlimited in the trial, then as many bikes as are paid for. Riders are never limited.
    const perBike = sub?.plan.code === PER_BIKE_PLAN;
    return {
      motorbikes,
      riders,
      live: !enforced || (!!sub && subscriptionLive(sub, this.clock.now())),
      maxMotorbikes: !enforced ? null : perBike ? (sub.status === 'TRIALING' ? null : sub.bikes) : (sub?.plan.maxMotorbikes ?? null),
      maxRiders: enforced && !perBike ? (sub?.plan.maxRiders ?? null) : null,
      billingEnforced: enforced,
      perBike,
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
    if (max !== null && current >= max && what === 'motorbikes' && u.perBike) {
      throw new AppException(
        'BIKE_NOT_PAID',
        max === 1 ? 'You have paid for 1 bike. Pay for one more bike to add it.' : `You have paid for ${max} bikes. Pay for one more bike to add it.`,
        HttpStatus.PAYMENT_REQUIRED,
        { limit: max, current },
      );
    }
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
  bikes: number;
  customMonthlyPrice: DecimalLike | null;
  customAnnualPrice: DecimalLike | null;
  plan: { id: string; code: string; name: string; monthlyPrice: DecimalLike; annualPrice: DecimalLike };
}): SubscriptionSummary {
  const price = perBikePrices(s, s.plan);
  return {
    id: s.id,
    plan: { id: s.plan.id, code: s.plan.code, name: s.plan.name },
    status: s.status,
    billingCycle: s.billingCycle,
    amount: money(s.amount),
    currentPeriodStart: iso(s.currentPeriodStart),
    currentPeriodEnd: iso(s.currentPeriodEnd),
    trialEndsAt: isoOrNull(s.trialEndsAt),
    bikes: s.bikes,
    pricePerBike: { monthly: fromCents(price.monthly), annual: fromCents(price.annual) },
    customPrice: price.custom,
  };
}
