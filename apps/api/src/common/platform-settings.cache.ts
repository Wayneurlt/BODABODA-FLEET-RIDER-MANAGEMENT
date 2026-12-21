import { Injectable } from '@nestjs/common';
import { platformSettingsSchema, type PlatformSettings } from '@endeshapay/validation';
import { PrismaService } from './prisma.service';

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  platformName: 'EndeshaPay',
  defaultCurrency: 'KES',
  defaultCountry: 'KE',
  defaultTimezone: 'Africa/Nairobi',
  maintenanceMode: false,
  maintenanceMessage: null,
  billingEnforced: false,
  notifications: { ownerNewDeclaration: true, riderDecision: true, expiryReminders: true },
};

/**
 * Platform settings (key 'platform'). Every request checks maintenance mode, so the value is cached
 * with a hard 5s limit (a change made on any instance is seen everywhere within 5s). From 4s on,
 * requests still get the cached value while one background refresh runs, so under steady traffic
 * no request ever waits on this lookup; only the first request after an idle spell does.
 * invalidate() (called when an admin saves settings) forces a fresh read on this instance.
 */
@Injectable()
export class PlatformSettingsCache {
  private value: PlatformSettings | null = null;
  private loadedAt = 0;
  private inflight: Promise<PlatformSettings> | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async get(): Promise<PlatformSettings> {
    const age = Date.now() - this.loadedAt;
    if (this.value && age < 4_000) return this.value;
    if (this.value && age < 5_000) {
      void this.load().catch(() => undefined);
      return this.value;
    }
    return this.load();
  }

  private load(): Promise<PlatformSettings> {
    this.inflight ??= (async () => {
      try {
        const row = await this.prisma.platformSetting.findUnique({ where: { key: 'platform' } });
        const parsed = row ? platformSettingsSchema.safeParse(row.value) : null;
        this.value = parsed?.success ? parsed.data : DEFAULT_PLATFORM_SETTINGS;
        this.loadedAt = Date.now();
        return this.value;
      } finally {
        this.inflight = null;
      }
    })();
    return this.inflight;
  }

  invalidate(): void {
    this.value = null;
    this.loadedAt = 0;
  }
}
