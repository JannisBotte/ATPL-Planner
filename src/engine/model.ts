/**
 * Derived numbers per topic and subtopic: question totals, how many are seen, scores and
 * practice history. Pure functions over PlannerState, evaluated "before a date".
 */
import { examPct, isExamMode } from './mockResult';
import { weakSubtopics } from './subtopicScores';
import { holds } from './memory';
import { SUBJECT, SUBJECTS, topicById } from '../domain/syllabus';
import type { Bank, ISODate, Mode, OpenQuestions, PlannerState, ResultLog, SubjectCode } from '../domain/types';
import { freetasPoolTotal } from '../domain/freetasPts';
import { reviewShares, type Share } from './reviewShare';

/** How much of a set counts as new coverage. A review whose tests are not known (reviewShare.ts): half, as it starts with wrong answers. */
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

/** A result made up for a forecast: it says itself what its questions were, as its set is in no saved plan. */
export type SimLog = ResultLog & { share?: Share };

/** Two tests: the open wrong answers first, then new questions. */
const isReview = (m: Mode) => m === 'review' || m === 'afterLesson';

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
  /** The subtopic you score worst in, if it is under the pass mark. */
  weakSub?: { id: string; pct: number };
  /** One entry per practice day (all banks, weighted by questions), oldest first; wrong-only sets excluded. */
  practices: Practice[];
  lastPractice: ISODate | null;
  wrongOpen: number;
  /** Recent score: the last three practice days with a result, each question counting the same. */
  score: number | null;
  /** How you do in this bank's questions of the topic at first sight (sets on unseen ones), the recent ones counting more. */
  fresh?: { questions: number; pct: number };
  /** Factor on the gaps between reviews, from how long the topic stays with you (memory.ts); 1 when not set. */
  hold?: number;
  /** Questions right only once since they were wrong, when there are enough of them (ATPLQ only). */
  open?: OpenQuestions;
}

export interface Mock {
  date: ISODate;
  /** As the exam would count it: questions left open are wrong. */
  pct: number;
  /** Questions left open. */
  open?: number;
}

/** From this many questions on a topic in a mock, they count as practice of it; fewer only add their wrong answers. */
export const MOCK_PART = 5;

/** First-sight answers fade as this many newer ones come in. */
const FRESH_MEMORY = 80;

