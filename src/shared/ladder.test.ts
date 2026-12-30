import { describe, expect, it } from 'vitest';
import {
  addToLadder,
  adviceFor as advice,
  knownWrong,
  ladderCounts,
  marksOf,
  marksText,
  mergeLadders,
  placeOf,
  readLadder,
  sameLadder,
  standing as stand,
  type Ladder,
} from './ladder';

const standing = (v: string) => stand(marksOf(v));
const adviceFor = (v: string | undefined, saved: boolean) => advice(marksOf(v), saved);

/** Question 1 over several tests: [day, right]. */
const run = (...xs: [string, boolean][]): Ladder => xs.reduce((l, [d, r], i) => addToLadder(l, String(i + 1), d, { '1': r }), {} as Ladder);

describe('how well a question sits', () => {
  it('is kept only once it was wrong', () => {
    expect(run(['2027-01-01', true])).toEqual({});
    expect(marksOf(run(['2027-01-01', false])['1'])).toHaveLength(1);
  });
  it('is safe after two right days, not after two tests on one day', () => {
    expect(standing(run(['2027-01-01', false], ['2027-01-02', true])['1'])).toMatchObject({ stage: 'once', days: 1, need: 2 });
    expect(standing(run(['2027-01-01', false], ['2027-01-02', true], ['2027-01-02', true])['1']).stage).toBe('once');
    expect(standing(run(['2027-01-01', false], ['2027-01-02', true], ['2027-01-05', true])['1']).stage).toBe('safe');
  });
  it('goes back to the start when wrong again, and takes three days after three wrong answers', () => {
    const l = run(['2027-01-01', false], ['2027-01-02', true], ['2027-01-03', false]);
    expect(standing(l['1'])).toMatchObject({ stage: 'wrong', wrongs: 2 });
    const hard = run(['2027-01-01', false], ['2027-01-02', false], ['2027-01-03', false], ['2027-01-04', true], ['2027-01-05', true]);
    expect(standing(hard['1'])).toMatchObject({ stage: 'once', days: 2, need: 3 });
  });
  it('counts a test once, also when its report is read days later, and corrects it', () => {
    let l = addToLadder({}, '901', '2027-01-01', { '1': false });
    l = addToLadder(l, '901', '2027-01-09', { '1': false });
    expect(marksOf(l['1'])).toEqual([['2027-01-01', 0, '901']]);
    expect(addToLadder(l, '901', '2027-01-01', { '1': true })).toEqual({});
    // an older report opened later takes its place in time
    l = addToLadder(addToLadder({}, '902', '2027-01-05', { '1': false }), '903', '2027-01-02', { '1': true });
    expect(standing(l['1']).stage).toBe('wrong');
  });
  it('says what to do, and nothing when there is nothing to do', () => {
    const once = run(['2027-01-01', false], ['2027-01-02', true])['1'];
    expect(adviceFor(undefined, true)).toBeNull();
    expect(adviceFor(run(['2027-01-01', false])['1'], false)).toBeNull();
    expect(adviceFor(once, false)).toMatchObject({ tone: 'save', title: 'Right on 1 of 2 days' });
    expect(adviceFor(once, true)?.tone).toBe('keep');
    const safe = run(['2027-01-01', false], ['2027-01-02', true], ['2027-01-05', true]);
    expect(adviceFor(safe['1'], true)?.text).toMatch(/Take it out/);
    expect(adviceFor(safe['1'], false)?.text).toMatch(/Nothing left/);
    expect(adviceFor(addToLadder(safe, '904', '2027-02-01', { '1': true })['1'], false)).toBeNull();
    const hard = run(['2027-01-01', false], ['2027-01-02', false], ['2027-01-03', false])['1'];
    expect(adviceFor(hard, false)).toMatchObject({ tone: 'hard', title: 'Wrong for the 3rd time' });
  });
  it('counts the questions per stage and does not grow without end', () => {
    expect(
      ladderCounts({
        ...run(['2027-01-01', false]),
        '2': marksText('', [
          ['2027-01-01', 0, '901'],
          ['2027-01-02', 1, '902'],
        ]),
      }),
    ).toEqual({
      wrong: 1,
      once: 1,
      safe: 0,
    });
    const many = Object.fromEntries(Array.from({ length: 6100 }, (_, i) => [String(i), false]));
    expect(Object.keys(addToLadder({}, '901', '2027-01-01', many))).toHaveLength(6000);
  });
  it('comes to the same on two devices, whichever way round', () => {
    const ipad = addToLadder({}, '901', '2027-01-01', { '1': false, '2': false }, { '1': '022-02-04' });
    const laptop = addToLadder(addToLadder({}, '901', '2027-01-03', { '1': false }, { '1': '022-02' }), '902', '2027-01-04', { '1': true });
    const one = mergeLadders(ipad, laptop);
    expect(sameLadder(one, mergeLadders(laptop, ipad))).toBe(true);
    expect(sameLadder(one, mergeLadders(one, ipad))).toBe(true);
    expect(marksOf(one['1'])).toEqual([
      ['2027-01-01', 0, '901'],
      ['2027-01-04', 1, '902'],
    ]);
    expect(placeOf(one['1'])).toBe('022-02-04');
    expect(one['2']).toBe(ipad['2']);
  });
  it('takes only entries in its own form from outside', () => {
    const l = addToLadder({}, '901', '2027-01-01', { '1': false }, { '1': '022-02-04' });
    expect(readLadder({ ...l, x: l['1'], '7': '<b>|a-b', '8': 5 })).toEqual(l);
    expect(readLadder(null)).toEqual({});
  });
  it('uses your own names, and none you switched off', () => {
    const once = marksOf(run(['2027-01-01', false], ['2027-01-02', true])['1']);
    expect(advice(once, false, { later: 'Nochmal', last: null })).toMatchObject({
      ops: [{ name: 'Nochmal', on: true }],
      done: expect.stringMatching(/^Saved in Nochmal/),
    });
    expect(advice(once, false, { later: null, last: null })).toBeNull();
  });
});

describe('a test of "Incorrectly answered"', () => {
  it('counts questions that were wrong before the count began: right once is not safe', () => {
    const l = addToLadder(knownWrong({}, ['7'], { '7': '022-02' }), '55', '2027-01-05', { '7': true });
    expect(stand(marksOf(l['7']))).toMatchObject({ stage: 'once', wrongs: 1, days: 1, need: 2 });
    expect(advice(marksOf(l['7']), false)?.ops).toEqual([{ name: 'Review later', on: true }]);
    expect(readLadder(l)).toEqual(l);
    // what is counted already stays as it is, and two devices agree
    expect(knownWrong(l, ['7'])).toBe(l);
    expect(mergeLadders(l, knownWrong({}, ['7'], { '7': '022-02' }))).toEqual(l);
  });
});
