/**
 * Plausibility checks for results that came from the extension: what is clearly wrong is not offered
 * at all, and saved results that look wrong are flagged so you can remove them.
 */
import { today } from '../domain/dates';
import { SUBJECT, subtopicById, topicById } from '../domain/syllabus';
import type { PlannerState, ResultLog } from '../domain/types';

/** More questions than this in one finished set is not a real set. */
export const MAX_SET = 300;
/** More answers than this between two reads of a bank's figures is a long session, or a wrong read: offered unticked. */
export const MAX_READ = 150;

/** A finished quiz from a bank's history that can be offered. */
export function plausibleAttempt(a: { questions: number; correct?: number; minutes?: number; subject: string }): boolean {
  if (!SUBJECT[a.subject as keyof typeof SUBJECT]) return false;
  if (!Number.isInteger(a.questions) || a.questions < 1 || a.questions > MAX_SET) return false;
  if (a.correct != null && (!Number.isFinite(a.correct) || a.correct < 0 || a.correct > a.questions)) return false;
  if (a.minutes != null && (a.minutes < 0 || a.minutes > 600)) return false;
  return true;
}

/** A change in a bank's figures (answers since the last read) that can be offered. */
export const plausibleRead = (answered: number, pct?: number) =>
  Number.isFinite(answered) && answered > 0 && answered <= MAX_SET && (pct == null || (pct >= 0 && pct <= 100));

/** So many answers between two reads that you tick them yourself if you really did them. */
export const bigRead = (answered: number) => answered > MAX_READ;

/** A result made from a change in a bank's figures, not from a finished quiz of its history. */
export const fromFigures = (l: ResultLog) => l.source === 'extension' && !l.id.startsWith(`${l.bank}-`);

/** Why a saved result from the extension looks wrong; empty when it looks fine. */
export function suspectReasons(state: PlannerState, l: ResultLog, all: ResultLog[] = state.logs): string[] {
  if (l.source !== 'extension') return [];
  const out: string[] = [];
  if (!Number.isInteger(l.questions) || l.questions < 1) out.push('Odd number of questions');
  if (l.questions > MAX_SET) out.push(`More than ${MAX_SET} questions in one set`);
  if (l.pct != null && (l.pct < 0 || l.pct > 100)) out.push('Score outside 0–100 %');
  if (fromFigures(l) && l.bank === 'freetas') out.push('Made from a change in the FreeTAS figures, not from a finished quiz');
  if (
    l.topics.some((t) => topicById(t)?.subject.code !== l.subject) ||
    l.subtopics?.some((t) => subtopicById(t)?.subject.code !== l.subject)
  )
    out.push('Topic of another subject');
  if (l.date > today()) out.push('In the future');
  // of two the same, the one saved later is the copy
  const me = all.indexOf(l);
  const twin = all.findIndex(
    (x, i) => i !== me && x.bank === l.bank && x.subject === l.subject && x.date === l.date && x.questions === l.questions && x.at === l.at,
  );
  if (twin >= 0 && me >= 0 && twin < me) out.push('Looks like a duplicate');
  return out;
}
