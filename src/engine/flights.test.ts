import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { DayPlan, ResultLog, Task } from '../domain/types';
import { AIRPORTS, aircraftOf, flightOf, reached } from './flights';
import { RANKS } from './momentum';

const task = (id: string): Task => ({
  id,
  bank: 'atplq',
  subject: '010',
  mode: 'unseen',
  topics: ['010-05'],
  questions: 20,
  minutes: 20,
  reason: '',
  steps: [],
});
const plan = (date: string, n = 2): DayPlan => ({
  date,
  phase: 'course',
  dayType: 'study',
  minutesAvailable: 60,
  tasks: Array.from({ length: n }, (_, i) => task(`t${i + 1}`)),
  notes: [],
  createdAt: '',
});
const done = (date: string, taskId: string): ResultLog => ({
  id: date + taskId,
  date,
  taskId,
  bank: 'atplq',
  subject: '010',
  topics: ['010-05'],
  mode: 'unseen',
  questions: 20,
  source: 'manual',
});
const [A, B, C] = ['2027-02-01', '2027-02-02', '2027-02-03'];
const state = (logs: ResultLog[]) => ({ ...defaultState(), plans: { [A]: plan(A), [B]: plan(B), [C]: plan(C) }, logs });

describe('the study day as a flight', () => {
  it('goes on with every set and lands with the last', () => {
    const s = state([done(A, 't1')]);
    expect(flightOf(s, plan(A))).toMatchObject({ no: 1, from: AIRPORTS[0], to: AIRPORTS[1], sets: 2, done: 1 });
    expect(reached(s, A)).toEqual([]);
    expect(reached(state([done(A, 't1'), done(A, 't2')]), A)).toEqual([AIRPORTS[1]]);
  });

  it('starts the next day where it landed, or tries the same airport again', () => {
    expect(flightOf(state([done(A, 't1'), done(A, 't2')]), plan(B))).toMatchObject({ no: 2, from: AIRPORTS[1], to: AIRPORTS[2] });
    expect(flightOf(state([done(A, 't1')]), plan(B))).toMatchObject({ no: 1, to: AIRPORTS[1] });
  });

  it('has none on a day without sets, and names every airport once', () => {
    expect(flightOf(state([]), plan(C, 0))).toBeNull();
    expect(new Set(AIRPORTS.map((a) => a.code)).size).toBe(AIRPORTS.length);
    expect(AIRPORTS.every((a) => /^[A-Z]{4}$/.test(a.code) && a.city)).toBe(true);
  });

  it('flies a bigger aircraft with the rank', () => {
    expect(aircraftOf(1)).toBe('single');
    expect(aircraftOf(RANKS.length)).toBe('longhaul');
  });
});
