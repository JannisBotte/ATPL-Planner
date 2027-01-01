/**
 * Merges data from the browser extension into the planner state, in two steps:
 * `proposeSync` works out what is new since the last accepted read (answers per topic, their score,
 * which of today's sets they belong to, new exams and lessons), and `acceptSync` takes over what the
 * user confirmed. Bank figures always move on, so answers you chose not to add are not offered again.
 *
 * When a bank's own quiz history can be read (FreeTAS), each quiz finished since the history was first
 * used is offered once (by id, also when it arrives late from another device), on the day and at the
 * time it was taken; a quiz left out is not offered again. The changes in the figures are
 * not used for answers (they would count the same answers twice). Otherwise the answers are the change
 * in the figures, dated when they were read.
 */
import { bigRead, plausibleAttempt, plausibleRead } from './checkResults';
import { bankTotalChanges, takeTotals, type BankCount, type TotalChange } from './bankTotals';
import { dayOf } from '../domain/dates';
import { uid } from '../domain/id';
import { SUBJECT, subtopicById, topicById } from '../domain/syllabus';
import type {
  Bank,
  BankStat,
  Exam,
  ISODate,
  Mode,
  PlannerState,
  ResultLog,
  ResultPart,
  SubjectCode,
  Task,
  TimetableEntry,
} from '../domain/types';
import { planDay } from '../engine/planner';
import { testsFor } from '../engine/setDone';
import { sameQuizzes, takenFrom } from './doubles';
import { openExtras } from '../engine/extra';
import { doneIds } from '../engine/setDone';
import { isSyncPayload, type Attempt, type StatRow, type SyncPayload } from '../shared/schema';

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
  /** When the answers were given (a quiz from the bank's history) or read. */
  at: string;
  /** The day they belong to. */
  date: ISODate;
  /** A quiz from the bank's history: its id, so it is added only once, and its name. */
  attempt?: {
    id: string;
    name?: string;
    minutes?: number;
    topics: string[];
    subtopics?: string[];
    correct?: number;
    skipped?: number;
    /** A test over your bookmarks. */
    marked?: boolean;
    parts?: ResultPart[];
  };
  /** A result you entered by hand for the same quiz: the quiz takes its place, so nothing counts twice. */
  same?: { id: string; questions: number; pct?: number };
  /** Many answers between two reads: a long session or a wrong read, so not ticked unless you tick it. */
  big?: boolean;
}

export interface Proposal {
  date: ISODate;
  /** New answers since the last accepted read. */
  rows: ProposalRow[];
  /** Banks read for the first time: figures so far, no answers to log. */
  baseline: { bank: Bank; topics: number; seen: number }[];
  exams: Exam[];
  timetable: (TimetableEntry & { source: Bank })[];
  /** Sets of the days the rows belong to that they can be counted as. */
  tasks: (Task & { date: ISODate })[];
  /** Question counts FreeTAS shows that differ from yours, to take over. */
  totals: TotalChange[];
  /** Only figures changed (e.g. a bank's totals): nothing to ask. */
  quiet: boolean;
  /**
   * Results already added from a quiz that a fuller record of the same quiz now corrects (e.g. the test's
   * report after its line on the dashboard, or with its subtopics). Taken over without asking.
   */
  updates?: ResultLog[];
  payloads: SyncPayload[];
}

export interface Choice {
  /** Rows to add as results, by key, with the set they count as (null: extra practice). */
  rows: Record<string, { taskId: string | null; /** Takes the place of your own entry (see ProposalRow.same). */ same?: boolean }>;
  exams: boolean;
  timetable: boolean;
  /** Banks read for the first time whose figures are not taken over yet. */
  skipBanks?: Bank[];
  /** Ids of the question counts to take over from FreeTAS. */
  totals?: string[];
}

const refOf = (row: StatRow) => {
  const ref = subtopicById(row.id) ?? topicById(row.id);
  return ref && ref.subject.code === row.subject ? ref : undefined;
};
const topicOfId = (id: string) => id.split('-').slice(0, 2).join('-');
const whole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;

