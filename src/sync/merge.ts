import type { PlannerState } from '../domain/types';

/**
 * Merge two copies of the planner (this device and another one):
 * results and fixed plans from both are kept, everything else comes from the copy changed last.
 */
export function mergeStates(a: PlannerState, b: PlannerState): PlannerState {
  const [newer, older] = a.updatedAt >= b.updatedAt ? [a, b] : [b, a];
  const deleted = new Set([...a.deletedLogs, ...b.deletedLogs]);
  const logs = new Map<string, PlannerState['logs'][number]>();
  for (const l of [...older.logs, ...newer.logs]) if (!deleted.has(l.id)) logs.set(l.id, l);
  const plans = { ...older.plans };
  for (const [d, p] of Object.entries(newer.plans)) if (!plans[d] || p.createdAt >= plans[d].createdAt) plans[d] = p;
  const stats = (k: 'atplq' | 'freetas') => {
    const out = { ...older.bankStats[k] };
    for (const [id, v] of Object.entries(newer.bankStats[k])) if (!out[id] || v.updatedAt >= out[id].updatedAt) out[id] = v;
    return out;
  };
  return {
    ...newer,
    logs: [...logs.values()].sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0)),
    plans,
    bankStats: { atplq: stats('atplq'), freetas: stats('freetas') },
    deletedLogs: [...deleted],
    ...historyFrom(a, b),
  };
}

/** The earlier start of each bank's quiz history: on both devices, quizzes after it are offered by id. */
function historyFrom(a: PlannerState, b: PlannerState): Pick<PlannerState, 'historyFrom'> {
  if (!a.historyFrom && !b.historyFrom) return {};
  const out = { ...b.historyFrom };
  for (const [k, v] of Object.entries(a.historyFrom ?? {}) as [keyof typeof out, string][]) if (!out[k] || v < out[k]!) out[k] = v;
  return { historyFrom: out };
}
