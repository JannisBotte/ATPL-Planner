import { describe, expect, it } from 'vitest';
import { addDays } from '../domain/dates';
import { defaultState } from '../domain/defaults';
import type { DayPlan, Exam, PlannerState, ResultLog, Task } from '../domain/types';
import { flightHours } from './fleet';
import { distance } from './flightMap';
import { AIRPORTS } from './flights';
import { inReach, journey, LANDINGS } from './journey';

const D0 = '2027-02-01';
const day = (i: number) => addDays(D0, i);
const plan = (date: string, n = 4, minutes = 30): DayPlan => ({
  date,
  phase: 'course',
  dayType: 'study',
  minutesAvailable: n * minutes,
  tasks: Array.from({ length: n }, (_, i) => ({ id: `t${i + 1}`, bank: 'atplq', subject: '010', mode: 'unseen', topics: ['010-05'], questions: 20, minutes, reason: '', steps: [] }) as Task), // prettier-ignore
  notes: [],
  createdAt: '',
});
const log = (date: string, taskId?: string, questions = 20): ResultLog =>
  ({ id: `${date}${taskId ?? 'own'}${questions}`, date, taskId, bank: 'atplq', subject: '010', topics: ['010-05'], mode: 'unseen', questions, source: 'manual' }) as ResultLog; // prettier-ignore
/** The first `n` sets of a day done. */
const sets = (date: string, n: number) => Array.from({ length: n }, (_, i) => log(date, `t${i + 1}`));
const state = (logs: ResultLog[], over: Partial<PlannerState['settings']> = {}, exams: Exam[] = []): PlannerState => {
  const s = defaultState();
  const plans = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [day(i), plan(day(i))]));
  return { ...s, settings: { ...s.settings, planStart: D0, ...over }, exams, plans, logs };
};
const pt = (date: string): Exam => ({ id: 'p', kind: 'pt', name: 'PT 6', date, endDate: date, subjects: ['010'], prepDays: 3 });

