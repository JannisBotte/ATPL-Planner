import { afterEach, describe, expect, it, vi } from 'vitest';
import { accessToken, accountsFrom, parseServiceAccount, plain } from './firestore';

describe('reading accounts for the reminder job', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('turns Firestore values into plain JSON', () => {
    expect(
      plain({
        mapValue: {
          fields: { a: { stringValue: 'x' }, n: { integerValue: '3' }, l: { arrayValue: { values: [{ booleanValue: true }] } } },
        },
      }),
    ).toEqual({ a: 'x', n: 3, l: [true] });
  });

  it('groups each account’s planner and reminder documents, and nothing else', () => {
    const doc = (path: string, text: string) => ({
      document: { name: `projects/p/databases/(default)/documents/${path}`, fields: { text: { stringValue: text } } },
    });
    const out = accountsFrom([
      doc('users/u1/data/planner', 'a'),
      doc('users/u1/data/push', 'b'),
      doc('users/u2/data/push', 'c'),
      doc('users/u3/data/other', 'd'),
      {},
    ]);
    expect(out).toEqual([
      { uid: 'u1', planner: { text: 'a' }, push: { text: 'b' } },
      { uid: 'u2', push: { text: 'c' } },
    ]);
  });

  it('takes only a real service account key', () => {
    expect(parseServiceAccount(undefined)).toBeNull();
    expect(() => parseServiceAccount('{"x":1}')).toThrow(/service account key/);
    expect(parseServiceAccount('{"project_id":"p","client_email":"a@p.iam.gserviceaccount.com","private_key":"k"}')?.project_id).toBe('p');
  });

  it('signs in with a JWT signed by the key', async () => {
    const pair = await crypto.subtle.generateKey(
      { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
      true,
      ['sign', 'verify'],
    );
    const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
    const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...der))}\n-----END PRIVATE KEY-----\n`;
    let sent = '';
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      sent = String(init.body);
      return new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 });
    });
    const tok = await accessToken({ project_id: 'p', client_email: 'job@p.iam.gserviceaccount.com', private_key: pem }, 1_700_000_000_000);
    expect(tok).toBe('tok');
    const jwt = new URLSearchParams(sent).get('assertion')!;
    const [h, b, sig] = jwt.split('.');
    const dec = (x: string) => JSON.parse(atob(x.replace(/-/g, '+').replace(/_/g, '/')));
    expect(dec(h)).toEqual({ alg: 'RS256', typ: 'JWT' });
    expect(dec(b)).toMatchObject({
      iss: 'job@p.iam.gserviceaccount.com',
      scope: 'https://www.googleapis.com/auth/datastore',
      iat: 1_700_000_000,
    });
    const raw = Uint8Array.from(atob(sig.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    expect(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', pair.publicKey, raw, new TextEncoder().encode(`${h}.${b}`))).toBe(true);
  });
});
