import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { z } from 'zod';
import type { BillingCycle, Subscription, SubscriptionPlan } from '@endeshapay/database';
import { fromCents, toCents, type BillingCheckoutResult, type BillingOverview, type BillingVerifyResult, type SubscriptionPaymentDto } from '@endeshapay/shared';
import type { billingCheckoutSchema } from '@endeshapay/validation';
import type { TenantContext } from '../../common/context';
import { AppException, notFound } from '../../common/errors';
import { iso, isoOrNull, money } from '../../common/format';
import { PlatformSettingsCache } from '../../common/platform-settings.cache';
import { ClockService, PrismaService, type Db } from '../../common/prisma.service';
import { env } from '../../config/env';
import { NotificationService } from '../../services/notification.service';
import { addCycle } from '../../services/org-factory.service';
import { billableBikesWhere, PAST_DUE_GRACE_DAYS, PER_BIKE_PLAN, perBikePrices, proratedCents, subscriptionLive } from '../../services/plan-limits.service';
import { paystackInitialize, PaystackError, paystackSignatureValid, paystackVerify, type PaystackTransaction } from './paystack';

const DAY_MS = 86_400_000;
type SubWithPlan = Subscription & { plan: SubscriptionPlan };

/**
 * Per-bike billing, paid online through Paystack.
 *
 * Owners pay a price per bike, monthly or yearly. After the free trial they pay for the bikes they
 * have (RENEW). In a paid period, every new bike beyond those paid for is paid for first, for the
 * rest of the period (ADD_BIKES). A payment is applied once, when Paystack confirms it: from the
 * owner's browser coming back (verify) or from Paystack's webhook, whichever is first.
 */
@Injectable()
export class BillingService {
  private readonly logger = new Logger('Billing');

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly settings: PlatformSettingsCache,
    private readonly notifications: NotificationService,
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
  private async prices(db: Db, sub: SubWithPlan | null) {
    const plan = sub?.plan.code === PER_BIKE_PLAN ? sub.plan : await this.perBikePlan(db);
    return { ...perBikePrices(sub, plan), currency: plan.currency };
  }

