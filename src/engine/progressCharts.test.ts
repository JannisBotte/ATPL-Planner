import { describe, expect, it } from 'vitest';
import type { ResultLog } from '../domain/types';
import { mondayOf, weeklyFigures } from './progressCharts';

const log = (p: Partial<ResultLog>): ResultLog => ({
  id: Math.random().toString(36),
  date: '2027-01-04',
  bank: 'atplq',
  subject: '050',
  topics: ['050-09'],
  mode: 'unseen',
  questions: 20,
  source: 'manual',
  ...p,
});

describe('weekly figures for the Progress charts', () => {
  it('finds the Monday of a week', () => {
    expect(mondayOf('2027-01-04')).toBe('2027-01-04');
    expect(mondayOf('2027-01-10')).toBe('2027-01-04');
    expect(mondayOf('2027-01-11')).toBe('2027-01-11');
  });

  it('adds up each week and weights the score by questions', () => {
    const w = weeklyFigures(
      [
        log({ date: '2027-01-04', questions: 20, correct: 10, minutes: 30 }),
        log({ date: '2027-01-08', questions: 60, pct: 90, minutes: 60 }),
        log({ date: '2027-01-12', questions: 10 }),
        log({ date: '2026-10-01', questions: 99, pct: 10 }),
      ],
      '2027-01-13',
      3,
    );
    expect(w.map((x) => x.start)).toEqual(['2026-12-28', '2027-01-04', '2027-01-11']);
    expect(w[0]).toEqual({ start: '2026-12-28', questions: 0, minutes: 0, pct: null });
    expect(w[1]).toEqual({ start: '2027-01-04', questions: 80, minutes: 90, pct: 80 });
    expect(w[2]).toEqual({ start: '2027-01-11', questions: 10, minutes: 0, pct: null });
  });
});
