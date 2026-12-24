/**
 * How long a question takes you: your pace in the subject, made finer by what each topic, subtopic and kind of set
 * (new questions, wrong answers, reviews) shows. Every timed set counts, new ones more than old ones, and a topic
 * with little behind it stays close to the pace of its subject. Pure; only from your own results.
 */
import { daysBetween } from '../domain/dates';
import type { Bank, Mode, PlannerState, ResultLog, SubjectCode } from '../domain/types';
import { learnedPace, paceOf } from './habits';

/** What a set is on, as far as it is known. */
export interface PaceSet {
  subject: SubjectCode;
  bank?: Bank;
  topics?: string[];
  subtopics?: string[];
  mode?: Mode;
}

export interface Effect {
  /** Time per question compared with the rest of the subject (1.3 = 30 % longer), held back while there is little data. */
  by: number;
  /** Timed questions behind it. */
  questions: number;
  sets: number;
}

interface PaceModel {
  /** By topic and subtopic id. */
  places: Map<string, Effect>;
  kinds: Map<string, Effect>;
}

/** A timed set counts half after this many days, so the pace follows you as you get quicker. */
const HALF_LIFE = 45;
/** Questions one set counts at most: a long test is one sitting, not many. */
const SET_MAX = 40;
/** Timed questions from which a topic, a subtopic and a kind of set count about half with their own pace. */
const PRIOR = { topic: 30, subtopic: 40, kind: 120 };
/** One very slow or quick set (a break, a phone call) moves nothing by more than this. */
const OUTLIER = Math.log(2);
const ROUNDS = 12;
/** Timed questions from which a topic's or subtopic's own pace is named. */
export const PACE_MIN = 15;

/** Mocks and the last 100 have the exam's time, not one of these. */
const kindOf = (m: Mode) => (m === 'mock' || m === 'last100' || m === 'preview' ? '' : m === 'unseen' || m === 'wrong' ? m : 'review');
const topicOf = (id: string) => id.slice(0, 6);

/** The topics and subtopics of a set with their share of it; subtopics stand for their topic. */
function placesOf(topics: string[] = [], subtopics: string[] = []): { id: string; share: number }[] {
  const all = [...new Set([...topics, ...subtopics.map(topicOf)])];
  return all.flatMap((t) => {
    const subs = subtopics.filter((s) => topicOf(s) === t && s !== t);
    return subs.length ? subs.map((id) => ({ id, share: 1 / all.length / subs.length })) : [{ id: t, share: 1 / all.length }];
  });
}

/** The same for a result: by its real number of questions in each, when the bank says so. */
function placesOfLog(l: ResultLog) {
  const n = (l.parts ?? []).reduce((a, p) => a + p.questions, 0);
  return n > 0 ? l.parts!.map((p) => ({ id: p.id, share: p.questions / n })) : placesOf(l.topics, l.subtopics);
}

const cache = new WeakMap<ResultLog[], PaceModel>();

/**
 * All effects at once (a ridge regression on the logarithm of the pace), so a test over several topics tells
 * something about each of them, by its share, and a slow topic is not mistaken for a slow kind of set.
 */
