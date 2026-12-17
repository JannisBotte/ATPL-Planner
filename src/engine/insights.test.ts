import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { Exam, PlannerState, ResultLog } from '../domain/types';
import { examReadiness, levelOf, weakTopics, weekSummary } from './insights';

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

describe('week summary', () => {
  // Monday 4 Jan 2027 to Sunday 10 Jan; the week before from 28 Dec
  const at = (date: string, pct: number, questions: number, extra: Partial<ResultLog> = {}) =>
    log('050-01', pct, questions, { id: date + pct + questions, date, ...extra });

  it('counts sets, questions, score and days of the week against the week before', () => {
    const s: PlannerState = {
      ...defaultState(),
      logs: [
        at('2027-01-04', 80, 20, { taskId: 't1' }),
        at('2027-01-05', 60, 20),
        at('2027-01-05', 0, 10, { mode: 'preview' }),
        at('2026-12-30', 70, 50),
      ],
    };
    s.plans = {
      '2027-01-04': {
        date: '2027-01-04',
        phase: 'course',
        dayType: 'school',
        minutesAvailable: 60,
        notes: [],
        createdAt: '',
        tasks: [{ id: 't1' }, { id: 't2' }] as never,
      },
    };
    const w = weekSummary(s, '2027-01-06');
    expect(w).toMatchObject({ from: '2027-01-04', to: '2027-01-06', planned: 2, done: 1, questions: 40, avg: 70, studyDays: 2 });
    // the same days of the week before: Monday to Wednesday
    expect(w.prev).toMatchObject({ from: '2026-12-28', to: '2026-12-30', questions: 50, avg: 70, studyDays: 1 });
    expect(weekSummary(s, '2027-01-04').prev.questions).toBe(0);
  });

  it('counts a streak up to yesterday while today is open, and rest days do not break it', () => {
    const s: PlannerState = { ...defaultState(), logs: ['2027-01-02', '2027-01-04', '2027-01-05'].map((d) => at(d, 80, 10)) };
    expect(weekSummary(s, '2027-01-06').streak).toBe(2);
    s.settings = { ...s.settings, restDays: ['2027-01-03'] };
    expect(weekSummary(s, '2027-01-06').streak).toBe(3);
    expect(weekSummary(s, '2027-01-08').streak).toBe(0);
  });
});
