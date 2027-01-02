import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { DayPlan, PlannerState, ResultLog, Task } from '../domain/types';
import { buildModel } from './model';
import { simulateLogs } from './planner';
import { reviewShares } from './reviewShare';

const D = '2027-01-10';
const task = (mix: Task['mix'], x: Partial<Task> = {}): Task => ({ id: 't', bank: 'atplq', subject: '061', mode: 'review', topics: ['061-01'], questions: 30, minutes: 40, reason: '', steps: [], mix, ...x }); // prettier-ignore
const log = (id: string, questions: number, x: Partial<ResultLog> = {}): ResultLog => ({ id, date: D, bank: 'atplq', subject: '061', topics: ['061-01'], mode: 'review', questions, pct: 80, taskId: 't', source: 'extension', ...x }); // prettier-ignore
const state = (t: Task, logs: ResultLog[]): PlannerState => ({
  ...defaultState(),
  plans: { [D]: { date: D, tasks: [t] } as unknown as DayPlan },
  logs: [log('a', 50, { date: '2027-01-05', mode: 'unseen', taskId: undefined }), ...logs],
});
const model = (s: PlannerState) => buildModel(s, null).topics['061-01'];

describe('what a review went over', () => {
  const both = task({ due: 0, wrong: 10, left: 100 });
  const fresh = task({ due: 0, wrong: 0, left: 100 });

  it('counts a review of new questions only as that many seen', () => {
    expect(model(state(fresh, [log('1', 30)]))).toMatchObject({ seen: 80, wrongOpen: 16 });
    expect(model(state(fresh, [log('1', 30)])).fresh!.questions).toBeGreaterThan(50);
  });
  it('counts the test of wrong answers as nothing new, the one after it as new', () => {
    expect(model(state(both, [log('1', 10)]))).toMatchObject({ seen: 50, wrongOpen: 2 });
    expect(model(state(both, [log('1', 10), log('2', 20)]))).toMatchObject({ seen: 70, wrongOpen: 6 });
    // read in the other order, told apart by their times
    const turned = [log('2', 20, { at: `${D}T11:00:00Z` }), log('1', 10, { at: `${D}T10:00:00Z` })];
    expect(model(state(both, turned))).toMatchObject({ seen: 70, wrongOpen: 6 });
  });
  it('takes one result for the whole set as planned', () => {
    expect(model(state(both, [log('1', 30, { source: 'manual' })])).seen).toBe(70);
    expect(model(state(both, [log('1', 30)])).seen).toBe(70);
  });
  it('counts questions you had before as neither, only their wrong answers as open', () => {
    const again = task({ due: 0, wrong: 0, left: 0 });
    expect(model(state(again, [log('1', 30)]))).toMatchObject({ seen: 50, wrongOpen: 16 });
  });
  it('leaves bookmarks out, and older plans as they were', () => {
    const marks = task({ due: 10, wrong: 10, left: 100 });
    expect([...reviewShares(state(marks, []), [log('0', 10, { marked: true }), log('1', 10), log('2', 10)])]).toEqual([
      ['1', { wrong: 1, fresh: 0 }],
      ['2', { wrong: 0, fresh: 1 }],
    ]);
    expect(model(state(task(undefined), [log('1', 30)])).seen).toBe(65);
  });
  it('is the same in a forecast', () => {
    const s = state(fresh, []);
    const sim = simulateLogs(s.plans[D], { ...s, plans: {} }, []);
    expect(buildModel({ ...s, plans: {} }, null, 'atplq', sim).topics['061-01'].seen).toBe(80);
  });
});
