import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * The three Paystack calls billing needs, on plain fetch (no SDK):
 *   initialize → a payment page for the owner (M-Pesa, card, whatever the account has switched on)
 *   verify     → the truth about a payment; never trust the browser or the webhook body alone
 *   signature  → checks a webhook really came from Paystack
 * Amounts are in the currency's subunit: KES cents.
 */

const API = 'https://api.paystack.co';

export interface PaystackTransaction {
  reference: string;
  /** success | failed | abandoned | ongoing | pending | processing | queued | reversed */
  status: string;
  /** Subunits (cents). */
  amount: number;
  currency: string;
  channel: string | null;
  paidAt: Date | null;
}

export class PaystackError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

async function call<T>(secret: string, path: string, init: { method: 'GET' | 'POST'; body?: unknown }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      method: init.method,
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    throw new PaystackError(`Could not reach Paystack: ${(err as Error).message}`);
  }
  const json = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: T } | null;
  if (!res.ok || !json?.status || json.data === undefined) {
    throw new PaystackError(json?.message ?? `Paystack answered ${res.status}`, res.status);
  }
  return json.data;
}

export async function paystackInitialize(
  secret: string,
  input: { email: string; amountCents: number; currency: string; reference: string; callbackUrl: string; metadata: Record<string, unknown> },
): Promise<{ authorizationUrl: string }> {
  const data = await call<{ authorization_url: string }>(secret, '/transaction/initialize', {
    method: 'POST',
    body: {
      email: input.email,
      amount: String(input.amountCents),
      currency: input.currency,
      reference: input.reference,
      callback_url: input.callbackUrl,
      metadata: input.metadata,
    },
  });
  if (!data.authorization_url?.startsWith('https://')) throw new PaystackError('Paystack did not return a payment page');
  return { authorizationUrl: data.authorization_url };
}

export async function paystackVerify(secret: string, reference: string): Promise<PaystackTransaction> {
  const d = await call<{ reference: string; status: string; amount: number; currency: string; channel?: string | null; paid_at?: string | null; paidAt?: string | null }>(
    secret,
    `/transaction/verify/${encodeURIComponent(reference)}`,
    { method: 'GET' },
  );
  const paid = d.paid_at ?? d.paidAt ?? null;
  return {
    reference: d.reference,
    status: d.status,
    amount: Number(d.amount),
    currency: d.currency,
    channel: d.channel ?? null,
    paidAt: paid && !Number.isNaN(Date.parse(paid)) ? new Date(paid) : null,
  };
}

/** Paystack signs each webhook with HMAC-SHA512 of the raw body, keyed with the secret key. */
export function paystackSignatureValid(secret: string, rawBody: Buffer | undefined, signature: string | undefined): boolean {
  if (!rawBody || !signature || !/^[a-f0-9]{128}$/i.test(signature)) return false;
  const expected = createHmac('sha512', secret).update(rawBody).digest();
  const given = Buffer.from(signature, 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}
