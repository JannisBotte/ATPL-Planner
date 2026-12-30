/** The small note at the bottom right of an ATPLQ question: how well it sits and what to do. A tap hides it. */
import type { Advice } from './ladder';

const ID = 'atpl-planner-hint';
const COLOR: Record<Advice['tone'], string> = { save: '#1d4f91', keep: '#3d4757', safe: '#0f5132', hard: '#8a3b12' };

export const hideHint = () => document.getElementById(ID)?.remove();

export function showHint(a: Advice) {
  hideHint();
  if (!document.body) return;
  const box = document.createElement('button');
  box.id = ID;
  box.type = 'button';
  box.title = 'Hide';
  // the left corner is the site's own score
  box.style.cssText =
    'position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:2147483645;max-width:min(300px,calc(100vw - 112px));' +
    `background:${COLOR[a.tone]};color:#fff;border:0;border-radius:12px;padding:10px 14px;text-align:left;cursor:pointer;` +
    'font:14px/1.4 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.3)';
  const live = document.createElement('span');
  live.setAttribute('role', 'status');
  const head = document.createElement('b');
  head.textContent = a.title;
  head.style.display = 'block';
  live.append(head, a.text);
  box.append(live);
  box.onclick = hideHint;
  document.body.append(box);
}
