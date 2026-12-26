/** Long sets are done in rounds: a few tests with a break in between, not one of four hours. Pure. */
import type { Task } from '../domain/types';
import { isExamMode } from './mockResult';

/** A set longer than this is split, into rounds of about this length (minutes). */
export const LONG_SET = 100;
const ROUND = 70;

type Set = Pick<Task, 'bank' | 'mode' | 'minutes' | 'questions'>;

/** Reviews are two tests already: wrong answers, then new questions. */
const isReview = (m: Task['mode']) => m === 'review' || m === 'afterLesson';

/** How many rounds a long set takes, and about how many questions each has; null for one to do in one go. */
export function roundsOf(t: Set): { rounds: number; each: number } | null {
  if (t.minutes <= LONG_SET || t.questions < 10 || isExamMode(t.mode) || isReview(t.mode)) return null;
  const rounds = Math.round(Math.min(t.minutes / ROUND, t.questions / 5));
  return rounds < 2 ? null : { rounds, each: Math.ceil(t.questions / rounds) };
}

/** The set with the number of tests it takes: its rounds, or two for a FreeTAS review (wrong answers, then new questions). */
export function withTests<T extends Set & { tests?: number }>(t: T): T {
  const { tests: _, ...rest } = t;
  const review = isReview(t.mode);
  // an ATPLQ review is always counted as its two tests
  if (review && t.bank === 'atplq') return rest as T;
  const n = Math.max(roundsOf(t)?.rounds ?? 1, review ? 2 : 1);
  return (n > 1 ? { ...rest, tests: n } : rest) as T;
}
