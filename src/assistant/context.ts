/**
 * What the assistant may know about your studies: today's sets, scores, exams and this week, as short lines.
 * Pure. No name, email, notes or school timetable.
 */
import type { ISODate, PlannerState } from '../domain/types';
import { PASS_MARK, SAFE_MARK, SUBJECT, SUBJECTS, topicById } from '../domain/syllabus';
import { buildModel } from '../engine/model';
import { weakTopics, weekSummary } from '../engine/insights';
import { lbaSittings, phaseOf, ptBlocks } from '../engine/phases';
import { doneIds } from '../engine/setDone';
import { MAX_STUDY } from './protocol';

const MODE: Record<string, string> = {
  unseen: 'new questions',
  afterLesson: 'after the lesson',
  review: 'review',
  wrong: 'wrong answers',
  mixed: 'mixed',
  mock: 'mock exam',
  last100: 'last 100 exam questions',
  preview: 'preview before a lesson',
};

export function studySummary(s: PlannerState, date: ISODate): string {
  const m = buildModel(s, null);
  const plan = s.plans[date];
  const lines: string[] = [`Date: ${date}. Phase: ${phaseOf(date, s).phase}.`];
  if (plan) {
    const done = doneIds(s.logs, date, plan.tasks);
    lines.push(`Today's plan (${plan.tasks.length} sets, ${done.size} done, ${plan.minutesAvailable + (plan.catchUp ?? 0)} minutes):`);
    plan.tasks.forEach((t, i) =>
      lines.push(
        `${i + 1}. ${SUBJECT[t.subject].short} ${MODE[t.mode] ?? t.mode}, ${t.questions} questions, ${t.minutes} min, ${t.bank === 'freetas' ? 'FreeTAS' : 'ATPLQ'}${done.has(t.id) ? ', done' : ''}. Topics: ${t.topics.join(', ') || 'all'}. Why: ${t.reason.slice(0, 220)}`,
      ),
    );
  }
  const exams = [
    ...ptBlocks(s)
      .filter((b) => b.to >= date)
      .map(
        (b) => `progress test ${b.from}${b.guessed ? ' (subjects guessed)' : ''}: ${b.subjects.map((c) => SUBJECT[c].short).join(', ')}`,
      ),
  ].slice(0, 3);
  for (const x of lbaSittings(s))
    if (x.end >= date)
      exams.push(
        `LBA exams ${x.start} to ${x.end}: ${[...new Set(x.days.flatMap((e) => e.subjects))].map((c) => SUBJECT[c].short).join(', ')}`,
      );
  if (exams.length) lines.push(`Coming exams: ${exams.join('; ')}.`);
  const w = weekSummary(s, date);
  lines.push(`This week so far: ${w.questions} questions, ${w.avg == null ? 'no score' : `${w.avg} %`}, ${w.studyDays} study days.`);
  lines.push(`Subjects (pass mark ${PASS_MARK} %, safe ${SAFE_MARK} %; seen = share of the ATPLQ questions):`);
  for (const x of SUBJECTS) {
    const sm = m.subjects[x.code];
    if (!sm.seen && sm.score == null) continue;
    lines.push(
      `${x.short} ${x.name}: seen ${Math.round((sm.seen / Math.max(1, sm.total)) * 100)} %, score ${sm.score == null ? 'none' : `${Math.round(sm.score)} %`}, last practised ${sm.lastPractice ?? 'never'}`,
    );
  }
  const none = SUBJECTS.filter((x) => !m.subjects[x.code].seen && m.subjects[x.code].score == null).map((x) => x.short);
  if (none.length) lines.push(`No results yet, so no score (not 0 %): ${none.join(', ')}.`);
  const weak = weakTopics(s, 5, m, date);
  if (weak.length)
    lines.push(
      `Weakest topics: ${weak.map((t) => `${SUBJECT[t.subject].short} ${t.id} ${topicById(t.id)?.topic.title ?? ''} ${t.score} %${t.sub ? ` (mostly ${t.sub.title}, ${t.sub.pct} %)` : ''}`).join('; ')}.`,
    );
  return lines.join('\n').slice(0, MAX_STUDY);
}
