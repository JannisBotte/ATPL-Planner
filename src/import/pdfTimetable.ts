/**
 * Timetables from PDF: the text of each page is grouped into lines, then read either as a
 * week grid (a header line with several dates, one column per day) or as a list (a date,
 * then the lessons of that day). The user checks every row before it is imported.
 */
import type { ISODate, LessonCorrection } from '../domain/types';
import { rowFrom, type ImportRow } from './timetableImport';

export interface PdfItem {
  x: number;
  str: string;
}
export interface PdfLine {
  page: number;
  y: number;
  items: PdfItem[];
}

const pad = (n: number) => String(n).padStart(2, '0');
const DATE =
  /\b(?:(\d{4})-(\d{2})-(\d{2})|(\d{1,2})[./](\d{1,2})[./](\d{4}|\d{2})?|(\d{1,2})\.\s?(jan|feb|mär|mar|apr|mai|may|jun|jul|aug|sep|okt|oct|nov|dez|dec)[a-zä]*\.?\s?(\d{4})?)/gi;
const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mär: 3,
  mar: 3,
  apr: 4,
  mai: 5,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  okt: 10,
  oct: 10,
  nov: 11,
  dez: 12,
  dec: 12,
};
const TIME = /\b(\d{1,2})[:.](\d{2})\s*(?:[-–—]|bis|to)\s*(\d{1,2})[:.](\d{2})\b|\b(\d{1,2}):(\d{2})\b/;

/** The year that brings a day closest to `near`: in December, "04.01." is next January. */
function yearOf(mo: number, d: number, near: ISODate): number {
  const y = +near.slice(0, 4);
  const at = (y: number) => Math.abs(Date.UTC(y, mo - 1, d) - Date.parse(near));
  return [y, y + 1, y - 1].reduce((a, b) => (at(b) < at(a) ? b : a));
}

/** Dates in a text; one without a year is taken as the closest to `near`. */
export function datesIn(text: string, near: ISODate): { date: ISODate; index: number; length: number }[] {
  const out: { date: ISODate; index: number; length: number }[] = [];
  for (const m of text.matchAll(DATE)) {
    let y: number, mo: number, d: number;
    if (m[1]) [y, mo, d] = [+m[1], +m[2], +m[3]];
    else if (m[4]) {
      [d, mo] = [+m[4], +m[5]];
      y = m[6] ? (m[6].length === 2 ? 2000 + +m[6] : +m[6]) : yearOf(mo, d, near);
    } else {
      [d, mo] = [+m[7], MONTHS[m[8].toLowerCase().slice(0, 3)]];
      y = m[9] ? +m[9] : yearOf(mo, d, near);
    }
    if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) continue;
    out.push({ date: `${y}-${pad(mo)}-${pad(d)}`, index: m.index ?? 0, length: m[0].length });
  }
  return out;
}

function timeIn(text: string): { start?: string; end?: string; rest: string } {
  const m = TIME.exec(text);
  if (!m) return { rest: text };
  const rest = text.replace(m[0], ' ');
  if (m[1]) return { start: `${pad(+m[1])}:${m[2]}`, end: `${pad(+m[3])}:${m[4]}`, rest };
  return { start: `${pad(+m[5])}:${m[6]}`, rest };
}

const textOf = (items: PdfItem[]) =>
  items
    .map((i) => i.str)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Rows from the lines of a PDF, read on the day `near`. Only lines that look like a lesson, free day or exam become rows. */
export function rowsFromPdfLines(lines: PdfLine[], near: ISODate, map?: Record<string, LessonCorrection>): ImportRow[] {
  const rows: ImportRow[] = [];
  const add = (date: ISODate, text: string) => {
    const { start, end, rest } = timeIn(text);
    const title = rest.replace(/\s+/g, ' ').trim();
    if (title.length < 2) return;
    const r = rowFrom({ date, start, end, title }, map);
    if (r.subject || r.kind === 'free' || r.kind === 'holiday' || r.kind === 'selfStudy' || r.exam) rows.push(r);
  };
  let columns: { x: number; date: ISODate }[] | null = null;
  let page = -1;
  let current: ISODate | null = null;
  for (const line of lines) {
    if (line.page !== page) {
      page = line.page;
      columns = null;
    }
    const text = textOf(line.items);
    const ds = datesIn(text, near);
    // a header with several dates: a week grid
    if (ds.length >= 3) {
      columns = line.items
        .map((it) => ({ x: it.x, d: datesIn(it.str, near)[0] }))
        .filter((c) => c.d)
        .map((c) => ({ x: c.x, date: c.d!.date }));
      if (columns.length < 3) columns = null;
      continue;
    }
    if (columns) {
      const cols = columns;
      // the row label (left of the first day) may hold the time of the lesson
      const label = textOf(line.items.filter((i) => i.x < cols[0].x - 10));
      const t = timeIn(label);
      const cells = new Map<ISODate, PdfItem[]>();
      for (const it of line.items) {
        if (it.x < cols[0].x - 10) continue;
        const col = [...cols].reverse().find((c) => it.x >= c.x - 10) ?? cols[0];
        cells.set(col.date, [...(cells.get(col.date) ?? []), it]);
      }
      for (const [date, items] of cells) add(date, `${t.start ? `${t.start}${t.end ? `-${t.end}` : ''} ` : ''}${textOf(items)}`);
      continue;
    }
    // a list: a date starts a day, the following lines belong to it
    if (ds.length) {
      current = ds[0].date;
      const rest = (text.slice(0, ds[0].index) + ' ' + text.slice(ds[0].index + ds[0].length)).replace(
        /\b(mon|tue|wed|thu|fri|sat|sun|mo|di|mi|do|fr|sa|so)[a-z]*\.?,?/gi,
        ' ',
      );
      add(current, rest);
    } else if (current) add(current, text);
  }
  return rows.sort((a, b) => (a.date + (a.start ?? '') < b.date + (b.start ?? '') ? -1 : 1));
}

/** Text lines of a PDF file (pdf.js is loaded only when needed). */
export async function pdfLines(file: File): Promise<PdfLine[]> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const out: PdfLine[] = [];
  for (let p = 1; p <= Math.min(doc.numPages, 60); p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const lines: PdfLine[] = [];
    for (const it of content.items) {
      if (!('str' in it) || !it.str.trim()) continue;
      const [x, y] = [it.transform[4], it.transform[5]];
      const line = lines.find((l) => Math.abs(l.y - y) < 3);
      if (line) line.items.push({ x, str: it.str });
      else lines.push({ page: p, y, items: [{ x, str: it.str }] });
    }
    for (const l of lines.sort((a, b) => b.y - a.y)) out.push({ ...l, items: l.items.sort((a, b) => a.x - b.x) });
  }
  return out;
}
