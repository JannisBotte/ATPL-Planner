/**
 * Merges data from the browser extension into the planner state, in two steps:
 * `proposeSync` works out what is new since the last accepted read (answers per topic, their score,
 * which of today's sets they belong to, new exams and lessons), and `acceptSync` takes over what the
 * user confirmed. Bank figures always move on, so answers you chose not to add are not offered again.
 */
import { uid } from '../domain/id';
import { subtopicById, topicById } from '../domain/syllabus';
import type { Bank, BankStat, Exam, ISODate, Mode, PlannerState, ResultLog, SubjectCode, Task, TimetableEntry } from '../domain/types';
import { planDay } from '../engine/planner';
import { isSyncPayload, type StatRow, type SyncPayload } from '../shared/schema';

export interface ProposalRow {
  /** `bank:id` */
  key: string;
  bank: Bank;
  subject: SubjectCode;
  /** Topic or subtopic id. */
  id: string;
  topic: string;
  answered: number;
  /** Score of the new answers, if the bank shows percentages. */
  pct?: number;
  /** One of today's sets these answers belong to, if any. */
  taskId?: string;
  /** Mode the answers count as when they belong to no set. */
  extraMode: Mode;
  at: string;
}

export interface Proposal {
  date: ISODate;
  /** New answers since the last accepted read. */
  rows: ProposalRow[];
  /** Banks read for the first time: figures so far, no answers to log. */
  baseline: { bank: Bank; topics: number; seen: number }[];
  exams: Exam[];
  timetable: (TimetableEntry & { source: Bank })[];
  /** Today's sets the rows can be counted as. */
  tasks: Task[];
  /** Only figures changed (e.g. a bank's totals): nothing to ask. */
  quiet: boolean;
  payloads: SyncPayload[];
}

export interface Choice {
  /** Rows to add as results, by key, with the set they count as (null: extra practice). */
  rows: Record<string, { taskId: string | null }>;
  exams: boolean;
  timetable: boolean;
  /** Banks read for the first time whose figures are not taken over yet. */
  skipBanks?: Bank[];
}

const refOf = (row: StatRow) => {
  const ref = subtopicById(row.id) ?? topicById(row.id);
  return ref && ref.subject.code === row.subject ? ref : undefined;
};
const topicOfId = (id: string) => id.split('-').slice(0, 2).join('-');

/** Score of the answers between two reads: change in correct answers over change in answered. */
function newScore(prev: BankStat, row: StatRow, answered: number): number | undefined {
  if (row.correctPct == null || prev.correctPct == null || answered <= 0) return undefined;
  const before = (prev.correctPct / 100) * prev.seen;
  const after = (row.correctPct / 100) * row.seen;
  return Math.round(Math.max(0, Math.min(100, ((after - before) / answered) * 100)));
}

function matchTask(tasks: Task[], bank: Bank, subject: SubjectCode, id: string, done: Set<string>): Task | undefined {
  const topic = topicOfId(id);
  const fits = tasks.filter(
    (t) =>
      t.bank === bank &&
      t.subject === subject &&
      t.mode !== 'preview' &&
      !done.has(t.id) &&
      (t.topics.includes(topic) || t.subtopics?.includes(id) || (t.topics.length === 0 && !t.subtopics?.length)),
  );
  // a set on exactly this subtopic first, then one on its topic, then a subject-wide set
  return fits.find((t) => t.subtopics?.includes(id)) ?? fits.find((t) => t.topics.includes(topic)) ?? fits[0];
}

export function proposeSync(state: PlannerState, payloads: SyncPayload[], date: ISODate): Proposal | null {
  const valid = payloads.filter(isSyncPayload);
  if (!valid.length) return null;
  const plan = state.plans[date] ?? (date >= state.settings.planStart ? planDay(date, state) : undefined);
  const tasks = plan?.tasks ?? [];
  const done = new Set(state.logs.filter((l) => l.date === date && l.taskId).map((l) => l.taskId!));

  const rows: ProposalRow[] = [];
  const baseline: Proposal['baseline'] = [];
  let changed = false;
  for (const p of valid) {
    const stats = state.bankStats[p.source];
    const first = Object.keys(stats).length === 0;
    let seenSoFar = 0;
    let topics = 0;
    const bankRows: ProposalRow[] = [];
    for (const row of p.stats ?? []) {
      const ref = refOf(row);
      if (!ref) continue;
      const prev = stats[row.id];
      if (prev && prev.updatedAt >= p.capturedAt) continue;
      if (!prev || prev.seen !== row.seen || prev.total !== row.total || prev.correctPct !== row.correctPct) changed = true;
      topics++;
      seenSoFar += 'subtopic' in ref ? row.seen : 0;
      if (first || !prev) continue;
      const answered = row.seen - prev.seen;
      if (answered <= 0) continue;
      bankRows.push({
        key: `${p.source}:${row.id}`,
        bank: p.source,
        subject: row.subject,
        id: row.id,
        topic: ref.topic.id,
        answered,
        pct: newScore(prev, row, answered),
        taskId: matchTask(tasks, p.source, row.subject, row.id, done)?.id,
        extraMode: row.seen < row.total ? 'unseen' : 'mixed',
        at: p.capturedAt,
      });
    }
    // a topic row next to its own subtopic rows would count the same answers twice
    const withSubs = new Set(bankRows.filter((r) => r.id !== r.topic).map((r) => r.topic));
    rows.push(...bankRows.filter((r) => r.id !== r.topic || !withSubs.has(r.id)));
    if (first && topics) {
      if (!seenSoFar) seenSoFar = (p.stats ?? []).filter((r) => refOf(r) && topicById(r.id)).reduce((a, r) => a + r.seen, 0);
      baseline.push({ bank: p.source, topics, seen: seenSoFar });
    }
  }

  const exams = valid
    .flatMap((p) => p.exams ?? [])
    .filter((e) => !state.exams.some((x) => x.id === e.id && x.date === e.date && x.name === e.name));
  const timetable = valid
    .flatMap((p) => (p.timetable ?? []).map((e) => ({ ...e, source: p.source })))
    .filter((e) => !state.timetable.some((x) => x.id === e.id && x.date === e.date && x.subject === e.subject));

  const quiet = !rows.length && !baseline.length && !exams.length && !timetable.length;
  if (quiet && !changed) return null;
  return { date, rows, baseline, exams, timetable, tasks: tasks.filter((t) => t.mode !== 'preview'), quiet, payloads: valid };
}

