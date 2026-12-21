import type { ResultLog } from '../domain/types';

export interface SubtopicScore {
  /** Percent correct over the subtopic's recent answers. */
  pct: number;
  questions: number;
}

/**
 * The score of each subtopic, from results that report their answers per subtopic (a finished ATPLQ test
 * read by the extension): the last few results that had the subtopic, newest first, weighted by questions.
 */
export function subtopicScores(logs: ResultLog[], recent = 3): Record<string, SubtopicScore> {
  const by = new Map<string, { at: string; questions: number; correct: number }[]>();
  for (const l of logs) {
    if (l.mode === 'preview') continue;
    for (const p of l.parts ?? []) {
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
