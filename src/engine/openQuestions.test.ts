import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { ResultLog } from '../domain/types';
import { addToLadder, type Ladder } from '../shared/ladder';
import { markSteps } from './clickpath';
import { buildModel } from './model';
import { hardest, openQuestions, questionsNow } from './openQuestions';
import { nextDue } from './review';

/** Made-up counts: `n` questions of a subtopic, wrong on the days given with 0, right on those with 1. */
function count(l: Ladder, first: number, n: number, place: string, days: [string, 0 | 1][]): Ladder {
  return days.reduce(
    (a, [d, r]) =>
      addToLadder(
        a,
        `${d.replaceAll('-', '')}${first}`,
        d,
        Object.fromEntries(Array.from({ length: n }, (_, i) => [first + i, !!r])),
        Object.fromEntries(Array.from({ length: n }, (_, i) => [first + i, place])),
      ),
    l,
  );
}

describe('the count per question in the plan', () => {
  const ladder = count({}, 100, 6, '050-01-02', [
    ['2027-01-04', 0],
    ['2027-01-08', 1],
  ]);
  it('says from when enough questions of a topic are ripe', () => {
    expect(openQuestions(ladder, '2027-01-09')).toEqual({ '050-01': { n: 6, again: '2027-01-11', last: '2027-01-08' } });
    // too few to come back for, and safe ones do not count
    expect(openQuestions(count({}, 1, 4, '050-01-02', [['2027-01-04', 0], ['2027-01-08', 1]]), '2027-01-09')).toEqual({}); // prettier-ignore
    expect(openQuestions(count(ladder, 100, 6, '050-01-02', [['2027-01-12', 1]]), '2027-01-13')).toEqual({});
  });
  it('leaves the day’s own answers out, so the plan of today stands', () => {
    expect(openQuestions(ladder, '2027-01-08')).toEqual({});
  });

  const log = (date: string, pct: number): ResultLog =>
    ({
      id: date,
      date,
      bank: 'atplq',
      subject: '050',
      topics: ['050-01'],
      mode: 'review',
      questions: 20,
      pct,
      source: 'manual',
    }) as ResultLog;
  const base = { ...defaultState(), logs: [log('2026-12-01', 90), log('2026-12-08', 90), log('2026-12-22', 90), log('2027-01-08', 90)] };
  const due = (s: typeof base, bank: 'atplq' | 'freetas' = 'atplq') => nextDue(buildModel(s, null, bank).topics['050-01'], null)!;

  it('brings the topic back earlier, at the soonest after half its gap', () => {
    const plain = due(base).date;
    const open = { ...base, openQuestions: openQuestions(ladder, '2027-01-09') };
    const early = due(open);
    expect(early.open).toBe(6);
    expect(early.date < plain).toBe(true);
    const days = (d: string) => (Date.parse(d) - Date.parse('2027-01-08')) / 864e5;
    expect(days(early.date)).toBe(Math.ceil(days(plain) / 2));
    // the other bank does not have these questions
    expect(due(open, 'freetas').date).toBe(plain);
  });
  it('does not when the topic was practised since without being counted', () => {
    const open = { ...base, logs: [...base.logs, log('2027-01-10', 90)], openQuestions: openQuestions(ladder, '2027-01-11') };
    expect(due(open).open).toBeUndefined();
  });

  it('names what to read first, once several questions of a subtopic keep going wrong', () => {
    const task = { bank: 'atplq', subject: '050', mode: 'review', topics: ['050-01'], reason: '' } as const;
    const wrong = (n: number) => count({}, 1, n, '050-01-02', [['2027-01-04', 0], ['2027-01-06', 0], ['2027-01-08', 0]]); // prettier-ignore
    const st = defaultState().settings;
    expect(hardest(questionsNow(wrong(1)), '050', [])).toBeNull();
    expect(hardest(questionsNow(wrong(3)), '050', ['050-02'])).toBeNull();
    const steps = markSteps({ ...task, topics: ['050-01'] }, st, questionsNow(wrong(3)));
    expect(steps[0]).toMatch(/^First · Read up on 050-01-02 .+: 3 questions there went wrong three times or more$/);
    expect(steps[1]).toMatch(/Question Bookmarks: Review later/);
  });
  it('says how many are waiting, and nothing you need not do, once bookmarks are set for you', () => {
    const st = { ...defaultState().settings, autoBookmark: true };
    const steps = markSteps({ bank: 'atplq', subject: '081', mode: 'review', topics: ['081-01'], reason: '' }, st, {
      once: { '081-01': 7 },
      stuck: {},
    });
    expect(steps).toEqual(['First · Saved Tests › Question Bookmarks: Review later (about 7), in this topic']);
  });
});
