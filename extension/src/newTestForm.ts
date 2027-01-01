/**
 * Fills in ATPLQ's "New Test" form for a set from the planner: subject, Study or Exam, real exam questions,
 * only the set's topics ticked, My progress and the number of questions. It never clicks Start Test.
 *
 * It looks for ATPLQ's own fields first (#lesson, #onlyRealExam, the topic boxes "sub2104", .subj-max) and falls
 * back to the words on the page (labels like "050-01 - The atmosphere", "Start Test"), so small changes to its
 * look do not break it. It goes one step at a time and lets ATPLQ catch up after each, as a person would; ATPLQ
 * keeps a running total of questions that goes wrong when boxes change faster than it recounts. What it cannot
 * find, it leaves alone and names, so you can do that step yourself. Every step goes into a short log (field
 * names and counts, nothing personal) that the note on the page can copy.
 */
import type { PreparedSet } from '../../src/shared/schema';

export interface FillReport {
  /** Steps done. */
  done: string[];
  /** Steps to do yourself, in your words. */
  todo: string[];
  /** The Start Test button, if found (outlined, never clicked). */
  start: HTMLElement | null;
  /** What each step found and the total ATPLQ showed after it, to paste when something is off. */
  log: string[];
}

type Wait = (ms: number) => Promise<void>;
const sleep: Wait = (ms) => new Promise((r) => setTimeout(r, ms));

const text = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();

/** Not inside something hidden. */
export function visible(el: HTMLElement): boolean {
  for (let e: HTMLElement | null = el; e; e = e.parentElement) {
    if (e.hidden || e.getAttribute('aria-hidden') === 'true') return false;
    const st = e.ownerDocument.defaultView?.getComputedStyle(e);
    if (st && (st.display === 'none' || st.visibility === 'hidden')) return false;
  }
  return true;
}

/** Elements whose own text (not a long container's) matches. */
function byText(root: ParentNode, re: RegExp, sel = '*'): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (const el of Array.from(root.querySelectorAll<HTMLElement>(sel))) {
    const t = text(el);
    if (t.length > 200 || !re.test(t)) continue;
    // keep the innermost match only, and only what is on show
    if (Array.from(el.children).some((c) => re.test(text(c)))) continue;
    if (!visible(el)) continue;
    out.push(el);
  }
  return out;
}

type Box = HTMLInputElement | HTMLElement;
const isBox = (el: Element): el is Box =>
  (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) || el.getAttribute('role') === 'checkbox';
const boxesIn = (el: Element): Box[] =>
  Array.from(el.querySelectorAll('input[type=checkbox], input[type=radio], [role=checkbox]')).filter(isBox) as Box[];
const checked = (b: Box) => (b instanceof HTMLInputElement ? b.checked : b.getAttribute('aria-checked') === 'true');

/** The checkbox that belongs to a label: the first one in the nearest ancestor that holds one. */
function boxFor(label: HTMLElement): Box | null {
  if (label instanceof HTMLLabelElement && label.control && isBox(label.control)) return label.control;
  for (let el: HTMLElement | null = label; el; el = el.parentElement) {
    const b = boxesIn(el);
    if (b.length) return b[0];
  }
  return null;
}

