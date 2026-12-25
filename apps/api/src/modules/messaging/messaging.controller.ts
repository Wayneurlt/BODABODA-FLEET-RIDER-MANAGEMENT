import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import type { z } from 'zod';
import { outboundMessageQuery, testMessageSchema } from '@endeshapay/validation';
import type { MessageStatus, MessagingStatusDto, OutboundMessageDto, Paginated } from '@endeshapay/shared';
import { env } from '../../config/env';
import { Platform, RequirePermission, type PlatformContext } from '../../common/context';
import { iso, isoOrNull, pageArgs, paged } from '../../common/format';
import { ClockService, PrismaService } from '../../common/prisma.service';
import { ZBody, ZQuery } from '../../common/zod';
import { AuditService } from '../../services/audit.service';
import { MessagingService } from './messaging.service';
import { SmsLeopardSms, TextbeeSms } from './providers';
import { email, sms } from './templates';

/** Admin console: is sending set up, what failed, and a test message to prove it. */
@Controller('admin/messaging')
export class MessagingController {
  constructor(
    private readonly messaging: MessagingService,
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
  ) {}

  @Get('status')
  @RequirePermission('platform.dashboard')
  async status(): Promise<MessagingStatusDto> {
    const smsProvider = this.messaging.sms;
    let device: MessagingStatusDto['sms']['device'] = null;
    let deviceError: string | null = null;
    let balance: number | null = null;
    if (smsProvider instanceof SmsLeopardSms) {
      try {
        balance = await smsProvider.balance();
      } catch (err) {
        deviceError = (err as Error).name === 'TimeoutError' ? 'SMS Leopard did not answer in time' : (err as Error).message;
      }
    }
    if (smsProvider instanceof TextbeeSms) {
      try {
        device = await smsProvider.device();
        if (!device) deviceError = 'No phone is linked to this textbee account yet.';
      } catch (err) {
        deviceError = (err as Error).name === 'TimeoutError' ? 'textbee did not answer in time' : (err as Error).message;
      }
    }
    const since = new Date(this.clock.now().getTime() - 24 * 3_600_000);
    const counts = await this.prisma.outboundMessage.groupBy({ by: ['status'], where: { createdAt: { gte: since } }, _count: true });
    const n = (s: MessageStatus[]) => counts.filter((c) => s.includes(c.status)).reduce((a, c) => a + c._count, 0);
    return {
      sms: { enabled: !!smsProvider, provider: smsProvider?.name ?? null, device, deviceError, balance },
      email: { enabled: this.messaging.emailEnabled, provider: this.messaging.email?.name ?? null, from: env().MAIL_FROM },
      last24h: { sent: n(['SENT', 'DELIVERED']), failed: n(['FAILED']), skipped: n(['SKIPPED']) },
    };
  }

  @Get('messages')
  @RequirePermission('platform.dashboard')
  async messages(@ZQuery(outboundMessageQuery) q: z.output<typeof outboundMessageQuery>): Promise<Paginated<OutboundMessageDto>> {
    const where = { ...(q.channel ? { channel: q.channel } : {}), ...(q.status ? { status: q.status } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.outboundMessage.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.outboundMessage.count({ where }),
    ]);
    const orgIds = [...new Set(rows.map((r) => r.organizationId).filter((v): v is string => !!v))];
    const orgs = new Map((await this.prisma.organization.findMany({ where: { id: { in: orgIds } }, select: { id: true, name: true } })).map((o) => [o.id, o.name]));
    const data: OutboundMessageDto[] = rows.map((r) => ({
      id: r.id,
      channel: r.channel === 'EMAIL' ? 'EMAIL' : 'SMS',
      purpose: r.purpose,
      recipient: r.recipient,
      status: r.status,
      provider: r.provider,
      error: r.error,
      organizationName: r.organizationId ? (orgs.get(r.organizationId) ?? null) : null,
      createdAt: iso(r.createdAt),
      sentAt: isoOrNull(r.sentAt),
    }));
    return paged(data, total, q);
  }

  /** Sends now (not later) so the answer says whether it worked. */
  @Post('test')
  @HttpCode(200)
  @RequirePermission('platform.settings.write')
  async test(@Platform() ctx: PlatformContext, @ZBody(testMessageSchema) body: z.output<typeof testMessageSchema>): Promise<{ status: MessageStatus; error: string | null }> {
    const meta = { purpose: 'TEST' as const, userId: ctx.userId };
    const status = body.channel === 'SMS' ? await this.messaging.sendSms(body.to, sms.test(), meta) : await this.messaging.sendEmail({ to: body.to, ...email.test() }, meta);
    const last = await this.prisma.outboundMessage.findFirst({ where: { userId: ctx.userId, purpose: 'TEST' }, orderBy: { createdAt: 'desc' }, select: { error: true } });
    await this.prisma.tx((tx) => this.audit.record(tx, ctx, { organizationId: null, action: 'admin.messaging.test', entityType: 'OutboundMessage', entityId: body.channel, after: { channel: body.channel, status } }));
    return { status, error: status === 'SENT' ? null : (last?.error ?? null) };
  }
}
