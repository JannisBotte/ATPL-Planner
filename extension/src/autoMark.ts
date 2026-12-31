/**
 * Puts the question on screen into one of your bookmark categories in ATPLQ, or takes it out, by the site's own button:
 * the same clicks you would make. Only when you switched it on in the planner, and only in a study test.
 *
 * It finds the button by its name or icon ("bookmark") and the category by its exact name, clicks only when each is
 * clear, never takes a guess that could undo a bookmark, and says "done" only once ATPLQ confirmed it (its own saved
 * request, or the category's tick). Anything else is left to you, with a short log of what it found (no words from the page).
 */
import type { MarkOp } from '../../src/shared/ladder';
import { desc, press, visible } from './newTestForm';

export interface MarkResult {
  ok: boolean;
  log: string[];
  /** Something was set or taken out; false when all was as wanted already. */
  changed?: boolean;
}

export interface MarkEnv {
  /** Requests about bookmarks the site has made and had answered so far. */
  saves: () => number;
  /** Still the same question on screen? */
  same: () => boolean;
  /** The question has a bookmark already. */
  saved: boolean;
  sleep?: (ms: number) => Promise<void>;
}

/** Does this address save a bookmark? Loading the list of categories does not count. */
export const savesBookmark = (path: string) => {
  const last = path.toLowerCase().split('/').pop() ?? '';
  return (
    last.includes('bookmark') &&
    !last.startsWith('get') &&
    /save|add|set|update|toggle|create|remove|delete/.test(last.replace('bookmark', ''))
  );
};

const words = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
const NAMES = ['class', 'title', 'aria-label', 'ngbtooltip', 'mattooltip', 'data-bs-original-title', 'data-original-title', 'src'];
const says = (el: Element) => NAMES.map((a) => el.getAttribute(a) ?? '').join(' ');

/** The question's bookmark button: null when there is none, or more than one it could be. */
export function bookmarkButton(doc: Document, log: string[] = []): HTMLElement | null {
  // ATPLQ's own: the link beside the question (its round button opens the list of all bookmarks instead)
  const own = Array.from(doc.querySelectorAll<HTMLElement>('#questionBookmarkButton, .bookmark-trigger')).filter(visible);
  if (own.length === 1) {
    log.push(`button: ${desc(own[0])}`);
    return own[0];
  }
  const found = new Set<HTMLElement>();
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>('button, a, i, svg, img, span, [role=button]'))) {
    const s = says(el);
    if (
      !/bookmark/i.test(s) ||
      /journal-bookmark/i.test(s) ||
      el.closest('nav, header, footer, [id^="atpl-planner"], .bookmark-fab, .bookmark-dot')
    )
      continue;
    const b = el.closest<HTMLElement>('button, a, [role=button]') ?? el.closest<HTMLElement>('span, div') ?? el;
    // a link that leads to another page is not it
    const href = b.getAttribute('href');
    if ((href && !/^(#|javascript:)/i.test(href)) || !visible(b)) continue;
    found.add(b);
  }
  const all = [...found].filter((b) => ![...found].some((o) => o !== b && b.contains(o)));
  log.push(`button: ${all.slice(0, 6).map(desc).join(', ') || 'none'}`);
  return all.length === 1 ? all[0] : null;
}

/** The entry of a category in the open menu: the smallest element that says just its name (a count may follow). */
function entry(doc: Document, name: string, log?: string[]): HTMLElement | null {
  const want = name.trim().toLowerCase();
  const hits = Array.from(doc.querySelectorAll<HTMLElement>('label, button, li, a, span, div, p, [role^=menuitem], [role=option]')).filter(
    (el) =>
      words(el)
        .replace(/\s*\(?\d+\)?$/, '')
        .toLowerCase() === want &&
      !el.closest('nav, header, footer, [id^="atpl-planner"]') &&
      visible(el),
  );
  const inner = hits.filter((el) => !hits.some((o) => o !== el && el.contains(o)));
  if (inner.length !== 1) {
    if (inner.length)
      log?.push(
        `several: ${inner
          .slice(0, 5)
          .map((el) => `${desc(el.parentElement)}>${desc(el)}`)
          .join(', ')}`,
      );
    return null;
  }
  const row = inner[0].closest<HTMLElement>('label, button, li, a, [role^=menuitem], [role=option]');
  return row && hits.includes(row) ? row : inner[0];
}

/** Whether a category is ticked; null when the page does not say. */
function ticked(el: HTMLElement): boolean | null {
  const row = el.closest<HTMLElement>('label, li, [role^=menuitem], [role=option], button') ?? el;
  const near = row.querySelector('input') ? row : row.parentElement;
  const boxes = near ? Array.from(near.querySelectorAll<HTMLInputElement>('input[type=checkbox], input[type=radio]')) : [];
  if (boxes.length === 1) return boxes[0].checked;
  for (const x of [row, el]) {
    const a = x.getAttribute('aria-checked') ?? x.getAttribute('aria-selected') ?? x.getAttribute('aria-pressed');
    if (a === 'true' || a === 'false') return a === 'true';
  }
  return /(^|[\s-])(active|selected|checked)(\s|$)/.test(row.className) ? true : null;
}

export async function setBookmarks(doc: Document, ops: MarkOp[], env: MarkEnv): Promise<MarkResult> {
  const sleep = env.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const log: string[] = [];
  const give = (why: string): MarkResult => ({ ok: false, log: [...log, why] });
  const until = async <T>(f: () => T | null | false, ms: number): Promise<T | null> => {
    for (let t = 0; t <= ms; t += 100) {
      const v = f();
      if (v) return v;
      await sleep(100);
    }
    return null;
  };
  const menu = () => ops.map((o) => entry(doc, o.name)).find(Boolean) ?? null;

  const button = bookmarkButton(doc, log);
  if (!button) return give('no single bookmark button');
  const before = env.saves();
  const wasOpen = !!menu();
  if (!wasOpen) press(button);
  const open = await until(() => menu() || env.saves() > before, 2500);
  if (!menu()) {
    // some buttons save at once, into ATPLQ's own category: that is what was wanted, or it is left to you
    if (open && ops.length === 1 && ops[0].on && /^review later$/i.test(ops[0].name)) return { ok: true, log: [...log, 'saved at once'] };
    for (const o of ops) entry(doc, o.name, log);
    return give(open ? 'the button saved at once' : env.same() ? 'no category with that name' : 'next question');
  }

  let ok = true;
  let changed = false;
  for (const op of ops) {
    const el = entry(doc, op.name, log);
    if (!el) {
      log.push('category: not there');
      // nothing to take out of a category that does not exist
      if (op.on) ok = false;
      continue;
    }
    const now = ticked(el);
    log.push(`category: ${desc(el)} ${now}`);
    if (now === op.on) continue;
    // without a tick to see, a click could undo what is there
    if (now === null && (env.saved || !op.on)) {
      ok = false;
      continue;
    }
    if (!env.same()) return give('next question');
    const n = env.saves();
    press(el);
    const done = await until(() => {
      const e = entry(doc, op.name);
      return env.saves() > n || (e && ticked(e) === op.on);
    }, 2000);
    log.push(done ? 'confirmed' : 'not confirmed');
    if (done) changed = true;
    else ok = false;
  }
  // leave the page as it was
  if (!wasOpen && menu() && env.same()) press(button);
  return { ok, log, changed };
}
