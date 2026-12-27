import { describe, expect, it } from 'vitest';
import { addDays } from '../domain/dates';
import { defaultState } from '../domain/defaults';
import type { DayPlan, PlannerState, ResultLog } from '../domain/types';
import { learnedPace, logHabits, weekdayShare, weekdayShares } from './habits';
import { minutesPerQuestion, planDay } from './planner';
import { minutesAvailable } from './phases';
import { examMinutesPerQuestion } from '../domain/syllabus';

// made-up results and plans
const MON = '2027-01-04';
let n = 0;
const log = (p: Partial<ResultLog>): ResultLog => ({
  id: `l${++n}`,
  date: MON,
  bank: 'atplq',
  subject: '050',
  topics: ['050-09'],
  mode: 'unseen',
  questions: 20,
  source: 'manual',
  ...p,
});
const state = (over: Partial<PlannerState> = {}): PlannerState => {
  const s = defaultState();
  s.settings.planStart = '2026-11-01';
  s.settings.courseEnd = '2027-04-30';
  s.subjectStatus = { '050': 'finished', '061': 'finished', '081': 'finished', '010': 'finished' };
  return { ...s, ...over };
};
const plan = (date: string, questions: number, extra: Partial<DayPlan> = {}): DayPlan => ({
  date,
  phase: 'course',
  dayType: 'off',
  minutesAvailable: 120,
  tasks: [{ id: 't1', bank: 'atplq', subject: '050', mode: 'unseen', topics: ['050-09'], questions, minutes: 60, reason: '', steps: [] }],
  notes: [],
  createdAt: `${date}T06:00:00Z`,
  ...extra,
});
/** A timed set at a pace (minutes per question relative to exam time). */
const timed = (subject: ResultLog['subject'], pace: number, date = MON) =>
  log({ subject, topics: [], date, questions: 20, minutes: Math.round(20 * examMinutesPerQuestion(subject) * pace * 10) / 10 });

describe('pace per subject', () => {
  it('weighs a subject’s own pace against your overall pace while there are few sets, and ignores what cannot be real', () => {
    const s = state({ logs: [timed('081', 1), timed('081', 1), timed('081', 1), timed('050', 2), timed('050', 2), timed('050', 30)] });
    expect(logHabits(s).overall?.factor).toBeCloseTo(1);
    // 2 sets at 2 × exam time, overall 1: (2·2 + 1·5) / 7
    expect(learnedPace(s, '050', 'atplq')).toBeCloseTo(9 / 7, 2);
    expect(learnedPace(s, '010')).toBeCloseTo(1);
    expect(minutesPerQuestion(s, '050', 'atplq')).toBeCloseTo(examMinutesPerQuestion('050') * (9 / 7), 2);
    // switched off: your speed setting
    const off = { ...s, settings: { ...s.settings, learn: { pace: false }, useMeasuredSpeed: false, speed: 1.5 } };
    expect(minutesPerQuestion(off, '050', 'atplq')).toBeCloseTo(examMinutesPerQuestion('050') * 1.5);
  });

  it('knows nothing before three timed sets', () => {
    expect(learnedPace(state({ logs: [timed('050', 2), timed('050', 2)] }), '050')).toBeNull();
  });
});

describe('time of day', () => {
  const at = (date: string, h: number) => `${date}T${String(h).padStart(2, '0')}:30:00`;
  const sets = (h: number, pct: number, k = 5, source: ResultLog['source'] = 'extension') =>
    Array.from({ length: k }, (_, i) => log({ date: addDays(MON, i), at: at(addDays(MON, i), h), pct, source }));

  it('finds the part of the day you score best in, with enough sets and a clear gap', () => {
    const h = logHabits(state({ logs: [...sets(19, 90), ...sets(8, 70)] }));
    expect(h.average).toBeCloseTo(80);
    expect(h.best).toBe('evening');
    expect(h.parts.map((p) => [p.part, p.sets])).toEqual([
      ['morning', 5],
      ['evening', 5],
    ]);
    // too few sets, or no clear gap: none
    expect(logHabits(state({ logs: [...sets(19, 90, 4), ...sets(8, 70)] })).best).toBeNull();
    expect(logHabits(state({ logs: [...sets(19, 81), ...sets(8, 79)] })).best).toBeNull();
  });

  it('leaves out results typed by hand and times that are not the day of the result', () => {
    expect(logHabits(state({ logs: [...sets(19, 90, 5, 'manual'), ...sets(8, 70, 5, 'manual')] })).parts).toEqual([]);
    const late = log({ date: MON, at: at(addDays(MON, 2), 19), pct: 90, source: 'extension' });
    expect(logHabits(state({ logs: [late] })).parts).toEqual([]);
  });

  it('puts new and hard topics at your best time, the rest at your other usual time', () => {
    const s = state({ logs: [...sets(19, 90), ...sets(8, 70)] });
    const day = planDay(addDays(MON, 14), s);
    expect(day.tasks.length).toBeGreaterThan(0);
    for (const t of day.tasks) expect(t.when).toBe(t.mode === 'unseen' || t.mode === 'afterLesson' ? 'evening' : t.when);
    expect(day.tasks.some((t) => t.when === 'evening')).toBe(true);
    // ordered through the day
    const order = day.tasks.map((t) => ['morning', 'afternoon', 'evening', 'late'].indexOf(t.when!));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(day.notes.join(' ')).toContain('you score best in the evening');
    // switched off: no times
    const off = planDay(addDays(MON, 14), { ...s, settings: { ...s.settings, learn: { timeOfDay: false } } });
    expect(off.tasks.every((t) => t.when === undefined)).toBe(true);
  });
});

