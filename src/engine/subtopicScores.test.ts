import { describe, expect, it } from 'vitest';
import type { ResultLog } from '../domain/types';
import { subtopicScores, weakSubtopics } from './subtopicScores';

const log = (date: string, parts: ResultLog['parts'], mode: ResultLog['mode'] = 'unseen'): ResultLog => ({
  id: date,
  date,
  bank: 'atplq',
  subject: '021',
  topics: ['021-01'],
  mode,
  questions: 10,
  source: 'extension',
  parts,
});

describe('subtopicScores', () => {
  it('scores each subtopic over its last results, weighted by questions', () => {
    const s = subtopicScores([
      log('2027-01-01', [{ id: '021-01-02', questions: 10, correct: 0 }]),
      log('2027-01-02', [{ id: '021-01-02', questions: 6, correct: 6 }]),
      log('2027-01-03', [
        { id: '021-01-02', questions: 2, correct: 1 },
        { id: '021-01-03', questions: 4, correct: 3 },
        { id: '021-01', questions: 4, correct: 4 }, // a whole topic: no subtopic score
      ]),
      log('2027-01-04', [{ id: '021-01-02', questions: 2, correct: 2 }]),
      log('2027-01-05', [{ id: '021-01-03', questions: 9, correct: 0 }], 'preview'),
    ]);
    expect(s).toEqual({ '021-01-02': { pct: 90, questions: 10 }, '021-01-03': { pct: 75, questions: 4 } });
  });
  it('takes a set on a single subtopic as its result, but not one over wrong answers', () => {
    const one = (date: string, pct: number, mode: ResultLog['mode'] = 'unseen') => ({
      ...log(date, undefined, mode),
      subtopics: ['021-01-02'],
      pct,
    });
    expect(subtopicScores([one('2027-01-01', 60), one('2027-01-02', 100, 'wrong')])).toEqual({ '021-01-02': { pct: 60, questions: 10 } });
  });

  it('names the weakest subtopic of a topic once enough questions say so', () => {
    const s = weakSubtopics([
      log('2027-01-01', [
        { id: '021-01-02', questions: 10, correct: 6 },
        { id: '021-01-03', questions: 10, correct: 5 },
        { id: '021-01-04', questions: 3, correct: 0 },
        { id: '021-02-01', questions: 20, correct: 18 },
      ]),
    ]);
    expect([...s]).toEqual([['021-01', { id: '021-01-03', pct: 50 }]]);
  });
});
