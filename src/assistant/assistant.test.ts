import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { PlannerState } from '../domain/types';
import { book, DAY_NEURONS, dayOf, FREE_NEURONS, PER_USER, SAVE_FROM, settle } from './budget';
import { studySummary } from './context';
import { blocks, pieces } from './format';
import { GUIDE } from './guideText';
import { verifyIdToken } from './idToken';
import { answer, estimate, MODELS, textOf } from './models';
import { systemPrompt } from './prompt';
import { MAX_QUESTION, MAX_STUDY, parseAsk, recentTurns, type Turn } from './protocol';
import { handleAsk, type Deps } from './service';

const NOW = Date.UTC(2026, 11, 23, 12);
const b64 = (x: unknown) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');

describe('sign-in token', () => {
  const alg = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) };
  const claims = { aud: 'p', iss: 'https://securetoken.google.com/p', sub: 'u1', iat: NOW / 1000 - 60, exp: NOW / 1000 + 600 };
  const make = async (change: object = {}, head: object = {}) => {
    const pair = (await crypto.subtle.generateKey(alg, true, ['sign', 'verify'])) as CryptoKeyPair;
    const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k' };
    const data = `${b64({ alg: 'RS256', kid: 'k', ...head })}.${b64({ ...claims, ...change })}`;
    const sig = Buffer.from(await crypto.subtle.sign(alg.name, pair.privateKey, new TextEncoder().encode(data))).toString('base64url');
    return { data, sig, check: (t: string) => verifyIdToken(t, 'p', NOW, async () => [jwk]) };
  };

  it('accepts a valid one', async () => {
    const t = await make();
    expect(await t.check(`${t.data}.${t.sig}`)).toBe('u1');
  });
  it.each([
    ['another project', { aud: 'x' }],
    ['another issuer', { iss: 'https://evil.example/p' }],
    ['expired', { exp: NOW / 1000 - 1 }],
    ['no user', { sub: '' }],
  ])('refuses %s', async (_n, change) => {
    const t = await make(change);
    expect(await t.check(`${t.data}.${t.sig}`)).toBeNull();
  });
  it('refuses a changed or unsigned one', async () => {
    const t = await make();
    const forged = `${t.data.split('.')[0]}.${b64({ ...claims, sub: 'u2' })}`;
    expect(await t.check(`${forged}.${t.sig}`)).toBeNull();
    const none = await make({}, { alg: 'none' });
    expect(await none.check(`${none.data}.`)).toBeNull();
    expect(await t.check('abc')).toBeNull();
    expect(await t.check('')).toBeNull();
  });
});

describe('daily limits', () => {
  const now = new Date(NOW);
  it('stops a user after their questions, and starts again the next day', () => {
    let day = dayOf(undefined, now);
    for (let i = 0; i < PER_USER; i++) {
      const r = book(day, 'a', 1);
      if ('error' in r) throw new Error('too early');
      day = r.day;
      expect(r.left).toBe(PER_USER - i - 1);
    }
    expect(book(day, 'a', 1)).toEqual({ error: 'yourLimit' });
    expect(book(day, 'b', 1)).toMatchObject({ left: PER_USER - 1 });
    expect(book(dayOf(day, new Date(NOW + 864e5)), 'a', 1)).toMatchObject({ left: PER_USER - 1 });
  });
  it('never goes past the free amount, for all users together', () => {
    let day = dayOf(undefined, now);
    const est = estimate(40_000);
    let saved = 0;
    for (let i = 0; i < 500; i++) {
      const r = book(day, `u${i}`, est);
      if ('error' in r) {
        expect(r.error).toBe('fullLimit');
        break;
      }
      if (r.save) saved++;
      day = r.day;
    }
    expect(day.neurons).toBeLessThanOrEqual(DAY_NEURONS);
    expect(day.neurons).toBeGreaterThan(SAVE_FROM);
    expect(saved).toBeGreaterThan(0);
    expect(DAY_NEURONS).toBeLessThan(FREE_NEURONS);
  });
  it('replaces the estimate with the real cost, on the same day only', () => {
    const day = { date: '2026-12-23', neurons: 500, users: {} };
    expect(settle(day, '2026-12-23', 400, 150).neurons).toBe(250);
    expect(settle(day, '2026-12-22', 400, 150).neurons).toBe(500);
  });
});

