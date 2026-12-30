/**
 * The ATPL Planner in Safari on iPad and iPhone: the extension's scripts as one user script for the free app
 * "Userscripts". On ATPLQ and FreeTAS it reads your results and fills in New Test for a prepared set; on the planner it
 * hands the results over. Same code and same limits as the extension: it talks only to the planner's page.
 */
import { decodeSet } from '../../src/shared/prepareCode';
import { MESSAGE_TYPE, type SyncPayload } from '../../src/shared/schema';
import { note } from './banner';
import { LINK_FAILED, LINK_KEY, sendNow } from './link';
import { safariChrome, type GmApi } from './safariChrome';
import { NEW_SITE } from './site';

declare const GM: GmApi;
declare const __VERSION__: string;
/** hook.ts, built on its own: it has to run in the page itself. */
declare const __HOOK__: string;

const HANDED = 'handed';
/** The planner's Home Screen app puts the set into the link: Safari and that app share nothing else. */
const LINK = /#atplp=(ATPLP1:[\w-]+)/;

const { chrome: api, wake } = safariChrome(GM, __VERSION__);
(globalThis as unknown as { __atplChrome: unknown }).__atplChrome = api;

const onPlanner = location.hostname === new URL(NEW_SITE).hostname || location.hostname === 'jannisbotte.github.io';
const onAtplq = /(^|\.)atplquestions\.com$/.test(location.hostname);
const top = window.top === window;

const ready = () =>
  new Promise<void>((done) => {
    if (document.readyState !== 'loading') done();
    else document.addEventListener('DOMContentLoaded', () => done(), { once: true });
  });

function runInPage(code: string) {
  const s = document.createElement('script');
  s.textContent = code;
  (document.head ?? document.documentElement).append(s);
  s.remove();
}

const idsIn = (payloads: (SyncPayload | undefined)[]) => payloads.flatMap((p) => (p?.attempts ?? []).map((a) => a.id));
const handed = async () => ((await GM.getValue(HANDED)) as string[] | undefined) ?? [];

/** On the planner: remembers which results it took, so the banks only point out new ones. */
function noteHanded() {
  let sent: string[] = [];
  window.addEventListener('message', (ev) => {
    if (ev.source !== window || ev.origin !== location.origin) return;
    if (ev.data?.type === MESSAGE_TYPE && Array.isArray(ev.data.payloads)) sent = idsIn(ev.data.payloads);
    if (ev.data?.type === `${MESSAGE_TYPE}/ack` && sent.length) {
      const now = sent;
      sent = [];
      void handed().then((old) => GM.setValue(HANDED, [...new Set([...now, ...old])].slice(0, 1000)));
    }
  });
}

/**
 * Safari lets no page bring another tab or a Home Screen app to the front. So nothing is opened unasked: the results wait,
 * and a planner tab that is open already takes them once it is in front.
 */
function whereTo() {
  const box = note(
    'Ready for your planner',
    'Switch to your open planner tab: the result is there. For the planner on your Home Screen, switch on Settings › Second screen ' +
      'there and open the planner in Safari once: from then on results arrive by themselves, without this button.',
  );
  const open = document.createElement('button');
  open.textContent = 'No tab open? Open the planner';
  open.style.cssText =
    'margin-top:10px;background:rgba(255,255,255,.15);border:1px solid rgba(255,255,255,.4);color:#fff;border-radius:8px;padding:10px 14px;font:inherit;font-weight:600;cursor:pointer';
  open.onclick = () => {
    box.remove();
    void GM.openInTab(NEW_SITE);
  };
  box.append(open);
}

/** On a bank's page: a small button once there are finished tests the planner does not have yet. */
async function offerResults() {
  let hidden = 0;
  const show = async () => {
    const [pending, old] = await Promise.all([GM.getValue('pending') as Promise<Record<string, SyncPayload> | undefined>, handed()]);
    // used together with your other devices, results go to the planner by themselves
    const linked = !!(await GM.getValue(LINK_KEY));
    const alone = !linked || !!(await GM.getValue(LINK_FAILED));
    const n = !alone ? 0 : idsIn(Object.values(pending ?? {})).filter((id) => !old.includes(id)).length;
    document.getElementById('atpl-planner-results')?.remove();
    if (n <= hidden || !document.body) return;
    const box = document.createElement('div');
    box.id = 'atpl-planner-results';
    box.style.cssText =
      'position:fixed;left:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:2147483646;display:flex;border-radius:999px;overflow:hidden;' +
      'background:#0b3a5b;color:#fff;font:600 15px/1 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.3)';
    const button = (label: string, name: string, tap: () => void) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.setAttribute('aria-label', name);
      b.style.cssText = 'background:none;border:0;color:inherit;font:inherit;padding:14px 16px;cursor:pointer';
      b.onclick = tap;
      return b;
    };
    const what = `${n} new result${n === 1 ? '' : 's'}: ${linked ? 'send' : 'add'} to planner`;
    box.append(
      button(what, what, () => {
        if (!linked) return whereTo();
        void sendNow().then((ok) => {
          if (!ok) note('No connection', 'Your result is kept here and goes to your planner as soon as there is one.', 'warn');
        });
      }),
      button('×', 'Hide', () => {
        hidden = n;
        box.remove();
      }),
    );
    document.body.append(box);
  };
  api.storage.onChanged.addListener((c) => {
    if ('pending' in c || LINK_KEY in c || LINK_FAILED in c) void show();
  });
  await show();
}

(async () => {
  if (onPlanner) {
    if (!top) return;
    noteHanded();
    await ready();
    await import('./planner');
  } else {
    runInPage(__HOOK__);
    if (onAtplq && top) {
      const first = performance.getEntriesByType('navigation')[0]?.name ?? '';
      const code = (LINK.exec(location.hash) ?? LINK.exec(first))?.[1];
      const set = code ? decodeSet(code) : null;
      const used = await GM.getValue('linkUsed');
      if (set && used !== set.at) {
        // once per link: a reload of the same address does not fill the form in again
        await GM.setValue('linkUsed', set.at);
        await GM.setValue('preparedSet', set);
        if (LINK.test(location.hash)) history.replaceState(history.state, '', location.pathname + location.search);
      }
    }
    await ready();
    if (onAtplq) {
      await import('./atplq');
      await import('./atplqPrepare');
    } else await import('./freetas');
    if (top) await offerResults();
  }
  if (top)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void wake();
    });
})();
