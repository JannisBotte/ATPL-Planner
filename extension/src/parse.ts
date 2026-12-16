/**
 * Reading statistics from a bank's pages. Generic: it looks for rows that carry an EASA
 * learning-objective code (e.g. "050-09" or "071.02.03") together with counts and a percentage.
 * Site-specific selectors go into atplq.ts / freetas.ts once the real page structure is known.
 */
import { subtopicById, topicById } from '../../src/domain/syllabus';
import type { SubjectCode } from '../../src/domain/types';
import type { StatRow } from '../../src/shared/schema';

/** ATPLQ and others number Operational Procedures 071 and Communications 091/092; the syllabus uses 070 and 090. */
const ALIAS: Record<string, SubjectCode> = { '071': '070', '091': '090', '092': '090' };

const CODE = /\b(0[1-9]\d)[-. ](\d{2})(?:[-. ](\d{2}))?\b/;
const COUNT = /(\d{1,5})\s*(?:\/|of)\s*(\d{1,5})/i;
const PCT = /(\d{1,3}(?:[.,]\d+)?)\s*%/;

export function idFromCode(text: string): { subject: SubjectCode; id: string } | null {
  const m = CODE.exec(text);
  if (!m) return null;
  const subject = (ALIAS[m[1]] ?? m[1]) as SubjectCode;
  const id = m[3] ? `${subject}-${m[2]}-${m[3]}` : `${subject}-${m[2]}`;
  if (m[3] ? subtopicById(id) : topicById(id)) return { subject, id };
  return null;
}

/** One row's text → a stat row, if it has a known code and "seen of total". */
export function parseRowText(text: string): StatRow | null {
  const t = text.replace(/\s+/g, ' ');
  const ref = idFromCode(t);
  if (!ref) return null;
  const rest = t.replace(CODE, ' ');
  const c = COUNT.exec(rest);
  if (!c) return null;
  const seen = +c[1];
  const total = +c[2];
  if (!(total > 0) || seen > total) return null;
  const p = PCT.exec(rest.replace(COUNT, ' '));
  return { subject: ref.subject, id: ref.id, seen, total, correctPct: p ? Math.min(100, parseFloat(p[1].replace(',', '.'))) : undefined };
}

/** Text of an element with a space between its pieces, so table cells don't run together. */
function textOf(el: Element): string {
  const parts: string[] = [];
  const walk = el.ownerDocument.createTreeWalker(el, 4 /* NodeFilter.SHOW_TEXT */);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) parts.push(n.nodeValue ?? '');
  return parts.join(' ');
}

/** Every row-like element in a page or part of it. */
export function parseStats(root: ParentNode): StatRow[] {
  const out = new Map<string, StatRow>();
  // innermost elements first (they come last in document order): a table inside a list item must not swallow its rows
  const els = [...root.querySelectorAll('tr, li, [role="row"], .row, .topic, .subtopic')].reverse();
  for (const el of els) {
    const r = parseRowText(textOf(el));
    if (r && !out.has(r.id)) out.set(r.id, r);
  }
  return [...out.values()].reverse();
}
