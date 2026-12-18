/**
 * FreeTAS question counts per topic, counted from the school's question bank exports
 * ("Question Bank Study Guide", all subjects) of the progress tests PT1, PT2, PT3_NEW, PT4 and PT5,
 * as of 17 Dec 2026 (PT5: its full export of 18 Dec 2026): 6883 questions, each counted once by its FreeTAS question ID (the PT4 export
 * also holds 38 PT3 questions, counted once) and placed in its topic by the export's syllabus
 * reference (e.g. "050 09 04" → 050-09).
 * Counts only: the questions themselves are not part of the app.
 */
import type { BankCount } from './bankTotals';

export const FREETAS_LIST_DATE = '2026-12-18';
export const FREETAS_LIST_PTS = ['PT1', 'PT2', 'PT3', 'PT4', 'PT5'];

export const FREETAS_LIST: Record<string, number> = {
  '010-01': 17,
  '010-02': 12,
  '010-04': 36,
  '010-05': 63,
  '010-06': 60,
  '010-07': 69,
  '010-08': 20,
  '010-09': 35,
  '010-10': 4,
  '010-11': 16,
  '010-12': 9,
  '010-13': 5,
  '021-01': 12,
  '021-02': 32,
  '021-03': 31,
  '021-04': 83,
  '021-05': 43,
  '021-06': 50,
  '021-07': 17,
  '021-08': 36,
  '021-09': 123,
  '021-10': 158,
  '021-11': 232,
  '021-12': 20,
  '021-13': 50,
  '022-01': 99,
  '022-02': 182,
  '022-03': 50,
  '022-04': 71,
  '022-05': 87,
  '022-11': 48,
  '022-12': 140,
  '022-13': 28,
  '022-14': 6,
  '031-01': 26,
  '031-02': 67,
  '031-04': 24,
  '031-05': 5,
  '031-06': 4,
  '032-01': 96,
  '032-02': 24,
  '032-03': 57,
  '033-01': 16,
  '033-02': 18,
  '040-01': 22,
  '040-02': 518,
  '040-03': 315,
  '050-01': 187,
  '050-02': 149,
  '050-03': 99,
  '050-04': 116,
  '050-05': 24,
  '050-06': 172,
  '050-07': 56,
  '050-08': 83,
  '050-09': 208,
  '050-10': 105,
  '061-01': 195,
  '061-02': 7,
  '061-03': 49,
  '061-04': 138,
  '061-05': 47,
  '062-01': 74,
  '062-02': 269,
  '062-03': 63,
  '062-06': 78,
  '062-07': 69,
  '081-01': 366,
  '081-02': 192,
  '081-03': 144,
  '081-04': 205,
  '081-05': 126,
  '081-06': 198,
  '081-07': 148,
  '081-08': 180,
};

/** The list as count rows, the way counts read from FreeTAS come in. */
export const freetasListRows = (): BankCount[] =>
  Object.entries(FREETAS_LIST).map(([id, total]) => ({ id, subject: id.slice(0, 3), total }));
