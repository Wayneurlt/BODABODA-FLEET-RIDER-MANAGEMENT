import { Controller, Get, HttpCode, Post, Put } from '@nestjs/common';
import type { z } from 'zod';
import { locationBatchSchema, locationConsentSchema, trackingHistoryQuery, trackingSettingsSchema } from '@endeshapay/validation';
import { RequirePermission, Rider, Tenant, type RiderContext, type TenantContext } from '../../common/context';
import { ZBody, ZQuery } from '../../common/zod';
import { TrackingService } from './tracking.service';

/** Owner and manager views of rider locations. Changing the settings is the owner's call. */
@Controller('org/tracking')
export class TrackingController {
  constructor(private readonly tracking: TrackingService) {}

  @Get('settings')
  @RequirePermission('tracking.read')
  settings(@Tenant() ctx: TenantContext) {
    return this.tracking.settings(ctx);
  }

  @Put('settings')
  @RequirePermission('org.update')
  updateSettings(@Tenant() ctx: TenantContext, @ZBody(trackingSettingsSchema) body: z.output<typeof trackingSettingsSchema>) {
    return this.tracking.updateSettings(ctx, body);
  }

  @Get('live')
  @RequirePermission('tracking.read')
  live(@Tenant() ctx: TenantContext) {
    return this.tracking.live(ctx);
  }

  @Get('history')
  @RequirePermission('tracking.read')
  history(@Tenant() ctx: TenantContext, @ZQuery(trackingHistoryQuery) q: z.output<typeof trackingHistoryQuery>) {
    return this.tracking.history(ctx, q);
  }
}

/** The rider's side: whether to share, and the positions their phone collected. */
@Controller('me/tracking')
export class MyTrackingController {
  constructor(private readonly tracking: TrackingService) {}

  @Get()
  mine(@Rider() ctx: RiderContext) {
    return this.tracking.mine(ctx);
  }

  @HttpCode(200)
  @Post('consent')
  consent(@Rider() ctx: RiderContext, @ZBody(locationConsentSchema) body: z.output<typeof locationConsentSchema>) {
    return this.tracking.setConsent(ctx, body.consent);
  }

  @HttpCode(200)
  @Post('points')
  points(@Rider() ctx: RiderContext, @ZBody(locationBatchSchema) body: z.output<typeof locationBatchSchema>) {
    return this.tracking.record(ctx, body);
  }
}
