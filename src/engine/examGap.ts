/**
 * How your real exams went against your practice before them. Scoring 90 % in practice and 82 % in the tests says that
 * the practice flatters you a little: the LBA estimate then counts your practice as that much lower. Learned from the
 * scores entered on past exams; with few of them it stays close to 0. Pure.
 */
import { addDays, daysBetween } from '../domain/dates';
import { ptPoolOf } from '../domain/freetasPts';
import type { Exam, ISODate, PlannerState, SubjectCode } from '../domain/types';

/** Practice looked at before an exam, and the answers in a subject it needs. */
export const GAP_DAYS = 28;
export const GAP_MIN_QUESTIONS = 40;
/** Subject scores from which the gap is named and counted. */
export const GAP_MIN_SCORES = 3;
/** Scores the gap is weighed against 0 with, while there are few of them. */
const PRIOR = 2;
/** An exam counts half after this many days. */
const HALF_LIFE = 150;
/** One unusual exam moves nothing by more than this; the estimate never by more than GAP_MAX. */
const ONE_MAX = 25;
export const GAP_MAX = 10;
/** A progress test repeats questions you have practised, the LBA does so less: doing better there than in practice counts half. */
const BETTER = 0.5;

export interface ExamGap {
  /** Points your exams were over (+) or under (-) your practice, as counted in the estimate. */
  by: number;
  /** Subject scores behind it. */
  scores: number;
}

/** Your score in a subject over the weeks before an exam, on the topics it asks; null with too little practice. */
export function practiceBefore(state: PlannerState, exam: Exam, code: SubjectCode): number | null {
  const pool = exam.kind === 'pt' ? ptPoolOf(exam.name) : undefined;
  const from = addDays(exam.date, -GAP_DAYS);
  let n = 0;
  let sum = 0;
  for (const l of state.logs) {
    // going over wrong answers scores lower than you are, a lesson preview says nothing yet
    if (l.subject !== code || l.pct == null || l.mode === 'wrong' || l.mode === 'preview' || l.date < from || l.date >= exam.date) continue;
    if (pool && l.topics.length && !l.topics.some((t) => pool[t])) continue;
    n += l.questions;
    sum += l.questions * l.pct;
  }
  return n >= GAP_MIN_QUESTIONS ? sum / n : null;
}

/** The gap your past exams show, or null until there are enough scores. */
export function examGap(state: PlannerState): ExamGap | null {
  const found: { date: ISODate; off: number }[] = [];
  for (const e of state.exams)
    for (const [code, score] of Object.entries(e.scores ?? {})) {
      const before = score == null ? null : practiceBefore(state, e, code as SubjectCode);
      if (before != null) found.push({ date: e.endDate, off: Math.max(-ONE_MAX, Math.min(ONE_MAX, score! - before)) });
    }
  if (found.length < GAP_MIN_SCORES) return null;
  const last = found.reduce((a, x) => (x.date > a ? x.date : a), '');
  let top = 0;
  let weight = 0;
  for (const x of found) {
    const w = 0.5 ** (daysBetween(x.date, last) / HALF_LIFE);
    top += w * x.off;
    weight += w;
  }
  const raw = top / (weight + PRIOR);
  return { by: Math.max(-GAP_MAX, Math.min(GAP_MAX, raw > 0 ? raw * BETTER : raw)), scores: found.length };
}