export interface SubjectModel {
  code: SubjectCode;
  total: number;
  seen: number;
  /** What an exam would show today: every scored topic by its share of the questions, half of it the last two mocks once there are some. */
  score: number | null;
  mocks: Mock[];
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

type Total = { v: number; source: TotalSource };
const NONE = {};
const TOTALS = new WeakMap<object, WeakMap<object, Map<string, unknown>>>();
/**
 * Counts depend only on what you entered (`questionTotals`, the old `atplqSubjectTotals`), which the store
 * replaces rather than changes: so they are worked out once per entry and reused while it stands.
 */
function cached<T>(state: PlannerState, key: string, f: () => T): T {
  const a = state.settings.questionTotals ?? NONE;
  const b = state.settings.atplqSubjectTotals ?? NONE;
  let inner = TOTALS.get(a);
  if (!inner) TOTALS.set(a, (inner = new WeakMap()));
  let m = inner.get(b);
  if (!m) inner.set(b, (m = new Map()));
  let v = m.get(key) as T | undefined;
  if (v === undefined) m.set(key, (v = f()));
  return v;
}

export const subjectTotalOf = (state: PlannerState, code: SubjectCode, bank: Bank): Total =>
  cached(state, `s|${bank}|${code}`, () => subjectTotalRaw(state, code, bank));

/** The bank's size for a subject when nothing is known about it. */
const defaultSubject = (code: SubjectCode, bank: Bank) =>
  bank === 'atplq' ? SUBJECT[code].defaultBank : Math.round(SUBJECT[code].defaultBank * 0.4);

/** A topic's size when nothing is known about it: its weight's share of the subject's default size; on FreeTAS at least what the progress-test exports had. */
function topicEstimate(topicId: string, bank: Bank): number {
  const ref = topicById(topicId)!;
  const all = ref.subject.topics.reduce((a, t) => a + t.weight, 0);
  const v = Math.max(1, Math.round((defaultSubject(ref.subject.code, bank) * ref.topic.weight) / Math.max(1, all)));
  return bank === 'freetas' ? Math.max(v, freetasPoolTotal(topicId)) : v;
}

/**
 * A subject's size: the topics' sum when every topic is known (it wins over a subject count that differs),
 * else the count you entered while it is more than its known topics, else the known topics plus an
 * estimate for each of the others.
 */
function subjectTotalRaw(state: PlannerState, code: SubjectCode, bank: Bank): Total {
  const known = SUBJECT[code].topics.map((t) => topicKnown(state, t.id, bank));
  const sum = known.reduce((a, k) => a + (k?.v ?? 0), 0);
  if (known.every(Boolean)) return { v: sum, source: 'parts' };
  const own = enteredTotal(state, code, bank);
  if (own && own > sum) return { v: own, source: 'entered' };
  if (!own && !known.some(Boolean)) return { v: defaultSubject(code, bank), source: 'estimate' };
  // the topics already add up to the count you entered or more, or there is none: the others estimated
  const rest = SUBJECT[code].topics.reduce((a, t, i) => a + (known[i] ? 0 : topicEstimate(t.id, bank)), 0);
  return { v: sum + rest, source: 'estimate' };
}

export const topicTotalOf = (state: PlannerState, topicId: string, bank: Bank): Total =>
  cached(state, `t|${bank}|${topicId}`, () => topicTotalRaw(state, topicId, bank));

function topicTotalRaw(state: PlannerState, topicId: string, bank: Bank): Total {
  const ref = topicById(topicId);
  if (!ref) return { v: 0, source: 'estimate' };
  const k = topicKnown(state, topicId, bank);
  if (k) return k;
  // with a subject count you entered: its questions not placed in a known topic, shared by topic weight
  const own = enteredTotal(state, ref.subject.code, bank);
  if (own) {
    let known = 0;
    let weight = 0;
    for (const t of ref.subject.topics) {
      const v = topicKnown(state, t.id, bank)?.v;
      if (v) known += v;
      else weight += t.weight;
    }
    const share = Math.round(((own - known) * ref.topic.weight) / Math.max(1, weight));
    if (share >= 1) return { v: share, source: 'estimate' };
  }
  // otherwise (no subject count, or the topics already add up to more) the topic's own estimate
  return { v: topicEstimate(topicId, bank), source: 'estimate' };
}

export const topicTotal = (state: PlannerState, topicId: string, bank: Bank = 'atplq') => topicTotalOf(state, topicId, bank).v;

/** Subtopic counts: entered ones, the rest of the topic shared out evenly. Shared: read, do not change. */
export const subtopicTotals = (state: PlannerState, topicId: string, bank: Bank): Readonly<Record<string, number>> =>
  cached(state, `u|${bank}|${topicId}`, () => subtopicTotalsRaw(state, topicId, bank));

function subtopicTotalsRaw(state: PlannerState, topicId: string, bank: Bank): Record<string, number> {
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

interface TopicPart {
  questions: number;
  correct: number;
  /** Questions per subtopic. */
  subs: Map<string, number>;
  /** Questions the bank gave for the topic as a whole. */
  whole: number;
}

/**
 * A result's answers per topic, from the parts the bank reported, scaled to the questions the result
 * counts; null when it has none (they are then spread over its topics).
 */
export function partsByTopic(log: ResultLog): Map<string, TopicPart> | null {
  const parts = (log.parts ?? []).filter(
    (p) =>
      p.questions > 0 &&
      p.correct >= 0 &&
      p.correct <= p.questions &&
      topicById(p.id.split('-').slice(0, 2).join('-'))?.subject.code === log.subject,
  );
  const sum = parts.reduce((a, p) => a + p.questions, 0);
  if (!sum) return null;
  const k = log.questions > 0 ? log.questions / sum : 1;
  const out = new Map<string, TopicPart>();
  for (const p of parts) {
    const tid = p.id.split('-').slice(0, 2).join('-');
    const t = out.get(tid) ?? { questions: 0, correct: 0, subs: new Map<string, number>(), whole: 0 };
    t.questions += p.questions * k;
    t.correct += p.correct * k;
    if (p.id === tid) t.whole += p.questions * k;
    else t.subs.set(p.id, (t.subs.get(p.id) ?? 0) + p.questions * k);
    out.set(tid, t);
  }
  return out;
}

/** Shares of a whole-subject set per topic: by the questions each has left, else by its size; null for even shares. */
function spread(ms: (TopicModel | undefined)[] | null): number[] | null {
  if (!ms) return null;
  const left = ms.map((m) => (m ? Math.max(0, m.total - Object.values(m.subSeen).reduce((a, b) => a + b, 0)) : 0));
  const sizes = ms.map((m) => m?.total ?? 0);
  const w = left.some((x) => x > 0) ? left : sizes;
  const sum = w.reduce((a, b) => a + b, 0);
  return sum > 0 ? w.map((x) => x / sum) : null;
}

/** The same for one result's new questions: the bank draws them from all its topics (or the subtopics it names) together. */
function newPerTopic(ms: (TopicModel | undefined)[], subtopics?: string[]): number[] | null {
  const left = ms.map((m) => {
    if (!m) return 0;
    const named = subtopics?.filter((x) => x.startsWith(m.id)) ?? [];
    return (named.length ? named : Object.keys(m.subTotal)).reduce(
      (a, x) => a + Math.max(0, (m.subTotal[x] ?? 0) - (m.subSeen[x] ?? 0)),
      0,
    );
  });
  const sum = left.reduce((a, b) => a + b, 0);
  return sum > 0 ? left.map((x) => x / sum) : null;
}

const weightedMean = (xs: [value: number, weight: number][]) => {
  const n = xs.reduce((a, [, w]) => a + w, 0);
  return n > 0 ? xs.reduce((a, [v, w]) => a + v * w, 0) / n : null;
};

/** Logged sets before `upto` (exclusive), or all when upto is null. */
export const logsBefore = (state: PlannerState, upto: ISODate | null) =>
  state.logs.filter((l) => !upto || l.date < upto).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

/**
 * What you know of each topic, from your results only (the ones History shows): figures a bank shows
 * are not counted, so a result you delete or do not add counts nowhere.
 */
export function buildModel(state: PlannerState, upto: ISODate | null, bank: Bank = 'atplq', extraLogs: ResultLog[] = []): Model {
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
      const open = bank === 'atplq' ? state.openQuestions?.[t.id] : undefined;
      if (open) m.open = open;
      topics[t.id] = m;
    }
  const mocks: Record<string, Mock[]> = {};
  const all = [...logsBefore(state, upto), ...extraLogs.filter((l) => !upto || l.date < upto)];

  const shares = reviewShares(state, all);
  for (const log of all) {
    // a preview skims questions with the answers shown: no coverage, no score, no review timing
    if (log.mode === 'preview') continue;
    if (isExamMode(log.mode)) {
      const pct = examPct(log);
      if (pct != null) (mocks[log.subject] ||= []).push({ date: log.date, pct, ...(log.skipped ? { open: log.skipped } : {}) });
    }
    // a bank that reports the answers per topic and subtopic says where they went and how each went
    const parts = partsByTopic(log);
    // without answers per topic a mock says nothing about a single one
    if (log.mode === 'mock' && !parts) continue;
    const tids = parts ? [...parts.keys()] : log.topics.length ? log.topics : SUBJECT[log.subject].topics.map((t) => t.id);
    // a set on the whole subject draws its questions from where most are left, not evenly from every topic
    const share = parts ? null : spread(log.topics.length ? null : tids.map((t) => topics[t]));
    const fresh = parts || log.bank !== bank ? null : newPerTopic(tids.map((t) => topics[t]), log.subtopics); // prettier-ignore
    for (const [i, tid] of tids.entries()) {
      const m = topics[tid];
      if (!m) continue;
      const part = parts?.get(tid);
      const per = part ? part.questions : share ? log.questions * share[i] : log.questions / tids.length;
      const pct = part ? (part.correct / part.questions) * 100 : log.pct;
      // coverage: only this bank
      const counts = log.bank === bank;
      const went = shares.get(log.id) ?? (log as SimLog).share;
      const cover = log.marked ? 0 : (went?.fresh ?? COVERAGE[log.mode]);
      if (counts && cover > 0) {
        if (part) {
          for (const [sid, n] of part.subs) addCoverage(m, [sid], n * cover);
          if (part.whole > 0) addCoverage(m, Object.keys(m.subTotal), part.whole * cover);
        } else {
          const subs = log.subtopics?.filter((s) => s.startsWith(tid)) ?? [];
          addCoverage(m, subs.length ? subs : Object.keys(m.subTotal), (fresh ? log.questions * fresh[i] : per) * cover);
        }
      }
      if (counts && !log.marked && (log.mode === 'unseen' || went?.fresh === 1) && pct != null && per > 0) {
        const old = m.fresh;
        const kept = old ? old.questions * Math.exp(-per / FRESH_MEMORY) : 0;
        m.fresh = { questions: kept + per, pct: ((old?.pct ?? 0) * kept + pct * per) / (kept + per) };
      }
      // wrong answers still open, in this bank: a set of them and the first test of a review go over the open ones,
      // and those answered right are done; new questions and mocks add theirs
      if (counts && pct != null) {
        // bookmarks were right last time: only those wrong now are open again
        const redone = log.marked
          ? 0
          : log.mode === 'wrong'
            ? per
            : went
              ? per * went.wrong
              : isReview(log.mode)
                ? Math.min(m.wrongOpen, per)
                : 0;
        const added = log.marked || log.mode === 'unseen' || log.mode === 'mock' ? per : isReview(log.mode) ? per - redone : 0;
        m.wrongOpen = Math.max(0, m.wrongOpen - redone * (pct / 100) + added * (1 - pct / 100));
      }
      if (log.mode === 'wrong') continue;
      // practice history from every bank: reviews follow knowledge, not the bank
      if (log.mode === 'mock' && per < MOCK_PART) continue;
      const last = m.practices.at(-1);
      if (last && last.date === log.date) {
        if (pct != null) {
          const prev = last.pct == null ? 0 : last.pct * last.questions;
          const n = (last.pct == null ? 0 : last.questions) + per;
          last.pct = (prev + pct * per) / n;
          last.questions = n;
        }
      } else m.practices.push({ date: log.date, pct: pct ?? null, questions: per });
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
    m.score = weightedMean(scored.map((p) => [p.pct!, p.questions]));
    m.wrongOpen = Math.round(m.wrongOpen);
  }
  for (const [id, x] of weakSubtopics(all)) if (topics[id]) topics[id].weakSub = x;
  for (const [id, h] of holds(state, Object.values(topics)).topics) topics[id].hold = h.by;

  const subjects = Object.fromEntries(
    SUBJECTS.map((s) => {
      const ts = s.topics.map((t) => topics[t.id]);
      const known = weightedMean(ts.filter((t) => t.score != null).map((t) => [t.score!, Math.max(1, t.total)]));
      const taken = (mocks[s.code] ?? []).sort((a, b) => (a.date < b.date ? -1 : 1));
      const last2 = weightedMean(taken.slice(-2).map((x) => [x.pct, 1]));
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
          score: known != null && last2 != null ? (known + last2) / 2 : (known ?? last2),
          mocks: taken,
          lastPractice: lp,
        } satisfies SubjectModel,
      ];
    }),
  ) as Record<SubjectCode, SubjectModel>;

  return { bank, topics, subjects };
}

export const coverageOf = (m: TopicModel) => (m.total > 0 ? m.seen / m.total : 1);
export const unseenLeft = (m: TopicModel) => Math.max(0, m.total - m.seen);
