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
  /** Subject taken from other entries with the same kind of title. */
  alike?: boolean;
}

/**
 * A title without its numbers, dates and lesson words, so "MET Lesson 12" and "MET Lesson 13 (Mr X)"
 * stay alike only if the rest matches. Empty when nothing is left to go by.
 */
export function titleFamily(title: string): string {
  return title
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\d+/g, ' ')
    .replace(/\b(lesson|lektion|unterricht|stunde|teil|part|block|session|einheit|nr|no|tag|day|kw|week|woche)\b/g, ' ')
    .replace(/[^a-zäöüß&]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

/** A remembered correction for this title, or for one alike (then without its topics, which are the lesson's own). */
function correctionFor(title: string, map: Record<string, LessonCorrection>): { c?: LessonCorrection; alike: boolean } {
  const exact = map[lessonKey(title)];
  if (exact) return { c: exact, alike: false };
  const fam = titleFamily(title);
  if (!fam) return { alike: false };
  for (const [k, c] of Object.entries(map)) if (titleFamily(k) === fam) return { c: { ...c, topics: undefined }, alike: true };
  return { alike: false };
}

export function rowFrom(
  e: { uid?: string; date: ISODate; start?: string; end?: string; title: string; detail?: string },
  map: Record<string, LessonCorrection> = {},
): ImportRow {
  const m = matchLesson(`${e.title}\n${e.detail ?? ''}`);
  const { c, alike } = correctionFor(e.title, map);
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
    topics: c?.topics ?? (alike && c?.subject && c.subject !== m.subject ? [] : m.topics),
    exam: m.exam,
    include: c?.skip ? false : kind !== 'other' || m.exam,
    corrected: !!c,
  };
  if (row.kind === 'class' && !row.subject) row.include = false;
  return row;
}

export const rowsFromEvents = (events: CalEvent[], map?: Record<string, LessonCorrection>) =>
  fillAlike(
    events
      .map((e) => rowFrom({ uid: e.uid, date: e.date, start: e.start, end: e.end, title: e.summary, detail: e.description }, map))
      .sort((a, b) => (a.date + (a.start ?? '') < b.date + (b.start ?? '') ? -1 : 1)),
  );

/**
 * Lessons whose subject the text does not give take it from entries with the same kind of title
 * (the same title with another lesson number, say), when those agree on one subject.
 */
export function fillAlike(rows: ImportRow[]): ImportRow[] {
  const known = new Map<string, Map<SubjectCode, { n: number; kind: LessonKind }>>();
  for (const r of rows) {
    const f = titleFamily(r.title);
    if (!f || !r.subject || r.exam || (r.kind !== 'class' && r.kind !== 'selfStudy')) continue;
    const m = known.get(f) ?? new Map();
    const v = m.get(r.subject) ?? { n: 0, kind: r.kind };
    m.set(r.subject, { n: v.n + 1, kind: v.kind });
    known.set(f, m);
  }
  return rows.map((r) => {
    if (r.subject || r.exam || r.corrected || (r.kind !== 'class' && r.kind !== 'other')) return r;
    const m = known.get(titleFamily(r.title));
    if (!m || m.size !== 1) return r;
    const [[subject, { kind }]] = [...m];
    return { ...r, subject, kind, topics: [], include: true, alike: true };
  });
}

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
