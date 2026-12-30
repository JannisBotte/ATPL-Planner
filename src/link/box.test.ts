import { describe, expect, it } from 'vitest';
import { addToLadder, marksOf, mergeLadders, type Ladder } from '../shared/ladder';
import type { SyncPayload } from '../shared/schema';
import { Box, nobody } from './box';
import { Counts } from './counts';
import type { BankReply, PlannerReply } from './protocol';
import { handleLink } from './service';

const T = Date.parse('2027-01-05T10:00:00Z');
const test = (id: string, at = '10:00'): SyncPayload => ({
  schema: 1,
  source: 'atplq',
  capturedAt: `2027-01-05T${at}:00.000Z`,
  attempts: [{ id, at: `2027-01-05T${at}:00.000Z`, subject: '050', questions: 20, correct: 16 }],
});

/** The service with made-up accounts: a sign-in token is the user's name. */
function service() {
  let now = T;
  const boxes = new Map<string, Box>();
  const kept = new Map<string, Map<string, unknown>>();
  const box = (uid: string) => {
    if (!boxes.has(uid)) {
      const m = new Map<string, unknown>();
      kept.set(uid, m);
      const store = {
        get: async <X>(k: string) => structuredClone(m.get(k)) as X | undefined,
        put: async (k: string, v: unknown) => void m.set(k, structuredClone(v)),
        delete: async (k: string) => m.delete(k),
      };
      boxes.set(uid, new Box(store, nobody()));
    }
    return boxes.get(uid)!;
  };
  const deps = {
    verify: async (t: string) => (/^user/.test(t) ? t : null),
    planner: (uid: string, c: never, made?: never) => box(uid).planner(c, now, made),
    bank: (uid: string, c: never, who: never) => box(uid).bank(c, who, now),
  };
  const post = async (token: string, body: unknown, origin = 'https://atpl-planner.web.app') => {
    const r = await handleLink(
      new Request('https://x/link', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, origin },
        body: JSON.stringify(body),
      }),
      deps as never,
    );
    return { status: r.status, body: await r.json() };
  };
  return {
    kept,
    post,
    pass: (s: number) => (now += s * 1000),
    planner: async (c: object = {}, uid = 'user1') => (await post(uid, { as: 'planner', ...c })).body as PlannerReply,
    atplq: async (key: string, c: object = {}) =>
      (await post(key, { as: 'bank', state: 'ready', idle: 0, ...c }, 'https://app.atplquestions.com')).body as BankReply,
  };
}

