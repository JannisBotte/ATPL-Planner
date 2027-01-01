/**
 * On ATPLQ and FreeTAS, once you use your devices together (Settings in the planner): tells the planner's service that
 * ATPLQ is open here, fetches a set prepared on another device, and hands over finished tests and the counts per question.
 * Only while the page is in front, with a key that can do nothing else (src/link/protocol.ts).
 */
import { LINK_URL } from '../../src/link/address';
import { Counts } from '../../src/link/counts';
import { KEY, type BankCall, type BankReply } from '../../src/link/protocol';
import { mergeLadders, sameLadder } from '../../src/shared/ladder';
import { decodeSet } from '../../src/shared/prepareCode';
import type { PreparedSet, SyncPayload } from '../../src/shared/schema';
import type { Bank } from '../../src/domain/types';
import { note } from './banner';
import { clearPending, getPending } from './storage';
import { storedLadder } from './studyWatch';

export const LINK_KEY = 'linkKey';
/** Results could not be handed over last time: Safari then offers its button again. */
export const LINK_FAILED = 'linkFailed';
const SENT = 'linkSent';
const RETRY_MS = 30_000;
/** How long new results wait for a planner in this browser to take them first. */
const SETTLE_MS = 2_500;
/** Counts are fetched this often at most. */
const COUNTS_MS = 60_000;

export interface LinkPage {
  state(): BankCall['state'];
  /** Fills in a set from another device. */
  onSet?(set: PreparedSet): Promise<void>;
}

/** Same rows and tests, same text: when it was read does not count. */
export function contentKey(p: SyncPayload): string {
  const s = JSON.stringify([p.stats, p.exams, p.timetable, p.attempts]);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) % 9007199254740881;
  return `${s.length}.${h.toString(36)}`;
}

type Gm = { xmlHttpRequest?: (d: Record<string, unknown>) => unknown };
declare const GM: Gm | undefined;

/** The page's own rules stop a plain request: found out once, not each time. */
let blocked = false;

/** Posts to the service; in Safari by way of the Userscripts app when the page does not allow it. */
async function post(key: string, call: BankCall, last = false): Promise<{ status: number; body: unknown }> {
  const body = JSON.stringify(call);
  const headers = { 'content-type': 'application/json', authorization: `Bearer ${key}` };
  const send = typeof GM !== 'undefined' ? GM?.xmlHttpRequest : undefined;
  try {
    if (blocked) throw new Error('blocked');
    // a page about to close may still send up to 64 KB
    const r = await fetch(LINK_URL, { method: 'POST', headers, body, credentials: 'omit', keepalive: last && body.length < 60_000 });
    return { status: r.status, body: await r.json() };
  } catch (e) {
    if (!send) throw e;
    return new Promise((done, fail) => {
      const lost = () => fail(new Error('no connection'));
      void send({
        method: 'POST',
        url: LINK_URL,
        headers,
        data: body,
        timeout: 15_000,
        onload: (r: { status: number; responseText: string }) => {
          try {
            done({ status: r.status, body: JSON.parse(r.responseText) });
            blocked = true;
          } catch {
            lost();
          }
        },
        onerror: lost,
        ontimeout: lost,
      });
    });
  }
}

let tryNow = async () => {};
/** Sends what waits here now; true once it is out. */
export async function sendNow(): Promise<boolean> {
  await tryNow();
  return !(await chrome.storage.local.get(LINK_FAILED))[LINK_FAILED];
}