export function paceModel(state: PlannerState): PaceModel {
  const hit = cache.get(state.logs);
  if (hit) return hit;
  const timed = state.logs.filter((l) => paceOf(l) != null);
  const last = timed.reduce((a, l) => (l.date > a ? l.date : a), '');
  const effects = new Map<string, { prior: number; value: number; uses: { set: number; share: number }[] }>();
  const sets = timed.map((l, i) => {
    const use = (key: string, prior: number, share: number) => {
      const e = effects.get(key) ?? { prior, value: 0, uses: [] };
      const same = e.uses.at(-1);
      if (same?.set === i) same.share += share;
      else e.uses.push({ set: i, share });
      effects.set(key, e);
    };
    use(kindOf(l.mode), PRIOR.kind, 1);
    for (const { id, share } of placesOfLog(l)) {
      use(topicOf(id), PRIOR.topic, share);
      if (id.length > 6) use(id, PRIOR.subtopic, share);
    }
    const off = Math.log(paceOf(l)! / (learnedPace(state, l.subject, l.bank) ?? 1));
    return {
      rest: Math.max(-OUTLIER, Math.min(OUTLIER, off)),
      weight: Math.min(l.questions, SET_MAX) * 0.5 ** (daysBetween(l.date, last) / HALF_LIFE),
    };
  });
  for (let r = 0; r < ROUNDS; r++)
    for (const e of effects.values()) {
      let [top, bottom] = [0, e.prior];
      for (const { set, share } of e.uses) {
        const s = sets[set];
        top += s.weight * share * (s.rest + share * e.value);
        bottom += s.weight * share * share;
      }
      const value = top / bottom;
      for (const { set, share } of e.uses) sets[set].rest -= share * (value - e.value);
      e.value = value;
    }
  const out: PaceModel = { places: new Map(), kinds: new Map() };
  for (const [key, e] of effects)
    (/^\d/.test(key) ? out.places : out.kinds).set(key, {
      by: Math.exp(e.value),
      questions: Math.round(e.uses.reduce((a, u) => a + u.share * timed[u.set].questions, 0)),
      sets: e.uses.length,
    });
  cache.set(state.logs, out);
  return out;
}

/** Time per question of a set as a share of exam time (1 = exam pace); null when nothing is timed yet. */
export function paceFor(state: PlannerState, set: PaceSet): number | null {
  const base = learnedPace(state, set.subject, set.bank);
  if (base == null) return null;
  const m = paceModel(state);
  const at = (id: string) => (m.places.get(topicOf(id))?.by ?? 1) * (id.length > 6 ? (m.places.get(id)?.by ?? 1) : 1);
  const places = placesOf(set.topics, set.subtopics);
  const where = places.length ? places.reduce((a, p) => a + p.share * at(p.id), 0) : 1;
  const kind = set.mode ? (m.kinds.get(kindOf(set.mode))?.by ?? 1) : 1;
  return Math.max(0.3, Math.min(4, base * where * kind));
}

export type PaceLevel = 'subtopic' | 'topic' | 'subject';

/** The finest level a set's pace rests on, with the timed questions there; null without any of its own subject. */
export function paceBasis(state: PlannerState, set: PaceSet): { level: PaceLevel; questions: number } | null {
  const m = paceModel(state);
  const enough = (ids: string[]) => {
    const qs = ids.map((id) => m.places.get(id)?.questions ?? 0);
    return ids.length && qs.every((q) => q >= PACE_MIN) ? qs.reduce((a, q) => a + q, 0) : 0;
  };
  const sub = enough(set.subtopics ?? []);
  if (sub) return { level: 'subtopic', questions: sub };
  const topic = enough(set.topics ?? []);
  if (topic) return { level: 'topic', questions: topic };
  const own = state.logs.filter((l) => l.subject === set.subject && paceOf(l) != null).reduce((a, l) => a + l.questions, 0);
  return own ? { level: 'subject', questions: own } : null;
}

export interface TopicPace {
  id: string;
  subject: SubjectCode;
  /** Compared with the rest of its subject. */
  by: number;
  questions: number;
}

/** Topics and subtopics that take you clearly longer or less than their subject, the furthest off first. */
export function paceExtremes(state: PlannerState, by = 0.1): TopicPace[] {
  const m = paceModel(state);
  const out: TopicPace[] = [];
  for (const [id, e] of m.places) {
    if (e.questions < PACE_MIN) continue;
    const whole = id.length > 6 ? e.by * (m.places.get(topicOf(id))?.by ?? 1) : e.by;
    if (Math.abs(whole - 1) >= by) out.push({ id, subject: id.slice(0, 3) as SubjectCode, by: whole, questions: e.questions });
  }
  const found = new Map(out.map((x) => [x.id, x.by]));
  return out
    .filter((x) => {
      // a subtopic that is about like its topic says nothing new
      const topic = x.id.length > 6 ? found.get(topicOf(x.id)) : undefined;
      return topic == null || Math.abs(x.by / topic - 1) >= 0.1;
    })
    .sort((a, b) => Math.abs(Math.log(b.by)) - Math.abs(Math.log(a.by)));
}