describe('how much you do per weekday', () => {
  // three Tuesdays with 40 questions planned and 20 done
  const tuesdays = [1, 8, 15].map((d) => addDays(MON, d));
  const plans = Object.fromEntries(tuesdays.map((d) => [d, plan(d, 40)]));
  const logs = tuesdays.map((d) => log({ date: d, questions: 20 }));

  it('compares what you did with what was planned, from three days per weekday', () => {
    const s = state({ plans, logs });
    expect(weekdayShares(s, addDays(MON, 22))).toEqual([{ day: 2, share: 0.5, days: 3 }]);
    expect(weekdayShare(s, addDays(MON, 22))).toMatchObject({ share: 0.5 });
    expect(weekdayShare(s, addDays(MON, 21))).toBeNull(); // a Monday
    // two days are not enough
    expect(weekdayShares(state({ plans, logs: logs.slice(0, 2) }), addDays(MON, 9))).toEqual([]);
  });

  it('counts a plan made smaller by what it learned at its full size, and stays within bounds', () => {
    const s = state({ plans: Object.fromEntries(tuesdays.map((d) => [d, plan(d, 40, { learnedShare: 0.5 })])), logs });
    expect(weekdayShare(s, addDays(MON, 22))?.share).toBe(0.5); // half of a half day, held at 50 %
    const more = state({ plans, logs: tuesdays.map((d) => log({ date: d, questions: 80 })) });
    expect(weekdayShare(more, addDays(MON, 22))?.share).toBe(1.1);
  });

  it('brings the time back once you finish the smaller plans, and does not shrink it further for a set left out', () => {
    // a learner who leaves out one question in ten, week after week, with each plan made from the last share
    const run = (part: number, share: number, weeks = 15) => {
      const plans: PlannerState['plans'] = {};
      const logs: ResultLog[] = [];
      for (let w = 0; w < weeks; w++) {
        const d = addDays(MON, 1 + 7 * w);
        const s = weekdayShare(state({ plans, logs }), d)?.share ?? share;
        const n = Math.round(100 * s);
        plans[d] = plan(d, n, s === 1 ? {} : { learnedShare: s });
        logs.push(log({ date: d, questions: Math.round(n * part) }));
      }
      return weekdayShare(state({ plans, logs }), addDays(MON, 1 + 7 * weeks))!.share;
    };
    expect(run(1, 0.5)).toBeGreaterThan(0.9);
    expect(run(0.9, 1)).toBeGreaterThan(0.75);
  });

  it('does not cut full study days for what school days were like', () => {
    const s = state({ plans, logs });
    expect(weekdayShare(s, addDays(MON, 22))?.share).toBe(0.5);
    // the course is over: full study days from here
    const sprint = { ...s, settings: { ...s.settings, courseEnd: addDays(MON, 20) } };
    expect(planDay(addDays(MON, 22), sprint).dayType).toBe('study');
    expect(weekdayShare(sprint, addDays(MON, 22))).toBeNull();
  });

  it('plans what you usually manage on that weekday, and says so', () => {
    // the other weekdays have no results here: no catching up on them in this test
    const base = state({ plans, logs });
    const s = { ...base, settings: { ...base.settings, learn: { catchUp: false } } };
    const day = planDay(addDays(MON, 22), s);
    expect(day.learnedShare).toBe(0.5);
    expect(day.minutesAvailable).toBe(minutesAvailable(day.date, s));
    expect(day.tasks.reduce((a, t) => a + t.minutes, 0)).toBeLessThanOrEqual(day.minutesAvailable * 0.5 + 5);
    expect(day.notes.join(' ')).toContain('on Tuesdays you usually do about 50 %');
    // switched off: the whole time
    const off = planDay(addDays(MON, 22), { ...s, settings: { ...s.settings, learn: { weekdays: false } } });
    expect(off.learnedShare).toBeUndefined();
  });

  it('does not cut PT prep days', () => {
    const s = state({
      plans,
      logs,
      exams: [{ id: 'p', kind: 'pt', name: 'PT 3', date: addDays(MON, 24), endDate: addDays(MON, 24), subjects: ['050'], prepDays: 5 }],
    });
    const day = planDay(addDays(MON, 22), s);
    expect(day.phase).toBe('ptPrep');
    expect(day.learnedShare).toBeUndefined();
  });
});
