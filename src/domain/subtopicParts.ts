/**
 * Scores per subtopic typed in for a result (e.g. one the extension read without them): they become the result's
 * parts. What a topic had beyond its subtopics typed in stays with the topic, so the result still adds up.
 */
import { topicById } from './syllabus';
import type { ResultLog, ResultPart } from './types';

export interface SubtopicEntry {
  id: string;
  questions: number;
  correct: number;
}

const topicOf = (id: string) => id.split('-').slice(0, 2).join('-');

/**
 * The parts of `log` with these subtopic scores: per topic, its subtopics as typed and the rest of its answers on
 * the topic itself. A topic's answers come from the result's parts, or from the result when it has one topic (or
 * the subtopics typed in make up all of it). An error, in words, when the figures do not fit.
 */
export function partsWithSubtopics(
  log: Pick<ResultLog, 'questions' | 'correct' | 'pct' | 'topics' | 'subject' | 'parts'>,
  entries: SubtopicEntry[],
): ResultPart[] | { error: string } {
  const typed = entries.filter((e) => e.questions > 0);
  for (const e of typed) {
    if (!Number.isInteger(e.questions) || !Number.isInteger(e.correct) || e.correct < 0) return { error: `${e.id}: enter whole numbers.` };
    if (e.correct > e.questions) return { error: `${e.id}: more correct than questions.` };
    if (topicById(topicOf(e.id))?.subject.code !== log.subject) return { error: `${e.id} is not in this subject.` };
  }
  const correctAll = log.correct ?? (log.pct != null ? Math.round((log.pct / 100) * log.questions) : undefined);
  // the answers per topic, before the subtopics typed in
  const base = new Map<string, { questions: number; correct: number }>();
  for (const p of log.parts ?? []) {
    const t = topicOf(p.id);
    const b = base.get(t) ?? { questions: 0, correct: 0 };
    base.set(t, { questions: b.questions + p.questions, correct: b.correct + p.correct });
  }
  const touched = [...new Set(typed.map((e) => topicOf(e.id)))];
  // a topic the result does not have (a result on the whole subject has them all)
  const known = new Set([...log.topics, ...base.keys()]);
  const strays = known.size ? touched.filter((t) => !known.has(t)) : [];
  if (strays.length) return { error: `${strays.join(', ')} is not part of this result.` };
  if (!base.size) {
    const topics = [...new Set([...log.topics, ...touched])];
    if (topics.length === 1 && correctAll != null) base.set(topics[0], { questions: log.questions, correct: correctAll });
    else {
      // several topics and no figures per topic: what is typed in has to be all of it
      const q = typed.reduce((a, e) => a + e.questions, 0);
      const c = typed.reduce((a, e) => a + e.correct, 0);
      if (q !== log.questions || (correctAll != null && c !== correctAll))
        return {
          error: `This result has ${log.questions} questions${correctAll != null ? `, ${correctAll} correct` : ''} over several topics: the subtopics have to add up to that (now ${q}, ${c} correct).`,
        };
      return typed.map(({ id, questions, correct }) => ({ id, questions, correct })).sort((a, b) => (a.id < b.id ? -1 : 1));
    }
  }
  const none = touched.filter((t) => !base.has(t));
  if (none.length) return { error: `This result has no answers in ${none.join(', ')}.` };
  const out: ResultPart[] = [];
  for (const [t, b] of base) {
    const mine = typed.filter((e) => topicOf(e.id) === t);
    if (!mine.length) {
      // untouched: as it was
      out.push(...(log.parts ?? []).filter((p) => topicOf(p.id) === t));
      if (!log.parts?.length) out.push({ id: t, ...b });
      continue;
    }
    const q = b.questions - mine.reduce((a, e) => a + e.questions, 0);
    const c = b.correct - mine.reduce((a, e) => a + e.correct, 0);
    if (q < 0) return { error: `${t} has ${b.questions} questions in this result: its subtopics add up to more.` };
    if (c < 0 || c > q) return { error: `${t} has ${b.correct} correct of ${b.questions}: its subtopics do not fit that.` };
    out.push(...mine.map(({ id, questions, correct }) => ({ id, questions, correct })));
    if (q > 0) out.push({ id: t, questions: q, correct: c });
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : 1));
}

/**
 * A new result with subtopic scores typed in: each result (one per topic, when the result was split by topic) takes
 * the subtopics of its topics, as parts and in its subtopics. A single result takes all of them. An error, in words,
 * when a subtopic's topic is in none of them or the figures do not fit.
 */
export function logsWithSubtopics<
  L extends Pick<ResultLog, 'questions' | 'correct' | 'pct' | 'topics' | 'subject' | 'parts' | 'subtopics'>,
>(logs: L[], entries: SubtopicEntry[]): L[] | { error: string } {
  const typed = entries.filter((e) => e.questions > 0);
  if (!typed.length) return logs;
  if (logs.length > 1) {
    const stray = typed.find((e) => !logs.some((l) => l.topics.includes(topicOf(e.id))));
    if (stray) return { error: `${topicOf(stray.id)} has no score above: enter its score per topic too, or leave out ${stray.id}.` };
  }
  const out: L[] = [];
  for (const log of logs) {
    const mine = logs.length === 1 ? typed : typed.filter((e) => log.topics.includes(topicOf(e.id)));
    if (!mine.length) {
      out.push(log);
      continue;
    }
    const parts = partsWithSubtopics(log, mine);
    if ('error' in parts) return parts;
    const subs = parts.filter((p) => p.id.split('-').length === 3).map((p) => p.id);
    out.push({ ...log, parts, subtopics: [...new Set([...(log.subtopics ?? []), ...subs])].sort() });
  }
  return out;
}
