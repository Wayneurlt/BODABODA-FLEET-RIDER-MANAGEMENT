import { Controller, Get, Headers, HttpCode, Post, Req, type RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import type { z } from 'zod';
import { billingCheckoutSchema, billingVerifySchema } from '@endeshapay/validation';
import { Public, RequirePermission, Tenant, type TenantContext } from '../../common/context';
import { forbidden } from '../../common/errors';
import { ZBody } from '../../common/zod';
import { BillingService } from './billing.service';

/** The owner's own billing: what they pay and paying online. */
@Controller('org/billing')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  @RequirePermission('org.read')
  overview(@Tenant() ctx: TenantContext) {
    return this.billing.overview(ctx.organizationId);
  }

  /** Starts a Paystack payment. Owners only: managers do not spend the owner's money. */
  @Post('checkout')
  @RequirePermission('org.read')
  checkout(@Tenant() ctx: TenantContext, @ZBody(billingCheckoutSchema) body: z.output<typeof billingCheckoutSchema>) {
    if (ctx.role !== 'OWNER') throw forbidden('Only the owner can pay for EndeshaPay');
    return this.billing.checkout(ctx, body);
  }

  @Post('verify')
  @HttpCode(200)
  @RequirePermission('org.read')
  verify(@Tenant() ctx: TenantContext, @ZBody(billingVerifySchema) body: z.output<typeof billingVerifySchema>) {
    return this.billing.verify(ctx, body.reference);
  }
}

/** Paystack calls this when a payment succeeds. Set it in the Paystack dashboard: /api/v1/billing/paystack/webhook */
@Controller('billing/paystack')
export class PaystackWebhookController {
  constructor(private readonly billing: BillingService) {}

  @Public()
  @Post('webhook')
  @HttpCode(200)
  async webhook(@Req() req: RawBodyRequest<Request>, @Headers('x-paystack-signature') signature: string | undefined) {
    await this.billing.webhook(req.rawBody, signature, req.body);
    return { received: true };
  }
}
