import type { ISODate } from './types';

// the planner does date sums by the hundred thousand: dates already worked out are kept (a few years' worth)
const UTC = new Map<string, number>();
const ISO = new Map<number, ISODate>();
const toUTC = (d: ISODate) => {
  let t = UTC.get(d);
  if (t === undefined) {
    const [y, m, day] = d.split('-').map(Number);
    t = Date.UTC(y, m - 1, day, 12);
    if (UTC.size > 5000) UTC.clear();
    UTC.set(d, t);
  }
  return t;
};
const fromUTC = (t: number): ISODate => {
  let d = ISO.get(t);
  if (d === undefined) {
    d = new Date(t).toISOString().slice(0, 10);
    if (ISO.size > 5000) ISO.clear();
    ISO.set(t, d);
  }
  return d;
};

export const addDays = (d: ISODate, n: number): ISODate => fromUTC(toUTC(d) + n * 864e5);
/** Days from a to b (positive when b is later). */
export const daysBetween = (a: ISODate, b: ISODate) => Math.round((toUTC(b) - toUTC(a)) / 864e5);
export const weekday = (d: ISODate) => new Date(toUTC(d)).getUTCDay();
export const isISODate = (s: unknown): s is ISODate => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

export function today(): ISODate {
  const t = new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

export function* eachDay(from: ISODate, to: ISODate): Generator<ISODate> {
  for (let d = from; d <= to; d = addDays(d, 1)) yield d;
}

const SHORT: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' };
const SHORT_FMT = new Map<ISODate, string>();
/** Making a format costs far more than using it. */
const FORMATS = new Map<string, Intl.DateTimeFormat>();
export const fmtDate = (d: ISODate, opts?: Intl.DateTimeFormatOptions): string => {
  if (opts) {
    const key = JSON.stringify(opts);
    let f = FORMATS.get(key);
    if (!f) FORMATS.set(key, (f = new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'UTC' })));
    return f.format(toUTC(d));
  }
  // the usual short form, as in every set's reason: kept once made
  let s = SHORT_FMT.get(d);
  if (s === undefined) {
    s = fmtDate(d, SHORT);
    if (SHORT_FMT.size > 2000) SHORT_FMT.clear();
    SHORT_FMT.set(d, s);
  }
  return s;
};

export const fmtMinutes = (m: number) => {
  const r = Math.round(m);
  return r >= 60 ? `${Math.floor(r / 60)} h${r % 60 ? ` ${r % 60} min` : ''}` : `${r} min`;
};

/** The local calendar day of an ISO timestamp. */
export function dayOf(iso: string): ISODate {
  const t = new Date(iso);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}
