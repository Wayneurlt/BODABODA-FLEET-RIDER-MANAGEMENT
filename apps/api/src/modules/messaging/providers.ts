/**
 * The services that actually deliver texts and e-mails. Each one is a single HTTPS call, so
 * swapping provider (a registered sender ID later, say) means adding a class here and choosing it
 * in MessagingService: no caller changes.
 */

export interface SentMessage {
  providerMessageId?: string;
}

export interface SmsProvider {
  readonly name: string;
  /** `to` is E.164 (+2547…). Throws a readable Error when the provider refuses. */
  send(to: string, text: string): Promise<SentMessage>;
}

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface EmailProvider {
  readonly name: string;
  send(message: EmailMessage): Promise<SentMessage>;
}

const TIMEOUT_MS = 15_000;

/** Pulls a short reason out of a provider's error body without ever echoing request data. */
async function failure(provider: string, res: Response): Promise<Error> {
  let reason = '';
  try {
    const body = (await res.json()) as { error?: unknown; error_message?: unknown; message?: unknown; name?: unknown };
    const pick = [body.error_message, body.error, body.message, body.name].find((v) => typeof v === 'string' && v.trim());
    reason = typeof pick === 'string' ? pick : '';
  } catch {
    /* not JSON */
  }
  return new Error(`${provider} answered ${res.status}${reason ? `: ${reason.slice(0, 200)}` : ''}`);
}

/**
 * SMS Leopard (smsleopard.com): a Kenyan SMS gateway, about KES 0.90 a text on Safaricom.
 * POST /v1/sms/send with HTTP Basic (API key : secret). Answers 201 with one entry per recipient;
 * only a "queued" recipient is actually sent. Until a sender ID of your own is approved, the
 * shared sender is SMS_TEST (SMS_Leopard is refused).
 */
export class SmsLeopardSms implements SmsProvider {
  readonly name = 'smsleopard';
  private static readonly BASE = 'https://api.smsleopard.com/v1';

  constructor(
    private readonly apiKey: string,
    private readonly apiSecret: string,
    private readonly senderId: string,
  ) {}

  private get auth(): string {
    return `Basic ${Buffer.from(`${this.apiKey}:${this.apiSecret}`).toString('base64')}`;
  }

  async send(to: string, text: string): Promise<SentMessage> {
    const res = await fetch(`${SmsLeopardSms.BASE}/sms/send`, {
      method: 'POST',
      headers: { authorization: this.auth, 'content-type': 'application/json' },
      // 2547XXXXXXXX: the international form without the plus.
      body: JSON.stringify({ source: this.senderId, message: text, destination: [{ number: to.replace(/^\+/, '') }] }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    type Body = { success?: boolean; message?: string; recipients?: Array<{ id?: string; status?: string }> };
    if (!res.ok) {
      // A 400 with a recipient status says why better than the generic message ("invalid_phone").
      const body = (await res.clone().json().catch(() => null)) as Body | null;
      const status = body?.recipients?.[0]?.status;
      if (status && status !== 'queued') throw new Error(`smsleopard did not send it: ${status.replace(/_/g, ' ')}`);
      throw await failure('smsleopard', res);
    }
    const body = (await res.json().catch(() => ({}))) as Body;
    const r = body.recipients?.[0];
    if (r?.status && r.status !== 'queued') throw new Error(`smsleopard did not send it: ${r.status.replace(/_/g, ' ')}`);
    return { providerMessageId: r?.id };
  }

  /** Credit left, in KES. */
  async balance(): Promise<number | null> {
    const res = await fetch(`${SmsLeopardSms.BASE}/balance`, { headers: { authorization: this.auth }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw await failure('smsleopard', res);
    const body = (await res.json()) as { balance?: unknown };
    return typeof body.balance === 'number' ? body.balance : null;
  }
}

/**
 * textbee.dev: texts go out through an Android phone running the textbee app.
 * POST {base}/gateway/send-sms with x-api-key; a 200 means queued on the phone, not delivered.
 */
export class TextbeeSms implements SmsProvider {
  readonly name = 'textbee';

  constructor(
    private readonly apiKey: string,
    private readonly baseUrl: string,
    private readonly deviceId?: string,
  ) {}

  async send(to: string, text: string): Promise<SentMessage> {
    const res = await fetch(`${this.baseUrl}/gateway/send-sms`, {
      method: 'POST',
      headers: { 'x-api-key': this.apiKey, 'content-type': 'application/json' },
      body: JSON.stringify({ recipients: [to], message: text, ...(this.deviceId ? { deviceId: this.deviceId } : {}) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw await failure('textbee', res);
    const body = (await res.json().catch(() => ({}))) as { data?: { smsBatchId?: string; success?: boolean; error?: string } };
    if (body.data?.success === false) throw new Error(`textbee refused: ${body.data.error ?? 'no reason given'}`);
    return { providerMessageId: body.data?.smsBatchId };
  }

  /** The sending phone, as textbee last saw it. Null when it can't be asked. */
  async device(): Promise<{ id: string; enabled: boolean; lastSeenAt: string | null; network: string | null } | null> {
    const path = this.deviceId ? `/gateway/devices/${encodeURIComponent(this.deviceId)}` : '/gateway/devices';
    const res = await fetch(`${this.baseUrl}${path}`, { headers: { 'x-api-key': this.apiKey }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw await failure('textbee', res);
    const body = (await res.json()) as { data?: unknown };
    type Device = { _id?: string; enabled?: boolean; isDefault?: boolean; lastHeartbeat?: string; networkInfo?: { networkType?: string } };
    const list = (Array.isArray(body.data) ? body.data : body.data ? [body.data] : []) as Device[];
    const d = list.find((x) => x.isDefault) ?? list.find((x) => x.enabled) ?? list[0];
    if (!d?._id) return null;
    return { id: d._id, enabled: d.enabled !== false, lastSeenAt: d.lastHeartbeat ?? null, network: d.networkInfo?.networkType ?? null };
  }
}

/** resend.com: POST /emails with a Bearer key; answers { id }. */
export class ResendEmail implements EmailProvider {
  readonly name = 'resend';

  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly replyTo?: string,
  ) {}

  async send(m: EmailMessage): Promise<SentMessage> {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${this.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: this.from,
        to: [m.to],
        subject: m.subject,
        text: m.text,
        html: m.html,
        ...(this.replyTo ? { reply_to: this.replyTo } : {}),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw await failure('resend', res);
    const body = (await res.json().catch(() => ({}))) as { id?: string };
    return { providerMessageId: body.id };
  }
}