/** A quiz's answers per topic or subtopic that belong to its subject and add up. */
function partsOf(a: Attempt): ResultPart[] | undefined {
  const ok = (Array.isArray(a.parts) ? a.parts : []).filter(
    (p) =>
      p &&
      typeof p.id === 'string' &&
      (subtopicById(p.id) ?? topicById(p.id))?.subject.code === a.subject &&
      whole(p.questions) &&
      p.questions > 0 &&
      whole(p.correct) &&
      p.correct <= p.questions,
  );
  return ok.length ? ok.map((p) => ({ id: p.id, questions: p.questions, correct: p.correct })).slice(0, 60) : undefined;
}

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

const KIND_MODE: Record<NonNullable<Attempt['kind']>, Mode> = {
  practice: 'mixed',
  review: 'review',
  wrong: 'wrong',
  exam: 'mock',
  preview: 'preview',
};

/**
 * A set of that day for a quiz: same bank and subject, sharing a topic, or any one when the quiz names none.
 * A set not done yet takes it (see setDone): a set done as two tests (wrong answers, then new ones) its
 * second test too. `tests` counts each set's finished tests (read before or in this read), so a set gets
 * no more tests than it has; a test stopped early leaves room for one more.
 */
function matchAttempt(tasks: Task[], bank: Bank, a: Attempt, done: Set<string>, tests: Map<string, number>): Task | undefined {
  const open = (t: Task) => !done.has(t.id) && (a.marked || (tests.get(t.id) ?? 0) < testsFor(t));
  const fits = tasks.filter((t) => t.bank === bank && t.subject === a.subject && t.mode !== 'preview' && open(t));
  const topics = a.topics ?? [];
  if (a.marked) return fits.find((t) => ['review', 'afterLesson', 'wrong'].includes(t.mode) && t.topics.some((x) => topics.includes(x)));
  const shares = (t: Task) => t.topics.some((x) => topics.includes(x)) || !!t.subtopics?.some((x) => a.subtopics?.includes(x));
  if (a.kind === 'exam') return fits.find((t) => t.mode === 'mock' || t.mode === 'last100');
  return fits.find(shares) ?? fits.find((t) => !t.topics.length && !t.subtopics?.length) ?? (topics.length ? undefined : fits[0]);
}

const isSub = (id: string) => id.split('-').length === 3;

/**
 * A result added from a quiz, corrected by a fuller record of the same quiz: its answers, score and what was
 * left, and its subtopics when the record has them and the result does not. The set it counts as, its day
 * and mode stay, and so do figures you changed by hand. Undefined when nothing changes (or the result is not the extension's).
 */
function upgraded(log: ResultLog | undefined, a: Attempt): ResultLog | undefined {
  if (!log || log.source !== 'extension' || !plausibleAttempt(a)) return undefined;
  const correct = whole(a.correct) && a.correct <= a.questions ? a.correct : undefined;
  const skipped = whole(a.skipped) && a.skipped > 0 ? a.skipped : undefined;
  const parts = partsOf(a);
  const moreSubs = !!parts?.some((x) => isSub(x.id)) && !log.parts?.some((x) => isSub(x.id));
  // a dashboard line (partial) never corrects a result's figures, it may only bring its subtopics
  if (a.partial && !(moreSubs && a.questions === log.questions)) return undefined;
  // nor does the bank take back what you corrected by hand; its subtopics still come where the figures agree
  if (log.edited && !(moreSubs && a.questions === log.questions && (correct == null || correct === log.correct))) return undefined;
  if (log.questions === a.questions && (correct == null || log.correct === correct) && log.skipped === skipped && !moreSubs)
    return undefined;
  const subs = (a.subtopics ?? []).filter((t) => subtopicById(t)?.subject.code === a.subject);
  return {
    ...log,
    questions: a.questions,
    correct: correct ?? (log.questions === a.questions ? log.correct : undefined),
    skipped,
    pct: correct != null ? Math.round((correct / a.questions) * 100) : log.questions === a.questions ? log.pct : undefined,
    ...(parts && (moreSubs || !log.parts?.some((x) => isSub(x.id))) ? { parts } : {}),
    ...(subs.length ? { subtopics: subs } : {}),
    minutes: log.edited ? (log.minutes ?? a.minutes) : (a.minutes ?? log.minutes),
  };
}

