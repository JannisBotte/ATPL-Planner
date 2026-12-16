/**
 * A small iCalendar (.ics) reader for timetables: single events, all-day events and simple
 * repeating events (daily/weekly with COUNT, UNTIL, BYDAY, EXDATE). Times are kept as the
 * wall-clock time the calendar shows (local time of the browser for UTC times).
 */
import { addDays, weekday } from '../domain/dates';
import type { ISODate } from '../domain/types';

export interface CalEvent {
  uid: string;
  date: ISODate;
  /** HH:MM, absent for all-day events. */
  start?: string;
  end?: string;
  summary: string;
  description: string;
  location: string;
}

interface Prop {
  name: string;
  params: Record<string, string>;
  value: string;
}

/** Lines of an .ics file with folded lines joined. */
function lines(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n')
    .filter(Boolean);
}

function parseProp(line: string): Prop | null {
  // NAME;PARAM=a;PARAM2="b:c":value: the value starts at the first colon outside quotes
  let q = false;
  let i = 0;
  for (; i < line.length; i++) {
    if (line[i] === '"') q = !q;
    else if (line[i] === ':' && !q) break;
  }
  if (i >= line.length) return null;
  const [name, ...ps] = line.slice(0, i).split(';');
  const params: Record<string, string> = {};
  for (const p of ps) {
    const [k, v = ''] = p.split('=');
    params[k.toUpperCase()] = v.replace(/^"|"$/g, '');
  }
  return { name: name.toUpperCase(), params, value: line.slice(i + 1) };
}

const unescape = (v: string) => v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
const pad = (n: number) => String(n).padStart(2, '0');

/** A DATE or DATE-TIME value → date and wall-clock time. */
export function parseWhen(p: Prop): { date: ISODate; time?: string } | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(p.value.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, , z] = m;
  if (!h) return { date: `${y}-${mo}-${d}` };
  if (z) {
    const t = new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi));
    return { date: `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`, time: `${pad(t.getHours())}:${pad(t.getMinutes())}` };
  }
  // floating or TZID time: the school's local time, as shown in its calendar
  return { date: `${y}-${mo}-${d}`, time: `${h}:${mi}` };
}

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const MAX_REPEATS = 400;

/** Dates of a simple RRULE (DAILY or WEEKLY), first date included. */
function repeat(first: ISODate, rule: string, exdates: Set<ISODate>): ISODate[] {
  const r = Object.fromEntries(rule.split(';').map((x) => x.split('=') as [string, string]));
  const interval = Math.max(1, +(r.INTERVAL ?? 1));
  const count = r.COUNT ? +r.COUNT : MAX_REPEATS;
  const until = r.UNTIL ? parseWhen({ name: 'UNTIL', params: {}, value: r.UNTIL })?.date : undefined;
  const last = until ?? addDays(first, 366);
  const out: ISODate[] = [];
  if (r.FREQ === 'DAILY') {
    for (let d = first; d <= last && out.length < count; d = addDays(d, interval)) out.push(d);
  } else if (r.FREQ === 'WEEKLY') {
    const by = (r.BYDAY ? r.BYDAY.split(',') : [DAYS[weekday(first)]]).map((x) => DAYS.indexOf(x.slice(-2))).filter((x) => x >= 0);
    const weekStart = addDays(first, -weekday(first));
    for (let w = 0; out.length < count; w += interval) {
      const ws = addDays(weekStart, w * 7);
      if (ws > last) break;
      for (const wd of [...by].sort()) {
        const d = addDays(ws, wd);
        if (d < first || d > last || out.length >= count) continue;
        out.push(d);
      }
    }
  } else return [first];
  return out.filter((d) => !exdates.has(d));
}

export function parseICS(text: string): CalEvent[] {
  const out: CalEvent[] = [];
  let cur: Prop[] | null = null;
  for (const line of lines(text)) {
    const p = parseProp(line);
    if (!p) continue;
    if (p.name === 'BEGIN' && p.value.toUpperCase() === 'VEVENT') cur = [];
    else if (p.name === 'END' && p.value.toUpperCase() === 'VEVENT' && cur) {
      out.push(...toEvents(cur));
      cur = null;
    } else if (cur) cur.push(p);
  }
  return out;
}

function toEvents(props: Prop[]): CalEvent[] {
  const get = (n: string) => props.find((p) => p.name === n);
  const startP = get('DTSTART');
  const start = startP && parseWhen(startP);
  if (!start) return [];
  if (get('STATUS')?.value.toUpperCase() === 'CANCELLED') return [];
  const endP = get('DTEND');
  const end = endP ? parseWhen(endP) : null;
  const base = {
    uid: get('UID')?.value ?? `${start.date}-${get('SUMMARY')?.value ?? ''}`,
    summary: unescape(get('SUMMARY')?.value ?? '').trim(),
    description: unescape(get('DESCRIPTION')?.value ?? '').trim(),
    location: unescape(get('LOCATION')?.value ?? '').trim(),
  };
  const ex = new Set(
    props
      .filter((p) => p.name === 'EXDATE')
      .flatMap((p) => p.value.split(',').map((v) => parseWhen({ ...p, value: v })?.date))
      .filter((d): d is string => !!d),
  );
  // all-day events can span days (DTEND is the day after the last one)
  let days: ISODate[] = [start.date];
  if (!start.time && end && !end.time && end.date > addDays(start.date, 1)) {
    days = [];
    for (let d = start.date; d < end.date && days.length < 120; d = addDays(d, 1)) days.push(d);
  }
  const rule = get('RRULE')?.value;
  if (rule) days = repeat(start.date, rule, ex);
  return days.map((date) => ({ ...base, date, start: start.time, end: start.time ? end?.time : undefined }));
}
