import { Controller, Get, HttpCode, Param, Patch, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { hasPermission } from '@endeshapay/shared';
import type { z } from 'zod';
import {
  attendanceSummaryQuery,
  auditQuery,
  createRiderSchema,
  createScheduleSchema,
  incidentListQuery,
  leaveListQuery,
  calendarQuery,
  obligationListQuery,
  pagination,
  paymentListQuery,
  riderDocumentSchema,
  riderListQuery,
  riderStatusSchema,
  sickOffListQuery,
  updateRiderSchema,
} from '@endeshapay/validation';
import { RequirePermission, Tenant, type TenantContext } from '../../common/context';
import { ZBody, ZQuery } from '../../common/zod';
import { MAX_UPLOAD_BYTES, type IncomingFile } from '../../services/files.service';
import { AttendanceService } from '../attendance/attendance.service';
import { FleetOpsService } from '../fleet-ops/fleet-ops.service';
import { LeaveService } from '../leave/leave.service';
import { PaymentsService } from '../payments/payments.service';
import { RemittanceService } from '../remittance/remittance.service';
import { RidersService } from './riders.service';

@Controller('org/riders')
export class RidersController {
  constructor(
    private readonly riders: RidersService,
    private readonly payments: PaymentsService,
    private readonly remittance: RemittanceService,
    private readonly attendance: AttendanceService,
    private readonly leave: LeaveService,
    private readonly fleet: FleetOpsService,
  ) {}

  @Get()
  @RequirePermission('riders.read')
  list(@Tenant() ctx: TenantContext, @ZQuery(riderListQuery) q: z.output<typeof riderListQuery>) {
    return this.riders.list(ctx, q);
  }

  @Post()
  @RequirePermission('riders.write')
  create(@Tenant() ctx: TenantContext, @ZBody(createRiderSchema) body: z.output<typeof createRiderSchema>) {
    return this.riders.create(ctx, body);
  }

  @Get(':id')
  @RequirePermission('riders.read')
  detail(@Tenant() ctx: TenantContext, @Param('id') id: string) {
    return this.riders.detail(ctx, id);
  }

  @Patch(':id')
  @RequirePermission('riders.write')
  update(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZBody(updateRiderSchema) body: z.output<typeof updateRiderSchema>) {
    return this.riders.update(ctx, id, body);
  }

  @HttpCode(200)
  @Post(':id/status')
  @RequirePermission('riders.write')
  status(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZBody(riderStatusSchema) body: z.output<typeof riderStatusSchema>) {
    return this.riders.changeStatus(ctx, id, body);
  }

  @HttpCode(200)
  @Post(':id/reset-password')
  @RequirePermission('riders.credentials')
  resetPassword(@Tenant() ctx: TenantContext, @Param('id') id: string) {
    return this.riders.resetPassword(ctx, id);
  }

  @Post(':id/photo')
  @RequirePermission('riders.write')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  photo(@Tenant() ctx: TenantContext, @Param('id') id: string, @UploadedFile() file: IncomingFile | undefined) {
    return this.riders.setPhoto(ctx, id, file);
  }

  @Get(':id/schedules')
  @RequirePermission('remittance.read')
  schedules(@Tenant() ctx: TenantContext, @Param('id') id: string) {
    return this.remittance.schedules(ctx, id);
  }

  @Post(':id/schedules')
  @RequirePermission('remittance.manage')
  createSchedule(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZBody(createScheduleSchema) body: z.output<typeof createScheduleSchema>) {
    return this.remittance.createSchedule(ctx, id, body);
  }

  @Get(':id/payments')
  @RequirePermission('payments.read')
  async payments_(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZQuery(paymentListQuery) q: z.output<typeof paymentListQuery>) {
    await this.riders.find(ctx, id);
    return this.payments.list(ctx, { ...q, riderId: id });
  }

  @Get(':id/obligations')
  @RequirePermission('remittance.read')
  async obligations(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZQuery(obligationListQuery) q: z.output<typeof obligationListQuery>) {
    await this.riders.find(ctx, id);
    return this.remittance.obligations(ctx, { ...q, riderId: id });
  }

  /** Month view of the rider's targets: paid, partly paid, missed, off. */
  @Get(':id/calendar')
  @RequirePermission('remittance.read')
  async calendar(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZQuery(calendarQuery) q: z.output<typeof calendarQuery>) {
    await this.riders.find(ctx, id);
    return this.remittance.calendar(ctx, id, q.month);
  }

  @Get(':id/attendance')
  @RequirePermission('attendance.read')
  async attendance_(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZQuery(attendanceSummaryQuery.merge(pagination)) q: z.output<typeof attendanceSummaryQuery> & z.output<typeof pagination>) {
    await this.riders.find(ctx, id);
    return this.attendance.history(ctx.organizationId, id, q);
  }

  @Get(':id/leave')
  @RequirePermission('leave.read')
  async leave_(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZQuery(leaveListQuery) q: z.output<typeof leaveListQuery>) {
    await this.riders.find(ctx, id);
    return this.leave.listLeave(ctx, { ...q, riderId: id });
  }

  @Get(':id/sick-offs')
  @RequirePermission('leave.read')
  async sickOffs(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZQuery(sickOffListQuery) q: z.output<typeof sickOffListQuery>) {
    await this.riders.find(ctx, id);
    return this.leave.listSickOffs(ctx, { ...q, riderId: id });
  }

  @Get(':id/incidents')
  @RequirePermission('fleetops.read')
  async incidents(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZQuery(incidentListQuery) q: z.output<typeof incidentListQuery>) {
    await this.riders.find(ctx, id);
    return this.fleet.incidents(ctx, { ...q, riderId: id });
  }

  @Get(':id/documents')
  @RequirePermission('riders.read')
  documents(@Tenant() ctx: TenantContext, @Param('id') id: string) {
    return this.riders.documents(ctx, id, hasPermission(ctx.role, 'medical.read'));
  }

  @Post(':id/documents')
  @RequirePermission('files.upload')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  addDocument(
    @Tenant() ctx: TenantContext,
    @Param('id') id: string,
    @UploadedFile() file: IncomingFile | undefined,
    @ZBody(riderDocumentSchema) body: z.output<typeof riderDocumentSchema>,
  ) {
    return this.riders.addDocument(ctx, id, file, body);
  }

  @Get(':id/activity')
  @RequirePermission('riders.read')
  activity(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZQuery(auditQuery) q: z.output<typeof auditQuery>) {
    return this.riders.activity(ctx, id, q);
  }
}
