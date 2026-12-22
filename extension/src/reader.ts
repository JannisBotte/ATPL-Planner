/**
 * Shared by the bank content scripts. Reads everything it can get while you use the site:
 * - the JSON the web app loads (handed over by hook.ts),
 * - tables and rows on screen,
 * - lines of visible text that name a topic with counts.
 * New figures go to the pending payload; a structure outline (no values) is kept for the popup.
 *
 * While the tab stays open, also in the background, it keeps going: it looks at the page again every
 * minute and when you come back to it, and every 5 minutes (and when you come back after a minute or
 * more, or press "Update now") it loads again the addresses whose data
 * held your figures (only plain same-site GETs the site made itself, with the browser's cookies; at most
 * five; an address that fails twice is dropped). That can be switched off in the extension's window.
 */
import type { Bank, SubjectCode } from '../../src/domain/types';
import { findSubject } from '../../src/import/lessonMatch';
import { mergeAttempts, SYNC_SCHEMA, type Attempt, type StatRow } from '../../src/shared/schema';
import type { StoreRead } from './freetasStore';
import { refFromText, shapeOf, statsFromJson } from './json';
import { parseRowText, parseStats } from './parse';
import { noteCheck, noteVisit, queue } from './storage';

const NET_TYPE = 'atpl-planner/net';
const RESCAN = 60_000;
const REFRESH = 5 * 60_000;
/** Coming back to the tab loads again if the last load is older than this. */
const ON_RETURN = 60_000;
const MAX_REPLAY = 5;
/** The site's own stored data is read at most this often (it is local, but can be large). */
const STORE_EVERY = 15_000;
const COUNT = /(\d{1,5})\s*(?:\/|of|von)\s*(\d{1,5})/i;
const PCT = /(\d{1,3}(?:[.,]\d+)?)\s*%/;

/** Visible text, line by line: a topic name or code with counts on the same or the next two lines. */
export function statsFromText(text: string): StatRow[] {
  const lines = text
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const out = new Map<string, StatRow>();
  // a short line that is just a subject name ("Meteorology", "050 Meteorology") sets the context for repeated titles
  let subject: SubjectCode | undefined;
  for (let i = 0; i < lines.length; i++) {
    const head = lines[i];
    const label = head.split(/\s\d|\d+\s*(?:\/|of)|\d+\s*%/)[0].trim();
    if (head.length <= 40 && !/\d+\s*(?:\/|%)/.test(head)) {
      const s = findSubject(head);
      if (s && !refFromText(head, s)) subject = s;
    }
    const ref = refFromText(head, subject) ?? (label ? refFromText(label, subject) : null);
    if (!ref || out.has(ref.id)) continue;
    // join following lines until the next labelled one
    let joined = head;
    for (let j = i + 1; j <= i + 2 && j < lines.length && !refFromText(lines[j], subject); j++) joined += ' ' + lines[j];
    const byCode = parseRowText(joined);
    if (byCode && byCode.id === ref.id) {
      out.set(ref.id, byCode);
      continue;
    }
    const rest = joined.slice(label.length);
    const c = COUNT.exec(rest);
    if (!c) continue;
    const seen = +c[1];
    const total = +c[2];
    if (!(total > 0) || seen > total) continue;
    const p = PCT.exec(rest.replace(COUNT, ' '));
    out.set(ref.id, {
      subject: ref.subject,
      id: ref.id,
      seen,
      total,
      correctPct: p ? Math.min(100, parseFloat(p[1].replace(',', '.'))) : undefined,
    });
  }
  return [...out.values()];
}

/** Lines with figures, e-mails and long numbers masked, for the popup's outline. */
function sampleLines(text: string): string[] {
  const out = new Set<string>();
  for (const l of text.split('\n')) {
    const t = l.replace(/\s+/g, ' ').trim();
    if (t.length < 3 || t.length > 140 || !/\d/.test(t) || !/[%/]|\bof\b/.test(t)) continue;
    out.add(t.replace(/\S+@\S+/g, '(e-mail)').replace(/\d{6,}/g, '(number)'));
    if (out.size >= 25) break;
  }
  return [...out];
}

export interface ReaderOptions {
  /** Reads what the site keeps in the browser (FreeTAS: quiz history and figures). */
  store?: () => Promise<StoreRead>;
  /** Finished tests in a piece of data the site loaded (ATPLQ: test reports and the dashboard). */
  attemptsIn?: (data: unknown) => Attempt[];
  /** Every piece of data the site loaded, with its path (ATPLQ: the answers of a running test). */
  onData?: (url: string, data: unknown) => void;
  /** Adds what else is known about the attempts (ATPLQ: subtopics from the test's analytics panel). */
  enrich?: (attempts: Attempt[] | undefined) => Promise<Attempt[] | undefined>;
}

