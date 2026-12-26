import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { Exam, PlannerState, ResultLog, SubjectCode } from '../domain/types';
import { examGap, GAP_MAX, practiceBefore } from './examGap';
import { lbaForecast } from './insights';

const log = (subject: SubjectCode, pct: number, extra: Partial<ResultLog> = {}): ResultLog => ({
  id: subject + pct + (extra.mode ?? '') + (extra.date ?? ''),
  date: '2027-01-04',
  bank: 'freetas',
  subject,
  topics: [],
  mode: 'unseen',
  questions: 60,
  pct,
  source: 'manual',
  ...extra,
});
const exam = (scores: Exam['scores'], extra: Partial<Exam> = {}): Exam => ({
  id: 'x' + (extra.date ?? ''),
  kind: 'pt',
  name: 'School test',
  date: '2027-01-10',
  endDate: '2027-01-10',
  subjects: [],
  prepDays: 4,
  scores,
  ...extra,
});
const state = (logs: ResultLog[], exams: Exam[]): PlannerState => ({ ...defaultState(), logs, exams });
const three = [log('010', 90), log('050', 90), log('040', 90)];

describe('exam against practice', () => {
  it('takes the practice of the four weeks before, without wrong-answer sets and what came after', () => {
    const s = state(
      [
        log('010', 80),
        log('010', 90, { date: '2027-01-05' }),
        log('010', 20, { mode: 'wrong' }),
        log('010', 10, { date: '2027-01-10' }),
        log('010', 10, { date: '2026-11-01' }),
      ],
      [],
    );
    expect(practiceBefore(s, exam({}), '010')).toBe(85);
    expect(practiceBefore(s, exam({}), '050')).toBeNull();
  });

  it('says nothing until three subject scores have practice behind them', () => {
    expect(examGap(state(three, [exam({ '010': 70, '050': 70 })]))).toBeNull();
    expect(examGap(state([], [exam({ '010': 70, '050': 70, '040': 70 })]))).toBeNull();
  });

  it('counts exams under your practice, carefully while there are few', () => {
    const g = examGap(state(three, [exam({ '010': 80, '050': 80, '040': 80 })]))!;
    // three times 10 points under, weighed against two scores of 0
    expect(g).toMatchObject({ scores: 3 });
    expect(g.by).toBeCloseTo(-6);
  });

  it('counts doing better half, and never more than the limit', () => {
    expect(examGap(state(three, [exam({ '010': 100, '050': 100, '040': 100 })]))!.by).toBeCloseTo(3);
    expect(examGap(state(three, [exam({ '010': 10, '050': 10, '040': 10 })]))!.by).toBe(-GAP_MAX);
  });

  it('lets a newer exam count more', () => {
    const later = [...three, ...three.map((l) => ({ ...l, id: l.id + 'b', date: '2027-06-05' }))];
    const old = exam({ '010': 70, '050': 70, '040': 70 });
    const now = exam({ '010': 90, '050': 90, '040': 90 }, { date: '2027-06-10', endDate: '2027-06-10' });
    expect(examGap(state(later, [old, now]))!.by).toBeGreaterThan(-20 / 2 / 1.4);
  });

  it('moves the LBA estimate', () => {
    const logs = [...three, log('010', 90, { bank: 'atplq', topics: ['010-01'], id: 'q' })];
    const before = lbaForecast(state(logs, []), ['010'])[0].est!;
    const after = lbaForecast(state(logs, [exam({ '010': 80, '050': 80, '040': 80 })]), ['010'])[0].est!;
    expect(before - after).toBeGreaterThanOrEqual(5);
    expect(before - after).toBeLessThanOrEqual(7);
  });
});
