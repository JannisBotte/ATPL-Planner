import { addDays } from '../domain/dates';
import type { DayPlan, ISODate, PlannerState } from '../domain/types';
import { dayPartOf } from './habits';
import { minutesFor } from './planner';
import { doneIds } from './setDone';

/** From this time of day (in minutes) on it is worth saying what still fits. */
const EVENING = 18 * 60;
/** When your study day ends while your results do not say: 22:00. */
export const DAY_END = 22 * 60;
/** Study days with a known time it takes to learn it, and how far back they count. */
const END_DAYS = 5;
const END_BACK = 42;

const half = (m: number) => Math.round(m / 30) * 30;

/** When you usually stop studying (minutes of the day), from the last result of each day: later than four out of five of them. */
export function dayEnd(state: PlannerState, date: ISODate): number {
  const last = new Map<ISODate, number>();
  for (const l of state.logs) {
    if (l.date >= date || l.date < addDays(date, -END_BACK) || !dayPartOf(l)) continue;
    const at = new Date(l.at!);
    last.set(l.date, Math.max(last.get(l.date) ?? 0, at.getHours() * 60 + at.getMinutes()));
  }
  if (last.size < END_DAYS) return DAY_END;
  const all = [...last.values()].sort((a, b) => a - b);
  return Math.min(23 * 60 + 30, Math.max(20 * 60, half(all[Math.floor((all.length - 1) * 0.8)])));
}

export interface Evening {
  /** When your day usually ends, in minutes of the day. */
  end: number;
  /** Minutes that still fit, and those the open sets take. */
  room: number;
  open: number;
  /** The day's study time that leaves just that room, with what is done today. */
  minutes: number;
}

/** In the evening, when the open sets take clearly longer than what is left of the day; null otherwise. `now` in minutes of the day. */
export function eveningOf(state: PlannerState, plan: DayPlan, now: number): Evening | null {
  if (now < EVENING) return null;
  const done = doneIds(state.logs, plan.date, plan.tasks);
  const sum = (ts: DayPlan['tasks']) => ts.reduce((a, t) => a + t.minutes, 0);
  const open = sum(plan.tasks.filter((t) => !done.has(t.id)));
  const end = dayEnd(state, plan.date);
  const room = Math.max(30, Math.floor((end - now) / 30) * 30);
  if (open <= room + 30) return null;
  // counted like the plan does it: done sets by their planned time, the rest of the day's results by their own
  const own = new Set(plan.tasks.map((t) => t.id));
  const outside = state.logs
    .filter((l) => l.date === plan.date && l.mode !== 'preview' && !(l.taskId && own.has(l.taskId)))
    .reduce((a, l) => a + (l.minutes ?? minutesFor(state, l)), 0);
  return { end, room, open, minutes: Math.round(sum(plan.tasks.filter((t) => done.has(t.id))) + outside + room) };
}
