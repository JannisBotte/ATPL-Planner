import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { Exam, PlannerState, ResultLog } from '../domain/types';
import { examReadiness, levelOf, weakTopics } from './insights';

const log = (topic: string, pct: number, questions = 20, extra: Partial<ResultLog> = {}): ResultLog => ({
  id: topic + pct + (extra.mode ?? ''),
  date: '2027-01-04',
  bank: 'atplq',
  subject: topic.slice(0, 3) as ResultLog['subject'],
  topics: [topic],
  mode: 'unseen',
  questions,
  pct,
  source: 'manual',
  ...extra,
});

describe('insights', () => {
  it('grades readiness from coverage, score and mocks', () => {
    expect(levelOf(0, null)).toBe('open');
    expect(levelOf(0.9, 90)).toBe('ready');
    expect(levelOf(0.9, 90, 70)).toBe('behind');
    expect(levelOf(0.6, 80)).toBe('close');
    expect(levelOf(0.3, 95)).toBe('behind');
  });

  it('reads a progress test against the school bank and the LBA against ATPLQ', () => {
    const s: PlannerState = {
      ...defaultState(),
      logs: [log('050-09', 80, 30, { bank: 'freetas' }), log('050-09', 70, 40)],
    };
    const pt: Exam = { id: 'p', kind: 'pt', name: 'PT', date: '2027-02-01', endDate: '2027-02-01', subjects: ['050', '010'], prepDays: 3 };
    const [met, law] = examReadiness(s, pt);
    expect(met.code).toBe('050');
    expect(met.coverage).toBeGreaterThan(0);
    expect(met.score).toBe(75);
    expect(law).toMatchObject({ code: '010', coverage: 0, score: null, level: 'open' });
    const lba = examReadiness(s, { ...pt, kind: 'lba' })[0];
    expect(lba.mocks).toBeNull();
  });

  it('lists the weakest practised topics, lowest first', () => {
    const s: PlannerState = { ...defaultState(), logs: [log('050-09', 60), log('050-08', 72), log('010-01', 95), log('061-01', 40)] };
    expect(weakTopics(s).map((t) => [t.id, t.score])).toEqual([
      ['061-01', 40],
      ['050-09', 60],
      ['050-08', 72],
    ]);
  });
});
