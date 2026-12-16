// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { shapeOf, statsFromJson } from './json';
import { statsFromText } from './reader';

describe('reading the data a bank loads', () => {
  it('takes rows with a code and counts, also nested and under different key names', () => {
    const data = {
      subjects: [
        {
          name: 'Meteorology',
          topics: [
            { code: '050-09', title: 'Flight hazards', stats: { totalQuestions: 300, answeredCount: 120, correctRate: 0.815 } },
            { lo: '050.09.01', questionCount: 115, unanswered: 75, correct: 30, wrong: 10 },
          ],
        },
      ],
    };
    const rows = statsFromJson(data);
    expect(rows).toContainEqual({ subject: '050', id: '050-09', total: 300, seen: 120, correctPct: 81.5 });
    expect(rows).toContainEqual({ subject: '050', id: '050-09-01', total: 115, seen: 40, correctPct: 75, wrongOpen: 10 });
  });

  it('understands maps keyed by code, split numbering and exact titles', () => {
    expect(statsFromJson({ '071-02-08': { total: 50, seen: 5 } })).toEqual([{ subject: '070', id: '070-02-08', total: 50, seen: 5 }]);
    expect(statsFromJson([{ subject: '050', topic: 9, subtopic: 1, total: 20, answered: 4 }])).toEqual([
      { subject: '050', id: '050-09-01', total: 20, seen: 4 },
    ]);
    expect(statsFromJson({ subject: 'Meteorology', items: [{ name: 'Icing', total: 20, done: 20, percent: '90 %' }] })).toEqual([
      { subject: '050', id: '050-09-01', total: 20, seen: 20, correctPct: 90 },
    ]);
  });

  it('ignores things that are not statistics', () => {
    expect(statsFromJson({ user: { name: 'Pilot', id: 'abc' }, total: 4, seen: 2 })).toEqual([]);
    expect(statsFromJson({ code: '050-09', total: 10, seen: 11 })).toEqual([]);
    expect(statsFromJson('050-09')).toEqual([]);
  });

  it('keeps the outline free of values', () => {
    const shape = shapeOf({ email: 'a@b.c', k8Jd02jsK29dj3: { n: 3 }, items: [{ code: '050-09', name: 'Someone', score: 80 }, {}] });
    expect(shape).toEqual({
      email: 'text',
      '(key)': { n: 'number' },
      items: [{ code: '050-09', name: 'text', score: 'number' }, '(2 items)'],
    });
  });
});

describe('reading visible text', () => {
  it('finds topics by code or title with counts on the same or the next lines', () => {
    const text =
      'Dashboard\nMeteorology\nIcing\n40 / 115\n82 %\nWind shear 3 of 16\n050-10 Meteorological information 7/80 50%\nHello 12/20';
    expect(statsFromText(text)).toEqual([
      { subject: '050', id: '050-09-01', seen: 40, total: 115, correctPct: 82 },
      { subject: '050', id: '050-09-03', seen: 3, total: 16, correctPct: undefined },
      { subject: '050', id: '050-10', seen: 7, total: 80, correctPct: 50 },
    ]);
  });
});

describe('Firestore data', () => {
  it('unwraps typed values and reads streamed frames', async () => {
    const { frames } = await import('./frames');
    const doc = {
      name: 'projects/p/databases/(default)/documents/users/u1/stats/050-09-01',
      fields: {
        code: { stringValue: '050-09-01' },
        total: { integerValue: '115' },
        answered: { integerValue: '40' },
        accuracy: { doubleValue: 82.5 },
      },
    };
    const text = `${JSON.stringify([[1, ['noop']]]).length}\n${JSON.stringify([[1, ['noop']]])}`;
    const body = JSON.stringify([[2, [{ documentChange: { document: doc } }]]]);
    const f = frames(`${text}${body.length}\n${body}57\n[[3,`);
    expect(f.items).toHaveLength(2);
    expect(statsFromJson(f.items)).toEqual([{ subject: '050', id: '050-09-01', total: 115, seen: 40, correctPct: 82.5 }]);
  });
});
