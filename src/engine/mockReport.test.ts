import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { ResultLog } from '../domain/types';
import { mockReports } from './mockReport';

const mock = (over: Partial<ResultLog>): ResultLog => ({
  id: 'm',
  date: '2027-05-15',
  bank: 'atplq',
  subject: '032',
  topics: [],
  mode: 'mock',
  questions: 45,
  pct: 80,
  source: 'extension',
  ...over,
});
const of = (...logs: ResultLog[]) => mockReports({ ...defaultState(), logs }, '2027-05-15');

describe('what a mock says', () => {
  it('gives the questions over or under the pass mark, and the change to the one before', () => {
    // 45 questions: 34 needed
    const [r] = of(mock({ id: 'a', date: '2027-05-10', pct: 70 }), mock({ pct: 80 }));
    expect(r).toMatchObject({ code: '032', pct: 80, margin: 2, change: 10, lost: [], open: 0 });
    expect(of(mock({ pct: 60 }))[0]).toMatchObject({ margin: -7, change: null });
    // the one before is of the same subject, also on the same day
    expect(of(mock({ id: 'a', subject: '010', pct: 50 }), mock({}))[1].change).toBeNull();
    expect(of(mock({ id: 'a', at: '2027-05-15T08:00:00Z', pct: 60 }), mock({ at: '2027-05-15T15:00:00Z' })).map((x) => x.change)).toEqual([
      null,
      20,
    ]);
  });

  it('counts questions left open as wrong, and leaves out a mock that was stopped', () => {
    expect(of(mock({ questions: 30, pct: 90, skipped: 15 }))[0]).toMatchObject({ pct: 60, open: 15, margin: -7 });
    expect(of(mock({ questions: 10, skipped: 35 }))).toEqual([]);
  });

  it('names the topics that cost the most, not one wrong answer', () => {
    const [r] = of(
      mock({
        parts: [
          { id: '032-01', questions: 20, correct: 17 },
          { id: '032-02', questions: 10, correct: 5 },
          { id: '032-03', questions: 10, correct: 9 },
          { id: '032-04', questions: 5, correct: 3 },
        ],
      }),
    );
    expect(r.lost.map((x) => [x.topic, x.wrong])).toEqual([
      ['032-02', 5],
      ['032-01', 3],
    ]);
  });

  it('is only about mocks and final checks of that day', () => {
    expect(of(mock({ mode: 'unseen' }), mock({ id: 'b', date: '2027-05-14' }), mock({ id: 'c', bank: 'freetas' }))).toEqual([]);
    expect(of(mock({ mode: 'last100' }))[0].final).toBe(true);
  });
});
