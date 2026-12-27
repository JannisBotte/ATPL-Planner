import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { DayPlan, Exam, PlannerState, ResultLog } from '../domain/types';
import { missionOf, missionsToKeep } from './mission';
import { runOf } from './momentum';

let n = 0;
const log = (date: string, topic: string, pct: number, questions = 60, extra: Partial<ResultLog> = {}): ResultLog =>
  ({ id: `l${n++}`, date, bank: 'atplq', subject: topic.slice(0, 3), topics: [topic], mode: 'unseen', questions, pct, source: 'manual', ...extra }) as ResultLog; // prettier-ignore
const state = (logs: ResultLog[], more: Partial<PlannerState> = {}): PlannerState => {
  const s = defaultState();
  return { ...s, settings: { ...s.settings, planStart: '2027-01-01' }, logs, ...more };
};
// the week of Monday 11 January 2027
const before = [log('2027-01-05', '050-01', 90), log('2027-01-06', '010-05', 72), log('2027-01-07', '081-01', 80)];

describe('the mission of the week', () => {
  it('takes the weakest subject under way and asks for a few points more', () => {
    expect(missionOf(state(before), '2027-01-11')).toEqual({
      kind: 'score',
      code: '010',
      from: 72,
      now: 72,
      to: 75,
      done: false,
      on: null,
    });
    // too few questions lately to say
    expect(missionOf(state([...before, log('2027-01-08', '070-01', 20, 10)]), '2027-01-11')).toMatchObject({ code: '010' });
  });

  it('stays the same all week and stays done once it was', () => {
    const good = state([...before, log('2027-01-12', '010-05', 100, 100)]);
    const m = missionOf(good, '2027-01-12')!;
    expect(m).toMatchObject({ code: '010', from: 72, to: 75, done: true, on: '2027-01-12' });
    expect(m.now).toBeGreaterThanOrEqual(75);
    const later = missionOf(state([...good.logs, log('2027-01-15', '010-05', 20, 200)]), '2027-01-17');
    expect(later).toMatchObject({ code: '010', to: 75, done: true });
  });

  it('asks for golden days when all is safe, and in a week with an exam', () => {
    expect(missionOf(state([before[0]]), '2027-01-11')).toMatchObject({ kind: 'gold', now: 0, done: false });
    const exam = { id: 'x', kind: 'pt', name: 'PT 4', date: '2027-01-15', endDate: '2027-01-15', prepDays: 3, subjects: ['050'] } as Exam;
    const plan = (date: string) => ({ date, tasks: [{ id: 'a' }], notes: [] }) as unknown as DayPlan;
    const plans = Object.fromEntries(['2027-01-11', '2027-01-12'].map((d) => [d, plan(d)]));
    const s = state([...before, log('2027-01-11', '050-01', 90, 20, { taskId: 'a' })], { exams: [exam], plans });
    const m = missionOf(s, '2027-01-12')!;
    expect(m).toMatchObject({ kind: 'gold', now: 1 });
    expect(m.to).toBeGreaterThan(0);
    expect(m.to).toBeLessThanOrEqual(4);
  });

  it('keeps a mission done this week or last, and it brings a joker once', () => {
    const s = state([...before, log('2027-01-12', '010-05', 100, 100)]);
    expect(missionsToKeep(s, '2027-01-11')).toEqual({});
    for (const d of ['2027-01-12', '2027-01-17', '2027-01-20']) expect(missionsToKeep(s, d)).toEqual({ '2027-01-11': '2027-01-12' });
    const kept = { ...s, settings: { ...s.settings, missions: { '2027-01-11': '2027-01-12' } } };
    expect(missionsToKeep(kept, '2027-01-12')).toEqual({});
    expect(runOf(s, '2027-01-12').jokers).toBe(0);
    expect(runOf(kept, '2027-01-12').jokers).toBe(1);
    expect(runOf(kept, '2027-01-14')).toMatchObject({ jokers: 0, saved: new Set(['2027-01-13']) });
  });
});
