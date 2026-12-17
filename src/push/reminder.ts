/**
 * What a reminder says: today's sets that are still open, worked out from the synced planner data the
 * way the Today page does. Nothing to say (no plan, a rest day, everything done) means no reminder.
 */
import { daysBetween, fmtDate, fmtMinutes } from '../domain/dates';
import { SUBJECT } from '../domain/syllabus';
import type { ISODate, PlannerState, Task } from '../domain/types';
import { lbaWindow, ptBlocks } from '../engine/phases';
import { planDay, refreshPlan } from '../engine/planner';
import { BANK_LABEL, MODE_LABEL } from '../ui/labels';
import type { PushDevice } from './pushFile';

export interface Reminder {
  title: string;
  body: string;
  /** Opens the planner here, relative to the app. */
  url: string;
  /** A later reminder of the same day replaces the earlier one. */
  tag: string;
}

/** Today's plan as it stands now, and which of its sets are done. */
export function dayStatus(state: PlannerState, date: ISODate): { open: Task[]; done: number } | null {
  if (date < state.settings.planStart) return null;
  const fresh = planDay(date, state, [], date);
  // with no plan made yet today, the fresh one stands in, so work done outside a plan still counts
  const plan = refreshPlan(state.plans[date] ?? fresh, state, fresh);
  const logged = new Set(state.logs.filter((l) => l.date === date && l.taskId).map((l) => l.taskId));
  const open = plan.tasks.filter((t) => !logged.has(t.id));
  return { open, done: plan.tasks.length - open.length };
}

const setName = (t: Task) =>
  `${SUBJECT[t.subject]?.short ?? t.subject} ${MODE_LABEL[t.mode].toLowerCase()}${t.bank === 'freetas' ? ` (${BANK_LABEL.freetas})` : ''}`;

export function reminderFor(state: PlannerState, date: ISODate): Reminder | null {
  const s = dayStatus(state, date);
  if (!s || !s.open.length) return null;
  const n = s.open.length;
  const minutes = s.open.reduce((a, t) => a + t.minutes, 0);
  const names = s.open.slice(0, 3).map(setName);
  if (n > 3) names.push(`${n - 3} more`);
  const title = s.done
    ? `${n} of ${n + s.done} sets still open today`
    : `Today: ${n} ${n === 1 ? 'set' : 'sets'}, about ${fmtMinutes(minutes)}`;
  const body = (s.done ? `About ${fmtMinutes(minutes)} left: ` : '') + names.join(' · ');
  return { title, body, url: '#/', tag: `atpl-${date}` };
}

/** How far ahead the morning preview names the next exam. */
export const PREVIEW_EXAM_DAYS = 21;

/** The next progress test or the LBA that has not ended by `date`, as the Today page shows it. */
function nextExam(state: PlannerState, date: ISODate): { name: string; date: ISODate } | null {
  const w = lbaWindow(state);
  const all = [
    ...ptBlocks(state).map((b) => ({ name: b.name, date: b.from, end: b.to })),
    ...(w ? [{ name: 'LBA', date: w.start, end: w.end }] : []),
  ];
  return all.filter((e) => e.end >= date).sort((a, b) => (a.date < b.date ? -1 : 1))[0] ?? null;
}

/** The morning preview: what the day holds, and the next exam when it is close. Sent on rest days too. */
export function morningPreview(state: PlannerState, date: ISODate): Reminder | null {
  const s = dayStatus(state, date);
  if (!s) return null;
  const n = s.open.length;
  const minutes = s.open.reduce((a, t) => a + t.minutes, 0);
  const title = n ? `Good morning: ${n} ${n === 1 ? 'set' : 'sets'} today, about ${fmtMinutes(minutes)}` : 'Good morning: no sets today';
  const lines: string[] = [];
  if (n) {
    const names = s.open.slice(0, 3).map(setName);
    if (n > 3) names.push(`${n - 3} more`);
    lines.push(names.join(' · '));
  } else lines.push(s.done ? 'Everything is done already.' : 'A day off from questions.');
  const e = nextExam(state, date);
  const d = e ? daysBetween(date, e.date) : Infinity;
  if (e && d <= PREVIEW_EXAM_DAYS)
    lines.push(
      d <= 0 ? `${e.name} is today. Good luck!` : d === 1 ? `${e.name} is tomorrow.` : `${e.name} in ${d} days (${fmtDate(e.date)}).`,
    );
  return { title, body: lines.join('\n'), url: '#/', tag: `atpl-morning-${date}` };
}

/** The device's date when its morning preview hour is now, else null. */
export function morningDue(d: PushDevice, now: Date): ISODate | null {
  if (d.morning === undefined) return null;
  try {
    const t = localTime(now, d.tz);
    return t.hour === d.morning ? t.date : null;
  } catch {
    return null;
  }
}

/** The message of a test run: says that reminders arrive, and what today holds. */
export function testReminder(state: PlannerState, date: ISODate): Reminder {
  const r = reminderFor(state, date);
  return {
    title: 'Reminders work',
    body: r ? `${r.title}.` : 'Nothing open today.',
    url: '#/',
    tag: 'atpl-test',
  };
}

/** The device's own date and hour at `now`. */
export function localTime(now: Date, tz: string): { date: ISODate; hour: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

/** The device's date when one of its reminder hours is now, else null. */
export function dueOn(d: PushDevice, now: Date): ISODate | null {
  try {
    const t = localTime(now, d.tz);
    return d.hours.includes(t.hour) ? t.date : null;
  } catch {
    return null; // an unknown time zone
  }
}