describe('devices used together', () => {
  it('fills in a set where ATPLQ is open, and works the other way round just the same', async () => {
    const s = service();
    const a = (await s.planner({ add: 'iPad' })).key!;
    const b = (await s.planner({ add: 'iPad' })).key!;
    for (const [key, name] of [
      [b, 'iPad 2'],
      [a, 'iPad'],
    ]) {
      s.pass(60);
      await s.atplq(key);
      const { screens } = await s.planner();
      expect(screens).toEqual([{ id: expect.any(String), name, state: 'ready' }]);
      expect((await s.planner({ send: { to: screens[0].id, id: `for ${name}`, set: 'ATPLP1:x' }, ask: `for ${name}` })).set).toBe(
        'waiting',
      );
      // the other device does not get it
      expect((await s.atplq(key === a ? b : a)).set).toBeUndefined();
      const got = (await s.atplq(key)).set!;
      expect(got).toEqual({ id: `for ${name}`, set: 'ATPLP1:x' });
      expect((await s.atplq(key, { took: got.id })).set).toBeUndefined();
      expect((await s.planner({ ask: got.id })).set).toBe('taken');
    }
  });

  it('shows only devices with ATPLQ in front, the one touched last first, and leaves a running test alone', async () => {
    const s = service();
    const keys = [(await s.planner({ add: 'iPad' })).key!, (await s.planner({ add: 'Computer' })).key!];
    await s.atplq(keys[0], { idle: 5 });
    await s.atplq(keys[1], { idle: 300 });
    expect((await s.planner()).screens.map((x) => x.name)).toEqual(['iPad', 'Computer']);
    await s.atplq(keys[0], { state: 'test' });
    const { screens } = await s.planner();
    expect(screens[0]).toMatchObject({ name: 'iPad', state: 'test' });
    await s.planner({ send: { to: screens[0].id, id: '1', set: 'ATPLP1:x' } });
    expect((await s.atplq(keys[0], { state: 'test' })).set).toBeUndefined();
    await s.atplq(keys[1], { bye: true });
    expect((await s.planner()).screens).toHaveLength(1);
    s.pass(120);
    expect((await s.planner()).screens).toEqual([]);
    // too old to be filled in
    s.pass(600);
    expect((await s.atplq(keys[0])).set).toBeUndefined();
    expect((await s.planner({ ask: '1' })).set).toBe('gone');
  });

  it('keeps finished tests until a planner has them, also one that comes in between', async () => {
    const s = service();
    const key = (await s.planner({ add: 'iPad' })).key!;
    await s.atplq(key, { results: [test('q1')] });
    const first = (await s.planner()).results!;
    await s.atplq(key, { results: [test('q2', '11:00')] });
    const both = (await s.planner({ ack: first.rev })).results!;
    expect(both.payloads[0].attempts!.map((x) => x.id)).toEqual(['q2', 'q1']);
    expect((await s.planner({ ack: both.rev })).results).toBeUndefined();
  });

  it('brings the counts per question to every side', async () => {
    const s = service();
    const key = (await s.planner({ add: 'iPad' })).key!;
    const side = (call: (c: object) => Promise<{ lv: number; questions?: Ladder }>, mine: Ladder) => {
      const counts = new Counts();
      return {
        mine: () => mine,
        answer: (l: Ladder) => (mine = l),
        look: async () => {
          for (let i = 0; i < 2; i++) {
            const questions = counts.missing(mine);
            const theirs = counts.answered(await call({ lv: counts.lv, questions }), questions, true);
            if (theirs) mine = mergeLadders(mine, theirs);
          }
          return counts.missing(mine);
        },
      };
    };
    const atplq = side((c) => s.atplq(key, c), addToLadder({}, '901', '2027-01-01', { '1': false }));
    const planner = side((c) => s.planner(c), addToLadder({}, '902', '2027-01-02', { '1': false, '2': false }));
    for (const x of [atplq, planner, atplq]) expect(await x.look()).toBeUndefined();
    expect(atplq.mine()).toEqual(planner.mine());
    expect(marksOf(planner.mine()['1'])).toHaveLength(2);
    atplq.answer(addToLadder(atplq.mine(), '903', '2027-01-05', { '2': true }));
    await atplq.look();
    await planner.look();
    expect(planner.mine()).toEqual(atplq.mine());
    // nothing new: no counts travel
    expect((await s.planner({ lv: (await s.planner()).lv })).questions).toBeUndefined();
  });

  it('keeps the newer bookmark names', async () => {
    const s = service();
    const key = (await s.planner({ add: 'iPad' })).key!;
    const names = (later: string) => ({ names: { later, last: null }, auto: true });
    await s.planner({ config: { ...names('Nochmal'), at: '2027-01-02' } });
    await s.planner({ config: { ...names('Review later'), at: '2027-01-01' } });
    expect((await s.atplq(key)).config).toMatchObject(names('Nochmal'));
  });

  it('answers only its own account and keys, and forgets all when switched off', async () => {
    const s = service();
    const key = (await s.planner({ add: 'iPad' })).key!;
    await s.atplq(key, { results: [test('q1')] });
    expect(JSON.stringify([...s.kept.get('user1')!])).not.toContain(key.split('~')[3]);
    expect((await s.planner({}, 'user2')).results).toBeUndefined();
    expect((await s.post('nobody', { as: 'planner' })).status).toBe(401);
    expect((await s.post('user1', { as: 'planner' }, 'https://elsewhere.example')).status).toBe(401);
    // a key cannot ask as a planner, nor for another account, nor with a wrong secret
    expect((await s.post(key, { as: 'planner' })).status).toBe(400);
    expect((await s.post(key.replace('user1', 'user2'), { as: 'bank', state: 'ready' })).status).toBe(401);
    expect((await s.post(key.slice(0, -1) + (key.endsWith('0') ? '1' : '0'), { as: 'bank', state: 'ready' })).status).toBe(401);
    await s.planner({ off: true });
    expect(s.kept.get('user1')!.size).toBe(0);
    expect((await s.post(key, { as: 'bank', state: 'ready' })).status).toBe(401);
  });

  it('answers with an error, not a crash, when something is odd', async () => {
    const s = service();
    for (const body of [null, [], 'x', { as: 'bank' }, { as: 'planner', send: 5, config: { names: 3 }, questions: [1] }]) {
      const r = await s.post('user1', body);
      expect([200, 400]).toContain(r.status);
    }
  });
});
