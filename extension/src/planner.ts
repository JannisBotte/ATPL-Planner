/**
 * Runs on the planner page: hands the pending payloads to the page and clears them once the page confirms.
 */
import { MESSAGE_TYPE, type SyncMessage } from '../../src/shared/schema';
import { clearPending, getPending } from './storage';

async function send() {
  const pending = await getPending();
  const payloads = Object.values(pending).filter(Boolean);
  if (!payloads.length) return;
  const msg: SyncMessage = { type: MESSAGE_TYPE, payloads: payloads as SyncMessage['payloads'] };
  window.postMessage(msg, location.origin);
}

window.addEventListener('message', (ev) => {
  if (ev.source !== window || ev.origin !== location.origin || !ev.data) return;
  if (ev.data.type === MESSAGE_TYPE + '/ready') void send();
  if (ev.data.type === MESSAGE_TYPE + '/ack') void clearPending();
});
// the page may have loaded before this script
void send();
