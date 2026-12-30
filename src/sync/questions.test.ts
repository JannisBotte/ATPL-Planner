import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addToLadder, ladderCounts, sameLadder } from '../shared/ladder';
import type { QuestionsDoc, QuestionsStore } from './questions';

const kept = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => void kept.set(k, v),
  removeItem: (k: string) => void kept.delete(k),
});
const { questionsRound, useQuestions } = await import('./questions');

function account() {
  const m = { doc: null as QuestionsDoc | null, writes: 0, inBetween: null as (() => void) | null };
  const store: QuestionsStore = {
    read: async () => m.doc,
    write: async (d, seen) => {
      m.inBetween?.();
      m.inBetween = null;
      if (m.doc?.writtenAt !== seen) return false;
      m.doc = d;
      m.writes++;
      return true;
    },
    remove: async () => void (m.doc = null),
  };
  return { m, store };
}
const ipad = addToLadder({}, '901', '2027-01-01', { '1': false });
const laptop = addToLadder(addToLadder({}, '902', '2027-01-02', { '1': true, '2': false }), '903', '2027-01-04', { '2': true });
const set = (l: typeof ipad) => useQuestions.getState().set(l);
const at = (n: number) => new Date(Date.UTC(2027, 0, 5, 0, 0, n));

describe('the count per question in the account', () => {
  beforeEach(() => set({}));
  it('is the same on both devices after a round each, and is written only when new', async () => {
    const { m, store } = account();
    set(ipad);
    await questionsRound(store, false, at(1));
    set(laptop);
    await questionsRound(store, false, at(2));
    const all = useQuestions.getState().ladder;
    expect(ladderCounts(all)).toEqual({ wrong: 1, once: 1, safe: 0 });
    set(ipad);
    await questionsRound(store, false, at(3));
    expect(sameLadder(useQuestions.getState().ladder, all)).toBe(true);
    expect(m.writes).toBe(2);
  });
  it('starts over when another device writes in between', async () => {
    const { m, store } = account();
    set(laptop);
    await questionsRound(store, false, at(1));
    const theirs = m.doc!;
    m.doc = null;
    set(ipad);
    m.inBetween = () => (m.doc = theirs);
    await questionsRound(store, false, at(2));
    expect(Object.keys(useQuestions.getState().ladder)).toEqual(['1', '2']);
    expect(m.writes).toBe(2);
  });
  it('does not take over what another account left in this browser', async () => {
    const { m, store } = account();
    set(ipad);
    await questionsRound(store, true, at(1));
    expect(useQuestions.getState().ladder).toEqual({});
    expect(m.doc).toBeNull();
  });
});
