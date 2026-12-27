/**
 * Keeping going: the chain of study days, the "never miss twice" rule, ranks on the way to the captain's seat and
 * badges for milestones. Pure: built from the results and plans you already have. No points: only what you did.
 */
import { addDays, weekday } from '../domain/dates';
import type { ISODate, PlannerState, ResultLog } from '../domain/types';
import { doneIds } from './setDone';

/** study: a result that day; rest: a rest day; missed: a study day without a result; saved: one a joker made up for; open: today, nothing yet. */
export type ChainKind = 'study' | 'rest' | 'missed' | 'saved' | 'open' | 'future' | 'before';
export interface ChainDay {
  date: ISODate;
  kind: ChainKind;
  questions: number;
  /** Every planned set done. */
  gold: boolean;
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

/**
 * Every so many days in a row bring a joker, and so does the mission of a week; up to this many are kept. One makes up
 * for a missed study day by itself.
 */
export const [JOKER_EVERY, JOKERS] = [7, 2];

export interface Run {
  /** Days in a row, ending today or yesterday; rest days and days a joker made up for neither count nor end it. */
  now: number;
  best: number;
  jokers: number;
  /** Days in a row on each study day. */
  at: Map<ISODate, number>;
  saved: Set<ISODate>;
  /** Days that brought a joker. */
  earned: Set<ISODate>;
}
/** Your days in a row, played through from the first result to `date`. */
export function runOf(state: PlannerState, date: ISODate): Run {
  const days = perDay(counted(state));
  const run: Run = { now: 0, best: 0, jokers: 0, at: new Map(), saved: new Set(), earned: new Set() };
  const missions = new Set(Object.values(state.settings.missions ?? {}));
  const first = [...days.keys()].sort()[0];
  if (!first) return run;
  for (let d = first; d <= date; d = addDays(d, 1)) {
    if (days.has(d)) {
      run.at.set(d, ++run.now);
      run.best = Math.max(run.best, run.now);
      const more = Math.min(JOKERS - run.jokers, +(run.now % JOKER_EVERY === 0) + +missions.has(d));
      run.jokers += more;
      if (more) run.earned.add(d);
    } else if (d < date && !isRest(state, d)) {
      if (run.now && run.jokers) {
        run.jokers--;
        run.saved.add(d);
      } else run.now = 0;
    }
  }
  return run;
}

/** Whether every planned set of the day is done. */
export function goldDay(state: PlannerState, d: ISODate, logs = state.logs): boolean {
  const tasks = state.plans[d]?.tasks ?? [];
  return tasks.length > 0 && doneIds(logs, d, tasks).size === tasks.length;
}

/** The last `weeks` weeks, Monday to Sunday, up to the week of `date`. */
export function studyChain(state: PlannerState, date: ISODate, weeks = 8): ChainDay[][] {
  const days = perDay(counted(state));
  const first = [...days.keys()].sort()[0];
  const start = first && first < state.settings.planStart ? first : state.settings.planStart;
  const monday = addDays(date, -((weekday(date) + 6) % 7) - (weeks - 1) * 7);
  const { saved } = runOf(state, date);
  const out: ChainDay[][] = [];
  for (let w = 0; w < weeks; w++) {
    const week: ChainDay[] = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(monday, w * 7 + i);
      const q = days.get(d) ?? 0;
      const kind: ChainKind =
        d > date
          ? 'future'
          : q > 0
            ? 'study'
            : d < start
              ? 'before'
              : isRest(state, d)
                ? 'rest'
                : d === date
                  ? 'open'
                  : saved.has(d)
                    ? 'saved'
                    : 'missed';
      week.push({ date: d, kind, questions: q, gold: kind === 'study' && goldDay(state, d) });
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

/** The rank (1 is Cadet) after so many questions. */
export const levelAt = (questions: number) => RANKS.filter((r) => r.at <= questions).length;

export function rankOf(state: PlannerState): Rank {
  const questions = counted(state).reduce((a, l) => a + l.questions, 0);
  const i = levelAt(questions) - 1;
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
  const { at } = runOf(state, date);
  let clean = 0;
  for (const d of dates) {
    const before = total;
    total += days.get(d)!;
    studyDays++;
    const run = at.get(d)!;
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
          title: clean === 1 ? 'First golden day' : `${clean} golden days`,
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
  return [...perDay(logs).keys()].filter((d) => goldDay(state, d, logs)).length;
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
  const { now: run, best } = runOf(state, date);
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
  if (c)
    out.push({ kind: 'clean', title: c === 1 ? 'First golden day' : `${c} golden days`, left: `${c - full} to go`, have: full, need: c });
  return out;
}
