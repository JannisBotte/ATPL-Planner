/**
 * Figures for the charts on the Progress page. Pure: they depend only on the arguments.
 */
import { addDays, weekday } from '../domain/dates';
import type { ISODate, ResultLog } from '../domain/types';

export interface WeekFigures {
  /** Monday of the week. */
  start: ISODate;
  questions: number;
  minutes: number;
  /** Score over the week's scored results, weighted by questions; null without any. */
  pct: number | null;
}

/** The Monday of a date's week. */
export const mondayOf = (d: ISODate): ISODate => addDays(d, -((weekday(d) + 6) % 7));

/** Questions, minutes and score of each of the last `n` weeks (Monday to Sunday), the current week last. */
export function weeklyFigures(logs: ResultLog[], now: ISODate, n = 12): WeekFigures[] {
  const last = mondayOf(now);
  const weeks = Array.from({ length: n }, (_, i) => addDays(last, -7 * (n - 1 - i)));
  const by = new Map(weeks.map((w) => [w, { q: 0, min: 0, scoredQ: 0, right: 0 }]));
  for (const l of logs) {
    const w = by.get(mondayOf(l.date));
    if (!w || l.date > now) continue;
    w.q += l.questions;
    w.min += l.minutes ?? 0;
    const right = l.correct ?? (l.pct != null ? (l.pct / 100) * l.questions : null);
    if (right != null && l.questions > 0) {
      w.scoredQ += l.questions;
      w.right += right;
    }
  }
  return weeks.map((start) => {
    const w = by.get(start)!;
    return { start, questions: w.q, minutes: Math.round(w.min), pct: w.scoredQ ? Math.round((w.right / w.scoredQ) * 100) : null };
  });
}
