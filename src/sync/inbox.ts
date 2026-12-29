/**
 * Results that wait for your yes, passed on through the account. On iPad and iPhone the script hands new tests to the
 * planner in Safari, and a planner on the Home Screen shares nothing with Safari but the account: kept beside the planner
 * data, the tests can be checked on whichever is opened next. Gone once they are dealt with on one of them.
 */
import type { Bank } from '../domain/types';
import { isSyncPayload, type SyncPayload } from '../shared/schema';
import { MAX_DATA, unzipText, zipText } from './cloudData';

export type Waiting = Partial<Record<Bank, SyncPayload>>;

export interface InboxDoc {
  v: 1;
  /** gzip of the payloads as JSON, base64. */
  data: string;
  writtenAt: string;
}

export interface InboxStore {
  read(): Promise<InboxDoc | null>;
  write(d: InboxDoc): Promise<void>;
  remove(): Promise<void>;
}

/** What this browser last put into the account or took from it. */
export interface Seen {
  at: string;
  key: string;
}
const SEEN = 'atplPlanner.inbox';
export const loadSeen = (): Seen | null => {
  try {
    return JSON.parse(localStorage.getItem(SEEN) ?? 'null');
  } catch {
    return null;
  }
};
export const saveSeen = (s: Seen | null) => (s ? localStorage.setItem(SEEN, JSON.stringify(s)) : localStorage.removeItem(SEEN));

const listOf = (w: Waiting) => Object.values(w).filter((p): p is SyncPayload => !!p);
/** The same waiting results give the same text. */
export const keyOf = (w: Waiting) =>
  listOf(w)
    .map((p) => `${p.source} ${p.capturedAt} ${(p.attempts ?? []).map((a) => a.id).sort()}`)
    .sort()
    .join('\n');

/**
 * One round: takes in what another device put there, puts there what waits only here, and clears it once nothing waits
 * here any more. `waiting` is read again after `add`. Returns what was seen, for the next round.
 */
export async function inboxRound(
  store: InboxStore,
  seen: Seen | null,
  waiting: () => Waiting,
  add: (p: SyncPayload) => void,
  now = new Date(),
): Promise<Seen | null> {
  const doc = await store.read();
  if (doc && doc.writtenAt !== seen?.at) {
    const list = await unpack(doc);
    list.forEach(add);
    seen = { at: doc.writtenAt, key: keyOf(Object.fromEntries(list.map((p) => [p.source, p]))) };
  }
  const here = waiting();
  const key = keyOf(here);
  if (!key) {
    if (doc) await store.remove();
    return doc ? null : seen;
  }
  // already there, or dealt with on another device: this one finds out with the planner data
  if (key === seen?.key) return seen;
  const data = await zipText(JSON.stringify(listOf(here)));
  if (data.length > MAX_DATA) return seen;
  const at = now.toISOString();
  await store.write({ v: 1, data, writtenAt: at });
  return { at, key };
}

async function unpack(doc: InboxDoc): Promise<SyncPayload[]> {
  if (doc.v !== 1) return [];
  try {
    const list: unknown = JSON.parse(await unzipText(doc.data));
    return Array.isArray(list) ? list.filter(isSyncPayload) : [];
  } catch {
    return [];
  }
}
