import { Controller, Get, Headers, HttpCode, Param, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import {
  adjustmentSchema,
  approvePaymentSchema,
  bulkApproveSchema,
  dateOnly,
  obligationListQuery,
  paymentListQuery,
  recordPaymentSchema,
  rejectPaymentSchema,
  reversePaymentSchema,
  upholdRejectionSchema,
} from '@bodamanager/validation';
import { RequirePermission, Tenant, type TenantContext } from '../../common/context';
import { ZBody, ZQuery } from '../../common/zod';
import { receiptPdf } from '../../services/documents';
import { RemittanceService } from '../remittance/remittance.service';
import { PaymentsService } from './payments.service';

const rangeQuery = z.object({ from: dateOnly.optional(), to: dateOnly.optional() });

@Controller('org')
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly remittance: RemittanceService,
  ) {}

  @Get('payments')
  @RequirePermission('payments.read')
  list(@Tenant() ctx: TenantContext, @ZQuery(paymentListQuery) q: z.output<typeof paymentListQuery>) {
    return this.payments.list(ctx, q);
  }

  @Get('payments/summary')
  @RequirePermission('payments.read')
  summary(@Tenant() ctx: TenantContext, @ZQuery(rangeQuery) q: z.output<typeof rangeQuery>) {
    return this.payments.summary(ctx, q.from, q.to);
  }

  @Post('payments')
  @RequirePermission('payments.record')
  record(@Tenant() ctx: TenantContext, @ZBody(recordPaymentSchema) body: z.output<typeof recordPaymentSchema>, @Headers('idempotency-key') key?: string) {
    return this.payments.record(ctx, body, key);
  }

  @HttpCode(200)
  @Post('payments/bulk-approve')
  @RequirePermission('payments.approve')
  bulk(@Tenant() ctx: TenantContext, @ZBody(bulkApproveSchema) body: z.output<typeof bulkApproveSchema>) {
    return this.payments.bulkApprove(ctx, body.ids);
  }

  @Get('payments/:id')
  @RequirePermission('payments.read')
  detail(@Tenant() ctx: TenantContext, @Param('id') id: string) {
    return this.payments.detail(ctx, id);
  }

  @HttpCode(200)
  @Post('payments/:id/approve')
  @RequirePermission('payments.approve')
  approve(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZBody(approvePaymentSchema) body: z.output<typeof approvePaymentSchema>) {
    return this.payments.approve(ctx, id, body.note);
  }

  @HttpCode(200)
  @Post('payments/:id/reject')
  @RequirePermission('payments.approve')
  reject(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZBody(rejectPaymentSchema) body: z.output<typeof rejectPaymentSchema>) {
    return this.payments.reject(ctx, id, body.reason);
  }

  @HttpCode(200)
  @Post('payments/:id/uphold-rejection')
  @RequirePermission('payments.approve')
  uphold(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZBody(upholdRejectionSchema) body: z.output<typeof upholdRejectionSchema>) {
    return this.payments.upholdRejection(ctx, id, body.resolution);
  }

  @HttpCode(200)
  @Post('payments/:id/reverse')
  @RequirePermission('payments.reverse')
  reverse(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZBody(reversePaymentSchema) body: z.output<typeof reversePaymentSchema>) {
    return this.payments.reverse(ctx, id, body.reason);
  }

  @Get('payments/:id/receipt')
  @RequirePermission('payments.read')
  async receipt(@Tenant() ctx: TenantContext, @Param('id') id: string, @Res() res: Response) {
    const data = await this.payments.receiptData(ctx, id);
    sendPdf(res, await receiptPdf(data), `receipt-${data.receiptNumber}.pdf`);
  }

  @Get('obligations')
  @RequirePermission('remittance.read')
  obligations(@Tenant() ctx: TenantContext, @ZQuery(obligationListQuery) q: z.output<typeof obligationListQuery>) {
    return this.remittance.obligations(ctx, q);
  }

  @Post('obligations/:id/adjustments')
  @RequirePermission('payments.adjust')
  adjust(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZBody(adjustmentSchema) body: z.output<typeof adjustmentSchema>) {
    return this.remittance.adjust(ctx, id, body);
  }
}

export function sendPdf(res: Response, pdf: Buffer, filename: string): void {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(pdf);
}
