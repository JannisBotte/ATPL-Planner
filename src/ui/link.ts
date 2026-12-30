/**
 * This planner's side of using your devices together (src/link/): while it is open it looks every few seconds which device
 * has ATPLQ in front, sends sets there and takes in finished tests and the counts per question. Off unless you switch it on.
 */
import { create } from 'zustand';
import { bookmarkName } from '../engine/bookmarks';
import { LINK_URL } from '../link/address';
import { Counts } from '../link/counts';
import { LINK_SINCE, LINK_TYPE, type LinkConfig, type PlannerCall, type PlannerReply, type Screen } from '../link/protocol';
import { encodeSet } from '../shared/prepareCode';
import { isSyncPayload, type PreparedSet } from '../shared/schema';
import { usePending, useStore } from '../store/useStore';
import { useAccount } from '../sync/accountSession';
import { useQuestions } from '../sync/questions';
import { isApple } from './push';
import { compareVersions, useExtensionInfo } from './version';

export interface Sent {
  /** The prepared set's id, and where it went. */
  id: string;
  to: Screen;
  at: number;
  state: 'sending' | 'taken' | 'lost';
}
interface LinkState {
  /** Answered lately. */
  ok?: boolean;
  devices: { id: string; name: string }[];
  /** Devices with ATPLQ in front right now. */
  screens: Screen[];
  sent?: Sent;
}
const NONE: LinkState = { devices: [], screens: [] };
export const useLink = create<LinkState>(() => NONE);

/** A set not fetched after this long: the other device is asleep or lost its connection. */
const LOST_MS = 20_000;
const COUNTS_MS = 60_000;
const RETRY_MS = 20_000;

const deviceName = () => (/iPhone/.test(navigator.userAgent) ? 'iPhone' : isApple() ? 'iPad' : 'Computer');
const toScript = (key: string | null) => window.postMessage({ type: LINK_TYPE, key }, location.origin);

let counts = new Counts();
let countsAt = 0;
let queue: Partial<PlannerCall> = {};
let timer: ReturnType<typeof setTimeout> | undefined;
let running = false;
let again = false;
let keyAt = 0;

const wanted = () => {
  const user = useAccount.getState().user;
  return user && useStore.getState().settings.together ? user.uid : null;
};

function poke(ms = 0) {
  clearTimeout(timer);
  timer = setTimeout(() => void round(), ms);
}

/** The names of the bookmark categories, when this planner knows them better than the box. */
function config(box: LinkConfig | undefined): LinkConfig | undefined {
  const { settings, updatedAt } = useStore.getState();
  const mine = {
    names: { later: bookmarkName(settings, 'later'), last: bookmarkName(settings, 'last') },
    auto: settings.autoBookmark === true,
  };
  const at = updatedAt || '0';
  if (box && (box.at >= at || JSON.stringify({ names: box.names, auto: box.auto }) === JSON.stringify(mine))) return undefined;
  return { ...mine, at };
}
let boxConfig: LinkConfig | undefined;
let met = false;

