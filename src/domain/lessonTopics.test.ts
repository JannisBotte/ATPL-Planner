import { describe, expect, it } from 'vitest';
import { applyRows, rowFrom } from '../import/timetableImport';
import { defaultState } from './defaults';
import { lessonSlot, mergeLessonTopics, recordLessonTopics, withLessonTopics } from './lessonTopics';
import type { TimetableEntry } from './types';

const hpl: TimetableEntry = {
  id: 't1',
  date: '2027-01-12',
  start: '08:30',
  end: '12:00',
  kind: 'class',
  subject: '040',
  title: 'Human Performance',
  topics: [],
  uid: 'u1',
  source: 'ical',
};

describe('lesson topics you set', () => {
  it('outlast a new calendar import, even one with new event ids or a guess of its own', () => {
    const set = { ...hpl, topics: ['040-02'], subtopics: ['040-02-01'] };
    const rec = recordLessonTopics(undefined, hpl, set, '2027-01-12T13:00:00Z');
    const state = { ...defaultState(), timetable: [set] };
    // the calendar comes back with another event id and a title the matcher reads as another topic
    const row = rowFrom({ uid: 'other-id', date: hpl.date, start: '08:30', end: '12:00', title: 'Human Performance' });
    const guessed = { ...row, topics: ['040-01'] };
    const r = applyRows(state, [guessed], 'ical', (p) => p + '2');
    expect(r.timetable[0].topics).toEqual(['040-01']);
    const kept = withLessonTopics(r.timetable, rec);
    expect(kept[0].topics).toEqual(['040-02']);
    expect(kept[0].subtopics).toEqual(['040-02-01']);
  });

  it('records only a change, and a clearing too', () => {
    expect(recordLessonTopics(undefined, hpl, { ...hpl }, 'x')).toBeUndefined();
    const rec = recordLessonTopics(undefined, hpl, { ...hpl, topics: ['040-02'] }, 'a');
    const cleared = recordLessonTopics(rec, { ...hpl, topics: ['040-02'] }, { ...hpl, topics: [] }, 'b');
    expect(cleared?.[lessonSlot(hpl)]).toEqual({ topics: [], at: 'b' });
  });

  it('merge keeps the newer setting of each lesson', () => {
    const k = lessonSlot(hpl);
    const m = mergeLessonTopics(
      { [k]: { topics: ['040-01'], at: '1' } },
      { [k]: { topics: ['040-02'], at: '2' }, x: { topics: [], at: '1' } },
    );
    expect(m?.[k].topics).toEqual(['040-02']);
    expect(Object.keys(m ?? {})).toHaveLength(2);
  });

  it('leaves the timetable as it is when nothing applies', () => {
    const tt = [hpl];
    expect(withLessonTopics(tt, {})).toBe(tt);
    expect(withLessonTopics(tt, { other: { topics: ['040-01'], at: '1' } })).toBe(tt);
  });
});
