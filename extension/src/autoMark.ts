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
  /** It is in there because this set it a moment ago: another click takes it out, tick or not. */
  mine?: boolean;
  sleep?: (ms: number) => Promise<void>;
}

/** Does this address save a bookmark? Loading the categories or the list of bookmarks does not count. */
export const savesBookmark = (path: string) => {
  const parts = path.toLowerCase().split('/').filter(Boolean);
  const last = parts.at(-1) ?? '';
  return (
    parts.some((p) => p.includes('bookmark')) &&
    !/^(get|list|load|fetch|search)/.test(last) &&
    /save|add|set|update|toggle|create|remove|delete|assign|mark(?!s?$)/.test(last.replace('bookmark', ''))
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

/** Really to be seen: not faded out or slid off the screen, as a closed list is that stays in the page. */
function shown(el: HTMLElement): boolean {
  if (!visible(el)) return false;
  const win = el.ownerDocument.defaultView;
  for (let e: HTMLElement | null = el; win && e; e = e.parentElement) if (win.getComputedStyle(e).opacity === '0') return false;
  // no sizes to go by in a page that is not drawn (tests)
  if (!win || !el.ownerDocument.documentElement.getBoundingClientRect().width) return true;
  const r = el.getBoundingClientRect();
  return r.width > 1 && r.height > 1 && r.right > 0 && r.left < win.innerWidth && r.bottom > 0 && r.top < win.innerHeight * 2;
}

const ROW = 'label, button, li, a, [role^=menuitem], [role=option], [role=checkbox]';
/** Just the name: no tick, dot or count around it. */
const plain = (s: string) =>
  s
    .replace(/\s*\(?\d+\)?\s*$/, '')
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    .toLowerCase();
const isName = (el: Element, name: string) => {
  const t = words(el);
  return t.length < name.length + 12 && plain(t) === plain(name);
};

/** The elements on screen that say just a category's name, the smallest of each. */
function entries(doc: Document, name: string): HTMLElement[] {
  const hits = Array.from(
    doc.querySelectorAll<HTMLElement>('label, button, li, a, span, div, p, small, b, strong, td, [role^=menuitem], [role=option]'),
  ).filter((el) => isName(el, name) && !el.closest('nav, header, footer, [id^="atpl-planner"]') && shown(el));
  return hits.filter((el) => !hits.some((o) => o !== el && el.contains(o)));
}

/**
 * The entry of a category in the menu that just opened. `old`: what said that name before (the list of all bookmarks has
 * the names, too), which is never it.
 */
function entry(doc: Document, name: string, old: Set<Element>, log?: string[]): HTMLElement | null {
  let inner = entries(doc, name).filter((el) => !old.has(el));
  if (inner.length > 1) {
    log?.push(
      `several: ${inner
        .slice(0, 5)
        .map((el) => `${desc(el.parentElement)}>${desc(el)}`)
        .join(', ')}`,
    );
    inner = inner.filter((el) => el.closest(ROW));
  }
  if (inner.length !== 1) return null;
  const row = inner[0].closest<HTMLElement>(ROW);
  return row && isName(row, name) ? row : inner[0];
}

/** What opened, for the details to copy: tags and classes, the length of a text, never the text. */
function outline(doc: Document, before: Set<Element>, names: string[]): string {
  const fresh = Array.from(doc.body?.querySelectorAll<HTMLElement>('*') ?? []).filter(
    (el) => !before.has(el) && !el.closest('[id^="atpl-planner"], script, style') && shown(el),
  );
  const tops = fresh.filter((el) => !el.parentElement || !fresh.includes(el.parentElement));
  const out: string[] = [];
  const walk = (el: Element, depth: number) => {
    if (out.length >= 45 || depth > 9) return;
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).reduce((n, t) => n + (t.textContent ?? '').trim().length, 0);
    const hit = names.some((n) => isName(el, n));
    out.push(`${'·'.repeat(depth)}${desc(el)}${own ? ` t${own}` : ''}${hit ? ' =name' : ''}`);
    for (const c of Array.from(el.children)) walk(c, depth + 1);
  };
  // the question itself may be drawn anew at the same time: what sounds like a menu first
  const menuLike = (el: Element) => (/bookmark|popover|dropdown|menu|modal|overlay|dialog/i.test(el.outerHTML.slice(0, 400)) ? 0 : 1);
  tops.sort((a, b) => menuLike(a) - menuLike(b));
  for (const el of tops.slice(0, 4)) walk(el, 0);
  return out.join('\n') || 'nothing opened';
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
  const around = [row, el, ...(row === el && el.parentElement ? [el.parentElement] : [])];
  return around.some((x) => /(^|[\s-])(active|selected|checked)(\s|$)/.test(x.getAttribute('class') ?? '')) ? true : null;
}

/** How the button or an entry looks, without what only says that a menu is open: a change means the bookmark was set. */
const look = (el: Element) =>
  [el, ...Array.from(el.querySelectorAll('*'))]
    .map(
      (e) =>
        e.tagName +
        [...e.classList].filter((c) => !/^(ng-|cdk-|show$|open|active$|focus|hover|collapsed)/.test(c)).join('.') +
        (e.getAttribute('src') ?? '') +
        (e.getAttribute('style') ?? '') +
        (e.getAttribute('fill') ?? ''),
    )
    .join('|');

/** How long ATPLQ may take to draw a question's button. */
const BUTTON_MS = 4000;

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

  // drawn, and not about to be replaced by the next question's
  let last: HTMLElement | null = null;
  const button = await until(() => {
    if (!env.same()) return null;
    const b = bookmarkButton(doc);
    const still = b && b === last;
    last = b;
    return still && b;
  }, BUTTON_MS);
  if (!env.same()) return give('next question before the button came');
  if (!button) {
    bookmarkButton(doc, log);
    return give('no single bookmark button');
  }
  log.push(`button: ${desc(button)}`);

  const names = ops.map((o) => o.name);
  let old = new Set<Element>(names.flatMap((n) => entries(doc, n)));
  const all = new Set<Element>(Array.from(doc.querySelectorAll('*')));
  if (old.size) log.push(`names on the page before: ${old.size}`);
  const find = (name: string, l?: string[]) => entry(doc, name, old, l);
  const menu = () => names.some((n) => find(n));
  let before = env.saves();
  let wasOpen = false;
  const bare = look(button);
  press(button);
  let open = await until(() => menu() || env.saves() > before, 2500);
  if (!open && old.size && ![...old].some((el) => el.isConnected && shown(el as HTMLElement))) {
    // the menu was open already, and that closed it
    wasOpen = true;
    old = new Set();
    before = env.saves();
    press(button);
    open = await until(menu, 2500);
  }
  if (!menu()) {
    // some buttons save at once, into ATPLQ's own category: that is what was wanted, or it is left to you
    if (open && ops.length === 1 && ops[0].on && /^review later$/i.test(ops[0].name)) return { ok: true, log: [...log, 'saved at once'] };
    for (const n of names) find(n, log);
    log.push(outline(doc, all, names));
    return give(open ? 'the button saved at once' : env.same() ? 'no category with that name' : 'next question');
  }
  const close = () => {
    if (!wasOpen && button.isConnected && menu()) press(button);
  };

  let ok = true;
  let changed = false;
  for (const op of ops) {
    const el = find(op.name, log);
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
    if (now === null && (env.saved || !op.on) && !(env.mine && !op.on)) {
      ok = false;
      continue;
    }
    if (!env.same()) {
      close();
      return give('next question');
    }
    const n = env.saves();
    const row = el.closest<HTMLElement>(ROW) ?? el.parentElement ?? el;
    const rowWas = look(row);
    press(el);
    const how = () => {
      if (env.saves() > n) return 'saved';
      const e = find(op.name);
      if (e && ticked(e) === op.on) return 'tick';
      if (button.isConnected && env.same() && look(button) !== bare) return 'button changed';
      return row.isConnected && look(row) !== rowWas ? 'entry changed' : null;
    };
    let done = await until(how, 2000);
    if (!done && env.same()) {
      // a menu with a button of its own to save
      const save = Array.from(doc.querySelectorAll<HTMLElement>('button, [role=button]')).filter(
        (b) => !all.has(b) && /^(save|apply|done|ok)$/i.test(words(b)) && !b.closest('[id^="atpl-planner"]') && shown(b),
      );
      if (save.length === 1) {
        log.push(`save: ${desc(save[0])}`);
        press(save[0]);
        done = await until(how, 2000);
      }
    }
    log.push(done ? `confirmed: ${done}` : 'not confirmed');
    if (done) changed = true;
    else ok = false;
  }
  if (!ok) log.push(outline(doc, all, names));
  // leave the page as it was
  close();
  return { ok, log, changed };
}
