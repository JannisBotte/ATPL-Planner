import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import { parseICS } from './ical';
import { matchLesson } from './lessonMatch';
import { datesIn, rowsFromPdfLines, type PdfLine } from './pdfTimetable';
import { applyRows, correctionsFrom, rowsFromEvents, titleFamily } from './timetableImport';

const ICS = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:a1
DTSTART;TZID=Europe/Berlin:20270104T080000
DTEND;TZID=Europe/Berlin:20270104T113000
SUMMARY:MET 13 Climatology
DESCRIPTION:Room 2\\, see https://school.example.com
END:VEVENT
BEGIN:VEVENT
UID:a2
DTSTART;VALUE=DATE:20270105
DTEND;VALUE=DATE:20270107
SUMMARY:Ferien
END:VEVENT
BEGIN:VEVENT
UID:a3
DTSTART:20270111T080000
DTEND:20270111T090000
RRULE:FREQ=WEEKLY;COUNT=3;BYDAY=MO,WE
EXDATE:20270113T080000
SUMMARY:Selbststudium
END:VEVENT
BEGIN:VEVENT
UID:a4
DTSTART:20270120T090000
DTEND:20270120T100000
SUMMARY:Progress Test 3 Meteorologie
END:VEVENT
BEGIN:VEVENT
UID:a5
DTSTART:20270121T090000
STATUS:CANCELLED
SUMMARY:Air Law 7
END:VEVENT
END:VCALENDAR`;

describe('calendar import', () => {
  it('reads events, all-day spans, repeats and cancellations', () => {
    const ev = parseICS(ICS);
    expect(ev[0]).toMatchObject({ uid: 'a1', date: '2027-01-04', start: '08:00', end: '11:30', summary: 'MET 13 Climatology' });
    expect(ev.filter((e) => e.uid === 'a2').map((e) => e.date)).toEqual(['2027-01-05', '2027-01-06']);
    expect(ev.filter((e) => e.uid === 'a3').map((e) => e.date)).toEqual(['2027-01-11', '2027-01-18']);
    expect(ev.some((e) => e.uid === 'a5')).toBe(false);
  });

  it('recognises subjects, topics, free days and exams', () => {
    expect(matchLesson('MET 13 Climatology')).toMatchObject({ kind: 'class', subject: '050', topics: ['050-08'] });
    expect(matchLesson('Luftrecht 010-05')).toMatchObject({ subject: '010', topics: ['010-05'] });
    expect(matchLesson('Principles of Flight: Stability')).toMatchObject({ subject: '081' });
    expect(matchLesson('Mass and Balance').topics).toEqual([]);
    expect(matchLesson('Principles of Flight').topics).toEqual([]);
    expect(matchLesson('Info, see www.school.com')).toMatchObject({ kind: 'other', subject: undefined });
    expect(matchLesson('Ferien').kind).toBe('holiday');
    expect(matchLesson('Weihnachtsferien').kind).toBe('holiday');
    expect(matchLesson('Brückentag').kind).toBe('free');
    expect(matchLesson('Selbststudium').kind).toBe('selfStudy');
    expect(matchLesson('Progress Test 3 Meteorologie')).toMatchObject({ exam: true, subject: '050' });
  });

  it('replaces the earlier import, keeps manual entries and remembered topics, adds exams', () => {
    const s = defaultState();
    s.timetable = [
      { id: 'm', date: '2027-01-04', kind: 'class', subject: '010', source: 'manual' },
      { id: 'old', date: '2027-01-08', kind: 'class', subject: '050', source: 'ical', uid: 'gone' },
      {
        id: 'k',
        date: '2027-01-04',
        kind: 'class',
        subject: '050',
        topics: ['050-08'],
        source: 'ical',
        uid: 'a1',
        title: 'MET 13 Climatology',
        start: '08:00',
      },
    ];
    const rows = rowsFromEvents(parseICS(ICS));
    let n = 0;
    const r = applyRows(s, rows, 'ical', (p) => `${p}${++n}`);
    expect(r.timetable.find((e) => e.id === 'm')).toBeTruthy();
    expect(r.timetable.find((e) => e.id === 'old')).toBeUndefined();
    expect(r.timetable.find((e) => e.uid === 'a1')?.id).toBe('k');
    expect(r.newExams).toBe(1);
    expect(r.exams[0]).toMatchObject({ kind: 'pt', date: '2027-01-20', subjects: ['050'] });
  });

  it('remembers corrections for the next import', () => {
    const rows = rowsFromEvents(parseICS(ICS));
    const a1 = rows.find((r) => r.uid === 'a1')!;
    a1.topics = ['050-12'];
    const map = correctionsFrom(rows);
    expect(Object.keys(map)).toEqual(['met 13 climatology']);
    expect(rowsFromEvents(parseICS(ICS), map).find((r) => r.uid === 'a1')).toMatchObject({ topics: ['050-12'], corrected: true });
  });

  const ev = (uid: string, day: string, summary: string, detail = '') =>
    `BEGIN:VEVENT\nUID:${uid}\nDTSTART:202701${day}T080000\nDTEND:202701${day}T113000\nSUMMARY:${summary}\nDESCRIPTION:${detail}\nEND:VEVENT`;
  const cal = (...evs: string[]) => `BEGIN:VCALENDAR\nVERSION:2.0\n${evs.join('\n')}\nEND:VCALENDAR`;

  it('tells titles apart only by what is not a number or a lesson word', () => {
    expect(titleFamily('Lesson 12 Kowalski (Room 3)')).toBe('kowalski');
    expect(titleFamily('Lektion 13 Kowalski')).toBe('kowalski');
    expect(titleFamily('Lesson 4')).toBe('');
  });

  it('uses a correction for every lesson of the series, without its topics', () => {
    const first = rowsFromEvents(parseICS(cal(ev('b1', '11', 'Lesson 1 Kowalski'))));
    expect(first[0]).toMatchObject({ kind: 'other', include: false });
    first[0] = { ...first[0], kind: 'class', subject: '062', topics: ['062-02'], include: true };
    const map = correctionsFrom(first);
    const next = rowsFromEvents(parseICS(cal(ev('b2', '12', 'Lesson 2 Kowalski'), ev('b3', '13', 'Lesson 3 Brandt'))), map);
    expect(next[0]).toMatchObject({ kind: 'class', subject: '062', topics: [], include: true, corrected: true });
    expect(next[1]).toMatchObject({ include: false });
  });

  it('gives a lesson without a subject the one of the entries named like it', () => {
    // only some events of the series say the subject, in their description
    const rows = rowsFromEvents(
      parseICS(
        cal(
          ev('c1', '11', 'Lesson 1 Kowalski', 'Radio Navigation'),
          ev('c2', '12', 'Lesson 2 Kowalski'),
          ev('c3', '13', 'Lesson 3 Brandt'),
        ),
      ),
    );
    expect(rows[1]).toMatchObject({ subject: '062', kind: 'class', include: true, alike: true });
    expect(rows[2]).toMatchObject({ include: false });
    // a series that has two subjects says nothing
    const two = rowsFromEvents(
      parseICS(
        cal(ev('d1', '11', 'Lesson 1 Brandt', 'MET'), ev('d2', '12', 'Lesson 2 Brandt', 'Air Law'), ev('d3', '13', 'Lesson 3 Brandt')),
      ),
    );
    expect(two[2]).toMatchObject({ include: false });
  });

  it('knows more names of the subjects', () => {
    expect(matchLesson('Human Factors').subject).toBe('040');
    expect(matchLesson('Navigation 4').subject).toBe('061');
    expect(matchLesson('Radio Navigation 4').subject).toBe('062');
    expect(matchLesson('Elektrik').subject).toBe('021');
    expect(matchLesson('Radiotelephony IFR').subject).toBe('090');
    // FreeTAS class calendar titles, teachers' initials at the end
    expect(matchLesson('Class M+B 1 (Theory, CG) (AHA/TRT)')).toMatchObject({ kind: 'class', subject: '031' });
    expect(matchLesson('Class FPL 1 (VFR) (UKG)')).toMatchObject({ kind: 'class', subject: '033' });
    expect(matchLesson('Class MET 3 (HP)').subject).toBe('050');
    expect(matchLesson('Class GNAV 2 (FP)').subject).toBe('061');
    const rows = rowsFromEvents(
      parseICS(cal(ev('f1', '11', 'Class FPL 1 (VFR) (UKG)', 'Room 2'), ev('f2', '12', 'Class M+B 2 (Theory\\, CG) (AHA/TRT)'))),
    );
    expect(rows.map((r) => [r.kind, r.subject, r.include])).toEqual([
      ['class', '033', true],
      ['class', '031', true],
    ]);
  });
});

describe('PDF import', () => {
  const L = (y: number, ...items: [number, string][]): PdfLine => ({ page: 1, y, items: items.map(([x, str]) => ({ x, str })) });

  it('finds dates with and without year', () => {
    expect(datesIn('Mo 04.01.2027', '2026-12-17').map((d) => d.date)).toEqual(['2027-01-04']);
    expect(datesIn('05.01. Air Law', '2027-01-02').map((d) => d.date)).toEqual(['2027-01-05']);
    expect(datesIn('08.00-09.30', '2027-01-02')).toEqual([]);
  });

  it('takes the closest year where none is given', () => {
    const on = (text: string, near: string) => datesIn(text, near)[0].date;
    expect(on('Mo 04.01. Air Law', '2026-12-31')).toBe('2027-01-04');
    expect(on('Do 17.12. Air Law', '2027-01-02')).toBe('2026-12-17');
    expect(on('Do 17.12. Air Law', '2026-12-31')).toBe('2026-12-17');
    expect(on('Mi 10.03. Air Law', '2027-07-01')).toBe('2027-03-10');
  });

  it('reads a week grid', () => {
    const rows = rowsFromPdfLines(
      [
        L(700, [0, 'Time'], [100, 'Mo 04.01.'], [200, 'Di 05.01.'], [300, 'Mi 06.01.']),
        L(680, [0, '08:00-09:30'], [100, 'MET Climatology'], [300, 'Air Law']),
        L(660, [0, '10:00-11:30'], [200, 'Ferien']),
      ],
      '2027-01-02',
    );
    expect(rows.map((r) => [r.date, r.start, r.kind, r.subject])).toEqual([
      ['2027-01-04', '08:00', 'class', '050'],
      ['2027-01-05', '10:00', 'holiday', undefined],
      ['2027-01-06', '08:00', 'class', '010'],
    ]);
  });

  it('reads a list', () => {
    const rows = rowsFromPdfLines(
      [L(700, [0, 'Montag, 04.01.2027']), L(680, [0, '08:00 - 11:30 Meteorology 050-08']), L(660, [0, 'Lunch'])],
      '2027-01-02',
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ date: '2027-01-04', start: '08:00', end: '11:30', subject: '050', topics: ['050-08'] });
  });
});
