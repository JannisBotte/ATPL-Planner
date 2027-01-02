import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { PlannerState, TimetableEntry } from '../domain/types';
import { lessonPreview, PREVIEW_LOOKAHEAD, PREVIEW_TOPICS } from './preview';

const lesson = (date: string, topics: string[], extra: Partial<TimetableEntry> = {}): TimetableEntry => ({
  id: `${date}-${topics.join()}`,
  date,
  kind: 'class',
  subject: topics[0].slice(0, 3) as TimetableEntry['subject'],
  topics,
  start: '08:30',
  ...extra,
});

function state(timetable: TimetableEntry[]): PlannerState {
  const s = defaultState();
  s.settings.planStart = '2027-01-01';
  s.timetable = timetable;
  return s;
}

describe('the lesson preview for the evening before', () => {
  it('shows the next school day’s topics, with the time of the lesson', () => {
    const p = lessonPreview(state([lesson('2027-01-05', ['050-01'])]), '2027-01-04');
    expect(p?.date).toBe('2027-01-05');
    expect(p?.items.map((i) => [i.topic, i.subject, i.start, i.again])).toEqual([['050-01', '050', '08:30', false]]);
    expect(p?.items[0].title).toBeTruthy();
  });

  it('looks over a weekend to Monday, but not further than a few days', () => {
    const s = state([lesson('2027-01-11', ['050-02'])]);
    // Friday 8th: Monday the 11th is 3 days ahead
    expect(lessonPreview(s, '2027-01-08')?.date).toBe('2027-01-11');
    expect(lessonPreview(s, '2027-01-07')).toBeNull();
    expect(PREVIEW_LOOKAHEAD).toBe(3);
  });

  it('says when a topic goes on from an earlier lesson, and nothing for today’s own lessons', () => {
    const s = state([lesson('2027-01-04', ['050-01']), lesson('2027-01-05', ['050-01', '050-02'])]);
    const p = lessonPreview(s, '2027-01-04')!;
    expect(p.items.map((i) => [i.topic, i.again])).toEqual([
      ['050-01', true],
      ['050-02', false],
    ]);
  });

  it('stays short: at most a few topics, each once', () => {
    const s = state([lesson('2027-01-05', ['050-01', '050-02', '050-03']), lesson('2027-01-05', ['050-03', '050-04', '050-05', '050-06'])]);
    const p = lessonPreview(s, '2027-01-04')!;
    expect(p.items.map((i) => i.topic)).toEqual(['050-01', '050-02', '050-03', '050-04']);
    expect(p.items.length).toBe(PREVIEW_TOPICS);
  });

  it('names the subtopics asked most, from FreeTAS first, else ATPLQ', () => {
    const s = state([lesson('2027-01-05', ['050-01'])]);
    s.settings.questionTotals = { atplq: { '050-01-01': 40, '050-01-02': 90 }, freetas: {} };
    let item = lessonPreview(s, '2027-01-04')!.items[0];
    expect(item.askedFrom).toBe('atplq');
    expect(item.asked.map((a) => [a.id, a.questions])).toEqual([
      ['050-01-02', 90],
      ['050-01-01', 40],
    ]);
    s.settings.questionTotals = { atplq: { '050-01-02': 90 }, freetas: { '050-01-01': 12 } };
    item = lessonPreview(s, '2027-01-04')!.items[0];
    expect(item.askedFrom).toBe('freetas');
    expect(item.asked.map((a) => a.id)).toEqual(['050-01-01']);
  });

  it('leaves the evening to an exam that comes first or goes on', () => {
    const s = state([lesson('2027-01-06', ['050-01'])]);
    s.exams = [
      {
        id: 'p',
        kind: 'pt',
        name: 'PT 6',
        date: '2027-01-05',
        endDate: '2027-01-06',
        subjects: [],
        prepDays: 0,
        noSchoolDuringPrep: false,
      },
    ];
    expect(lessonPreview(s, '2027-01-04')).toBeNull();
    expect(lessonPreview(s, '2027-01-05')).toBeNull();
    s.exams[0].endDate = '2027-01-05';
    expect(lessonPreview(s, '2027-01-05')?.date).toBe('2027-01-06');
  });

  it('has nothing to show without lessons ahead', () => {
    expect(lessonPreview(state([]), '2027-01-04')).toBeNull();
  });
});
