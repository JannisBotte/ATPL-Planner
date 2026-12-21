/**
 * Fills in ATPLQ's "New Test" form for a set from the planner: subject, Study or Exam, real exam questions,
 * only the set's topics ticked, My progress and the number of questions. It never clicks Start Test.
 *
 * Everything is found by the words on the page (labels like "050-01 - The atmosphere", "Start Test"),
 * not by the site's class names, so small changes to its look do not break it. What it cannot find,
 * it leaves alone and names, so you can do that step yourself.
 */
import type { PreparedSet } from '../../src/shared/schema';

export interface FillReport {
  /** Steps done. */
  done: string[];
  /** Steps to do yourself, in your words. */
  todo: string[];
  /** The Start Test button, if found (outlined, never clicked). */
  start: HTMLElement | null;
}

type Wait = (ms: number) => Promise<void>;
const sleep: Wait = (ms) => new Promise((r) => setTimeout(r, ms));

const text = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();

/** Not inside something hidden. */
function visible(el: HTMLElement): boolean {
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

const tick = (b: Box, on: boolean) => {
  if (checked(b) !== on) b.click();
};

/** Sets a field's value the way typing would, so the site's own code sees it. */
function setValue(input: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto = input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Topic and subtopic rows by their id, e.g. "050-01" → its checkbox. */
function topicRows(doc: Document): Map<string, Box> {
  const m = new Map<string, Box>();
  for (const el of byText(doc, /^\d{3}-\d{2}(-\d{2})? - /)) {
    const id = text(el).slice(0, text(el).indexOf(' - '));
    const b = boxFor(el);
    if (b && !m.has(id)) m.set(id, b);
  }
  return m;
}

/** The Start Test button's words, with or without an icon before them. */
const START = /^(?:.{0,3}\s)?Start Test$/i;

/** Is this the New Test form? */
export const isNewTest = (doc: Document) => byText(doc, START).length > 0 && topicRows(doc).size > 0;

/** The subject choice of the New Test page ("050 - Meteorology"), there before any topics show. */
const subjectSelect = (doc: Document) =>
  Array.from(doc.querySelectorAll('select')).find((s) => Array.from(s.options).some((o) => /^\d{3}\s*-\s/.test(o.text.trim())));

/** The New Test page, also before its topics show (the form fills in what is missing). */
export const isNewTestPage = (doc: Document) => isNewTest(doc) || (byText(doc, START).length > 0 && !!subjectSelect(doc));

const NEW_TEST = /^(?:\W{0,3}\s*)?new test$/i;

/** The way to New Test on any ATPLQ page: its link in the menu (also while the menu is folded away). */
export function newTestLink(doc: Document): HTMLElement | null {
  const hits = Array.from(doc.querySelectorAll<HTMLElement>('a, button, [role=link], [role=menuitem], [role=tab]')).filter((e) =>
    NEW_TEST.test(text(e)),
  );
  return hits.find((e) => e instanceof HTMLAnchorElement && e.getAttribute('href')) ?? hits[0] ?? null;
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

/** Leaf texts in an element: the chips of a multi-select, without its "×" buttons and labels. */
function chipTexts(box: Element): string[] {
  return Array.from(box.querySelectorAll<HTMLElement>('*'))
    .filter((el) => !el.children.length && visible(el) && !el.closest('[role=option], [role=listbox]'))
    .map(text)
    .filter((t) => t && !/^[×x✕✖▾▼⌄]$/i.test(t) && !/^optional$/i.test(t));
}

const FIELD = '[role=combobox], select[multiple], input[type=text], input[type=search], input:not([type])';
const after = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

/** The countries field: the first one after "Only Real Exam Questions" and before the topics, not "Min. Appearance". */
function countryField(doc: Document): { field: HTMLElement; box: HTMLElement } | null {
  const real = byText(doc, /^only real exam questions$/i)[0];
  const firstTopic = byText(doc, /^\d{3}-\d{2} - /)[0];
  if (!real) return null;
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>(FIELD))) {
    if (!after(real, el) || (firstTopic && !after(el, firstTopic)) || !visible(el)) continue;
    // its box: the largest ancestor (up to four up) that holds no other field and not the label
    let box: HTMLElement = el.parentElement ?? el;
    for (let up = box, i = 0; i < 4 && up.parentElement; i++) {
      up = up.parentElement;
      if (up.contains(real) || Array.from(up.querySelectorAll(FIELD)).some((f) => f !== el && !el.contains(f) && !f.contains(el))) break;
      box = up;
    }
    if (/appearance/i.test(text(box))) continue;
    return { field: el.closest<HTMLElement>('[role=combobox]') ?? el, box };
  }
  return null;
}

/** Options on show in an open list. */
const optionsIn = (doc: Document) =>
  Array.from(doc.querySelectorAll<HTMLElement>('[role=option], [role=listbox] li, [class*="option"]')).filter(
    (o) => visible(o) && text(o).length < 80,
  );

async function chooseCountries(doc: Document, labels: string[], wait: Wait, done: string[], todo: string[]) {
  const found = countryField(doc);
  if (!found) {
    todo.push(`Choose countries: ${labels.join(', ')}`);
    return;
  }
  const { field, box } = found;
  const chosen = () => chipTexts(box);
  const has = (l: string) => chosen().some((t) => isCountry(t, l));

  if (field instanceof HTMLSelectElement) {
    for (const o of Array.from(field.options)) if (labels.some((l) => isCountry(o.text, l))) o.selected = true;
    field.dispatchEvent(new Event('change', { bubbles: true }));
  } else {
    const input = (field.matches('input') ? field : field.querySelector('input')) as HTMLInputElement | null;
    const open = async () => {
      (input ?? field).focus();
      for (const t of [input, field].filter(Boolean) as HTMLElement[]) t.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      field.click();
      if (await until(() => optionsIn(doc).length > 0, wait, 800)) return true;
      (input ?? field).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true }));
      return !!(await until(() => optionsIn(doc).length > 0, wait, 800));
    };
    for (const l of labels) {
      if (has(l)) continue;
      if (!(await open())) break;
      const opt = optionsIn(doc).find((o) => isCountry(text(o), l));
      if (opt && opt.getAttribute('aria-selected') !== 'true') {
        opt.click();
        await wait(150);
      }
    }
    // close the list again
    (input ?? field).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    (input ?? field).blur();
  }
  await wait(150);
  const now = field instanceof HTMLSelectElement ? Array.from(field.selectedOptions).map((o) => o.text) : chosen();
  const missing = labels.filter((l) => !now.some((t) => isCountry(t, l)));
  const extra = now.filter((t) => !labels.some((l) => isCountry(t, l)));
  if (!missing.length) done.push(`Countries ${now.filter((t) => labels.some((l) => isCountry(t, l))).join(', ')}`);
  else todo.push(`Choose countries: ${missing.join(', ')}`);
  if (extra.length) todo.push(`Remove countries: ${extra.join(', ')}`);
}

