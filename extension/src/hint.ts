/** The small note at the bottom right of an ATPLQ question: how well it sits and what to do. A tap hides it. */
import type { Advice } from '../../src/shared/ladder';

const ID = 'atpl-planner-hint';
const COLOR: Record<Advice['tone'], string> = { save: '#1d4f91', keep: '#3d4757', safe: '#0f5132', hard: '#8a3b12' };

/** A short question with Yes and No, in the same place. */
export function askHint(title: string, text: string, answer: (yes: boolean) => void) {
  hideHint(true);
  showHint({ tone: 'keep', title, text, ops: [], done: '' });
  const box = document.getElementById(ID);
  if (!box) return;
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:8px;margin-top:10px';
  for (const [label, yes] of [
    ['Yes', true],
    ['No', false],
  ] as const) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText =
      'flex:1;min-height:40px;background:rgba(255,255,255,.15);border:1px solid rgba(255,255,255,.4);color:#fff;border-radius:8px;font:inherit;font-weight:600;cursor:pointer';
    b.onclick = (e) => {
      e.stopPropagation();
      hideHint();
      answer(yes);
    };
    row.append(b);
  }
  box.append(row);
}

/** One that is to stay goes only when tapped, not with the next question. */
export const hideHint = (all = false) => {
  const box = document.getElementById(ID);
  if (box && (all || !box.dataset.stays)) box.remove();
};

/** `text` replaces what to do yourself; `details`: what an automatic bookmark found, to copy when it did not work.
 * `onClose`: the note stays over the next questions until it is tapped. */
export function showHint(a: Advice, text = a.text, details?: string[], onClose?: () => void) {
  hideHint(!!onClose);
  if (!document.body || document.getElementById(ID)) return;
  const box = document.createElement('div');
  box.id = ID;
  box.title = 'Hide';
  if (onClose) box.dataset.stays = '1';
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
  live.append(head, text);
  box.append(live);
  if (details?.length) {
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.textContent = 'Copy details';
    copy.style.cssText =
      'display:block;margin-top:8px;background:rgba(255,255,255,.15);border:1px solid rgba(255,255,255,.4);color:#fff;border-radius:8px;padding:6px 10px;font:inherit;font-size:13px;cursor:pointer';
    copy.onclick = async (e) => {
      e.stopPropagation();
      const all = ['ATPL Planner bookmark', ...details].join('\n');
      try {
        await navigator.clipboard.writeText(all);
        copy.textContent = 'Copied';
      } catch {
        window.prompt('Copy these details:', all);
      }
    };
    box.append(copy);
  }

  box.onclick = () => {
    hideHint(true);
    onClose?.();
  };
  document.body.append(box);
}
