/**
 * Short answers to "where do I stand?": how ready you are for an exam, subject by subject, and which
 * topics score lowest. Pure: built from the same model the planner uses.
 */
import { PASS_MARK, SAFE_MARK, SUBJECT, SUBJECTS, subtopicById } from '../domain/syllabus';
import { addDays, daysBetween, fmtMinutes, weekday } from '../domain/dates';
import type { Bank, DayPlan, Exam, ISODate, PlannerState, ResultLog, SubjectCode, Task, TimetableEntry, WeeklyGoal } from '../domain/types';
import { plannedSets, type OpenSet } from './openSets';
import { examGap } from './examGap';
import { buildModel, unseenLeft, type Model } from './model';
import {
  entriesOn,
  examSubjects,
  lbaExams,
  lbaWindow,
  minutesAvailable,
  mockStart,
  writtenSubjects,
  hadSoFar,
  notHadYet,
  progressTests,
  subjectStatusOn,
  LESSONS_OVER,
  phaseOf,
} from './phases';
import { availableTopics, forecast, minutesFor, minutesPerQuestion } from './planner';
import type { PaceSet } from './pace';
import { stepsFor } from './clickpath';
import { withMix } from './reviewMix';
import { runOf } from './momentum';
import { ptPool, ptWindow, PT_LOOKAHEAD } from './ptPool';
import { isCumulativePt, ptPoolOf } from '../domain/freetasPts';

export type Readiness = 'ready' | 'close' | 'behind' | 'open';

export interface SubjectReadiness {
  code: SubjectCode;
  /** Share of the exam's question bank seen, 0..1 (see examReadiness). */
  coverage: number;
  /** Recent score over all banks, or null without results. */
  score: number | null;
  /** Average of the last two mocks (LBA only). */
  mocks: number | null;
  level: Readiness;
}

/** Share of the bank to have seen to be exam-ready. */
export const READY_SEEN = 0.8;
/** Thresholds: ready = safe mark and most of the bank seen; close = pass mark and half of it. */
export function levelOf(coverage: number, score: number | null, mocks: number | null = null): Readiness {
  if (score == null && coverage === 0) return 'open';
  const s = Math.min(score ?? 0, mocks ?? Infinity);
  if (s >= SAFE_MARK && coverage >= READY_SEEN) return 'ready';
  if (s >= PASS_MARK && coverage >= 0.5) return 'close';
  return 'behind';
}

/**
 * Where you stand per subject of an exam. A progress test is read against FreeTAS, the LBA against ATPLQ. FreeTAS
 * is only on in the days before a test: until then pass `before`, and the test is read against the ATPLQ questions
 * of the topics you have had by that day.
 */
export function examReadiness(
  state: PlannerState,
  exam: Exam,
  models?: { atplq: Model; freetas: Model },
  before?: ISODate,
): SubjectReadiness[] {
  const atplq = models?.atplq ?? buildModel(state, null, 'atplq');
  const freetas = models?.freetas ?? buildModel(state, null, 'freetas');
  const bank = exam.kind === 'pt' ? freetas : atplq;
  return examSubjects(state, exam).subjects.map((code) => {
    const parts = exam.kind === 'pt' && before ? availableTopics(state, code, before).map((id) => atplq.topics[id]) : [bank.subjects[code]];
    const total = parts.reduce((a, x) => a + x.total, 0);
    const coverage = total > 0 ? Math.min(1, parts.reduce((a, x) => a + x.seen, 0) / total) : 0;
    const score = atplq.subjects[code].score ?? freetas.subjects[code].score;
    const last2 = atplq.subjects[code].mocks.slice(-2);
    const mocks = exam.kind === 'lba' && last2.length ? last2.reduce((a, m) => a + m.pct, 0) / last2.length : null;
    return { code, coverage, score, mocks, level: levelOf(coverage, score, mocks) };
  });
}

export interface WeakTopic {
  id: string;
  subject: SubjectCode;
  title: string;
  score: number;
  lastPractice: ISODate | null;
  /** The subtopic that pulls it down, when your results name one you have had. */
  sub?: { id: string; title: string; pct: number };
}

/** Practised topics with the lowest recent score below the safe mark, lowest first. */
export function weakTopics(state: PlannerState, n = 5, model?: Model, date?: ISODate): WeakTopic[] {
  const m = model ?? buildModel(state, null, 'atplq');
  const closed = date ? notHadYet(state, date) : new Set<string>();
  const partial = date ? hadSoFar(state, date).partial : new Map<string, string[]>();
  const subOf = (t: Model['topics'][string]) => {
    const title = t.weakSub && subtopicById(t.weakSub.id)?.subtopic.title;
    const had = partial.get(t.id);
    return t.weakSub && title && (!had || had.includes(t.weakSub.id)) ? { sub: { ...t.weakSub, title } } : {};
  };
  return Object.values(m.topics)
    .filter((t) => t.score != null && t.score < SAFE_MARK && t.practices.length > 0 && !closed.has(t.id))
    .sort((a, b) => a.score! - b.score!)
    .slice(0, n)
    .map((t) => ({
      id: t.id,
      subject: t.subject,
      title: SUBJECT[t.subject].topics.find((x) => x.id === t.id)!.title,
      score: Math.round(t.score!),
      lastPractice: t.lastPractice,
      ...subOf(t),
    }));
}