/** Everything as suggested: every row with its matched set, exams and lessons. */
export function acceptAll(p: Proposal): Choice {
  return { rows: Object.fromEntries(p.rows.map((r) => [r.key, { taskId: r.taskId ?? null }])), exams: true, timetable: true };
}

export function acceptSync(state: PlannerState, proposal: Proposal, choice: Choice): PlannerState {
  const bankStats = { ...state.bankStats };
  const lastSync = { ...state.lastSync };
  for (const p of proposal.payloads) {
    if (choice.skipBanks?.includes(p.source)) continue;
    const stats = { ...bankStats[p.source] };
    for (const row of p.stats ?? []) {
      if (!refOf(row)) continue;
      const prev = stats[row.id];
      if (prev && prev.updatedAt >= p.capturedAt) continue;
      stats[row.id] = { total: row.total, seen: row.seen, correctPct: row.correctPct, wrongOpen: row.wrongOpen, updatedAt: p.capturedAt };
    }
    bankStats[p.source] = stats;
    if (!lastSync[p.source] || lastSync[p.source]! < p.capturedAt) lastSync[p.source] = p.capturedAt;
  }

  // chosen rows become results: one per set, otherwise one per bank and topic
  const groups = new Map<string, ProposalRow[]>();
  for (const r of proposal.rows) {
    const c = choice.rows[r.key];
    if (!c) continue;
    const task = c.taskId ? proposal.tasks.find((t) => t.id === c.taskId) : undefined;
    const k = task ? `task:${task.id}` : `extra:${r.bank}:${r.topic}`;
    groups.set(k, [...(groups.get(k) ?? []), { ...r, taskId: task?.id }]);
  }
  const logs: ResultLog[] = [];
  const replaced = new Set<string>();
  for (const g of groups.values()) {
    const task = g[0].taskId ? proposal.tasks.find((t) => t.id === g[0].taskId) : undefined;
    const questions = g.reduce((a, r) => a + r.answered, 0);
    const scored = g.filter((r) => r.pct != null);
    const n = scored.reduce((a, r) => a + r.answered, 0);
    const pct = n ? Math.round(scored.reduce((a, r) => a + r.pct! * r.answered, 0) / n) : undefined;
    const subs = [...new Set(g.filter((r) => r.id !== r.topic).map((r) => r.id))];
    if (task) replaced.add(task.id);
    logs.push({
      id: uid('x'),
      date: proposal.date,
      at: g.map((r) => r.at).sort()[g.length - 1],
      bank: g[0].bank,
      subject: g[0].subject,
      topics: [...new Set(g.map((r) => r.topic))],
      subtopics: subs.length ? subs : undefined,
      mode: task?.mode ?? g[0].extraMode,
      questions,
      pct,
      taskId: task?.id,
      source: 'extension',
    });
  }

  const exams =
    choice.exams && proposal.exams.length
      ? [...state.exams.filter((e) => !proposal.exams.some((x) => x.id === e.id)), ...proposal.exams]
      : state.exams;
  let timetable = state.timetable;
  if (choice.timetable && proposal.timetable.length) {
    const days = new Set(proposal.timetable.map((e) => `${e.source}:${e.date}`));
    timetable = [...timetable.filter((e) => !days.has(`${e.source}:${e.date}`)), ...proposal.timetable];
  }
  return {
    ...state,
    bankStats,
    lastSync,
    logs: [...state.logs.filter((l) => !(l.date === proposal.date && l.taskId && replaced.has(l.taskId))), ...logs],
    exams,
    timetable,
  };
}

/** Takes over everything at once (no question asked). */
export function applySync(state: PlannerState, payload: SyncPayload, date: ISODate): PlannerState {
  const p = proposeSync(state, [payload], date);
  return p ? acceptSync(state, p, acceptAll(p)) : state;
}

export type { StatRow };
