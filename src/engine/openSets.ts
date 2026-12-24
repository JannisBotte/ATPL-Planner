/** Sets left open on past days, and whether they have been made up since. Pure. */
import { addDays } from '../domain/dates';
import type { ISODate, PlannerState, SubjectCode, Task } from '../domain/types';
import { hadSoFar } from './phases';
import { doneIds } from './setDone';

export interface OpenSet {
  date: ISODate;
  task: Task;
  /** The same topics are in an open set of today. */
  today: boolean;
}

export interface PlannedSets {
  planned: number;
  /** Done on their day, or made up since. */
  done: number;
  /** Past sets not made up yet. */
  open: OpenSet[];
}

/** Questions on a set's topics after its day that make up for it. */
const MADE_UP = 5;

/**
 * The sets planned from one date to another, as of `now`. The plan is made anew every day, so a set you did not get to
 * comes back as part of a later one: once you have practised its topics since, it counts as done. One whose topics
 * you say you have not had yet does not count at all.
 */
export function plannedSets(state: PlannerState, from: ISODate, to: ISODate, now: ISODate): PlannedSets {
  const closed = hadSoFar(state, now).closed;
  const todays = state.plans[now]?.tasks ?? [];
  const doneToday = doneIds(state.logs, now, todays);
  const meets = (t: Task, x: { subject: SubjectCode; topics: string[] }) =>
    x.subject === t.subject && (!t.topics.length || x.topics.some((id) => t.topics.includes(id)));
  const out: PlannedSets = { planned: 0, done: 0, open: [] };
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const tasks = state.plans[d]?.tasks ?? [];
    const done = doneIds(state.logs, d, tasks);
    for (const task of tasks) {
      if (!done.has(task.id) && d < now) {
        if (task.topics.length && task.topics.every((t) => closed.has(t))) continue;
        const since = state.logs.filter((l) => l.date > d && l.date <= now && l.mode !== 'preview' && meets(task, l));
        if (since.reduce((a, l) => a + l.questions, 0) < MADE_UP) {
          out.planned++;
          out.open.push({ date: d, task, today: todays.some((x) => !doneToday.has(x.id) && meets(task, x)) });
          continue;
        }
        out.done++;
      } else if (done.has(task.id)) out.done++;
      out.planned++;
    }
  }
  return out;
}
