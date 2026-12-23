import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { PushDevice, PushFile } from './pushFile';
import { readPlanner, readPushSettings } from './firestore';
import { remind } from './run';
import { b64url, generateVapidKeys } from './webpush';

const now = new Date('2027-01-05T18:07:00Z');

async function device(id: string, hours: number[]): Promise<PushDevice> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const auth = b64url(crypto.getRandomValues(new Uint8Array(16)));
  return {
    id,
    label: id,
    endpoint: `https://push.example/${id}`,
    p256dh: b64url(raw),
    auth,
    hours,
    tz: 'UTC',
    since: '2027-01-01T00:00:00Z',
  };
}

function plan() {
  const s = defaultState();
  s.settings.planStart = '2027-01-01';
  s.settings.courseEnd = '2027-06-01';
  s.subjectStatus = { '050': 'finished' };
  return s;
}

const push = async (...devices: PushDevice[]): Promise<PushFile> => ({ version: 1, vapid: await generateVapidKeys(), devices });

describe('a run of the reminder service', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends each due message once and keeps the record after each', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (u: string) => (urls.push(u), new Response(null, { status: 201 })));
    const file = await push(await device('a', [18]), await device('b', [18]), await device('later', [20]));
    const record = new Set<string>();
    const kept: number[] = [];
    const go = () =>
      remind([{ name: 'account 1', load: async () => ({ push: file, state: async () => plan() }) }], {
        now,
        record,
        log: () => {},
        keep: () => void kept.push(record.size),
      });
    expect(await go()).toEqual({ sent: 2, failed: 0 });
    expect(urls).toEqual(['https://push.example/a', 'https://push.example/b']);
    expect(kept).toEqual([1, 2]);
    expect(await go()).toEqual({ sent: 0, failed: 0 });
  });

  it('sends a test asked for in the app to every device once, also with no reminder due', async () => {
    const bodies: string[] = [];
    vi.stubGlobal('fetch', async (u: string) => (bodies.push(u), new Response(null, { status: 201 })));
    const file = { ...(await push(await device('a', [22]), await device('b', [22]))), testAt: '2027-01-05T18:05:00Z' };
    const record = new Set<string>();
    const lines: string[] = [];
    const go = () =>
      remind([{ name: 'account 1', load: async () => ({ push: file, state: async () => plan() }) }], {
        now,
        record,
        log: (l) => lines.push(l),
      });
    expect(await go()).toEqual({ sent: 2, failed: 0 });
    expect(lines).toEqual(['account 1, a: test sent.', 'account 1, b: test sent.']);
    expect(await go()).toEqual({ sent: 0, failed: 0 });
    expect(bodies).toHaveLength(2);
  });

  it('does not load a plan while no device is due', async () => {
    const file = await push(await device('later', [20]));
    const state = vi.fn(async () => plan());
    await remind([{ name: 'account 1', load: async () => ({ push: file, state }) }], { now, record: new Set(), log: () => {} });
    expect(state).not.toHaveBeenCalled();
  });

  it('goes on after a failure and tries the failed device again next time', async () => {
    let down = true;
    vi.stubGlobal('fetch', async (u: string) => {
      if (down && u.endsWith('/a')) throw new Error('no network');
      return new Response(null, { status: 201 });
    });
    const file = await push(await device('a', [18]), await device('b', [18]));
    const record = new Set<string>();
    const sources = [
      { name: 'account 1', load: async () => Promise.reject(new Error('broken')) },
      { name: 'account 2', load: async () => ({ push: file, state: async () => plan() }) },
    ];
    expect(await remind(sources, { now, record, log: () => {} })).toEqual({ sent: 1, failed: 2 });
    down = false;
    expect(await remind(sources.slice(1), { now, record, log: () => {} })).toEqual({ sent: 1, failed: 0 });
  });
});

describe('reading Firestore for the reminder service', () => {
  afterEach(() => vi.unstubAllGlobals());
  const at = { docs: 'https://firestore.example/documents', token: 't' };

  it('asks for the small settings only, not the plans', async () => {
    let body = '';
    vi.stubGlobal('fetch', async (_u: string, init: RequestInit) => {
      body = String(init.body);
      return Response.json([
        { document: { name: 'x/documents/users/u1/data/planner' } },
        { document: { name: 'x/documents/users/u1/data/push', fields: { text: { stringValue: 'settings' } } } },
      ]);
    });
    expect(await readPushSettings(at)).toEqual([{ uid: 'u1', text: 'settings' }]);
    expect(JSON.parse(body).structuredQuery.select.fields).toEqual([{ fieldPath: 'text' }]);
  });

  it('takes a missing plan as none', async () => {
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 404 }));
    expect(await readPlanner(at, 'u1')).toBeNull();
  });
});