  async overview(organizationId: string, db: Db = this.prisma): Promise<BillingOverview> {
    const now = this.clock.now();
    const [sub, bikesInUse, platform, payments] = await Promise.all([
      this.latest(db, organizationId),
      db.motorbike.count({ where: billableBikesWhere(organizationId) }),
      this.settings.get(),
      db.subscriptionPayment.findMany({ where: { organizationId }, orderBy: { paidAt: 'desc' }, take: 24 }),
    ]);
    const price = await this.prices(db, sub);
    const enforced = platform.billingEnforced;
    const perBike = sub?.plan.code === PER_BIKE_PLAN;
    const live = !!sub && subscriptionLive(sub, now);
    const paidPeriod = !!sub && (sub.status === 'ACTIVE' || sub.status === 'PAST_DUE') && sub.currentPeriodEnd > now;
    const trial = !!sub && sub.status === 'TRIALING' && live;
    const bikesPaid = perBike && sub.status !== 'TRIALING' ? sub.bikes : 0;
    const unit = sub?.billingCycle === 'ANNUAL' ? price.annual : price.monthly;
    return {
      enforced,
      onlinePayments: !!this.secret,
      status: sub?.status ?? 'NONE',
      billingCycle: sub?.billingCycle ?? 'MONTHLY',
      currency: price.currency,
      currentPeriodEnd: isoOrNull(sub?.currentPeriodEnd),
      trialEndsAt: isoOrNull(sub?.trialEndsAt),
      graceEndsAt: sub && (sub.status === 'ACTIVE' || sub.status === 'PAST_DUE') ? iso(new Date(sub.currentPeriodEnd.getTime() + PAST_DUE_GRACE_DAYS * DAY_MS)) : null,
      bikesPaid,
      bikesInUse,
      canAddBikeFree: !enforced || trial || (live && !perBike) || (live && perBike && bikesInUse < bikesPaid),
      pricePerBike: { monthly: fromCents(price.monthly), annual: fromCents(price.annual) },
      addBikePrice: paidPeriod && perBike ? fromCents(proratedCents(unit, sub.billingCycle, now, sub.currentPeriodEnd)) : null,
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
    const [user, org, bikesInUse] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: ctx.userId }, select: { email: true, phone: true } }),
      this.prisma.organization.findUniqueOrThrow({ where: { id: ctx.organizationId }, select: { email: true, name: true } }),
      this.prisma.motorbike.count({ where: billableBikesWhere(ctx.organizationId) }),
    ]);

    // Every owner has a subscription from sign-up; an organisation made without one gets an ended one to pay on.
    let sub = await this.latest(this.prisma, ctx.organizationId);
    if (!sub) {
      const plan = await this.perBikePlan(this.prisma);
      sub = await this.prisma.subscription.create({
        data: { organizationId: ctx.organizationId, planId: plan.id, status: 'EXPIRED', billingCycle: 'MONTHLY', amount: 0, currency: plan.currency, currentPeriodStart: now, currentPeriodEnd: now, createdAt: now },
        include: { plan: true },
      });
    }
    const price = await this.prices(this.prisma, sub);

    let cycle: BillingCycle;
    let unit: number;
    let amount: number;
    if (input.kind === 'RENEW') {
      if (input.bikes < bikesInUse) {
        throw new AppException('VALIDATION_FAILED', `You have ${bikesInUse} bikes. Pay for at least ${bikesInUse}.`, HttpStatus.BAD_REQUEST, {
          fields: { bikes: `Pay for at least ${bikesInUse} bikes` },
        });
      }
      // Paying early for the next period: the bike count changes now, so more bikes than are paid
      // for would be free until then. Extra bikes are added (and paid for) first.
      const inPaidPerBikePeriod = sub.plan.code === PER_BIKE_PLAN && (sub.status === 'ACTIVE' || sub.status === 'PAST_DUE') && sub.currentPeriodEnd > now;
      if (inPaidPerBikePeriod && input.bikes > sub.bikes) {
        throw new AppException('VALIDATION_FAILED', `You pay for ${sub.bikes} bikes until your next payment. Add the extra bikes first, then pay ahead.`, HttpStatus.BAD_REQUEST, {
          fields: { bikes: `At most ${sub.bikes} bikes. Use Add more bikes for more.` },
        });
      }
      cycle = input.billingCycle;
      unit = cycle === 'ANNUAL' ? price.annual : price.monthly;
      amount = unit * input.bikes;
    } else {
      const paidPeriod = sub.plan.code === PER_BIKE_PLAN && (sub.status === 'ACTIVE' || sub.status === 'PAST_DUE') && sub.currentPeriodEnd > now;
      if (!paidPeriod) {
        throw new AppException('INVALID_TRANSITION', 'Pay for your bikes first. Then you can add more.', HttpStatus.CONFLICT);
      }
      cycle = sub.billingCycle;
      unit = cycle === 'ANNUAL' ? price.annual : price.monthly;
      amount = proratedCents(unit, cycle, now, sub.currentPeriodEnd, input.bikes);
    }
    if (amount <= 0) throw new AppException('CONFLICT', 'There is nothing to pay. Contact EndeshaPay if this looks wrong.', HttpStatus.CONFLICT);

    const reference = `EP-${randomBytes(12).toString('base64url')}`;
    const checkout = await this.prisma.billingCheckout.create({
      data: {
        organizationId: ctx.organizationId,
        subscriptionId: sub.id,
        reference,
        kind: input.kind,
        billingCycle: cycle,
        bikes: input.bikes,
        unitPrice: fromCents(unit),
        amount: fromCents(amount),
        currency: price.currency,
        createdById: ctx.userId,
        createdAt: now,
      },
    });

    const owner = env().OWNER_APP_URL;
    const back = input.returnTo === 'add-bike' ? `${owner}/motorbikes/new` : `${owner}/billing`;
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
          kind: input.kind,
          bikes: input.bikes,
          cancel_action: back,
          custom_fields: [
            { display_name: 'Fleet', variable_name: 'fleet', value: org.name },
            { display_name: 'Bikes', variable_name: 'bikes', value: String(input.bikes) },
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
    const kind = checkout.kind as BillingVerifyResult['kind'];
    if (checkout.status === 'PAID') return { status: 'PAID', kind, billing: await this.overview(ctx.organizationId) };
    const secret = this.secret;
    if (!secret) throw new AppException('PAYMENT_PROVIDER_UNAVAILABLE', 'Paying online is not set up.', HttpStatus.SERVICE_UNAVAILABLE);
    let tx: PaystackTransaction;
    try {
      tx = await paystackVerify(secret, reference);
    } catch (err) {
      this.logger.warn(`Paystack verify failed for ${reference}: ${(err as Error).message}`);
      // The webhook still applies it. Tell the owner to wait rather than fail.
      return { status: 'PENDING', kind, billing: await this.overview(ctx.organizationId) };
    }
    const status = await this.settle(checkout.id, tx);
    return { status, kind, billing: await this.overview(ctx.organizationId) };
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
      let periodStart: Date;
      let periodEnd: Date;
      let bikes: number;
      if (checkout.kind === 'RENEW') {
        // Paid early: the new period follows the current per-bike period (or the trial). Paid late,
        // or moving over from an older plan: it starts now. (Following an older plan's paid time
        // pushed the end a year out, and then an extra bike cost a year of the monthly price.)
        const fromOlderPaidPlan = sub.plan.code !== PER_BIKE_PLAN && sub.status !== 'TRIALING';
        const carryOn = !fromOlderPaidPlan && sub.status !== 'EXPIRED' && sub.status !== 'CANCELLED' && sub.currentPeriodEnd > now;
        periodStart = carryOn ? sub.currentPeriodEnd : now;
        periodEnd = addCycle(periodStart, checkout.billingCycle);
        bikes = checkout.bikes;
        await db.subscription.update({
          where: { id: sub.id },
          data: {
            planId: plan.id,
            status: 'ACTIVE',
            billingCycle: checkout.billingCycle,
            bikes,
            amount: fromCents(toCents(checkout.unitPrice) * bikes),
            currency: checkout.currency,
            currentPeriodEnd: periodEnd,
            ...(carryOn && sub.status !== 'TRIALING' ? {} : { currentPeriodStart: periodStart }),
          },
        });
      } else {
        periodStart = now;
        periodEnd = sub.currentPeriodEnd;
        bikes = sub.bikes + checkout.bikes;
        await db.subscription.update({
          where: { id: sub.id },
          data: { bikes, amount: fromCents(toCents(sub.amount) + toCents(checkout.unitPrice) * checkout.bikes) },
        });
      }
      await db.subscriptionPayment.create({
        data: {
          subscriptionId: sub.id,
          organizationId: checkout.organizationId,
          amount: checkout.amount,
          currency: checkout.currency,
          method: tx.channel === 'mobile_money' ? 'MPESA' : 'OTHER',
          reference: checkout.reference,
          paidAt,
          periodStart,
          periodEnd,
          recordedById: checkout.createdById,
          provider: 'paystack',
          bikes: checkout.bikes,
          createdAt: now,
        },
      });
      await db.organization.updateMany({ where: { id: checkout.organizationId, status: 'TRIAL' }, data: { status: 'ACTIVE' } });
      return { checkout, periodEnd, bikes };
    });

    if (result === 'MISMATCH') return 'FAILED';
    if (result) {
      const { checkout, periodEnd, bikes } = result;
      const until = periodEnd.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Nairobi' });
      const managers = await this.notifications.managersOf(checkout.organizationId);
      await this.notifications.notify({
        organizationId: checkout.organizationId,
        userIds: managers,
        type: 'BILLING_PAYMENT_RECEIVED',
        title: `Payment received: ${checkout.currency} ${Number(money(checkout.amount)).toLocaleString('en-KE')}`,
        body: checkout.kind === 'RENEW' ? `${bikes} ${bikes === 1 ? 'bike' : 'bikes'} paid until ${until}. Thank you.` : `You can now add ${checkout.bikes === 1 ? 'one more bike' : `${checkout.bikes} more bikes`}. ${bikes} bikes paid until ${until}.`,
        entityType: 'Billing',
        entityId: checkout.id,
      });
      this.logger.log(`Paystack payment ${checkout.reference} applied (${checkout.kind}, ${checkout.bikes} bikes)`);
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
