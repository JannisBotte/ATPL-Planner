/**
 * What the planner learns from how you study: your pace per subject, the time of day you score best,
 * how much of a day's plan you really do on each weekday, and the topics that are hard for you.
 * Only from your own results and plans; nothing is sent anywhere.
 */
import { addDays, dayOf } from '../domain/dates';
import { examMinutesPerQuestion, topicById } from '../domain/syllabus';
import type { Bank, ISODate, PlannerState, ResultLog, SubjectCode } from '../domain/types';
import { dayTypeOf } from './phases';

export type DayPart = 'morning' | 'afternoon' | 'evening' | 'late';
export const DAY_PARTS: DayPart[] = ['morning', 'afternoon', 'evening', 'late'];
export const DAY_PART_LABEL: Record<DayPart, string> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
  late: 'Late evening',
};
export const DAY_PART_HOURS: Record<DayPart, string> = {
  morning: 'before 12:00',
  afternoon: '12:00 to 17:00',
  evening: '17:00 to 21:00',
  late: 'after 21:00',
};
export const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Which parts of the learning are used for the plan; all on unless switched off. */
export interface LearnSwitches {
  pace: boolean;
  weekdays: boolean;
  timeOfDay: boolean;
  catchUp: boolean;
  /** Gaps between reviews follow how long a topic stays. */
  memory: boolean;
}
export const learnSwitches = (state: PlannerState): LearnSwitches => ({
  pace: state.settings.learn?.pace ?? state.settings.useMeasuredSpeed,
  weekdays: state.settings.learn?.weekdays ?? true,
  timeOfDay: state.settings.learn?.timeOfDay ?? true,
  catchUp: state.settings.learn?.catchUp ?? true,
  memory: state.settings.learn?.memory ?? true,
});

/** Sets with fewer questions say little about pace or score. */
const MIN_SET = 5;
/** Sets a subject's own pace is weighed against your overall pace with, while there are few of them. */
const PACE_PRIOR = 5;
const PACE_LAST = 20;
/** A part of the day counts as your best with this many sets and this many points over your average. */
export const BEST_MIN_SETS = 5;
export const BEST_MIN_GAIN = 3;
/** How much you do per weekday: over these weeks, from this many days per weekday. */
const WEEKDAY_WEEKS = 6;
export const WEEKDAY_MIN_DAYS = 3;
export const WEEKDAY_MIN = 0.5;
export const WEEKDAY_MAX = 1.1;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** Minutes per question relative to exam time, for a timed set that looks real. */
export function paceOf(l: ResultLog): number | null {
  if (!l.minutes || l.questions < MIN_SET || l.mode === 'mock' || l.mode === 'last100') return null;
  const r = l.minutes / (l.questions * examMinutesPerQuestion(l.subject));
  return r > 0.3 && r < 4 ? r : null;
}

/** Score of a set, %, when known. */
export function pctOf(l: ResultLog): number | null {
  if (l.pct != null) return l.pct;
  if (l.correct != null && l.questions > 0) return (l.correct / l.questions) * 100;
  return null;
}

/** The part of the day a result was done in, when its time is known (read from the bank, not typed). */
export function dayPartOf(l: ResultLog): DayPart | null {
  if (l.source !== 'extension' || !l.at) return null;
  const d = new Date(l.at);
  if (Number.isNaN(d.getTime())) return null;
  // a time on another day than the result's is the time it was saved, not done
  if (dayOf(l.at) !== l.date) return null;
  const h = d.getHours();
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 21 ? 'evening' : 'late';
}

export interface Pace {
  /** Minutes per question relative to exam time (1 = exam pace). */
  factor: number;
  /** Timed sets it is based on. */
  sets: number;
}

export interface PartScore {
  part: DayPart;
  sets: number;
  questions: number;
  /** Share correct, % (null without scores). */
  pct: number | null;
}

