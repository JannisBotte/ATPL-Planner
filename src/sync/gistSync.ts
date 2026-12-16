/**
 * Sync between devices through one private GitHub gist. The token (scope "gist" only) stays in
 * this browser's localStorage; it is never part of the planner data or a backup.
 */
import type { PlannerState } from '../domain/types';
import { exportState, importState } from '../import/jsonBackup';
import { mergeStates } from './merge';

const FILE = 'atpl-planner.json';
const KEY = 'atplPlanner.gist';
const API = 'https://api.github.com/gists';

export interface GistConfig {
  token: string;
  gistId?: string;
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

async function call(cfg: GistConfig, path: string, init: RequestInit = {}) {
  const r = await fetch(API + path, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  if (!r.ok)
    throw new Error(
      r.status === 401 ? 'GitHub refused the token: check that it is valid and has the "gist" scope.' : `GitHub answered ${r.status}.`,
    );
  return r.json();
}

/** Finds the planner's gist among the user's gists, or creates a private one. */
async function ensureGist(cfg: GistConfig, state: PlannerState): Promise<GistConfig> {
  if (cfg.gistId) return cfg;
  const list: { id: string; files: Record<string, unknown> }[] = await call(cfg, '?per_page=100');
  const found = list.find((g) => g.files[FILE]);
  if (found) return { ...cfg, gistId: found.id };
  const created = await call(cfg, '', {
    method: 'POST',
    body: JSON.stringify({ description: 'ATPL Planner data', public: false, files: { [FILE]: { content: exportState(state) } } }),
  });
  return { ...cfg, gistId: created.id };
}

/** Pulls the gist, merges it with the local state, pushes the result. Returns the merged state. */
export async function syncWithGist(cfgIn: GistConfig, local: PlannerState): Promise<{ state: PlannerState; cfg: GistConfig }> {
  const cfg = await ensureGist(cfgIn, local);
  const g = await call(cfg, `/${cfg.gistId}`);
  const file = g.files?.[FILE];
  let remote: PlannerState | null = null;
  if (file) {
    const text = file.truncated ? await (await fetch(file.raw_url)).text() : file.content;
    remote = importState(text);
  }
  const merged = remote ? mergeStates(local, remote) : local;
  await call(cfg, `/${cfg.gistId}`, { method: 'PATCH', body: JSON.stringify({ files: { [FILE]: { content: exportState(merged) } } }) });
  return { state: merged, cfg };
}