/** Sets a field's value the way typing would, so the site's own code sees it. */
function setValue(input: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto = input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

const CODE = /(\d{3}-\d{2}(?:-\d{2})?) - /;

/**
 * Topic and subtopic rows by their id, e.g. "050-01" → its checkbox. ATPLQ's own boxes ("sub2104" with the words
 * in their row) count also while folded away; elsewhere the words on show lead to the box.
 */
function topicRows(doc: Document): Map<string, Box> {
  const m = new Map<string, Box>();
  for (const b of Array.from(doc.querySelectorAll<HTMLInputElement>('input.lessonSub[id^="sub"]'))) {
    const row = b.closest('.accordion-heading, .accordion-inner') ?? b.parentElement?.parentElement;
    const id = row && CODE.exec(text(row))?.[1];
    if (id && !m.has(id)) m.set(id, b);
  }
  if (m.size) return m;
  for (const el of byText(doc, /^\d{3}-\d{2}(-\d{2})? - /)) {
    const id = text(el).slice(0, text(el).indexOf(' - '));
    const b = boxFor(el);
    if (b && !m.has(id)) m.set(id, b);
  }
  return m;
}

/** A short name for an element in the log: tag, id and two class names. Never its words. */
export const desc = (el: Element | null | undefined) =>
  el
    ? el.tagName.toLowerCase() +
      (el.id ? `#${el.id}` : '') +
      Array.from(el.classList)
        .filter((c) => !c.startsWith('ng-'))
        .slice(0, 2)
        .map((c) => `.${c}`)
        .join('')
    : 'none';

/** A click the way a mouse makes it: pointer and mouse down and up, then click, so handlers on any of them fire. */
export function press(el: HTMLElement) {
  const o = { bubbles: true, cancelable: true, composed: true, button: 0 };
  const P = typeof PointerEvent === 'function' ? PointerEvent : MouseEvent;
  el.dispatchEvent(new P('pointerdown', o));
  el.dispatchEvent(new MouseEvent('mousedown', o));
  el.focus?.();
  el.dispatchEvent(new P('pointerup', o));
  el.dispatchEvent(new MouseEvent('mouseup', o));
  el.click();
}

const KEYS: Record<string, number> = { ArrowDown: 40, Escape: 27, Enter: 13 };
const key = (el: HTMLElement, k: string) =>
  el.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: k, keyCode: KEYS[k], which: KEYS[k], bubbles: true }));

/** The Start Test button's words, with or without an icon before them. */
const START = /^(?:.{0,3}\s)?Start Test$/i;

/** Is this the New Test form? */
export const isNewTest = (doc: Document) => byText(doc, START).length > 0 && topicRows(doc).size > 0;

/** Is this a tap on Start Test? */
export const startsTest = (el: Element | null): boolean => {
  const b = el?.closest('button, a, [role=button]') ?? el;
  return !!b && START.test(text(b));
};

/** Whether the form asks for "Incorrectly answered"; null while the page does not hold that filter (ATPLQ takes folded filters out of the page). */
export const asksWrong = (doc: Document) => asks(doc, /^Incorrectly answered/i);
/** The same for "Bookmarked questions". */
export const asksMarked = (doc: Document) => asks(doc, /^Bookmarked questions/i);

function asks(doc: Document, re: RegExp): boolean | null {
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>('label, span, div, p, td, li'))) {
    if (!re.test(text(el)) || text(el).length > 60 || Array.from(el.children).some((c) => re.test(text(c)))) continue;
    const b = boxFor(el);
    if (b) return checked(b);
  }
  return null;
}

/** The subject choice of the New Test page ("050 - Meteorology"), there before any topics show. */
const subjectSelect = (doc: Document) =>
  Array.from(doc.querySelectorAll('select')).find((s) => Array.from(s.options).some((o) => /^\d{3}\s*-\s/.test(o.text.trim())));

/** ATPLQ's New Test page: app.atplquestions.com/test. */
export const TEST_PATH = /^\/(?:new-?)?test\/?$/i;

/**
 * The New Test page, also before its topics show (the form fills in what is missing): its subject choice, with
 * Start Test or at New Test's address (ATPLQ shows Start Test only once a subject and Study are chosen).
 */
export const isNewTestPage = (doc: Document) =>
  isNewTest(doc) ||
  (!!(doc.querySelector('select#lesson') ?? subjectSelect(doc)) &&
    (byText(doc, START).length > 0 || TEST_PATH.test(doc.location?.pathname ?? '')));

const NEW_TEST = /^(?:\W{0,3}\s*)?(?:new )?test$/i;

/** The way to New Test on any ATPLQ page: its link in the menu ("TEST", or "New Test"), also while the menu is folded away. */
export function newTestLink(doc: Document): HTMLElement | null {
  const path = (e: Element) => {
    try {
      return e instanceof HTMLAnchorElement && e.getAttribute('href') ? new URL(e.href, doc.baseURI).pathname : '';
    } catch {
      return '';
    }
  };
  const hits = Array.from(doc.querySelectorAll<HTMLElement>('a, button, [role=link], [role=menuitem], [role=tab]')).filter(
    (e) => NEW_TEST.test(text(e)) || TEST_PATH.test(path(e)),
  );
  return hits.find((e) => TEST_PATH.test(path(e))) ?? hits.find((e) => path(e)) ?? hits[0] ?? null;
}

