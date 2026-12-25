import { HttpStatus, Injectable } from '@nestjs/common';
import { fromCents, toCents, type BikeBillingState, type Cents, type SubscriptionSummary } from '@endeshapay/shared';
import type { BillingCycle } from '@endeshapay/database';
import { AppException } from '../common/errors';
import { iso, isoOrNull, money } from '../common/format';
import { PlatformSettingsCache } from '../common/platform-settings.cache';
import { ClockService, type Db } from '../common/prisma.service';

/** A lapsed paid period stays usable (PAST_DUE) for this long before it expires. */
export const PAST_DUE_GRACE_DAYS = 7;

/** The plan owners pay on: a price per bike, monthly or yearly. */
export const PER_BIKE_PLAN = 'PER_BIKE';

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

/** Days a bike keeps working after its paid time runs out, before it is locked. */
export const BIKE_GRACE_DAYS = 3;
/** A paid bike is "due soon" this many days before its time runs out. */
export const BIKE_DUE_SOON_DAYS = 3;
const DAY_MS = 86_400_000;

/** How bikes are billed in one business right now. */
export interface BikeBillingContext {
  /** Billing switched on by the admin. */
  enforced: boolean;
  /** Each bike is paid for on its own: the per-bike price, or an older plan that has run out. */
  perBike: boolean;
  /** In the free trial: no bike is locked. */
  trial: boolean;
  trialEndsAt: Date | null;
  now: Date;
}

/** Where one bike stands: paid, running out, in its grace days, or locked. */
export function bikeBillingState(paidUntil: Date | null, c: BikeBillingContext): BikeBillingState {
  const now = c.now.getTime();
  if (paidUntil && paidUntil.getTime() > now) return paidUntil.getTime() - now <= BIKE_DUE_SOON_DAYS * DAY_MS ? 'DUE_SOON' : 'PAID';
  if (!c.enforced || !c.perBike || c.trial) return 'TRIAL';
  if (paidUntil && paidUntil.getTime() + BIKE_GRACE_DAYS * DAY_MS > now) return 'GRACE';
  return 'LOCKED';
}

/** When a bike's grace days end, for a bike whose time has run out. */
export function bikeGraceEnds(paidUntil: Date | null, state: BikeBillingState): Date | null {
  return state === 'GRACE' && paidUntil ? new Date(paidUntil.getTime() + BIKE_GRACE_DAYS * DAY_MS) : null;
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

  /**
   * How bikes are billed in this business now. On the per-bike price (or once an older plan has
   * run out) each bike is paid for on its own; while an older plan is paid for, no bike is locked.
   */
  async bikeContext(db: Db, organizationId: string): Promise<BikeBillingContext> {
    const now = this.clock.now();
    const [sub, platform] = await Promise.all([
      db.subscription.findFirst({ where: { organizationId, status: { not: 'CANCELLED' } }, orderBy: { createdAt: 'desc' }, include: { plan: true } }),
      this.settings.get(),
    ]);
    const olderPlanLive = !!sub && sub.plan.code !== PER_BIKE_PLAN && sub.status !== 'TRIALING' && subscriptionLive(sub, now);
    const trial = !!sub && sub.status === 'TRIALING' && sub.currentPeriodEnd > now;
    return { enforced: platform.billingEnforced, perBike: !olderPlanLive, trial, trialEndsAt: trial ? sub.currentPeriodEnd : null, now };
  }

  /**
   * 402 BIKE_NOT_PAID when the bike is locked: never paid for (after the trial), or its time ran
   * out more than the grace days ago. A locked bike cannot get a rider or take payments.
   */
  async assertBikeUsable(db: Db, organizationId: string, bike: { registrationNumber: string; paidUntil: Date | null }, who: 'owner' | 'rider' = 'owner'): Promise<void> {
    const state = bikeBillingState(bike.paidUntil, await this.bikeContext(db, organizationId));
    if (state !== 'LOCKED') return;
    throw new AppException(
      'BIKE_NOT_PAID',
      who === 'rider'
        ? `${bike.registrationNumber} is locked until your boss pays for it on EndeshaPay. Ask them to pay, then send your payment.`
        : `${bike.registrationNumber} is not paid for. Pay for it in Billing to use it again.`,
      HttpStatus.PAYMENT_REQUIRED,
      { registrationNumber: bike.registrationNumber },
    );
  }

  async usage(db: Db, organizationId: string) {
    const [motorbikes, riders, sub, platform] = await Promise.all([
      db.motorbike.count({ where: billableBikesWhere(organizationId) }),
      db.rider.count({ where: { organizationId, archivedAt: null, status: { not: 'TERMINATED' } } }),
      this.currentSubscription(db, organizationId),
      this.settings.get(),
    ]);
    // While billing is off (EndeshaPay is free for now) plans set no limits.
    const enforced = platform.billingEnforced;
    // Per bike: any number of bikes and riders; a bike not paid for is locked, not refused.
    // An older plan keeps its limits while it is paid for; once it runs out, bikes are billed one by one.
    const olderPlanLive = enforced && !!sub && sub.plan.code !== PER_BIKE_PLAN && subscriptionLive(sub, this.clock.now());
    return {
      motorbikes,
      riders,
      live: true,
      maxMotorbikes: olderPlanLive ? (sub.plan.maxMotorbikes ?? null) : null,
      maxRiders: olderPlanLive ? (sub.plan.maxRiders ?? null) : null,
      billingEnforced: enforced,
      perBike: !olderPlanLive,
    };
  }

  /** 402 PLAN_LIMIT_REACHED when an older plan, still paid for, allows no more. Per bike, adding is never refused. */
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
