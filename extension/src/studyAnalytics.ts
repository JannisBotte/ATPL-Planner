/**
 * ATPLQ's "Study analytics" panel, open during a test (the score at the bottom left): answers right, wrong and left
 * per topic and, unfolded, per subtopic. The report after the test gives topics only, so the extension reads the
 * panel while the test runs, keeps it with the test's id (from the page address, /study/<id>) and adds the
 * subtopics to that test's result once the report is read.
 *
 * Read from the words on screen ("010-05-02 - Rules of the Air 87% ✓ 7 correct ✗ 1 wrong 0 left"), not the site's
 * class names. Only figures and EASA ids are kept: no question text, no names.
 */
import type { ResultPart } from '../../src/domain/types';
import type { Attempt } from '../../src/shared/schema';
import { idFromCode } from './parse';

export interface StudyBreakdown {
  /** The test's id, from /study/<id>. */
  id: string;
  /** When it was read (ISO). */
  at: string;
  subject: string;
  /** Per topic and per subtopic, as far as the panel showed them. A topic row holds all of the topic's answers. */
  rows: { id: string; correct: number; wrong: number; left: number }[];
  /** Read from the panel (default) or counted from the answers the site saved (studyAnswers.ts). */
  source?: 'panel' | 'answers';
}

const ROW = /(\d{3})-(\d{2})(?:-(\d{2}))?\s+-\s+.*?(\d+)\s*correct.*?(\d+)\s*wrong.*?(\d+)\s*left/gi;
const text = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();

/** The open panel: the smallest element that says "Study analytics" and holds rows "… correct … wrong … left". */
export function analyticsPanel(doc: Document): HTMLElement | null {
  const heads = Array.from(doc.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6, span, div, b, strong')).filter((el) =>
    /^study analytics$/i.test(text(el)),
  );
  for (const h of heads)
    for (let el: HTMLElement | null = h.parentElement; el && el !== doc.body; el = el.parentElement)
      if (/\d+\s*correct/i.test(el.textContent ?? '') && /\d{3}-\d{2}/.test(el.textContent ?? '')) return el;
  return null;
}

/** The test's id from the address, e.g. /study/53870156. */
export const studyIdOf = (path: string) => /\/(?:study|exam|test)\/(\d{4,})\b/i.exec(path)?.[1] ?? null;

/** A test on this page that still has questions to answer: nothing leads away from it by itself. */
export const inOpenTest = (path: string, words: string) => !!studyIdOf(path) && !/\b100\s*%\s*answered\b/i.test(words);

/** The panel's rows, by EASA id. Each topic or subtopic once, as it shows. */
export function readPanel(panel: Element): StudyBreakdown['rows'] {
  const out = new Map<string, StudyBreakdown['rows'][number]>();
  // row by row where the panel has them, so a folded subtopic list does not run into the next topic
  const leaves = Array.from(panel.querySelectorAll('*')).filter((el) => {
    const t = text(el);
    return t.length < 400 && /\d{3}-\d{2}/.test(t) && (t.match(/\d\s*left/gi)?.length ?? 0) === 1;
  });
  const chunks = leaves.length ? leaves.map(text) : [text(panel)];
  for (const chunk of chunks)
    for (const m of chunk.matchAll(ROW)) {
      const ref = idFromCode(m[3] ? `${m[1]}-${m[2]}-${m[3]}` : `${m[1]}-${m[2]}`);
      if (!ref || out.has(ref.id)) continue;
      out.set(ref.id, { id: ref.id, correct: +m[4], wrong: +m[5], left: +m[6] });
    }
  return [...out.values()];
}

/** Topics in the panel that can be unfolded and are not yet: their rows have no subtopic below them. */
export function foldedTopics(panel: Element): HTMLElement[] {
  const rows = readPanel(panel);
  const open = new Set(rows.filter((r) => r.id.split('-').length === 3).map((r) => r.id.split('-').slice(0, 2).join('-')));
  const out: HTMLElement[] = [];
  for (const el of Array.from(panel.querySelectorAll<HTMLElement>('[aria-expanded="false"], .bi-chevron-down, [class*="chevron-down"]'))) {
    // the topic of the row the toggle sits in
    let id: string | undefined;
    for (let up: Element | null = el; up && up !== panel && !id; up = up.parentElement) {
      const m = /(\d{3}-\d{2})(?:\s+-|$)/.exec(text(up));
      if (m && (text(up).match(/\d\s*left/gi)?.length ?? 0) <= 1) id = m[1];
    }
    const ref = id && idFromCode(id);
    if (ref && !open.has(ref.id) && !out.some((o) => o.contains(el) || el.contains(o))) out.push(el);
  }
  return out;
}

