import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import type { z } from 'zod';
import { addMemberSchema } from '@bodamanager/validation';
import { RequirePermission, Tenant, type TenantContext } from '../../common/context';
import { ZBody } from '../../common/zod';
import { MembersService } from './members.service';

@Controller('org/members')
export class MembersController {
  constructor(private readonly members: MembersService) {}

  /** Managers may see who is on the team; only owners change it. */
  @Get()
  @RequirePermission('org.read')
  list(@Tenant() ctx: TenantContext) {
    return this.members.list(ctx);
  }

  @Post()
  @RequirePermission('members.manage')
  add(@Tenant() ctx: TenantContext, @ZBody(addMemberSchema) body: z.output<typeof addMemberSchema>) {
    return this.members.add(ctx, body);
  }

  @Post(':id/revoke')
  @HttpCode(200)
  @RequirePermission('members.manage')
  revoke(@Tenant() ctx: TenantContext, @Param('id') id: string) {
    return this.members.revoke(ctx, id);
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  @RequirePermission('members.manage')
  resetPassword(@Tenant() ctx: TenantContext, @Param('id') id: string) {
    return this.members.resetPassword(ctx, id);
  }
}
