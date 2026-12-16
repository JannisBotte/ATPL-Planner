/**
 * Shared by the bank content scripts. Reads everything it can get while you use the site:
 * - the JSON the web app loads (handed over by hook.ts),
 * - tables and rows on screen,
 * - lines of visible text that name a topic with counts.
 * New figures go to the pending payload; a structure outline (no values) is kept for the popup.
 */
import type { Bank, SubjectCode } from '../../src/domain/types';
import { findSubject } from '../../src/import/lessonMatch';
import { SYNC_SCHEMA, type StatRow } from '../../src/shared/schema';
import { refFromText, shapeOf, statsFromJson } from './json';
import { parseRowText, parseStats } from './parse';
import { noteVisit, queue } from './storage';

const NET_TYPE = 'atpl-planner/net';
const COUNT = /(\d{1,5})\s*(?:\/|of|von)\s*(\d{1,5})/i;
const PCT = /(\d{1,3}(?:[.,]\d+)?)\s*%/;

/** Visible text, line by line: a topic name or code with counts on the same or the next two lines. */
export function statsFromText(text: string): StatRow[] {
  const lines = text
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const out = new Map<string, StatRow>();
  // a short line that is just a subject name ("Meteorology", "050 Meteorology") sets the context for repeated titles
  let subject: SubjectCode | undefined;
  for (let i = 0; i < lines.length; i++) {
    const head = lines[i];
    const label = head.split(/\s\d|\d+\s*(?:\/|of)|\d+\s*%/)[0].trim();
    if (head.length <= 40 && !/\d+\s*(?:\/|%)/.test(head)) {
      const s = findSubject(head);
      if (s && !refFromText(head, s)) subject = s;
    }
    const ref = refFromText(head, subject) ?? (label ? refFromText(label, subject) : null);
    if (!ref || out.has(ref.id)) continue;
    // join following lines until the next labelled one
    let joined = head;
    for (let j = i + 1; j <= i + 2 && j < lines.length && !refFromText(lines[j], subject); j++) joined += ' ' + lines[j];
    const byCode = parseRowText(joined);
    if (byCode && byCode.id === ref.id) {
      out.set(ref.id, byCode);
      continue;
    }
    const rest = joined.slice(label.length);
    const c = COUNT.exec(rest);
    if (!c) continue;
    const seen = +c[1];
    const total = +c[2];
    if (!(total > 0) || seen > total) continue;
    const p = PCT.exec(rest.replace(COUNT, ' '));
    out.set(ref.id, {
      subject: ref.subject,
      id: ref.id,
      seen,
      total,
      correctPct: p ? Math.min(100, parseFloat(p[1].replace(',', '.'))) : undefined,
    });
  }
  return [...out.values()];
}

/** Lines with figures, e-mails and long numbers masked, for the popup's outline. */
function sampleLines(text: string): string[] {
  const out = new Set<string>();
  for (const l of text.split('\n')) {
    const t = l.replace(/\s+/g, ' ').trim();
    if (t.length < 3 || t.length > 140 || !/\d/.test(t) || !/[%/]|\bof\b/.test(t)) continue;
    out.add(t.replace(/\S+@\S+/g, '(e-mail)').replace(/\d{6,}/g, '(number)'));
    if (out.size >= 25) break;
  }
  return [...out];
}

export function startReader(source: Bank) {
  const net = new Map<string, StatRow>();
  const shapes: Record<string, unknown> = {};
  let last = '';
  let timer: number | undefined;

  const run = () => {
    const text = document.body?.innerText ?? '';
    const dom = new Map<string, StatRow>();
    for (const r of [...statsFromText(text), ...parseStats(document)]) dom.set(r.id, r);
    // what's on screen is newest; the app's data fills the rest
    const rows = new Map(net);
    for (const [k, r] of dom) rows.set(k, r);
    void noteVisit(source, {
      page: location.pathname,
      netRows: net.size,
      domRows: dom.size,
      shapes,
      lines: sampleLines(text),
    });
    const stats = [...rows.values()];
    if (!stats.length) return;
    const key = JSON.stringify(stats);
    if (key === last) return;
    last = key;
    void queue({ schema: SYNC_SCHEMA, source, capturedAt: new Date().toISOString(), stats });
  };
  const soon = () => {
    clearTimeout(timer);
    timer = window.setTimeout(run, 800);
  };

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || ev.data?.type !== NET_TYPE) return;
    const url = String(ev.data.url ?? '').slice(0, 120);
    if (url && Object.keys(shapes).length < 30 && !(url in shapes)) shapes[url] = shapeOf(ev.data.data);
    for (const r of statsFromJson(ev.data.data)) net.set(r.id, r);
    soon();
  });
  run();
  new MutationObserver(soon).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
}
