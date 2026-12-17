/**
 * From imported calendar events or PDF lines to timetable entries: rows the user checks
 * (and corrects) before they replace the earlier import for the same dates.
 */
import type { Exam, ISODate, LessonCorrection, LessonKind, PlannerState, SubjectCode, TimetableEntry } from '../domain/types';
import type { CalEvent } from './ical';
import { lessonKey, matchLesson } from './lessonMatch';

export type ImportSource = 'ical' | 'pdf';

export interface ImportRow {
  key: string;
  uid?: string;
  date: ISODate;
  start?: string;
  end?: string;
  title: string;
  kind: LessonKind;
  subject?: SubjectCode;
  topics: string[];
  /** Looks like a progress test: offered as an exam. */
  exam: boolean;
  include: boolean;
  /** Changed by a remembered correction. */
  corrected: boolean;
}

export function rowFrom(
  e: { uid?: string; date: ISODate; start?: string; end?: string; title: string; detail?: string },
  map: Record<string, LessonCorrection> = {},
): ImportRow {
  const m = matchLesson(`${e.title} ${e.detail ?? ''}`);
  const c = map[lessonKey(e.title)];
  const kind = c?.kind ?? m.kind;
  const subject = c && 'subject' in c ? c.subject : m.subject;
  const row: ImportRow = {
    key: `${e.uid ?? e.title}|${e.date}|${e.start ?? ''}`,
    uid: e.uid,
    date: e.date,
    start: e.start,
    end: e.end,
    title: e.title,
    kind,
    subject: kind === 'class' || kind === 'selfStudy' || m.exam ? subject : undefined,
    topics: c?.topics ?? m.topics,
    exam: m.exam,
    include: c?.skip ? false : kind !== 'other' || m.exam,
    corrected: !!c,
  };
  if (row.kind === 'class' && !row.subject) row.include = false;
  return row;
}

export const rowsFromEvents = (events: CalEvent[], map?: Record<string, LessonCorrection>) =>
  events
    .map((e) => rowFrom({ uid: e.uid, date: e.date, start: e.start, end: e.end, title: e.summary, detail: e.description }, map))
    .sort((a, b) => (a.date + (a.start ?? '') < b.date + (b.start ?? '') ? -1 : 1));

/** Corrections to remember: rows whose subject, topics or kind differ from what the matcher found. */
export function correctionsFrom(rows: ImportRow[]): Record<string, LessonCorrection> {
  const out: Record<string, LessonCorrection> = {};
  for (const r of rows) {
    const m = matchLesson(r.title);
    const skip = !r.include;
    const changed =
      r.kind !== m.kind || r.subject !== m.subject || r.topics.join() !== m.topics.join() || skip !== !(m.kind !== 'other' || m.exam);
    if (changed) out[lessonKey(r.title)] = { kind: r.kind, subject: r.subject, topics: r.topics, skip };
  }
  return out;
}

export interface ImportResult {
  timetable: TimetableEntry[];
  exams: Exam[];
  added: number;
  removed: number;
  newExams: number;
}

/**
 * New timetable: entries of earlier imports from the same source within the imported dates are
 * replaced (cancelled lessons disappear); entries made by hand stay. Topics set on an earlier
 * import are kept when the new row has none. Rows marked as exams become progress tests.
 */
export function applyRows(state: PlannerState, rows: ImportRow[], source: ImportSource, uid: (p: string) => string): ImportResult {
  const all = rows.filter((r) => r.include);
  if (!rows.length) return { timetable: state.timetable, exams: state.exams, added: 0, removed: 0, newExams: 0 };
  const from = rows.reduce((m, r) => (r.date < m ? r.date : m), rows[0].date);
  const to = rows.reduce((m, r) => (r.date > m ? r.date : m), rows[0].date);
  const old = state.timetable.filter((e) => e.source === source && e.date >= from && e.date <= to);
  const keep = state.timetable.filter((e) => !old.includes(e));
  const prev = new Map(old.map((e) => [`${e.uid ?? e.title}|${e.date}|${e.start ?? ''}`, e]));
  const entries: TimetableEntry[] = all
    .filter((r) => !r.exam)
    .map((r) => {
      const p = prev.get(r.key);
      const lesson = r.kind === 'class' || r.kind === 'selfStudy';
      return {
        id: p?.id ?? uid('t'),
        date: r.date,
        kind: r.kind,
        subject: lesson ? r.subject : undefined,
        topics: lesson ? (r.topics.length ? r.topics : (p?.topics ?? [])) : undefined,
        // subtopics you set stay while the lesson keeps the same topics
        subtopics: lesson && p?.subtopics?.length && (!r.topics.length || r.topics.join() === p.topics?.join()) ? p.subtopics : undefined,
        title: r.title.slice(0, 80) || undefined,
        start: r.start,
        end: r.end,
        uid: r.uid,
        source,
      };
    });
  const exams = [...state.exams];
  let newExams = 0;
  const created = new Set<string>();
  for (const r of all.filter((x) => x.exam)) {
    const hit = exams.find((e) => e.kind === 'pt' && r.date >= e.date && r.date <= e.endDate);
    if (hit) {
      // several exam events on one day: one progress test with all their subjects
      if (created.has(hit.id) && r.subject && !hit.subjects.includes(r.subject)) hit.subjects = [...hit.subjects, r.subject];
      continue;
    }
    const id = uid('e');
    created.add(id);
    exams.push({
      id,
      kind: 'pt',
      name: r.title.slice(0, 30) || 'Progress test',
      date: r.date,
      endDate: r.date,
      subjects: r.subject ? [r.subject] : [],
      prepDays: 0,
    });
    newExams++;
  }
  return { timetable: [...keep, ...entries], exams, added: entries.length, removed: old.length, newExams };
}
