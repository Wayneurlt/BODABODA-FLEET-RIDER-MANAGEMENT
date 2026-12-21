import { createDecipheriv, createECDH, createHmac, createPublicKey, verify } from 'node:crypto';
import { encryptPayload, generateVapidKeys, vapidAuthorization } from './web-push';

// RFC 8291 Appendix A: the official example of an encrypted push message.
const RFC = {
  plaintext: 'When I grow up, I want to be a watermelon',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  body: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};
const b = (s: string) => Buffer.from(s, 'base64url');

describe('Web Push encryption (RFC 8291)', () => {
  it('reproduces the RFC 8291 Appendix A message byte for byte', () => {
    const out = encryptPayload(Buffer.from(RFC.plaintext), { p256dh: RFC.uaPublic, auth: RFC.auth }, {
      salt: b(RFC.salt),
      serverKeys: { privateKey: b(RFC.asPrivate), publicKey: Buffer.alloc(0) },
    });
    expect(out.toString('base64url')).toBe(RFC.body);
  });

  it('produces a message the browser side can decrypt with fresh keys', () => {
    const browser = createECDH('prime256v1');
    browser.generateKeys();
    const auth = Buffer.alloc(16, 7);
    const msg = encryptPayload(Buffer.from('{"title":"Hi"}'), { p256dh: browser.getPublicKey().toString('base64url'), auth: auth.toString('base64url') });
    const salt = msg.subarray(0, 16);
    const keyId = msg.subarray(21, 21 + msg[20]!);
    const shared = browser.computeSecret(keyId);
    const hk = (prk: Buffer, info: string | Buffer, n: number) =>
      createHmac('sha256', prk).update(Buffer.concat([Buffer.from(info), Buffer.from([1])])).digest().subarray(0, n);
    const ikm = hk(createHmac('sha256', auth).update(shared).digest(), Buffer.concat([Buffer.from('WebPush: info\0'), browser.getPublicKey(), keyId]), 32);
    const prk = createHmac('sha256', salt).update(ikm).digest();
    const body = msg.subarray(21 + keyId.length);
    const d = createDecipheriv('aes-128-gcm', hk(prk, 'Content-Encoding: aes128gcm\0', 16), hk(prk, 'Content-Encoding: nonce\0', 12));
    d.setAuthTag(body.subarray(body.length - 16));
    const plain = Buffer.concat([d.update(body.subarray(0, body.length - 16)), d.final()]);
    expect(plain.subarray(0, -1).toString()).toBe('{"title":"Hi"}');
    expect(plain[plain.length - 1]).toBe(2);
  });

  it('rejects malformed subscription keys', () => {
    expect(() => encryptPayload(Buffer.from('x'), { p256dh: 'AAAA', auth: RFC.auth })).toThrow('Invalid p256dh key');
  });
});

describe('VAPID (RFC 8292)', () => {
  it('signs an ES256 JWT for the push service origin that verifies with the public key', () => {
    const keys = { ...generateVapidKeys(), subject: 'https://endeshapay.com' };
    const header = vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc', keys, 1_000_000);
    const [, token, k] = header.match(/^vapid t=([^,]+), k=(.+)$/)!;
    expect(k).toBe(keys.publicKey);
    const [h, c, s] = token!.split('.');
    expect(JSON.parse(b(c!).toString())).toEqual({ aud: 'https://fcm.googleapis.com', exp: 1_000_000 + 43_200, sub: 'https://endeshapay.com' });
    const pub = b(keys.publicKey);
    const key = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') }, format: 'jwk' });
    expect(verify('sha256', Buffer.from(`${h}.${c}`), { key, dsaEncoding: 'ieee-p1363' }, b(s!))).toBe(true);
  });
});
