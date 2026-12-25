import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { z } from 'zod';
import type { BillingCycle, SubscriptionPlan } from '@endeshapay/database';
import {
  fromCents,
  toCents,
  type BikeBillingState,
  type BillingBike,
  type BillingCheckoutResult,
  type BillingOverview,
  type BillingVerifyResult,
  type SubscriptionPaymentDto,
} from '@endeshapay/shared';
import type { billingCheckoutSchema } from '@endeshapay/validation';
import type { TenantContext } from '../../common/context';
import { AppException, notFound } from '../../common/errors';
import { iso, isoOrNull, money } from '../../common/format';
import { PlatformSettingsCache } from '../../common/platform-settings.cache';
import { ClockService, PrismaService, type Db } from '../../common/prisma.service';
import { env } from '../../config/env';
import { NotificationService } from '../../services/notification.service';
import { addCycle } from '../../services/org-factory.service';
import {
  BIKE_GRACE_DAYS,
  bikeBillingState,
  bikeGraceEnds,
  billableBikesWhere,
  PER_BIKE_PLAN,
  perBikePrices,
  PlanLimitsService,
  subscriptionLive,
} from '../../services/plan-limits.service';
import { paystackInitialize, PaystackError, paystackSignatureValid, paystackVerify, type PaystackTransaction } from './paystack';

/** Which bikes show first: those that need paying, then by the date they run out. */
const STATE_ORDER: Record<BikeBillingState, number> = { LOCKED: 0, GRACE: 1, DUE_SOON: 2, TRIAL: 3, PAID: 4 };

/**
 * Gives each bike one more month (or year), from its own date: from the day its paid time ends if
 * that is still ahead, else from now. In the free trial the time starts when the trial ends, so no
 * free day is lost. Returns the earliest start and the latest end, for the payment record.
 */
export async function extendBikes(
  db: Db,
  organizationId: string,
  motorbikeIds: string[],
  cycle: BillingCycle,
  now: Date,
  trialEndsAt: Date | null,
): Promise<{ start: Date; end: Date; count: number }> {
  const bikes = await db.motorbike.findMany({ where: { organizationId, id: { in: motorbikeIds } }, select: { id: true, paidUntil: true } });
  let start: Date | null = null;
  let end: Date | null = null;
  for (const b of bikes) {
    let from = now;
    if (trialEndsAt && trialEndsAt > from) from = trialEndsAt;
    if (b.paidUntil && b.paidUntil > from) from = b.paidUntil;
    const until = addCycle(from, cycle);
    await db.motorbike.update({ where: { id: b.id }, data: { paidUntil: until } });
    if (!start || from < start) start = from;
    if (!end || until > end) end = until;
  }
  return { start: start ?? now, end: end ?? now, count: bikes.length };
}

