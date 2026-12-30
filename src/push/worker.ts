/**
 * The reminder service: a Cloudflare Worker (wrangler.jsonc) that looks every 5 minutes which devices are due
 * and sends them today's open sets. One Durable Object does the work and remembers what was sent, so each
 * message goes out once. Its web address answers the planner's assistant (POST /ask, src/assistant/) and passes sets
 * and results between a user's own devices (POST /link, src/link/); reminders are started by the timer alone.
 *
 * The free plan allows little computing time per run, so a run first reads the small reminder settings only,
 * loads a plan only when a device is due, and keeps its record after every message: a run that is cut off is
 * carried on by the next one.
 *
 * Secret: FIREBASE_SERVICE_ACCOUNT (the Firebase project's service account key, JSON).
 * FIRESTORE_EMULATOR_HOST and FIREBASE_PROJECT only in tests.
 */
import { DurableObject } from 'cloudflare:workers';
import { book, dayOf, settle, type Day } from '../assistant/budget';
import { verifyIdToken } from '../assistant/idToken';
import type { Ai } from '../assistant/models';
import { handleAsk, type Booked } from '../assistant/service';
import { Box, nobody } from '../link/box';
import { handleLink } from '../link/service';
import type { BankCall, PlannerCall } from '../link/protocol';
import { unpackState } from '../sync/cloudData';
import { accessToken, accessWith, emulatorAccess, parseServiceAccount, readPlanner, readPushSettings, type Access } from './firestore';
import { parsePushFile } from './pushFile';
import { localTime, recentKeys } from './reminder';
import { remind } from './run';

interface Env {
  REMINDERS: { getByName(name: string): Pick<Reminders, 'tick' | 'book' | 'settle' | 'planner' | 'bank'> };
  AI: Ai;
  FIREBASE_SERVICE_ACCOUNT?: string;
  FIRESTORE_EMULATOR_HOST?: string;
  FIREBASE_PROJECT?: string;
}

/** Google's tokens last an hour; a new one is made a little earlier. */
const TOKEN_MS = 50 * 60_000;

export class Reminders extends DurableObject<Env> {
  private async access(now: number): Promise<Access | null> {
    if (this.env.FIRESTORE_EMULATOR_HOST) return emulatorAccess(this.env.FIRESTORE_EMULATOR_HOST, this.env.FIREBASE_PROJECT ?? '');
    const sa = parseServiceAccount(this.env.FIREBASE_SERVICE_ACCOUNT);
    if (!sa) return null;
    const kept = await this.ctx.storage.get<{ token: string; until: number; who: string }>('token');
    if (kept && kept.until > now && kept.who === sa.client_email) return accessWith(sa, kept.token);
    const token = await accessToken(sa, now);
    await this.ctx.storage.put('token', { token, until: now + TOKEN_MS, who: sa.client_email });
    return accessWith(sa, token);
  }

  async tick(): Promise<void> {
    const now = new Date();
    const at = await this.access(now.getTime());
    if (!at) return console.log('No service account key yet: add the secret FIREBASE_SERVICE_ACCOUNT.');
    const accounts = await readPushSettings(at);
    const record = new Set((await this.ctx.storage.get<string[]>('sent')) ?? []);
    const { sent, failed } = await remind(
      accounts.map((a, i) => ({
        name: `account ${i + 1}`,
        load: async () => ({ push: parsePushFile(a.text), state: async () => unpackState(await readPlanner(at, a.uid)) }),
      })),
      {
        now,
        record,
        log: console.log,
        keep: () => this.ctx.storage.put('sent', recentKeys(record, localTime(now, 'UTC').date)),
      },
    );
    console.log(`${accounts.length} account${accounts.length === 1 ? '' : 's'} with reminders: ${sent} sent, ${failed} failed.`);
  }

  /** The assistant: takes one question from today's free amount, or says that it is used up. */
  async book(uid: string, estimate: number): Promise<Booked> {
    const r = book(dayOf(await this.ctx.storage.get<Day>('day'), new Date()), uid, estimate);
    if ('error' in r) return r;
    await this.ctx.storage.put('day', r.day);
    return { left: r.left, save: r.save, date: r.day.date };
  }

  private live = nobody();
  /** An account's box for its devices (src/link/), each in an object of its own. */
  async planner(c: PlannerCall, made?: { id: string; hash: string }) {
    return new Box(this.ctx.storage, this.live).planner(c, Date.now(), made);
  }
  async bank(c: BankCall, who: { id: string; hash: string }) {
    return new Box(this.ctx.storage, this.live).bank(c, who, Date.now());
  }

  async settle(date: string, estimate: number, real: number): Promise<void> {
    await this.ctx.storage.put('day', settle(dayOf(await this.ctx.storage.get<Day>('day'), new Date()), date, estimate, real));
  }
}

const PROJECT = 'atpl-planner';

export default {
  fetch(req: Request, env: Env): Promise<Response> {
    if (new URL(req.url).pathname === '/link') {
      const box = (uid: string) => env.REMINDERS.getByName(`link:${uid}`);
      return handleLink(req, {
        verify: (token) => verifyIdToken(token, env.FIREBASE_PROJECT ?? PROJECT),
        planner: (uid, c, made) => box(uid).planner(c, made),
        bank: (uid, c, who) => box(uid).bank(c, who),
        log: console.log,
      });
    }
    // a record of its own, apart from the reminders'
    const day = env.REMINDERS.getByName('assistant');
    return handleAsk(req, {
      ai: env.AI,
      verify: (token) => verifyIdToken(token, env.FIREBASE_PROJECT ?? PROJECT),
      book: (uid, estimate) => day.book(uid, estimate),
      settle: (date, estimate, real) => day.settle(date, estimate, real),
      log: console.log,
    });
  },
  async scheduled(_event: unknown, env: Env): Promise<void> {
    await env.REMINDERS.getByName('reminders').tick();
  },
};
