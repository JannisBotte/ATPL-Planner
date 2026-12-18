/**
 * Topics you set for a lesson are kept by the lesson's slot (date, start, title), not by the timetable
 * entry: a new import of the school calendar replaces the entries, and a sync may bring an older timetable.
 */
import type { LessonTopicsSet, TimetableEntry } from './types';

type Slot = Pick<TimetableEntry, 'date' | 'start' | 'title' | 'subject'>;

/** The key of a lesson: the same lesson in a later import of the calendar has the same key. */
export const lessonSlot = (e: Slot) =>
  `${e.date}|${e.start ?? ''}|${(e.title || e.subject || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 80)}`;

const isLesson = (e: TimetableEntry) => (e.kind === 'class' || e.kind === 'selfStudy') && !!e.subject;
const same = (a?: string[], b?: string[]) => (a ?? []).join() === (b ?? []).join();

/** The timetable with the topics you set: entries that already have them stay the same object. */
export function withLessonTopics(timetable: TimetableEntry[], sets: Record<string, LessonTopicsSet> | undefined): TimetableEntry[] {
  if (!sets || !Object.keys(sets).length) return timetable;
  let changed = false;
  const out = timetable.map((e) => {
    const s = isLesson(e) ? sets[lessonSlot(e)] : undefined;
    if (!s || (same(e.topics, s.topics) && same(e.subtopics, s.subtopics))) return e;
    changed = true;
    return { ...e, topics: s.topics, subtopics: s.subtopics?.length ? s.subtopics : undefined };
  });
  return changed ? out : timetable;
}

/** The record after an entry was saved: its topics are kept when they changed. */
export function recordLessonTopics(
  sets: Record<string, LessonTopicsSet> | undefined,
  before: TimetableEntry | undefined,
  after: TimetableEntry,
  at: string,
): Record<string, LessonTopicsSet> | undefined {
  if (!isLesson(after)) return sets;
  if (before && same(before.topics, after.topics) && same(before.subtopics, after.subtopics)) return sets;
  if (!before && !after.topics?.length && !after.subtopics?.length) return sets;
  return {
    ...sets,
    [lessonSlot(after)]: { topics: after.topics ?? [], ...(after.subtopics?.length ? { subtopics: after.subtopics } : {}), at },
  };
}

/** Both devices' records, the newer one of each lesson. */
export function mergeLessonTopics(
  a: Record<string, LessonTopicsSet> | undefined,
  b: Record<string, LessonTopicsSet> | undefined,
): Record<string, LessonTopicsSet> | undefined {
  if (!a && !b) return undefined;
  const out = { ...b };
  for (const [k, v] of Object.entries(a ?? {})) if (!out[k] || v.at >= out[k].at) out[k] = v;
  return out;
}
