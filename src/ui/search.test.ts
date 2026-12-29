import { describe, expect, it } from 'vitest';
import { dayPlace, examPlaces, findPlaces, parseDay, PLACES, practisePlaces, SYLLABUS_PLACES } from './search';
import { SUBJECTS } from '../domain/syllabus';

describe('findPlaces', () => {
  it('finds nothing for an empty query', () => {
    expect(findPlaces('  ')).toEqual([]);
  });

  it('finds a page by its name, ahead of places that only mention it', () => {
    expect(findPlaces('calendar')[0].title).toBe('Calendar');
    expect(findPlaces('hist')[0].title).toBe('History');
  });

  it('finds a setting by another word for it', () => {
    expect(findPlaces('dark')[0]).toMatchObject({ title: 'Appearance', to: '/settings', id: 'set-look' });
    expect(findPlaces('gist')[0].id).toBe('set-sync');
    expect(findPlaces('userscripts').map((p) => p.id)).toContain('set-ios');
  });

  it('needs every word typed', () => {
    expect(findPlaces('flag red').map((p) => p.id)).toEqual(['bookmarks']);
    expect(findPlaces('flag zzz')).toEqual([]);
  });

  it('ignores case and accents', () => {
    expect(findPlaces('RÉMINDERS')[0].title).toBe('Reminders');
  });

  it('gives every place somewhere to go', () => {
    for (const p of PLACES) expect(p.to.startsWith('/')).toBe(true);
    expect(new Set(PLACES.map((p) => `${p.to}#${p.id ?? ''}`)).size).toBe(PLACES.length);
  });
});

describe('subjects and topics in the search', () => {
  it('finds a subject by its short name, number, name and everyday word', () => {
    for (const q of ['met', '050', 'meteorology', 'weather', 'wetter'])
      expect(findPlaces(q)[0], q).toMatchObject({ kind: 'subject', subject: '050' });
    for (const x of SUBJECTS) expect(findPlaces(x.code)[0].subject).toBe(x.code);
  });

  it('finds a topic by its number or name, ahead of its subtopics', () => {
    expect(findPlaces('050-02')[0]).toMatchObject({ kind: 'topic', topic: '050-02', to: '/subjects?open=050&topic=050-02' });
    expect(findPlaces('wind')[0]).toMatchObject({ kind: 'topic', topic: '050-02' });
    expect(findPlaces('050-02-03')[0]).toMatchObject({ kind: 'subtopic', topic: '050-02' });
  });

  it('lists the topics of a subject below it', () => {
    const found = findPlaces('met');
    expect(found.every((p) => p.subject === '050')).toBe(true);
  });

  it('has each subject, topic and subtopic once', () => {
    expect(new Set(SYLLABUS_PLACES.map((p) => p.title)).size).toBe(SYLLABUS_PLACES.length);
  });

  it('finds an exam by its name', () => {
    const pt = { id: 'a', kind: 'pt' as const, name: 'PT 3', date: '2027-03-11', endDate: '2027-03-12', subjects: [], prepDays: 5 };
    expect(findPlaces('pt 3', [...PLACES, ...examPlaces([pt])])[0]).toMatchObject({ kind: 'exam', to: '/exams' });
  });
});

describe('days in the search', () => {
  // a Thursday
  const t = '2026-12-24';
  it.each([
    ['tomorrow', '2026-12-25'],
    ['yesterday', '2026-12-23'],
    ['fri', '2026-12-25'],
    ['thursday', '2026-12-31'],
    ['15 jan', '2027-01-15'],
    ['Jan 15', '2027-01-15'],
    ['15.1.', '2027-01-15'],
    ['1 dec', '2026-12-01'],
    ['15.01.2027', '2027-01-15'],
    ['2 June 2027', '2027-06-02'],
    ['2027-06-02', '2027-06-02'],
  ])('reads %s', (q, d) => expect(parseDay(q, t)).toBe(d));

  it.each(['met', 'th', '31 feb', '32.1.', '050-02', '50 questions', '15', '29 feb 2027'])('does not take %s for a day', (q) =>
    expect(parseDay(q, t)).toBeNull(),
  );

  it('opens the day', () => {
    expect(dayPlace('15 jan', t)).toMatchObject({ to: '/day/2027-01-15', kind: 'day' });
    expect(dayPlace('wind', t)).toBeNull();
  });
});

describe('practise in the search', () => {
  it('offers a set in the topic typed after "practise"', () => {
    expect(practisePlaces('practise 050-02')[0]).toMatchObject({ topic: '050-02', to: '/practise?topic=050-02' });
    expect(practisePlaces('üben 050-02-01')[0].to).toBe('/practise?topic=050-02-01');
    expect(practisePlaces('practise')).toEqual([]);
    expect(practisePlaces('wind')).toEqual([]);
    expect(findPlaces('practise')[0].to).toBe('/practise');
  });
});
