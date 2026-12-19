import type { ISODate } from './types';

/** The Christmas season: 1 December to 6 January (Epiphany), across the turn of the year. */
export function isChristmas(date: ISODate): boolean {
  const m = +date.slice(5, 7);
  const d = +date.slice(8, 10);
  return m === 12 || (m === 1 && d <= 6);
}

/** The greeting on Today: the usual one, or a festive one on the holidays. */
export function seasonGreeting(date: ISODate, usual: string): string {
  const md = date.slice(5);
  if (md >= '12-24' && md <= '12-26') return 'Merry Christmas';
  if (md === '12-31' || md === '01-01') return 'Happy New Year';
  return usual;
}

/** The year a look back belongs to: from 15 December to 6 January, else null. */
export function reviewYear(date: ISODate): number | null {
  const y = +date.slice(0, 4);
  const md = date.slice(5);
  if (md >= '12-15') return y;
  if (md <= '01-06') return y - 1;
  return null;
}

/** Days off worth asking about ahead of time: Christmas Eve to Boxing Day, asked from 15 to 23 December. */
export function holidayAsk(date: ISODate): { id: string; days: ISODate[] } | null {
  const y = date.slice(0, 4);
  const md = date.slice(5);
  if (md < '12-15' || md > '12-23') return null;
  return { id: `xmas-${y}`, days: ['24', '25', '26'].map((d) => `${y}-12-${d}`) };
}
