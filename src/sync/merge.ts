import { mergeLessonTopics, withLessonTopics } from '../domain/lessonTopics';
import type { PlannerState } from '../domain/types';

/** When a part of a copy was last changed: its own stamp, else the base of the copy. */
export function changedAt(s: PlannerState, key: string): string {
  if (!s.changed) return s.updatedAt;
  return s.changed[key] ?? s.changed['*'] ?? '';
}

const newest = (a: PlannerState, b: PlannerState, key: string) => (changedAt(a, key) >= changedAt(b, key) ? a : b);

/**
 * Merge two copies of the planner (this device and another one), part by part:
 * - each setting, each subject's status, the exams and the timetable come from the copy that changed them last;
 * - results, bank figures and deletions from both are kept; of a result changed by hand, the later change;
 * - a day's plan: a rebuilt one wins, otherwise the one fixed first, so ticked-off sets keep their plan.
 * When both copies are equally new, `a` wins.
 */
export function mergeStates(a: PlannerState, b: PlannerState): PlannerState {
  const deleted = new Set([...a.deletedLogs, ...b.deletedLogs]);
  const logs = new Map<string, PlannerState['logs'][number]>();
  // the copy changed last goes second, so its version of a result wins, unless the other one was changed by hand later
  const [first, second] = a.updatedAt >= b.updatedAt ? [b, a] : [a, b];
  for (const l of [...first.logs, ...second.logs])
    if (!deleted.has(l.id) && (l.edited ?? '') >= (logs.get(l.id)?.edited ?? '')) logs.set(l.id, l);

  const changed: Record<string, string> = {};
  const take = <T>(key: string, get: (s: PlannerState) => T): T => {
    const w = newest(a, b, key);
    // the merged copy says how old each part really is, so merging it again gives the same result
    const at = changedAt(w, key);
    if (at) changed[key] = at;
    return get(w);
  };

  const settingKeys = new Set([...Object.keys(a.settings), ...Object.keys(b.settings)]);
  const settings = { ...a.settings };
  for (const k of settingKeys) {
    const v = take(`settings.${k}`, (s) => (s.settings as unknown as Record<string, unknown>)[k]);
    if (v === undefined) delete (settings as unknown as Record<string, unknown>)[k];
    else (settings as unknown as Record<string, unknown>)[k] = v;
  }
  const subjectStatus: PlannerState['subjectStatus'] = {};
  for (const k of new Set([...Object.keys(a.subjectStatus), ...Object.keys(b.subjectStatus)]) as Set<keyof PlannerState['subjectStatus']>) {
    const v = take(`status.${k}`, (s) => s.subjectStatus[k]);
    if (v) subjectStatus[k] = v;
  }

  const plans: PlannerState['plans'] = {};
  for (const d of new Set([...Object.keys(a.plans), ...Object.keys(b.plans)])) {
    const pa = a.plans[d];
    const pb = b.plans[d];
    if (!pa || !pb) {
      plans[d] = (pa ?? pb)!;
      continue;
    }
    const key = `plan.${d}`;
    const ra = a.changed?.[key];
    const rb = b.changed?.[key];
    if (ra || rb) {
      const w = (ra ?? '') >= (rb ?? '') ? a : b;
      plans[d] = w.plans[d];
      changed[key] = (ra ?? '') >= (rb ?? '') ? ra! : rb!;
    } else plans[d] = pa.createdAt <= pb.createdAt ? pa : pb;
  }

  const stats = (k: 'atplq' | 'freetas') => {
    const out = { ...first.bankStats[k] };
    for (const [id, v] of Object.entries(second.bankStats[k])) if (!out[id] || v.updatedAt >= out[id].updatedAt) out[id] = v;
    return out;
  };
  const lastSync = { ...a.lastSync };
  for (const [k, v] of Object.entries(b.lastSync) as [keyof typeof lastSync, string][])
    if (!lastSync[k] || v > lastSync[k]!) lastSync[k] = v;

  const bases = [a, b].map((s) => (s.changed ? (s.changed['*'] ?? '') : s.updatedAt));
  changed['*'] = bases[0] <= bases[1] ? bases[0] : bases[1];

  return {
    version: 1,
    updatedAt: a.updatedAt >= b.updatedAt ? a.updatedAt : b.updatedAt,
    settings,
    subjectStatus,
    exams: take('exams', (s) => s.exams),
    // topics set for a lesson on either device stay, whichever timetable is newer
    timetable: withLessonTopics(
      take('timetable', (s) => s.timetable),
      mergeLessonTopics(a.lessonTopics, b.lessonTopics),
    ),
    logs: [...logs.values()].sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.id < y.id ? -1 : x.id > y.id ? 1 : 0)),
    bankStats: { atplq: stats('atplq'), freetas: stats('freetas') },
    plans,
    lastSync,
    deletedLogs: [...deleted].sort(),
    ...historyFrom(a, b),
    ...mergeNotes(a, b),
    ...(a.lessonTopics || b.lessonTopics ? { lessonTopics: mergeLessonTopics(a.lessonTopics, b.lessonTopics) } : {}),
    changed,
  };
}

/** Notes from both copies, the newer one of each topic (a deleted note included, so it stays deleted). */
function mergeNotes(a: PlannerState, b: PlannerState): Pick<PlannerState, 'notes'> {
  if (!a.notes && !b.notes) return {};
  const out = { ...b.notes };
  for (const [k, v] of Object.entries(a.notes ?? {})) if (!out[k] || v.at >= out[k].at) out[k] = v;
  return { notes: out };
}

/** The earlier start of each bank's quiz history: on both devices, quizzes after it are offered by id. */
function historyFrom(a: PlannerState, b: PlannerState): Pick<PlannerState, 'historyFrom'> {
  if (!a.historyFrom && !b.historyFrom) return {};
  const out = { ...b.historyFrom };
  for (const [k, v] of Object.entries(a.historyFrom ?? {}) as [keyof typeof out, string][]) if (!out[k] || v < out[k]!) out[k] = v;
  return { historyFrom: out };
}

/** Stamps for what an update changes, compared with the state before it. */
export function stampChanges(before: PlannerState, patch: Partial<PlannerState>, now = new Date().toISOString()): Record<string, string> {
  const c: Record<string, string> = { '*': before.updatedAt, ...before.changed };
  if (patch.settings && patch.settings !== before.settings) {
    const o = before.settings as unknown as Record<string, unknown>;
    const n = patch.settings as unknown as Record<string, unknown>;
    for (const k of new Set([...Object.keys(o), ...Object.keys(n)]))
      if (JSON.stringify(o[k]) !== JSON.stringify(n[k])) c[`settings.${k}`] = now;
  }
  if (patch.subjectStatus && patch.subjectStatus !== before.subjectStatus) {
    const o = before.subjectStatus as Record<string, unknown>;
    const n = patch.subjectStatus as Record<string, unknown>;
    for (const k of new Set([...Object.keys(o), ...Object.keys(n)])) if (o[k] !== n[k]) c[`status.${k}`] = now;
  }
  if (patch.exams && JSON.stringify(patch.exams) !== JSON.stringify(before.exams)) c.exams = now;
  if (patch.timetable && JSON.stringify(patch.timetable) !== JSON.stringify(before.timetable)) c.timetable = now;
  return c;
}

/** The same data gives the same text, whatever the order of keys: to tell whether two copies differ. */
export function sameData(a: PlannerState, b: PlannerState): boolean {
  return stable(a) === stable(b);
}

function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object')
    return `{${Object.keys(v)
      .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  return JSON.stringify(v);
}
