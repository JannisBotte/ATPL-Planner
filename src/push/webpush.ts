/**
 * Web Push without a server library: the VAPID signature (RFC 8292) and the payload encryption
 * (RFC 8291, aes128gcm) with the Web Crypto API, which both the browser and Node have. The browser uses
 * it to make the keys; the scheduled GitHub job (src/push/send.ts) to send.
 */

type Bytes = Uint8Array<ArrayBuffer>;

const enc = new TextEncoder();

export function b64url(b: Uint8Array): string {
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64url(s: string): Bytes {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const concat = (...parts: Uint8Array[]): Bytes => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};

/** The sender's key pair: the public key as the browser wants it (raw point, base64url), the private one as a JWK. */
export interface VapidKeys {
  publicKey: string;
  privateKey: JsonWebKey;
}

export async function generateVapidKeys(): Promise<VapidKeys> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { publicKey: b64url(raw), privateKey: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d } };
}

/** The Authorization header for a push service: a JWT signed with the VAPID key (RFC 8292). */
export async function vapidHeader(endpoint: string, keys: VapidKeys, subject: string, now = Date.now()): Promise<string> {
  const header = b64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64url(
    enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })),
  );
  const key = await crypto.subtle.importKey('jwk', { ...keys.privateKey, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'sign',
  ]);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${header}.${claims}`)));
  return `vapid t=${header}.${claims}.${b64url(sig)}, k=${keys.publicKey}`;
}

async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

/** What the browser's subscription gives: its public key (p256dh) and the auth secret, both base64url. */
export interface SubscriptionKeys {
  p256dh: string;
  auth: string;
}

/**
 * Encrypts a message for one subscription (RFC 8291, one aes128gcm record). `local` and `salt` are only
 * given by tests; otherwise each message gets a fresh key pair and salt.
 */
export async function encryptPayload(
  text: string,
  sub: SubscriptionKeys,
  local?: { publicKey: string; privateKey: JsonWebKey },
  salt: Bytes = crypto.getRandomValues(new Uint8Array(16)),
): Promise<Bytes> {
  const uaPublic = fromB64url(sub.p256dh);
  const auth = fromB64url(sub.auth);
  const ecdh = { name: 'ECDH', namedCurve: 'P-256' } as const;
  let asPrivate: CryptoKey;
  let asPublic: Bytes;
  if (local) {
    asPrivate = await crypto.subtle.importKey('jwk', { ...local.privateKey, ext: true }, ecdh, false, ['deriveBits']);
    asPublic = fromB64url(local.publicKey);
  } else {
    const pair = await crypto.subtle.generateKey(ecdh, true, ['deriveBits']);
    asPrivate = pair.privateKey;
    asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  }
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, ecdh, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPrivate, 256));

  const ikm = await hkdf(auth, secret, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);

  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  // the only record, so it ends with the delimiter 2 and no padding
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(enc.encode(text), new Uint8Array([2]))),
  );
  const rs = new Uint8Array([0, 0, 16, 0]); // record size 4096
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, sealed);
}

export interface PushTarget extends SubscriptionKeys {
  endpoint: string;
}

/** The request that delivers `text` to one browser: POST it to `url`. */
export async function pushRequest(
  target: PushTarget,
  text: string,
  keys: VapidKeys,
  subject: string,
  ttlSeconds: number,
): Promise<{ url: string; init: RequestInit }> {
  const body = await encryptPayload(text, target);
  return {
    url: target.endpoint,
    init: {
      method: 'POST',
      headers: {
        Authorization: await vapidHeader(target.endpoint, keys, subject),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(Math.max(60, Math.round(ttlSeconds))),
        Urgency: 'normal',
      },
      body,
    },
  };
}
