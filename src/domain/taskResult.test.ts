import { describe, expect, it } from 'vitest';
import type { ResultLog } from './types';
import { taskResult } from './taskResult';

const log = (p: Partial<ResultLog>): ResultLog => ({
  id: p.id ?? 'x',
  date: '2026-12-21',
  bank: 'atplq',
  subject: '050',
  topics: ['050-01'],
  mode: 'unseen',
  questions: 10,
  taskId: 't1',
  source: 'manual',
  ...p,
});

describe('taskResult', () => {
  it('adds up a set saved split by topic', () => {
    const logs = [
      log({ id: 'a', questions: 15, correct: 12, pct: 80, minutes: 20, subtopics: ['050-01-02'] }),
      log({ id: 'b', topics: ['050-02'], questions: 4, correct: 2, pct: 50, minutes: 5 }),
      log({ id: 'c', questions: 30, taskId: 't2' }),
      log({ id: 'd', questions: 30, date: '2026-12-20' }),
    ];
    expect(taskResult(logs, '2026-12-21', 't1')).toMatchObject({
      questions: 19,
      correct: 14,
      pct: 74,
      minutes: 25,
      topics: ['050-01', '050-02'],
      subtopics: ['050-01-02'],
    });
  });
  it('gives the one log as it is, and nothing for a set not done', () => {
    const one = log({ pct: 70 });
    expect(taskResult([one], '2026-12-21', 't1')).toBe(one);
    expect(taskResult([one], '2026-12-21', 't9')).toBeUndefined();
  });
});
