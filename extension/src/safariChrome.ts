/**
 * The few browser calls the extension's scripts make, for Safari on iPad and iPhone, where they run as one user script
 * in the free app "Userscripts" (see safari.ts). Kept values go through its GM storage, which the script shares between
 * ATPLQ, FreeTAS and the planner; there is no background page, so its few jobs are done here.
 * The build (extension/safari.mjs) points `chrome` at this object.
 */
import type { PreparedSet } from '../../src/shared/schema';

export interface GmApi {
  getValue(key: string): Promise<unknown>;
  setValue(key: string, value: unknown): Promise<unknown>;
  openInTab(url: string, inBackground?: boolean): Promise<unknown>;
}

type Changes = Record<string, { newValue?: unknown }>;
type OnChanged = (changes: Changes, area: string) => void;
type Reply = (r?: unknown) => void;
type OnMessage = (msg: { kind: string }, sender: { id: string }, reply: Reply) => unknown;

const ID = 'atpl-planner-safari';
const PREPARED = 'preparedSet';
const NEW_TEST = 'https://app.atplquestions.com/test';
const ATPLQ_URL = /^https:\/\/([a-z0-9-]+\.)*atplquestions\.com\/[\w\-/]*$/i;
/** Values another tab may have changed while this one was in the background. */
const SHARED = ['pending', 'checked', 'refresh', 'questionLadder', 'linkKey'];

export function safariChrome(gm: GmApi, version: string) {
  const changed: OnChanged[] = [];
  const heard: OnMessage[] = [];
  const seen = new Map<string, string>();
  const text = (v: unknown) => JSON.stringify(v) ?? '';
  const tell = (c: Changes) => changed.forEach((f) => f(c, 'local'));

  const local = {
    async get(key: string) {
      const v = await gm.getValue(key);
      if (SHARED.includes(key)) seen.set(key, text(v));
      return v === undefined || v === null ? {} : { [key]: v };
    },
    async set(items: Record<string, unknown>) {
      for (const [k, v] of Object.entries(items)) {
        await gm.setValue(k, v);
        if (SHARED.includes(k)) seen.set(k, text(v));
      }
      tell(Object.fromEntries(Object.entries(items).map(([k, v]) => [k, { newValue: v }])));
    },
  };

  /** What the extension's background page does, as far as Safari allows. */
  async function answer(msg: { kind?: string; set?: PreparedSet; url?: unknown }): Promise<unknown> {
    if (msg.kind === 'prepare' && msg.set) {
      await gm.setValue(PREPARED, { ...msg.set, at: Date.now() });
      const url = await gm.getValue('newTestUrl');
      await gm.openInTab(typeof url === 'string' && ATPLQ_URL.test(url) ? url : NEW_TEST);
      return { ok: true };
    }
    // prepared on another device (link.ts)
    if (msg.kind === 'prepared-put' && msg.set) {
      await gm.setValue(PREPARED, msg.set);
      return { ok: true };
    }
    if (msg.kind === 'prepared-get') return { set: (await gm.getValue(PREPARED)) ?? undefined };
    if (msg.kind === 'prepared-used') await gm.setValue(PREPARED, null);
    if (msg.kind === 'new-test-url' && typeof msg.url === 'string' && ATPLQ_URL.test(msg.url)) await gm.setValue('newTestUrl', msg.url);
    // a tab in the background cannot be reached: it looks again by itself once it is in front
    if (msg.kind === 'refresh-banks') return { tabs: 0, woken: 0 };
    if (msg.kind === 'fetch-calendar')
      return { ok: false, error: 'Safari cannot load calendar links: import it on a computer, or as an .ics file.' };
    return undefined;
  }

  const chrome = {
    storage: { local, onChanged: { addListener: (f: OnChanged) => void changed.push(f) } },
    runtime: {
      id: ID,
      lastError: undefined as { message?: string } | undefined,
      getManifest: () => ({ version }),
      sendMessage(msg: { kind: string }, done?: Reply) {
        const p = answer(msg);
        if (!done) return p;
        p.then(done, (e) => done({ ok: false, error: String(e) }));
        return undefined;
      },
      onMessage: { addListener: (f: OnMessage) => void heard.push(f) },
    },
  };

  /** This tab came to the front: passes on what other tabs stored, and has ATPLQ look for a prepared set. */
  async function wake() {
    const c: Changes = {};
    for (const k of SHARED) {
      const v = await gm.getValue(k);
      if (seen.has(k) && seen.get(k) !== text(v)) c[k] = { newValue: v };
      seen.set(k, text(v));
    }
    if (Object.keys(c).length) tell(c);
    heard.forEach((f) => f({ kind: 'prepare-now' }, { id: ID }, () => {}));
  }
  return { chrome, wake };
}
