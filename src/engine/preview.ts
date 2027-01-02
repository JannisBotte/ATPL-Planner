/**
 * The lesson preview: a short overview of the next school day's lessons, to read the evening before.
 * No questions: what each topic is about, a few key points, and the subtopics the question banks ask
 * most about (FreeTAS first, as the school's own bank).
 */
import { addDays } from '../domain/dates';
import { OVERVIEWS, type TopicOverview } from '../domain/overviews';
import { SUBJECT, topicById } from '../domain/syllabus';
import type { Bank, ISODate, PlannerState, SubjectCode } from '../domain/types';
import { enteredTotal } from './model';
import { lessonTopicsOn, taughtTopics } from './phases';

/** Days ahead the preview looks for the next lessons (a Friday shows Monday's). */
export const PREVIEW_LOOKAHEAD = 3;
/** Topics in one preview, so it stays short. */
export const PREVIEW_TOPICS = 4;

export interface PreviewItem {
  topic: string;
  title: string;
  subject: SubjectCode;
  start?: string;
  /** The topic was taught before: the lesson goes on with it. */
  again: boolean;
  overview?: TopicOverview;
  /** Subtopics with the most questions, most first. */
  asked: { id: string; title: string; questions: number }[];
  /** Where those counts come from. */
  askedFrom?: Bank;
}

export interface LessonPreview {
  date: ISODate;
  items: PreviewItem[];
}

/** Questions per subtopic in a bank: what the bank showed (the extension), else what you entered. */
function askedIn(state: PlannerState, topicId: string, bank: Bank) {
  const ref = topicById(topicId)!;
  const out = ref.topic.subtopics
    .map((s) => ({ id: s.id, title: s.title, questions: state.bankStats[bank][s.id]?.total ?? enteredTotal(state, s.id, bank) ?? 0 }))
    .filter((x) => x.questions > 0)
    .sort((a, b) => b.questions - a.questions);
  return out.slice(0, 3);
}

/** The lessons of the next day with lessons after `date`, within a few days; null when there are none. */
export function lessonPreview(state: PlannerState, date: ISODate): LessonPreview | null {
  for (let i = 1; i <= PREVIEW_LOOKAHEAD; i++) {
    const day = addDays(date, i);
    // a short read: a guess from the lesson order is fine here
    const lessons = lessonTopicsOn(state, day, { estimate: true });
    if (!lessons.length) continue;
    // with an exam day still before those lessons, the evening belongs to the exam
    if (state.exams.some((e) => e.endDate > date && e.date <= day)) return null;
    const taught = taughtTopics(state, date, { estimate: true });
    const items = lessons.slice(0, PREVIEW_TOPICS).map(({ topic, entry }): PreviewItem => {
      const ref = topicById(topic);
      const ft = askedIn(state, topic, 'freetas');
      const aq = ft.length ? [] : askedIn(state, topic, 'atplq');
      return {
        topic,
        title: ref?.topic.title ?? topic,
        subject: ref?.subject.code ?? entry.subject!,
        start: entry.start,
        again: taught.has(topic),
        overview: OVERVIEWS[topic],
        asked: ft.length ? ft : aq,
        askedFrom: ft.length ? 'freetas' : aq.length ? 'atplq' : undefined,
      };
    });
    return { date: day, items };
  }
  return null;
}

export const subjectName = (code: SubjectCode) => SUBJECT[code]?.name ?? code;
