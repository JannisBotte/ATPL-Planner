/**
 * ATPLQ question counts per topic and subtopic, read from ATPLQ's "New Test" overview as of 18 Dec 2026,
 * with the database and filter used for studying: EASA 2020, only real exam questions, Austro Control and
 * Germany. Each topic is the sum of its subtopics, and all topics of a subject add up to the total ATPLQ
 * shows for it (Air Law: 1593). Subjects not read yet stay estimated or as you entered them.
 * Counts only: the questions themselves are not part of the app.
 */
import type { BankCount } from './bankTotals';

export const ATPLQ_LIST_DATE = '2026-12-18';
/** How ATPLQ was filtered when the counts were read: its counts depend on it. */
export const ATPLQ_LIST_FILTER = 'EASA 2020, real exam questions, Austro Control + Germany';
/** The total ATPLQ showed for each subject read, to check the topics against. */
export const ATPLQ_LIST_SUBJECTS: Record<string, number> = { '010': 1593 };

export const ATPLQ_LIST: Record<string, number> = {
  '010-01': 74,
  '010-01-01': 27,
  '010-01-02': 26,
  '010-01-03': 5,
  '010-01-04': 16,
  '010-02': 30,
  '010-02-02': 17,
  '010-02-03': 4,
  '010-02-04': 9,
  '010-04': 82,
  '010-04-02': 64,
  '010-04-03': 18,
  '010-05': 230,
  '010-05-01': 14,
  '010-05-02': 40,
  '010-05-03': 111,
  '010-05-04': 15,
  '010-05-05': 28,
  '010-05-06': 22,
  '010-06': 326,
  '010-06-02': 14,
  '010-06-03': 14,
  '010-06-04': 115,
  '010-06-05': 47,
  '010-06-06': 46,
  '010-06-07': 29,
  '010-06-08': 46,
  '010-06-09': 15,
  '010-07': 323,
  '010-07-01': 91,
  '010-07-02': 232,
  '010-08': 62,
  '010-08-01': 3,
  '010-08-02': 9,
  '010-08-03': 6,
  '010-08-04': 41,
  '010-08-05': 3,
  '010-09': 259,
  '010-09-01': 6,
  '010-09-02': 34,
  '010-09-03': 39,
  '010-09-04': 132,
  '010-09-05': 21,
  '010-09-06': 9,
  '010-09-07': 8,
  '010-09-08': 10,
  '010-10': 41,
  '010-10-02': 41,
  '010-11': 35,
  '010-11-01': 8,
  '010-11-02': 5,
  '010-11-03': 3,
  '010-11-04': 19,
  '010-12': 66,
  '010-12-01': 6,
  '010-12-02': 2,
  '010-12-04': 12,
  '010-12-05': 12,
  '010-12-06': 7,
  '010-12-07': 27,
  '010-13': 65,
  '010-13-01': 24,
  '010-13-02': 12,
  '010-13-03': 29,
};

/** The list as count rows, the way counts read from a bank come in. */
export const atplqListRows = (): BankCount[] => Object.entries(ATPLQ_LIST).map(([id, total]) => ({ id, subject: id.slice(0, 3), total }));
