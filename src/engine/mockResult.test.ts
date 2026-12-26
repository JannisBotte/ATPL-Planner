import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { ResultLog } from '../domain/types';
import { buildModel } from './model';
import { examPct } from './mockResult';
import { setDone } from './setDone';

const mock = (over: Partial<ResultLog>): ResultLog => ({
  id: 'm',
  date: '2027-05-15',
  bank: 'atplq',
  subject: '032',
  topics: [],
  mode: 'mock',
  questions: 45,
  source: 'extension',
  ...over,
});
const model = (...logs: ResultLog[]) => buildModel({ ...defaultState(), logs }, null);

describe('a mock as the exam would count it', () => {
  it('takes a question left open as a wrong one', () => {
    expect(examPct(mock({ pct: 90 }))).toBe(90);
    expect(examPct(mock({ questions: 30, pct: 90, skipped: 15 }))).toBe(60);
    expect(model(mock({ questions: 30, pct: 90, skipped: 15 })).subjects['032'].mocks).toEqual([{ date: '2027-05-15', pct: 60, open: 15 }]);
  });

  it('leaves out one stopped early, and keeps its set open', () => {
    const stopped = mock({ questions: 10, pct: 90, skipped: 35 });
    expect(model(stopped).subjects['032'].mocks).toEqual([]);
    const set = { bank: 'atplq' as const, mode: 'mock' as const, questions: 45 };
    expect(setDone(set, [stopped])).toBe(false);
    // the clock ended it: done
    expect(setDone(set, [mock({ questions: 30, pct: 90, skipped: 15 })])).toBe(true);
  });

  it('learns from the answers per topic when the bank reports them', () => {
    const m = model(
      mock({
        pct: 60,
        parts: [
          { id: '032-01', questions: 20, correct: 8 },
          { id: '032-02', questions: 22, correct: 19 },
          { id: '032-03', questions: 3, correct: 0 },
        ],
      }),
    ).topics;
    expect(m['032-01']).toMatchObject({ score: 40, wrongOpen: 12, seen: 0 });
    // three questions are too few for a score, but their wrong answers are open
    expect(m['032-03']).toMatchObject({ score: null, wrongOpen: 3 });
    // without them it says nothing about a single topic
    expect(model(mock({ pct: 60 })).topics['032-01']).toMatchObject({ score: null, wrongOpen: 0 });
  });
});
