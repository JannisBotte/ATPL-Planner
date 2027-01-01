/**
 * When a planned set counts as done. A round of a long set only adds to it. Any other result you entered or marked yourself closes it, also once the bank's own
 * record has taken its place (`closed`). Results the
 * extension read close it once they reach the set's questions, or when the bank's test(s) were finished:
 * one test with nothing left unanswered, two for a review with wrong answers and new ones. Bookmarks done
 * first only add their questions. A mock the clock ended counts as finished too, unless more was left open than answered. Until then the set is started, not done: one test of two, or a test stopped early. Pure.
 */
import type { ISODate, ResultLog, Task } from '../domain/types';
import { ownParts } from './clickpath';
import { isExamMode, stoppedEarly } from './mockResult';

type SetOf = Pick<Task, 'id' | 'bank' | 'mode' | 'questions' | 'tests' | 'mix'>;

/** Finished tests that make the set done, however many questions they had. */
export const testsFor = (t: Pick<Task, 'bank' | 'mode' | 'tests' | 'questions' | 'mix'>) => Math.max(ownParts(t).length, t.tests ?? 1);

/** A set in rounds is done from this share of its questions on, in however few tests. */
const MOST = 0.9;

/** Done, from the results saved for this set (all of them belong to it). */
export function setDone(task: Omit<SetOf, 'id'>, logs: ResultLog[]): boolean {
  if (!logs.length) return false;
  if (logs.some((l) => (l.source !== 'extension' && !l.round) || l.closed)) return true;
  if (logs.reduce((a, l) => a + l.questions, 0) >= task.questions * (task.tests ? MOST : 1)) return true;
  // a mock the clock ended is done, with some questions open
  if (isExamMode(task.mode) && logs.some((l) => !stoppedEarly(l))) return true;
  const finished = logs.filter((l) => !l.skipped && !l.marked).length;
  return finished >= testsFor(task);
}

/** The results of a set on a day. */
export const logsOf = (logs: ResultLog[], date: ISODate, taskId: string) => logs.filter((l) => l.date === date && l.taskId === taskId);

/** Done on that day. */
export const doneOn = (logs: ResultLog[], date: ISODate, task: SetOf) => setDone(task, logsOf(logs, date, task.id));

/** The ids of the day's sets that are done. */
export function doneIds(logs: ResultLog[], date: ISODate, tasks: SetOf[]): Set<string> {
  const day = logs.filter((l) => l.date === date && l.taskId);
  return new Set(
    tasks
      .filter((t) =>
        setDone(
          t,
          day.filter((l) => l.taskId === t.id),
        ),
      )
      .map((t) => t.id),
  );
}
