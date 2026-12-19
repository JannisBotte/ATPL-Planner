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

async function until<T>(get: () => T | null | undefined, wait: Wait, ms = 4000): Promise<T | null> {
  for (let t = 0; t <= ms; t += 200) {
    const v = get();
    if (v) return v;
    await wait(200);
  }
  return null;
}

export async function fillNewTest(doc: Document, set: PreparedSet, wait: Wait = sleep): Promise<FillReport> {
  const done: string[] = [];
  const todo: string[] = [];
  const subj = new RegExp(`^${set.subject}\\b`);

  // 1. subject: the select with an option like "050 - Meteorology"
  const select = Array.from(doc.querySelectorAll('select')).find((s) => Array.from(s.options).some((o) => subj.test(o.text.trim())));
  if (select) {
    const opt = Array.from(select.options).find((o) => subj.test(o.text.trim()))!;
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

  // 3. only real exam questions
  if (set.realExam) {
    const label = byText(doc, /^only real exam questions$/i)[0];
    const b = label && boxFor(label);
    if (b) {
      tick(b, true);
      done.push('Only real exam questions');
    } else todo.push('Tick Only Real Exam Questions');
  }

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

  // 6. number of questions: the field next to "Contains … questions of"
  if (set.questions > 0) {
    await wait(250);
    const contains = byText(doc, /^contains/i)[0];
    const box = contains?.closest('div, section, form') ?? null;
    const field = box?.querySelector<HTMLInputElement>('input[type=number], input[type=text], input:not([type])');
    const range = box?.querySelector<HTMLInputElement>('input[type=range]');
    const max = Number(range?.max || field?.max || 0) || Infinity;
    const n = String(Math.min(set.questions, max));
    if (field || range) {
      if (field) setValue(field, n);
      if (range) setValue(range, n);
      done.push(`${n} questions`);
    } else todo.push(`Set ${set.questions} questions`);
  }

  // 7. Start Test: shown, never clicked
  const startEl = byText(doc, START)[0];
  const start = startEl ? ((startEl.closest('button, a, [role=button]') as HTMLElement | null) ?? startEl) : null;
  if (!start) todo.push('Find Start Test');
  return { done, todo, start };
}
