/**
 * On ATPLQ: when the planner asked to prepare a set, waits for the New Test form, fills it in for that set
 * and says what is ready and what is left. Start Test stays yours to click.
 */
import type { PreparedSet } from '../../src/shared/schema';
import { fillNewTest, isNewTest } from './newTestForm';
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
    // you may still be logging in or on another page: wait for the form
    for (let t = 0; !isNewTest(document); t += 500) {
      if (t > FRESH_MS) return;
      await new Promise((res) => setTimeout(res, 500));
    }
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
