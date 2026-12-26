/**
 * Keeping going: the chain of study days, the "never miss twice" rule, ranks on the way to the captain's seat and
 * badges for milestones. Pure: built from the results and plans you already have. No points: only what you did.
 */
import { addDays, weekday } from '../domain/dates';
import type { ISODate, PlannerState, ResultLog } from '../domain/types';
import { doneIds } from './setDone';

/** study: a result that day; rest: a rest day; missed: a study day without a result; open: today, nothing yet. */
export type ChainKind = 'study' | 'rest' | 'missed' | 'open' | 'future' | 'before';
export interface ChainDay {
  date: ISODate;
  kind: ChainKind;
  questions: number;
}

const counted = (state: PlannerState) => state.logs.filter((l) => l.mode !== 'preview' && l.questions > 0);

function perDay(logs: ResultLog[]): Map<ISODate, number> {
  const m = new Map<ISODate, number>();
  for (const l of logs) m.set(l.date, (m.get(l.date) ?? 0) + l.questions);
  return m;
}

/** A day without practice that is none of your doing: a rest day you marked, an exam day, or a past day whose plan had no sets. */
const isRest = (state: PlannerState, d: ISODate) =>
  state.settings.restDays.includes(d) || state.plans[d]?.tasks.length === 0 || state.exams.some((e) => d >= e.date && d <= e.endDate);

/** The last `weeks` weeks, Monday to Sunday, up to the week of `date`. */
export function studyChain(state: PlannerState, date: ISODate, weeks = 8): ChainDay[][] {
  const days = perDay(counted(state));
  const first = [...days.keys()].sort()[0];
  const start = first && first < state.settings.planStart ? first : state.settings.planStart;
  const monday = addDays(date, -((weekday(date) + 6) % 7) - (weeks - 1) * 7);
  const out: ChainDay[][] = [];
  for (let w = 0; w < weeks; w++) {
    const week: ChainDay[] = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(monday, w * 7 + i);
      const q = days.get(d) ?? 0;
      const kind: ChainKind =
        d > date ? 'future' : q > 0 ? 'study' : d < start ? 'before' : isRest(state, d) ? 'rest' : d === date ? 'open' : 'missed';
      week.push({ date: d, kind, questions: q });
    }
    out.push(week);
  }
  return out;
}

/** Study days without a result in a row, up to yesterday (rest days are skipped); 0 once today has a result. */
export function missedInARow(state: PlannerState, date: ISODate): number {
  const days = perDay(counted(state));
  if (days.has(date) || !days.size) return 0;
  const first = [...days.keys()].sort()[0];
  let n = 0;
  for (let d = addDays(date, -1); d >= first; d = addDays(d, -1)) {
    if (days.has(d)) break;
    if (!isRest(state, d)) n++;
  }
  return n;
}

/** Days in a row with a result, ending today or yesterday; rest days do not break it. */
export function currentRun(state: PlannerState, date: ISODate): number {
  const days = perDay(counted(state));
  let d = days.has(date) ? date : addDays(date, -1);
  let n = 0;
  for (let i = 0; i < 1000; i++, d = addDays(d, -1)) {
    if (days.has(d)) n++;
    else if (!isRest(state, d)) break;
  }
  return n;
}

