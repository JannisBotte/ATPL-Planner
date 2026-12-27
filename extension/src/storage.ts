/** Pending payloads, one per source, kept until the planner page confirms it has them. */
import type { Bank } from '../../src/domain/types';
import { mergeAttempts, type SyncPayload } from '../../src/shared/schema';
import type { StoreInfo } from './freetasStore';

const KEY = 'pending';

export async function getPending(): Promise<Partial<Record<Bank, SyncPayload>>> {
  const v = await chrome.storage.local.get(KEY);
  return (v[KEY] as Partial<Record<Bank, SyncPayload>>) ?? {};
}

/** Merges new rows into the pending payload of a source (newer rows replace older ones by id). */
export async function queue(p: SyncPayload, again = false) {
  const all = await getPending();
  const old = all[p.source];
  const rows = new Map((old?.stats ?? []).map((r) => [r.id, r]));
  for (const r of p.stats ?? []) rows.set(r.id, r);
  all[p.source] = {
    ...p,
    stats: [...rows.values()],
    exams: p.exams ?? old?.exams,
    timetable: p.timetable ?? old?.timetable,
    attempts: mergeAttempts(old?.attempts, p.attempts),
  };
  await chrome.storage.local.set({ [KEY]: all, lastCapture: { ...(await lastCapture()), [p.source]: p.capturedAt } });
  if (again) return;
  // ATPLQ and FreeTAS save at the same moment ("Update now" asks both): the later one wrote without this one's figures
  const other: Bank = p.source === 'atplq' ? 'freetas' : 'atplq';
  await new Promise((r) => setTimeout(r, 300));
  const now = await getPending();
  if (!now[p.source] && now[other] && now[other]!.capturedAt !== all[other]?.capturedAt) await queue(p, true);
}

/** Takes out what the planner confirmed; figures that came in after they were sent stay for the next time. */
export async function clearPending(sent: Partial<Record<Bank, string>>) {
  const all = await getPending();
  for (const b of Object.keys(all) as Bank[]) if (all[b]?.capturedAt === sent[b]) delete all[b];
  await chrome.storage.local.set({ [KEY]: all });
}

export async function lastCapture(): Promise<Partial<Record<Bank, string>>> {
  const v = await chrome.storage.local.get('lastCapture');
  return (v.lastCapture as Partial<Record<Bank, string>>) ?? {};
}

/** What the reader saw on a bank's site: for the popup, so you can tell it is working. Values are not kept. */
export interface Diag {
  lastVisit: string;
  pages: string[];
  netRows: number;
  domRows: number;
  shapes: Record<string, unknown>;
  lines: string[];
  /** Addresses loaded again to stay current. */
  again?: string[];
  /** What the site keeps in the browser: counts only. */
  store?: StoreInfo & { attempts: number; topics: number };
  /** Finished tests seen in the site's data (ATPLQ). */
  tests?: number;
}

/** Long id-like path parts are hidden. */
const maskPath = (p: string) =>
  p
    .split('/')
    .map((x) => (x.length > 12 && (x.match(/\d/g)?.length ?? 0) >= 3 && !x.includes('.') ? ':id' : x))
    .join('/');

let lastDiag = '';
export async function noteVisit(source: Bank, d: Omit<Diag, 'lastVisit' | 'pages'> & { page: string }) {
  const key = JSON.stringify(d);
  if (key === lastDiag) return;
  lastDiag = key;
  const all = await getDiag();
  const old = all[source];
  const page = maskPath(d.page);
  all[source] = {
    lastVisit: new Date().toISOString(),
    pages: [page, ...(old?.pages ?? []).filter((p) => p !== page)].slice(0, 10),
    netRows: d.netRows,
    domRows: d.domRows,
    shapes: { ...old?.shapes, ...Object.fromEntries(Object.entries(d.shapes).map(([k, v]) => [maskPath(k), v])) },
    lines: d.lines.length ? d.lines : (old?.lines ?? []),
    again: (d.again ?? []).map(maskPath),
    store: d.store,
    tests: d.tests,
  };
  // keep the outline small
  const keys = Object.keys(all[source]!.shapes);
  for (const k of keys.slice(0, Math.max(0, keys.length - 30))) delete all[source]!.shapes[k];
  await chrome.storage.local.set({ diag: all });
}

export async function getDiag(): Promise<Partial<Record<Bank, Diag>>> {
  const v = await chrome.storage.local.get('diag');
  return (v.diag as Partial<Record<Bank, Diag>>) ?? {};
}

export async function clearDiag() {
  await chrome.storage.local.set({ diag: {} });
}

/** When a bank's page was last looked at, new figures or not (at most every 30 s written). */
let lastCheck = 0;
export async function noteCheck(source: Bank) {
  if (Date.now() - lastCheck < 30_000) return;
  lastCheck = Date.now();
  const v = await chrome.storage.local.get('checked');
  await chrome.storage.local.set({ checked: { ...(v.checked as object), [source]: new Date().toISOString() } });
}

export async function lastChecked(): Promise<Partial<Record<Bank, string>>> {
  const v = await chrome.storage.local.get('checked');
  return (v.checked as Partial<Record<Bank, string>>) ?? {};
}