async function post(call: PlannerCall): Promise<PlannerReply> {
  const { signedInUser } = await import('../sync/firebase');
  const user = await signedInUser();
  if (!user) throw new Error('signed out');
  const r = await fetch(LINK_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${await user.getIdToken()}` },
    body: JSON.stringify(call),
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(String(r.status));
  return (await r.json()) as PlannerReply;
}

/** This browser's extension or script has no key for this account that the box still knows. */
function needsKey(uid: string, devices: LinkState['devices']) {
  const { version, linked } = useExtensionInfo.getState();
  if (!version || compareVersions(version, LINK_SINCE) < 0 || Date.now() - keyAt < 30_000) return false;
  return !(linked?.uid === uid && devices.some((d) => d.id === linked.id));
}

async function round(): Promise<void> {
  const uid = wanted();
  if (!uid || document.visibilityState !== 'visible') return;
  if (running) {
    again = true;
    return;
  }
  running = true;
  let wait = RETRY_MS;
  const extra = queue;
  queue = {};
  try {
    const questions = counts.missing(useQuestions.getState().ladder);
    const ask = !!questions || Date.now() - countsAt > COUNTS_MS;
    const sent = useLink.getState().sent;
    const news = met ? config(boxConfig) : undefined;
    const r = await post({
      as: 'planner',
      ...extra,
      ...(ask ? { lv: counts.lv } : {}),
      ...(questions ? { questions } : {}),
      ...(news ? { config: news } : {}),
      ...(sent?.state === 'sending' ? { ask: sent.id } : {}),
    });
    if (wanted() !== uid) return;
    wait = r.wait;
    if (ask) countsAt = Date.now();
    const theirs = counts.answered(r, questions, ask);
    if (theirs) {
      useQuestions.getState().add(theirs);
      if (counts.missing(useQuestions.getState().ladder)) again = true;
    }
    boxConfig = r.config;
    if (!met) again ||= !!config(boxConfig);
    met = true;
    if (r.results) {
      for (const p of r.results.payloads) if (isSyncPayload(p)) usePending.getState().add(p);
      queue.ack = r.results.rev;
      again = true;
      // answers came with it
      countsAt = 0;
    }
    if (r.key) toScript(r.key);
    else if (needsKey(uid, r.devices)) {
      keyAt = Date.now();
      queue.add = deviceName();
      again = true;
    }
    useLink.setState((s) => ({
      ok: true,
      devices: r.devices,
      screens: r.screens,
      sent:
        s.sent?.state === 'sending' && s.sent.id === sent?.id
          ? { ...s.sent, state: r.set === 'taken' ? 'taken' : r.set === 'gone' || Date.now() - s.sent.at > LOST_MS ? 'lost' : 'sending' }
          : s.sent,
    }));
  } catch {
    // what was to be said is said next time
    queue = { ...extra, ...queue };
    useLink.setState((s) => ({
      ok: false,
      screens: [],
      sent: s.sent?.state === 'sending' && Date.now() - s.sent.at > LOST_MS ? { ...s.sent, state: 'lost' } : s.sent,
    }));
  } finally {
    running = false;
    if (again) {
      again = false;
      poke(50);
    } else if (wanted()) poke(useLink.getState().sent?.state === 'sending' ? Math.min(wait, 2_000) : wait);
  }
}

/** Sends a prepared set to the device where ATPLQ is open. */
export function sendSet(to: Screen, set: PreparedSet) {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  queue.send = { to: to.id, id, set: encodeSet(set) };
  useLink.setState({ sent: { id, to, at: Date.now(), state: 'sending' } });
  poke();
}

export function dropDevice(id: string) {
  queue.drop = id;
  if (useExtensionInfo.getState().linked?.id === id) toScript(null);
  // not given a new key right away
  keyAt = Date.now() + 10 * 60_000;
  poke();
}

function reset() {
  clearTimeout(timer);
  counts = new Counts();
  countsAt = keyAt = 0;
  queue = {};
  boxConfig = undefined;
  met = false;
  useLink.setState(NONE, true);
}

/** Before the account is deleted: what the box holds goes first. */
export const emptyBox = () => post({ as: 'planner', off: true }).catch(() => undefined);

/** Switches it on or off for all your devices; off also empties the box. */
export async function setTogether(on: boolean): Promise<void> {
  if (!on) await post({ as: 'planner', off: true });
  useStore.getState().updateSettings({ together: on });
}

/** Follows sign-in, the setting and the screen. Returns a function that stops it. */
export function startLink(): () => void {
  let uid: string | null = null;
  const check = () => {
    const now = wanted();
    if (now === uid) return;
    // signed out, or switched off here or on another device: this device's key goes, too
    if (uid && !now) {
      toScript(null);
      // switched off on another device while this planner was open: nothing it left since then stays
      if (useAccount.getState().user) void post({ as: 'planner', off: true }).catch(() => {});
    }
    uid = now;
    reset();
    if (uid) poke();
  };
  const off = [
    useAccount.subscribe(check),
    useStore.subscribe(check),
    useQuestions.subscribe(() => uid && !running && counts.missing(useQuestions.getState().ladder) && poke(1_000)),
    // the extension or script says hello
    useExtensionInfo.subscribe((s, p) => uid && s.version !== p.version && poke()),
  ];
  const onShow = () => document.visibilityState === 'visible' && poke();
  document.addEventListener('visibilitychange', onShow);
  check();
  return () => {
    off.forEach((f) => f());
    document.removeEventListener('visibilitychange', onShow);
    clearTimeout(timer);
  };
}

/** Where a set goes when another device has ATPLQ open: that one first; null when it is only here or nowhere. */
export function otherScreen(screens: Screen[], here: string | undefined): Screen | null {
  return screens.find((s) => s.id !== here && s.state === 'ready') ?? null;
}
