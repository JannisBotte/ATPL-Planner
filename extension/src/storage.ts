/** Pending payloads, one per source, kept until the planner page confirms it has them. */
import type { Bank } from '../../src/domain/types';
import type { SyncPayload } from '../../src/shared/schema';

const KEY = 'pending';

export async function getPending(): Promise<Partial<Record<Bank, SyncPayload>>> {
  const v = await chrome.storage.local.get(KEY);
  return (v[KEY] as Partial<Record<Bank, SyncPayload>>) ?? {};
}

/** Merges new rows into the pending payload of a source (newer rows replace older ones by id). */
export async function queue(p: SyncPayload) {
  const all = await getPending();
  const old = all[p.source];
  const rows = new Map((old?.stats ?? []).map((r) => [r.id, r]));
  for (const r of p.stats ?? []) rows.set(r.id, r);
  all[p.source] = {
    ...p,
    stats: [...rows.values()],
    exams: p.exams ?? old?.exams,
    timetable: p.timetable ?? old?.timetable,
  };
  await chrome.storage.local.set({ [KEY]: all, lastCapture: { ...(await lastCapture()), [p.source]: p.capturedAt } });
}

export async function clearPending() {
  await chrome.storage.local.set({ [KEY]: {} });
}

export async function lastCapture(): Promise<Partial<Record<Bank, string>>> {
  const v = await chrome.storage.local.get('lastCapture');
  return (v.lastCapture as Partial<Record<Bank, string>>) ?? {};
}