describe('the journey', () => {
  it('flies once a day, a part of the way with every set', () => {
    const none = journey(state([]), D0);
    expect(none.today).toMatchObject({ sets: 4, done: 0, share: 0, landed: false, hours: 2 });
    expect(none.today!.leg.from.code).toBe('EDDF');
    expect(none.today!.options[0]).toBe(none.today!.leg.to);
    const half = journey(state(sets(D0, 2)), D0);
    expect(half.today).toMatchObject({ leg: none.today!.leg, done: 2, share: 0.5, options: [] });
    expect(half.legs).toEqual([]);
    const all = journey(state(sets(D0, 4)), D0);
    expect(all.today!.landed).toBe(true);
    expect(all.legs).toEqual([none.today!.leg]);
    expect(all.days).toEqual([D0]);
  });

  it('starts the next day where it landed, one unbroken line, and flies about as long as the study day', () => {
    const s = state(Array.from({ length: 30 }, (_, i) => sets(day(i), 4)).flat());
    const { legs } = journey(s, day(29));
    expect(legs).toHaveLength(30);
    for (let i = 1; i < legs.length; i++) expect(legs[i].from).toBe(legs[i - 1].to);
    const long = legs.filter((l) => flightHours(l) >= 7);
    expect(long.length).toBeGreaterThanOrEqual(3);
    expect(legs.filter((l) => !long.includes(l)).every((l) => flightHours(l) < 4)).toBe(true);
    // new places before old ones
    expect(new Set(legs.map((l) => l.to.code)).size).toBeGreaterThan(24);
  });

  it('lands an unfinished flight with the first set of the next study day, and nothing piles up', () => {
    const s = state([...sets(day(0), 3), ...sets(day(2), 1)]);
    const dest = journey(s, day(0)).today!.leg.to;
    const open = journey({ ...s, logs: sets(day(0), 3) }, day(2)).today!;
    expect(open).toMatchObject({ first: { share: 0.75, landed: false }, sets: 3, done: 0, own: true });
    expect(open.leg.from).toBe(dest);
    const j = journey(s, day(2));
    expect(j.legs.map((l) => l.to)).toEqual([dest]);
    expect(j.days).toEqual([day(2)]);
    expect(j.today).toMatchObject({ first: { landed: true }, sets: 3, done: 0 });
    // a day with a single set only lands it
    const one = { ...s, plans: { ...s.plans, [day(2)]: plan(day(2), 1) } };
    expect(journey(one, day(2)).today).toMatchObject({ own: false, sets: 1, done: 1, landed: true });
  });

  it('gives a tailwind for extra sets, never the whole flight', () => {
    const extra = (n: number) => Array.from({ length: n }, (_, i) => log(D0, undefined, 10 + i));
    const at = (n: number) => journey(state([...sets(D0, 4), ...extra(n)]), day(1)).today!;
    expect(at(0).share).toBe(0);
    expect(at(1).share).toBeCloseTo(0.125);
    expect(at(9).share).toBeCloseTo(0.4);
    const s = state([...sets(D0, 4), ...extra(1), ...sets(day(1), 4)]);
    expect(journey(s, day(1)).today!.share).toBe(1);
    expect(journey(s, day(2)).today!.share).toBe(0);
  });

  it('counts sets of your own like planned ones, and flies on a day without a plan', () => {
    expect(journey(state([log(D0, undefined, 25), log(D0, 't1')]), D0).today).toMatchObject({ done: 2, share: 0.5 });
    const s = { ...state([log(D0, undefined, 25), log(D0, undefined, 3)]), plans: {} };
    expect(journey(s, D0).legs).toHaveLength(1);
    expect(journey({ ...s, logs: [] }, D0).today).toBeNull();
  });

  it('goes where you choose before the first set and stays there, whatever changes later', () => {
    const s = state(sets(D0, 1));
    const { today, keep } = journey(state([]), D0);
    const other = today!.options[1];
    expect(keep).toEqual({});
    expect(journey(state([], { flights: { [D0]: other.code } }), D0).today!.leg.to).toBe(other);
    expect(journey(s, D0).keep).toEqual({ [D0]: today!.leg.to.code });
    const kept = state(sets(D0, 4), { flights: { [D0]: other.code } }, [pt(day(1))]);
    expect(journey(kept, D0).legs[0].to).toBe(other);
    expect(journey(kept, D0).keep).toEqual({});
  });

  it('earns a long-haul flight with five landings', () => {
    const s = (n: number) => state(Array.from({ length: n }, (_, i) => sets(day(i), 4)).flat());
    expect(journey(s(LANDINGS - 1), day(LANDINGS - 1))).toMatchObject({ toLong: 1, today: { long: false } });
    const j = journey(s(LANDINGS), day(LANDINGS));
    expect(j).toMatchObject({ toLong: 0, today: { long: true } });
    expect(flightHours(j.today!.leg)).toBeGreaterThanOrEqual(7);
    expect(journey(s(LANDINGS + 1), day(LANDINGS + 1)).toLong).toBe(LANDINGS);
  });

  it('counts the study days to the exam and is home for it', () => {
    const exam = [pt(day(12))];
    const logs = Array.from({ length: 12 }, (_, i) => sets(day(i), 4)).flat();
    const s = state(logs, { restDays: [day(8)] }, exam);
    s.logs = logs.filter((l) => l.date !== day(8));
    const j = journey(s, day(11));
    expect(j.legs.at(-1)!.to.code).toBe('EDDF');
    expect(j.trip).toEqual({ exam: 'PT 6', date: day(12), day: 11, of: 11 });
    expect(journey({ ...s, logs: [] }, D0).trip).toMatchObject({ day: 1, of: 11 });
    // closer to home on the last days
    const home = AIRPORTS[0];
    const far = j.legs.slice(-4).map((l) => distance({ from: l.to, to: home }));
    expect([...far].sort((a, b) => b - a)).toEqual(far);
  });

  it('says how far a day carries you', () => {
    const [fra, jfk, muc] = ['EDDF', 'KJFK', 'EDDM'].map((c) => AIRPORTS.find((a) => a.code === c)!);
    expect(inReach({ from: fra, to: muc }, 0.5)).toBe(true);
    expect(inReach({ from: fra, to: jfk }, 2)).toBe(false);
    expect(inReach({ from: fra, to: jfk }, 2, true)).toBe(true);
  });
});
