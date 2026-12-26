import { describe, expect, it } from 'vitest';
import type { ResultLog } from '../domain/types';
import { roundsOf, withTests } from './rounds';
import { setDone } from './setDone';

const set = { bank: 'freetas' as const, mode: 'unseen' as const, questions: 78, minutes: 282 };
const quiz = (questions: number) => ({ questions, source: 'extension', pct: 80 }) as ResultLog;

describe('long sets in rounds', () => {
  it('splits a set of more than 100 minutes, but never a mock', () => {
    expect(roundsOf(set)).toEqual({ rounds: 4, each: 20 });
    expect(roundsOf({ ...set, minutes: 100 })).toBeNull();
    expect(roundsOf({ ...set, mode: 'mock', minutes: 120 })).toBeNull();
  });

  it('is done after all its rounds, or most of its questions, not after the first', () => {
    const t = withTests(set);
    expect(t).toMatchObject({ tests: 4 });
    expect(setDone(t, [quiz(20)])).toBe(false);
    expect(setDone(t, [quiz(20), quiz(20)])).toBe(false);
    expect(setDone(t, [quiz(20), quiz(20), quiz(20)])).toBe(true);
    expect(setDone(t, [quiz(15), quiz(15), quiz(15), quiz(12)])).toBe(true);
    // a plan from before: as it was
    expect(setDone(set, [quiz(20)])).toBe(true);
  });

  it('takes both tests of a FreeTAS review, and leaves a short set as it is', () => {
    const review = withTests({ ...set, mode: 'review', questions: 20, minutes: 40 });
    expect(setDone(review, [quiz(8)])).toBe(false);
    expect(setDone(review, [quiz(8), quiz(12)])).toBe(true);
    expect(withTests({ ...set, questions: 20, minutes: 40 })).not.toHaveProperty('tests');
    expect(withTests({ ...set, bank: 'atplq', mode: 'review', questions: 20, minutes: 40 })).not.toHaveProperty('tests');
  });
});
