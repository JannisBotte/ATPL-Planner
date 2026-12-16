/**
 * FreeTAS keeps every finished quiz in the browser (IndexedDB, idb-keyval store "keyval"), under
 * `atpl_quiz_attempts_v1_<user>`: id, date, mode, subjects, question count, correct answers and, per
 * question, the answer and when it was given. Reading it gives each quiz with the time it was taken,
 * also when the site shows nothing and loads nothing at that moment.
 *
 * Read only: the database is opened only if it already exists, and nothing is written.
 */
import type { SubjectCode } from '../../src/domain/types';
import { findSubject } from '../../src/import/lessonMatch';
import type { Attempt, StatRow } from '../../src/shared/schema';
import { refFromText } from './json';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

const ATTEMPTS = 'atpl_quiz_attempts_v1_';
const DELETED = 'atpl_deleted_attempts_v1_';
const BANK = 'atpl_questions_bank_v1';
const STATES = 'atpl_user_q_states_v1_';
/** Attempts handed to the planner: the most recent ones are enough, older ones were offered before. */
const KEEP = 200;

export interface QuestionInfo {
  subject?: SubjectCode;
  topic?: string;
  subtopic?: string;
}

/** FreeTAS's own subject short names. */
const SHORT: Record<string, SubjectCode> = {
  AL: '010',
  AGK: '021',
  AFS: '021',
  ELEC: '021',
  PPT: '021',
  INST: '022',
  MAB: '031',
  MB: '031',
  PERF: '032',
  FPL: '033',
  FPM: '033',
  HPL: '040',
  HP: '040',
  MET: '050',
  GNAV: '061',
  RNAV: '062',
  OPS: '070',
  POF: '081',
  COM: '090',
  VFR: '090',
  IFR: '090',
};

export function subjectCode(v: unknown): SubjectCode | undefined {
  if (typeof v === 'number') v = String(v);
  if (typeof v !== 'string' || !v.trim()) return undefined;
  const s = v.trim();
  return SHORT[s.toUpperCase()] ?? findSubject(/^\d{1,3}$/.test(s) ? s.padStart(3, '0') : s);
}

/** Question id → subject, topic and subtopic, from the questions FreeTAS keeps in the browser. */
export function questionIndex(bank: unknown): Map<string, QuestionInfo> {
  const out = new Map<string, QuestionInfo>();
  const list = Array.isArray(bank) ? bank : isObj(bank) ? Object.values(bank) : [];
  for (const q of list) {
    if (!isObj(q) || (typeof q.id !== 'string' && typeof q.id !== 'number')) continue;
    const subject = subjectCode(q.subjectId) ?? (typeof q.subjectName === 'string' ? findSubject(q.subjectName) : undefined);
    const info: QuestionInfo = { subject };
    for (const k of ['subtopicCode', 'topicCode', 'reference', 'subsubtopicName', 'subtopicName', 'topicName']) {
      const v = q[k];
      if (typeof v !== 'string' || !v.trim()) continue;
      const ref = refFromText(v, subject);
      if (!ref || (subject && ref.subject !== subject)) continue;
      info.subject ??= ref.subject;
      const parts = ref.id.split('-');
      if (parts.length >= 3 && !info.subtopic) info.subtopic = parts.slice(0, 3).join('-');
      info.topic ??= parts.slice(0, 2).join('-');
      if (info.subtopic) break;
    }
    out.set(String(q.id), info);
  }
  return out;
}

const KIND: Record<string, Attempt['kind']> = {
  exam_simulation: 'exam',
  efa_final_test: 'exam',
  sitting: 'exam',
  retake: 'wrong',
  srs_review: 'review',
  risk_prep: 'review',
  study_guide: 'preview',
};

const answered = (d: Obj) => !d.isSkipped && d.userAnswer !== null && d.userAnswer !== undefined && d.userAnswer !== '';

/**
 * FreeTAS quiz records → attempts, one per subject. A quiz over several subjects is split by its
 * questions when they can be looked up; otherwise it is left out (it cannot be put on one subject).
 */
