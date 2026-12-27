/**
 * Runs on the planner page: hands the pending payloads to the page and clears them once the page confirms.
 */
import { FETCH_TYPE, MESSAGE_TYPE, PREPARE_TYPE, type FetchRequest, type PrepareRequest, type SyncMessage } from '../../src/shared/schema';
import type { Bank } from '../../src/domain/types';
import { clearPending, getPending, lastChecked } from './storage';

/** Built as the Safari user script (extension/safari.mjs), not as the extension. */
declare const __SAFARI__: boolean | undefined;
const safari = typeof __SAFARI__ !== 'undefined' && !!__SAFARI__;

/** What the page was given last, per bank, by the time it was read. */
let sent: Partial<Record<Bank, string>> = {};

async function send() {
  const pending = await getPending();
  const payloads = Object.values(pending).filter(Boolean);
  if (!payloads.length) return;
  sent = Object.fromEntries(payloads.map((p) => [p!.source, p!.capturedAt]));
  const msg: SyncMessage = { type: MESSAGE_TYPE, payloads: payloads as SyncMessage['payloads'] };
  window.postMessage(msg, location.origin);
}

/** Tells the page which version of the extension runs (so it can ask for an update) and when each bank was last looked at. */
const hello = async () =>
  window.postMessage(
    { type: MESSAGE_TYPE + '/hello', version: chrome.runtime.getManifest().version, safari, checked: await lastChecked() },
    location.origin,
  );

window.addEventListener('message', (ev) => {
  if (ev.source !== window || ev.origin !== location.origin || !ev.data) return;
  if (ev.data.type === MESSAGE_TYPE + '/ready') {
    void hello();
    void send();
  }
  if (ev.data.type === MESSAGE_TYPE + '/ack') void clearPending(sent);
  if (ev.data.type === MESSAGE_TYPE + '/refresh') {
    chrome.runtime.sendMessage({ kind: 'refresh-banks' }, (r?: { tabs?: number; woken?: number }) => {
      void chrome.runtime.lastError;
      window.postMessage({ type: MESSAGE_TYPE + '/refresh-reply', tabs: r?.tabs ?? 0, woken: r?.woken ?? 0 }, location.origin);
    });
  }
  if (ev.data.type === PREPARE_TYPE) {
    const req = ev.data as PrepareRequest;
    const reply = (ok: boolean, error?: string) => window.postMessage({ type: `${PREPARE_TYPE}/reply`, ok, error }, location.origin);
    try {
      chrome.runtime.sendMessage({ kind: 'prepare', set: req.set }, (r?: { ok: boolean; error?: string }) => {
        const error = chrome.runtime.lastError?.message;
        reply(!!r?.ok, r?.error ?? error);
      });
    } catch {
      // the extension was updated or restarted since this page loaded: only a reload connects them again
      reply(false, 'reload');
    }
  }
  if (ev.data.type === FETCH_TYPE) {
    const req = ev.data as FetchRequest;
    chrome.runtime.sendMessage({ kind: 'fetch-calendar', url: req.url }, (r?: { ok: boolean; text?: string; error?: string }) => {
      const error = chrome.runtime.lastError?.message;
      window.postMessage(
        { type: `${FETCH_TYPE}/reply`, id: req.id, ok: !!r?.ok, text: r?.text, error: r?.error ?? error },
        location.origin,
      );
    });
  }
});
// new figures while the planner is open in another tab: hand them over at once
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.pending) void send();
  if (area === 'local' && changes.checked) void hello();
});
// the page may have loaded before this script
void hello();
void send();
