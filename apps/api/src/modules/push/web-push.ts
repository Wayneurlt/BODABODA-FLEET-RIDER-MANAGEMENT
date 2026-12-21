/**
 * Web Push sender on node:crypto, no dependency.
 *   - Message encryption: RFC 8291 (aes128gcm content coding, RFC 8188), one record.
 *   - Server identification: VAPID, RFC 8292 (ES256 JWT + the server's public key).
 * Works with every browser push service (Google FCM, Mozilla, Apple, Microsoft).
 */
import { createECDH, createHmac, createCipheriv, createPrivateKey, randomBytes, sign, generateKeyPairSync } from 'node:crypto';

export interface PushTarget {
  endpoint: string;
  p256dh: string; // browser's public key, base64url, 65 bytes uncompressed P-256
  auth: string; // browser's auth secret, base64url, 16 bytes
}

export interface VapidKeys {
  publicKey: string; // base64url, 65 bytes uncompressed P-256
  privateKey: string; // base64url, 32 bytes
  subject: string; // mailto: or https: contact for the push service
}

export interface PushResult {
  status: number; // HTTP status from the push service; 0 = network error
  /** The subscription no longer exists (404/410): delete it. */
  gone: boolean;
  error?: string;
}

const b64u = (buf: Buffer): string => buf.toString('base64url');
const fromB64u = (s: string): Buffer => Buffer.from(s, 'base64url');

function hkdfExpandOnce(prk: Buffer, info: Buffer, length: number): Buffer {
  // HKDF-Expand for length <= 32 is a single HMAC block: T(1) = HMAC(PRK, info || 0x01).
  return createHmac('sha256', prk).update(Buffer.concat([info, Buffer.from([1])])).digest().subarray(0, length);
}

/** RFC 8291 §3.4: encrypt `payload` for one subscription. Exposed for tests. */
export function encryptPayload(
  payload: Buffer,
  target: Pick<PushTarget, 'p256dh' | 'auth'>,
  opts: { salt?: Buffer; serverKeys?: { privateKey: Buffer; publicKey: Buffer } } = {},
): Buffer {
  const uaPublic = fromB64u(target.p256dh);
  const authSecret = fromB64u(target.auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error('Invalid p256dh key');
  if (authSecret.length !== 16) throw new Error('Invalid auth secret');

  const ecdh = createECDH('prime256v1');
  if (opts.serverKeys) ecdh.setPrivateKey(opts.serverKeys.privateKey);
  else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey(); // 65 bytes, uncompressed
  const sharedSecret = ecdh.computeSecret(uaPublic);
  const salt = opts.salt ?? randomBytes(16);

  // IKM = HKDF(auth_secret, ecdh_secret, "WebPush: info" || 0x00 || ua_public || as_public, 32)
  const prkKey = createHmac('sha256', authSecret).update(sharedSecret).digest();
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]);
  const ikm = hkdfExpandOnce(prkKey, keyInfo, 32);

  // CEK and NONCE from HKDF(salt, IKM, ...) as in RFC 8188.
  const prk = createHmac('sha256', salt).update(ikm).digest();
  const cek = hkdfExpandOnce(prk, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = hkdfExpandOnce(prk, Buffer.from('Content-Encoding: nonce\0'), 12);

  // Single record: plaintext || 0x02 (last-record delimiter, no padding).
  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  const body = Buffer.concat([cipher.update(Buffer.concat([payload, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);

  // Header: salt(16) || rs(uint32 BE) || idlen(1) || keyid (the server's ephemeral public key).
  const header = Buffer.alloc(16 + 4 + 1);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, body]);
}

/** VAPID JWT for one push-service origin, valid 12 hours (the limit is 24). */
export function vapidAuthorization(endpoint: string, keys: VapidKeys, nowSeconds = Math.floor(Date.now() / 1000)): string {
  const pub = fromB64u(keys.publicKey);
  const key = createPrivateKey({
    key: { kty: 'EC', crv: 'P-256', d: keys.privateKey, x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) },
    format: 'jwk',
  });
  const header = b64u(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(Buffer.from(JSON.stringify({ aud: new URL(endpoint).origin, exp: nowSeconds + 12 * 3600, sub: keys.subject })));
  const signature = sign('sha256', Buffer.from(`${header}.${claims}`), { key, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${header}.${claims}.${b64u(signature)}, k=${keys.publicKey}`;
}

export async function sendWebPush(
  target: PushTarget,
  payload: object,
  keys: VapidKeys,
  opts: { ttlSeconds?: number; urgency?: 'very-low' | 'low' | 'normal' | 'high'; topic?: string; timeoutMs?: number } = {},
): Promise<PushResult> {
  let body: Buffer;
  try {
    body = encryptPayload(Buffer.from(JSON.stringify(payload)), target);
  } catch (err) {
    // A malformed key can never succeed: treat as gone so it is cleaned up.
    return { status: 0, gone: true, error: (err as Error).message };
  }
  const headers: Record<string, string> = {
    Authorization: vapidAuthorization(target.endpoint, keys),
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    TTL: String(opts.ttlSeconds ?? 24 * 3600),
    Urgency: opts.urgency ?? 'normal',
  };
  // Topic replaces an undelivered message with the same topic (max 32 url-safe chars).
  if (opts.topic) headers.Topic = opts.topic.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
  try {
    const res = await fetch(target.endpoint, { method: 'POST', headers, body, signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000) });
    if (res.ok) return { status: res.status, gone: false };
    const text = (await res.text().catch(() => '')).slice(0, 300);
    return { status: res.status, gone: res.status === 404 || res.status === 410, error: text || res.statusText };
  } catch (err) {
    return { status: 0, gone: false, error: (err as Error).message };
  }
}

/** Fresh VAPID key pair for a new deployment (see deploy/endeshapay/README.md, "Push notifications"). */
export function generateVapidKeys(): { publicKey: string; privateKey: string } {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = privateKey.export({ format: 'jwk' }) as { d: string };
  const pub = publicKey.export({ format: 'jwk' }) as { x: string; y: string };
  const raw = Buffer.concat([Buffer.from([4]), fromB64u(pub.x), fromB64u(pub.y)]);
  return { publicKey: b64u(raw), privateKey: jwk.d };
}