/** Goes to New Test from wherever you are on ATPLQ, and waits for its form. False when there is no way there yet. */
export async function openNewTest(doc: Document, wait: Wait = sleep, ms = 8000): Promise<boolean> {
  if (isNewTestPage(doc)) return true;
  const link = newTestLink(doc);
  if (!link) return false;
  link.click();
  return !!(await until(() => isNewTestPage(doc), wait, ms));
}

async function until<T>(get: () => T | null | undefined, wait: Wait, ms = 4000): Promise<T | null> {
  for (let t = 0; t <= ms; t += 200) {
    const v = get();
    if (v) return v;
    await wait(200);
  }
  return null;
}

/** The words a country from Settings may go by in ATPLQ: "Austria (Austro Control)" → itself, "Austria", "Austro Control". */
export function countryNames(label: string): string[] {
  const m = /^(.*?)\s*\((.*)\)\s*$/.exec(label.trim());
  return [label.trim(), ...(m ? [m[1], m[2]] : [])].map((x) => x.toLowerCase()).filter((x) => x.length >= 2);
}
const isCountry = (t: string, label: string) => countryNames(label).includes(t.trim().toLowerCase());

/** Inside an open list of choices, not a chosen value. */
const LIST = '[role=option], [role=listbox], .dropdown-list, .ng-dropdown-panel, .cdk-overlay-container, ul';

/** Leaf texts in an element: the chips of a multi-select, without its "×" buttons, labels and open list. */
function chipTexts(box: Element): string[] {
  return Array.from(box.querySelectorAll<HTMLElement>('*'))
    .filter((el) => !el.children.length && visible(el) && !el.closest(LIST))
    .map(text)
    .filter((t) => t && !/^[×x✕✖▾▼⌄]$/i.test(t) && !/^(optional|select countr(y|ies))$/i.test(t));
}

const FIELD =
  '[role=combobox], ng-select, .multiselect-dropdown, select[multiple], input[type=text], input[type=search], input:not([type])';
const after = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

/** The "Only Real Exam Questions" label: ATPLQ's own, or by its words. */
const realLabel = (doc: Document) =>
  doc.querySelector<HTMLElement>('label[for="onlyRealExam"]') ?? byText(doc, /^only real exam questions$/i)[0] ?? null;

/** The countries field: by its "Select Country" prompt, else the first field after "Only Real Exam Questions", not "Min. Appearance". */
function countryField(doc: Document): { field: HTMLElement; box: HTMLElement } | null {
  const real = realLabel(doc);
  const firstTopic = topicRows(doc).values().next().value;
  const prompt = byText(doc, /^select countr(y|ies)\b/i)[0];
  const candidates = prompt
    ? [prompt.closest<HTMLElement>(FIELD) ?? prompt]
    : Array.from(doc.querySelectorAll<HTMLElement>(FIELD)).filter(
        (el) => real && after(real, el) && !(firstTopic && !after(el, firstTopic)) && visible(el),
      );
  for (const el of candidates) {
    if (el.closest('.sf-menu, .dropdown-menu')) continue;
    // its box: the largest ancestor (up to four up) that holds no other field and not the label
    let box: HTMLElement = el.parentElement ?? el;
    for (let up = box, i = 0; i < 4 && up.parentElement; i++) {
      up = up.parentElement;
      if ((real && up.contains(real)) || Array.from(up.querySelectorAll(FIELD)).some((f) => f !== el && !el.contains(f) && !f.contains(el)))
        break;
      box = up;
    }
    if (/appearance/i.test(text(box)) && !prompt) continue;
    const field = el.closest<HTMLElement>('ng-select, .multiselect-dropdown, [role=combobox]') ?? el;
    return { field, box: field.contains(box) ? field : box };
  }
  return null;
}

