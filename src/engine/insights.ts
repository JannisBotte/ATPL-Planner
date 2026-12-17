/**
 * Short answers to "where do I stand?": how ready you are for an exam, subject by subject, and which
 * topics score lowest. Pure: built from the same model the planner uses.
 */
import { PASS_MARK, SAFE_MARK, SUBJECT } from '../domain/syllabus';
import { addDays, weekday } from '../domain/dates';
import type { Exam, ISODate, PlannerState, SubjectCode } from '../domain/types';
import { buildModel, type Model } from './model';
import { examSubjects } from './phases';

export type Readiness = 'ready' | 'close' | 'behind' | 'open';

export interface SubjectReadiness {
  code: SubjectCode;
  /** Share of the exam's question bank seen, 0..1 (FreeTAS for a progress test, ATPLQ for the LBA). */
  coverage: number;
  /** Recent score over all banks, or null without results. */
  score: number | null;
  /** Average of the last two mocks (LBA only). */
  mocks: number | null;
  level: Readiness;
}

/** Thresholds: ready = safe mark and most of the bank seen; close = pass mark and half of it. */
export function levelOf(coverage: number, score: number | null, mocks: number | null = null): Readiness {
  if (score == null && coverage === 0) return 'open';
  const s = Math.min(score ?? 0, mocks ?? Infinity);
  if (s >= SAFE_MARK && coverage >= 0.8) return 'ready';
  if (s >= PASS_MARK && coverage >= 0.5) return 'close';
  return 'behind';
}

export function examReadiness(state: PlannerState, exam: Exam, models?: { atplq: Model; freetas: Model }): SubjectReadiness[] {
  const atplq = models?.atplq ?? buildModel(state, null, 'atplq');
  const freetas = models?.freetas ?? buildModel(state, null, 'freetas');
  const bank = exam.kind === 'pt' ? freetas : atplq;
  return examSubjects(state, exam).subjects.map((code) => {
    const sm = bank.subjects[code];
    const coverage = sm.total > 0 ? Math.min(1, sm.seen / sm.total) : 0;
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
}

/** Practised topics with the lowest recent score below the safe mark, lowest first. */
export function weakTopics(state: PlannerState, n = 5, model?: Model): WeakTopic[] {
  const m = model ?? buildModel(state, null, 'atplq');
  return Object.values(m.topics)
    .filter((t) => t.score != null && t.score < SAFE_MARK && t.practices.length > 0)
    .sort((a, b) => a.score! - b.score!)
    .slice(0, n)
    .map((t) => ({
      id: t.id,
      subject: t.subject,
      title: SUBJECT[t.subject].topics.find((x) => x.id === t.id)!.title,
      score: Math.round(t.score!),
      lastPractice: t.lastPractice,
    }));
}

export interface WeekFigures {
  /** Monday of the week. */
  from: ISODate;
  /** The last day counted: Sunday, or the date asked for in the running week. */
  to: ISODate;
  planned: number;
  done: number;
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

function weekFigures(state: PlannerState, from: ISODate, to: ISODate): WeekFigures {
  const logs = counted(state).filter((l) => l.date >= from && l.date <= to);
  let planned = 0;
  let done = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const plan = state.plans[d];
    if (!plan) continue;
    planned += plan.tasks.length;
    done += plan.tasks.filter((t) => logs.some((l) => l.date === d && l.taskId === t.id)).length;
  }
  const scored = logs.filter((l) => l.pct != null && l.questions > 0);
  const n = scored.reduce((a, l) => a + l.questions, 0);
  return {
    from,
    to,
    planned,
    done,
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
    ...weekFigures(state, monday, date),
    prev: weekFigures(state, addDays(monday, -7), addDays(date, -7)),
    streak,
  };
}
