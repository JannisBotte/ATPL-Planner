/**
 * What a reminder says: today's sets that are still open, worked out from the synced planner data the
 * way the Today page does. Nothing to say (no plan, a rest day, everything done) means no reminder.
 */
import { daysBetween, fmtDate, fmtMinutes } from '../domain/dates';
import { SUBJECT } from '../domain/syllabus';
import type { ISODate, PlannerState, Task } from '../domain/types';
import { entriesOn, isLesson, lbaWindow, ptBlocks } from '../engine/phases';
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

/** The first sets by name, alike ones counted once ("LAW new questions ×2"), and how many more there are. */
export function setNames(tasks: Task[], max = 3): string {
  const counts = new Map<string, number>();
  for (const t of tasks) counts.set(setName(t), (counts.get(setName(t)) ?? 0) + 1);
  const names = [...counts].map(([n, c]) => (c > 1 ? `${n} ×${c}` : n));
  const shown = names.slice(0, max);
  const rest = [...counts.values()].slice(max).reduce((a, c) => a + c, 0);
  if (rest) shown.push(`${rest} more`);
  return shown.join(' · ');
}

/** The day's lessons as one short line, e.g. "School 08:30–12:00: HPL, MET". */
function schoolLine(state: PlannerState, date: ISODate): string | null {
  const es = entriesOn(state, date).filter(isLesson);
  if (!es.length) return null;
  const starts = es
    .map((e) => e.start)
    .filter(Boolean)
    .sort() as string[];
  const ends = es
    .map((e) => e.end)
    .filter(Boolean)
    .sort() as string[];
  const subjects = [...new Set(es.map((e) => (e.subject ? (SUBJECT[e.subject]?.short ?? e.subject) : null)).filter(Boolean))];
  const time = starts.length && ends.length ? ` ${starts[0]}–${ends[ends.length - 1]}` : '';
  return `School${time}${subjects.length ? `: ${subjects.join(', ')}` : ''}.`;
}

export function reminderFor(state: PlannerState, date: ISODate): Reminder | null {
  const s = dayStatus(state, date);
  if (!s || !s.open.length) return null;
  const n = s.open.length;
  const minutes = s.open.reduce((a, t) => a + t.minutes, 0);
  const title = s.done
    ? `${n} of ${n + s.done} sets still open today`
    : `Today: ${n} ${n === 1 ? 'set' : 'sets'}, about ${fmtMinutes(minutes)}`;
  const body = (s.done ? `About ${fmtMinutes(minutes)} left: ` : '') + setNames(s.open);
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
  const e = nextExam(state, date);
  const d = e ? daysBetween(date, e.date) : Infinity;
  const lines: string[] = [];
  if (n) lines.push(setNames(s.open));
  else if (d > 0) lines.push(s.done ? 'Everything is done already.' : 'A day off from questions.');
  const school = schoolLine(state, date);
  if (school) lines.push(school);
  if (e && d <= PREVIEW_EXAM_DAYS)
    lines.push(
      d <= 0 ? `${e.name} is today. Good luck!` : d === 1 ? `${e.name} is tomorrow.` : `${e.name} in ${d} days (${fmtDate(e.date)}).`,
    );
  return { title, body: lines.join('\n'), url: '#/', tag: `atpl-morning-${date}` };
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

/** The device's own date, hour and minute at `now`. */
export function localTime(now: Date, tz: string): { date: ISODate; hour: number; minute: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour), minute: Number(parts.minute) };
}

/** How late a message may still go out, in minutes, when the job did not run at its hour. */
export const LATE_MINUTES = { morning: 180, remind: 90 };

export interface Due {
  date: ISODate;
  kind: 'morning' | 'remind';
  hour: number;
  /** Keys to remember as sent: this one, and a reminder at the same hour as the preview. */
  keys: string[];
}

/**
 * What a device should get now, given what was already sent (keys of `sentKey`). The job runs every few
 * minutes but GitHub may start it late or skip runs: so a message is due from its hour until it is sent,
 * for a while (LATE_MINUTES); of the reminder hours only the latest one passed counts.
 */
export function dueNow(d: Pick<PushDevice, 'id' | 'hours' | 'morning' | 'tz'>, now: Date, sent: Set<string>): Due | null {
  let t: ReturnType<typeof localTime>;
  try {
    t = localTime(now, d.tz);
  } catch {
    return null; // an unknown time zone
  }
  const mins = t.hour * 60 + t.minute;
  const key = (kind: Due['kind'], hour: number) => sentKey(d.id, t.date, kind, hour);
  if (
    d.morning !== undefined &&
    mins >= d.morning * 60 &&
    mins < d.morning * 60 + LATE_MINUTES.morning &&
    !sent.has(key('morning', d.morning))
  )
    return { date: t.date, kind: 'morning', hour: d.morning, keys: [key('morning', d.morning), key('remind', d.morning)] };
  const last = Math.max(-1, ...d.hours.filter((h) => h * 60 <= mins));
  if (last < 0 || mins >= last * 60 + LATE_MINUTES.remind || sent.has(key('remind', last))) return null;
  return { date: t.date, kind: 'remind', hour: last, keys: [key('remind', last)] };
}

export const sentKey = (device: string, date: ISODate, kind: Due['kind'], hour: number) => `${device}|${date}|${kind}|${hour}`;

/** Keys of the last days only, so the record stays small. */
export function recentKeys(sent: Iterable<string>, today: ISODate, days = 3): string[] {
  const from = new Date(Date.parse(today) - days * 864e5).toISOString().slice(0, 10);
  return [...sent].filter((k) => (k.split('|')[1] ?? '') >= from);
}
