/**
 * On ATPLQ: when the planner asked to prepare a set, goes to New Test (by its menu link or to /test), fills it in for that set
 * and says what is ready and what is left. Start Test stays yours to click.
 */
import type { PreparedSet } from '../../src/shared/schema';
import { fillNewTest, isNewTestPage, newTestLink, openNewTest } from './newTestForm';
import { note, showResult } from './banner';
import { startLink } from './link';
import { inOpenTest } from './studyAnalytics';

/** A prepared set is used once, within this time of asking. */
const FRESH_MS = 10 * 60_000;
let busy = false;
const inTest = () => inOpenTest(location.pathname, document.body?.innerText ?? '');

async function run() {
  // a test you are in the middle of stays where it is
  if (busy || inTest()) return;
  const r: { set?: PreparedSet } = await chrome.runtime.sendMessage({ kind: 'prepared-get' }).catch(() => ({}));
  const set = r?.set;
  if (!set || Date.now() - set.at > FRESH_MS) return;
  busy = true;
  try {
    // on another page: go to New Test by its menu link ("TEST"); with none after a moment, or when it leads
    // nowhere, straight to /test, once per set (logged out, ATPLQ sends you to its login and this runs again afterwards)
    let tried = false;
    for (let t = 0; !isNewTestPage(document); t += 500) {
      if (t > FRESH_MS) return;
      if (!tried && newTestLink(document)) {
        tried = true;
        if (await openNewTest(document)) break;
      }
      const went = `atplPlanner.toTest:${set.at}`;
      if (t >= 3000 && !/^\/test\/?$/.test(location.pathname) && !sessionStorage.getItem(went)) {
        sessionStorage.setItem(went, '1');
        location.assign(`${location.origin}/test`);
        return;
      }
      await new Promise((res) => setTimeout(res, 500));
    }
    // next time the tab opens right there
    await chrome.runtime.sendMessage({ kind: 'new-test-url', url: location.origin + location.pathname }).catch(() => undefined);
    await chrome.runtime.sendMessage({ kind: 'prepared-used' }).catch(() => undefined);
    note(`Setting up: ${set.label}`, 'A few seconds, please leave the page as it is.');
    showResult(set, await fillNewTest(document, set));
  } finally {
    busy = false;
  }
}

if (window.top === window) {
  void run();
  startLink({
    state: () => (inTest() ? 'test' : 'ready'),
    onSet: async (set) => {
      await chrome.runtime.sendMessage({ kind: 'prepared-put', set }).catch(() => undefined);
      await run();
    },
  });
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (sender.id !== chrome.runtime.id || msg?.kind !== 'prepare-now') return;
    // the background page learns that this tab still hears the extension, and whether a test is running in it
    reply({ ok: true, inTest: inTest() });
    void run();
  });
}
