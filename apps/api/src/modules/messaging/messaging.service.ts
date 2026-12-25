import { Injectable, Logger } from '@nestjs/common';
import type { DeliveryStatus } from '@endeshapay/database';
import { env } from '../../config/env';
import { ClockService, PrismaService } from '../../common/prisma.service';
import { ResendEmail, SmsLeopardSms, TextbeeSms, type EmailMessage, type EmailProvider, type SmsProvider } from './providers';

export type MessagePurpose = 'PASSWORD_RESET' | 'RIDER_LOGIN' | 'PAYMENT_REMINDER' | 'BILLING_REMINDER' | 'WELCOME' | 'TEST';

interface Meta {
  purpose: MessagePurpose;
  userId?: string | null;
  organizationId?: string | null;
}

/**
 * Sends texts (textbee) and e-mails (Resend), and records every attempt in OutboundMessage so
 * the admin console can show what failed. The message text is never stored or logged in
 * production: it can hold reset codes and passwords.
 *
 * Never throws: a text that can't go out must not fail the action that triggered it. A channel
 * without a key is "off": the attempt is recorded as SKIPPED (and, outside production, the
 * text is printed to the API log so local development still works).
 */
@Injectable()
export class MessagingService {
  private readonly logger = new Logger('Messaging');
  private override: { sms?: SmsProvider | null; email?: EmailProvider | null } = {};

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
  ) {}

  /** Tests swap in fakes; null forces a channel off. */
  useProviders(p: { sms?: SmsProvider | null; email?: EmailProvider | null }): void {
    this.override = { ...this.override, ...p };
  }

  get sms(): SmsProvider | null {
    if (this.override.sms !== undefined) return this.override.sms;
    const e = env();
    // SMS Leopard when its keys are set; otherwise textbee.
    if (e.SMSLEOPARD_API_KEY && e.SMSLEOPARD_API_SECRET) return new SmsLeopardSms(e.SMSLEOPARD_API_KEY, e.SMSLEOPARD_API_SECRET, e.SMSLEOPARD_SENDER_ID);
    return e.TEXTBEE_API_KEY ? new TextbeeSms(e.TEXTBEE_API_KEY, e.TEXTBEE_BASE_URL, e.TEXTBEE_DEVICE_ID) : null;
  }

  get email(): EmailProvider | null {
    if (this.override.email !== undefined) return this.override.email;
    const e = env();
    return e.RESEND_API_KEY ? new ResendEmail(e.RESEND_API_KEY, e.MAIL_FROM, e.MAIL_REPLY_TO) : null;
  }

  get smsEnabled(): boolean {
    return !!this.sms;
  }

  get emailEnabled(): boolean {
    return !!this.email;
  }

  /** Sends now and reports the outcome. Use sendSmsLater from request handlers. */
  async sendSms(to: string, text: string, meta: Meta): Promise<DeliveryStatus> {
    const provider = this.sms;
    return this.attempt('SMS', to, meta, provider?.name ?? null, provider ? () => provider.send(to, text) : null, text);
  }

  async sendEmail(message: EmailMessage, meta: Meta): Promise<DeliveryStatus> {
    const provider = this.email;
    return this.attempt('EMAIL', message.to, meta, provider?.name ?? null, provider ? () => provider.send(message) : null, `${message.subject}\n${message.text}`);
  }

  /** Off the request: the caller answers at once, and timing never shows whether an account exists. */
  sendSmsLater(to: string, text: string, meta: Meta): void {
    setImmediate(() => void this.sendSms(to, text, meta));
  }

  sendEmailLater(message: EmailMessage, meta: Meta): void {
    setImmediate(() => void this.sendEmail(message, meta));
  }

  private async attempt(
    channel: 'SMS' | 'EMAIL',
    recipient: string,
    meta: Meta,
    provider: string | null,
    send: (() => Promise<{ providerMessageId?: string }>) | null,
    preview: string,
  ): Promise<DeliveryStatus> {
    const base = { channel, recipient, purpose: meta.purpose, userId: meta.userId ?? null, organizationId: meta.organizationId ?? null, provider };
    try {
      if (!send) {
        if (env().NODE_ENV !== 'production') this.logger.log(`${channel} is off; would send to ${recipient}:\n${preview}`);
        await this.prisma.outboundMessage.create({ data: { ...base, status: 'SKIPPED', error: `${channel === 'SMS' ? 'SMS' : 'E-mail'} is not set up`, createdAt: this.clock.now() } });
        return 'SKIPPED';
      }
      const row = await this.prisma.outboundMessage.create({ data: { ...base, status: 'QUEUED', createdAt: this.clock.now() } });
      try {
        const sent = await send();
        await this.prisma.outboundMessage.update({ where: { id: row.id }, data: { status: 'SENT', providerMessageId: sent.providerMessageId ?? null, sentAt: this.clock.now() } });
        return 'SENT';
      } catch (err) {
        const error = (err as Error).name === 'TimeoutError' ? `${provider} did not answer in time` : (err as Error).message.slice(0, 500);
        this.logger.warn(`${channel} ${meta.purpose} failed: ${error}`);
        await this.prisma.outboundMessage.update({ where: { id: row.id }, data: { status: 'FAILED', error } });
        return 'FAILED';
      }
    } catch (err) {
      this.logger.error(`Could not record ${channel} ${meta.purpose}: ${(err as Error).message}`);
      return 'FAILED';
    }
  }

  /** How many messages of a kind a user was sent recently: caps texts an attacker could trigger. */
  async recentCount(userId: string, purpose: MessagePurpose, withinMs: number): Promise<number> {
    return this.prisma.outboundMessage.count({ where: { userId, purpose, createdAt: { gte: new Date(this.clock.now().getTime() - withinMs) } } });
  }
}
