import { Controller, Get, Headers, HttpCode, Param, Patch, Post, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { z } from 'zod';
import {
  applyLeaveSchema,
  calendarQuery,
  declarePaymentSchema,
  disputePaymentSchema,
  leaveListQuery,
  obligationListQuery,
  pagination,
  paymentListQuery,
  reportSickOffSchema,
  riderIncidentSchema,
  riderMaintenanceSchema,
  riderReportListQuery,
  sickOffListQuery,
  sickOffResponseSchema,
  updateOwnProfileSchema,
} from '@endeshapay/validation';
import { Rider, type RiderContext } from '../../common/context';
import { ZBody, ZQuery } from '../../common/zod';
import { receiptPdf } from '../../services/documents';
import { FilesService, MAX_UPLOAD_BYTES, type IncomingFile } from '../../services/files.service';
import { NotificationService } from '../../services/notification.service';
import { DashboardService } from '../dashboard/dashboard.service';
import { FleetOpsService } from '../fleet-ops/fleet-ops.service';
import { LeaveService } from '../leave/leave.service';
import { OrganizationService } from '../organization/organization.service';
import { sendPdf } from '../payments/payments.controller';
import { PaymentsService } from '../payments/payments.service';
import { RemittanceService } from '../remittance/remittance.service';
import { MeService } from './me.service';

const notificationQuery = pagination.extend({ unreadOnly: z.enum(['true', 'false']).optional() });
const uploadFields = z.object({ purpose: z.enum(['leave', 'sickoff', 'incident', 'maintenance', 'other']).default('other') });
const myPaymentsQuery = paymentListQuery.omit({ riderId: true });
const myObligationsQuery = obligationListQuery.omit({ riderId: true });
const myLeaveQuery = leaveListQuery.omit({ riderId: true });
const mySickQuery = sickOffListQuery.omit({ riderId: true });

/** Rider self-service. Every handler is scoped by the RiderContext the ScopeGuard resolved; ids from the client never widen it. */
@Controller('me')
export class MeController {
  constructor(
    private readonly me: MeService,
    private readonly dashboard: DashboardService,
    private readonly payments: PaymentsService,
    private readonly remittance: RemittanceService,
    private readonly leave: LeaveService,
    private readonly orgs: OrganizationService,
    private readonly notifications: NotificationService,
    private readonly files: FilesService,
    private readonly ops: FleetOpsService,
  ) {}

  @Get('dashboard')
  home(@Rider() ctx: RiderContext) {
    return this.dashboard.rider(ctx);
  }

  /** Month view: which days are paid, partly paid, missed or off. */
  @Get('calendar')
  calendar(@Rider() ctx: RiderContext, @ZQuery(calendarQuery) q: z.output<typeof calendarQuery>) {
    return this.remittance.calendar(ctx, ctx.riderId, q.month);
  }

  @Get('obligations')
  obligations(@Rider() ctx: RiderContext, @ZQuery(myObligationsQuery) q: z.output<typeof myObligationsQuery>) {
    return this.remittance.obligations(ctx, q);
  }

  // ── Payments ──────────────────────────────────────────

  @Get('payments')
  paymentList(@Rider() ctx: RiderContext, @ZQuery(myPaymentsQuery) q: z.output<typeof myPaymentsQuery>) {
    return this.payments.list(ctx, q);
  }

  @Get('payments/suggestions')
  suggestions(@Rider() ctx: RiderContext) {
    return this.payments.suggestions(ctx);
  }

  @Post('payments')
  declare(
    @Rider() ctx: RiderContext,
    @ZBody(declarePaymentSchema) body: z.output<typeof declarePaymentSchema>,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.payments.declare(ctx, body, idempotencyKey?.trim().slice(0, 100) || undefined);
  }

  @Get('payments/:id')
  payment(@Rider() ctx: RiderContext, @Param('id') id: string) {
    return this.payments.detail(ctx, id);
  }

  @HttpCode(200)
  @Post('payments/:id/dispute')
  dispute(@Rider() ctx: RiderContext, @Param('id') id: string, @ZBody(disputePaymentSchema) body: z.output<typeof disputePaymentSchema>) {
    return this.payments.dispute(ctx, id, body.reason);
  }

  @Get('payments/:id/receipt')
  async receipt(@Rider() ctx: RiderContext, @Param('id') id: string, @Res() res: Response) {
    const data = await this.payments.receiptData(ctx, id);
    sendPdf(res, await receiptPdf(data), `receipt-${data.receiptNumber}.pdf`);
  }

  // ── Leave & sick-off ──────────────────────────────────

  /** Plain array of active leave types (not paginated): the Rider app depends on this shape. */
  @Get('leave-types')
  leaveTypes(@Rider() ctx: RiderContext) {
    return this.orgs.leaveTypes(ctx.organizationId, true);
  }

  @Get('leave')
  leaveList(@Rider() ctx: RiderContext, @ZQuery(myLeaveQuery) q: z.output<typeof myLeaveQuery>) {
    return this.leave.listLeave(ctx, q);
  }

  @Post('leave')
  applyLeave(@Rider() ctx: RiderContext, @ZBody(applyLeaveSchema) body: z.output<typeof applyLeaveSchema>) {
    return this.leave.applyLeave(ctx, body);
  }

  @HttpCode(200)
  @Post('leave/:id/cancel')
  cancelLeave(@Rider() ctx: RiderContext, @Param('id') id: string) {
    return this.leave.cancelLeave(ctx, id);
  }

  @Get('sick-offs')
  sickOffs(@Rider() ctx: RiderContext, @ZQuery(mySickQuery) q: z.output<typeof mySickQuery>) {
    return this.leave.listSickOffs(ctx, q);
  }

  @Post('sick-offs')
  reportSickOff(@Rider() ctx: RiderContext, @ZBody(reportSickOffSchema) body: z.output<typeof reportSickOffSchema>) {
    return this.leave.reportSickOff(ctx, body);
  }

  @HttpCode(200)
  @Post('sick-offs/:id/respond')
  respond(@Rider() ctx: RiderContext, @Param('id') id: string, @ZBody(sickOffResponseSchema) body: z.output<typeof sickOffResponseSchema>) {
    return this.leave.respondSickOff(ctx, id, body.note, body.attachmentFileIds);
  }

  @HttpCode(200)
  @Post('sick-offs/:id/cancel')
  cancelSickOff(@Rider() ctx: RiderContext, @Param('id') id: string) {
    return this.leave.cancelSickOff(ctx, id);
  }

  // ── Bike: incidents and maintenance, with photos ──────

  @Get('incidents')
  incidents(@Rider() ctx: RiderContext, @ZQuery(riderReportListQuery) q: z.output<typeof riderReportListQuery>) {
    return this.ops.riderIncidents(ctx, q);
  }

  @Post('incidents')
  reportIncident(@Rider() ctx: RiderContext, @ZBody(riderIncidentSchema) body: z.output<typeof riderIncidentSchema>) {
    return this.ops.reportIncident(ctx, body);
  }

  @Get('maintenance')
  maintenance(@Rider() ctx: RiderContext, @ZQuery(riderReportListQuery) q: z.output<typeof riderReportListQuery>) {
    return this.ops.riderMaintenance(ctx, q);
  }

  @Post('maintenance')
  reportMaintenance(@Rider() ctx: RiderContext, @ZBody(riderMaintenanceSchema) body: z.output<typeof riderMaintenanceSchema>) {
    return this.ops.reportMaintenance(ctx, body);
  }

  // ── Profile, notifications, announcements ─────────────

  @Get('profile')
  profile(@Rider() ctx: RiderContext) {
    return this.me.profile(ctx);
  }

  @Patch('profile')
  updateProfile(@Rider() ctx: RiderContext, @ZBody(updateOwnProfileSchema) body: z.output<typeof updateOwnProfileSchema>) {
    return this.me.updateProfile(ctx, body);
  }

  @Get('notifications')
  notificationList(@Rider() ctx: RiderContext, @ZQuery(notificationQuery) q: z.output<typeof notificationQuery>) {
    return this.notifications.list(ctx.userId, { ...q, unreadOnly: q.unreadOnly === 'true' });
  }

  @HttpCode(204)
  @Post('notifications/read-all')
  async readAll(@Rider() ctx: RiderContext) {
    await this.notifications.markAllRead(ctx.userId);
  }

  @HttpCode(204)
  @Post('notifications/:id/read')
  async read(@Rider() ctx: RiderContext, @Param('id') id: string) {
    await this.notifications.markRead(ctx.userId, id);
  }

  @Get('announcements')
  announcements(@Rider() ctx: RiderContext, @ZQuery(pagination) q: z.output<typeof pagination>) {
    return this.orgs.riderAnnouncements(ctx, q);
  }

  // ── Files ─────────────────────────────────────────────

  /** Attachments for leave, sick-off, incidents and maintenance. Sick-off evidence is stored as MEDICAL from the moment it is uploaded. */
  @Post('files')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  upload(@Rider() ctx: RiderContext, @UploadedFile() file: IncomingFile | undefined, @ZBody(uploadFields) body: z.output<typeof uploadFields>) {
    return this.files.upload(file, { organizationId: ctx.organizationId, uploadedById: ctx.userId }, body.purpose === 'sickoff' ? 'MEDICAL' : 'STANDARD');
  }

  @Get('files/:id/url')
  fileUrl(@Rider() ctx: RiderContext, @Param('id') id: string) {
    return this.files.urlForRider(ctx, id);
  }
}
