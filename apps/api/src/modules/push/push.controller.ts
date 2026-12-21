import { Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { z } from 'zod';
import { Auth, Meta, Public, type AuthUser, type RequestMeta } from '../../common/context';
import { AppException } from '../../common/errors';
import { ZBody } from '../../common/zod';
import { PushService } from './push.service';

const b64url = z.string().regex(/^[A-Za-z0-9_-]+=*$/).max(200);
const subscribeSchema = z.object({
  endpoint: z.string().url().max(1000).refine((u) => u.startsWith('https://'), 'Push endpoint must be https'),
  keys: z.object({ p256dh: b64url, auth: b64url }),
  app: z.enum(['owner', 'rider', 'admin']),
});
const unsubscribeSchema = z.object({ endpoint: z.string().max(1000) });

/** Phone notifications (Web Push). Any signed-in user can turn them on for their own devices. */
@Controller('push')
export class PushController {
  constructor(private readonly push: PushService) {}

  @Public()
  @Get('config')
  config() {
    return this.push.config();
  }

  @HttpCode(204)
  @Post('subscriptions')
  async subscribe(@Auth() auth: AuthUser, @Meta() meta: RequestMeta, @ZBody(subscribeSchema) body: z.output<typeof subscribeSchema>) {
    if (!this.push.vapid) throw new AppException('CONFLICT', 'Phone notifications are not set up on this server yet.', HttpStatus.SERVICE_UNAVAILABLE);
    await this.push.subscribe(auth.userId, body, meta.userAgent);
  }

  @HttpCode(204)
  @Post('unsubscribe')
  async unsubscribe(@Auth() auth: AuthUser, @ZBody(unsubscribeSchema) body: z.output<typeof unsubscribeSchema>) {
    await this.push.unsubscribe(auth.userId, body.endpoint);
  }

  /** Sends a test notification to all of the caller's devices. */
  @HttpCode(200)
  @Post('test')
  async test(@Auth() auth: AuthUser) {
    const delivered = await this.push.deliver([auth.userId], { type: 'PUSH_TEST', title: 'Notifications are on', body: 'You will get EndeshaPay alerts on this phone.' });
    return { delivered };
  }
}