export interface HardTopic {
  id: string;
  subject: SubjectCode;
  pct: number | null;
  /** Your pace on it compared with your pace in its subject (1.3 = 30 % slower). */
  slower: number | null;
  sets: number;
}

export interface LogHabits {
  /** Your pace over all timed sets. */
  overall: Pace | null;
  /** Per bank and subject: your own pace there. */
  subjects: Partial<Record<Bank, Partial<Record<SubjectCode, Pace>>>>;
  /** Score per part of the day, from results with a known time. */
  parts: PartScore[];
  /** Your average score over the results with a known time. */
  average: number | null;
  /** The part of the day you score best in, when it stands out clearly. */
  best: DayPart | null;
  /** Parts of the day you have studied in (with a few sets). */
  usual: DayPart[];
  hard: HardTopic[];
}

const cache = new WeakMap<ResultLog[], LogHabits>();

/** What your results show; looked at again only when the results change. */
export function logHabits(state: PlannerState): LogHabits {
  const hit = cache.get(state.logs);
  if (hit) return hit;
  const logs = [...state.logs].sort((a, b) => ((a.at ?? a.date) < (b.at ?? b.date) ? -1 : 1));

  // pace
  const all: number[] = [];
  const per = new Map<string, number[]>();
  for (const l of logs) {
    const r = paceOf(l);
    if (r == null) continue;
    all.push(r);
    const k = `${l.bank}|${l.subject}`;
    per.set(k, [...(per.get(k) ?? []), r]);
  }
  const overall = all.length >= 3 ? { factor: clamp(median(all.slice(-PACE_LAST)), 0.4, 3), sets: all.length } : null;
  const subjects: LogHabits['subjects'] = {};
  for (const [k, rs] of per) {
    const [bank, code] = k.split('|') as [Bank, SubjectCode];
    (subjects[bank] ??= {})[code] = { factor: clamp(median(rs.slice(-PACE_LAST)), 0.4, 3), sets: rs.length };
  }

  // time of day
  const acc = new Map<DayPart, { sets: number; questions: number; right: number; scored: number }>();
  for (const l of logs) {
    const part = dayPartOf(l);
    if (!part || l.questions < MIN_SET) continue;
    const a = acc.get(part) ?? { sets: 0, questions: 0, right: 0, scored: 0 };
    a.sets++;
    a.questions += l.questions;
    const p = pctOf(l);
    if (p != null) {
      a.right += (p / 100) * l.questions;
      a.scored += l.questions;
    }
    acc.set(part, a);
  }
  const parts = DAY_PARTS.filter((p) => acc.has(p)).map((part) => {
    const a = acc.get(part)!;
    return { part, sets: a.sets, questions: a.questions, pct: a.scored ? (a.right / a.scored) * 100 : null };
  });
  const scored = [...acc.values()].reduce((x, a) => ({ right: x.right + a.right, n: x.n + a.scored }), { right: 0, n: 0 });
  const average = scored.n ? (scored.right / scored.n) * 100 : null;
  const best =
    average == null
      ? null
      : (parts
          .filter((p) => p.sets >= BEST_MIN_SETS && p.pct != null && p.pct - average >= BEST_MIN_GAIN)
          .sort((a, b) => b.pct! - a.pct!)[0]?.part ?? null);
  const usual = parts.filter((p) => p.sets >= 3).map((p) => p.part);

  // hard topics: low score, or clearly slower than in the rest of the subject
  const topics = new Map<string, { subject: SubjectCode; right: number; scored: number; paces: number[]; sets: number }>();
  for (const l of logs) {
    if (l.topics.length !== 1 || l.questions < MIN_SET) continue;
    const id = l.topics[0];
    if (!topicById(id)) continue;
    const t = topics.get(id) ?? { subject: l.subject, right: 0, scored: 0, paces: [], sets: 0 };
    t.sets++;
    const p = pctOf(l);
    if (p != null) {
      t.right += (p / 100) * l.questions;
      t.scored += l.questions;
    }
    const r = paceOf(l);
    if (r != null) t.paces.push(r);
    topics.set(id, t);
  }
  const hard: HardTopic[] = [];
  for (const [id, t] of topics) {
    if (t.sets < 2) continue;
    const pct = t.scored ? (t.right / t.scored) * 100 : null;
    const own = subjects.atplq?.[t.subject] ?? subjects.freetas?.[t.subject] ?? overall;
    const slower = t.paces.length >= 3 && own ? median(t.paces) / own.factor : null;
    if ((pct != null && pct < 75) || (slower != null && slower >= 1.25)) hard.push({ id, subject: t.subject, pct, slower, sets: t.sets });
  }
  hard.sort((a, b) => (a.pct ?? 100) - (b.pct ?? 100) || (b.slower ?? 1) - (a.slower ?? 1));

  const out: LogHabits = { overall, subjects, parts, average, best, usual, hard: hard.slice(0, 8) };
  cache.set(state.logs, out);
  return out;
}