export interface WeekFigures {
  /** Monday of the week. */
  from: ISODate;
  /** The last day counted: Sunday, or the date asked for in the running week. */
  to: ISODate;
  /** Sets planned, and those done on their day or made up since. */
  planned: number;
  done: number;
  /** Sets of past days not made up yet. */
  open: OpenSet[];
  questions: number;
  /** Score over all results with one, weighted by questions. */
  avg: number | null;
  studyDays: number;
}

export interface WeekSummary extends WeekFigures {
  prev: WeekFigures;
  /** Days in a row with a result, up to today (or yesterday while today is still open); rest days do not break it. */
  streak: number;
}

const counted = (state: PlannerState) => state.logs.filter((l) => l.mode !== 'preview');

function weekFigures(state: PlannerState, from: ISODate, to: ISODate, now: ISODate): WeekFigures {
  const logs = counted(state).filter((l) => l.date >= from && l.date <= to);
  const scored = logs.filter((l) => l.pct != null && l.questions > 0);
  const n = scored.reduce((a, l) => a + l.questions, 0);
  return {
    from,
    to,
    ...plannedSets(state, from, to, now),
    questions: logs.reduce((a, l) => a + l.questions, 0),
    avg: n ? Math.round(scored.reduce((a, l) => a + l.pct! * l.questions, 0) / n) : null,
    studyDays: new Set(logs.map((l) => l.date)).size,
  };
}

/** This week from Monday to the date, against the same days of the week before. */
export function weekSummary(state: PlannerState, date: ISODate): WeekSummary {
  const monday = addDays(date, -((weekday(date) + 6) % 7));
  const days = new Set(counted(state).map((l) => l.date));
  let d = days.has(date) ? date : addDays(date, -1);
  let streak = 0;
  for (let i = 0; i < 400; i++, d = addDays(d, -1)) {
    if (days.has(d)) streak++;
    else if (!state.settings.restDays.includes(d)) break;
  }
  return {
    ...weekFigures(state, monday, date, date),
    prev: weekFigures(state, addDays(monday, -7), addDays(date, -7), date),
    streak,
  };
}

/** unknown: the bank's count for the subject is not known yet. */
export type CourseStatus = 'done' | 'onTrack' | 'behind' | 'later' | 'unknown';

export interface CourseRow {
  subject: SubjectCode;
  seen: number;
  total: number;
  /** ATPLQ questions not seen yet. */
  left: number;
  /** New ATPLQ questions per study day over the last two weeks. */
  pace: number;
  /** New questions per study day needed to see all of them by the deadline. */
  needed: number;
  /** The day all are seen at your pace, or null with no pace (or after the LBA). */
  finish: ISODate | null;
  status: CourseStatus;
}

export interface CourseForecast {
  /** The start of the mock weeks, or the first LBA day without them. */
  deadline: ISODate;
  /** Study days from the date up to (not including) the deadline. */
  days: number;
  rows: CourseRow[];
}

export const PACE_DAYS = 14;
const NEW_MODES = new Set(['unseen', 'afterLesson', 'mixed']);

/** Study days (with time planned) from a date up to, not including, another. */
const studyDaysIn = (state: PlannerState, from: ISODate, until: ISODate) => {
  let n = 0;
  for (let d = from; d < until; d = addDays(d, 1)) if (minutesAvailable(d, state) > 0) n++;
  return n;
};

/**
 * Per subject: the questions of a bank left, what is needed per study day to see them all by a deadline,
 * your pace of new questions per study day over the last two weeks, and when you would be done.
 * `waits`: a subject still to come without practice counts as "later" rather than behind.
 */
function paceRows(
  state: PlannerState,
  date: ISODate,
  deadline: ISODate,
  limit: ISODate,
  bank: Bank,
  subjects: SubjectCode[],
  m: Model,
  waits: boolean,
  sizes?: Map<SubjectCode, { total: number; left: number }>,
): { days: number; rows: CourseRow[] } {
  const days = Math.max(1, studyDaysIn(state, date, deadline));
  const pastDays = Math.max(1, studyDaysIn(state, addDays(date, -PACE_DAYS), date));
  const recent = state.logs.filter((l) => l.bank === bank && NEW_MODES.has(l.mode) && l.date >= addDays(date, -PACE_DAYS) && l.date < date);
  const rows = subjects.map((code): CourseRow => {
    const ts = SUBJECT[code].topics.map((t) => m.topics[t.id]).filter(Boolean);
    const own = sizes?.get(code);
    const total = own ? own.total : ts.reduce((a, t) => a + t.total, 0);
    const left = own ? own.left : ts.reduce((a, t) => a + unseenLeft(t), 0);
    const seen = own ? own.total - own.left : ts.reduce((a, t) => a + Math.min(t.seen, t.total), 0);
    const pace = Math.round((recent.filter((l) => l.subject === code).reduce((a, l) => a + l.questions, 0) / pastDays) * 10) / 10;
    const needed = Math.ceil(left / days);
    let finish: ISODate | null = null;
    if (left > 0 && pace > 0) {
      let got = 0;
      for (let d = date; d < limit; d = addDays(d, 1)) {
        if (minutesAvailable(d, state) > 0) got += pace;
        if (got >= left) {
          finish = d;
          break;
        }
      }
    }
    const status: CourseStatus =
      total === 0
        ? 'unknown'
        : left === 0
          ? 'done'
          : waits && subjectStatusOn(state, code, date) === 'notStarted' && pace === 0
            ? 'later'
            : // `needed` is rounded up, so a few last questions are judged by the day your pace ends them
              pace >= needed * 0.95 || (finish !== null && finish < deadline)
              ? 'onTrack'
              : 'behind';
    return { subject: code, seen, total, left, pace, needed, finish, status };
  });
  return { days, rows };
}