/** The longest run of days with a result up to `date`; rest days in between do not break it. */
export function longestRun(state: PlannerState, date: ISODate): number {
  const dates = [...perDay(counted(state).filter((l) => l.date <= date)).keys()].sort();
  let best = 0;
  let run = 0;
  let prev: ISODate | null = null;
  for (const d of dates) {
    let gap = false;
    if (prev) for (let x = addDays(prev, 1); x < d; x = addDays(x, 1)) if (!isRest(state, x)) gap = true;
    run = prev && !gap ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

/** On the way to the captain's seat, by questions answered. */
export const RANKS: { name: string; at: number }[] = [
  { name: 'Cadet', at: 0 },
  { name: 'Student pilot', at: 500 },
  { name: 'First solo', at: 1500 },
  { name: 'Cross-country', at: 3000 },
  { name: 'Night rating', at: 5000 },
  { name: 'Instrument rated', at: 8000 },
  { name: 'Multi-engine', at: 12000 },
  { name: 'Second officer', at: 17000 },
  { name: 'First officer', at: 25000 },
  { name: 'Senior first officer', at: 35000 },
  { name: 'Captain', at: 50000 },
];

export interface Rank {
  name: string;
  /** 1 for the first rank. */
  level: number;
  questions: number;
  next: { name: string; at: number; left: number } | null;
  /** Way from this rank to the next, 0..1 (1 at the top). */
  progress: number;
}

export function rankOf(state: PlannerState): Rank {
  const questions = counted(state).reduce((a, l) => a + l.questions, 0);
  let i = 0;
  while (i + 1 < RANKS.length && questions >= RANKS[i + 1].at) i++;
  const cur = RANKS[i];
  const nx = RANKS[i + 1];
  return {
    name: cur.name,
    level: i + 1,
    questions,
    next: nx ? { name: nx.name, at: nx.at, left: nx.at - questions } : null,
    progress: nx ? (questions - cur.at) / (nx.at - cur.at) : 1,
  };
}

export type BadgeKind = 'questions' | 'run' | 'days' | 'clean' | 'rank';
export interface Badge {
  id: string;
  kind: BadgeKind;
  title: string;
  text: string;
  /** The day it was reached. */
  date: ISODate;
}

const QUESTION_MARKS = [100, 1000, 2500, 5000, 10000, 25000, 50000];
const RUN_MARKS = [3, 7, 14, 30, 60];
const DAY_MARKS = [10, 25, 50, 100, 150];
const CLEAN_MARKS = [1, 10, 25, 50];
const n = (x: number) => x.toLocaleString('en-GB');

/** Every badge reached up to `date`, in the order they came. */
export function badges(state: PlannerState, date: ISODate): Badge[] {
  const logs = counted(state).filter((l) => l.date <= date);
  const days = perDay(logs);
  const dates = [...days.keys()].sort();
  const out: Badge[] = [];
  const got = (b: Badge) => out.push(b);
  let total = 0;
  let studyDays = 0;
  let run = 0;
  let clean = 0;
  let prev: ISODate | null = null;
  for (const d of dates) {
    const before = total;
    total += days.get(d)!;
    studyDays++;
    // the run goes on over rest days in between
    let gap = false;
    if (prev) for (let x = addDays(prev, 1); x < d; x = addDays(x, 1)) if (!isRest(state, x)) gap = true;
    run = prev && !gap ? run + 1 : 1;
    prev = d;
    for (const m of QUESTION_MARKS)
      if (before < m && total >= m)
        got({ id: `q${m}`, kind: 'questions', title: `${n(m)} questions`, text: `${n(m)} questions answered.`, date: d });
    for (const r of RANKS.slice(1))
      if (before < r.at && total >= r.at) got({ id: `rank-${r.at}`, kind: 'rank', title: r.name, text: `New rank: ${r.name}.`, date: d });
    if (RUN_MARKS.includes(run) && !out.some((b) => b.id === `run${run}`))
      got({ id: `run${run}`, kind: 'run', title: `${run} days in a row`, text: `${run} study days in a row.`, date: d });
    if (DAY_MARKS.includes(studyDays))
      got({ id: `days${studyDays}`, kind: 'days', title: `${studyDays} study days`, text: `${studyDays} days with practice.`, date: d });
    const plan = state.plans[d];
    if (plan && plan.tasks.length && doneIds(logs, d, plan.tasks).size === plan.tasks.length) {
      clean++;
      if (CLEAN_MARKS.includes(clean))
        got({
          id: `clean${clean}`,
          kind: 'clean',
          title: clean === 1 ? 'First full day' : `${clean} full days`,
          text: clean === 1 ? 'Every planned set of a day done.' : `Every planned set done on ${clean} days.`,
          date: d,
        });
    }
  }
  return out;
}

/** Days with every planned set done, up to `date`. */
export function fullDays(state: PlannerState, date: ISODate): number {
  const logs = counted(state).filter((l) => l.date <= date);
  return [...perDay(logs).keys()].filter((d) => {
    const tasks = state.plans[d]?.tasks ?? [];
    return tasks.length > 0 && doneIds(logs, d, tasks).size === tasks.length;
  }).length;
}

export interface Goal {
  kind: BadgeKind;
  title: string;
  left: string;
  /** How far you are and what it takes. */
  have: number;
  need: number;
}

/** The next badge of each kind still ahead, with how far there is to go. */
export function nextGoals(state: PlannerState, date: ISODate): Goal[] {
  const logs = counted(state).filter((l) => l.date <= date);
  const total = logs.reduce((a, l) => a + l.questions, 0);
  const studyDays = new Set(logs.map((l) => l.date)).size;
  const run = currentRun(state, date);
  const best = longestRun(state, date);
  const full = fullDays(state, date);
  const out: Goal[] = [];
  const q = QUESTION_MARKS.find((m) => m > total);
  if (q) out.push({ kind: 'questions', title: `${n(q)} questions`, left: `${n(q - total)} to go`, have: total, need: q });
  const r = RUN_MARKS.find((m) => m > Math.max(run, best));
  if (r)
    out.push({ kind: 'run', title: `${r} days in a row`, left: `${r - run} more ${r - run === 1 ? 'day' : 'days'}`, have: run, need: r });
  const d = DAY_MARKS.find((m) => m > studyDays);
  if (d) out.push({ kind: 'days', title: `${d} study days`, left: `${d - studyDays} to go`, have: studyDays, need: d });
  const c = CLEAN_MARKS.find((m) => m > full);
  if (c) out.push({ kind: 'clean', title: c === 1 ? 'First full day' : `${c} full days`, left: `${c - full} to go`, have: full, need: c });
  return out;
}
