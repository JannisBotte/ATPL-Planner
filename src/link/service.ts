/** The box's web address (POST /link): checks who asks, then lets the account's box answer (box.ts). */
import { KEY, type BankCall, type BankReply, type LinkConfig, type PlannerCall, type PlannerReply } from './protocol';

/** Pages that may ask as a planner, with a sign-in; ATPLQ and FreeTAS pages ask with their key alone. */
const ORIGINS = ['https://atpl-planner.web.app', 'https://jannisbotte.github.io'];
const MAX = 1_000_000;

export interface LinkDeps {
  /** The user of a sign-in token, or null. */
  verify(token: string): Promise<string | null>;
  planner(uid: string, c: PlannerCall, made?: { id: string; hash: string }): Promise<PlannerReply>;
  bank(uid: string, c: BankCall, who: { id: string; hash: string }): Promise<BankReply | null>;
  log?(s: string): void;
}

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
const random = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)));
export const hashOf = async (secret: string) =>
  hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))));

export async function handleLink(req: Request, d: LinkDeps): Promise<Response> {
  // no cookies are used, so any page may ask; without a sign-in or a key there is no answer
  const headers = { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' };
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === 'OPTIONS')
    return new Response(null, {
      status: 204,
      headers: {
        ...headers,
        'access-control-allow-methods': 'POST',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-max-age': '86400',
      },
    });
  if (req.method !== 'POST') return new Response('Not found', { status: 404 });
  try {
    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer /, '');
    const raw = await req.text();
    const body = raw.length <= MAX ? safeJson(raw) : null;
    const key = KEY.exec(token);
    if (key) {
      const c = parseBank(body);
      if (!c) return reply(400, { error: 'badRequest' });
      const r = await d.bank(key[1], c, { id: key[2], hash: await hashOf(key[3]) });
      return r ? reply(200, r) : reply(401, { error: 'key' });
    }
    if (!ORIGINS.includes(req.headers.get('origin') ?? '')) return reply(401, { error: 'signin' });
    const uid = await d.verify(token);
    if (!uid) return reply(401, { error: 'signin' });
    const c = parsePlanner(body);
    if (!c) return reply(400, { error: 'badRequest' });
    if (!c.add) return reply(200, await d.planner(uid, c));
    const [id, secret] = [random(4), random(32)];
    const r = await d.planner(uid, c, { id, hash: await hashOf(secret) });
    return reply(200, { ...r, key: `L1~${uid}~${id}~${secret}` });
  } catch (e) {
    d.log?.(`link: ${e instanceof Error ? e.message.slice(0, 160) : 'failed'}`);
    return reply(503, { error: 'busy' });
  }
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

type Raw = Record<string, unknown>;
const raw = (v: unknown): Raw | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : null);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined);
const str = (v: unknown, max: number) => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : undefined);
/** The counts are checked entry by entry in the box (readLadder). */
const shared = (o: Raw) => ({ lv: num(o.lv), questions: (raw(o.questions) ?? undefined) as Record<string, string> | undefined });

function configOf(v: unknown): LinkConfig | undefined {
  const o = raw(v);
  const n = raw(o?.names);
  const at = str(o?.at, 40);
  if (!o || !n || !at) return undefined;
  const s = raw(o.sort);
  return {
    names: { later: str(n.later, 60) ?? null, last: str(n.last, 60) ?? null },
    auto: o.auto === true,
    ...(s ? { sort: { calc: str(s.calc, 60) ?? null, chart: str(s.chart, 60) ?? null } } : {}),
    at,
  };
}

export function parsePlanner(v: unknown): PlannerCall | null {
  const o = raw(v);
  if (o?.as !== 'planner') return null;
  const s = raw(o.send);
  const [to, id, set] = [str(s?.to, 20), str(s?.id, 40), str(s?.set, 20_000)];
  return {
    as: 'planner',
    ...shared(o),
    ack: num(o.ack),
    send: to && id && set ? { to, id, set } : undefined,
    ask: str(o.ask, 40),
    config: configOf(o.config),
    add: str(o.add, 30),
    drop: str(o.drop, 20),
    off: o.off === true,
  };
}

export function parseBank(v: unknown): BankCall | null {
  const o = raw(v);
  if (o?.as !== 'bank' || (o.state !== 'ready' && o.state !== 'test' && o.state !== 'other')) return null;
  return {
    as: 'bank',
    ...shared(o),
    state: o.state,
    idle: num(o.idle) ?? 0,
    took: str(o.took, 40),
    // each one is checked in the box
    results: Array.isArray(o.results) ? o.results.slice(0, 4) : undefined,
    bye: o.bye === true,
  };
}
