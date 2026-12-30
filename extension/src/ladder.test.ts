import { describe, expect, it } from 'vitest';
import { addToLadder, adviceFor, ladderCounts, standing, type Ladder } from './ladder';

/** Question 1 over several tests: [day, right]. */
const run = (...xs: [string, boolean][]): Ladder => xs.reduce((l, [d, r], i) => addToLadder(l, `t${i}`, d, { '1': r }), {} as Ladder);

describe('how well a question sits', () => {
  it('is kept only once it was wrong', () => {
    expect(run(['2027-01-01', true])).toEqual({});
    expect(run(['2027-01-01', false])['1']).toHaveLength(1);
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
    let l = addToLadder({}, 'a', '2027-01-01', { '1': false });
    l = addToLadder(l, 'a', '2027-01-09', { '1': false });
    expect(l['1']).toEqual([['2027-01-01', 0, 'a']]);
    expect(addToLadder(l, 'a', '2027-01-01', { '1': true })).toEqual({});
    // an older report opened later takes its place in time
    l = addToLadder(addToLadder({}, 'b', '2027-01-05', { '1': false }), 'c', '2027-01-02', { '1': true });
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
    expect(adviceFor(addToLadder(safe, 'x', '2027-02-01', { '1': true })['1'], false)).toBeNull();
    const hard = run(['2027-01-01', false], ['2027-01-02', false], ['2027-01-03', false])['1'];
    expect(adviceFor(hard, false)).toMatchObject({ tone: 'hard', title: 'Wrong for the 3rd time' });
  });
  it('counts the questions per stage and does not grow without end', () => {
    expect(
      ladderCounts({
        ...run(['2027-01-01', false]),
        '2': [
          ['2027-01-01', 0, 'a'],
          ['2027-01-02', 1, 'b'],
        ],
      }),
    ).toEqual({
      wrong: 1,
      once: 1,
      safe: 0,
    });
    const many = Object.fromEntries(Array.from({ length: 6100 }, (_, i) => [String(i), false]));
    expect(Object.keys(addToLadder({}, 'a', '2027-01-01', many))).toHaveLength(6000);
  });
});
