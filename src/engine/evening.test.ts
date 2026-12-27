import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { DayPlan, PlannerState, ResultLog } from '../domain/types';
import { DAY_END, dayEnd, eveningOf } from './evening';

const D = '2027-03-08';
let n = 0;
const log = (date: string, extra: Partial<ResultLog> = {}): ResultLog =>
  ({ id: `l${n++}`, date, bank: 'atplq', subject: '010', topics: ['010-05'], mode: 'unseen', questions: 20, pct: 80, source: 'manual', ...extra }) as ResultLog; // prettier-ignore
const at = (date: string, h: number, m = 0) => log(date, { source: 'extension', at: new Date(`${date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`).toISOString() }); // prettier-ignore
const state = (logs: ResultLog[]): PlannerState => ({ ...defaultState(), logs });
const plan = (...minutes: number[]): DayPlan =>
  ({ date: D, tasks: minutes.map((m, i) => ({ id: `t${i + 1}`, minutes: m, questions: 20 })), notes: [] }) as unknown as DayPlan;

describe('what still fits in the evening', () => {
  it('learns when your day ends from the last result of each day', () => {
    expect(dayEnd(state([]), D)).toBe(DAY_END);
    // typed results have no known time
    expect(dayEnd(state(['01', '02', '03', '04', '05'].map((d) => log(`2027-03-${d}`))), D)).toBe(DAY_END);
    const days = ['01', '02', '03', '04', '05'].flatMap((d) => [at(`2027-03-${d}`, 10), at(`2027-03-${d}`, 20, 50)]);
    expect(dayEnd(state(days), D)).toBe(21 * 60);
    // one night shift does not move it, and it never says before eight
    expect(dayEnd(state([...days.slice(0, -1), at('2027-03-05', 23, 50)]), D)).toBe(21 * 60);
    expect(dayEnd(state(['01', '02', '03', '04', '05'].map((d) => at(`2027-03-${d}`, 14))), D)).toBe(20 * 60);
  });

  it('speaks up only in the evening and only when the open sets do not fit', () => {
    expect(eveningOf(state([]), plan(60, 120, 120), 17 * 60)).toBeNull();
    expect(eveningOf(state([]), plan(60, 60), 20 * 60)).toBeNull();
    expect(eveningOf(state([]), plan(60, 120, 120), 20 * 60 + 10)).toEqual({ end: DAY_END, room: 90, open: 300, minutes: 90 });
    expect(eveningOf(state([]), plan(60, 120), 23 * 60)).toMatchObject({ room: 30, minutes: 30 });
  });

  it('counts what is done today on top', () => {
    const s = state([log(D, { taskId: 't1', questions: 20 }), log(D, { minutes: 25 })]);
    expect(eveningOf(s, plan(60, 120, 120), 20 * 60)).toEqual({ end: DAY_END, room: 120, open: 240, minutes: 60 + 25 + 120 });
  });
});
