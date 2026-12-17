/**
 * Sync between devices through one private GitHub gist. The token (scope "gist" only) stays in
 * this browser's localStorage; it is never part of the planner data or a backup.
 */
import type { PlannerState } from '../domain/types';
import { exportState, importState } from '../import/jsonBackup';
import { mergeStates, sameData } from './merge';

const FILE = 'atpl-planner.json';
const KEY = 'atplPlanner.gist';
const API = 'https://api.github.com/gists';

export interface GistConfig {
  token: string;
  gistId?: string;
  /** ETag of the gist as last read, so an unchanged gist costs a 304. */
  etag?: string;
  /** When this device last synced (ISO), and the state it then had. */
  syncedAt?: string;
  syncedUpdatedAt?: string;
}

export const loadGistConfig = (): GistConfig | null => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return v && typeof v.token === 'string' ? v : null;
  } catch {
    return null;
  }
};
export const saveGistConfig = (c: GistConfig | null) => (c ? localStorage.setItem(KEY, JSON.stringify(c)) : localStorage.removeItem(KEY));

export class SyncError extends Error {
  constructor(
    message: string,
    readonly kind: 'auth' | 'offline' | 'other',
  ) {
    super(message);
  }
}

async function call(cfg: GistConfig, path: string, init: RequestInit = {}): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(API + path, {
      cache: 'no-store',
      ...init,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new SyncError('No connection to GitHub. Sync continues when you are online.', 'offline');
  }
  if (r.status === 304) return r;
  if (r.status === 401 || r.status === 403)
    throw new SyncError('GitHub refused the token: check that it is valid and has the "gist" scope.', 'auth');
  if (!r.ok) throw new SyncError(`GitHub answered ${r.status}.`, 'other');
  return r;
}

/** Finds the planner's gist among the user's gists, or creates a private one. */
async function ensureGist(cfg: GistConfig, state: PlannerState): Promise<GistConfig> {
  if (cfg.gistId) return cfg;
  const list: { id: string; files: Record<string, unknown> }[] = await (await call(cfg, '?per_page=100')).json();
  const found = list.find((g) => g.files[FILE]);
  if (found) return { ...cfg, gistId: found.id };
  const created = await (
    await call(cfg, '', {
      method: 'POST',
      body: JSON.stringify({ description: 'ATPL Planner data', public: false, files: { [FILE]: { content: exportState(state) } } }),
    })
  ).json();
  return { ...cfg, gistId: created.id, etag: undefined };
}

/** Reads the gist. `null` state: the gist has no planner file yet; `unchanged`: same as last read. */
async function pull(cfg: GistConfig): Promise<{ state: PlannerState | null; text: string | null; etag?: string; unchanged: boolean }> {
  const r = await call(cfg, `/${cfg.gistId}`, cfg.etag ? { headers: { 'If-None-Match': cfg.etag } } : {});
  if (r.status === 304) return { state: null, text: null, etag: cfg.etag, unchanged: true };
  const g = await r.json();
  const file = g.files?.[FILE];
  let text: string | null = null;
  if (file) text = file.truncated ? await (await fetch(file.raw_url, { cache: 'no-store' })).text() : file.content;
  return { state: text ? importState(text) : null, text, etag: r.headers.get('ETag') ?? undefined, unchanged: false };
}

export interface SyncResult {
  cfg: GistConfig;
  /** The merged state to use on this device, or null when nothing came in. */
  state: PlannerState | null;
  pushed: boolean;
}

/**
 * One round: read the gist (cheap when unchanged), merge it with this device's data, and write back
 * only if the gist lacks something. `current` is read again after the network, so changes made
 * meanwhile are kept.
 */
export async function syncRound(cfgIn: GistConfig, current: () => PlannerState): Promise<SyncResult> {
  let cfg = await ensureGist(cfgIn, current());
  const remote = await pull(cfg);
  cfg = { ...cfg, etag: remote.etag };
  const local = current();
  if (remote.unchanged && local.updatedAt === cfg.syncedUpdatedAt)
    return { cfg: { ...cfg, syncedAt: new Date().toISOString() }, state: null, pushed: false };

  // with the gist unchanged since we last merged it, what we have already includes it
  const merged = remote.state ? mergeStates(local, remote.state) : local;
  let pushed = false;
  if (!remote.state || !sameData(merged, remote.state)) {
    const r = await call(cfg, `/${cfg.gistId}`, {
      method: 'PATCH',
      body: JSON.stringify({ files: { [FILE]: { content: exportState(merged) } } }),
    });
    await r.json();
    // our own write changes the gist: read it in full next time
    cfg = { ...cfg, etag: undefined };
    pushed = true;
  }
  return {
    cfg: { ...cfg, syncedAt: new Date().toISOString(), syncedUpdatedAt: merged.updatedAt },
    state: sameData(local, merged) ? null : merged,
    pushed,
  };
}

/** Pulls the gist, merges it with the local state, pushes the result. Returns the merged state. */
export async function syncWithGist(cfgIn: GistConfig, local: PlannerState): Promise<{ state: PlannerState; cfg: GistConfig }> {
  const r = await syncRound(cfgIn, () => local);
  return { state: r.state ?? local, cfg: r.cfg };
}

/** Reads another file of the planner's gist (null when it has none). Needs a gist that sync has found. */
export async function readGistFile(cfg: GistConfig, name: string): Promise<string | null> {
  if (!cfg.gistId) throw new SyncError('Sync has not run on this device yet.', 'other');
  const g = await (await call(cfg, `/${cfg.gistId}`)).json();
  const file = g.files?.[name];
  if (!file) return null;
  return file.truncated ? await (await fetch(file.raw_url, { cache: 'no-store' })).text() : file.content;
}

/** Writes another file of the planner's gist, leaving the planner data alone. */
export async function writeGistFile(cfg: GistConfig, name: string, content: string): Promise<void> {
  if (!cfg.gistId) throw new SyncError('Sync has not run on this device yet.', 'other');
  await (await call(cfg, `/${cfg.gistId}`, { method: 'PATCH', body: JSON.stringify({ files: { [name]: { content } } }) })).json();
}
