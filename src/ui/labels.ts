import { subtopicById, topicById } from '../domain/syllabus';
import type { Bank, DayType, LessonKind, Mode, Phase, SubjectCode } from '../domain/types';

/** The subject's family, for its colour: law and procedures, aircraft, performance and planning, human, weather, navigation. */
const GROUP: Record<string, string> = {
  '0': 'law',
  '2': 'aircraft',
  '3': 'perf',
  '4': 'human',
  '5': 'met',
  '6': 'nav',
  '7': 'law',
  '8': 'aircraft',
  '9': 'law',
};
export const subjectGroup = (code: SubjectCode | string) => GROUP[code[1]] ?? 'law';

export const MODE_LABEL: Record<Mode, string> = {
  unseen: 'New questions',
  afterLesson: 'After the lesson',
  review: 'Review',
  wrong: 'Wrong answers',
  mixed: 'Mixed practice',
  mock: 'Mock exam',
  last100: 'Last 100',
  preview: 'Lesson preview',
};
export const BANK_LABEL: Record<Bank, string> = { atplq: 'ATPLQ', freetas: 'FreeTAS' };
export const PHASE_LABEL: Record<Phase, string> = {
  before: 'Before start',
  course: 'Course',
  ptPrep: 'PT prep',
  pt: 'Progress test',
  sprint: 'Full-bank sprint',
  mock: 'Mock weeks',
  eve: 'Exam eve',
  lba: 'LBA exams',
  after: 'Done',
};
export const DAY_LABEL: Record<DayType, string> = { school: 'school day', off: 'day off', study: 'study day' };
export const LESSON_LABEL: Record<LessonKind, string> = {
  class: 'Class',
  selfStudy: 'Self-study',
  free: 'Free',
  holiday: 'Holiday',
  other: 'Other',
};

/** "050-09-01 Icing" for a topic or subtopic id. */
export function refLabel(id: string): string {
  const title = subtopicById(id)?.subtopic.title ?? topicById(id)?.topic.title;
  return title ? `${id} ${title}` : id;
}
