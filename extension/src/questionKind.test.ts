import { describe, expect, it } from 'vitest';
import { questionKind } from './questionKind';

/** Made-up questions in the form of ATPLQ's answer. */
const q = (title: string, options: string[], images = 0) => ({
  question: {
    id: 1,
    imageList: Array(images).fill({}),
    detail: { title, ...Object.fromEntries(options.map((o, i) => [`option${'ABCD'[i]}`, o])) },
  },
});
const KT = ['112 kt', '118 kt', '125 kt', '131 kt'];

describe('the kind of a question', () => {
  it('sees a calculation by given values and answers that are values', () => {
    expect(questionKind(q('<p>Given: TAS 120&nbsp;kt, wind 240°/30 kt, track 200°. What is the ground speed?</p>', KT), '061-02')).toBe(
      'calc',
    );
    expect(
      questionKind(q('Calculate the fuel for 250 NM at 140 kt and 30 l/h.', ['53.6 litres', '61 l', '48,2 litres', '70 l']), '033-02'),
    ).toBe('calc');
    expect(
      questionKind(q('Mass 5 400 kg, CG 2.35 m. 120 kg move from 1.2 m to 3.9 m.', ['2.41 m aft', '2.29 m', '2.35 m', '2.50 m']), '031-04'),
    ).toBe('calc');
  });
  it('takes no fact for one', () => {
    expect(
      questionKind(q('What is the screen height for a Class B aeroplane?', ['50 ft', '35 ft', '15 ft', '30 ft']), '032-02'),
    ).toBeNull();
    expect(
      questionKind(q('According to CS 25.107 and Part 23.51, what is the least V2?', ['1.13 VSR', '1.2', '1.3', '1.1']), '032-04'),
    ).toBeNull();
    expect(
      questionKind(
        q('From 1000 ft to 3000 ft at 120 kt, what happens?', ['It climbs at 500 ft/min', 'It stays', 'It turns', 'It sinks']),
        '032-02',
      ),
    ).toBeNull();
  });
  it('sees a chart by what the question points to, and a picture alone is not enough', () => {
    expect(questionKind(q('Using the graph, find the take-off distance at 20 °C and 2000 ft.', KT, 1), '032-02')).toBe('chart');
    expect(questionKind(q('Refer to CAP 697 figure 2.1. What is the fuel?', KT), '033-03')).toBe('chart');
    expect(questionKind(q('(For this question use annex 050-12)<br>Which cloud is shown?', ['a', 'b', 'c', 'd']), '050-04')).toBe('chart');
    expect(questionKind(q('Which of these is right?', ['a', 'b', 'c', 'd'], 1), '050-04')).toBeNull();
    expect(questionKind(q('On a Mercator chart, a great circle is:', ['a curve', 'a line', 'a loop', 'none']), '061-04')).toBeNull();
    expect(questionKind(q('According to ICAO Annex 3, a SIGMET is:', ['a', 'b', 'c', 'd']), '050-10')).toBeNull();
  });
  it('says nothing in other subjects, without a topic, or for odd data', () => {
    const c = q('Given: 120 kt, 30 kt and 40 kt. Find the speed.', KT);
    expect([questionKind(c, '010-05'), questionKind(c, '050-02'), questionKind(c, undefined)]).toEqual([null, null, null]);
    expect([questionKind(null, '061-01'), questionKind({ question: {} }, '061-01')]).toEqual([null, null]);
  });
});
