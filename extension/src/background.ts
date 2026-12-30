/**
 * Loads timetable calendar links for the planner page when the browser would block the page
 * from reading them itself. Only calendars (text that starts a VCALENDAR) are passed on, so the
 * planner cannot use this to read other pages.
 */
import { studyIdOf } from './studyAnalytics';

const MAX = 3_000_000;

/** Open ATPLQ and FreeTAS tabs (the reader runs there). */
const BANK_TABS = ['https://app.atplquestions.com/*', 'https://*.atplquestions.com/*', 'https://freetas.ai.studio/*'];

/**
 * "Update now": asks the reader in every open bank tab to look again and load its addresses again.
 * Replies with the number of tabs that answered.
 */
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.kind !== 'refresh-banks' || sender.id !== chrome.runtime.id) return;
  (async () => {
    const tabs = await chrome.tabs.query({ url: BANK_TABS });
    const answers = await Promise.all(
      tabs.map(async (t) => {
        if (t.id == null) return null;
        // a tab Chrome put to sleep runs nothing: you asked, so it is woken (as if you clicked it)
        if (t.discarded)
          return chrome.tabs.reload(t.id).then(
            () => 'woken',
            () => null,
          );
        return chrome.tabs.sendMessage(t.id, { kind: 'refresh-now' }).catch(() => null);
      }),
    );
    reply({ ok: true, tabs: answers.filter(Boolean).length, woken: answers.filter((a) => a === 'woken').length });
  })();
  return true;
});

/**
 * A bank tab asks not to be put to sleep while "keep up to date" is on: Chrome discards background
 * tabs to save memory, and a discarded tab cannot be read until it is opened again.
 */
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.kind !== 'keep-awake' || sender.id !== chrome.runtime.id || sender.tab?.id == null) return;
  void chrome.tabs.update(sender.tab.id, { autoDiscardable: msg.on === false }).catch(() => undefined);
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.kind !== 'fetch-calendar' || typeof msg.url !== 'string' || sender.id !== chrome.runtime.id) return;
  (async () => {
    try {
      const url = new URL(msg.url);
      if (url.protocol !== 'https:') throw new Error('Only https links can be loaded.');
      const r = await fetch(url, { credentials: 'include', cache: 'no-store' }).catch(() => {
        // no host permission for this address, or offline
        throw new Error(
          `The extension may not load calendars from ${url.host}. Download the calendar as an .ics file instead, and tell whoever maintains the planner this address (only the part before the first /).`,
        );
      });
      if (!r.ok) throw new Error(`The calendar server answered ${r.status}.`);
      const text = (await r.text()).slice(0, MAX);
      if (!/^\s*BEGIN:VCALENDAR/i.test(text)) throw new Error('This link does not lead to a calendar (.ics).');
      reply({ ok: true, text });
    } catch (e) {
      reply({ ok: false, error: e instanceof Error ? e.message : 'The calendar could not be loaded.' });
    }
  })();
  return true; // the reply comes later
});

/**
 * "Prepare in ATPLQ" from the planner: keeps the set until the ATPLQ tab has used it, then brings that tab to the
 * front (or opens one). The tab fills in the New Test form; Start Test stays yours to click.
 */
const PREPARED = 'preparedSet';
const ATPLQ_TABS = ['https://app.atplquestions.com/*', 'https://*.atplquestions.com/*'];
const area = () => chrome.storage.session ?? chrome.storage.local;
const NEW_TEST_URL = 'newTestUrl';
/** An ATPLQ page address without query or fragment. */
const ATPLQ_URL = /^https:\/\/([a-z0-9-]+\.)*atplquestions\.com\/[\w\-/]*$/i;

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  if (msg?.kind === 'prepare' && msg.set && typeof msg.set === 'object') {
    (async () => {
      await area().set({ [PREPARED]: { ...msg.set, at: Date.now() } });
      const front = async (tab: chrome.tabs.Tab, url?: string) => {
        await chrome.tabs.update(tab.id!, { active: true, ...(url ? { url } : {}) });
        if (tab.windowId != null) await chrome.windows.update(tab.windowId, { focused: true }).catch(() => undefined);
      };
      // New Test's address, once a prepared set has been there
      const { [NEW_TEST_URL]: kept } = await chrome.storage.local.get(NEW_TEST_URL);
      const newTest = typeof kept === 'string' && ATPLQ_URL.test(kept) ? kept : 'https://app.atplquestions.com/test';
      const path = (tab: chrome.tabs.Tab) => (tab.url ? new URL(tab.url).pathname : '');
      // a tab on New Test first; one with a test you have not finished is left alone, another or a new one is used
      const tabs = (await chrome.tabs.query({ url: ATPLQ_TABS })).filter((tab) => tab.id != null);
      const onForm = (tab: chrome.tabs.Tab) => Number(/^\/test\/?$/i.test(path(tab)));
      let used = false;
      for (const tab of tabs.sort((a, b) => onForm(b) - onForm(a))) {
        const heard = (await chrome.tabs.sendMessage(tab.id!, { kind: 'prepare-now' }).catch(() => undefined)) as
          { ok?: boolean; inTest?: boolean } | undefined;
        if (heard?.ok ? heard.inTest : studyIdOf(path(tab))) continue;
        // a tab opened before the extension was updated no longer hears it: load New Test there, which starts afresh
        await front(tab, heard?.ok ? undefined : newTest);
        used = true;
        break;
      }
      if (!used) await chrome.tabs.create({ url: newTest });
      reply({ ok: true });
    })().catch((e) => reply({ ok: false, error: String(e) }));
    return true;
  }
  if (msg?.kind === 'prepared-get') {
    area()
      .get(PREPARED)
      .then((v) => reply({ set: v[PREPARED] }));
    return true;
  }
  // prepared on another device, for the tab that asks (link.ts)
  if (msg?.kind === 'prepared-put' && msg.set && typeof msg.set === 'object') {
    area()
      .set({ [PREPARED]: msg.set })
      .then(() => reply({ ok: true }));
    return true;
  }
  if (msg?.kind === 'prepared-used') void area().remove(PREPARED);
  if (msg?.kind === 'new-test-url' && typeof msg.url === 'string' && ATPLQ_URL.test(msg.url))
    void chrome.storage.local.set({ [NEW_TEST_URL]: msg.url });
});
