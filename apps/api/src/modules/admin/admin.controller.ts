import { Controller, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import {
  adminCreateOrganizationSchema,
  adminOrgListQuery,
  adminOrgStatusSchema,
  adminUpdateOrganizationSchema,
  adminUserListQuery,
  adminUserStatusSchema,
  adjustSubscriptionSchema,
  assignSubscriptionSchema,
  auditQuery,
  dateOnly,
  pagination,
  planSchema,
  platformSettingsSchema,
  subscriptionListQuery,
  subscriptionPaymentSchema,
  updatePlanSchema,
  type PlatformSettings,
} from '@endeshapay/validation';
import { Platform, RequirePermission, type PlatformContext } from '../../common/context';
import { ZBody, ZQuery } from '../../common/zod';
import { AdminService } from './admin.service';

const authEventQuery = pagination.extend({
  type: z.enum(['LOGIN_SUCCESS', 'LOGIN_FAILED', 'LOGOUT', 'LOGOUT_ALL', 'REFRESH_REUSE_DETECTED', 'PASSWORD_CHANGED', 'PASSWORD_RESET_REQUESTED', 'PASSWORD_RESET_COMPLETED', 'ACCOUNT_ACTIVATED']).optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
});

@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('dashboard')
  @RequirePermission('platform.dashboard')
  dashboard() {
    return this.admin.dashboard();
  }

  @Get('organizations')
  @RequirePermission('platform.orgs.read')
  organizations(@ZQuery(adminOrgListQuery) q: z.output<typeof adminOrgListQuery>) {
    return this.admin.organizations(q);
  }

  @Post('organizations')
  @RequirePermission('platform.orgs.write')
  createOrganization(@Platform() ctx: PlatformContext, @ZBody(adminCreateOrganizationSchema) body: z.output<typeof adminCreateOrganizationSchema>) {
    return this.admin.createOrganization(ctx, body);
  }

  @Get('organizations/:id')
  @RequirePermission('platform.orgs.read')
  organization(@Param('id') id: string) {
    return this.admin.organization(id);
  }

  @Patch('organizations/:id')
  @RequirePermission('platform.orgs.write')
  updateOrganization(@Platform() ctx: PlatformContext, @Param('id') id: string, @ZBody(adminUpdateOrganizationSchema) body: z.output<typeof adminUpdateOrganizationSchema>) {
    return this.admin.updateOrganization(ctx, id, body);
  }

  @HttpCode(200)
  @Post('organizations/:id/status')
  @RequirePermission('platform.orgs.write')
  organizationStatus(@Platform() ctx: PlatformContext, @Param('id') id: string, @ZBody(adminOrgStatusSchema) body: z.output<typeof adminOrgStatusSchema>) {
    return this.admin.setOrganizationStatus(ctx, id, body);
  }

  @Post('organizations/:id/subscriptions')
  @RequirePermission('platform.subscriptions.write')
  assign(@Platform() ctx: PlatformContext, @Param('id') id: string, @ZBody(assignSubscriptionSchema) body: z.output<typeof assignSubscriptionSchema>) {
    return this.admin.assignSubscription(ctx, id, body);
  }

  @Get('users')
  @RequirePermission('platform.users.read')
  users(@ZQuery(adminUserListQuery) q: z.output<typeof adminUserListQuery>) {
    return this.admin.users(q);
  }

  @Get('users/:id')
  @RequirePermission('platform.users.read')
  user(@Param('id') id: string) {
    return this.admin.user(id);
  }

  @HttpCode(200)
  @Post('users/:id/status')
  @RequirePermission('platform.users.write')
  userStatus(@Platform() ctx: PlatformContext, @Param('id') id: string, @ZBody(adminUserStatusSchema) body: z.output<typeof adminUserStatusSchema>) {
    return this.admin.setUserStatus(ctx, id, body);
  }

  @HttpCode(200)
  @Post('users/:id/reset-password')
  @RequirePermission('platform.users.write')
  resetUserPassword(@Platform() ctx: PlatformContext, @Param('id') id: string) {
    return this.admin.resetUserPassword(ctx, id);
  }

  @Get('plans')
  @RequirePermission('platform.dashboard')
  plans() {
    return this.admin.plans();
  }

  @Post('plans')
  @RequirePermission('platform.plans.write')
  createPlan(@Platform() ctx: PlatformContext, @ZBody(planSchema) body: z.output<typeof planSchema>) {
    return this.admin.createPlan(ctx, body);
  }

  @Patch('plans/:id')
  @RequirePermission('platform.plans.write')
  updatePlan(@Platform() ctx: PlatformContext, @Param('id') id: string, @ZBody(updatePlanSchema) body: z.output<typeof updatePlanSchema>) {
    return this.admin.updatePlan(ctx, id, body);
  }

  @Get('subscriptions')
  @RequirePermission('platform.orgs.read')
  subscriptions(@ZQuery(subscriptionListQuery) q: z.output<typeof subscriptionListQuery>) {
    return this.admin.subscriptions(q);
  }

  @Post('subscriptions/:id/payments')
  @RequirePermission('platform.subscriptions.write')
  subscriptionPayment(@Platform() ctx: PlatformContext, @Param('id') id: string, @ZBody(subscriptionPaymentSchema) body: z.output<typeof subscriptionPaymentSchema>) {
    return this.admin.recordSubscriptionPayment(ctx, id, body);
  }

  /** Special price per bike, bikes paid for, free days. */
  @Patch('subscriptions/:id')
  @RequirePermission('platform.subscriptions.write')
  adjust(@Platform() ctx: PlatformContext, @Param('id') id: string, @ZBody(adjustSubscriptionSchema) body: z.output<typeof adjustSubscriptionSchema>) {
    return this.admin.adjustSubscription(ctx, id, body);
  }

  @HttpCode(200)
  @Post('subscriptions/:id/cancel')
  @RequirePermission('platform.subscriptions.write')
  cancel(@Platform() ctx: PlatformContext, @Param('id') id: string) {
    return this.admin.cancelSubscription(ctx, id);
  }

  @Get('settings')
  @RequirePermission('platform.dashboard')
  settings() {
    return this.admin.settings();
  }

  @Put('settings')
  @RequirePermission('platform.settings.write')
  updateSettings(@Platform() ctx: PlatformContext, @ZBody(platformSettingsSchema) body: PlatformSettings) {
    return this.admin.updateSettings(ctx, body);
  }

  @Get('audit-logs')
  @RequirePermission('platform.audit.read')
  audit(@ZQuery(auditQuery) q: z.output<typeof auditQuery>) {
    return this.admin.auditLogs(q);
  }

  @Get('auth-events')
  @RequirePermission('platform.audit.read')
  authEvents(@ZQuery(authEventQuery) q: z.output<typeof authEventQuery>) {
    return this.admin.authEvents(q);
  }
}