/** Options on show in an open list. */
const optionsIn = (doc: Document) =>
  Array.from(
    doc.querySelectorAll<HTMLElement>(
      '[role=option], [role=listbox] li, .ng-option, mat-option, li.multiselect-item-checkbox, .dropdown-list li, [class*="option"]',
    ),
  ).filter((o) => visible(o) && text(o).length < 80 && !o.closest('.sf-menu') && !(o instanceof HTMLOptionElement));

async function chooseCountries(doc: Document, labels: string[], wait: Wait, log: (s: string) => void) {
  const found = countryField(doc);
  log(`countries field: ${desc(found?.field)}`);
  if (!found) return { missing: labels, names: [] as string[] };
  const { field, box } = found;
  const chosen = () => (field instanceof HTMLSelectElement ? Array.from(field.selectedOptions).map((o) => o.text) : chipTexts(box));
  const has = (l: string) => chosen().some((t) => isCountry(t, l));

  if (field instanceof HTMLSelectElement) {
    for (const o of Array.from(field.options)) if (labels.some((l) => isCountry(o.text, l))) o.selected = true;
    field.dispatchEvent(new Event('change', { bubbles: true }));
  } else {
    const input = (field.matches('input') ? field : field.querySelector('input:not([type=checkbox])')) as HTMLInputElement | null;
    // what opens it: the dropdown's button or prompt, else the field itself
    const trigger =
      field.querySelector<HTMLElement>('.dropdown-btn, .ng-select-container, .dropdown-toggle, [aria-haspopup]') ?? input ?? field;
    const open = async () => {
      if (optionsIn(doc).length) return true;
      for (const t of [trigger, input].filter(Boolean) as HTMLElement[]) {
        press(t);
        if (await until(() => optionsIn(doc).length > 0, wait, 800)) return true;
      }
      key(input ?? trigger, 'ArrowDown');
      return !!(await until(() => optionsIn(doc).length > 0, wait, 800));
    };
    for (const l of labels) {
      if (has(l)) continue;
      const opened = await open();
      const opts = optionsIn(doc);
      log(`countries list: ${opened ? `${opts.length} options (${desc(opts[0])})` : 'did not open'}`);
      if (!opened) break;
      const opt = opts.find((o) => isCountry(text(o), l));
      const on = opt && (opt.getAttribute('aria-selected') === 'true' || opt.querySelector<HTMLInputElement>('input:checked'));
      if (opt && !on) {
        press(opt);
        await wait(200);
      }
    }
    // close the list again: Escape, then a click outside it
    key(input ?? trigger, 'Escape');
    if (optionsIn(doc).length) press(doc.querySelector<HTMLElement>('h1, h2') ?? doc.body);
    (input ?? trigger).blur?.();
  }
  await wait(200);
  const names = chosen().filter((t) => labels.some((l) => isCountry(t, l)));
  log(`countries now: ${names.join(', ') || 'none'}`);
  return { missing: labels.filter((l) => !names.some((t) => isCountry(t, l))), names };
}

/** A saved filter of yours that names all these countries, e.g. "Real Examen, Austria+Germany". */
function savedFilterFor(doc: Document, labels: string[]): HTMLElement | null {
  const items = Array.from(doc.querySelectorAll<HTMLElement>('.sf-item, .sf-menu .dropdown-item'));
  return (
    items.find((it) => {
      const t = text(it).toLowerCase();
      return labels.every((l) => countryNames(l).some((n) => t.includes(n)));
    }) ?? null
  );
}

/**
 * Waits until the page holds still: the total and the ticks the same twice in a row. ATPLQ recounts after each
 * change, and a change made while it recounts can leave its total wrong (even below zero).
 */
async function settle(doc: Document, wait: Wait, ms = 3000) {
  const sig = () => `${totalText(doc)}|${doc.querySelectorAll('input:checked').length}|${doc.body.textContent?.length}`;
  let last = sig();
  let same = 0;
  for (let t = 0; t < ms && same < 3; t += 200) {
    await wait(200);
    const now = sig();
    same = now === last ? same + 1 : 0;
    last = now;
  }
}

