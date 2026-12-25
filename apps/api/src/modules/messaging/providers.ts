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
    const body = (await res.json()) as { error?: unknown; message?: unknown; name?: unknown };
    const pick = [body.error, body.message, body.name].find((v) => typeof v === 'string' && v.trim());
    reason = typeof pick === 'string' ? pick : '';
  } catch {
    /* not JSON */
  }
  return new Error(`${provider} answered ${res.status}${reason ? `: ${reason.slice(0, 200)}` : ''}`);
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
