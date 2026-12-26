/**
 * Results that are in twice: entered by hand (Mark as done, Add a result) and read by the extension from the bank's
 * history. Pure.
 */
import type { PlannerState, ResultLog } from '../domain/types';
import { twoTests } from '../engine/clickpath';

/** How far the questions of your entry may be from the quiz's, and the score in points. */
const SAME_SHARE = 0.1;
const SAME_PCT = 6;

/** What is compared: a saved result, or a quiz not added yet. */
type Quiz = Pick<ResultLog, 'date' | 'bank' | 'subject' | 'topics' | 'questions' | 'pct'> & { exam: boolean };

const isExam = (l: ResultLog) => l.mode === 'mock' || l.mode === 'last100';

/**
 * Your own entries and the quizzes they are: same day, bank and subject, a common topic, and nearly the same number of
 * questions and score. A review done as two tests is one entry for both. Each entry and each quiz is used once, the
 * closest first.
 */
export function sameQuizzes<T extends Quiz>(logs: ResultLog[], quizzes: T[]): { log: ResultLog; quizzes: T[] }[] {
  const hits: { log: ResultLog; quizzes: T[]; off: number }[] = [];
  const shares = (l: ResultLog, q: T) => !l.topics.length || !q.topics.length || l.topics.some((t) => q.topics.includes(t));
  const check = (log: ResultLog, set: T[]) => {
    const n = set.reduce((a, q) => a + q.questions, 0);
    const offN = Math.abs(n - log.questions);
    if (!n || offN > Math.max(1, log.questions * SAME_SHARE)) return;
    let offP = 0;
    if (log.pct != null && set.every((q) => q.pct != null)) {
      offP = Math.abs(set.reduce((a, q) => a + q.pct! * q.questions, 0) / n - log.pct);
      if (offP > SAME_PCT) return;
    }
    hits.push({ log, quizzes: set, off: offN + offP + (set.length - 1) / 10 });
  };
  for (const log of logs) {
    if (log.source !== 'manual' || log.mode === 'preview') continue;
    const fits = quizzes.filter(
      (q) => q.date === log.date && q.bank === log.bank && q.subject === log.subject && shares(log, q) && q.exam === isExam(log),
    );
    for (const q of fits) check(log, [q]);
    if (twoTests(log)) fits.forEach((a, i) => fits.slice(i + 1).forEach((b) => check(log, [a, b])));
  }
  const used = new Set<unknown>();
  return hits
    .sort((a, b) => a.off - b.off)
    .filter((h) => {
      if (used.has(h.log) || h.quizzes.some((q) => used.has(q))) return false;
      [h.log, ...h.quizzes].forEach((x) => used.add(x));
      return true;
    });
}

/** What a quiz takes over from the entry whose place it takes: the set, which stays done, its kind and its share of the time. */
export const takenFrom = (own: ResultLog, quiz: { questions: number; minutes?: number }) => ({
  mode: own.mode,
  minutes: quiz.minutes ?? (own.minutes ? Math.max(1, Math.round((own.minutes * quiz.questions) / own.questions)) : undefined),
  taskId: own.taskId,
  ...(own.taskId && (!own.round || own.closed) ? { closed: true } : {}),
});

/** Saved results that are in twice. */
export const doubles = (logs: ResultLog[]) =>
  sameQuizzes(
    logs,
    logs.filter((l) => l.source === 'extension' && l.id.startsWith(`${l.bank}-`)).map((l) => ({ ...l, exam: isExam(l) })),
  ).map((h) => ({ own: h.log, quizzes: h.quizzes.map((q) => logs.find((l) => l.id === q.id)!) }));

/** Counts them once: the bank's record stays, with your set and time, and your entry goes. */
export function mergeDoubles(state: PlannerState): Pick<PlannerState, 'logs' | 'deletedLogs'> {
  const found = doubles(state.logs);
  const gone = new Set(found.map((d) => d.own.id));
  const better = new Map(found.flatMap((d) => d.quizzes.map((q) => [q.id, { ...q, ...takenFrom(d.own, q) }] as const)));
  return {
    logs: state.logs.filter((l) => !gone.has(l.id)).map((l) => better.get(l.id) ?? l),
    deletedLogs: [...new Set([...state.deletedLogs, ...gone])],
  };
}
