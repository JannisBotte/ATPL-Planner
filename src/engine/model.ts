/**
 * Derived numbers per topic and subtopic: question totals, how many are seen, scores and
 * practice history. Pure functions over PlannerState, evaluated "before a date".
 */
import { SUBJECT, SUBJECTS, topicById } from '../domain/syllabus';
import type { Bank, ISODate, Mode, PlannerState, ResultLog, SubjectCode } from '../domain/types';

/** How much of a set counts as new coverage: reviews start with wrong answers, so only part is unseen. */
export const COVERAGE: Record<Mode, number> = {
  unseen: 1,
  afterLesson: 0.5,
  review: 0.5,
  wrong: 0,
  mixed: 0,
  mock: 0,
  last100: 0,
  preview: 0,
};

export interface Practice {
  date: ISODate;
  pct: number | null;
  questions: number;
}

export interface TopicModel {
  id: string;
  subject: SubjectCode;
  total: number;
  seen: number;
  subTotal: Record<string, number>;
  subSeen: Record<string, number>;
  /** One entry per practice day (all banks, weighted by questions), oldest first; wrong-only sets excluded. */
  practices: Practice[];
  lastPractice: ISODate | null;
  wrongOpen: number;
  /** Recent score: average of the last three practice days with a result, else the bank's % correct. */
  score: number | null;
}

export interface SubjectModel {
  code: SubjectCode;
  total: number;
  seen: number;
  score: number | null;
  mocks: { date: ISODate; pct: number }[];
  lastPractice: ISODate | null;
}

export interface Model {
  bank: Bank;
  topics: Record<string, TopicModel>;
  subjects: Record<SubjectCode, SubjectModel>;
}

/** A count you entered (subject code, topic or subtopic id); the old ATPLQ subject field still counts. */
export function enteredTotal(state: PlannerState, id: string, bank: Bank): number | undefined {
  const v = state.settings.questionTotals?.[bank]?.[id];
  if (v != null && v > 0) return v;
  if (bank === 'atplq' && /^\d{3}$/.test(id)) {
    const old = state.settings.atplqSubjectTotals?.[id as SubjectCode];
    if (old != null && old > 0) return old;
  }
  return undefined;
}

/** Where a total comes from: entered for it, added up from entered parts, or estimated. */
export type TotalSource = 'entered' | 'parts' | 'estimate';

/** A topic's own entered count, or the sum when every subtopic has one. */
function topicKnown(state: PlannerState, topicId: string, bank: Bank): { v: number; source: TotalSource } | undefined {
  const own = enteredTotal(state, topicId, bank);
  if (own) return { v: own, source: 'entered' };
  const subs = topicById(topicId)?.topic.subtopics ?? [];
  const vals = subs.map((s) => enteredTotal(state, s.id, bank));
  if (subs.length && vals.every((v) => v != null)) return { v: vals.reduce((a, b) => a + b!, 0), source: 'parts' };
  return undefined;
}

export function subjectTotalOf(state: PlannerState, code: SubjectCode, bank: Bank): { v: number; source: TotalSource } {
  const own = enteredTotal(state, code, bank);
  if (own) return { v: own, source: 'entered' };
  const known = SUBJECT[code].topics.map((t) => topicKnown(state, t.id, bank));
  if (known.every(Boolean)) return { v: known.reduce((a, k) => a + k!.v, 0), source: 'parts' };
  return { v: bank === 'atplq' ? SUBJECT[code].defaultBank : Math.round(SUBJECT[code].defaultBank * 0.4), source: 'estimate' };
}