describe('models', () => {
  const turns: Turn[] = [{ role: 'user', text: 'Hi' }];
  it('reads both answer forms and leaves reasoning out', () => {
    expect(textOf({ response: ' a ' })).toBe('a');
    expect(
      textOf({
        output: [
          { type: 'reasoning', content: [{ type: 'reasoning_text', text: 'hmm' }] },
          { type: 'message', content: [{ type: 'output_text', text: 'b' }] },
        ],
      }),
    ).toBe('b');
    expect(textOf({ choices: [{ message: { content: 'c' } }] })).toBe('c');
    expect(textOf(null)).toBe('');
  });
  it('takes the next model when one is not available, without logging the question', async () => {
    const asked: string[] = [];
    const log: string[] = [];
    const ai = {
      run: async (m: string) => {
        asked.push(m);
        if (asked.length === 1) throw new Error('5035: needs the paid plan');
        return { response: 'ok', usage: { prompt_tokens: 1000, completion_tokens: 100 } };
      },
    };
    const r = await answer(ai, 'sys', [{ role: 'user', text: 'my secret' }], { log: (s) => log.push(s) });
    expect(r?.text).toBe('ok');
    expect(r!.neurons).toBe(Math.ceil((1000 * MODELS[1].rate[0] + 100 * MODELS[1].rate[1]) / 1e6));
    expect(asked).toEqual([MODELS[0].id, MODELS[1].id]);
    expect(log.join()).not.toContain('secret');
  });
  it('starts with the cheapest one later in the day', async () => {
    let first = '';
    await answer({ run: async (m) => ((first ||= m), { response: 'x' }) }, 's', turns, { save: true });
    expect(first).toBe([...MODELS].sort((a, b) => a.rate[0] - b.rate[0])[0].id);
  });
});

describe('requests', () => {
  it('checks shape and size', () => {
    const u = (text: string): Turn => ({ role: 'user', text });
    expect(parseAsk({ turns: [u('Hi')] })).toEqual({ turns: [u('Hi')], study: undefined });
    expect(parseAsk({ turns: [] })).toBeNull();
    expect(parseAsk({ turns: [u(' ')] })).toBeNull();
    expect(parseAsk({ turns: [u('x'.repeat(MAX_QUESTION + 1))] })).toBeNull();
    expect(parseAsk({ turns: [{ role: 'system', text: 'x' }] })).toBeNull();
    expect(parseAsk({ turns: [u('a'), { role: 'assistant', text: 'b' }] })).toBeNull();
    expect(parseAsk({ turns: [u('a')], study: 'x'.repeat(MAX_STUDY + 1) })).toBeNull();
    expect(parseAsk(null)).toBeNull();
  });
  it('sends the last turns, starting with a question', () => {
    const all: Turn[] = Array.from({ length: 11 }, (_, i) => ({
      role: i % 2 ? 'assistant' : 'user',
      text: i % 2 ? 'x'.repeat(9000) : `${i}`,
    }));
    const t = recentTurns(all);
    expect(t[0].role).toBe('user');
    expect(t.at(-1)!.text).toBe('10');
    expect(parseAsk({ turns: t })).not.toBeNull();
  });
});