/**
 * Will you see every ATPLQ question of each subject before the mock weeks? From the questions left,
 * the study days to go and your pace of new questions over the last two weeks.
 */
export function courseForecast(state: PlannerState, date: ISODate, model?: Model): CourseForecast | null {
  const w = lbaWindow(state, date);
  const written = writtenSubjects(state, date);
  const deadline = mockStart(state, date) ?? w?.start;
  if (!deadline || deadline <= date) return null;
  const m = model ?? buildModel(state, date, 'atplq');
  const { days, rows } = paceRows(
    state,
    date,
    deadline,
    w ? w.start : addDays(date, 365),
    'atplq',
    SUBJECTS.map((s) => s.code).filter((c) => !written.has(c)),
    m,
    true,
  );
  return { deadline, days, rows };
}

export interface PtForecast {
  /** The first day of the test. */
  deadline: ISODate;
  days: number;
  /** FreeTAS, the school's bank, for the test's subjects (ATPLQ is for the LBA: see courseForecast). */
  rows: CourseRow[];
}

/**
 * Will you see the FreeTAS questions of a progress test by its first day? The school's bank is what a PT
 * asks from: the test's own questions when the bank exports had it (by its name), else its subjects';
 * the same pace check as for the mock weeks.
 */
export function ptForecast(
  state: PlannerState,
  date: ISODate,
  test: { from: ISODate; subjects: SubjectCode[]; name?: string },
  model?: Model,
): PtForecast | null {
  // the test over all others is about your mistakes, not every question once: no pace to keep (see ptStatus)
  if (test.from <= date || !test.subjects.length || (test.name && isCumulativePt(test.name))) return null;
  const m = model ?? buildModel(state, date, 'freetas');
  let sizes: Map<SubjectCode, { total: number; left: number }> | undefined;
  if (test.name && ptPoolOf(test.name)) {
    sizes = new Map();
    const exam = {
      id: '',
      kind: 'pt' as const,
      name: test.name,
      date: test.from,
      endDate: test.from,
      subjects: test.subjects,
      prepDays: 0,
    };
    for (const p of ptPool(state, exam, m)) {
      const x = sizes.get(p.subject) ?? { total: 0, left: 0 };
      sizes.set(p.subject, { total: x.total + p.count, left: x.left + p.left });
    }
  }
  const subjects = sizes ? test.subjects.filter((c) => sizes!.has(c)) : test.subjects;
  const { days, rows } = paceRows(state, date, test.from, test.from, 'freetas', subjects, m, false, sizes);
  return { deadline: test.from, days, rows };
}

export interface PtStatus {
  pt: Exam;
  /** FreeTAS for the test is on today. */
  on: boolean;
  /** The first day of FreeTAS for it, if you do none before. */
  start: ISODate;
  /** The test's questions you have answered, and all of them. */
  seen: number;
  total: number;
  /** Recent FreeTAS score on its topics, weighted by questions seen, or null. */
  pct: number | null;
  /** The test asks all progress tests (PT6): open wrong FreeTAS answers on its topics. */
  wrong: number | null;
}

/**
 * The first day from `date` on (up to `until`) when FreeTAS for the progress test `pt` is on, if you do none
 * before; null when it does not open by then. Only the next test has a window, so the search starts after the
 * test before it. Pure.
 */
export function ptStart(state: PlannerState, date: ISODate, pt: Exam, model?: Model, until?: ISODate): ISODate | null {
  const before = progressTests(state).filter((e) => e.date < pt.date && e.id !== pt.id);
  const prev = before.length ? before[before.length - 1].date : null;
  let d = date;
  if (prev && prev >= d) d = addDays(prev, 1);
  const earliest = addDays(pt.date, -PT_LOOKAHEAD);
  if (earliest > d) d = earliest;
  const m = model ?? buildModel(state, date, 'freetas');
  const mpq = (c: SubjectCode, on: Omit<PaceSet, 'subject' | 'bank'>) => minutesPerQuestion(state, c, 'freetas', on);
  for (; d < pt.date && (!until || d <= until); d = addDays(d, 1)) if (ptWindow(state, d, m, mpq)?.pt.id === pt.id) return d;
  return null;
}

/** How far FreeTAS shows the start of a test's window ahead of time. */
export const PT_STATUS_AHEAD = 14;

/**
 * Where you stand with the FreeTAS questions of the next progress test: how many of them you have done
 * once its window is on, or the day it starts when that is close. Null when nothing is close. Pure.
 */