export function attemptsFromFreetas(list: unknown, deleted: Set<string> = new Set(), index?: Map<string, QuestionInfo>): Attempt[] {
  if (!Array.isArray(list)) return [];
  const out: Attempt[] = [];
  for (const a of list) {
    if (!isObj(a) || typeof a.id !== 'string' || deleted.has(a.id) || a.excludeFromStats === true) continue;
    const kind = KIND[String(a.mode)] ?? 'practice';
    if (kind === 'preview') continue;
    const details = Array.isArray(a.questionDetails) ? a.questionDetails.filter((d): d is Obj => isObj(d) && answered(d)) : [];
    const last = details.reduce((m, d) => (typeof d.answeredAt === 'number' && d.answeredAt > m ? d.answeredAt : m), 0);
    const at = last > 0 ? new Date(last).toISOString() : typeof a.date === 'string' ? a.date : '';
    if (Number.isNaN(Date.parse(at))) continue;
    const name = typeof a.progressTest === 'string' || typeof a.progressTest === 'number' ? `Progress test ${a.progressTest}` : undefined;
    const seconds = typeof a.timeSpentSeconds === 'number' ? a.timeSpentSeconds : 0;
    const subjects = [
      ...new Set(
        (Array.isArray(a.subjectIds) ? a.subjectIds.map(subjectCode) : []).concat(
          Array.isArray(a.subjectNames) ? a.subjectNames.map((n) => (typeof n === 'string' ? findSubject(n) : undefined)) : [],
        ),
      ),
    ].filter((s): s is SubjectCode => !!s);

    // per question, when they can be looked up
    const groups = new Map<SubjectCode, { n: number; right: number; topics: Set<string>; subs: Set<string> }>();
    if (details.length && index?.size) {
      for (const d of details) {
        const info = index.get(String(d.questionId));
        const s = info?.subject ?? (subjects.length === 1 ? subjects[0] : undefined);
        if (!s) continue;
        const g = groups.get(s) ?? { n: 0, right: 0, topics: new Set<string>(), subs: new Set<string>() };
        g.n++;
        if (d.isCorrect === true) g.right++;
        if (info?.topic && info.subject === s) g.topics.add(info.topic);
        if (info?.subtopic && info.subject === s) g.subs.add(info.subtopic);
        groups.set(s, g);
      }
    }
    if (!groups.size && subjects.length === 1) {
      const n = details.length || (typeof a.totalQuestions === 'number' ? a.totalQuestions - (Number(a.skippedCount) || 0) : 0);
      const right = details.length
        ? details.filter((d) => d.isCorrect === true).length
        : typeof a.correctCount === 'number'
          ? a.correctCount
          : undefined;
      groups.set(subjects[0], { n, right: right ?? -1, topics: new Set(), subs: new Set() });
    }
    const total = [...groups.values()].reduce((x, g) => x + g.n, 0);
    for (const [subject, g] of groups) {
      if (g.n <= 0) continue;
      out.push({
        id: groups.size > 1 ? `${a.id}:${subject}` : a.id,
        at,
        subject,
        questions: g.n,
        correct: g.right >= 0 ? Math.min(g.right, g.n) : undefined,
        topics: g.topics.size ? [...g.topics].sort() : undefined,
        subtopics: g.subs.size ? [...g.subs].sort() : undefined,
        kind,
        name,
        minutes: seconds > 0 && total ? Math.max(1, Math.round(((seconds / 60) * g.n) / total)) : undefined,
      });
    }
  }
  return out.sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0)).slice(0, KEEP);
}

/**
 * Figures per topic and subtopic from FreeTAS's own record of every question you answered
 * (`atpl_user_q_states_v1_<user>`) and the questions it keeps: available, seen, score of the
 * latest answers, wrong ones still open. Needs the questions to know the topics.
 */
export function statsFromFreetas(states: unknown, index: Map<string, QuestionInfo>): StatRow[] {
  if (!index.size) return [];
  const list = Array.isArray(states)
    ? states
    : isObj(states)
      ? Object.entries(states).map(([k, v]) => (isObj(v) ? { questionId: k, ...v } : v))
      : [];
  const byQ = new Map<string, Obj>();
  for (const st of list)
    if (isObj(st) && (typeof st.questionId === 'string' || typeof st.questionId === 'number')) byQ.set(String(st.questionId), st);
  const rows = new Map<string, { subject: SubjectCode; total: number; seen: number; right: number; wrong: number }>();
  const add = (id: string, subject: SubjectCode, st: Obj | undefined) => {
    const r = rows.get(id) ?? { subject, total: 0, seen: 0, right: 0, wrong: 0 };
    r.total++;
    if (st && Number(st.timesAnswered) > 0) {
      r.seen++;
      if (st.isLastCorrect === true) r.right++;
      else r.wrong++;
    }
    rows.set(id, r);
  };
  for (const [qid, q] of index) {
    if (!q.subject || !q.topic) continue;
    const st = byQ.get(qid);
    add(q.topic, q.subject, st);
    if (q.subtopic) add(q.subtopic, q.subject, st);
  }
  return [...rows].map(([id, r]) => ({
    subject: r.subject,
    id,
    total: r.total,
    seen: r.seen,
    correctPct: r.seen ? Math.round((r.right / r.seen) * 1000) / 10 : undefined,
    wrongOpen: r.wrong,
  }));
}

const parse = (v: unknown): unknown => {
  if (typeof v !== 'string') return v;
  try {
    return JSON.parse(v);
  } catch {
    return undefined;
  }
};