/** The count block: "Contains [field] questions of N". */
function countBox(doc: Document): Element | null {
  const own = doc.querySelector('.subj-max, input.totalQuestionCount');
  if (own) return own.parentElement;
  return byText(doc, /^contains/i)[0]?.closest('div, section, form') ?? null;
}
function totalText(doc: Document) {
  const max = doc.querySelector('.subj-max');
  if (max) return text(max);
  const box = countBox(doc);
  return box ? (/of\s+(-?\s*[\d.,]+)/i.exec(text(box))?.[1] ?? '') : '';
}
/** N, with its sign: ATPLQ can show "of -1175". */
function total(doc: Document): number | null {
  const t = totalText(doc).replace(/\s/g, '');
  return /^-?[\d.,]+$/.test(t) ? Number(t.replace(/[.,]/g, '')) : null;
}

/** What the planner picks under My progress, by its words in ATPLQ (preparedSet). */
const PROGRESS = ['Previously unseen', 'Incorrectly answered', 'Last Real Exam Questions', 'Bookmarked questions'];

const CROSS = /^[×✕✖⨯xX]$/;
/** A category's name as the page shows it: without the cross, a dot or its count. */
const category = (s: string) =>
  s
    .replace(/[×✕✖⨯]/g, ' ')
    .replace(/\s+\d+\s*$/, '')
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    .trim()
    .toLowerCase();

/**
 * Under "Bookmarked questions" ATPLQ puts in all your categories once it is ticked: takes out those the set does not name.
 * The last one is never taken out, as none may well mean all. Returns the named ones that are in, or null without the field.
 */
async function chooseBookmarks(doc: Document, label: HTMLElement, names: string[], wait: Wait, log: (s: string) => void) {
  const want = names.map((n) => n.trim().toLowerCase());
  const next = () => byText(doc, /^(Previously unseen|My progress)/i)[0];
  // the part of the page around the label that holds the field, and nothing of the next group
  const area = () => {
    for (let el = label.parentElement; el; el = el.parentElement) {
      const stop = next();
      if (stop && el.contains(stop)) return null;
      if (crosses(el).length || el.querySelector('ng-select, [role=combobox], select[multiple]')) return el;
    }
    return null;
  };
  const crosses = (root: Element) =>
    Array.from(root.querySelectorAll<HTMLElement>('*')).filter(
      (x) => !x.children.length && (CROSS.test(text(x)) || x.matches('.ng-value-icon, .btn-close, .bi-x')) && visible(x),
    );
  const chips = () => {
    const root = area();
    return (root ? crosses(root) : []).flatMap((x) => {
      // the chip: the nearest element around the cross that says more than the cross
      let el = x.parentElement;
      while (el && el !== root && !category(text(el))) el = el.parentElement;
      // one that stands for several clears them all
      return el && el !== root && crosses(el).length === 1 ? [{ name: category(text(el)), x }] : [];
    });
  };
  await until(() => chips().length > 0, wait, 2000);
  const field = area();
  log(`bookmarks: ${desc(field?.querySelector('ng-select, [role=combobox]') ?? field)} ${chips().length} in`);
  if (!field) return null;
  const has = () => want.filter((n) => chips().some((c) => c.name === n));
  if (has().length < want.length) {
    const opener = field.querySelector<HTMLElement>(
      '.ng-select-container, [role=combobox], .dropdown-btn, .dropdown-toggle, [aria-haspopup], input:not([type=checkbox]):not([type=radio])',
    );
    for (const n of want.filter((x) => !has().includes(x))) {
      if (opener && !optionsIn(doc).length) press(opener);
      const option = await until(() => optionsIn(doc).find((o) => category(text(o)) === n), wait, 1000);
      log(`bookmark category: ${option ? desc(option) : 'not in the list'}`);
      if (option) press(option);
      await wait(200);
    }
    if (opener && optionsIn(doc).length) {
      key(opener.querySelector('input') ?? opener, 'Escape');
      if (optionsIn(doc).length) press(doc.querySelector<HTMLElement>('h1, h2') ?? doc.body);
    }
  }
  if (has().length)
    for (let i = 0; i < 20; i++) {
      const all = chips();
      const other = all.find((c) => !want.includes(c.name));
      if (!other) break;
      press(other.x);
      if (!(await until(() => chips().length < all.length, wait, 1500))) break;
    }
  const left = chips().filter((c) => !want.includes(c.name)).length;
  log(`bookmarks now: ${has().length} of ${want.length}, others ${left}`);
  return { chosen: names.filter((n) => has().includes(n.trim().toLowerCase())), left };
}

