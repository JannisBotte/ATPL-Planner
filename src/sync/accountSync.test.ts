import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { PlannerState, ResultLog } from '../domain/types';
import { accountRound, type CloudStore } from './accountSync';
import { packState, unpackState, type CloudDoc } from './cloudData';

const log = (id: string): ResultLog =>
  ({
    id,
    date: '2026-12-20',
    at: '2026-12-20T10:00:00.000Z',
    bank: 'atplq',
    subject: '022',
    topics: [],
    mode: 'unseen',
    questions: 10,
    correct: 8,
    source: 'manual',
  }) as ResultLog;
const state = (ids: string[], updatedAt: string): PlannerState => ({ ...defaultState(), logs: ids.map(log), updatedAt });

/** An account's document held in memory, counting writes. */
function memory(doc: CloudDoc | null = null) {
  const m = { doc, writes: 0 };
  const store: CloudStore = {
    read: async () => m.doc,
    write: async (d, seen) => {
      if (m.doc?.writtenAt !== seen) return false;
      m.doc = d;
      m.writes++;
      return true;
    },
  };
  return { m, store };
}

describe('account sync', () => {
  it('packs the state small and reads it back the same', async () => {
    const s = state(['a', 'b'], '2026-12-20T10:00:00.000Z');
    const d = await packState(s);
    expect(d.v).toBe(1);
    expect(d.data.length).toBeLessThan(JSON.stringify(s).length);
    expect((await unpackState(d))!.logs.map((l) => l.id)).toEqual(['a', 'b']);
  });

  it('first sign-in: what the browser holds goes into an empty account', async () => {
    const { m, store } = memory();
    const r = await accountRound({ uid: 'u1' }, store, () => state(['a'], '2026-12-20T10:00:00.000Z'));
    expect(r.pushed).toBe(true);
    expect(r.state).toBeNull();
    expect((await unpackState(m.doc))!.logs.map((l) => l.id)).toEqual(['a']);
  });

  it('a second device gets the account’s results and keeps its own', async () => {
    const { m, store } = memory(await packState(state(['a'], '2026-12-20T10:00:00.000Z')));
    const r = await accountRound({ uid: 'u1' }, store, () => state(['b'], '2026-12-21T10:00:00.000Z'));
    expect(r.state!.logs.map((l) => l.id).sort()).toEqual(['a', 'b']);
    expect((await unpackState(m.doc))!.logs.map((l) => l.id).sort()).toEqual(['a', 'b']);
  });

  it('another device writes in between: its copy is merged, not overwritten', async () => {
    const { m, store } = memory(await packState(state(['a'], '2026-12-20T10:00:00.000Z'), new Date('2026-12-20T10:00:00Z')));
    const other = await packState(state(['a', 'phone'], '2026-12-21T09:00:00.000Z'), new Date('2026-12-21T09:00:00Z'));
    let first = true;
    const racing: CloudStore = {
      ...store,
      write: (d, seen) => {
        if (first) m.doc = other;
        first = false;
        return store.write(d, seen);
      },
    };
    const r = await accountRound({ uid: 'u1' }, racing, () => state(['b'], '2026-12-21T10:00:00.000Z'));
    expect(r.pushed).toBe(true);
    expect((await unpackState(m.doc))!.logs.map((l) => l.id).sort()).toEqual(['a', 'b', 'phone']);
    // always slower than the others: it says so instead of overwriting
    await expect(
      accountRound({ uid: 'u1' }, { ...store, write: async () => false }, () => state(['c'], '2026-12-21T11:00:00.000Z')),
    ).rejects.toThrow('Another device');
  });

  it('nothing new on either side: no write', async () => {
    const s = state(['a'], '2026-12-20T10:00:00.000Z');
    const { m, store } = memory();
    const first = await accountRound({ uid: 'u1' }, store, () => s);
    const again = await accountRound(first.cfg, store, () => s);
    expect(again).toMatchObject({ state: null, pushed: false });
    expect(m.writes).toBe(1);
  });

  it('another account used this browser last: its data is not taken in', async () => {
    const { m, store } = memory(await packState(state(['mine'], '2026-12-20T10:00:00.000Z')));
    const r = await accountRound({ uid: 'u2' }, store, () => state(['friend'], '2026-12-21T10:00:00.000Z'), true);
    expect(r.state!.logs.map((l) => l.id)).toEqual(['mine']);
    expect(m.writes).toBe(0);
    // and a new account in such a browser starts empty
    const empty = memory();
    const r2 = await accountRound({ uid: 'u3' }, empty.store, () => state(['friend'], '2026-12-21T10:00:00.000Z'), true);
    expect(r2.state!.logs).toEqual([]);
  });
});
