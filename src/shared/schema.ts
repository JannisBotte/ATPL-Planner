/**
 * Data the browser extension sends to the planner. Shared by the extension and the web app;
 * bump SYNC_SCHEMA when the shape changes.
 */
import type { Bank, Exam, SubjectCode, TimetableEntry } from '../domain/types';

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
}

export interface SyncPayload {
  schema: number;
  source: Bank;
  capturedAt: string; // ISO timestamp
  stats?: StatRow[];
  exams?: Exam[];
  timetable?: TimetableEntry[];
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
        v.stats.every((r) => isObj(r) && typeof r.id === 'string' && typeof r.total === 'number' && typeof r.seen === 'number')))
  );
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
