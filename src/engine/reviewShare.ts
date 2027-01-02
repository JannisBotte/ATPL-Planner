/**
 * Which questions a review's results went over, from the tests planned for its set (clickpath.ts, `testParts`): its wrong
 * answers, new ones, or ones you had before. So a review of new questions only counts as that many new questions seen,
 * and one of wrong answers only as none, instead of half of each. Pure.
 */
import type { PlannerState, ResultLog, Task } from '../domain/types';
import { ownParts } from './clickpath';

/** Shares of a result's questions; what is missing to 1 you had before. */
export interface Share {
  wrong: number;
  fresh: number;
}

/** From this share of its questions on, one result stands for the whole set. */
const WHOLE = 0.9;

const of = (part: number): Share => ({ wrong: part === 1 ? 1 : 0, fresh: part === 2 ? 1 : 0 });

/** The shares of a whole set, as it was planned; undefined without a mix (plans from before it). */
export function plannedShare(task: Task): Share | undefined {
  if (!task.mix || task.mode === 'wrong') return undefined;
  const parts = ownParts(task);
  const all = parts.reduce((a, p) => a + p.n, 0);
  const n = (part: number) => (parts.find((p) => p.part === part)?.n ?? 0) / Math.max(1, all);
  return { wrong: n(1), fresh: n(2) };
}

/** Per result of a planned review, by its id. `logs` in the order they were done. */
export function reviewShares(state: Pick<PlannerState, 'plans'>, logs: ResultLog[]): Map<string, Share> {
  const sets = new Map<Task, ResultLog[]>();
  for (const l of logs) {
    if (l.marked || l.bank !== 'atplq' || !l.taskId || (l.mode !== 'review' && l.mode !== 'afterLesson')) continue;
    const task = state.plans[l.date]?.tasks.find((t) => t.id === l.taskId);
    if (task?.mix && task.mode === l.mode) sets.set(task, [...(sets.get(task) ?? []), l]);
  }
  const out = new Map<string, Share>();
  for (const [task, own] of sets) {
    const parts = ownParts(task);
    const done = [...own].sort((a, b) => (a.at && b.at ? (a.at < b.at ? -1 : a.at > b.at ? 1 : 0) : 0));
    // one result for all of it, or entered by hand: as planned. Else the tests come in their order
    const whole = done.length === 1 && (done[0].source !== 'extension' || done[0].questions >= task.questions * WHOLE);
    for (const [i, l] of done.entries()) out.set(l.id, whole ? plannedShare(task)! : of(parts[i ? parts.length - 1 : 0].part));
  }
  return out;
}
