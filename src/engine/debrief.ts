/** A short debrief of what goes well, what needs work and how much you do. Pure, only from your own results and plans. */
import { addDays, daysBetween, weekday } from '../domain/dates';
import { PASS_MARK, SAFE_MARK, SUBJECT, SUBJECTS, topicById } from '../domain/syllabus';
import type { ISODate, PlannerState, ResultLog, SubjectCode } from '../domain/types';
import { weakTopics, weekAdvice } from './insights';
import { plannedSets } from './openSets';

export interface Debrief {
  good: string;
  work: string;
  pace: string;
}

/** Days looked back on, and the days before them they are compared with. */
const SPAN = 14;
/** Scored questions from which a subject's score says something. */
const SUBJECT_MIN = 30;
/** Study days and questions a debrief needs. */
const MIN_DAYS = 4;
const MIN_QUESTIONS = 100;

interface Figure {
  code: SubjectCode;
  pct: number;
  /** Against the four weeks before, when there is enough to compare. */
  change: number | null;
}

const scoreIn = (logs: ResultLog[]) => {
  const scored = logs.filter((l) => l.pct != null && l.questions > 0);
  const n = scored.reduce((a, l) => a + l.questions, 0);
  return { n, pct: n ? scored.reduce((a, l) => a + l.pct! * l.questions, 0) / n : 0 };
};

function figures(state: PlannerState, date: ISODate): Figure[] {
  return SUBJECTS.flatMap(({ code }) => {
    const own = state.logs.filter((l) => l.subject === code && l.mode !== 'preview' && l.date <= date);
    const ago = (l: ResultLog) => daysBetween(l.date, date);
    const now = scoreIn(own.filter((l) => ago(l) < SPAN));
    const before = scoreIn(own.filter((l) => ago(l) >= SPAN && ago(l) < SPAN * 3));
    if (now.n < SUBJECT_MIN) return [];
    return [{ code, pct: Math.round(now.pct), change: before.n >= SUBJECT_MIN ? Math.round(now.pct) - Math.round(before.pct) : null }];
  }).sort((a, b) => b.pct - a.pct);
}

/** Three short lines about the last two weeks, or null while there is too little to say. */
export function debrief(full: PlannerState, date: ISODate): Debrief | null {
  // as it was at the end of that day, so it stays the same until the next one
  const state = { ...full, logs: full.logs.filter((l) => l.date <= date) };
  const all = state.logs.filter((l) => l.mode !== 'preview' && l.questions > 0);
  const span = (back: number) => {
    const from = addDays(date, 1 - SPAN * (back + 1));
    const logs = all.filter((l) => l.date >= from && l.date <= addDays(date, -SPAN * back));
    const days = new Set(logs.map((l) => l.date)).size;
    const questions = logs.reduce((a, l) => a + l.questions, 0);
    return { from, days, questions, perDay: days ? Math.round(questions / days) : 0 };
  };
  const now = span(0);
  if (now.days < MIN_DAYS || now.questions < MIN_QUESTIONS) return null;
  const before = span(1);
  const short = (c: SubjectCode) => SUBJECT[c].short;

  const figs = figures(state, date);
  const low = figs.at(-1);
  const isLow = !!low && low.pct < PASS_MARK;
  const topics = weakTopics(state, 8, undefined, date).filter((t) => t.score < SAFE_MARK);
  const topic = (isLow && topics.find((t) => t.subject === low.code)) || topics[0];
  const named = topic ? `${short(topic.subject)} ${topic.id} ${topicById(topic.id)?.topic.title ?? ''} (${topic.score}\u00a0%)` : '';
  const advice = weekAdvice(state, date)[0]?.text;
  const work = isLow
    ? `${short(low.code)} is your lowest at ${low.pct} %.${named ? ` Start with ${named}.` : ''}`
    : (advice ?? (named ? `${named} is your weakest topic.` : 'No weak spot stands out.'));

  // never the same subject as good and as needing work
  const others = figs.filter((f) => !work.includes(short(f.code)));
  const strong = others.filter((f) => f.pct >= SAFE_MARK).slice(0, 2);
  const up = others.filter((f) => f.change != null && f.change >= 4).sort((a, b) => b.change! - a.change!)[0];
  const good = [
    strong.length
      ? `${strong.map((f) => `${short(f.code)} (${f.pct}\u00a0%)`).join(' and ')} ${strong.length > 1 ? 'are' : 'is'} solid.`
      : others.length
        ? `${short(others[0].code)} is your best at ${others[0].pct} %.`
        : '',
    up ? `${short(up.code)} is up ${up.change} % on the weeks before.` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const more = before.days >= MIN_DAYS ? Math.round((now.perDay / before.perDay - 1) * 100) : 0;
  const sets = plannedSets(state, now.from, date, addDays(date, 1));
  const pace = [
    `About ${now.perDay} questions on a study day${Math.abs(more) >= 5 ? `, ${Math.abs(more)} % ${more > 0 ? 'more' : 'fewer'} than in the two weeks before` : ''}.`,
    sets.planned >= 5 ? `${sets.done} of ${sets.planned} planned sets done.` : '',
  ]
    .filter(Boolean)
    .join(' ');
  return { good: good || 'Too few scores yet to say.', work, pace };
}

/** The last day the running debrief covers: Saturday or Tuesday, so there is a new one every Sunday and Wednesday. */
export function debriefDay(date: ISODate): ISODate {
  const wd = weekday(date);
  return addDays(date, (wd >= 3 ? 3 - wd : -wd) - 1);
}

/** The debrief as figures for the assistant to write out. */
export const debriefFacts = (d: Debrief) => `Going well: ${d.good}\nNeeds work: ${d.work}\nHow much, last 14 days: ${d.pace}`;

/** Whether a text only uses numbers the facts hold, so a model cannot make one up. */
export function sameNumbers(text: string, facts: string): boolean {
  const of = (s: string) => s.match(/\d+(?:[.,]\d+)*/g) ?? [];
  const known = new Set([...of(facts), '14', '2']);
  return of(text).every((n) => known.has(n));
}
