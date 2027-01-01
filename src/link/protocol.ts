/**
 * Several devices as one: a planner on one iPad, ATPLQ on another, or the other way round. Every planner and every ATPLQ
 * page of an account talks to the same small box at the planner's own service (src/push/worker.ts, POST /link): a planner
 * leaves a prepared set for the device where ATPLQ is open, ATPLQ leaves finished tests and the counts per question.
 *
 * A planner is known by its sign-in. An ATPLQ page has a key of its own, which can do only what `BankCall` says: it never
 * sees the plan, scores or anything else in the account, and stops working when you switch this off.
 */
import type { SyncPayload } from '../shared/schema';
import type { Ladder, MarkNames, SortNames } from '../shared/ladder';

/** Between the planner's page and the extension or Safari script on the same device: its key, or null to forget it. */
export const LINK_TYPE = 'atpl-planner/link';
/** Extension and script versions from this one on can be linked. */
export const LINK_SINCE = '0.9.9';

/** "L1~account~device~secret" */
export const KEY = /^L1~([\w-]{1,128})~([a-z0-9]{8})~([a-f0-9]{64})$/;

export interface LinkConfig {
  names: MarkNames;
  auto: boolean;
  /** Where wrong calculations and charts go; missing: nowhere. */
  sort?: SortNames;
  /** When the planner's data with these settings was last changed: the newer one stays. */
  at: string;
}

interface Call {
  /** The version of the counts per question this side has; without it none are asked for. */
  lv?: number;
  /** Counts the box does not have yet. */
  questions?: Ladder;
}
export interface PlannerCall extends Call {
  as: 'planner';
  /** The results with this number are taken: the box may forget them. */
  ack?: number;
  /** A prepared set (shared/prepareCode.ts) for a device. */
  send?: { to: string; id: string; set: string };
  /** How the set with this id fares. */
  ask?: string;
  config?: LinkConfig;
  /** A key for the ATPLQ pages of this device. */
  add?: string;
  drop?: string;
  /** Ends it for all devices and empties the box. */
  off?: boolean;
}
export interface BankCall extends Call {
  as: 'bank';
  /** ATPLQ is open and free, in a running test, or this is another page (FreeTAS). */
  state: 'ready' | 'test' | 'other';
  /** Seconds since you last touched the page. */
  idle: number;
  took?: string;
  results?: SyncPayload[];
  /** The page is no longer in front. */
  bye?: boolean;
}

export interface Screen {
  id: string;
  name: string;
  state: 'ready' | 'test';
}
interface Reply {
  /** Milliseconds until the next look. */
  wait: number;
  lv: number;
  /** All counts, when the version asked with is not the box's. */
  questions?: Ladder;
  config?: LinkConfig;
}
export interface PlannerReply extends Reply {
  devices: { id: string; name: string }[];
  /** Devices with ATPLQ in front right now, the one touched last first. */
  screens: Screen[];
  results?: { rev: number; payloads: SyncPayload[] };
  set?: 'waiting' | 'taken' | 'gone';
  key?: string;
}
export interface BankReply extends Reply {
  set?: { id: string; set: string };
}
