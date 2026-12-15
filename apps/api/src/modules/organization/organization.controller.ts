import { Controller, Get, HttpCode, Param, Patch, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { z } from 'zod';
import {
  announcementSchema,
  auditQuery,
  leaveTypeSchema,
  pagination,
  updateOrganizationSchema,
  updateOrgSettingsSchema,
} from '@bodamanager/validation';
import { hasPermission } from '@bodamanager/shared';
import { Public, RequirePermission, Tenant, type TenantContext } from '../../common/context';
import { forbidden } from '../../common/errors';
import { ZBody, ZQuery } from '../../common/zod';
import { FilesService, MAX_UPLOAD_BYTES, type IncomingFile } from '../../services/files.service';
import { NotificationService } from '../../services/notification.service';
import { OrganizationService } from './organization.service';

const notificationQuery = pagination.extend({ unreadOnly: z.enum(['true', 'false']).optional() });
const uploadFields = z.object({ sensitivity: z.enum(['STANDARD', 'RESTRICTED', 'MEDICAL']).default('STANDARD') });

@Controller('org')
export class OrganizationController {
  constructor(
    private readonly orgs: OrganizationService,
    private readonly notifications: NotificationService,
    private readonly files: FilesService,
  ) {}

  @Get()
  @RequirePermission('org.read')
  get(@Tenant() ctx: TenantContext) {
    return this.orgs.get(ctx);
  }

  @Patch()
  @RequirePermission('org.update')
  update(@Tenant() ctx: TenantContext, @ZBody(updateOrganizationSchema) body: z.output<typeof updateOrganizationSchema>) {
    return this.orgs.update(ctx, body);
  }

  @Patch('settings')
  @RequirePermission('org.update')
  settings(@Tenant() ctx: TenantContext, @ZBody(updateOrgSettingsSchema) body: z.output<typeof updateOrgSettingsSchema>) {
    return this.orgs.updateSettings(ctx, body);
  }

  @Get('leave-types')
  @RequirePermission('org.read')
  leaveTypes(@Tenant() ctx: TenantContext) {
    return this.orgs.leaveTypes(ctx.organizationId);
  }

  @Post('leave-types')
  @RequirePermission('org.update')
  createLeaveType(@Tenant() ctx: TenantContext, @ZBody(leaveTypeSchema) body: z.output<typeof leaveTypeSchema>) {
    return this.orgs.createLeaveType(ctx, body);
  }

  @Patch('leave-types/:id')
  @RequirePermission('org.update')
  updateLeaveType(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZBody(leaveTypeSchema.partial()) body: Partial<z.output<typeof leaveTypeSchema>>) {
    return this.orgs.updateLeaveType(ctx, id, body);
  }

  @Get('announcements')
  @RequirePermission('org.read')
  announcements(@Tenant() ctx: TenantContext, @ZQuery(pagination) q: z.output<typeof pagination>) {
    return this.orgs.announcements(ctx.organizationId, q);
  }

  @Post('announcements')
  @RequirePermission('announcements.write')
  announce(@Tenant() ctx: TenantContext, @ZBody(announcementSchema) body: z.output<typeof announcementSchema>) {
    return this.orgs.announce(ctx, body);
  }

  @Get('notifications')
  notificationsList(@Tenant() ctx: TenantContext, @ZQuery(notificationQuery) q: z.output<typeof notificationQuery>) {
    return this.notifications.list(ctx.userId, { ...q, unreadOnly: q.unreadOnly === 'true' });
  }

  @HttpCode(204)
  @Post('notifications/read-all')
  async readAll(@Tenant() ctx: TenantContext) {
    await this.notifications.markAllRead(ctx.userId);
  }

  @HttpCode(204)
  @Post('notifications/:id/read')
  async read(@Tenant() ctx: TenantContext, @Param('id') id: string) {
    await this.notifications.markRead(ctx.userId, id);
  }

  @Get('audit-logs')
  @RequirePermission('audit.read')
  audit(@Tenant() ctx: TenantContext, @ZQuery(auditQuery) q: z.output<typeof auditQuery>) {
    return this.orgs.auditLogs(ctx, q);
  }

  @Post('files')
  @RequirePermission('files.upload')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  upload(@Tenant() ctx: TenantContext, @UploadedFile() file: IncomingFile | undefined, @ZBody(uploadFields) body: z.output<typeof uploadFields>) {
    if (body.sensitivity === 'MEDICAL' && !hasPermission(ctx.role, 'medical.read')) throw forbidden();
    return this.files.upload(file, { organizationId: ctx.organizationId, uploadedById: ctx.userId }, body.sensitivity);
  }

  @Get('files/:id/url')
  fileUrl(@Tenant() ctx: TenantContext, @Param('id') id: string) {
    return this.files.urlForTenant(ctx, id);
  }
}

/** Serves files behind short-lived HMAC-signed URLs (no bearer token needed, so <img src> works). */
@Controller('files')
export class SignedFilesController {
  constructor(private readonly files: FilesService) {}

  @Public()
  @Get('signed/:token')
  async signed(@Param('token') token: string, @Query('download') download: string | undefined, @Res() res: Response) {
    const file = await this.files.resolveSigned(token);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="${file.name.replace(/"/g, '')}"`);
    res.send(file.data);
  }
}