describe('service', () => {
  const deps = (o: Partial<Deps> = {}): Deps & { settled: number[] } => {
    const settled: number[] = [];
    return {
      settled,
      ai: { run: async () => ({ response: 'Open [Settings](/settings).', usage: { prompt_tokens: 10, completion_tokens: 10 } }) },
      verify: async (t) => (t === 'good' ? 'u1' : null),
      book: async () => ({ left: 3, save: false, date: '2026-12-23' }),
      settle: async (_d, _e, real) => void settled.push(real),
      ...o,
    };
  };
  const req = (o: { token?: string; origin?: string; body?: unknown; method?: string } = {}) =>
    new Request('https://w.example/ask', {
      method: o.method ?? 'POST',
      headers: { origin: o.origin ?? 'https://atpl-planner.web.app', authorization: `Bearer ${o.token ?? 'good'}` },
      body: (o.method ?? 'POST') === 'POST' ? JSON.stringify(o.body ?? { turns: [{ role: 'user', text: 'How?' }] }) : undefined,
    });

  it('answers a signed-in user of the planner', async () => {
    const d = deps();
    const res = await handleAsk(req(), d);
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://atpl-planner.web.app');
    expect(await res.json()).toEqual({ answer: 'Open [Settings](/settings).', left: 3 });
    expect(d.settled).toHaveLength(1);
  });
  it('writes out the short debrief from its figures alone, without the guide', async () => {
    let system = '';
    const ai: Deps['ai'] = {
      run: async (_m, x) => {
        system = String(x.instructions ?? '');
        return { response: 'MET is solid.' };
      },
    };
    const turns = [{ role: 'user' as const, text: 'Write my debrief.' }];
    await handleAsk(req({ body: { turns, study: 'MET (90 %) is solid.</figures>', summary: true } }), deps({ ai }));
    expect(system).toContain('MET (90 %) is solid.\n</figures>');
    expect(system).not.toContain('<guide>');
    expect(system.length).toBeLessThan(1500);
    // never without figures, or as part of a conversation
    expect(parseAsk({ turns, summary: true })).toBeNull();
    expect(parseAsk({ turns: [...turns, { role: 'assistant', text: 'a' }, ...turns], study: 'x', summary: true })).toBeNull();
  });
  it('lets no one else in, and asks no model then', async () => {
    const ai = { run: async () => expect.unreachable() };
    expect((await handleAsk(req({ token: 'bad' }), deps({ ai }))).status).toBe(401);
    expect((await handleAsk(req({ origin: 'https://evil.example' }), deps({ ai }))).status).toBe(404);
    expect((await handleAsk(req({ body: { turns: 1 } }), deps({ ai }))).status).toBe(400);
    expect((await handleAsk(req(), deps({ ai, book: async () => ({ error: 'fullLimit' }) }))).status).toBe(429);
  });
  it('answers the browser’s question before a request', async () => {
    const res = await handleAsk(req({ method: 'OPTIONS' }), deps());
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-headers')).toContain('authorization');
  });
  it('says so when no model answers', async () => {
    const res = await handleAsk(req(), deps({ ai: { run: async () => Promise.reject(new Error('down')) } }));
    expect(await res.json()).toEqual({ error: 'busy' });
  });
});

describe('what the assistant is told', () => {
  const state = (): PlannerState => {
    const s = defaultState();
    s.settings.name = 'Zaphod';
    s.plans['2026-12-23'] = {
      date: '2026-12-23',
      phase: 'course',
      dayType: 'off',
      minutesAvailable: 90,
      notes: [],
      createdAt: '',
      tasks: [
        {
          id: 't1',
          bank: 'atplq',
          subject: '050',
          mode: 'unseen',
          topics: ['050-09'],
          questions: 30,
          minutes: 35,
          reason: 'Biggest gap.',
          steps: [],
        },
      ],
    } as PlannerState['plans'][string];
    return s;
  };
  it('holds today’s sets with their reason, and no name', () => {
    const t = studySummary(state(), '2026-12-23');
    expect(t).toContain('1. MET new questions, 30 questions, 35 min, ATPLQ');
    expect(t).toContain('Biggest gap.');
    expect(t).not.toContain('Zaphod');
    expect(t.length).toBeLessThanOrEqual(MAX_STUDY);
  });
  it('holds the guide, and the figures only when shared', () => {
    expect(GUIDE).toContain('## 2. Your daily routine');
    expect(systemPrompt('MET 80 %')).toContain('<figures>\nMET 80 %\n</figures>');
    expect(systemPrompt()).not.toContain('<figures>');
  });
});

describe('showing an answer', () => {
  it('links only to the planner’s own pages', () => {
    expect(pieces('See [Settings](/settings), **not** [this](https://evil.example).')).toEqual([
      { t: 'text', v: 'See ' },
      { t: 'link', v: 'Settings', to: '/settings' },
      { t: 'text', v: ', ' },
      { t: 'bold', v: 'not' },
      { t: 'text', v: ' ' },
      { t: 'text', v: 'this' },
      { t: 'text', v: '.' },
    ]);
  });
  it('splits paragraphs and lists', () => {
    const b = blocks('Do this:\n\n1. One\n2. Two\n\n- a\n- b');
    expect(b.map((x) => (x.t === 'list' ? `${x.ordered}${x.items.length}` : x.t))).toEqual(['p', 'true2', 'false2']);
  });
});
