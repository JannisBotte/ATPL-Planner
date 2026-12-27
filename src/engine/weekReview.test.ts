import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { Exam, PlannerState, ResultLog } from '../domain/types';
import { weekReview } from './weekReview';

let n = 0;
const log = (date: string, topic: string, pct: number, questions = 40, extra: Partial<ResultLog> = {}): ResultLog => ({
  id: `l${n++}`,
  date,
  bank: 'atplq',
  subject: topic.slice(0, 3) as ResultLog['subject'],
  topics: [topic],
  mode: 'unseen',
  questions,
  pct,
  source: 'manual',
  ...extra,
});
// Monday 11 to Sunday 17 January 2027
const state = (logs: ResultLog[], more: Partial<PlannerState> = {}): PlannerState => ({ ...defaultState(), logs, ...more });
const week = [
  log('2027-01-05', '050-01', 60),
  log('2027-01-06', '010-05', 95),
  log('2027-01-12', '050-01', 95, 80),
  log('2027-01-13', '010-05', 55, 60),
  log('2027-01-14', '081-01', 80, 30),
];

describe('the week looked back on', () => {
  it('comes on Sunday for the week that ends and on Monday for the one before, on no other day', () => {
    const s = state(week);
    expect(weekReview(s, '2027-01-17')).toMatchObject({ from: '2027-01-11', to: '2027-01-17' });
    expect(weekReview(s, '2027-01-18')).toMatchObject({ from: '2027-01-11', to: '2027-01-17' });
    for (const d of ['2027-01-16', '2027-01-19']) expect(weekReview(s, d)).toBeNull();
  });

  it('names what went up, what is new and what fell', () => {
    const r = weekReview(state(week), '2027-01-17')!;
    expect(r.up.map((m) => m.code)).toEqual(['050', '081']);
    expect(r.up[0].after).toBeGreaterThan(r.up[0].before!);
    expect(r.up[1]).toMatchObject({ before: null, fresh: 30 });
    expect(r.down.map((m) => m.code)).toEqual(['010']);
  });

  it('is the same on Monday, whatever Monday brings', () => {
    const a = weekReview(state(week), '2027-01-17')!;
    const b = weekReview(state([...week, log('2027-01-18', '050-01', 20, 100)]), '2027-01-18')!;
    expect([b.up, b.down]).toEqual([a.up, a.down]);
  });

  it('says nothing after a week with little in it, nor about a subject with a few questions', () => {
    expect(weekReview(state([log('2027-01-12', '050-01', 90, 20)]), '2027-01-17')).toBeNull();
    const r = weekReview(state([...week, log('2027-01-15', '070-01', 90, 10)]), '2027-01-17')!;
    expect(r.up.some((m) => m.code === '070')).toBe(false);
  });

  it('looks ahead: questions, study days and an exam of the next week', () => {
    const pt = {
      id: 'x',
      kind: 'pt',
      name: 'PT 4',
      date: '2027-01-22',
      endDate: '2027-01-22',
      prepDays: 3,
      subjects: ['050'],
    } as unknown as Exam;
    const r = weekReview(state(week, { exams: [pt] }), '2027-01-17')!;
    expect(r.next.exams.map((e) => e.name)).toEqual(['PT 4']);
    expect(r.next.days).toBeLessThanOrEqual(7);
    expect(r.next.questions).toBeGreaterThan(0);
    expect(r.next.subjects.length).toBeGreaterThan(0);
  });
});