/**
 * Minutes per question relative to exam time for a subject: your own pace there, weighed against your
 * overall pace while there are only a few sets. Null when nothing is timed yet.
 */
export function learnedPace(state: PlannerState, code: SubjectCode, bank?: Bank): number | null {
  const h = logHabits(state);
  if (!h.overall) return null;
  const own = (bank && h.subjects[bank]?.[code]) || h.subjects.atplq?.[code] || h.subjects.freetas?.[code];
  if (!own) return h.overall.factor;
  return (own.factor * own.sets + h.overall.factor * PACE_PRIOR) / (own.sets + PACE_PRIOR);
}

export interface WeekdayShare {
  day: number;
  /** Median share of the plan you did, clamped. */
  share: number;
  days: number;
}

/** Days that say how much of a plan you do: normal study days with a real plan. */
const COUNTED = new Set(['course', 'sprint']);

/**
 * How much of a day's plan you really do, per weekday, over the last weeks before `date`: questions
 * done that day against questions planned (as they would have been without this adjustment). A day already
 * planned smaller counts halfway back to a full one, so finishing it brings your study time back step by step.
 * Full study days without school are compared with each other only: a busy school Monday says nothing about them.
 */
export function weekdayShares(state: PlannerState, date: ISODate): WeekdayShare[] {
  const study = dayTypeOf(date, state) === 'study';
  const from = addDays(date, -7 * WEEKDAY_WEEKS);
  const done = new Map<ISODate, number>();
  for (const l of state.logs) if (l.date >= from && l.date < date) done.set(l.date, (done.get(l.date) ?? 0) + l.questions);
  const by = new Map<number, number[]>();
  for (const [d, p] of Object.entries(state.plans)) {
    if (d < from || d >= date || !COUNTED.has(p.phase) || state.settings.restDays.includes(d)) continue;
    if ((p.dayType === 'study') !== study) continue;
    const share = p.learnedShare ?? 1;
    const planned = p.tasks.reduce((a, t) => a + t.questions, 0) / (share < 1 ? (share + 1) / 2 : share);
    if (planned < 10) continue;
    const day = new Date(`${d}T12:00:00Z`).getUTCDay();
    by.set(day, [...(by.get(day) ?? []), (done.get(d) ?? 0) / planned]);
  }
  return [...by]
    .filter(([, xs]) => xs.length >= WEEKDAY_MIN_DAYS)
    .map(([day, xs]) => ({ day, share: clamp(median(xs), WEEKDAY_MIN, WEEKDAY_MAX), days: xs.length }))
    .sort((a, b) => a.day - b.day);
}

/** The share of the study time to plan on a date's weekday (1 when it is not known). */
export function weekdayShare(state: PlannerState, date: ISODate): WeekdayShare | null {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return weekdayShares(state, date).find((w) => w.day === day) ?? null;
}
