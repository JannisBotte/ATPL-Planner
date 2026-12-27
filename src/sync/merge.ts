import { mergeLessonTopics, withLessonTopics } from '../domain/lessonTopics';
import type { PlannerState } from '../domain/types';

/** When a part of a copy was last changed: its own stamp, else the base of the copy. */
export function changedAt(s: PlannerState, key: string): string {
  if (!s.changed) return s.updatedAt;
  return s.changed[key] ?? s.changed['*'] ?? '';
}

const newest = (a: PlannerState, b: PlannerState, key: string) => (changedAt(a, key) >= changedAt(b, key) ? a : b);

/**
 * Parts that hold many entries of their own (a topic ticked, a day off, an exam): each entry goes by its own stamp, so
 * a topic ticked on the iPad and another one on the laptop both stay. How to read and write each as entries.
 */
type Shape = 'record' | 'nested' | 'list' | 'byId';
const FINE: Record<string, Shape> = {
  'settings.taughtTopics': 'record',
  'settings.notTaught': 'record',
  'settings.dayMinutes': 'record',
  'settings.focusDays': 'record',
  'settings.lessonMap': 'record',
  'settings.atplqSubjectTotals': 'record',
  'settings.dayProfiles': 'record',
  'settings.learn': 'record',
  'settings.motivation': 'record',
  'settings.flights': 'record',
  'settings.missions': 'record',
  'settings.ready': 'record',
  'settings.questionTotals': 'nested',
  'settings.questionTotalsFrom': 'nested',
  'settings.questionTotalsDeclined': 'nested',
  'settings.restDays': 'list',
  'settings.asked': 'list',
  exams: 'byId',
};
type Rec = Record<string, unknown>;

function entriesOf(shape: Shape, v: unknown): Map<string, unknown> {
  if (!v) return new Map();
  if (shape === 'list') return new Map((v as string[]).map((x) => [x, true]));
  if (shape === 'byId') return new Map((v as { id: string }[]).map((x) => [x.id, x]));
  if (shape === 'record') return new Map(Object.entries(v as Rec));
  return new Map(
    Object.entries(v as Record<string, Rec>).flatMap(([k, r]) => Object.entries(r ?? {}).map(([id, x]) => [`${k}|${id}`, x] as const)),
  );
}

function fromEntries(shape: Shape, es: [string, unknown][]): unknown {
  if (shape === 'list') return es.map(([k]) => k);
  if (shape === 'byId') return es.map(([, v]) => v);
  if (shape === 'record') return Object.fromEntries(es);
  const out: Record<string, Rec> = {};
  for (const [k, v] of es) {
    const [group, id] = k.split('|');
    (out[group] ??= {})[id] = v;
  }
  return out;
}

/** When the entries of a part were changed in a copy: `base` for those without a stamp of their own. */
function entryStamps(s: PlannerState, key: string): { base: string; own: Map<string, string> } {
  const whole = changedAt(s, key);
  const base = s.changed?.[`${key}.*`];
  if (base === undefined) return { base: whole, own: new Map() };
  const own = new Map(
    Object.entries(s.changed!)
      .filter(([k]) => k.startsWith(`${key}.`) && k !== `${key}.*`)
      .map(([k, at]) => [k.slice(key.length + 1), at]),
  );
  // changed since by a version that stamps only the whole part: then all of it is as new as that
  return [base, ...own.values()].some((at) => at >= whole) ? { base, own } : { base: whole, own: new Map() };
}

/** One such part of both copies, entry by entry; its stamps go into `changed`. */
function mergeEntries(
  a: PlannerState,
  b: PlannerState,
  key: string,
  get: (s: PlannerState) => unknown,
  changed: Record<string, string>,
): unknown {
  const shape = FINE[key];
  const [va, vb] = [get(a), get(b)];
  const [ea, eb] = [entriesOf(shape, va), entriesOf(shape, vb)];
  const [sa, sb] = [entryStamps(a, key), entryStamps(b, key)];
  const base = sa.base <= sb.base ? sa.base : sb.base;
  const kept = new Map<string, unknown>();
  // the order of the copy changed last, then what only the other one has
  const [x, y] = changedAt(a, key) >= changedAt(b, key) ? [ea, eb] : [eb, ea];
  for (const id of new Set([...x.keys(), ...y.keys(), ...sa.own.keys(), ...sb.own.keys()])) {
    const [ta, tb] = [sa.own.get(id) ?? sa.base, sb.own.get(id) ?? sb.base];
    // equally old: the copy that has the entry
    const w = ta === tb ? (ea.has(id) ? ea : eb) : ta > tb ? ea : eb;
    if (w.has(id)) kept.set(id, w.get(id));
    const at = ta >= tb ? ta : tb;
    if (at > base) changed[`${key}.${id}`] = at;
  }
  const whole = changedAt(newest(a, b, key), key);
  if (whole) changed[key] = whole;
  changed[`${key}.*`] = base;
  return va === undefined && vb === undefined ? undefined : fromEntries(shape, [...kept]);
}

/**
 * Merge two copies of the planner (this device and another one), part by part:
 * - each setting, each subject's status and the timetable come from the copy that changed them last; exams, topics
 *   ticked, days off and question counts go entry by entry (FINE);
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
    // stamped entry by entry in at least one copy
    if (FINE[key] && [a, b].some((s) => s.changed?.[`${key}.*`] !== undefined)) return mergeEntries(a, b, key, get, changed) as T;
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
  const fine = (key: string, o: unknown, n: unknown) => {
    const [eo, en] = [entriesOf(FINE[key], o), entriesOf(FINE[key], n)];
    const { base, own } = entryStamps(before, key);
    for (const k of Object.keys(c)) if (k.startsWith(`${key}.`)) delete c[k];
    for (const [id, at] of own) c[`${key}.${id}`] = at;
    c[`${key}.*`] = base;
    for (const id of new Set([...eo.keys(), ...en.keys()]))
      if (JSON.stringify(eo.get(id)) !== JSON.stringify(en.get(id))) c[`${key}.${id}`] = now;
  };
  if (patch.settings && patch.settings !== before.settings) {
    const o = before.settings as unknown as Record<string, unknown>;
    const n = patch.settings as unknown as Record<string, unknown>;
    for (const k of new Set([...Object.keys(o), ...Object.keys(n)]))
      if (JSON.stringify(o[k]) !== JSON.stringify(n[k])) {
        if (FINE[`settings.${k}`]) fine(`settings.${k}`, o[k], n[k]);
        c[`settings.${k}`] = now;
      }
  }
  if (patch.subjectStatus && patch.subjectStatus !== before.subjectStatus) {
    const o = before.subjectStatus as Record<string, unknown>;
    const n = patch.subjectStatus as Record<string, unknown>;
    for (const k of new Set([...Object.keys(o), ...Object.keys(n)])) if (o[k] !== n[k]) c[`status.${k}`] = now;
  }
  if (patch.exams && JSON.stringify(patch.exams) !== JSON.stringify(before.exams)) {
    fine('exams', before.exams, patch.exams);
    c.exams = now;
  }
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
