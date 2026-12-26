import { describe, expect, it } from 'vitest';
import type { ResultLog } from '../domain/types';
import { takenFrom } from '../import/doubles';
import { saveResult } from './results';
import { roundsOf, withTests } from './rounds';
import { setDone } from './setDone';

const set = { bank: 'freetas' as const, mode: 'unseen' as const, questions: 78, minutes: 282 };
const quiz = (questions: number) => ({ questions, source: 'extension', pct: 80 }) as ResultLog;

describe('long sets in rounds', () => {
  it('splits a set of more than 100 minutes, but never a mock', () => {
    expect(roundsOf(set)).toEqual({ rounds: 4, each: 20 });
    expect(roundsOf({ ...set, minutes: 100 })).toBeNull();
    expect(roundsOf({ ...set, mode: 'mock', minutes: 120 })).toBeNull();
    expect(roundsOf({ ...set, mode: 'review' })).toBeNull();
  });

  it('is done after all its rounds, or most of its questions, not after the first', () => {
    const t = withTests(set);
    expect(t).toMatchObject({ tests: 4 });
    expect(setDone(t, [quiz(20)])).toBe(false);
    expect(setDone(t, [quiz(20), quiz(20)])).toBe(false);
    expect(setDone(t, [quiz(20), quiz(20), quiz(20)])).toBe(false);
    expect(setDone(t, [quiz(25), quiz(25), quiz(22)])).toBe(true);
    expect(setDone(t, [quiz(15), quiz(15), quiz(15), quiz(12)])).toBe(true);
    // a plan from before: as it was
    expect(setDone(set, [quiz(20)])).toBe(true);
  });

  it('adds up rounds entered by hand, until you say it is done', () => {
    const t = { ...withTests(set), id: 't1' };
    const round = (id: string, extra: Partial<ResultLog> = {}) =>
      ({ ...quiz(20), id, date: '2027-03-08', taskId: 't1', source: 'manual', round: true, ...extra }) as ResultLog;
    let s = saveResult({ logs: [], deletedLogs: [] }, round('a'));
    s = saveResult(s, round('b'));
    expect(s.logs).toHaveLength(2);
    expect(setDone(t, s.logs)).toBe(false);
    expect(setDone(t, saveResult(s, round('c', { questions: 32 })).logs)).toBe(true);
    expect(setDone(t, saveResult(s, round('c', { questions: 5, closed: true })).logs)).toBe(true);
    // the bank's record of a round takes its place without closing the set
    expect(takenFrom(round('a'), { questions: 20 })).not.toHaveProperty('closed');
    // a result for the whole set replaces them
    expect(saveResult(s, round('d', { round: undefined })).logs).toHaveLength(1);
  });

  it('takes both tests of a FreeTAS review, and leaves a short set as it is', () => {
    const review = withTests({ ...set, mode: 'review', questions: 20, minutes: 40 });
    expect(setDone(review, [quiz(8)])).toBe(false);
    expect(setDone(review, [quiz(8), quiz(12)])).toBe(true);
    expect(withTests({ ...set, questions: 20, minutes: 40 })).not.toHaveProperty('tests');
    expect(withTests({ ...set, bank: 'atplq', mode: 'review', questions: 20, minutes: 40 })).not.toHaveProperty('tests');
  });
});