export function topicTotalOf(state: PlannerState, topicId: string, bank: Bank): { v: number; source: TotalSource } {
  const ref = topicById(topicId);
  if (!ref) return { v: 0, source: 'estimate' };
  const k = topicKnown(state, topicId, bank);
  if (k) return k;
  // the subject's questions not placed in a known topic, shared by topic weight
  let known = 0;
  let weight = 0;
  for (const t of ref.subject.topics) {
    const v = topicKnown(state, t.id, bank)?.v;
    if (v) known += v;
    else weight += t.weight;
  }
  const rest = Math.max(0, subjectTotalOf(state, ref.subject.code, bank).v - known);
  return { v: Math.max(1, Math.round((rest * ref.topic.weight) / Math.max(1, weight))), source: 'estimate' };
}

export const topicTotal = (state: PlannerState, topicId: string, bank: Bank = 'atplq') => topicTotalOf(state, topicId, bank).v;

/** Subtopic counts: entered ones, the rest of the topic shared out evenly. */
export function subtopicTotals(state: PlannerState, topicId: string, bank: Bank): Record<string, number> {
  const ref = topicById(topicId)!;
  const subs = ref.topic.subtopics;
  const total = topicTotal(state, topicId, bank);
  const entered = subs.map((s) => enteredTotal(state, s.id, bank));
  const knownSum = entered.reduce<number>((a, v) => a + (v ?? 0), 0);
  const unknown = entered.filter((v) => v == null).length;
  const rest = Math.max(0, total - knownSum) / Math.max(1, unknown);
  return Object.fromEntries(subs.map((s, i) => [s.id, entered[i] ?? rest]));
}

/** Spread new coverage over subtopics: where questions are left first, in syllabus order. */
function addCoverage(m: TopicModel, subIds: string[], amount: number) {
  let left = amount;
  for (const id of subIds) {
    if (left <= 0) break;
    const room = Math.max(0, (m.subTotal[id] ?? 0) - (m.subSeen[id] ?? 0));
    const take = Math.min(room, left);
    m.subSeen[id] = (m.subSeen[id] ?? 0) + take;
    left -= take;
  }
  if (left > 1e-9 && subIds.length) for (const id of subIds) m.subSeen[id] = (m.subSeen[id] ?? 0) + left / subIds.length;
}

/** Logged sets before `upto` (exclusive), or all when upto is null. */
export const logsBefore = (state: PlannerState, upto: ISODate | null) =>
  state.logs.filter((l) => !upto || l.date < upto).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

