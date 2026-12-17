/**
 * The scheduled reminder job (.github/workflows/remind.yml), built for Node by `npm run build:remind`.
 * Each hour it reads the planner's gists, and for each device whose reminder hour it is, sends today's
 * open sets, if any. It logs counts and device names only, as the job's log is public.
 *
 * Environment: PLANNER_GISTS (gist ids, comma or space separated), REMIND_TEST ("true": send a test to
 * every device now), GITHUB_TOKEN (optional, for a higher rate limit when reading the gists); GIST_API only in tests.
 */
import { importState } from '../import/jsonBackup';
import { PUSH_FILE, parsePushFile } from './pushFile';
import { dueOn, localTime, reminderFor, testReminder } from './reminder';
import { pushRequest } from './webpush';

declare const process: { env: Record<string, string | undefined>; exitCode?: number };

const STATE_FILE = 'atpl-planner.json';
/** Who sends, for the push services (RFC 8292 asks for a contact: the planner's own site). */
const SUBJECT = 'https://jannisbotte.github.io/ATPL-Planner/';
/** A reminder that cannot be delivered within two hours is dropped. */
const TTL = 2 * 3600;

interface GistFile {
  content?: string;
  truncated?: boolean;
  raw_url?: string;
}

async function readGist(id: string, token?: string): Promise<Record<string, GistFile>> {
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json', 'User-Agent': 'atpl-planner-reminders' };
  const url = `${process.env.GIST_API ?? 'https://api.github.com/gists'}/${encodeURIComponent(id)}`;
  let r = await fetch(url, { headers });
  if ((r.status === 403 || r.status === 429) && token)
    r = await fetch(url, {
      headers: { ...headers, Authorization: `Bearer ${token}` },
    });
  if (!r.ok) throw new Error(`GitHub answered ${r.status} for a gist`);
  return (await r.json()).files ?? {};
}

async function text(f: GistFile | undefined): Promise<string | null> {
  if (!f) return null;
  if (f.truncated && f.raw_url) return (await fetch(f.raw_url)).text();
  return f.content ?? null;
}

async function main() {
  const ids = (process.env.PLANNER_GISTS ?? '').split(/[\s,]+/).filter(Boolean);
  const test = process.env.REMIND_TEST === 'true';
  if (!ids.length) {
    console.log('No gists set (secret PLANNER_GISTS): nothing to do.');
    return;
  }
  const now = new Date();
  let sent = 0;
  let failed = 0;
  for (const [i, id] of ids.entries()) {
    const name = `planner ${i + 1}`;
    try {
      const files = await readGist(id, process.env.GITHUB_TOKEN);
      const push = parsePushFile(await text(files[PUSH_FILE]));
      const stateText = await text(files[STATE_FILE]);
      if (!push || !push.devices.length || !stateText) {
        console.log(`${name}: no devices with reminders.`);
        continue;
      }
      const state = importState(stateText);
      for (const d of push.devices) {
        const date = test ? localTime(now, d.tz).date : dueOn(d, now);
        if (!date) continue;
        const msg = test ? testReminder(state, date) : reminderFor(state, date);
        if (!msg) {
          console.log(`${name}, ${d.label}: nothing open, no reminder.`);
          continue;
        }
        const { url, init } = await pushRequest(d, JSON.stringify(msg), push.vapid, SUBJECT, TTL);
        const r = await fetch(url, init);
        if (r.ok) {
          sent++;
          console.log(`${name}, ${d.label}: sent.`);
        } else if (r.status === 404 || r.status === 410) {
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
  console.log(`${sent} sent, ${failed} failed.`);
  if (failed) process.exitCode = 1;
}

await main();