export function ptStatus(state: PlannerState, date: ISODate, model?: Model): PtStatus | null {
  const pt = progressTests(state).find((e) => e.date > date);
  if (!pt || addDays(date, PT_LOOKAHEAD) < pt.date) return null;
  const m = model ?? buildModel(state, date, 'freetas');
  const start = ptStart(state, date, pt, m, addDays(date, PT_STATUS_AHEAD));
  if (!start) return null;
  // when it starts was settled this morning; how far you are counts today's sets at once
  const now = model ?? buildModel(state, addDays(date, 1), 'freetas');
  const pool = ptPool(state, pt, now);
  const total = pool.reduce((a, p) => a + p.count, 0);
  if (!total) return null;
  const seen = pool.reduce((a, p) => a + p.count - p.left, 0);
  let n = 0;
  let sum = 0;
  for (const p of pool) {
    const tm = now.topics[p.topic];
    const k = p.count - p.left;
    if (tm?.score == null || k <= 0) continue;
    n += k;
    sum += tm.score * k;
  }
  const wrong = isCumulativePt(pt.name) ? pool.reduce((a, p) => a + p.wrong, 0) : null;
  return { pt, on: start === date, start, seen, total, pct: n ? Math.round(sum / n) : null, wrong };
}

export interface TrendPoint {
  date: ISODate;
  pct: number;
  questions: number;
}

export interface ScoreTrend {
  from: ISODate;
  to: ISODate;
  /** One point per day with scored practice, weighted by questions. */
  points: TrendPoint[];
  /** Your exam scores in the subject. */
  exams: { date: ISODate; pct: number; name: string }[];
  /** Score over the last 7 days and the 7 before, weighted by questions. */
  last7: number | null;
  prev7: number | null;
}

export const TREND_DAYS = 60;

const weighted = (ls: { pct: number; questions: number }[]) => {
  const n = ls.reduce((a, l) => a + l.questions, 0);
  return n ? Math.round(ls.reduce((a, l) => a + l.pct * l.questions, 0) / n) : null;
};