export function buildModel(state: PlannerState, upto: ISODate | null, bank: Bank = 'atplq', extraLogs: ResultLog[] = []): Model {
  const stats = state.bankStats[bank];
  const topics: Record<string, TopicModel> = {};
  for (const s of SUBJECTS)
    for (const t of s.topics) {
      const subTotal = subtopicTotals(state, t.id, bank);
      const m: TopicModel = {
        id: t.id,
        subject: s.code,
        total: topicTotal(state, t.id, bank),
        seen: 0,
        subTotal,
        subSeen: {},
        practices: [],
        lastPractice: null,
        wrongOpen: 0,
        score: null,
      };
      // a bank snapshot is the starting point; logs after it add on top
      for (const st of t.subtopics) if (stats[st.id]) m.subSeen[st.id] = stats[st.id].seen;
      if (!t.subtopics.some((st) => stats[st.id]) && stats[t.id])
        addCoverage(
          m,
          t.subtopics.map((x) => x.id),
          stats[t.id].seen,
        );
      topics[t.id] = m;
    }
  const snapDate = (topicId: string) => {
    const ref = topicById(topicId)!;
    const ds = [stats[topicId]?.updatedAt, ...ref.topic.subtopics.map((s) => stats[s.id]?.updatedAt)].filter(Boolean) as string[];
    return ds.length ? ds.sort().at(-1)!.slice(0, 10) : null;
  };
  const snaps: Record<string, ISODate | null> = Object.fromEntries(Object.keys(topics).map((id) => [id, snapDate(id)]));
  const mocks: Record<string, { date: ISODate; pct: number }[]> = {};
  const all = [...logsBefore(state, upto), ...extraLogs.filter((l) => !upto || l.date < upto)];

  for (const log of all) {
    // a preview skims questions with the answers shown: no coverage, no score, no review timing
    if (log.mode === 'preview') continue;
    if (log.mode === 'mock' || log.mode === 'last100') {
      if (log.pct != null) (mocks[log.subject] ||= []).push({ date: log.date, pct: log.pct });
      if (log.mode === 'mock') continue;
    }
    const tids = log.topics.length ? log.topics : SUBJECT[log.subject].topics.map((t) => t.id);
    const per = log.questions / tids.length;
    for (const tid of tids) {
      const m = topics[tid];
      if (!m) continue;
      // coverage: only this bank; after a snapshot only logs entered by hand after its date (extension logs are the snapshot)
      const snap = snaps[tid];
      const counts = log.bank === bank && !(snap && (log.date <= snap || log.source === 'extension'));
      if (counts && COVERAGE[log.mode] > 0) {
        const subs = log.subtopics?.filter((s) => s.startsWith(tid)) ?? [];
        addCoverage(m, subs.length ? subs : Object.keys(m.subTotal), per * COVERAGE[log.mode]);
      }
      // practice history from every bank: reviews follow knowledge, not the bank
      if (log.mode === 'wrong') {
        if (log.pct != null) m.wrongOpen = Math.max(0, m.wrongOpen - per * (log.pct / 100));
        continue;
      }
      if (log.pct != null && log.bank === bank) m.wrongOpen += per * COVERAGE[log.mode] * (1 - log.pct / 100);
      const last = m.practices.at(-1);
      if (last && last.date === log.date) {
        if (log.pct != null) {
          const prev = last.pct == null ? 0 : last.pct * last.questions;
          const n = (last.pct == null ? 0 : last.questions) + per;
          last.pct = (prev + log.pct * per) / n;
          last.questions = n;
        }
      } else m.practices.push({ date: log.date, pct: log.pct ?? null, questions: per });
      m.lastPractice = log.date;
    }
  }

  for (const m of Object.values(topics)) {
    for (const id of Object.keys(m.subSeen)) m.subSeen[id] = Math.min(m.subSeen[id], m.subTotal[id] ?? 0);
    m.seen = Math.min(
      m.total,
      Object.values(m.subSeen).reduce((a, b) => a + b, 0),
    );
    const scored = m.practices.filter((p) => p.pct != null).slice(-3);
    const st = stats[m.id];
    m.score = scored.length ? scored.reduce((a, p) => a + p.pct!, 0) / scored.length : (st?.correctPct ?? null);
    if (st?.wrongOpen != null) m.wrongOpen = Math.max(m.wrongOpen, st.wrongOpen);
    m.wrongOpen = Math.round(m.wrongOpen);
  }

  const subjects = Object.fromEntries(
    SUBJECTS.map((s) => {
      const ts = s.topics.map((t) => topics[t.id]);
      const scored = all.filter((l) => l.subject === s.code && l.pct != null && l.mode !== 'wrong').slice(-3);
      const lp =
        ts
          .map((t) => t.lastPractice)
          .filter(Boolean)
          .sort()
          .at(-1) ?? null;
      return [
        s.code,
        {
          code: s.code,
          total: ts.reduce((a, t) => a + t.total, 0),
          seen: ts.reduce((a, t) => a + t.seen, 0),
          score: scored.length ? scored.reduce((a, l) => a + l.pct!, 0) / scored.length : null,
          mocks: (mocks[s.code] ?? []).sort((a, b) => (a.date < b.date ? -1 : 1)),
          lastPractice: lp,
        } satisfies SubjectModel,
      ];
    }),
  ) as Record<SubjectCode, SubjectModel>;

  return { bank, topics, subjects };
}

export const coverageOf = (m: TopicModel) => (m.total > 0 ? m.seen / m.total : 1);
export const unseenLeft = (m: TopicModel) => Math.max(0, m.total - m.seen);
