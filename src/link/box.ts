/** One account's box for its devices (protocol.ts): what the service keeps and answers. No network or Cloudflare in here. */
import { mergeLadders, readLadder, sameLadder, type Ladder } from '../shared/ladder';
import { isSyncPayload, mergePayload, type SyncPayload } from '../shared/schema';
import type { BankCall, BankReply, LinkConfig, PlannerCall, PlannerReply, Screen } from './protocol';

export interface BoxStore {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<unknown>;
}

interface Device {
  id: string;
  name: string;
  /** SHA-256 of its secret: the secret itself is not kept. */
  hash: string;
  /** Last day it was used. */
  seen: string;
}
interface Meta {
  devices: Device[];
  lv: number;
  rev: number;
  config?: LinkConfig;
}
type Sets = Record<string, { id: string; set?: string; at: number }>;

const META = 'link';
const RESULTS = 'link:results';
const LADDER = 'link:ladder';
const SETS = 'link:sets';
const ALL = [META, RESULTS, LADDER, SETS];

const DEVICES = 10;
/** A prepared set not fetched by then is not filled in any more. */
const SET_MS = 10 * 60_000;
const NEAR = 4_000;
const FAR = 8_000;
/** In a test nothing is waited for: results are sent when they come. */
const IN_TEST = 20_000;

/** Who is there right now: only in memory, it comes back with the next look. */
export interface Live {
  screens: Map<string, { state: BankCall['state']; touched: number; until: number }>;
  planner: number;
}
export const nobody = (): Live => ({ screens: new Map(), planner: 0 });

const until = (now: number, wait: number) => now + wait * 2 + 3_000;

export class Box {
  constructor(
    private store: BoxStore,
    private live: Live,
  ) {}

  private async meta(): Promise<Meta> {
    return (await this.store.get<Meta>(META)) ?? { devices: [], lv: 1, rev: 0 };
  }

  /** Takes in counts; gives all of them back when the caller's version is an older one. */
  private async ladder(meta: Meta, c: { lv?: number; questions?: Ladder }): Promise<{ lv: number; questions?: Ladder }> {
    let same = c.lv === meta.lv;
    const news = readLadder(c.questions);
    let all: Ladder | undefined;
    if (Object.keys(news).length) {
      const old = (await this.store.get<Ladder>(LADDER)) ?? {};
      all = mergeLadders(old, news);
      if (!sameLadder(old, all)) {
        meta.lv++;
        await this.store.put(LADDER, all);
        await this.store.put(META, meta);
        // what the caller has now is what the box has, unless an answer counted differently here
        same &&= Object.keys(news).every((id) => !all![id] || all![id] === news[id]);
      }
    }
    if (c.lv === undefined || same) return { lv: meta.lv };
    return { lv: meta.lv, questions: all ?? (await this.store.get<Ladder>(LADDER)) ?? {} };
  }

  async planner(c: PlannerCall, now: number, made?: { id: string; hash: string }): Promise<PlannerReply> {
    if (c.off) {
      for (const k of ALL) await this.store.delete(k);
      this.live.screens.clear();
      return { wait: FAR, lv: 0, devices: [], screens: [] };
    }
    const meta = await this.meta();
    if (c.add && made) {
      const taken = new Set(meta.devices.map((d) => d.name));
      let name = c.add.slice(0, 30);
      for (let n = 2; taken.has(name); n++) name = `${c.add.slice(0, 30)} ${n}`;
      meta.devices.push({ ...made, name, seen: day(now) });
      // the one not used for longest makes room
      while (meta.devices.length > DEVICES)
        meta.devices.splice(meta.devices.indexOf(meta.devices.reduce((a, b) => (b.seen < a.seen ? b : a))), 1);
      await this.store.put(META, meta);
    }
    if (c.drop) {
      meta.devices = meta.devices.filter((d) => d.id !== c.drop);
      this.live.screens.delete(c.drop);
      await this.store.put(META, meta);
    }
    if (c.config && (!meta.config || c.config.at > meta.config.at)) {
      meta.config = c.config;
      await this.store.put(META, meta);
    }
    if (c.ack !== undefined && c.ack === meta.rev) await this.store.delete(RESULTS);
    let sets: Sets | undefined;
    if (c.send && meta.devices.some((d) => d.id === c.send!.to)) {
      sets = (await this.store.get<Sets>(SETS)) ?? {};
      sets[c.send.to] = { id: c.send.id, set: c.send.set, at: now };
      await this.store.put(SETS, sets);
    }
    let set: PlannerReply['set'];
    if (c.ask) {
      sets ??= (await this.store.get<Sets>(SETS)) ?? {};
      const s = Object.values(sets).find((x) => x.id === c.ask);
      set = !s || (s.set && now - s.at > SET_MS) ? 'gone' : s.set ? 'waiting' : 'taken';
    }
    const screens = [...this.live.screens]
      .filter(([, s]) => s.until > now && s.state !== 'other')
      .sort((a, b) => b[1].touched - a[1].touched)
      .flatMap(([id, s]): Screen[] => {
        const d = meta.devices.find((x) => x.id === id);
        return d ? [{ id, name: d.name, state: s.state as Screen['state'] }] : [];
      });
    const results = await this.store.get<Record<string, SyncPayload>>(RESULTS);
    const wait = this.anyone(now) || set === 'waiting' ? NEAR : FAR;
    this.live.planner = until(now, wait);
    return {
      wait,
      ...(await this.ladder(meta, c)),
      config: meta.config,
      devices: meta.devices.map(({ id, name }) => ({ id, name })),
      screens,
      ...(results ? { results: { rev: meta.rev, payloads: Object.values(results) } } : {}),
      ...(set ? { set } : {}),
    };
  }

  private anyone = (now: number) => [...this.live.screens.values()].some((s) => s.until > now);

  /** Null: the key is not (or no longer) one of this account's. */
  async bank(c: BankCall, who: { id: string; hash: string }, now: number): Promise<BankReply | null> {
    const meta = await this.meta();
    const me = meta.devices.find((d) => d.id === who.id && d.hash === who.hash);
    if (!me) return null;
    if (me.seen !== day(now)) {
      me.seen = day(now);
      await this.store.put(META, meta);
    }
    const news = (c.results ?? []).filter(isSyncPayload);
    if (news.length) {
      const kept = (await this.store.get<Record<string, SyncPayload>>(RESULTS)) ?? {};
      for (const p of news) kept[p.source] = mergePayload(kept[p.source], p);
      meta.rev++;
      await this.store.put(RESULTS, kept);
      await this.store.put(META, meta);
    }
    let sets: Sets | undefined;
    if (c.took) {
      sets = (await this.store.get<Sets>(SETS)) ?? {};
      if (sets[me.id]?.id === c.took) {
        sets[me.id] = { id: c.took, at: now };
        await this.store.put(SETS, sets);
      }
    }
    const wait = c.state === 'test' ? IN_TEST : this.live.planner > now ? NEAR : FAR;
    if (c.bye) this.live.screens.delete(me.id);
    else this.live.screens.set(me.id, { state: c.state, touched: now - c.idle * 1000, until: until(now, wait) });
    let set: BankReply['set'];
    if (c.state === 'ready' && !c.bye) {
      sets ??= (await this.store.get<Sets>(SETS)) ?? {};
      const s = sets[me.id];
      if (s?.set && now - s.at <= SET_MS) set = { id: s.id, set: s.set };
    }
    return { wait, ...(await this.ladder(meta, c)), config: meta.config, ...(set ? { set } : {}) };
  }
}

const day = (now: number) => new Date(now).toISOString().slice(0, 10);
