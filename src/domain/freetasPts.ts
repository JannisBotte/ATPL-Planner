/**
 * The FreeTAS questions of each progress test, per topic: what the school's question bank exports
 * ("Question Bank Study Guide", all subjects) of PT1, PT2, PT3_NEW and PT4 held on 17 Dec 2026, and PT5
 * on 18 Dec 2026 (the full export, 1338 questions; the first one was filtered).
 * A question counts for the test whose export holds it (the PT4 export also holds 38 questions
 * tagged PT3: they are part of PT4's pool). Counts only: the questions are not part of the app.
 */

import { FREETAS_LIST } from '../import/freetasList';

export type PtKey = 'PT1' | 'PT2' | 'PT3' | 'PT4' | 'PT5';

export const FREETAS_PT_POOLS: Record<PtKey, Record<string, number>> = {
  PT1: {
    '010-01': 17,
    '010-02': 12,
    '010-04': 36,
    '021-10': 157,
    '022-02': 182,
    '040-01': 22,
    '040-03': 154,
    '050-01': 181,
    '061-01': 78,
    '081-01': 283,
  },
  PT2: {
    '021-09': 123,
    '021-11': 187,
    '022-03': 50,
    '022-04': 71,
    '050-03': 99,
    '050-04': 71,
    '050-05': 24,
    '050-09': 127,
    '061-01': 116,
    '061-02': 7,
    '061-03': 49,
    '061-04': 17,
    '062-01': 74,
    '062-02': 70,
    '081-01': 79,
    '081-02': 13,
    '081-03': 87,
    '081-05': 126,
    '081-08': 146,
  },
  PT3: {
    '021-01': 12,
    '021-02': 32,
    '021-03': 31,
    '021-04': 83,
    '021-05': 43,
    '021-10': 1,
    '021-11': 45,
    '022-01': 99,
    '032-01': 93,
    '032-02': 21,
    '040-03': 161,
    '050-01': 6,
    '050-02': 149,
    '050-04': 45,
    '050-09': 51,
    '061-01': 1,
    '061-04': 121,
    '062-02': 199,
    '081-02': 179,
    '081-03': 1,
    '081-04': 205,
  },
  PT4: {
    '010-05': 63,
    '010-06': 60,
    '022-05': 87,
    '032-01': 22,
    '032-02': 22,
    '032-03': 57,
    '050-06': 172,
    '050-07': 32,
    '050-09': 30,
    '050-10': 105,
    '061-05': 47,
    '062-03': 63,
    '062-06': 78,
    '062-07': 69,
    '081-01': 4,
    '081-03': 56,
    '081-06': 198,
    '081-07': 148,
    '081-08': 34,
  },
  PT5: {
    '010-07': 69,
    '010-08': 20,
    '010-09': 35,
    '010-10': 4,
    '010-11': 16,
    '010-12': 9,
    '010-13': 5,
    '021-06': 50,
    '021-07': 17,
    '021-08': 36,
    '021-12': 20,
    '021-13': 50,
    '022-11': 48,
    '022-12': 140,
    '022-13': 28,
    '022-14': 6,
    '031-01': 26,
    '031-02': 67,
    '031-04': 24,
    '031-05': 5,
    '031-06': 4,
    '033-01': 16,
    '033-02': 18,
    '040-02': 518,
    '050-07': 24,
    '050-08': 83,
  },
};

/** 'PT 5', 'Progress test 5' → 'PT5'. */
export const ptKey = (name: string): string | undefined => {
  const m = /(?:pt|progress\s*test)\s*(\d)/i.exec(name);
  return m ? `PT${m[1]}` : undefined;
};

/**
 * The last progress test asks the content of all the ones before it (the school's plan): its pool is every
 * export's questions, and questions done for an earlier test count for it as well.
 */
export const CUMULATIVE_PT = 'PT6';
export const isCumulativePt = (name: string) => ptKey(name) === CUMULATIVE_PT;

/** The FreeTAS pool of a progress test by its name, if the exports had it (PT6: all of them). */
export const ptPoolOf = (name: string): Record<string, number> | undefined => {
  const k = ptKey(name);
  // every question of the exports once (the PT4 export repeats 38 of PT3's)
  if (k === CUMULATIVE_PT) return FREETAS_LIST;
  return k && k in FREETAS_PT_POOLS ? FREETAS_PT_POOLS[k as PtKey] : undefined;
};

/** A topic's FreeTAS questions over every test's export: the bank has at least that many. */
export const freetasPoolTotal = (topic: string): number => Object.values(FREETAS_PT_POOLS).reduce((a, p) => a + (p[topic] ?? 0), 0);
