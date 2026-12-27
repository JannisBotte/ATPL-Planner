/** The sheet for the evening before an exam: your notes on what it asks, and the topics with the most wrong answers still open. Pure. */
import { addDays } from '../domain/dates';
import { ptPoolOf } from '../domain/freetasPts';
import { SUBJECT } from '../domain/syllabus';
import type { ISODate, PlannerState, SubjectCode } from '../domain/types';
import { examOn } from './examDay';
import { WRONG_MIN } from './insights';
import { buildModel } from './model';
import { examSubjects, lbaExams, progressTests } from './phases';
import { weakSubtopics } from './subtopicScores';

export interface SheetTopic {
  id: string;
  title: string;
  /** Wrong answers still open in both banks; 0 when it is here for its note only. */
  wrong: number;
  /** Its weakest subtopic. */
  weak: { id: string; pct: number } | null;
  note: string;
}

export interface ExamSheet {
  kind: 'pt' | 'lba';
  name: string;
  date: ISODate;
  subjects: { code: SubjectCode; topics: SheetTopic[] }[];
  notes: number;
  wrongTopics: number;
}

/** The days a sheet is there for: an exam today, and one tomorrow. */
export const sheetDays = (state: PlannerState, date: ISODate): ISODate[] =>
  [date, addDays(date, 1)].filter((d) => examOn(state, d) != null);

/** Topics named per subject: a sheet stays one page, however many subjects the exam asks. */
const perSubject = (subjects: number) => (subjects <= 3 ? 3 : subjects <= 6 ? 2 : 1);

/** The sheet for the exam on a day, from what is known today; null without an exam or without knowing what it asks. */
export function examSheet(state: PlannerState, day: ISODate, today: ISODate): ExamSheet | null {
  const on = examOn(state, day);
  if (!on) return null;
  const exams = (on.kind === 'pt' ? progressTests(state) : lbaExams(state)).filter((e) => day >= e.date && day <= e.endDate);
  const asked = new Map<SubjectCode, Set<string>>();
  for (const e of exams) {
    const pool = on.kind === 'pt' ? ptPoolOf(e.name) : undefined;
    for (const c of examSubjects(state, e).subjects) {
      const all = SUBJECT[c].topics.map((t) => t.id);
      const only = pool && all.some((t) => pool[t]) ? all.filter((t) => pool[t]) : all;
      asked.set(c, new Set([...(asked.get(c) ?? []), ...only]));
    }
  }
  if (!asked.size) return null;
  const models = (['atplq', 'freetas'] as const).map((b) => ({ b, m: buildModel(state, addDays(today, 1), b) }));
  const wrongOf = (id: string) => models.reduce((a, { b, m }) => a + Math.round(state.bankStats[b]?.[id]?.wrongOpen ?? m.topics[id]?.wrongOpen ?? 0), 0); // prettier-ignore
  const weak = weakSubtopics(state.logs);
  const n = perSubject(asked.size);
  const subjects = [...asked]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([code, ids]) => {
      const rows = SUBJECT[code].topics
        .filter((t) => ids.has(t.id))
        .map((t) => ({
          id: t.id,
          title: t.title,
          wrong: wrongOf(t.id),
          weak: weak.get(t.id) ?? null,
          note: state.notes?.[t.id]?.text.trim() ?? '',
        }));
      const worst = rows
        .filter((t) => t.wrong >= WRONG_MIN)
        .sort((a, b) => b.wrong - a.wrong)
        .slice(0, n);
      return { code, topics: [...worst, ...rows.filter((t) => t.note && !worst.includes(t)).map((t) => ({ ...t, wrong: 0 }))] };
    });
  const topics = subjects.flatMap((x) => x.topics);
  return {
    kind: on.kind,
    name: on.name,
    date: day,
    subjects,
    notes: topics.filter((t) => t.note).length,
    wrongTopics: topics.filter((t) => t.wrong).length,
  };
}