/** The parts for a result: subtopics where the panel showed them, and on the topic what its subtopics do not hold. */
export function partsOf(rows: StudyBreakdown['rows']): ResultPart[] {
  const subs = rows.filter((r) => r.id.split('-').length === 3);
  const topicOf = (id: string) => id.split('-').slice(0, 2).join('-');
  const out = subs.map((r) => ({ id: r.id, questions: r.correct + r.wrong, correct: r.correct }));
  for (const t of rows.filter((r) => r.id.split('-').length === 2)) {
    const mine = subs.filter((s) => topicOf(s.id) === t.id);
    const questions = t.correct + t.wrong - mine.reduce((a, s) => a + s.correct + s.wrong, 0);
    const correct = t.correct - mine.reduce((a, s) => a + s.correct, 0);
    if (questions > 0 && correct >= 0 && correct <= questions) out.push({ id: t.id, questions, correct });
  }
  return out.filter((p) => p.questions > 0).sort((a, b) => (a.id < b.id ? -1 : 1));
}

/**
 * A finished test's attempt with the subtopics from its panel: by the test's id, or else by subject, answers and
 * time (read within 6 hours of the time the attempt gives: its end, or for a dashboard line its start). Only when
 * the panel's figures add up to the attempt's; a dashboard line's right answers come from a rounded score, so
 * one either way is fine there.
 */
export function withSubtopics(a: Attempt, breakdowns: StudyBreakdown[]): Attempt {
  if (a.parts?.some((p) => p.id.split('-').length === 3) && a.subtopics?.length) return a;
  const end = Date.parse(a.at);
  const fits = (b: StudyBreakdown) => {
    const parts = partsOf(b.rows);
    const n = parts.reduce((x, p) => x + p.questions, 0);
    const right = parts.reduce((x, p) => x + p.correct, 0);
    const close = a.correct == null || Math.abs(right - a.correct) <= (a.partial ? 1 : 0);
    return n === a.questions && close && parts.every((p) => p.id.startsWith(a.subject + '-'));
  };
  const b =
    breakdowns.find((x) => (a.id === x.id || a.id.startsWith(x.id + ':')) && fits(x)) ??
    breakdowns.find((x) => {
      const t = Date.parse(x.at);
      return x.subject === a.subject && Math.abs(end - t) < 6 * 3600_000 && fits(x);
    });
  if (!b) return a;
  const parts = partsOf(b.rows);
  const subs = parts.filter((p) => p.id.split('-').length === 3).map((p) => p.id);
  if (!subs.length) return a;
  const topics = [...new Set([...(a.topics ?? []), ...parts.map((p) => p.id.split('-').slice(0, 2).join('-'))])].sort();
  // a dashboard line's figures are a guess: the panel's are the test's own
  const right = parts.reduce((x, p) => x + p.correct, 0);
  return { ...a, parts, topics, subtopics: subs, ...(a.partial ? { correct: right } : {}) };
}

/** A reading in short, for the diagnostics: figures and EASA ids only. */
export function readingSummary(b: StudyBreakdown) {
  const parts = partsOf(b.rows);
  return {
    id: b.id,
    at: b.at,
    subject: b.subject,
    source: b.source ?? 'panel',
    rows: b.rows.length,
    subtopics: parts.filter((p) => p.id.split('-').length === 3).length,
    answered: parts.reduce((x, p) => x + p.questions, 0),
    correct: parts.reduce((x, p) => x + p.correct, 0),
    /** Topics read without their subtopics (left folded). */
    topicsOnly: parts.filter((p) => p.id.split('-').length === 2).map((p) => p.id),
  };
}

/** Why an attempt got its subtopics or not, in words, for the diagnostics. */
export function matchNote(a: Attempt, breakdowns: StudyBreakdown[]): string {
  if (a.parts?.some((p) => p.id.split('-').length === 3) && a.subtopics?.length) return 'has subtopics';
  if (!breakdowns.length) return 'no Study analytics reading kept';
  const got = withSubtopics(a, breakdowns);
  if (got !== a && got.subtopics?.length) return `matched (${got.subtopics.length} subtopics)`;
  const end = Date.parse(a.at);
  const near = breakdowns
    .filter(
      (b) => b.id === a.id || a.id.startsWith(b.id + ':') || (b.subject === a.subject && Math.abs(end - Date.parse(b.at)) < 6 * 3600_000),
    )
    .map((b) => {
      const r = readingSummary(b);
      return `reading ${r.id}${r.id === a.id ? ' (same id)' : ''}: ${r.answered} answered, ${r.correct} correct, ${r.subtopics} subtopics, ${Math.round((Date.parse(b.at) - end) / 60000)} min from the test's time`;
    });
  return near.length ? `not matched; ${near.join('; ')}` : 'no reading of this subject within 6 hours';
}
