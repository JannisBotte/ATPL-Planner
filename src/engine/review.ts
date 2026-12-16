/**
 * Spaced repetition per topic. Intervals 1-3-7-14-30 days. Under 75 % a topic starts again,
 * 75-84 % moves one step on, 85 % or more skips a step. A practice without a result counts as passed.
 */
import { addDays, daysBetween } from '../domain/dates';
import { PASS_MARK, SAFE_MARK } from '../domain/syllabus';
import type { ISODate } from '../domain/types';
import type { TopicModel } from './model';

export const INTERVALS = [1, 3, 7, 14, 30];

export function stepOf(m: Pick<TopicModel, 'practices'>): number {
  const L = INTERVALS.length - 1;
  let step = 0;
  let first = true;
  for (const p of m.practices) {
    if (first) {
      // the first practice puts the topic on step 0 (next review the day after)
      first = false;
      step = p.pct != null && p.pct >= SAFE_MARK ? 1 : 0;
      continue;
    }
    step =
      p.pct == null ? Math.min(step + 1, L) : p.pct < PASS_MARK ? 0 : p.pct >= SAFE_MARK ? Math.min(step + 2, L) : Math.min(step + 1, L);
  }
  return step;
}

export interface DueReview {
  topic: string;
  step: number;
  /** Days past the due date (0 = due today). */
  overdue: number;
  /** A lesson happened after the last practice: review the new material first. */
  afterLesson: ISODate | null;
  dueDate: ISODate;
}

/** When the topic is due next, from the later of its last practice and its last lesson. */
export function nextDue(m: TopicModel, lesson: ISODate | null): { date: ISODate; step: number; afterLesson: ISODate | null } | null {
  if (lesson && (!m.lastPractice || lesson > m.lastPractice)) return { date: addDays(lesson, 1), step: 0, afterLesson: lesson };
  if (!m.lastPractice) return null;
  const step = stepOf(m);
  return { date: addDays(m.lastPractice, INTERVALS[step]), step, afterLesson: null };
}

export function dueOn(m: TopicModel, lesson: ISODate | null, date: ISODate): DueReview | null {
  const n = nextDue(m, lesson);
  if (!n || n.date > date) return null;
  // a lesson today is reviewed tomorrow, not today
  if (n.afterLesson && n.afterLesson >= date) return null;
  return { topic: m.id, step: n.step, overdue: daysBetween(n.date, date), afterLesson: n.afterLesson, dueDate: n.date };
}

/** Questions for a review: the open wrong answers plus a few unseen, more after a weak score. */
export function reviewSize(m: TopicModel, step: number): number {
  const base = (step >= 2 ? 10 : 15) + (m.score != null && m.score < PASS_MARK ? 5 : 0);
  const fromWrong = m.wrongOpen > 0 ? Math.min(30, Math.ceil((m.wrongOpen + 5) / 5) * 5) : 0;
  return Math.max(base, fromWrong);
}
