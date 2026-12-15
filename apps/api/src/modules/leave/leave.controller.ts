import { Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import type { z } from 'zod';
import {
  attendanceQuery,
  attendanceSummaryQuery,
  attendanceUpsertSchema,
  clarificationSchema,
  decideApproveSchema,
  decideRejectSchema,
  leaveListQuery,
  recordReturnSchema,
  sickOffListQuery,
} from '@bodamanager/validation';
import { RequirePermission, Tenant, type TenantContext } from '../../common/context';
import { ZBody, ZQuery } from '../../common/zod';
import { AttendanceService } from '../attendance/attendance.service';
import { LeaveService } from './leave.service';

@Controller('org')
export class LeaveController {
  constructor(
    private readonly leave: LeaveService,
    private readonly attendance: AttendanceService,
  ) {}

  @Get('leave')
  @RequirePermission('leave.read')
  list(@Tenant() ctx: TenantContext, @ZQuery(leaveListQuery) q: z.output<typeof leaveListQuery>) {
    return this.leave.listLeave(ctx, q);
  }

  @HttpCode(200)
  @Post('leave/:id/approve')
  @RequirePermission('leave.decide')
  approve(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZBody(decideApproveSchema) body: z.output<typeof decideApproveSchema>) {
    return this.leave.approveLeave(ctx, id, body.note);
  }

  @HttpCode(200)
  @Post('leave/:id/reject')
  @RequirePermission('leave.decide')
  reject(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZBody(decideRejectSchema) body: z.output<typeof decideRejectSchema>) {
    return this.leave.rejectLeave(ctx, id, body.reason);
  }

  @Get('sick-offs')
  @RequirePermission('leave.read')
  sickOffs(@Tenant() ctx: TenantContext, @ZQuery(sickOffListQuery) q: z.output<typeof sickOffListQuery>) {
    return this.leave.listSickOffs(ctx, q);
  }

  @HttpCode(200)
  @Post('sick-offs/:id/approve')
  @RequirePermission('leave.decide')
  approveSick(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZBody(decideApproveSchema) body: z.output<typeof decideApproveSchema>) {
    return this.leave.approveSickOff(ctx, id, body.note);
  }

  @HttpCode(200)
  @Post('sick-offs/:id/reject')
  @RequirePermission('leave.decide')
  rejectSick(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZBody(decideRejectSchema) body: z.output<typeof decideRejectSchema>) {
    return this.leave.rejectSickOff(ctx, id, body.reason);
  }

  @HttpCode(200)
  @Post('sick-offs/:id/request-clarification')
  @RequirePermission('leave.decide')
  clarify(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZBody(clarificationSchema) body: z.output<typeof clarificationSchema>) {
    return this.leave.requestClarification(ctx, id, body.note);
  }

  @HttpCode(200)
  @Post('sick-offs/:id/record-return')
  @RequirePermission('leave.decide')
  recordReturn(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZBody(recordReturnSchema) body: z.output<typeof recordReturnSchema>) {
    return this.leave.recordReturn(ctx, id, body.actualReturnDate);
  }

  @Get('attendance')
  @RequirePermission('attendance.read')
  register(@Tenant() ctx: TenantContext, @ZQuery(attendanceQuery) q: z.output<typeof attendanceQuery>) {
    return this.attendance.register(ctx, q.date);
  }

  @Put('attendance')
  @RequirePermission('attendance.write')
  upsert(@Tenant() ctx: TenantContext, @ZBody(attendanceUpsertSchema) body: z.output<typeof attendanceUpsertSchema>) {
    return this.attendance.upsert(ctx, body);
  }

  @Get('attendance/summary')
  @RequirePermission('attendance.read')
  summary(@Tenant() ctx: TenantContext, @ZQuery(attendanceSummaryQuery) q: z.output<typeof attendanceSummaryQuery>) {
    return this.attendance.summary(ctx, q);
  }
}
