/**
 * Sync with the signed-in user's account: the same rounds as the gist sync (read, merge, write back only
 * what is new), against one document per user. Knows nothing of Firebase: the store is passed in.
 */
import { defaultState } from '../domain/defaults';
import type { PlannerState } from '../domain/types';
import { packState, unpackState, type CloudDoc } from './cloudData';
import { mergeStates, sameData } from './merge';

const KEY = 'atplPlanner.account';

/** This browser's link to an account. No password or token: the SDK keeps the sign-in itself. */
export interface AccountConfig {
  uid: string;
  email?: string;
  /** When this device last synced (ISO), the state it then had, and the account copy it last saw. */
  syncedAt?: string;
  syncedUpdatedAt?: string;
  seenWrittenAt?: string;
}

export const loadAccount = (): AccountConfig | null => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return v && typeof v.uid === 'string' ? v : null;
  } catch {
    return null;
  }
};
export const saveAccount = (c: AccountConfig | null) => (c ? localStorage.setItem(KEY, JSON.stringify(c)) : localStorage.removeItem(KEY));

/** The user who last used this browser's data, kept after sign-out so a different account does not take it over. */
const OWNER = 'atplPlanner.owner';
export const dataOwner = () => localStorage.getItem(OWNER);
export const setDataOwner = (uid: string | null) => (uid ? localStorage.setItem(OWNER, uid) : localStorage.removeItem(OWNER));

export interface CloudStore {
  read(): Promise<CloudDoc | null>;
  /** Writes the copy only if the account still holds the one written at `seen` (none: no copy yet); false when another device was faster. */
  write(doc: CloudDoc, seen: string | undefined): Promise<boolean>;
}

/** Rounds tried when another device writes in between; then the next sync goes on. */
const TRIES = 4;

export interface AccountRound {
  cfg: AccountConfig;
  /** The state to use on this device, or null when it stays as it is. */
  state: PlannerState | null;
  pushed: boolean;
}

/**
 * One round. `adopt`: this browser's data belongs to someone else (another account used it last), so the
 * account's copy replaces it instead of being merged with it. When another device writes between reading and writing,
 * the round starts over with its copy, so neither overwrites the other.
 */
export async function accountRound(
  cfgIn: AccountConfig,
  store: CloudStore,
  current: () => PlannerState,
  adopt = false,
): Promise<AccountRound> {
  for (let left = TRIES; ; left--) {
    const doc = await store.read();
    const now = new Date().toISOString();
    const local = current();
    if (!adopt && doc && doc.writtenAt === cfgIn.seenWrittenAt && local.updatedAt === cfgIn.syncedUpdatedAt)
      return { cfg: { ...cfgIn, syncedAt: now }, state: null, pushed: false };

    const remote = doc ? await unpackState(doc) : null;
    const base = adopt ? (remote ?? defaultState()) : local;
    const merged = remote && !adopt ? mergeStates(local, remote) : base;
    let seen = doc?.writtenAt;
    let pushed = false;
    if (!remote || !sameData(merged, remote)) {
      const out = await packState(merged);
      if (!(await store.write(out, seen))) {
        if (left > 1) continue;
        throw new Error('Another device is syncing at the same time: it goes on in a few minutes.');
      }
      seen = out.writtenAt;
      pushed = true;
    }
    return {
      cfg: { ...cfgIn, syncedAt: now, syncedUpdatedAt: merged.updatedAt, seenWrittenAt: seen },
      state: sameData(local, merged) ? null : merged,
      pushed,
    };
  }
}
