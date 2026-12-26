/** What a mock says about the exam: there, a question left open is a wrong one. Pure. */
import type { Mode, ResultLog } from '../domain/types';

type Result = Pick<ResultLog, 'questions' | 'pct' | 'skipped'>;

/** Sets done like the exam: against the clock, over the whole subject. */
export const isExamMode = (m: Mode) => m === 'mock' || m === 'last100';

/** More left open than answered: stopped, not run out of time, so it says nothing about the exam. */
export const stoppedEarly = (l: Pick<Result, 'questions' | 'skipped'>) => (l.skipped ?? 0) > l.questions;

/** The score the exam would give, with every question left open as wrong; null without a score or when it was stopped. */
export function examPct(l: Result): number | null {
  if (l.pct == null || stoppedEarly(l)) return null;
  const all = l.questions + (l.skipped ?? 0);
  return all > 0 && l.skipped ? (l.pct * l.questions) / all : l.pct;
}