/** Marks the quizzes you already entered by hand, so they take the place of your entry. */
function markSame(rows: ProposalRow[], logs: ResultLog[]) {
  const quizzes = rows
    .filter((r) => r.attempt && !r.big)
    .map((row) => ({ ...row, row, topics: row.attempt!.topics, questions: row.answered, exam: row.extraMode === 'mock' }));
  for (const h of sameQuizzes(logs, quizzes))
    for (const { row } of h.quizzes) {
      row.same = { id: h.log.id, questions: h.log.questions, pct: h.log.pct };
      delete row.taskId;
    }
}

/** Log id for a bank quiz: the same quiz read on another device or again later gives the same id. */
export const attemptLogId = (bank: Bank, id: string) => `${bank}-${id}`.replace(/[^A-Za-z0-9:_-]/g, '_').slice(0, 120);

export function proposeSync(state: PlannerState, payloads: SyncPayload[], date: ISODate): Proposal | null {
  const valid = payloads.filter(isSyncPayload);
  if (!valid.length) return null;
  // the sets of a day: as fixed that morning, or planned now for today
  const planCache = new Map<ISODate, Task[]>();
  const tasksOf = (d: ISODate) => {
    if (!planCache.has(d)) {
      const plan = state.plans[d] ?? (d === date && d >= state.settings.planStart ? planDay(d, state) : undefined);
      planCache.set(d, plan?.tasks ?? []);
    }
    return planCache.get(d)!;
  };
  // today's sets under "Want to keep going?", worked out only when a test fits none of the plan's
  let extras: Task[] | undefined;
  const extrasOf = (d: ISODate) => (d === date ? (extras ??= openExtras(state, d, tasksOf(d))) : []);
  const doneCache = new Map<ISODate, Set<string>>();
  const doneOf = (d: ISODate) => {
    if (!doneCache.has(d)) doneCache.set(d, doneIds(state.logs, d, tasksOf(d)));
    return doneCache.get(d)!;
  };
  // finished tests from the bank's history counted as each set so far, by day
  const testsCache = new Map<ISODate, Map<string, number>>();
  const testsOf = (d: ISODate) => {
    if (!testsCache.has(d)) {
      const m = new Map<string, number>();
      for (const l of state.logs)
        if (l.date === d && l.taskId && l.source === 'extension' && !l.skipped && !l.marked) m.set(l.taskId, (m.get(l.taskId) ?? 0) + 1);
      testsCache.set(d, m);
    }
    return testsCache.get(d)!;
  };
  const known = new Set([...state.logs.map((l) => l.id), ...state.deletedLogs]);
  const days = new Set<ISODate>([date]);

  const rows: ProposalRow[] = [];
  const updates = new Map<string, ResultLog>();
  const baseline: Proposal['baseline'] = [];
  let changed = false;
  for (const p of valid) {
    const stats = state.bankStats[p.source];
    const first = Object.keys(stats).length === 0;
    const readOn = dayOf(p.capturedAt);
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
      if (!plausibleRead(answered, newScore(prev, row, answered))) continue;
      bankRows.push({
        key: `${p.source}:${row.id}`,
        bank: p.source,
        subject: row.subject,
        id: row.id,
        topic: ref.topic.id,
        answered,
        pct: newScore(prev, row, answered),
        taskId: (
          matchTask(tasksOf(readOn), p.source, row.subject, row.id, doneOf(readOn)) ??
          matchTask(extrasOf(readOn), p.source, row.subject, row.id, new Set())
        )?.id,
        extraMode: row.seen < row.total ? 'unseen' : 'mixed',
        at: p.capturedAt,
        date: readOn,
        big: bigRead(answered) || undefined,
      });
    }
    // the bank's own history, when there is one, says better what was done and when
    if (p.attempts) {
      // the first read of a history only sets the starting point: earlier quizzes are already counted
      const since = state.historyFrom?.[p.source] ?? state.lastSync[p.source];
      if (!state.historyFrom?.[p.source]) changed = true;
      const limit = new Date(Date.parse(p.capturedAt) + 36e5).toISOString();
      for (const a of p.attempts) {
        if (!since || !SUBJECT[a.subject] || a.at <= since || a.at > limit || a.kind === 'preview') continue;
        // clearly wrong readings are not offered at all
        if (!plausibleAttempt(a)) continue;
        const logId = attemptLogId(p.source, a.id);
        if (known.has(logId)) {
          const fuller = upgraded(
            state.logs.find((l) => l.id === logId),
            a,
          );
          if (fuller) {
            updates.set(logId, fuller);
            changed = true;
          }
          continue;
        }
        changed = true;
        const day = dayOf(a.at);
        days.add(day);
        const topics = (a.topics ?? []).filter((t) => topicById(t)?.subject.code === a.subject);
        const subtopics = (a.subtopics ?? []).filter((t) => subtopicById(t)?.subject.code === a.subject);
        const quiz = { ...a, topics, subtopics };
        const task =
          matchAttempt(tasksOf(day), p.source, quiz, doneOf(day), testsOf(day)) ??
          (topics.length ? matchAttempt(extrasOf(day), p.source, quiz, new Set(), testsOf(day)) : undefined);
        if (task && !a.marked && !(whole(a.skipped) && a.skipped > 0)) testsOf(day).set(task.id, (testsOf(day).get(task.id) ?? 0) + 1);
        rows.push({
          key: `${p.source}:a:${a.id}`,
          bank: p.source,
          subject: a.subject,
          id: subtopics.length === 1 ? subtopics[0] : topics.length === 1 ? topics[0] : '',
          topic: topics[0] ?? '',
          answered: a.questions,
          pct: a.correct != null ? Math.round((a.correct / a.questions) * 100) : undefined,
          taskId: task?.id,
          extraMode: KIND_MODE[a.kind ?? 'practice'],
          at: a.at,
          date: day,
          attempt: {
            id: logId,
            name: a.name,
            minutes: a.minutes,
            marked: a.marked === true || undefined,
            topics,
            subtopics: subtopics.length ? subtopics : undefined,
            correct: whole(a.correct) && a.correct <= a.questions ? a.correct : undefined,
            skipped: whole(a.skipped) && a.skipped > 0 ? a.skipped : undefined,
            parts: partsOf(a),
          },
        });
      }
    } else {
      if (bankRows.length) days.add(readOn);
      // a topic row next to its own subtopic rows would count the same answers twice
      const withSubs = new Set(bankRows.filter((r) => r.id !== r.topic).map((r) => r.topic));
      rows.push(...bankRows.filter((r) => r.id !== r.topic || !withSubs.has(r.id)));
    }
    if (first && topics) {
      if (!seenSoFar) seenSoFar = (p.stats ?? []).filter((r) => refOf(r) && topicById(r.id)).reduce((a, r) => a + r.seen, 0);
      baseline.push({ bank: p.source, topics, seen: seenSoFar });
    }
  }

  markSame(rows, state.logs);

  const exams = valid
    .flatMap((p) => p.exams ?? [])
    .filter((e) => !state.exams.some((x) => x.id === e.id && x.date === e.date && x.name === e.name));
  const timetable = valid
    .flatMap((p) => (p.timetable ?? []).map((e) => ({ ...e, source: p.source })))
    .filter((e) => !state.timetable.some((x) => x.id === e.id && x.date === e.date && x.subject === e.subject));

  // FreeTAS counts every question it keeps: its counts, newest read wins, to take over once you confirm
  const ftRows = new Map<string, BankCount>();
  for (const p of valid.filter((x) => x.source === 'freetas').sort((a, b) => (a.capturedAt < b.capturedAt ? -1 : 1)))
    for (const r of p.stats ?? []) ftRows.set(r.id, r);
  const totals = bankTotalChanges(state, 'freetas', [...ftRows.values()], date);

  const quiet = !rows.length && !baseline.length && !exams.length && !timetable.length && !totals.length;
  if (quiet && !changed) return null;
  rows.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const tasks = [...days]
    .sort()
    .flatMap((d) =>
      [...tasksOf(d), ...(d === date ? (extras ?? []) : [])].filter((t) => t.mode !== 'preview').map((t) => ({ ...t, date: d })),
    );
  return {
    date,
    rows,
    baseline,
    exams,
    timetable,
    tasks,
    totals,
    quiet,
    payloads: valid,
    ...(updates.size ? { updates: [...updates.values()] } : {}),
  };
}

