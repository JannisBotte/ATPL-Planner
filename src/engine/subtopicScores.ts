import type { ResultLog } from '../domain/types';

export interface SubtopicScore {
  /** Percent correct over the subtopic's recent answers. */
  pct: number;
  questions: number;
}

/**
 * The score of each subtopic, from results that report their answers per subtopic (a finished ATPLQ test
 * read by the extension) and from sets on a single subtopic: the last few that had it, newest first, weighted by
 * questions. Going over wrong answers again says nothing new about the subtopic.
 */
export function subtopicScores(logs: ResultLog[], recent = 3): Record<string, SubtopicScore> {
  const by = new Map<string, { at: string; questions: number; correct: number }[]>();
  for (const l of logs) {
    if (l.mode === 'preview') continue;
    const single = !l.parts?.length && l.mode !== 'wrong' && l.pct != null && l.subtopics?.length === 1 && l.topics.length === 1;
    for (const p of single ? [{ id: l.subtopics![0], questions: l.questions, correct: (l.questions * l.pct!) / 100 }] : (l.parts ?? [])) {
      if (p.id.split('-').length !== 3 || !(p.questions > 0) || p.correct < 0 || p.correct > p.questions) continue;
      by.set(p.id, [...(by.get(p.id) ?? []), { at: l.at ?? l.date, questions: p.questions, correct: p.correct }]);
    }
  }
  const out: Record<string, SubtopicScore> = {};
  for (const [id, list] of by) {
    const last = list.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, recent);
    const questions = last.reduce((a, x) => a + x.questions, 0);
    out[id] = { pct: Math.round((last.reduce((a, x) => a + x.correct, 0) / questions) * 100), questions };
  }
  return out;
}

/** Under this score, over at least this many questions, a subtopic counts as weak. */
export const WEAK_SUB = 75;
export const WEAK_SUB_MIN = 8;

/** The weakest subtopic of each topic, if one is weak. */
export function weakSubtopics(logs: ResultLog[]): Map<string, { id: string; pct: number }> {
  const out = new Map<string, { id: string; pct: number }>();
  for (const [id, x] of Object.entries(subtopicScores(logs))) {
    if (x.questions < WEAK_SUB_MIN || x.pct >= WEAK_SUB) continue;
    const topic = id.slice(0, 6);
    if (x.pct < (out.get(topic)?.pct ?? 101)) out.set(topic, { id, pct: x.pct });
  }
  return out;
}
