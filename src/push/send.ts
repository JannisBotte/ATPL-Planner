/**
 * The reminder job on GitHub (.github/workflows/remind.yml), built for Node by `npm run build:remind`. GitHub starts it
 * only a few times a day, so the reminders on time come from the Cloudflare Worker (src/push/worker.ts).
 * It reads every account's reminder settings and plan (Firestore, src/push/firestore.ts) and, from before accounts,
 * the planner's gists; for each device whose reminder hour it is, it sends today's open sets, if any. It logs
 * counts and device names only, as the job's log is public.
 *
 * Environment: FIREBASE_SERVICE_ACCOUNT (the Firebase project's service account key, JSON), PLANNER_GISTS
 * (gist ids, comma or space separated; optional, from before accounts), REMIND_TEST ("true": send a test to
 * every device now), REMIND_SENT (where it remembers what it sent, kept between runs by the job's cache);
 * GIST_API and GIST_GIT only in tests (src/push/gist.ts).
 */
import { importState } from '../import/jsonBackup';
import { unpackState } from '../sync/cloudData';
import { accessToken, accessWith, emulatorAccess, parseServiceAccount, readPlanner, readPushSettings } from './firestore';
import { readGist } from './gist';
import { PUSH_FILE, parsePushFile } from './pushFile';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { localTime, recentKeys } from './reminder';
import { remind, type Source } from './run';

declare const process: { env: Record<string, string | undefined>; exitCode?: number };

const STATE_FILE = 'atpl-planner.json';
async function main() {
  const ids = (process.env.PLANNER_GISTS ?? '').split(/[\s,]+/).filter(Boolean);
  const test = process.env.REMIND_TEST === 'true';
  const sa = parseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT);
  const sources: Source[] = [];
  // accounts first: a device that moved from a gist to an account is reminded from its account only
  const accountEndpoints = new Set<string>();
  const emulator = process.env.FIRESTORE_EMULATOR_HOST;
  if (sa || emulator) {
    const at = emulator ? emulatorAccess(emulator, process.env.FIREBASE_PROJECT ?? '') : accessWith(sa!, await accessToken(sa!));
    const accounts = await readPushSettings(at);
    console.log(`${accounts.length} account${accounts.length === 1 ? '' : 's'} with reminders.`);
    for (const [i, a] of accounts.entries()) {
      const push = parsePushFile(a.text);
      for (const d of push?.devices ?? []) accountEndpoints.add(d.endpoint);
      sources.push({
        name: `account ${i + 1}`,
        load: async () => ({ push, state: async () => unpackState(await readPlanner(at, a.uid)) }),
      });
    }
  } else console.log('No service account key (secret FIREBASE_SERVICE_ACCOUNT): accounts are not read.');
  for (const [i, id] of ids.entries()) {
    const name = `planner ${i + 1}`;
    sources.push({
      name,
      load: async () => {
        const files = await readGist(id, (s) => console.log(`${name}: ${s}.`));
        const push = parsePushFile(files[PUSH_FILE] ?? null);
        const text = files[STATE_FILE] ?? null;
        const devices = push?.devices.filter((d) => !accountEndpoints.has(d.endpoint)) ?? [];
        if (push && devices.length < push.devices.length) console.log(`${name}: devices that moved to an account are reminded from there.`);
        return { push: push && { ...push, devices }, state: async () => (text ? importState(text) : null) };
      },
    });
  }
  if (!sources.length) {
    console.log('Nothing to remind: no accounts with reminders and no gists.');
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
  const { sent, failed } = await remind(sources, { now, record, test, log: console.log });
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