export async function fillNewTest(doc: Document, set: PreparedSet, wait: Wait = sleep): Promise<FillReport> {
  const done: string[] = [];
  const todo: string[] = [];
  const steps: string[] = [`set: ${set.subject} ${(set.subtopics?.length ? set.subtopics : set.topics).join(',')} · ${set.questions}`];
  const log = (s: string) => steps.push(`${s} · N=${total(doc) ?? '?'}`);
  const subj = new RegExp(`^${set.subject}\\b`);
  const ofSubject = () => Array.from(topicRows(doc).keys()).some((id) => id.startsWith(set.subject + '-'));
  log('start');

  // 1. subject: ATPLQ's #lesson, or the select with an option like "050 - Meteorology". Right after the page
  // opens, ATPLQ may still be loading its subjects: wait for the set's subject to be there
  const subjectSelectNow = () => doc.querySelector<HTMLSelectElement>('select#lesson') ?? subjectSelect(doc);
  const optionOf = (s: HTMLSelectElement | null | undefined) =>
    s ? Array.from(s.options).find((o) => subj.test(o.text.trim())) : undefined;
  if (!ofSubject()) await until(() => optionOf(subjectSelectNow()), wait, 10000);
  const select = subjectSelectNow();
  const opt = optionOf(select);
  if (select && opt) {
    if (select.value !== opt.value) {
      setValue(select, opt.value);
      // the topic list follows the subject
      await until(ofSubject, wait);
      await settle(doc, wait);
    }
    done.push(`Subject ${opt.text.trim()}`);
  } else if (!ofSubject()) {
    todo.push(`Choose subject ${set.subject}`);
  }
  log(`subject: ${desc(select)} → ${opt ? set.subject : 'not found'}`);

  // 2. Study or Exam, where the page has them (they may show only once the subject is chosen)
  const kindRe = set.kind === 'exam' ? /^exam$/i : /^study$/i;
  const kind = byText(doc, kindRe)[0] ?? (opt ? ((await until(() => byText(doc, kindRe)[0], wait, 2000)) ?? undefined) : undefined);
  if (kind) log(`kind: ${desc(kind.closest('button') ?? kind)}`);
  if (kind) {
    (kind.closest('button') ?? kind).click();
    done.push(set.kind === 'exam' ? 'Exam' : 'Study');
  } else if (!ofSubject()) todo.push(set.kind === 'exam' ? 'Choose Exam' : 'Choose Study');

  // the topics may show only once the subject and Study or Exam are chosen
  if (!ofSubject()) await until(ofSubject, wait, 3000);
  await settle(doc, wait, 1500);

  // 3. only real exam questions; the countries field shows once it is ticked
  const tickReal = async () => {
    const label = realLabel(doc);
    const b = (doc.getElementById('onlyRealExam') as HTMLInputElement | null) ?? (label && boxFor(label));
    if (b && !checked(b)) {
      b.click();
      await settle(doc, wait);
    }
    return b;
  };
  if (set.bookmarks) {
    // every bookmark counts, not only those from real exams
    const label = realLabel(doc);
    const b = (doc.getElementById('onlyRealExam') as HTMLInputElement | null) ?? (label && boxFor(label));
    if (b && checked(b)) {
      b.click();
      await settle(doc, wait);
    }
  }
  if (set.realExam) {
    const b = await tickReal();
    if (b) done.push('Only real exam questions');
    else todo.push('Tick Only Real Exam Questions');
    log(`real exam: ${desc(b)}`);
  }

  // 3b. countries and authorities, as chosen in Settings; else a saved filter of yours with them
  if (set.countries?.length) {
    if (set.realExam) await until(() => countryField(doc), wait, 2000);
    let { missing, names } = await chooseCountries(doc, set.countries, wait, log);
    if (missing.length) {
      const saved = savedFilterFor(doc, set.countries);
      log(`saved filter: ${saved ? desc(saved) : 'none'}`);
      if (saved) {
        const toggle = saved.closest('[ngbdropdown], .dropdown')?.querySelector<HTMLElement>('[ngbdropdowntoggle], .dropdown-toggle');
        if (toggle && !visible(saved)) {
          press(toggle);
          await until(() => visible(saved), wait, 1000);
        }
        press(saved);
        await settle(doc, wait);
        if (set.realExam) await tickReal();
        ({ missing } = await chooseCountries(doc, missing, wait, log));
        if (!missing.length) done.push(`Countries from your saved filter "${text(saved.querySelector('.sf-item-name') ?? saved)}"`);
      }
    } else done.push(`Countries ${names.join(', ')}`);
    if (missing.length) todo.push(`Choose countries: ${missing.join(', ')}`);
    else await settle(doc, wait);
  }

  // 4. My progress, often behind "Show More Filters". One still ticked from the set prepared before goes first:
  // ATPLQ joins them with "and", so two of them match nothing
  for (const other of PROGRESS.filter((x) => x !== set.progress)) {
    const label = byText(doc, new RegExp(`^${other}`, 'i'))[0];
    const b = label && boxFor(label);
    if (!b || !checked(b) || (b instanceof HTMLInputElement && b.type === 'radio')) continue;
    b.click();
    await settle(doc, wait);
    log(`progress off: ${other}`);
  }
  if (set.progress) {
    const want = new RegExp(`^${set.progress.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
    let label = byText(doc, want)[0];
    if (!label) {
      (doc.querySelector<HTMLElement>('button.ntf-more') ?? byText(doc, /show more filters/i)[0])?.click();
      label = (await until(() => byText(doc, want)[0], wait, 1500)) ?? undefined!;
    }
    const b = label && boxFor(label);
    const was = totalText(doc);
    if (b) {
      if (!checked(b)) {
        b.click();
        await settle(doc, wait);
      }
      if (!set.bookmarks) done.push(`My progress: ${set.progress}`);
      else {
        const r = await chooseBookmarks(doc, label, set.bookmarks, wait, log);
        // ATPLQ asks its server which topics have some
        await until(() => totalText(doc) !== was, wait, 3000);
        await settle(doc, wait);
        if (r?.chosen.length && !r.left) done.push(`Bookmarked questions: ${r.chosen.join(', ')}`);
        else todo.push(`Under Bookmarked questions, keep only ${set.bookmarks.join(', ')}`);
      }
    } else todo.push(set.bookmarks ? `Under My markings, tick ${set.progress}` : `Under My progress, pick ${set.progress}`);
    log(`progress: ${desc(b)}`);
  }

  // 5. topics: only the set's ones ticked, one box at a time, letting ATPLQ recount after each
  const wanted = new Set(set.subtopics?.length ? set.subtopics : set.topics);
  const isWanted = (id: string) => [...wanted].some((w) => id === w || id.startsWith(w + '-'));
  const parentOfWanted = (id: string) => [...wanted].some((w) => w.startsWith(id + '-'));
  const parentOf = (id: string) => id.split('-').slice(0, 2).join('-');
  const setBox = async (b: Box, on: boolean) => {
    if (checked(b) === on) return;
    const before = totalText(doc);
    b.click();
    // ATPLQ recounts after each box (sometimes by asking its server): wait for the new total, then for quiet
    await until(() => totalText(doc) !== before, wait, 1600);
    await settle(doc, wait, 2000);
  };
  let rows = topicRows(doc);
  // with this filter ATPLQ lists only topics that have a bookmark
  const none = !!set.bookmarks && !todo.length && wanted.size > 0 && ![...rows.keys()].some((id) => isWanted(id) || parentOfWanted(id));
  if (wanted.size) {
    // everything off: the "Subjects" box when it is on, then any box still on that should not be
    const all =
      (doc.getElementById('selectAll') as HTMLInputElement | null) ??
      (() => {
        const master = byText(doc, /^subjects$/i)[0];
        return master ? boxFor(master) : null;
      })();
    if (all && checked(all)) await setBox(all, false);
    rows = topicRows(doc);
    for (const [id, b] of rows) if (!isWanted(id) && checked(b)) await setBox(b, false);
    // the set's topics; a subtopic of a wanted topic follows its topic, so it is left alone
    rows = topicRows(doc);
    for (const [id, b] of rows) {
      if (id.split('-').length === 3 && wanted.has(parentOf(id))) continue;
      if (isWanted(id)) await setBox(b, true);
    }
    log(`topics: ${rows.size} boxes (${desc(rows.values().next().value as Element | undefined)})`);

    rows = topicRows(doc);
    const missing = [...wanted].filter((id) => !rows.has(id) || !checked(rows.get(id)!));
    const extra = [...rows].filter(([id, b]) => checked(b) && !isWanted(id) && !parentOfWanted(id));
    // ATPLQ's total gone wrong: untick and tick the set's boxes once more, as you would by hand
    const n = total(doc);
    if (!missing.length && n !== null && n < 0) {
      for (const id of wanted) {
        const b = rows.get(id);
        if (!b) continue;
        await setBox(b, false);
        await setBox(b, true);
      }
      log('topics ticked again for the total');
    }
    if (!missing.length && !extra.length) done.push(`Topics ${[...wanted].join(', ')}`);
    if (none) todo.push('No bookmarks saved here: nothing to repeat. Go on in the planner with the set itself');
    else if (set.bookmarks && missing.some((id) => rows.has(id)) === false && missing.length)
      done.push(`Topics ${[...wanted].filter((id) => !missing.includes(id)).join(', ')} (no bookmarks in ${missing.join(', ')})`);
    else for (const id of missing) todo.push(`Tick ${id}`);
    if (extra.length) todo.push(`Untick ${extra.map(([id]) => id).join(', ')}`);
  }

  // 6. number of questions: the field next to "Contains … questions of N", never more than the N ATPLQ has;
  // for "all that match" (0) it is set to N when it holds more
  if (!none) {
    const box = countBox(doc);
    await settle(doc, wait);
    const last = total(doc);
    const field =
      doc.querySelector<HTMLInputElement>('input.totalQuestionCount') ??
      box?.querySelector<HTMLInputElement>('input[type=number], input[type=text], input:not([type])');
    const range = doc.querySelector<HTMLInputElement>('input#questionRange') ?? box?.querySelector<HTMLInputElement>('input[type=range]');
    const max = Math.min(last ?? Infinity, Number(range?.max || field?.max || 0) || Infinity);
    const current = Number(field?.value || range?.value || 0);
    if (last !== null && last < 0) {
      todo.push(
        `ATPLQ shows no valid total (${last}): untick and tick one topic, or reload New Test, then set ${set.questions || 'the'} questions`,
      );
    } else {
      const n = set.questions > 0 ? Math.min(set.questions, max) : current > max ? max : 0;
      if (n > 0 && (field || range)) {
        if (field) setValue(field, String(n));
        if (range) setValue(range, String(n));
        await wait(150);
        const shown = field ? Number(field.value) : n;
        if (/-\d/.test(box ? text(box) : '') || shown > max) todo.push(`Set the number of questions to ${Math.max(1, max)} or fewer`);
        else if (set.questions > 0) done.push(n < set.questions ? `${n} questions (all ATPLQ has for this)` : `${n} questions`);
        else done.push(`All ${n} questions`);
      } else if (set.questions > 0 && max <= 0) todo.push('No questions match: check the topics and filters');
      else if (set.questions > 0) todo.push(`Set ${set.questions} questions`);
    }
    log(`count: ${desc(field)} ${desc(range)} → ${field?.value ?? range?.value ?? '?'}`);
  }

  // 7. Start Test: shown, never clicked
  const startEl = doc.querySelector<HTMLElement>('button.startStudy') ?? byText(doc, START)[0];
  const start = startEl ? ((startEl.closest('button, a, [role=button]') as HTMLElement | null) ?? startEl) : null;
  if (!start) todo.push('Find Start Test');
  log(`start: ${desc(start)}`);
  return { done, todo, start, log: steps };
}
