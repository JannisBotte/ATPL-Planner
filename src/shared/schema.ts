/**
 * Data the browser extension sends to the planner. Shared by the extension and the web app;
 * bump SYNC_SCHEMA when the shape changes.
 */
import type { Bank, Exam, ResultPart, SubjectCode, TimetableEntry } from '../domain/types';

export const SYNC_SCHEMA = 1;
export const MESSAGE_TYPE = 'atpl-planner/sync';

export interface StatRow {
  subject: SubjectCode;
  /** Topic id ('050-09') or subtopic id ('050-09-01'), EASA numbering. */
  id: string;
  total: number;
  seen: number;
  correctPct?: number;
  wrongOpen?: number;
  /** Questions per progress test, as the bank's filter shows them for that PT, e.g. { PT5: 50 }. */
  pts?: Record<string, number>;
}

/** One finished quiz or test as the bank recorded it, for one subject (a mixed test gives one per subject). */
export interface Attempt {
  /** The bank's own id, with the subject when a test was split. */
  id: string;
  /** When it was finished (ISO timestamp), as the bank recorded it. */
  at: string;
  subject: SubjectCode;
  questions: number;
  correct?: number;
  /** EASA topic and subtopic ids of the questions, if the bank tells them. */
  topics?: string[];
  subtopics?: string[];
  /** What kind of set it was, in planner terms. */
  kind?: 'practice' | 'review' | 'wrong' | 'exam' | 'preview';
  /** The bank's own name for it, e.g. a progress test. */
  name?: string;
  minutes?: number;
  /** Questions left unanswered, if the bank tells them. */
  skipped?: number;
  /** Answers per topic or subtopic (EASA ids), if the bank tells them. */
  parts?: ResultPart[];
  /** A test over your bookmarks: it comes on top of a set's own tests. */
  marked?: boolean;
  /** Only the summary was seen (e.g. a list of recent tests): a full record of the same quiz replaces it. */
  partial?: boolean;
}

export interface SyncPayload {
  schema: number;
  source: Bank;
  capturedAt: string; // ISO timestamp
  stats?: StatRow[];
  exams?: Exam[];
  timetable?: TimetableEntry[];
  /**
   * Finished quizzes with their times, when the bank keeps a history the extension can read.
   * When present (even empty), answers are taken from here and not from changes in the figures.
   */
  attempts?: Attempt[];
}

/**
 * How well each question sits (src/shared/ladder.ts), both ways: the extension hands over what it counted, the planner
 * what the account knows from other devices, with your names for the bookmark categories and whether to set them for you.
 */
export const QUESTIONS_TYPE = 'atpl-planner/questions';
export interface QuestionsMessage {
  type: typeof QUESTIONS_TYPE;
  from: 'extension' | 'planner';
  questions: Record<string, string>;
  names?: { later: string | null; last: string | null };
  auto?: boolean;
  /** Where wrong calculations and charts go; missing: nowhere. */
  sort?: { calc: string | null; chart: string | null };
}

export interface SyncMessage {
  type: typeof MESSAGE_TYPE;
  payloads: SyncPayload[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

export function isSyncPayload(v: unknown): v is SyncPayload {
  return (
    isObj(v) &&
    v.schema === SYNC_SCHEMA &&
    (v.source === 'atplq' || v.source === 'freetas') &&
    typeof v.capturedAt === 'string' &&
    (v.stats === undefined ||
      (Array.isArray(v.stats) &&
        v.stats.every((r) => isObj(r) && typeof r.id === 'string' && typeof r.total === 'number' && typeof r.seen === 'number'))) &&
    (v.attempts === undefined || (Array.isArray(v.attempts) && v.attempts.every(isAttempt)))
  );
}

export function isAttempt(a: unknown): a is Attempt {
  return (
    isObj(a) &&
    typeof a.id === 'string' &&
    typeof a.at === 'string' &&
    !Number.isNaN(Date.parse(a.at)) &&
    typeof a.subject === 'string' &&
    typeof a.questions === 'number' &&
    a.questions > 0
  );
}

/** Attempts by id, the newer list winning; undefined when neither read had any. */
export function mergeAttempts(a?: Attempt[], b?: Attempt[]): Attempt[] | undefined {
  if (!a && !b) return undefined;
  const m = new Map((a ?? []).map((x) => [x.id, x]));
  for (const x of b ?? []) if (!(x.partial && m.has(x.id) && !m.get(x.id)!.partial)) m.set(x.id, x);
  return [...m.values()].sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0)).slice(0, 200);
}

/** What was read later added to what still waits: newer figures win, tests are kept by id. */
export function mergePayload(old: SyncPayload | undefined, p: SyncPayload): SyncPayload {
  const newer = !old || old.capturedAt <= p.capturedAt ? p : old;
  const rows = new Map((old?.stats ?? []).map((r) => [r.id, r]));
  if (newer === p) for (const r of p.stats ?? []) rows.set(r.id, r);
  return {
    ...newer,
    stats: [...rows.values()],
    exams: p.exams ?? old?.exams,
    timetable: p.timetable ?? old?.timetable,
    attempts: mergeAttempts(old?.attempts, p.attempts),
  };
}

/** The planner asks the extension to load a calendar link the browser would block (no CORS). */
export const FETCH_TYPE = 'atpl-planner/fetch-calendar';
export interface FetchRequest {
  type: typeof FETCH_TYPE;
  id: string;
  url: string;
}
export interface FetchReply {
  type: `${typeof FETCH_TYPE}/reply`;
  id: string;
  ok: boolean;
  text?: string;
  error?: string;
}

/** The planner asks the extension to prepare a set in the bank: ATPLQ's New Test form, filled in; you click Start Test. */
export const PREPARE_TYPE = 'atpl-planner/prepare';
/** Extension versions from this one on can prepare a set. */
export const PREPARE_SINCE = '0.8.0';
export interface PreparedSet {
  bank: 'atplq';
  /** Subject code, e.g. '050'. */
  subject: string;
  /** Topic ids ('050-01'); subtopic ids ('050-01-02') when the set names them. */
  topics: string[];
  subtopics?: string[];
  /** How many questions the test should hold; 0 for all that match (e.g. every wrong answer). */
  questions: number;
  /** What to pick under My progress, by its words in ATPLQ; empty for none. */
  progress: string;
  /** With progress "Bookmarked questions": only these categories. */
  bookmarks?: string[];
  /** Tick "Only Real Exam Questions". */
  realExam: boolean;
  /** Countries and authorities to choose, as Settings names them (e.g. 'Germany (LBA)'). */
  countries?: string[];
  /** Study or Exam. */
  kind: 'study' | 'exam';
  /** For the banner, e.g. 'MET 050-01, 050-06 · 80 questions'. */
  label: string;
  /** When it was asked for (ms since 1970); stale after a while. */
  at: number;
}
export interface PrepareRequest {
  type: typeof PREPARE_TYPE;
  set: PreparedSet;
}
