/**
 * On ATPLQ: when the planner asked to prepare a set, goes to New Test (by its menu link), fills it in for that set
 * and says what is ready and what is left. Start Test stays yours to click.
 */
import type { PreparedSet } from '../../src/shared/schema';
import { fillNewTest, isNewTestPage, newTestLink, openNewTest } from './newTestForm';
import { showResult } from './banner';

/** A prepared set is used once, within this time of asking. */
const FRESH_MS = 10 * 60_000;
let busy = false;

async function run() {
  if (busy) return;
  const r: { set?: PreparedSet } = await chrome.runtime.sendMessage({ kind: 'prepared-get' }).catch(() => ({}));
  const set = r?.set;
  if (!set || Date.now() - set.at > FRESH_MS) return;
  busy = true;
  try {
    // on another page: go to New Test by its menu link; still logging in: wait until there is one
    let tried = false;
    for (let t = 0; !isNewTestPage(document); t += 500) {
      if (t > FRESH_MS) return;
      if (!tried && newTestLink(document)) {
        tried = true;
        if (await openNewTest(document)) break;
      }
      await new Promise((res) => setTimeout(res, 500));
    }
    // next time the tab opens right there
    await chrome.runtime.sendMessage({ kind: 'new-test-url', url: location.origin + location.pathname }).catch(() => undefined);
    await chrome.runtime.sendMessage({ kind: 'prepared-used' }).catch(() => undefined);
    showResult(set, await fillNewTest(document, set));
  } finally {
    busy = false;
  }
}

if (window.top === window) {
  void run();
  chrome.runtime.onMessage.addListener((msg, sender) => {
    if (sender.id === chrome.runtime.id && msg?.kind === 'prepare-now') void run();
  });
}
