/**
 * A result entered by hand, as typed into the "Add a result" page, turned into result logs.
 * Takes either the number of correct answers or the score in percent; questions left unanswered
 * do not count as done. With a split by topic, each topic becomes its own result (same time and name),
 * so weak topics show up on Progress.
 */
import { subtopicById } from '../domain/syllabus';
import type { Bank, ISODate, Mode, ResultLog, SubjectCode } from '../domain/types';

export interface TopicSplit {
  topic: string;
  questions: number;
  correct: number;
}

export interface ManualResult {
  date: ISODate;
  /** HH:MM, local time. */
  time: string;
  bank: Bank;
  subject: SubjectCode;
  topics: string[];
  /** Subtopics done; their topics count as done too. A topic without one of its subtopics here counts whole. */
  subtopics?: string[];
  mode: Mode;
  name?: string;
  /** Questions in the test. */
  total: number;
  /** Questions left unanswered. */
  skipped?: number;
  correct?: number;
  /** Used when `correct` is not given. */
  pct?: number;
  minutes?: number;
  taskId?: string;
  split?: TopicSplit[];
}

export interface Figures {
  answered: number;
  correct: number;
  wrong: number;
  pct: number;
}

const whole = (n: number | undefined) => (n == null || !Number.isFinite(n) ? undefined : Math.round(n));

/** Answered, correct, wrong and score from what was typed; an error text when it does not add up. */
export function figuresOf(r: Pick<ManualResult, 'total' | 'skipped' | 'correct' | 'pct'>): Figures | { error: string } {
  const total = whole(r.total) ?? 0;
  const skipped = whole(r.skipped) ?? 0;
  if (total < 1) return { error: 'Enter how many questions the test had.' };
  if (skipped < 0 || skipped >= total) return { error: 'Unanswered must be less than the number of questions.' };
  const answered = total - skipped;
  let correct = whole(r.correct);
  if (correct == null) {
    if (r.pct == null || !Number.isFinite(r.pct)) return { error: 'Enter the correct answers or the score.' };
    if (r.pct < 0 || r.pct > 100) return { error: 'The score is between 0 and 100 %.' };
    correct = Math.round((r.pct / 100) * answered);
  }
  if (correct < 0 || correct > answered) return { error: `Correct answers can be at most ${answered}.` };
  return { answered, correct, wrong: answered - correct, pct: Math.round((correct / answered) * 100) };
}

/** The logs to save (without ids), or an error text. */
export function buildLogs(r: ManualResult): Omit<ResultLog, 'id'>[] | { error: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return { error: 'Pick a date.' };
  const f = figuresOf(r);
  if ('error' in f) return f;
  const minutes = whole(r.minutes);
  if (minutes != null && (minutes < 1 || minutes > 600)) return { error: 'Minutes between 1 and 600.' };
  const at = new Date(`${r.date}T${/^\d{2}:\d{2}$/.test(r.time) ? r.time : '12:00'}`).toISOString();
  const name = r.name?.trim() ? r.name.trim().slice(0, 80) : undefined;
  const base = { date: r.date, at, bank: r.bank, subject: r.subject, mode: r.mode, name, taskId: r.taskId, source: 'manual' as const };

  // a subtopic added to the set brings its topic along
  const subs = [...new Set(r.subtopics ?? [])].filter((id) => subtopicById(id)?.subject.code === r.subject).sort();
  const topics = [...new Set([...r.topics, ...subs.map((id) => subtopicById(id)!.topic.id)])].sort();
  const subsOf = (ts: string[]) => {
    const l = subs.filter((id) => ts.includes(subtopicById(id)!.topic.id));
    return l.length ? l : undefined;
  };

  const rows = (r.split ?? []).filter((s) => s.questions > 0);
  if (rows.length) {
    const sum = rows.reduce((a, s) => a + s.questions, 0);
    if (sum > f.answered) return { error: `The topics add up to ${sum} questions, more than the ${f.answered} answered.` };
    const bad = rows.find((s) => s.correct < 0 || s.correct > s.questions);
    if (bad) return { error: `Correct answers in ${bad.topic} can be at most ${bad.questions}.` };
    return rows.map((s) => ({
      ...base,
      topics: [s.topic],
      subtopics: subsOf([s.topic]),
      questions: s.questions,
      correct: s.correct,
      pct: Math.round((s.correct / s.questions) * 100),
      minutes: minutes ? Math.max(1, Math.round((minutes * s.questions) / sum)) : undefined,
    }));
  }
  return [
    {
      ...base,
      topics,
      subtopics: subsOf(topics),
      questions: f.answered,
      correct: f.correct,
      skipped: whole(r.skipped) || undefined,
      pct: f.pct,
      minutes,
    },
  ];
}
