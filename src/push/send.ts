/**
 * The scheduled reminder job (.github/workflows/remind.yml), built for Node by `npm run build:remind`.
 * Each hour it reads the planner's gists, and for each device whose reminder hour it is, sends today's
 * open sets, if any. It logs counts and device names only, as the job's log is public.
 *
 * Environment: PLANNER_GISTS (gist ids, comma or space separated), REMIND_TEST ("true": send a test to
 * every device now), REMIND_SENT (where it remembers what it sent, kept between runs by the job's cache);
 * GIST_API and GIST_GIT only in tests (src/push/gist.ts).
 */
import { importState } from '../import/jsonBackup';
import { readGist } from './gist';
import { PUSH_FILE, parsePushFile, scheduleOf } from './pushFile';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dueNow, localTime, morningPreview, recentKeys, reminderFor, testReminder } from './reminder';
import { pushRequest } from './webpush';

declare const process: { env: Record<string, string | undefined>; exitCode?: number };

const STATE_FILE = 'atpl-planner.json';
/** Who sends, for the push services (RFC 8292 asks for a contact: the planner's own site). */
const SUBJECT = 'https://jannisbotte.github.io/ATPL-Planner/';
/** A reminder that cannot be delivered within two hours is dropped. */
const TTL = 2 * 3600;

async function main() {
  const ids = (process.env.PLANNER_GISTS ?? '').split(/[\s,]+/).filter(Boolean);
  const test = process.env.REMIND_TEST === 'true';
  if (!ids.length) {
    console.log('No gists set (secret PLANNER_GISTS): nothing to do.');
    return;
  }
  const now = new Date();
  const sentFile = process.env.REMIND_SENT || '.remind/sent.json';
  let record = new Set<string>();
  try {
    record = new Set(JSON.parse(readFileSync(sentFile, 'utf8')) as string[]);
  } catch {
    console.log('No record of earlier messages: starting one.');
  }
  let sent = 0;
  let failed = 0;
  for (const [i, id] of ids.entries()) {
    const name = `planner ${i + 1}`;
    try {
      const files = await readGist(id, (s) => console.log(`${name}: ${s}.`));
      const push = parsePushFile(files[PUSH_FILE] ?? null);
      const stateText = files[STATE_FILE] ?? null;
      if (!push) {
        console.log(`${name}: reminders were never turned on: Setup › Reminders › Turn on reminders here, on each device.`);
        continue;
      }
      if (!push.devices.length) {
        console.log(`${name}: no device has reminders on.`);
        continue;
      }
      if (!stateText) {
        console.log(`${name}: no plan in the gist yet: sync once.`);
        continue;
      }
      const state = importState(stateText);
      for (const d of push.devices) {
        const due = test ? null : dueNow(scheduleOf(push, d), now, record);
        const date = test ? localTime(now, d.tz).date : due?.date;
        if (!date) continue;
        const msg = test ? testReminder(state, date) : due!.kind === 'morning' ? morningPreview(state, date) : reminderFor(state, date);
        // done once sent, or with nothing to send; a push service error leaves it for the next run
        const done = () => due?.keys.forEach((k) => record.add(k));
        if (!msg) {
          done();
          console.log(`${name}, ${d.label}: nothing open, no reminder.`);
          continue;
        }
        const { url, init } = await pushRequest(d, JSON.stringify(msg), push.vapid, SUBJECT, TTL);
        const r = await fetch(url, init);
        if (r.ok) {
          done();
          sent++;
          console.log(`${name}, ${d.label}: sent.`);
        } else if (r.status === 404 || r.status === 410) {
          done();
          console.log(`${name}, ${d.label}: the browser ended its subscription; turn reminders on again on that device.`);
        } else {
          failed++;
          console.log(`${name}, ${d.label}: the push service answered ${r.status}.`);
        }
      }
    } catch (e) {
      failed++;
      console.log(`${name}: ${e instanceof Error ? e.message : 'failed'}.`);
    }
  }
  try {
    mkdirSync(sentFile.replace(/\/[^/]*$/, '') || '.', { recursive: true });
    writeFileSync(sentFile, JSON.stringify(recentKeys(record, localTime(now, 'UTC').date)));
  } catch (e) {
    console.log(`Could not keep the record of messages: ${e instanceof Error ? e.message : e}.`);
  }
  console.log(`${sent} sent, ${failed} failed.`);
  if (failed) process.exitCode = 1;
}

await main();
