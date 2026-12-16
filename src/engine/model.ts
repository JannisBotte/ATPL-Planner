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

function subjectTotal(state: PlannerState, code: SubjectCode, bank: Bank): number {
  const stats = state.bankStats[bank];
  if (bank === 'atplq' && state.settings.atplqSubjectTotals[code]) return state.settings.atplqSubjectTotals[code]!;
  const topics = SUBJECT[code].topics;
  const known = topics.map((t) => stats[t.id]?.total ?? 0);
  if (known.every((v) => v > 0)) return known.reduce((a, b) => a + b, 0);
  return bank === 'atplq' ? SUBJECT[code].defaultBank : Math.round(SUBJECT[code].defaultBank * 0.4);
}

export function topicTotal(state: PlannerState, topicId: string, bank: Bank = 'atplq'): number {
  const stats = state.bankStats[bank];
  if (stats[topicId]?.total) return stats[topicId].total;
  const ref = topicById(topicId);
  if (!ref) return 0;
  const subs = ref.topic.subtopics.map((s) => stats[s.id]?.total);
  if (subs.length && subs.every((v) => v != null)) return subs.reduce((a, b) => a + (b ?? 0), 0);
  // share the subject's questions not yet placed in a known topic by topic weight
  const topics = ref.subject.topics;
  let known = 0;
  let weight = 0;
  for (const t of topics) {
    const v = stats[t.id]?.total;
    if (v) known += v;
    else weight += t.weight;
  }
  const rest = Math.max(0, subjectTotal(state, ref.subject.code, bank) - known);
  return Math.max(1, Math.round((rest * ref.topic.weight) / Math.max(1, weight)));
}

function subtopicTotals(state: PlannerState, topicId: string, bank: Bank): Record<string, number> {
  const ref = topicById(topicId)!;
  const stats = state.bankStats[bank];
  const subs = ref.topic.subtopics;
  const total = topicTotal(state, topicId, bank);
  const known = subs.filter((s) => stats[s.id]?.total != null);
  const knownSum = known.reduce((a, s) => a + stats[s.id].total, 0);
  const rest = Math.max(0, total - knownSum) / Math.max(1, subs.length - known.length);
  return Object.fromEntries(subs.map((s) => [s.id, stats[s.id]?.total ?? rest]));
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