const req = <T>(r: IDBRequest<T>) =>
  new Promise<T>((ok, fail) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });

/** Opens FreeTAS's database only if it is already there: never creates one (that would get in the site's way). */
async function openExisting(name: string): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return null;
  if (typeof indexedDB.databases === 'function') {
    const all = await indexedDB.databases();
    if (!all.some((d) => d.name === name)) return null;
  }
  return new Promise((ok) => {
    const r = indexedDB.open(name);
    r.onupgradeneeded = () => r.transaction?.abort();
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ok(null);
    r.onblocked = () => ok(null);
  });
}

function currentUser(): string | undefined {
  try {
    const raw = localStorage.getItem('atpl_current_user_v1');
    const u = raw ? JSON.parse(raw) : null;
    return isObj(u) && (typeof u.id === 'string' || typeof u.id === 'number') ? String(u.id) : undefined;
  } catch {
    return undefined;
  }
}

let cachedIndex: { keyCount: number; index: Map<string, QuestionInfo> } | null = null;
/** A question list larger than this is not read (it would take too long in the page). */
const MAX_BANK = 120_000_000;

/** What was found, for the extension's window: counts and key names, no values. */
export interface StoreInfo {
  status: 'read' | 'no database' | 'no keyval store' | 'no quiz history' | 'error';
  error?: string;
  /** Key names with the user id hidden, e.g. "atpl_quiz_attempts_v1_:id". */
  keys?: string[];
  records?: number;
  questions?: number;
}

export interface StoreRead {
  ok: boolean;
  attempts: Attempt[];
  /** Figures per topic, when the questions are kept in the browser too. */
  stats: StatRow[];
  info: StoreInfo;
}

const fail = (info: StoreInfo): StoreRead => ({ ok: false, attempts: [], stats: [], info });
const maskKey = (k: string) => k.replace(/_[A-Za-z0-9-]{12,}$/, '_:id').slice(0, 60);

/** Reads FreeTAS's quiz history (and figures) from the browser. */
export async function readFreetasStore(): Promise<StoreRead> {
  let name = 'keyval-store';
  try {
    name = localStorage.getItem('freetas_idb_name') || name;
  } catch {
    /* default name */
  }
  let db: IDBDatabase | null = null;
  try {
    db = await openExisting(name);
    if (!db) return fail({ status: 'no database' });
    if (!db.objectStoreNames.contains('keyval')) return fail({ status: 'no keyval store' });
    const open = db;
    const store = () => open.transaction('keyval', 'readonly').objectStore('keyval');
    const keys = (await req(store().getAllKeys())).map(String);
    const shown = [...new Set(keys.filter((k) => k.startsWith('atpl_')).map(maskKey))].slice(0, 40);
    const user = currentUser();
    let lists = keys.filter((k) => k.startsWith(ATTEMPTS));
    if (user && lists.includes(ATTEMPTS + user)) lists = [ATTEMPTS + user];
    if (!lists.length) return fail({ status: 'no quiz history', keys: shown });

    const records: unknown[] = [];
    const deleted = new Set<string>();
    const states: unknown[] = [];
    for (const k of lists) {
      const uid = k.slice(ATTEMPTS.length);
      const list = parse(await req(store().get(k)));
      if (Array.isArray(list)) records.push(...list);
      const gone = parse(await req(store().get(DELETED + uid)));
      if (Array.isArray(gone)) for (const id of gone) if (typeof id === 'string') deleted.add(id);
      states.push(parse(await req(store().get(STATES + uid))));
    }

    // the questions are only needed to split mixed quizzes and name topics; looked up once per page
    const bankKeys = keys.filter((k) => k.startsWith(BANK));
    if (bankKeys.length && cachedIndex?.keyCount !== keys.length) {
      const index = new Map<string, QuestionInfo>();
      try {
        for (const k of bankKeys) {
          const raw = await req(store().get(k));
          if (typeof raw === 'string' && raw.length > MAX_BANK) continue;
          for (const [id, q] of questionIndex(parse(raw))) index.set(id, q);
        }
      } catch {
        /* without the questions: quizzes of one subject still count */
      }
      cachedIndex = { keyCount: keys.length, index };
    }
    const index = cachedIndex?.index;
    // one user's states (the signed-in one when known)
    const stats = index && states.length === 1 ? statsFromFreetas(states[0], index) : [];
    return {
      ok: true,
      attempts: attemptsFromFreetas(records, deleted, index),
      stats,
      info: { status: 'read', keys: shown, records: records.length, questions: index?.size ?? 0 },
    };
  } catch (e) {
    return fail({ status: 'error', error: String(e instanceof Error ? e.message : e).slice(0, 120) });
  } finally {
    db?.close();
  }
}