/** How your score in a subject went over the last weeks, both banks, with your exam scores. */
export function scoreTrend(state: PlannerState, code: SubjectCode, date: ISODate, days = TREND_DAYS): ScoreTrend {
  const from = addDays(date, -days);
  const ls = state.logs
    .filter((l) => l.subject === code && l.mode !== 'preview' && l.pct != null && l.questions > 0 && l.date > from && l.date <= date)
    .map((l) => ({ date: l.date, pct: l.pct!, questions: l.questions }));
  const byDay = new Map<ISODate, { pct: number; questions: number }[]>();
  for (const l of ls) byDay.set(l.date, [...(byDay.get(l.date) ?? []), l]);
  const points = [...byDay.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([d, xs]) => ({ date: d, pct: weighted(xs)!, questions: xs.reduce((a, x) => a + x.questions, 0) }));
  const exams = state.exams
    .filter((e) => e.scores?.[code] != null && e.endDate > from && e.endDate <= date)
    .map((e) => ({ date: e.endDate, pct: e.scores![code]!, name: e.name }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  return {
    from,
    to: date,
    points,
    exams,
    last7: weighted(ls.filter((l) => l.date > addDays(date, -7))),
    prev7: weighted(ls.filter((l) => l.date > addDays(date, -14) && l.date <= addDays(date, -7))),
  };
}

export interface DayPreview {
  date: ISODate;
  /** The day's plan, assuming today's open sets get done. */
  plan: DayPlan;
  minutes: number;
  rest: boolean;
  /** Lessons and other school entries, by start time. */
  lessons: TimetableEntry[];
  /** Exams on that day (a multi-day exam on each of its days). */
  exams: Exam[];
}

/** What the day after `date` holds: its sets, school and exams, to see it coming the evening before. */
export function nextDayPreview(state: PlannerState, date: ISODate): DayPreview {
  const next = addDays(date, 1);
  const plan = forecast(state, date, 2)[1].plan;
  return {
    date: next,
    plan,
    minutes: plan.tasks.reduce((a, t) => a + t.minutes, 0),
    rest: state.settings.restDays.includes(next),
    lessons: entriesOn(state, next).sort((a, b) => ((a.start ?? '~') < (b.start ?? '~') ? -1 : 1)),
    exams: state.exams.filter((e) => e.date <= next && next <= e.endDate),
  };
}

/** A finished subject not practised for this many days or more is worth a short review. */
export const RESTING_DAYS = 14;
const RESTING_QUESTIONS = 20;

export interface RestingSubject {
  subject: SubjectCode;
  /** The last day it was practised, in any bank. */
  last: ISODate;
  days: number;
  /** A short review of its weakest topics, with the steps in ATPLQ. */
  set: Omit<Task, 'id'>;
}

/**
 * Finished subjects that have rested for RESTING_DAYS or more and are not in today's plan (`planned`), the
 * longest rest first: each with a short ATPLQ review of its weakest topics, so it does not fade before the exam.
 */
export function restingSubjects(state: PlannerState, date: ISODate, planned: SubjectCode[] = [], model?: Model): RestingSubject[] {
  const last = new Map<SubjectCode, ISODate>();
  for (const l of state.logs)
    if (l.mode !== 'preview' && l.date <= date && (last.get(l.subject) ?? '') < l.date) last.set(l.subject, l.date);
  let m = model;
  const written = writtenSubjects(state, date);
  const out: RestingSubject[] = [];
  for (const { code } of SUBJECTS) {
    const at = last.get(code);
    if (!at || planned.includes(code) || subjectStatusOn(state, code, date) !== 'finished' || written.has(code)) continue;
    const days = daysBetween(at, date);
    if (days < RESTING_DAYS) continue;
    m ??= buildModel(state, addDays(date, 1));
    const weakest = Object.values(m.topics)
      .filter((t) => t.subject === code && t.practices.length > 0)
      .sort((a, b) => (a.score ?? 101) - (b.score ?? 101) || ((a.lastPractice ?? '') < (b.lastPractice ?? '') ? -1 : 1))
      .slice(0, 2)
      .map((t) => t.id);
    const task = {
      bank: 'atplq' as const,
      subject: code,
      mode: 'review' as const,
      topics: weakest,
      questions: RESTING_QUESTIONS,
      minutes: minutesFor(state, { bank: 'atplq', subject: code, mode: 'review', topics: weakest, questions: RESTING_QUESTIONS }),
      reason: `Not practised for ${days} days`,
    };
    out.push({ subject: code, last: at, days, set: withMix({ ...task, steps: stepsFor(task, state.settings) }, state, date) });
  }
  return out.sort((a, b) => b.days - a.days);
}

/** Days shown in the study-time chart. */
export const TIME_DAYS = 28;

export interface StudyDay {
  date: ISODate;
  /** Minutes studied: as entered or timed, else estimated from the questions at your pace. */
  minutes: number;
  /** Of those, the minutes that were entered or timed. */
  timed: number;
  /** Minutes of the day's plan, if one was made; 0 on a rest day. */
  planned: number | null;
}

export interface StudyTime {
  days: StudyDay[];
  /** Minutes from Monday to the date, and on the same days of the week before. */
  week: number;
  prevWeek: number;
  /** Average over the days studied in the window, or null with none. */
  perStudyDay: number | null;
  /** Share of the minutes in the window that were entered or timed, 0..1. */
  timedShare: number;
}

/** A result's minutes: as entered or timed, else estimated from its questions at your pace. */
const logMinutes = (state: PlannerState, l: ResultLog) => l.minutes ?? minutesFor(state, l);

/** How long you studied per day over the last `n` days up to the date (lesson previews left out). */
export function studyTime(state: PlannerState, date: ISODate, n = TIME_DAYS): StudyTime {
  const per = new Map<ISODate, { minutes: number; timed: number }>();
  for (const l of counted(state)) {
    const d = per.get(l.date) ?? { minutes: 0, timed: 0 };
    const m = logMinutes(state, l);
    d.minutes += m;
    if (l.minutes != null) d.timed += l.minutes;
    per.set(l.date, d);
  }
  const at = (d: ISODate) => per.get(d) ?? { minutes: 0, timed: 0 };
  const days: StudyDay[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = addDays(date, -i);
    const plan = state.plans[d];
    const v = at(d);
    days.push({
      date: d,
      minutes: Math.round(v.minutes),
      timed: Math.round(v.timed),
      planned: state.settings.restDays.includes(d) ? 0 : plan ? plan.tasks.reduce((a, t) => a + t.minutes, 0) : null,
    });
  }
  const monday = addDays(date, -((weekday(date) + 6) % 7));
  const sum = (from: ISODate, to: ISODate) => {
    let m = 0;
    for (let d = from; d <= to; d = addDays(d, 1)) m += at(d).minutes;
    return Math.round(m);
  };
  const studied = days.filter((d) => d.minutes > 0);
  const total = studied.reduce((a, d) => a + d.minutes, 0);
  return {
    days,
    week: sum(monday, date),
    prevWeek: sum(addDays(monday, -7), addDays(date, -7)),
    perStudyDay: studied.length ? Math.round(total / studied.length) : null,
    timedShare: total ? studied.reduce((a, d) => a + d.timed, 0) / total : 0,
  };
}

export interface GoalProgress extends WeeklyGoal {
  /** Done from Monday to the date. */
  done: number;
  left: number;
  /** Days from the date to Sunday that are not rest days, the date included. */
  daysLeft: number;
  /** What is needed per day on those days to reach the goal, or null when reached or no day is left. */
  perDay: number | null;
  /** Done at least the share of the goal that the days already over stand for. */
  onPace: boolean;
}

/** The week's own goal (minutes or questions) against what was done from Monday to the date; null without a goal. */
export function goalProgress(state: PlannerState, date: ISODate): GoalProgress | null {
  const g = state.settings.weeklyGoal;
  if (!g || !(g.value > 0)) return null;
  const monday = addDays(date, -((weekday(date) + 6) % 7));
  const logs = counted(state).filter((l) => l.date >= monday && l.date <= date);
  const done = Math.round(logs.reduce((a, l) => a + (g.kind === 'minutes' ? logMinutes(state, l) : l.questions), 0));
  const rest = new Set(state.settings.restDays);
  let past = 0;
  let daysLeft = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(monday, i);
    if (rest.has(d)) continue;
    if (d < date) past++;
    else daysLeft++;
  }
  const left = Math.max(0, g.value - done);
  const all = past + daysLeft;
  return {
    ...g,
    done,
    left,
    daysLeft,
    perDay: left > 0 && daysLeft > 0 ? Math.ceil(left / daysLeft) : null,
    onPace: all === 0 || done >= (g.value * past) / all,
  };
}

/** A topic needs at least this many open wrong answers to be listed. */
export const WRONG_MIN = 5;
const WRONG_SET_MAX = 40;

export interface WrongTopic {
  id: string;
  subject: SubjectCode;
  bank: Bank;
  /** Questions answered wrong and not yet answered right again. */
  wrong: number;
  /** 'bank': the bank's own figure; 'estimate': worked out from your results. */
  source: 'bank' | 'estimate';
  /** A wrong-answers set for it (at most 40 questions), with the steps in the bank. */
  set: Omit<Task, 'id'>;
}

/**
 * The topics with the most open wrong answers, in either bank, most first: the bank's own count where the
 * extension read one, else the planner's estimate from your scores. FreeTAS trains for the progress tests: its topics leave
 * the list once the lessons and the last test are over, and a subject the LBA has asked leaves it for good.
 */
export function wrongTopics(state: PlannerState, date: ISODate, n = 6, models?: Partial<Record<Bank, Model>>): WrongTopic[] {
  const out: WrongTopic[] = [];
  const had = hadSoFar(state, date);
  const written = writtenSubjects(state, date);
  // while lessons go on, another test may still be entered
  const ptsOver = LESSONS_OVER.includes(phaseOf(date, state).phase) && !state.exams.some((e) => e.kind === 'pt' && e.endDate >= date);
  for (const bank of ptsOver ? (['atplq'] as const) : (['atplq', 'freetas'] as const)) {
    const m = models?.[bank] ?? buildModel(state, addDays(date, 1), bank);
    for (const t of Object.values(m.topics)) {
      const own = state.bankStats[bank]?.[t.id]?.wrongOpen;
      const wrong = Math.round(own ?? t.wrongOpen);
      if (wrong < WRONG_MIN || had.closed.has(t.id) || written.has(t.subject)) continue;
      const questions = Math.min(WRONG_SET_MAX, wrong);
      const task = {
        bank,
        subject: t.subject,
        mode: 'wrong' as const,
        topics: [t.id],
        ...(had.partial.has(t.id) ? { subtopics: had.partial.get(t.id) } : {}),
        questions,
        minutes: minutesFor(state, { bank, subject: t.subject, mode: 'wrong', topics: [t.id], questions }),
        reason: `${wrong} wrong answers still open`,
      };
      out.push({
        id: t.id,
        subject: t.subject,
        bank,
        wrong,
        source: own != null ? 'bank' : 'estimate',
        set: withMix({ ...task, steps: stepsFor(task, state.settings, wrong) }, state, date),
      });
    }
  }
  return out.sort((a, b) => b.wrong - a.wrong || (a.id < b.id ? -1 : 1)).slice(0, n);
}

export interface LbaGain {
  topic: string;
  title: string;
  /** Exam points (percent of the subject's exam) to gain by getting this topic to GAIN_TARGET. */
  points: number;
}

export interface LbaEstimate {
  code: SubjectCode;
  /** Estimated exam score in percent, or null without any results. */
  est: number | null;
  low: number;
  high: number;
  /** Share of the ATPLQ bank seen, weighted by the syllabus, 0..1. */
  coverage: number;
  /** Average of the last two mocks, if any. */
  mocks: number | null;
  /**
   * pass: even the low end passes; close: the estimate passes but the low end does not; risk: below the pass mark;
   * early: below it only because little of the bank is seen yet, with passing scores on that little.
   */
  outlook: 'pass' | 'close' | 'risk' | 'early' | 'open';
  gain: LbaGain | null;
  /** Every topic worth a point or more, the most first; `gain` is the first. */
  gains: LbaGain[];
}

/**
 * Questions you have not seen yet score lower: 60 % of the way from guessing one of four answers (25 %) to your level,
 * until your sets on new questions say how you really do in them.
 */
const GUESS = 25;
/** The score a well-practised topic reaches; the gain of a topic is measured against it. */
export const GAIN_TARGET = 90;
const UNSEEN = 0.6;
/** That assumption counts as much as this many answers of your own; and an exam words things a little harder than a set right after the lesson. */
const FRESH_PRIOR = 25;
const FRESH_LESS = 3;
/** From this many answers on new questions in a subject, they speak for its other topics too. */
const FRESH_SUBJECT = 60;
/** A low estimate says something once this share of the subject's bank is seen. */
const RISK_COVERAGE = 0.4;

/**
 * An estimated LBA score per subject. Each topic counts by its syllabus weight; within a topic the
 * questions you have seen score at your recent level there, the rest as your sets on new questions went
 * there, or lower while there are few of them (see UNSEEN). Mocks,
 * the closest thing to the exam, pull the estimate towards their result. Where your past exams went better or
 * worse than your practice before them, the practice counts by that much more or less. The range is wider the
 * less of the bank you have seen and without mocks. Pure.
 */
export function lbaForecast(state: PlannerState, subjects: SubjectCode[], model?: Model): LbaEstimate[] {
  const m = model ?? buildModel(state, null, 'atplq');
  const gap = examGap(state)?.by ?? 0;
  return subjects.map((code) => {
    const sm = m.subjects[code];
    const last2 = sm.mocks.slice(-2);
    const mocks = last2.length ? last2.reduce((a, x) => a + x.pct, 0) / last2.length : null;
    let wSum = 0;
    let pSum = 0;
    let cSum = 0;
    const parts: { id: string; title: string; w: number; p: number }[] = [];
    const fresh = SUBJECT[code].topics.map((t) => m.topics[t.id]?.fresh).filter((f) => f != null);
    const freshN = fresh.reduce((a, f) => a + f.questions, 0);
    const subjectFresh = freshN >= FRESH_SUBJECT ? fresh.reduce((a, f) => a + f.questions * f.pct, 0) / freshN : null;
    for (const t of SUBJECT[code].topics) {
      const tm = m.topics[t.id];
      const w = t.weight || 1;
      const c = tm && tm.total > 0 ? Math.min(1, tm.seen / tm.total) : 0;
      wSum += w;
      cSum += w * c;
      const s = tm?.score ?? sm.score;
      if (s == null) continue;
      const low = GUESS + UNSEEN * (s - GUESS);
      // few new questions in this topic yet: half way to how new ones go in the whole subject
      const assumed = subjectFresh == null ? low : (low + Math.max(low, Math.min(s, subjectFresh - FRESH_LESS))) / 2;
      const f = tm?.fresh;
      // never above your level in what you have seen
      const first = f ? Math.min(s, (f.questions * (f.pct - FRESH_LESS) + FRESH_PRIOR * assumed) / (f.questions + FRESH_PRIOR)) : assumed;
      const p = c * s + (1 - c) * first;
      pSum += w * p;
      parts.push({ id: t.id, title: t.title, w, p });
    }
    const coverage = wSum ? cSum / wSum : 0;
    // topics without a score of their own or of the subject: not practised, count them at guessing
    const practiced = parts.length
      ? Math.max(GUESS, Math.min(100, (pSum + (wSum - parts.reduce((a, x) => a + x.w, 0)) * GUESS) / wSum + gap))
      : null;
    let est: number | null = practiced;
    // how much of the estimate is practice: a topic learned moves only that part
    let share = 1;
    if (mocks != null) {
      // mocks draw from the whole bank like the exam does: the best evidence there is
      const k = last2.length >= 2 ? 0.7 : 0.5;
      est = practiced == null ? mocks : (1 - k) * practiced + k * mocks;
      share = 1 - k;
    }
    if (est == null) return { code, est: null, low: 0, high: 0, coverage, mocks, outlook: 'open' as const, gain: null, gains: [] };
    const half = 3 + 12 * (1 - coverage) + (mocks == null ? 3 : 0);
    const low = Math.max(0, Math.round(est - half));
    const high = Math.min(100, Math.round(est + half));
    const early = coverage < RISK_COVERAGE && mocks == null && sm.score != null && sm.score + gap >= PASS_MARK;
    const outlook = est < PASS_MARK ? (early ? 'early' : 'risk') : low >= PASS_MARK ? 'pass' : 'close';
    const gains = parts
      .map((x) => ({ topic: x.id, title: x.title, points: share * (x.w / wSum) * (GAIN_TARGET - x.p) }))
      .filter((x) => x.points >= 1)
      .sort((a, b) => b.points - a.points)
      .map((x) => ({ ...x, points: Math.round(x.points) }));
    const gain = gains[0] ?? null;
    return { code, est: Math.round(est), low, high, coverage, mocks, outlook, gain, gains };
  });
}

export interface WeekAdvice {
  text: string;
  /** Where to look or change it. */
  link: string;
}

/** Sets done below this share of those planned in a week: the plan may be too full. */
const WEEK_DONE_LOW = 0.6;
/** Extra minutes a day in one subject that can still be asked for; beyond, the plan has to choose. */
const CLOSABLE_MIN = 90;

/**
 * The week's check-in: one or two concrete things for the week ahead, the most pressing first. A subject
 * at risk in the LBA estimate (with the topic that gains most), a subject behind the pace for the mock
 * weeks (with the time a day that closes it), or a plan that was mostly not done. Empty when all is well.
 */
export function weekAdvice(state: PlannerState, date: ISODate, model?: Model): WeekAdvice[] {
  const m = model ?? buildModel(state, date, 'atplq');
  const out: WeekAdvice[] = [];
  const written = writtenSubjects(state, date);
  const lbaSubjects = [...new Set(lbaExams(state).flatMap((e) => e.subjects))].filter((c) => !written.has(c));
  const risk = lbaForecast(state, lbaSubjects.length ? lbaSubjects : SUBJECTS.map((s) => s.code), m)
    // early on every subject estimates low for want of questions seen: that is the pace advice below
    .filter((r) => r.outlook === 'risk' && r.est != null && r.coverage >= RISK_COVERAGE)
    .sort((a, b) => a.est! - b.est!)[0];
  // only a topic you have had
  const had = new Set(risk ? availableTopics(state, risk.code, date) : []);
  const gain = risk?.gains.find((g) => had.has(g.topic));
  if (risk)
    out.push({
      text: `${SUBJECT[risk.code].short}: LBA estimate ${risk.est} %, under the ${PASS_MARK} % pass mark.${
        gain ? ` ${gain.title} (${gain.topic}) gains the most.` : ''
      }`,
      link: '/subjects',
    });
  const course = courseForecast(state, date, m);
  const behind = (course?.rows ?? [])
    .filter((r) => r.status === 'behind' && r.subject !== risk?.code)
    .map((r) => ({ r, extra: (r.needed - r.pace) * minutesPerQuestion(state, r.subject, 'atplq') }))
    .sort((a, b) => b.extra - a.extra)[0];
  if (behind && behind.extra >= 5)
    out.push({
      text: `${SUBJECT[behind.r.subject].short} is behind for the mock weeks: about ${behind.r.needed} new questions a study day needed, ${behind.r.pace} lately. ${
        behind.extra <= CLOSABLE_MIN
          ? `About ${fmtMinutes(Math.ceil(behind.extra / 5) * 5)} more a day closes it.`
          : 'More than a day holds: the plan puts first what the LBA asks most.'
      }`,
      // the pace of each subject is drawn there
      link: '/subjects',
    });
  // questions answered against those planned: results do not always say which set they were for
  const monday = addDays(date, -((weekday(date) + 6) % 7));
  let planned = 0;
  for (let d = monday; d <= date; d = addDays(d, 1)) planned += (state.plans[d]?.tasks ?? []).reduce((a, t) => a + t.questions, 0);
  const done = counted(state)
    .filter((l) => l.date >= monday && l.date <= date)
    .reduce((a, l) => a + l.questions, 0);
  if (out.length < 2 && planned >= 100 && done / planned < WEEK_DONE_LOW)
    out.push({
      text: `${done} of ${planned} planned questions done this week. If the plan is too full, set the time you really have per day under Settings; the planner also learns it per weekday.`,
      link: '/settings#set-time',
    });
  return out.slice(0, 2);
}

/** Days with results looked back on for the usual day, to compare today against. */
export const DAY_REF_DAYS = 14;

export interface DaySubject {
  subject: SubjectCode;
  questions: number;
  avg: number | null;
}

export interface DaySummary {
  questions: number;
  /** Score over the results with one, weighted by questions. */
  avg: number | null;
  /** Minutes: timed where you logged them, else estimated from your pace. */
  minutes: number;
  /** Some of the minutes are estimated. */
  minutesEstimated: boolean;
  bySubject: DaySubject[];
  /** Your usual study day over the last DAY_REF_DAYS days with results (today not counted). */
  usual: { questions: number; avg: number | null; days: number };
}

const scoreOf = (logs: ResultLog[]) => {
  const scored = logs.filter((l) => l.pct != null && l.questions > 0);
  const n = scored.reduce((a, l) => a + l.questions, 0);
  return n ? Math.round(scored.reduce((a, l) => a + l.pct! * l.questions, 0) / n) : null;
};

/** What you did on a day: questions, score, time and subjects, against your usual study day. */
export function daySummary(state: PlannerState, date: ISODate): DaySummary {
  const all = counted(state);
  const logs = all.filter((l) => l.date === date);
  const subjects = [...new Set(logs.map((l) => l.subject))];
  const bySubject = subjects
    .map((subject) => {
      const ls = logs.filter((l) => l.subject === subject);
      return { subject, questions: ls.reduce((a, l) => a + l.questions, 0), avg: scoreOf(ls) };
    })
    .sort((a, b) => b.questions - a.questions || (a.subject < b.subject ? -1 : 1));
  const refDays = [...new Set(all.filter((l) => l.date < date).map((l) => l.date))].sort().slice(-DAY_REF_DAYS);
  const ref = all.filter((l) => refDays.includes(l.date));
  return {
    questions: logs.reduce((a, l) => a + l.questions, 0),
    avg: scoreOf(logs),
    minutes: Math.round(logs.reduce((a, l) => a + (l.minutes ?? minutesFor(state, l)), 0)),
    minutesEstimated: logs.some((l) => l.minutes == null),
    bySubject,
    usual: {
      questions: refDays.length ? Math.round(ref.reduce((a, l) => a + l.questions, 0) / refDays.length) : 0,
      avg: scoreOf(ref),
      days: refDays.length,
    },
  };
}

export interface YearReview {
  year: number;
  /** The first day with a result that year. */
  from: ISODate;
  questions: number;
  avg: number | null;
  /** Minutes: timed where you logged them, else estimated from your pace. */
  minutes: number;
  studyDays: number;
  /** Most days in a row with a result, counted as the run on Today: rest days and jokers in between do not break it. */
  longestStreak: number;
  /** The subject with the most questions. */
  topSubject: { subject: SubjectCode; questions: number } | null;
  /** The day with the most questions. */
  bestDay: { date: ISODate; questions: number } | null;
}

/** A year in the planner: totals, the longest run of study days, the main subject and the biggest day. */
export function yearReview(state: PlannerState, year: number): YearReview | null {
  const logs = counted(state).filter((l) => +l.date.slice(0, 4) === year && l.questions > 0);
  if (!logs.length) return null;
  const perDay = new Map<ISODate, number>();
  const perSubject = new Map<SubjectCode, number>();
  for (const l of logs) {
    perDay.set(l.date, (perDay.get(l.date) ?? 0) + l.questions);
    perSubject.set(l.subject, (perSubject.get(l.subject) ?? 0) + l.questions);
  }
  const days = [...perDay.keys()].sort();
  // the same run as on Today, with its jokers; only the days of this year count
  const { at } = runOf(state, days[days.length - 1]);
  const longestStreak = Math.max(...days.map((d, i) => Math.min(at.get(d) ?? 0, i + 1)));
  const top = [...perSubject].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
  const best = [...perDay].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
  return {
    year,
    from: days[0],
    questions: logs.reduce((a, l) => a + l.questions, 0),
    avg: scoreOf(logs),
    minutes: Math.round(logs.reduce((a, l) => a + (l.minutes ?? minutesFor(state, l)), 0)),
    studyDays: days.length,
    longestStreak,
    topSubject: top ? { subject: top[0], questions: top[1] } : null,
    bestDay: best ? { date: best[0], questions: best[1] } : null,
  };
}
