/** The planner's note on the bank's page: what is ready and what is left. Shared by the extension and the Safari bookmark. */
import type { PreparedSet } from '../../src/shared/schema';
import type { FillReport } from './newTestForm';

export function note(title: string, text: string, tone: 'ok' | 'warn' = 'ok') {
  document.getElementById('atpl-planner-banner')?.remove();
  const box = document.createElement('div');
  box.id = 'atpl-planner-banner';
  box.setAttribute('role', 'status');
  box.style.cssText =
    'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647;max-width:min(560px,calc(100vw - 24px));' +
    `background:${tone === 'ok' ? '#0f3d2a' : '#5a3a06'};color:#fff;border-radius:12px;padding:12px 40px 12px 16px;` +
    'font:14px/1.45 system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.35)';
  const head = document.createElement('div');
  head.style.fontWeight = '700';
  head.textContent = title;
  const body = document.createElement('div');
  body.textContent = text;
  const close = document.createElement('button');
  close.textContent = '×';
  close.setAttribute('aria-label', 'Close');
  close.style.cssText = 'position:absolute;top:6px;right:8px;background:none;border:0;color:#fff;font-size:20px;cursor:pointer';
  close.onclick = () => box.remove();
  box.append(head, body, close);
  document.body.append(box);
  setTimeout(() => box.remove(), 60_000);
}

/** After filling in the form: Start Test outlined (never clicked) and the note. */
export function showResult(set: PreparedSet, r: FillReport) {
  if (r.start) {
    r.start.scrollIntoView({ behavior: 'smooth', block: 'center' });
    r.start.style.outline = '3px solid #2ecc71';
    r.start.style.outlineOffset = '4px';
  }
  if (r.todo.length) note(`Almost ready: ${set.label}`, `Still to do: ${r.todo.join(' · ')}. Then click Start Test.`, 'warn');
  else note(`Set ready: ${set.label}`, 'Check it at a glance, then click Start Test.');
}
