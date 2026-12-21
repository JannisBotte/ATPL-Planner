import { describe, expect, it } from 'vitest';
import { buildLogs, figuresOf, type ManualResult } from './manualResult';

const base: ManualResult = {
  date: '2026-03-10',
  time: '18:30',
  bank: 'atplq',
  subject: '050',
  topics: ['050-01'],
  mode: 'unseen',
  total: 40,
  correct: 30,
};

describe('figuresOf', () => {
  it('works out wrong answers and the score', () => {
    expect(figuresOf({ total: 40, correct: 30 })).toEqual({ answered: 40, correct: 30, wrong: 10, pct: 75 });
  });
  it('leaves unanswered questions out', () => {
    expect(figuresOf({ total: 40, skipped: 4, correct: 27 })).toEqual({ answered: 36, correct: 27, wrong: 9, pct: 75 });
  });
  it('takes a score in percent instead of correct answers', () => {
    expect(figuresOf({ total: 50, pct: 82 })).toEqual({ answered: 50, correct: 41, wrong: 9, pct: 82 });
  });
  it('says what does not add up', () => {
    expect(figuresOf({ total: 0, correct: 0 })).toHaveProperty('error');
    expect(figuresOf({ total: 10, correct: 11 })).toEqual({ error: 'Correct answers can be at most 10.' });
    expect(figuresOf({ total: 10, skipped: 10, correct: 0 })).toHaveProperty('error');
    expect(figuresOf({ total: 10, pct: 120 })).toHaveProperty('error');
    expect(figuresOf({ total: 10 })).toHaveProperty('error');
  });
});

describe('buildLogs', () => {
  it('makes one manual log with all figures and the time it was finished', () => {
    const logs = buildLogs({ ...base, skipped: 2, correct: 28, minutes: 45, name: '  PT 2  ', subtopics: ['050-01-02'] });
    expect(logs).toHaveLength(1);
    const [l] = logs as Exclude<typeof logs, { error: string }>;
    expect(l).toMatchObject({
      date: '2026-03-10',
      source: 'manual',
      questions: 38,
      correct: 28,
      skipped: 2,
      pct: 74,
      minutes: 45,
      name: 'PT 2',
      topics: ['050-01'],
      subtopics: ['050-01-02'],
    });
    expect(new Date(l.at!).getHours()).toBe(18);
  });
  it('saves each topic on its own when split', () => {
    const logs = buildLogs({
      ...base,
      topics: ['050-01', '050-02'],
      minutes: 40,
      split: [
        { topic: '050-01', questions: 30, correct: 24 },
        { topic: '050-02', questions: 10, correct: 6 },
      ],
    });
    expect(logs).toEqual([
      expect.objectContaining({ topics: ['050-01'], questions: 30, correct: 24, pct: 80, minutes: 30 }),
      expect.objectContaining({ topics: ['050-02'], questions: 10, correct: 6, pct: 60, minutes: 10 }),
    ]);
  });
  it('ignores an empty split and refuses one that does not fit', () => {
    expect(buildLogs({ ...base, split: [{ topic: '050-01', questions: 0, correct: 0 }] })).toHaveLength(1);
    expect(buildLogs({ ...base, split: [{ topic: '050-01', questions: 41, correct: 1 }] })).toHaveProperty('error');
    expect(buildLogs({ ...base, split: [{ topic: '050-01', questions: 5, correct: 6 }] })).toHaveProperty('error');
  });
  it('checks the date and minutes', () => {
    expect(buildLogs({ ...base, date: '' })).toHaveProperty('error');
    expect(buildLogs({ ...base, minutes: 900 })).toHaveProperty('error');
  });
  it('takes subtopics that were not planned, and their topics with them', () => {
    const logs = buildLogs({ ...base, topics: ['050-01'], subtopics: ['050-01-02', '050-02-01', '050-01-02', '010-01-01'] });
    expect(logs).toMatchObject([{ topics: ['050-01', '050-02'], subtopics: ['050-01-02', '050-02-01'] }]);
  });
  it('gives each topic of a split its own subtopics', () => {
    const logs = buildLogs({
      ...base,
      topics: ['050-01', '050-02'],
      subtopics: ['050-02-01'],
      split: [
        { topic: '050-01', questions: 20, correct: 15 },
        { topic: '050-02', questions: 20, correct: 15 },
      ],
    });
    expect(logs).toMatchObject([
      { topics: ['050-01'], subtopics: undefined },
      { topics: ['050-02'], subtopics: ['050-02-01'] },
    ]);
  });
});
