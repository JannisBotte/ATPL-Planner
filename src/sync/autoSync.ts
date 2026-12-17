/**
 * Keeps this device in step with the others without a button: a sync round when the planner opens or
 * comes back to the screen, a few seconds after each change, when the connection returns and every few
 * minutes while it is open. Only one round runs at a time; a change during a round leads to another.
 */
import { create } from 'zustand';
import { snapshot, useStore } from '../store/useStore';
import { loadGistConfig, saveGistConfig, SyncError, syncRound } from './gistSync';
import { mergeStates } from './merge';

export type SyncState = 'off' | 'syncing' | 'ok' | 'offline' | 'error';

interface SyncStatus {
  state: SyncState;
  /** Last successful round (ISO). */
  at?: string;
  message?: string;
  /** What the last round brought in or sent. */
  last?: { pulled: boolean; pushed: boolean };
}

export const useSyncStatus = create<SyncStatus>(() => {
  const cfg = loadGistConfig();
  return { state: cfg ? 'ok' : 'off', at: cfg?.syncedAt };
});

const AFTER_CHANGE_MS = 3000;
export const EVERY_MS = 5 * 60 * 1000;

let running: Promise<void> | null = null;
let again = false;

/** Runs a sync round now (or right after the one in progress). Resolves when done. */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await round();
    } while (again);
  })().finally(() => (running = null));
  return running;
}

async function round() {
  const cfg = loadGistConfig();
  if (!cfg) return useSyncStatus.setState({ state: 'off', message: undefined });
  useSyncStatus.setState({ state: 'syncing' });
  try {
    const r = await syncRound(cfg, () => snapshot(useStore.getState()));
    // the token may have been removed while we waited
    if (!loadGistConfig()) return useSyncStatus.setState({ state: 'off' });
    if (r.state) {
      // merge once more with what is on this device now, so a change made during the round stays
      const merged = mergeStates(snapshot(useStore.getState()), r.state);
      useStore.getState().replaceAll(merged);
      r.cfg.syncedUpdatedAt = merged.updatedAt;
    }
    saveGistConfig(r.cfg);
    useSyncStatus.setState({ state: 'ok', at: r.cfg.syncedAt, message: undefined, last: { pulled: !!r.state, pushed: r.pushed } });
  } catch (e) {
    const offline = e instanceof SyncError && e.kind === 'offline';
    useSyncStatus.setState({
      state: offline ? 'offline' : 'error',
      message: e instanceof Error ? e.message : 'Sync failed.',
    });
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;

/** Starts automatic sync for this page. Returns a function that stops it. */
export function startAutoSync(): () => void {
  const soon = (ms = AFTER_CHANGE_MS) => {
    clearTimeout(timer);
    timer = setTimeout(() => void syncNow(), ms);
  };
  // coming back to the planner: a round, unless one just ran
  const fresh = () => {
    const at = useSyncStatus.getState().at;
    return !!at && Date.now() - Date.parse(at) < 20_000;
  };
  const onShow = () => {
    if (document.visibilityState === 'visible') {
      if (!fresh()) void syncNow();
    }
    // leaving the page: send a change that is still waiting
    else if (timer && loadGistConfig()?.syncedUpdatedAt !== useStore.getState().updatedAt) {
      clearTimeout(timer);
      void syncNow();
    }
  };
  const onOnline = () => void syncNow();
  const onFocus = () => !fresh() && void syncNow();
  const unsub = useStore.subscribe((s, prev) => {
    if (s.updatedAt === prev.updatedAt || !loadGistConfig()) return;
    // a state that came from the sync itself needs no round
    if (s.updatedAt === loadGistConfig()?.syncedUpdatedAt) return;
    soon();
  });
  const every = setInterval(() => document.visibilityState === 'visible' && void syncNow(), EVERY_MS);
  document.addEventListener('visibilitychange', onShow);
  window.addEventListener('online', onOnline);
  window.addEventListener('focus', onFocus);
  void syncNow();
  return () => {
    unsub();
    clearInterval(every);
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onShow);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('focus', onFocus);
  };
}