/** Everything as suggested: every row with its matched set, exams and lessons. */
export function acceptAll(p: Proposal): Choice {
  return {
    rows: Object.fromEntries(
      p.rows.filter((r) => !r.big).map((r) => [r.key, { taskId: r.taskId ?? null, ...(r.same ? { same: true } : {}) }]),
    ),
    exams: true,
    timetable: true,
    totals: p.totals.filter((t) => !t.mine).map((t) => t.id),
  };
}

export function acceptSync(state: PlannerState, proposal: Proposal, choice: Choice): PlannerState {
  const bankStats = { ...state.bankStats };
  const lastSync = { ...state.lastSync };
  const historyFrom = { ...state.historyFrom };
  for (const p of proposal.payloads) {
    if (choice.skipBanks?.includes(p.source)) continue;
    const stats = { ...bankStats[p.source] };
    for (const row of p.stats ?? []) {
      if (!refOf(row)) continue;
      const prev = stats[row.id];
      if (prev && prev.updatedAt >= p.capturedAt) continue;
      stats[row.id] = {
        total: row.total,
        seen: row.seen,
        correctPct: row.correctPct,
        wrongOpen: row.wrongOpen,
        pts: row.pts,
        updatedAt: p.capturedAt,
      };
    }
    bankStats[p.source] = stats;
    if (p.attempts && !historyFrom[p.source]) historyFrom[p.source] = state.lastSync[p.source] ?? p.capturedAt;
    if (!lastSync[p.source] || lastSync[p.source]! < p.capturedAt) lastSync[p.source] = p.capturedAt;
  }

  // chosen rows become results: a quiz from the bank's history on its own, at its time;
  // changes in the figures one per set, otherwise one per bank, day and topic
  const groups = new Map<string, ProposalRow[]>();
  const logs: ResultLog[] = [];
  const known = new Set(state.logs.map((l) => l.id));
  // your own entries a quiz takes the place of
  const taken = new Set<string>();
  // quizzes left out are remembered like deleted results, so they are not offered again
  const declined = proposal.rows
    .filter((r) => r.attempt && !choice.rows[r.key] && !choice.skipBanks?.includes(r.bank))
    .map((r) => r.attempt!.id);
  for (const r of proposal.rows) {
    const c = choice.rows[r.key];
    if (!c) continue;
    const task = c.taskId ? proposal.tasks.find((t) => t.id === c.taskId && t.date === r.date) : undefined;
    if (r.attempt) {
      if (known.has(r.attempt.id)) continue;
      known.add(r.attempt.id);
      const own = c.same && r.same ? state.logs.find((l) => l.id === r.same!.id) : undefined;
      if (own) taken.add(own.id);
      logs.push({
        id: r.attempt.id,
        date: r.date,
        at: r.at,
        bank: r.bank,
        subject: r.subject,
        topics: r.attempt.topics.length ? r.attempt.topics : (own?.topics ?? []),
        subtopics: r.attempt.subtopics,
        mode: task?.mode ?? r.extraMode,
        questions: r.answered,
        correct: r.attempt.correct,
        skipped: r.attempt.skipped,
        pct: r.pct,
        parts: r.attempt.parts,
        minutes: r.attempt.minutes,
        taskId: task?.id,
        ...(r.attempt.marked ? { marked: true } : {}),
        ...(own ? takenFrom(own, { questions: r.answered, minutes: r.attempt.minutes }) : {}),
        name: r.attempt.name,
        source: 'extension',
      });
      continue;
    }
    const k = task ? `task:${r.date}:${task.id}` : `extra:${r.date}:${r.bank}:${r.topic}`;
    groups.set(k, [...(groups.get(k) ?? []), { ...r, taskId: task?.id }]);
  }
  const fixes = new Map((proposal.updates ?? []).map((l) => [l.id, l]));
  for (const g of groups.values()) {
    const task = g[0].taskId ? proposal.tasks.find((t) => t.id === g[0].taskId && t.date === g[0].date) : undefined;
    const questions = g.reduce((a, r) => a + r.answered, 0);
    const scored = g.filter((r) => r.pct != null);
    const n = scored.reduce((a, r) => a + r.answered, 0);
    const pct = n ? Math.round(scored.reduce((a, r) => a + r.pct! * r.answered, 0) / n) : undefined;
    const subs = [...new Set(g.filter((r) => r.id !== r.topic).map((r) => r.id))];
    // what you entered for the set since the last read is in these figures too: it counts once, as whichever tells more
    // questions. Earlier results of the set (a round, an earlier read) are not, and stay
    const before = state.lastSync[g[0].bank];
    const own = task
      ? state.logs.filter(
          (l) =>
            l.date === g[0].date &&
            l.taskId === task.id &&
            l.source === 'manual' &&
            !(l.at && before && l.at <= before) &&
            !taken.has(l.id),
        )
      : [];
    if (own.reduce((a, l) => a + l.questions, 0) > questions) continue;
    own.forEach((l) => taken.add(l.id));
    const minutes = own.reduce((a, l) => a + (l.minutes ?? 0), 0);
    logs.push({
      id: uid('x'),
      date: g[0].date,
      at: g.map((r) => r.at).sort()[g.length - 1],
      bank: g[0].bank,
      subject: g[0].subject,
      topics: [...new Set(g.map((r) => r.topic))],
      subtopics: subs.length ? subs : undefined,
      mode: task?.mode ?? g[0].extraMode,
      questions,
      pct,
      ...(minutes ? { minutes } : {}),
      taskId: task?.id,
      ...(own.some((l) => !l.round || l.closed) ? { closed: true } : {}),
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
  const take = new Set(choice.totals ?? []);
  const settings = choice.skipBanks?.includes('freetas')
    ? state.settings
    : takeTotals(
        state,
        'freetas',
        proposal.totals.filter((t) => take.has(t.id)),
        proposal.totals.filter((t) => !take.has(t.id)),
      );
  return {
    ...state,
    settings,
    bankStats,
    lastSync,
    logs: [
      ...state.logs.filter((l) => !taken.has(l.id)).map((l) => (choice.skipBanks?.includes(l.bank) ? l : (fixes.get(l.id) ?? l))),
      ...logs,
    ],
    exams,
    timetable,
    historyFrom,
    deletedLogs: declined.length || taken.size ? [...new Set([...state.deletedLogs, ...declined, ...taken])] : state.deletedLogs,
  };
}

/** Takes over everything at once (no question asked). */
export function applySync(state: PlannerState, payload: SyncPayload, date: ISODate): PlannerState {
  const p = proposeSync(state, [payload], date);
  return p ? acceptSync(state, p, acceptAll(p)) : state;
}

export type { StatRow };