export function startReader(source: Bank, opts: ReaderOptions = {}) {
  const net = new Map<string, StatRow>();
  const shapes: Record<string, unknown> = {};
  let last = '';
  let timer: number | undefined;
  let stored: StoreRead | null = null;
  let netAttempts: Attempt[] | undefined;
  let storeAt = 0;
  let storeRun: Promise<void> | null = null;

  const readStore = (force = false) => {
    if (!opts.store || (!force && Date.now() - storeAt < STORE_EVERY)) return storeRun ?? Promise.resolve();
    storeAt = Date.now();
    storeRun = opts
      .store()
      .then((r) => {
        stored = r;
      })
      .catch(() => undefined)
      .finally(() => {
        storeRun = null;
      });
    return storeRun;
  };

  const run = async (force = false) => {
    await readStore(force);
    void noteCheck(source);
    const text = document.body?.innerText ?? '';
    const dom = new Map<string, StatRow>();
    for (const r of [...statsFromText(text), ...parseStats(document)]) dom.set(r.id, r);
    // the site's stored figures, its data and the screen can lag behind each other:
    // counts only grow, so the larger one is newer
    const rows = new Map<string, StatRow>((stored?.stats ?? []).map((r) => [r.id, r]));
    for (const [k, r] of net) {
      const n = rows.get(k);
      if (!n || r.seen > n.seen) rows.set(k, r);
    }
    for (const [k, r] of dom) {
      const n = rows.get(k);
      if (!n || r.seen > n.seen || (r.seen === n.seen && r.total === n.total)) rows.set(k, { ...n, ...r });
    }
    void noteVisit(source, {
      page: location.pathname,
      netRows: net.size,
      domRows: dom.size,
      shapes,
      lines: sampleLines(text),
      again: [...replay.keys()],
      store: stored ? { ...stored.info, attempts: stored.attempts.length, topics: stored.stats.length } : undefined,
      tests: netAttempts?.length,
    });
    const stats = [...rows.values()];
    const merged = mergeAttempts(stored?.ok ? stored.attempts : undefined, netAttempts);
    const attempts = opts.enrich ? await opts.enrich(merged).catch(() => merged) : merged;
    if (!stats.length && !attempts?.length) return;
    const key = JSON.stringify([stats, attempts?.map((a) => a.id + a.at + (a.subtopics?.length ?? 0))]);
    if (key === last) return;
    last = key;
    void queue({ schema: SYNC_SCHEMA, source, capturedAt: new Date().toISOString(), stats, ...(attempts ? { attempts } : {}) });
  };
  const soon = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void run(), 800);
  };

  /** Addresses worth loading again, with their failures. */
  const replay = new Map<string, number>();
  const take = (data: unknown, url: string, again: string | null) => {
    if (url && Object.keys(shapes).length < 30 && !(url in shapes)) shapes[url] = shapeOf(data);
    const rows = statsFromJson(data);
    for (const r of rows) net.set(r.id, r);
    const found = opts.attemptsIn?.(data) ?? [];
    if (found.length) {
      netAttempts = mergeAttempts(netAttempts, found);
      soon();
    }
    if (rows.length && again && !replay.has(again) && replay.size < MAX_REPLAY) replay.set(again, 0);
    if (rows.length) soon();
  };

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || ev.data?.type !== NET_TYPE) return;
    const again = typeof ev.data.replay === 'string' && ev.data.replay.startsWith('/') ? ev.data.replay : null;
    take(ev.data.data, String(ev.data.url ?? '').slice(0, 120), again);
    try {
      opts.onData?.(String(ev.data.url ?? ''), ev.data.data);
    } catch {
      // a reader of extra data never stops the main one
    }
    soon();
  });

  let lastLoad = Date.now();
  const refresh = async (asked = false) => {
    const { refresh: on } = await chrome.storage.local.get('refresh');
    if (on === false && !asked) return;
    lastLoad = Date.now();
    for (const [path, fails] of replay) {
      try {
        const r = await fetch(path, { credentials: 'same-origin', headers: { Accept: 'application/json' }, cache: 'no-store' });
        const type = r.headers.get('content-type') ?? '';
        if (!r.ok || !/json/.test(type)) throw new Error(String(r.status));
        take(await r.json(), path, null);
        replay.set(path, 0);
      } catch {
        if (fails >= 1) replay.delete(path);
        else replay.set(path, fails + 1);
      }
    }
  };

  void run(true);
  // stay awake in the background while "keep up to date" is on
  const keepAwake = async () => {
    const { refresh: on } = await chrome.storage.local.get('refresh');
    void chrome.runtime.sendMessage({ kind: 'keep-awake', on: on !== false }).catch(() => undefined);
  };
  void keepAwake();
  chrome.storage.onChanged.addListener((c) => {
    if ('refresh' in c) void keepAwake();
  });
  new MutationObserver(soon).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  window.setInterval(() => void run(), RESCAN);
  window.setInterval(() => void refresh(), REFRESH);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    soon();
    if (Date.now() - lastLoad > ON_RETURN) void refresh();
  });
  // "Update now" in the planner or the extension's window
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg?.kind !== 'refresh-now') return;
    void refresh(true)
      .then(() => run(true))
      .then(() => reply({ ok: true, loaded: replay.size }));
    return true;
  });
}
