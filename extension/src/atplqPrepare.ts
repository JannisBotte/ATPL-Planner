/**
 * On ATPLQ: when the planner asked to prepare a set, waits for the New Test form, fills it in for that set
 * and says what is ready and what is left. Start Test stays yours to click.
 */
import type { PreparedSet } from '../../src/shared/schema';
import { fillNewTest, isNewTest, type FillReport } from './newTestForm';

/** A prepared set is used once, within this time of asking. */
const FRESH_MS = 10 * 60_000;
let busy = false;

function banner(set: PreparedSet, r: FillReport) {
  document.getElementById('atpl-planner-banner')?.remove();
  const box = document.createElement('div');
  box.id = 'atpl-planner-banner';
  box.setAttribute('role', 'status');
  box.style.cssText =
    'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647;max-width:min(560px,calc(100vw - 24px));' +
    'background:#0f3d2a;color:#fff;border-radius:12px;padding:12px 40px 12px 16px;font:14px/1.45 system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.35)';
  const title = document.createElement('div');
  title.style.fontWeight = '700';
  title.textContent = r.todo.length ? `Almost ready: ${set.label}` : `Set ready: ${set.label}`;
  const body = document.createElement('div');
  body.textContent = r.todo.length
    ? `Still to do: ${r.todo.join(' · ')}. Then click Start Test.`
    : 'Check it at a glance, then click Start Test.';
  const close = document.createElement('button');
  close.textContent = '×';
  close.setAttribute('aria-label', 'Close');
  close.style.cssText = 'position:absolute;top:6px;right:8px;background:none;border:0;color:#fff;font-size:20px;cursor:pointer';
  close.onclick = () => box.remove();
  box.append(title, body, close);
  document.body.append(box);
  setTimeout(() => box.remove(), 60_000);
}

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
    const report = await fillNewTest(document, set);
    if (report.start) {
      report.start.scrollIntoView({ behavior: 'smooth', block: 'center' });
      report.start.style.outline = '3px solid #2ecc71';
      report.start.style.outlineOffset = '4px';
    }
    banner(set, report);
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
