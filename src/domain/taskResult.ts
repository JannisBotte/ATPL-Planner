import type { ISODate, ResultLog } from './types';

/**
 * The results saved for one set as one: a result split by topic (or subtopic) is saved as several logs,
 * and the set was done with all of them together. Questions, correct answers and minutes add up; the
 * score is weighted by questions.
 */
export function combineLogs(logs: ResultLog[]): ResultLog | undefined {
  if (!logs.length) return undefined;
  if (logs.length === 1) return logs[0];
  const sum = (f: (l: ResultLog) => number | undefined) =>
    logs.every((l) => f(l) != null) ? logs.reduce((a, l) => a + f(l)!, 0) : undefined;
  const scored = logs.filter((l) => l.pct != null);
  const n = scored.reduce((a, l) => a + l.questions, 0);
  const subtopics = [...new Set(logs.flatMap((l) => l.subtopics ?? []))];
  return {
    ...logs[0],
    marked: logs.every((l) => l.marked) || undefined,
    topics: [...new Set(logs.flatMap((l) => l.topics))],
    subtopics: subtopics.length ? subtopics : undefined,
    questions: logs.reduce((a, l) => a + l.questions, 0),
    correct: sum((l) => l.correct),
    skipped: logs.reduce((a, l) => a + (l.skipped ?? 0), 0) || undefined,
    pct: n ? Math.round(scored.reduce((a, l) => a + l.pct! * l.questions, 0) / n) : undefined,
    minutes: logs.reduce((a, l) => a + (l.minutes ?? 0), 0) || undefined,
  };
}

/** What was done for a planned set on a day, all its logs together. */
export const taskResult = (logs: ResultLog[], date: ISODate, taskId: string) =>
  combineLogs(logs.filter((l) => l.date === date && l.taskId === taskId));