export function startLink(page: LinkPage) {
  let key: string | null = null;
  let counts = new Counts();
  let countsAt = 0;
  let touched = Date.now();
  let timer: number | undefined;
  let running = false;
  let again = false;
  let took: string | undefined;
  let done = '';

  const soon = (ms: number) => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void round(), ms);
  };
  const front = () => document.visibilityState === 'visible';

  /** What waits here and was not handed over yet; what was, is cleared. */
  async function results() {
    const pending = await getPending();
    const kept = ((await chrome.storage.local.get(SENT))[SENT] ?? {}) as Record<string, string>;
    const all = Object.values(pending).filter((p): p is SyncPayload => !!p);
    const news = all.filter((p) => kept[p.source] !== contentKey(p));
    const old = all.filter((p) => !news.includes(p));
    if (old.length) await clearPending(stamps(old));
    return { news, kept };
  }
  const stamps = (l: SyncPayload[]) => Object.fromEntries(l.map((p) => [p.source, p.capturedAt])) as Partial<Record<Bank, string>>;

  async function round() {
    if (!key) return;
    // in the background this page is no screen, but what it found still goes out
    const bye = !front();
    if (running) {
      again = true;
      return;
    }
    running = true;
    const used = key;
    let wait = RETRY_MS;
    try {
      const { news, kept } = await results();
      const mine = await storedLadder();
      const questions = counts.missing(mine);
      const ask = !!questions || (!bye && Date.now() - countsAt > COUNTS_MS);
      const mark = took;
      const call: BankCall = {
        as: 'bank',
        state: page.state(),
        idle: Math.round((Date.now() - touched) / 1000),
        ...(ask ? { lv: counts.lv } : {}),
        ...(questions ? { questions } : {}),
        ...(mark ? { took: mark } : {}),
        ...(news.length ? { results: news } : {}),
        ...(bye ? { bye } : {}),
      };
      const r = await post(used, call, bye);
      if (key !== used) return;
      if (r.status === 401) {
        // switched off, or this device was taken off the list
        await chrome.storage.local.set({ [LINK_KEY]: null, [LINK_FAILED]: false });
        return;
      }
      if (r.status !== 200) throw new Error(String(r.status));
      const b = r.body as BankReply;
      wait = b.wait;
      if (took === mark) took = undefined;
      if (ask) countsAt = Date.now();
      const theirs = counts.answered(b, questions, ask);
      if (theirs) {
        const now = await storedLadder();
        const all = mergeLadders(now, theirs);
        if (!sameLadder(now, all)) await chrome.storage.local.set({ questionLadder: all });
        // answers from before the devices were linked
        if (counts.missing(all)) again = true;
      }
      if (b.config) {
        const { names, auto, sort } = b.config;
        const text = JSON.stringify({ names, auto, sort });
        const old = (await chrome.storage.local.get('markConfig')).markConfig;
        if (JSON.stringify(old) !== text) await chrome.storage.local.set({ markConfig: JSON.parse(text) });
      }
      if (news.length) {
        await chrome.storage.local.set({ [SENT]: { ...kept, ...Object.fromEntries(news.map((p) => [p.source, contentKey(p)])) } });
        await clearPending(stamps(news));
        // a test just finished: say that it is on its way; what was read again from before needs no word
        const fresh = news.flatMap((p) => p.attempts ?? []).filter((a) => Date.now() - Date.parse(a.at) < 10 * 60_000);
        const id = fresh.map((a) => a.id).join();
        if (id && id !== done && front()) {
          const box = note('Sent to your planner', 'The result waits there to be checked.');
          window.setTimeout(() => box.remove(), 6000);
        }
        if (id) done = id;
      }
      await failed(false);
      if (b.set && page.onSet && b.set.id !== mark && page.state() === 'ready') {
        const set = decodeSet(b.set.set);
        took = b.set.id;
        again = true;
        // this device's clock counts
        if (set) void page.onSet({ ...set, at: Date.now() });
      }
    } catch {
      await failed(true);
    } finally {
      running = false;
      if (again && key) {
        again = false;
        soon(50);
      } else if (key && front()) soon(wait);
    }
  }
  const failed = async (v: boolean) => {
    if (!!(await chrome.storage.local.get(LINK_FAILED))[LINK_FAILED] !== v) await chrome.storage.local.set({ [LINK_FAILED]: v });
  };

  tryNow = async () => {
    while (running) await new Promise((r) => setTimeout(r, 100));
    await round();
  };

  const use = (v: unknown) => {
    const next = typeof v === 'string' && KEY.test(v) ? v : null;
    if (next === key) return;
    key = next;
    counts = new Counts();
    countsAt = 0;
    clearTimeout(timer);
    if (key && front()) soon(0);
  };
  for (const e of ['pointerdown', 'keydown', 'touchstart'])
    window.addEventListener(e, () => (touched = Date.now()), { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => {
    clearTimeout(timer);
    void round();
  });
  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== 'local') return;
    if (LINK_KEY in c) use(c[LINK_KEY].newValue);
    if (key && 'pending' in c && Object.keys((c.pending.newValue as object) ?? {}).length) soon(SETTLE_MS);
    if (key && 'questionLadder' in c && !running) soon(SETTLE_MS);
  });
  void chrome.storage.local.get(LINK_KEY).then((v) => use(v[LINK_KEY]));
}
