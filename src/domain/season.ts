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