/** The `count` bikes that run out first (never paid for first): what a payment for N bikes covers. */
export async function bikesRunningOutFirst(db: Db, organizationId: string, count: number): Promise<string[]> {
  if (count <= 0) return [];
  const rows = await db.motorbike.findMany({
    where: billableBikesWhere(organizationId),
    orderBy: [{ paidUntil: { sort: 'asc', nulls: 'first' } }, { createdAt: 'asc' }],
    take: count,
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

/**
 * Per-bike billing, paid online through Paystack.
 *
 * Each bike is paid for on its own, a month or a year at a time, from the day it is paid for: a
 * bike paid for on 11 December runs to 11 January. The owner pays for a new bike when adding it,
 * and pays again for whichever bikes they choose, as many at once as they like. A bike whose time
 * has run out keeps working for a few grace days, then is locked: no rider, no payments. A payment
 * is applied once, when Paystack confirms it: from the owner's browser coming back (verify) or
 * from Paystack's webhook, whichever is first.
 */
@Injectable()
export class BillingService {
  private readonly logger = new Logger('Billing');

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly settings: PlatformSettingsCache,
    private readonly notifications: NotificationService,
    private readonly limits: PlanLimitsService,
  ) {}

  private get secret(): string | undefined {
    return env().PAYSTACK_SECRET_KEY;
  }

  /** The owner's current subscription: the newest one that was not cancelled. */
  private latest(db: Db, organizationId: string) {
    return db.subscription.findFirst({ where: { organizationId, status: { not: 'CANCELLED' } }, orderBy: { createdAt: 'desc' }, include: { plan: true } });
  }

  private async perBikePlan(db: Db): Promise<SubscriptionPlan> {
    const plan = await db.subscriptionPlan.findUnique({ where: { code: PER_BIKE_PLAN } });
    if (!plan) throw new AppException('INTERNAL_ERROR', 'The per-bike price list is missing. Ask the EndeshaPay team.', HttpStatus.INTERNAL_SERVER_ERROR);
    return plan;
  }

  /** Prices for this owner: their special price where the admin set one, else the per-bike plan's. */
  private async prices(db: Db, sub: Awaited<ReturnType<BillingService['latest']>>) {
    const plan = sub?.plan.code === PER_BIKE_PLAN ? sub.plan : await this.perBikePlan(db);
    return { ...perBikePrices(sub, plan), currency: plan.currency };
  }

  async overview(organizationId: string, db: Db = this.prisma): Promise<BillingOverview> {
    const [sub, rows, platform, payments, context] = await Promise.all([
      this.latest(db, organizationId),
      db.motorbike.findMany({
        where: billableBikesWhere(organizationId),
        select: { id: true, registrationNumber: true, make: true, model: true, paidUntil: true },
        orderBy: { registrationNumber: 'asc' },
      }),
      this.settings.get(),
      db.subscriptionPayment.findMany({ where: { organizationId }, orderBy: { paidAt: 'desc' }, take: 24 }),
      this.limits.bikeContext(db, organizationId),
    ]);
    const price = await this.prices(db, sub);
    const bikes: BillingBike[] = rows
      .map((b) => {
        const state = bikeBillingState(b.paidUntil, context);
        return { id: b.id, registrationNumber: b.registrationNumber, make: b.make, model: b.model, paidUntil: isoOrNull(b.paidUntil), graceEndsAt: isoOrNull(bikeGraceEnds(b.paidUntil, state)), state };
      })
      .sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || (a.paidUntil ?? '').localeCompare(b.paidUntil ?? '') || a.registrationNumber.localeCompare(b.registrationNumber));
    const olderPlanLive = !!sub && sub.plan.code !== PER_BIKE_PLAN && sub.status !== 'TRIALING' && subscriptionLive(sub, context.now);
    return {
      enforced: platform.billingEnforced,
      onlinePayments: !!this.secret,
      perBike: context.perBike,
      trial: context.trial,
      trialEndsAt: isoOrNull(context.trialEndsAt),
      olderPlan: olderPlanLive ? { name: sub.plan.name, paidUntil: iso(sub.currentPeriodEnd) } : null,
      currency: price.currency,
      pricePerBike: { monthly: fromCents(price.monthly), annual: fromCents(price.annual) },
      customPrice: price.custom,
      graceDays: BIKE_GRACE_DAYS,
      bikes,
      needsPayment: bikes.filter((b) => b.state === 'LOCKED' || b.state === 'GRACE' || b.state === 'DUE_SOON').length,
      payments: payments.map(paymentDto),
    };
  }

  async checkout(ctx: TenantContext, input: z.output<typeof billingCheckoutSchema>): Promise<BillingCheckoutResult> {
    const secret = this.secret;
    if (!secret) throw new AppException('PAYMENT_PROVIDER_UNAVAILABLE', 'Paying online is not set up yet. Please contact EndeshaPay to pay.', HttpStatus.SERVICE_UNAVAILABLE);
    if (!(await this.settings.get()).billingEnforced) {
      throw new AppException('CONFLICT', 'EndeshaPay is free right now. There is nothing to pay.', HttpStatus.CONFLICT);
    }
    const now = this.clock.now();
    const [user, org, bikes] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: ctx.userId }, select: { email: true, phone: true } }),
      this.prisma.organization.findUniqueOrThrow({ where: { id: ctx.organizationId }, select: { email: true, name: true } }),
      this.prisma.motorbike.findMany({ where: { ...billableBikesWhere(ctx.organizationId), id: { in: input.motorbikeIds } }, select: { id: true, registrationNumber: true } }),
    ]);
    if (bikes.length !== input.motorbikeIds.length) throw notFound('Motorbike');

    // Every owner has a subscription from sign-up; an organisation made without one gets one to pay on.
    let sub = await this.latest(this.prisma, ctx.organizationId);
    if (sub && sub.plan.code !== PER_BIKE_PLAN && sub.status !== 'TRIALING' && subscriptionLive(sub, now)) {
      const until = sub.currentPeriodEnd.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Nairobi' });
      throw new AppException('CONFLICT', `Your ${sub.plan.name} plan is paid until ${until}. You pay per bike after that.`, HttpStatus.CONFLICT);
    }
    if (!sub) {
      const plan = await this.perBikePlan(this.prisma);
      sub = await this.prisma.subscription.create({
        data: { organizationId: ctx.organizationId, planId: plan.id, status: 'ACTIVE', billingCycle: 'MONTHLY', amount: 0, currency: plan.currency, currentPeriodStart: now, currentPeriodEnd: now, createdAt: now },
        include: { plan: true },
      });
    }
    const price = await this.prices(this.prisma, sub);
    const unit = input.billingCycle === 'ANNUAL' ? price.annual : price.monthly;
    const amount = unit * bikes.length;
    if (amount <= 0) throw new AppException('CONFLICT', 'There is nothing to pay. Contact EndeshaPay if this looks wrong.', HttpStatus.CONFLICT);

    const reference = `EP-${randomBytes(12).toString('base64url')}`;
    const checkout = await this.prisma.billingCheckout.create({
      data: {
        organizationId: ctx.organizationId,
        subscriptionId: sub.id,
        reference,
        kind: 'BIKES',
        billingCycle: input.billingCycle,
        bikes: bikes.length,
        motorbikeIds: input.motorbikeIds,
        unitPrice: fromCents(unit),
        amount: fromCents(amount),
        currency: price.currency,
        createdById: ctx.userId,
        createdAt: now,
      },
    });

    const owner = env().OWNER_APP_URL;
    const back = input.returnTo === 'bike' && input.motorbikeIds.length === 1 ? `${owner}/motorbikes/${input.motorbikeIds[0]}` : `${owner}/billing`;
    try {
      const page = await paystackInitialize(secret, {
        // Paystack needs an e-mail. Owners without one get an address on our domain that only labels the payment.
        email: user.email ?? org.email ?? `${(user.phone ?? ctx.userId).replace(/\D/g, '') || ctx.userId}@owners.endeshapay.com`,
        amountCents: amount,
        currency: price.currency,
        reference,
        callbackUrl: back,
        metadata: {
          checkoutId: checkout.id,
          organizationId: ctx.organizationId,
          bikes: bikes.length,
          cancel_action: back,
          custom_fields: [
            { display_name: 'Fleet', variable_name: 'fleet', value: org.name },
            { display_name: 'Bikes', variable_name: 'bikes', value: bikes.length <= 5 ? bikes.map((b) => b.registrationNumber).join(', ') : `${bikes.length} bikes` },
          ],
        },
      });
      return { reference, authorizationUrl: page.authorizationUrl, amount: fromCents(amount) };
    } catch (err) {
      await this.prisma.billingCheckout.update({ where: { id: checkout.id }, data: { status: 'FAILED' } });
      this.logger.warn(`Paystack initialize failed for ${reference}: ${(err as Error).message}`);
      throw new AppException('PAYMENT_PROVIDER_UNAVAILABLE', 'Could not open the payment page. Check your connection and try again.', HttpStatus.BAD_GATEWAY);
    }
  }

  /** Called when Paystack sends the owner back: asks Paystack how the payment went and applies it. */
  async verify(ctx: TenantContext, reference: string): Promise<BillingVerifyResult> {
    const checkout = await this.prisma.billingCheckout.findUnique({ where: { reference } });
    if (!checkout || checkout.organizationId !== ctx.organizationId) throw notFound('Payment');
    const motorbikeIds = checkout.motorbikeIds;
    if (checkout.status === 'PAID') return { status: 'PAID', motorbikeIds, billing: await this.overview(ctx.organizationId) };
    const secret = this.secret;
    if (!secret) throw new AppException('PAYMENT_PROVIDER_UNAVAILABLE', 'Paying online is not set up.', HttpStatus.SERVICE_UNAVAILABLE);
    let tx: PaystackTransaction;
    try {
      tx = await paystackVerify(secret, reference);
    } catch (err) {
      this.logger.warn(`Paystack verify failed for ${reference}: ${(err as Error).message}`);
      // The webhook still applies it. Tell the owner to wait rather than fail.
      return { status: 'PENDING', motorbikeIds, billing: await this.overview(ctx.organizationId) };
    }
    const status = await this.settle(checkout.id, tx);
    return { status, motorbikeIds, billing: await this.overview(ctx.organizationId) };
  }

  /** Paystack's webhook. Only charge.success matters; the payment is re-checked with Paystack before it counts. */
  async webhook(rawBody: Buffer | undefined, signature: string | undefined, body: unknown): Promise<void> {
    const secret = this.secret;
    if (!secret || !paystackSignatureValid(secret, rawBody, signature)) {
      throw new AppException('FORBIDDEN', 'Invalid signature', HttpStatus.UNAUTHORIZED);
    }
    const event = body as { event?: string; data?: { reference?: string } };
    if (event.event !== 'charge.success' || typeof event.data?.reference !== 'string') return;
    const checkout = await this.prisma.billingCheckout.findUnique({ where: { reference: event.data.reference } });
    if (!checkout || checkout.status === 'PAID') return; // not one of ours, or already applied
    try {
      await this.settle(checkout.id, await paystackVerify(secret, checkout.reference));
    } catch (err) {
      if (err instanceof PaystackError) {
        // Answer non-2xx so Paystack retries the webhook later.
        throw new AppException('PAYMENT_PROVIDER_UNAVAILABLE', 'Could not confirm the payment with Paystack', HttpStatus.SERVICE_UNAVAILABLE);
      }
      throw err;
    }
  }

  /** Applies a confirmed payment exactly once. Returns the checkout's status afterwards. */
  private async settle(checkoutId: string, tx: PaystackTransaction): Promise<'PAID' | 'PENDING' | 'FAILED'> {
    if (tx.status === 'failed' || tx.status === 'reversed') {
      await this.prisma.billingCheckout.updateMany({ where: { id: checkoutId, status: 'PENDING' }, data: { status: 'FAILED', channel: tx.channel } });
      return 'FAILED';
    }
    if (tx.status !== 'success') return 'PENDING';

    const result = await this.prisma.tx(async (db) => {
      const checkout = await db.billingCheckout.findUniqueOrThrow({ where: { id: checkoutId } });
      if (checkout.status === 'PAID') return null;
      if (tx.reference !== checkout.reference || tx.amount !== toCents(checkout.amount) || tx.currency.toUpperCase() !== checkout.currency.toUpperCase()) {
        this.logger.error(`Paystack payment ${checkout.reference} does not match: got ${tx.amount} ${tx.currency}, expected ${toCents(checkout.amount)} ${checkout.currency}`);
        await db.billingCheckout.update({ where: { id: checkoutId }, data: { status: 'FAILED', channel: 'amount-mismatch' } });
        return 'MISMATCH' as const;
      }
      // Claim it: a second caller (webhook and browser at once) finds it already PAID and stops.
      const claimed = await db.billingCheckout.updateMany({ where: { id: checkoutId, status: { not: 'PAID' } }, data: { status: 'PAID', channel: tx.channel, paidAt: tx.paidAt ?? this.clock.now() } });
      if (claimed.count !== 1) return null;

      const sub = await db.subscription.findUniqueOrThrow({ where: { id: checkout.subscriptionId }, include: { plan: true } });
      const now = this.clock.now();
      const paidAt = tx.paidAt ?? now;
      const plan = sub.plan.code === PER_BIKE_PLAN ? sub.plan : await this.perBikePlan(db);
      const trialing = sub.status === 'TRIALING' && sub.currentPeriodEnd > now;
      // Payments started before bikes were paid for one by one carry no bike list: they cover the bikes running out first.
      const ids = checkout.motorbikeIds.length ? checkout.motorbikeIds : await bikesRunningOutFirst(db, checkout.organizationId, checkout.bikes);
      const period = await extendBikes(db, checkout.organizationId, ids, checkout.billingCycle, now, trialing ? sub.currentPeriodEnd : null);
      await db.subscription.update({
        where: { id: sub.id },
        // On the per-bike price the business itself never runs out; only bikes do.
        data: { planId: plan.id, billingCycle: checkout.billingCycle, ...(trialing ? {} : { status: 'ACTIVE' }) },
      });
      await db.subscriptionPayment.create({
        data: {
          subscriptionId: sub.id,
          organizationId: checkout.organizationId,
          amount: checkout.amount,
          currency: checkout.currency,
          method: tx.channel === 'mobile_money' ? 'MPESA' : 'OTHER',
          reference: checkout.reference,
          paidAt,
          periodStart: period.start,
          periodEnd: period.end,
          recordedById: checkout.createdById,
          provider: 'paystack',
          bikes: period.count,
          createdAt: now,
        },
      });
      await db.organization.updateMany({ where: { id: checkout.organizationId, status: 'TRIAL' }, data: { status: 'ACTIVE' } });
      const bikes = await db.motorbike.findMany({ where: { id: { in: ids } }, select: { registrationNumber: true, paidUntil: true }, orderBy: { paidUntil: 'asc' } });
      return { checkout, bikes };
    });

    if (result === 'MISMATCH') return 'FAILED';
    if (result) {
      const { checkout, bikes } = result;
      const date = (d: Date | null) => (d ? d.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Nairobi' }) : '');
      const first = bikes[0];
      const body =
        bikes.length === 1 && first
          ? `${first.registrationNumber} is paid until ${date(first.paidUntil)}. Thank you.`
          : `${bikes.length} bikes paid for. The first runs out on ${date(first?.paidUntil ?? null)}. Thank you.`;
      const managers = await this.notifications.managersOf(checkout.organizationId);
      await this.notifications.notify({
        organizationId: checkout.organizationId,
        userIds: managers,
        type: 'BILLING_PAYMENT_RECEIVED',
        title: `Payment received: ${checkout.currency} ${Number(money(checkout.amount)).toLocaleString('en-KE')}`,
        body,
        entityType: 'Billing',
        entityId: checkout.id,
      });
      this.logger.log(`Paystack payment ${checkout.reference} applied (${bikes.length} bikes, ${checkout.billingCycle})`);
    }
    return 'PAID';
  }
}

export function paymentDto(p: {
  id: string;
  amount: { toString(): string };
  method: SubscriptionPaymentDto['method'];
  reference: string | null;
  paidAt: Date;
  periodStart: Date;
  periodEnd: Date;
  provider: string | null;
  bikes: number | null;
}): SubscriptionPaymentDto {
  return {
    id: p.id,
    amount: money(p.amount),
    method: p.method,
    reference: p.reference,
    paidAt: iso(p.paidAt),
    periodStart: iso(p.periodStart),
    periodEnd: iso(p.periodEnd),
    provider: p.provider,
    bikes: p.bikes,
  };
}
