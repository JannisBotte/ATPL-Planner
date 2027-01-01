import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import { SUBJECTS } from '../domain/syllabus';
import type { Settings } from '../domain/types';
import {
  BOOKMARK_CATEGORIES,
  bookmarkName,
  bookmarksFor,
  eveStep,
  isMarkStep,
  listed,
  mockStep,
  markConfigOf,
  placeMarks,
  reviewStep,
  saveStep,
} from './bookmarks';
import { LIGHT, markSteps, stepsFor } from './clickpath';
import { parsePlanner } from '../link/service';

const st = defaultState().settings;

describe('bookmark categories', () => {
  it('fit into the ten own categories ATPLQ allows', () => {
    expect(BOOKMARK_CATEGORIES.filter((c) => !c.given).length).toBeLessThanOrEqual(10);
  });
  it('name only what happens in the subject, and never more than five', () => {
    expect(saveStep(st, '033')[0]).toMatch(/Calculation .*Chart .*Trap/);
    expect(saveStep(st, '033')[0]).not.toMatch(/By heart/);
    expect(saveStep(st, '010')[0]).toMatch(/Review later.*By heart .*Trap/);
    expect(saveStep(st, '010')[0]).not.toMatch(/Calculation|Chart/);
    for (const s of SUBJECTS) {
      const n = bookmarksFor(st, s.code, ['later', 'calc', 'chart', 'heart', 'trap']).length;
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(4);
    }
  });
  it('send you back to calculations and charts in reviews, to facts and traps after mocks', () => {
    expect(reviewStep(st, '032', 1)[0]).toMatch(/Review later, then two or three from Calculation and Chart, in this topic/);
    expect(reviewStep(st, '070', 2)[0]).toMatch(/: Review later, in these topics/);
    expect(mockStep(st, '070')[0]).toMatch(/read By heart and Trap in this subject; .*Last look/);
  });
  it('keep the evening before an exam to the last look', () => {
    const eve = { bank: 'atplq', subject: '081', mode: 'wrong', topics: [], reason: `Exam eve: ${LIGHT}` } as const;
    expect(markSteps({ ...eve, topics: [] }, st)[0]).toMatch(/read Last look in this subject/);
    expect(markSteps({ ...eve, topics: [], reason: 'Wrong answers' }, st)[0]).toMatch(/Review later, in this subject/);
    expect(markSteps({ ...eve, topics: [], bank: 'freetas' }, st)).toEqual([]);
  });
  it('are told apart from the other steps, also in plans saved with flags', () => {
    const old = ['Flag as you go: red guessed · yellow unsure', 'Then · My markings: Red Flagged in this topic (if any)'];
    expect([...old, ...saveStep(st, '010'), ...mockStep(st, '010'), ...reviewStep(st, '010', 1), ...eveStep(st)].every(isMarkStep)).toBe(
      true,
    );
    expect(isMarkStep('Stuck? Best guess, bookmark it as Review later, move on.')).toBe(false);
  });
  it('use your own names and leave out what you do not use', () => {
    const own: Settings = { ...st, bookmarks: { trap: 'Fiese Frage', heart: false, later: '  ' } };
    expect(bookmarkName(own, 'later')).toBe('Review later');
    expect(saveStep(own, '010')[0]).toBe(
      'Guessed? Bookmark it as Review later, even if it was right. If you like, also: Fiese Frage (tricky wording)',
    );
    expect(mockStep(own, '010')[0]).toMatch(/read Fiese Frage in this subject/);
  });
  it('say nothing when none is used', () => {
    const none: Settings = { ...st, bookmarks: Object.fromEntries(BOOKMARK_CATEGORIES.map((c) => [c.id, false])) };
    expect([...saveStep(none, '031'), ...reviewStep(none, '031', 1), ...mockStep(none, '031')]).toEqual([]);
  });
  it('start a review with the bookmarks and save the unsure ones before they drop out', () => {
    const task = { bank: 'atplq', subject: '050', topics: ['050-01'], questions: 30, minutes: 40, reason: '', score: 0 } as const;
    const steps = stepsFor({ ...task, topics: ['050-01'], mode: 'review' }, st, 10);
    expect(steps[1]).toMatch(/^First · .*Review later.*Right again\? Take it off$/);
    const one = steps.findIndex((s) => s.startsWith('Test 1 · '));
    expect(steps[one + 1]).toMatch(/^Right this time, but not sure\? Bookmark it as Review later/);
    expect(steps[one + 2]).toMatch(/^Test 2 · /);
    const wrong = stepsFor({ ...task, topics: ['050-01'], mode: 'wrong' }, st);
    expect(wrong[1]).toMatch(/^First · /);
    expect(wrong.at(-1)).toMatch(/^Right this time/);
    // without Review later nothing is saved
    const off: Settings = { ...st, bookmarks: { later: false } };
    expect(reviewStep(off, '050', 1)).toHaveLength(1);
    expect(placeMarks(['a', 'b'], ['Afterwards · x'])).toEqual(['a', 'b', 'Afterwards · x']);
  });
  it('lists names', () => expect(listed(['A', 'B', 'C'])).toBe('A, B and C'));
  it('tell the extension where wrong calculations and charts go, only when you want that', () => {
    expect(markConfigOf(st)).not.toHaveProperty('sort');
    const on: Settings = { ...st, autoSort: true, bookmarks: { chart: false, calc: 'Rechnen' } };
    expect(markConfigOf(on).sort).toEqual({ calc: 'Rechnen', chart: null });
    expect(parsePlanner({ as: 'planner', config: { ...markConfigOf(on), at: '2027-01-01' } })?.config?.sort).toEqual({
      calc: 'Rechnen',
      chart: null,
    });
    expect(saveStep(on, '061').join()).not.toMatch(/Rechnen/);
  });
});
