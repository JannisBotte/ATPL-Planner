/**
 * Keeps this device in step with the others without a button: a sync round when the planner opens or
 * comes back to the screen, a few seconds after each change, when the connection returns and every few
 * minutes while it is open. Only one round runs at a time; a change during a round leads to another.
 */
import { create } from 'zustand';
import type { PlannerState } from '../domain/types';
import { snapshot, usePending, useStore } from '../store/useStore';
import { accountRound, dataOwner, loadAccount, saveAccount, setDataOwner } from './accountSync';
import { loadGistConfig, saveGistConfig, SyncError, syncRound } from './gistSync';
import { inboxRound, keyOf, loadSeen, saveSeen } from './inbox';
import { mergeStates } from './merge';
import { questionsRound, useQuestions } from './questions';

/** Sync is on: an account is signed in on this device, or a gist is connected. */
export const syncOn = () => !!loadAccount() || !!loadGistConfig();
/** The state this device last synced, by whichever way. */
const syncedUpdatedAt = () => loadAccount()?.syncedUpdatedAt ?? loadGistConfig()?.syncedUpdatedAt;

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
  const at = loadAccount()?.syncedAt ?? loadGistConfig()?.syncedAt;
  return { state: syncOn() ? 'ok' : 'off', at };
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

/** Takes a state that came in, merged once more with what is on this device now, so a change made during the round stays. */
function takeIn(state: PlannerState, replace = false): string {
  const merged = replace ? state : mergeStates(snapshot(useStore.getState()), state);
  useStore.getState().replaceAll(merged);
  // today's plan goes with the data that came in at once, also when its date of change is still this device's own
  useStore.getState().refreshToday();
  return merged.updatedAt;
}

async function round() {
  if (!syncOn()) return useSyncStatus.setState({ state: 'off', message: undefined });
  useSyncStatus.setState({ state: 'syncing' });
  let pulled = false;
  let pushed = false;
  const acc = loadAccount();
  if (acc) {
    try {
      const { cloudStore, inboxStore, questionsStore } = await import('./firebase');
      // another account used this browser last: its data is not taken into this one
      const owner = dataOwner();
      const adopt = !acc.syncedAt && !!owner && owner !== acc.uid;
      const r = await accountRound(acc, await cloudStore(), () => snapshot(useStore.getState()), adopt);
      if (loadAccount()?.uid !== acc.uid) return; // signed out meanwhile
      if (r.state) r.cfg.syncedUpdatedAt = takeIn(r.state, adopt);
      saveAccount(r.cfg);
      setDataOwner(acc.uid);
      // what still waited here belongs to whoever used this browser before
      if (adopt) usePending.getState().clear();
      if (passesOn()) {
        const box = await inboxStore();
        if (loadAccount()?.uid !== acc.uid) return;
        // the planner data is safe already: without this, the results just wait here
        await inboxRound(
          box,
          loadSeen(),
          () => usePending.getState().payloads,
          (p) => usePending.getState().add(p),
        ).then(saveSeen, () => {});
      }
      // the planner data is safe already: without this, the counts just wait for the next round
      await questionsStore()
        .then((q) => questionsRound(q, adopt))
        .catch(() => {});
      if (loadAccount()?.uid !== acc.uid) return;
      pulled ||= !!r.state;
      pushed ||= r.pushed;
      // the account holds everything now: GitHub gist sync, from before accounts, ends on this device
      if (loadGistConfig()) saveGistConfig(null);
      return useSyncStatus.setState({ state: 'ok', at: r.cfg.syncedAt, message: undefined, last: { pulled, pushed } });
    } catch (e) {
      const { accountError } = await import('./firebase');
      const code = (e as { code?: string })?.code;
      const offline = code === 'unavailable' || code === 'auth/network-request-failed' || !navigator.onLine;
      return useSyncStatus.setState({ state: offline ? 'offline' : 'error', message: accountError(e) });
    }
  }
  const cfg = loadGistConfig();
  if (!cfg) return;
  try {
    const r = await syncRound(cfg, () => snapshot(useStore.getState()));
    // the token may have been removed while we waited
    if (!loadGistConfig()) return useSyncStatus.setState({ state: 'off' });
    if (r.state) r.cfg.syncedUpdatedAt = takeIn(r.state);
    saveGistConfig(r.cfg);
    useSyncStatus.setState({
      state: 'ok',
      at: r.cfg.syncedAt,
      message: undefined,
      last: { pulled: pulled || !!r.state, pushed: pushed || r.pushed },
    });
  } catch (e) {
    const offline = e instanceof SyncError && e.kind === 'offline';
    useSyncStatus.setState({
      state: offline ? 'offline' : 'error',
      message: e instanceof Error ? e.message : 'Sync failed.',
    });
  }
}

/** The results waiting here are in the account: the planner on the Home Screen can show them. */
export const passedOn = () => keyOf(usePending.getState().payloads) === loadSeen()?.key;

/** Results to check go through the account: only with the Safari script or devices used together
 * is there a planner that cannot see them itself. */
const passesOn = () => {
  const { safariScript, together } = useStore.getState().settings;
  return !!loadAccount() && (!!safariScript || !!together);
};

let timer: ReturnType<typeof setTimeout> | undefined;

/** Starts automatic sync for this page. Returns a function that stops it. */
export function startAutoSync(): () => void {
  const soon = (ms = AFTER_CHANGE_MS) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      void syncNow();
    }, ms);
  };
  // coming back to the planner: a round, unless one just ran
  const fresh = () => {
    const at = useSyncStatus.getState().at;
    return !!at && Date.now() - Date.parse(at) < 5_000;
  };
  const onShow = () => {
    if (document.visibilityState === 'visible') {
      if (!fresh()) void syncNow();
    }
    // leaving the page: send what is still waiting
    else if (timer) {
      clearTimeout(timer);
      timer = undefined;
      void syncNow();
    }
  };
  const onOnline = () => void syncNow();
  const onFocus = () => !fresh() && void syncNow();
  const unsub = useStore.subscribe((s, prev) => {
    if (s.updatedAt === prev.updatedAt || !syncOn()) return;
    // a state that came from the sync itself needs no round
    if (s.updatedAt === syncedUpdatedAt()) return;
    soon();
  });
  // new results to check, or checked: the other devices hear of it
  const unsubPending = usePending.subscribe((s, prev) => {
    if (s.payloads !== prev.payloads && passesOn()) soon(500);
  });
  // answers counted on this device: the others hear of it, also when they come in while a round runs
  const unsubQuestions = useQuestions.subscribe(() => syncOn() && soon(500));
  const every = setInterval(() => document.visibilityState === 'visible' && void syncNow(), EVERY_MS);
  document.addEventListener('visibilitychange', onShow);
  window.addEventListener('online', onOnline);
  window.addEventListener('focus', onFocus);
  void syncNow();
  return () => {
    unsub();
    unsubPending();
    unsubQuestions();
    clearInterval(every);
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onShow);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('focus', onFocus);
  };
}
