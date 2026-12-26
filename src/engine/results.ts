/** Saving, taking back and bringing back results, so that a sync with another device agrees. Pure. */
import type { PlannerState, ResultLog } from '../domain/types';

type Results = Pick<PlannerState, 'logs' | 'deletedLogs'>;

const mark = (s: Results, ids: string[]) => [...new Set([...s.deletedLogs, ...ids])];

/** Results the new one takes the place of: those of the same set on that day. A round of a long set comes on top of them. */
export const replacedBy = (logs: ResultLog[], l: Pick<ResultLog, 'taskId' | 'date' | 'round'>) =>
  l.taskId && !l.round ? logs.filter((x) => x.taskId === l.taskId && x.date === l.date) : [];

/** Saves a result; the ones it replaces count as deleted, or a sync would bring them back next to it. */
export function saveResult(s: Results, l: ResultLog): Results {
  const gone = replacedBy(s.logs, l).map((x) => x.id);
  return { logs: [...s.logs.filter((x) => !gone.includes(x.id)), l], deletedLogs: gone.length ? mark(s, gone) : s.deletedLogs };
}

/**
 * Saves results entered in the form. A new one takes the place of the earlier results of its set. A change only takes the
 * place of the result changed: the set's other results stay, e.g. test 2 of a review when test 1 gets its scores per
 * subtopic. It keeps its id and origin, so a sync or the extension does not bring the old one back.
 */
export function saveEntered(
  s: Results,
  logs: ResultLog[],
  opts: { replaceId?: string; replaceTask?: { taskId: string; date: string }; now?: string } = {},
): Results {
  const old = opts.replaceId ? s.logs.find((x) => x.id === opts.replaceId) : undefined;
  const drop = (x: ResultLog) =>
    old ? x.id === old.id : !!opts.replaceTask && x.taskId === opts.replaceTask.taskId && x.date === opts.replaceTask.date;
  const keep = old && logs.length === 1;
  const added = keep
    ? [
        {
          ...logs[0],
          id: old.id,
          source: old.source,
          ...(opts.now ? { edited: opts.now } : {}),
          ...(old.round ? { round: true } : {}),
          ...(old.closed ? { closed: true } : {}),
        },
      ]
    : logs;
  const gone = s.logs.filter((x) => drop(x) && !(keep && x.id === old.id)).map((x) => x.id);
  return { logs: [...s.logs.filter((x) => !drop(x)), ...added], deletedLogs: gone.length ? mark(s, gone) : s.deletedLogs };
}

/** Takes results out. */
export const dropResults = (s: Results, ids: string[]): Results => ({
  logs: s.logs.filter((x) => !ids.includes(x.id)),
  deletedLogs: mark(s, ids),
});

/**
 * Brings deleted results back. Their old ids stay deleted (another device may know of that already), so they return
 * under new ones. The start of an id is kept: it tells which bank's quiz a result was.
 */
export function restoreResults(s: Results, back: ResultLog[]): Results {
  const used = new Set([...s.logs.map((l) => l.id), ...s.deletedLogs]);
  const fresh = (id: string) => {
    const base = id.replace(/~\d+$/, '');
    let n = 1;
    while (used.has(`${base}~${n}`)) n++;
    used.add(`${base}~${n}`);
    return `${base}~${n}`;
  };
  return { ...s, logs: [...s.logs, ...back.map((l) => (used.has(l.id) ? { ...l, id: fresh(l.id) } : l))] };
}