export async function fillNewTest(doc: Document, set: PreparedSet, wait: Wait = sleep): Promise<FillReport> {
  const done: string[] = [];
  const todo: string[] = [];
  const subj = new RegExp(`^${set.subject}\\b`);

  // 1. subject: the select with an option like "050 - Meteorology"
  const select = subjectSelect(doc);
  const opt = select && Array.from(select.options).find((o) => subj.test(o.text.trim()));
  if (select && opt) {
    if (select.value !== opt.value) {
      setValue(select, opt.value);
      // the topic list follows the subject
      await until(() => Array.from(topicRows(doc).keys()).some((id) => id.startsWith(set.subject + '-')), wait);
    }
    done.push(`Subject ${opt.text.trim()}`);
  } else if (!Array.from(topicRows(doc).keys()).some((id) => id.startsWith(set.subject + '-'))) {
    todo.push(`Choose subject ${set.subject}`);
  }

  // 2. Study or Exam
  const kind = byText(doc, set.kind === 'exam' ? /^exam$/i : /^study$/i).map((el) => el.closest('button') ?? el)[0];
  if (kind) {
    kind.click();
    done.push(set.kind === 'exam' ? 'Exam' : 'Study');
  } else todo.push(set.kind === 'exam' ? 'Choose Exam' : 'Choose Study');

  // the topics may show only once the subject and Study or Exam are chosen
  if (!Array.from(topicRows(doc).keys()).some((id) => id.startsWith(set.subject + '-')))
    await until(() => Array.from(topicRows(doc).keys()).some((id) => id.startsWith(set.subject + '-')), wait, 3000);

  // 3. only real exam questions
  if (set.realExam) {
    const label = byText(doc, /^only real exam questions$/i)[0];
    const b = label && boxFor(label);
    if (b) {
      tick(b, true);
      done.push('Only real exam questions');
    } else todo.push('Tick Only Real Exam Questions');
  }

  // 3b. countries and authorities, as chosen in Settings
  if (set.countries?.length) await chooseCountries(doc, set.countries, wait, done, todo);

  // 4. My progress, often behind "Show More Filters"
  if (set.progress) {
    const want = new RegExp(`^${set.progress.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
    let label = byText(doc, want)[0];
    if (!label) {
      byText(doc, /show more filters/i)[0]?.click();
      label = (await until(() => byText(doc, want)[0], wait, 1500)) ?? undefined!;
    }
    const b = label && boxFor(label);
    if (b) {
      tick(b, true);
      done.push(`My progress: ${set.progress}`);
    } else todo.push(`Under My progress, pick ${set.progress}`);
  }

  // 5. topics: only the set's ones ticked
  const wanted = new Set(set.subtopics?.length ? set.subtopics : set.topics);
  let rows = topicRows(doc);
  if (wanted.size) {
    const master = byText(doc, /^subjects$/i)[0];
    const all = master && boxFor(master);
    if (all && checked(all)) all.click();
    for (let pass = 0; pass < 3; pass++) {
      await wait(250);
      rows = topicRows(doc);
      for (const [id, b] of rows) {
        // a topic of a wanted subtopic stays as the site sets it (half ticked)
        const parentOfWanted = [...wanted].some((w) => w.startsWith(id + '-'));
        const inWanted = [...wanted].some((w) => id === w || id.startsWith(w + '-'));
        if (parentOfWanted) continue;
        tick(b, inWanted);
      }
    }
    await wait(250);
    rows = topicRows(doc);
    const missing = [...wanted].filter((id) => !rows.has(id) || !checked(rows.get(id)!));
    const extra = [...rows].filter(
      ([id, b]) => checked(b) && ![...wanted].some((w) => id === w || id.startsWith(w + '-') || w.startsWith(id + '-')),
    );
    if (!missing.length && !extra.length) done.push(`Topics ${[...wanted].join(', ')}`);
    for (const id of missing) todo.push(`Tick ${id}`);
    if (extra.length) todo.push(`Untick ${extra.map(([id]) => id).join(', ')}`);
  }

  // 6. number of questions: the field next to "Contains … questions of N", never more than the N ATPLQ has;
  // for "all that match" (0) it is set to N when it holds more
  {
    const contains = byText(doc, /^contains/i)[0];
    const box = contains?.closest('div, section, form') ?? null;
    const ofN = () => {
      const m = /of\s+([\d.,]+)/i.exec(box ? text(box) : '');
      return m ? Number(m[1].replace(/[.,]/g, '')) : null;
    };
    // N follows the topics and filters just set: wait until it holds still
    let last = ofN();
    for (let t = 0; box && t < 3000; t += 400) {
      await wait(400);
      const now = ofN();
      if (now === last) break;
      last = now;
    }
    const field = box?.querySelector<HTMLInputElement>('input[type=number], input[type=text], input:not([type])');
    const range = box?.querySelector<HTMLInputElement>('input[type=range]');
    const max = Math.min(last ?? Infinity, Number(range?.max || field?.max || 0) || Infinity);
    const current = Number(field?.value || range?.value || 0);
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

  // 7. Start Test: shown, never clicked
  const startEl = byText(doc, START)[0];
  const start = startEl ? ((startEl.closest('button, a, [role=button]') as HTMLElement | null) ?? startEl) : null;
  if (!start) todo.push('Find Start Test');
  return { done, todo, start };
}
