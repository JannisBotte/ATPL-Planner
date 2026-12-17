import { describe, expect, it } from 'vitest';
import { b64url, encryptPayload, fromB64url, generateVapidKeys, vapidHeader } from './webpush';

/** A P-256 private key as a JWK, from its raw scalar and public point (base64url). */
const jwkOf = (d: string, pub: string): JsonWebKey => {
  const p = fromB64url(pub);
  return { kty: 'EC', crv: 'P-256', d, x: b64url(p.slice(1, 33)), y: b64url(p.slice(33, 65)) };
};

// The worked example of RFC 8291, appendix A
const RFC = {
  plaintext: 'When I grow up, I want to be a watermelon',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  body:
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A' +
    '_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

/** The browser's side of RFC 8291, written out separately, to read what encryptPayload made. */
async function decrypt(body: Uint8Array, uaPrivate: JsonWebKey, uaPublic: string, auth: string): Promise<string> {
  const salt = body.slice(0, 16);
  const idlen = body[20];
  const asPublic = body.slice(21, 21 + idlen);
  const ecdh = { name: 'ECDH', namedCurve: 'P-256' } as const;
  const priv = await crypto.subtle.importKey('jwk', { ...uaPrivate, ext: true }, ecdh, false, ['deriveBits']);
  const pub = await crypto.subtle.importKey('raw', asPublic, ecdh, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256));
  const derive = async (s: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, n: number) =>
    new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: 'HKDF', hash: 'SHA-256', salt: s, info },
        await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']),
        n * 8,
      ),
    );
  const te = new TextEncoder();
  const info = new Uint8Array([...te.encode('WebPush: info\0'), ...fromB64url(uaPublic), ...asPublic]);
  const ikm = await derive(fromB64url(auth), secret, info, 32);
  const cek = await derive(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await derive(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, body.slice(21 + idlen)));
  expect(plain[plain.length - 1]).toBe(2);
  return new TextDecoder().decode(plain.slice(0, -1));
}

describe('web push', () => {
  it('encrypts exactly as the example of RFC 8291', async () => {
    const body = await encryptPayload(
      RFC.plaintext,
      { p256dh: RFC.uaPublic, auth: RFC.auth },
      { publicKey: RFC.asPublic, privateKey: jwkOf(RFC.asPrivate, RFC.asPublic) },
      fromB64url(RFC.salt),
    );
    expect(b64url(body)).toBe(RFC.body);
  });

  it('can be read back by the receiving browser with a fresh key and salt', async () => {
    const body = await encryptPayload('3 sets still open', { p256dh: RFC.uaPublic, auth: RFC.auth });
    expect(b64url(body.slice(0, 16))).not.toBe(RFC.salt);
    expect(await decrypt(body, jwkOf(RFC.uaPrivate, RFC.uaPublic), RFC.uaPublic, RFC.auth)).toBe('3 sets still open');
  });

  it('signs a VAPID token for the push service that the public key verifies', async () => {
    const keys = await generateVapidKeys();
    expect(fromB64url(keys.publicKey)).toHaveLength(65);
    const h = await vapidHeader('https://push.example.com/send/abc', keys, 'https://example.com/', Date.UTC(2027, 0, 4, 18));
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h)!;
    expect(m[4]).toBe(keys.publicKey);
    const claims = JSON.parse(new TextDecoder().decode(fromB64url(m[2])));
    expect(claims).toEqual({
      aud: 'https://push.example.com',
      exp: Date.UTC(2027, 0, 4, 18) / 1000 + 12 * 3600,
      sub: 'https://example.com/',
    });
    const pub = await crypto.subtle.importKey('raw', fromB64url(keys.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      pub,
      fromB64url(m[3]),
      new TextEncoder().encode(`${m[1]}.${m[2]}`),
    );
    expect(ok).toBe(true);
  });
});
