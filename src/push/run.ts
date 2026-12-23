/**
 * Sends what is due now to each planner's devices: shared by the reminder service (src/push/worker.ts) and
 * the GitHub job (src/push/send.ts). A plan is loaded only when one of its devices is due.
 */
import type { ISODate, PlannerState } from '../domain/types';
import { scheduleOf, type PushDevice, type PushFile } from './pushFile';
import { dueNow, localTime, morningPreview, reminderFor, testDue, testReminder, type Due } from './reminder';
import { pushRequest } from './webpush';

/** Who sends, for the push services (RFC 8292 asks for a contact: the planner's own site). */
const SUBJECT = 'https://jannisbotte.github.io/ATPL-Planner/';
/** A reminder that cannot be delivered within two hours is dropped. */
const TTL = 2 * 3600;

/** One planner to remind: its reminder settings, and its plan (null when none is stored). */
export interface Source {
  name: string;
  load: () => Promise<{ push: PushFile | null; state: () => Promise<PlannerState | null> }>;
}

export interface RunOptions {
  now: Date;
  /** Keys of the messages already sent (reminder.ts, sentKey); new ones are added. */
  record: Set<string>;
  /** Send a test to every device now. */
  test?: boolean;
  /** Gets counts and device names only, never a user id or data. */
  log: (line: string) => void;
  /** Called after each message settled, to keep the record at once. */
  keep?: () => void | Promise<void>;
}

export async function remind(sources: Source[], { now, record, test, log, keep }: RunOptions): Promise<{ sent: number; failed: number }> {
  let sent = 0;
  let failed = 0;
  for (const { name, load } of sources) {
    try {
      const { push, state: loadState } = await load();
      if (!push) {
        log(`${name}: reminders were never turned on: Setup › Reminders › Turn on reminders here, on each device.`);
        continue;
      }
      if (!push.devices.length) {
        log(`${name}: no device has reminders on.`);
        continue;
      }
      const todo = push.devices.flatMap((d): { d: PushDevice; due: Due | null; date: ISODate; keys: string[] }[] => {
        if (test) return [{ d, due: null, date: localTime(now, d.tz).date, keys: [] }];
        const asked = testDue(d.id, push.testAt, now, record);
        const due = dueNow(scheduleOf(push, d), now, record);
        return [
          ...(asked ? [{ d, due: null, date: localTime(now, d.tz).date, keys: [asked] }] : []),
          ...(due ? [{ d, due, date: due.date, keys: due.keys }] : []),
        ];
      });
      if (!todo.length) continue;
      const state = await loadState();
      if (!state) {
        log(`${name}: no plan stored yet: sync once.`);
        continue;
      }
      for (const { d, due, date, keys } of todo) {
        // one device's trouble does not keep the others from their message
        try {
          const msg = !due ? testReminder(state, date) : due.kind === 'morning' ? morningPreview(state, date) : reminderFor(state, date);
          // done once sent, or with nothing to send; a push service error leaves it for the next run
          const done = async () => {
            keys.forEach((k) => record.add(k));
            await keep?.();
          };
          if (!msg) {
            await done();
            log(`${name}, ${d.label}: nothing open, no reminder.`);
            continue;
          }
          const { url, init } = await pushRequest(d, JSON.stringify(msg), push.vapid, SUBJECT, TTL);
          const r = await fetch(url, init);
          if (r.ok) {
            await done();
            sent++;
            log(`${name}, ${d.label}: ${due ? '' : 'test '}sent.`);
          } else if (r.status === 404 || r.status === 410) {
            await done();
            log(`${name}, ${d.label}: the browser ended its subscription; turn reminders on again on that device.`);
          } else {
            failed++;
            log(`${name}, ${d.label}: the push service answered ${r.status}.`);
          }
        } catch (e) {
          failed++;
          log(`${name}, ${d.label}: ${e instanceof Error ? e.message : 'failed'}.`);
        }
      }
    } catch (e) {
      failed++;
      log(`${name}: ${e instanceof Error ? e.message : 'failed'}.`);
    }
  }
  return { sent, failed };
}
