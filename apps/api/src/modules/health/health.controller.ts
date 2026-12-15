import { Controller, Get, HttpException, HttpStatus } from '@nestjs/common';
import type { PublicStatus } from '@bodamanager/shared';
import { Public } from '../../common/context';
import { PlatformSettingsCache } from '../../common/platform-settings.cache';
import { PrismaService } from '../../common/prisma.service';

/** Liveness/readiness probes, served outside the /api/v1 prefix. */
@Controller()
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get('healthz')
  health() {
    return { status: 'ok' };
  }

  @Public()
  @Get('readyz')
  async ready() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'ready' };
    } catch {
      throw new HttpException({ status: 'unavailable' }, HttpStatus.SERVICE_UNAVAILABLE);
    }
  }
}

@Controller('public')
export class PublicController {
  constructor(private readonly settings: PlatformSettingsCache) {}

  @Public()
  @Get('status')
  async status(): Promise<PublicStatus> {
    const s = await this.settings.get();
    return { platformName: s.platformName, maintenanceMode: s.maintenanceMode, maintenanceMessage: s.maintenanceMode ? s.maintenanceMessage : null };
  }
}
