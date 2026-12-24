/**
 * The assistant's web address: takes a question from the planner, checks who asks and how much is left today,
 * and lets a model answer from the guide. Keeps no questions and no answers.
 */
import { answer, estimate, type Ai } from './models';
import { parseAsk, type AskError, type AskResponse } from './protocol';
import { summaryPrompt, systemPrompt } from './prompt';

const ORIGINS = ['https://atpl-planner.web.app', 'https://jannisbotte.github.io'];
const STATUS: Record<AskError, number> = { signin: 401, yourLimit: 429, fullLimit: 429, badRequest: 400, busy: 503 };

export type Booked = { left: number; save: boolean; date: string } | { error: 'yourLimit' | 'fullLimit' };

export interface Deps {
  ai: Ai;
  verify(token: string): Promise<string | null>;
  book(uid: string, estimate: number): Promise<Booked>;
  settle(date: string, estimate: number, real: number): Promise<void>;
  log?(s: string): void;
}

export async function handleAsk(req: Request, d: Deps): Promise<Response> {
  const origin = req.headers.get('origin') ?? '';
  const known = ORIGINS.includes(origin);
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cache-control': 'no-store', vary: 'Origin' };
  if (known) headers['access-control-allow-origin'] = origin;
  const reply = (r: AskResponse) => new Response(JSON.stringify(r), { status: 'error' in r ? STATUS[r.error] : 200, headers });

  if (new URL(req.url).pathname !== '/ask' || !known) return new Response('Not found', { status: 404 });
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
    const uid = await d.verify((req.headers.get('authorization') ?? '').replace(/^Bearer /, ''));
    if (!uid) return reply({ error: 'signin' });
    const raw = await req.text();
    const ask = raw.length <= 60_000 ? parseAsk(safeJson(raw)) : null;
    if (!ask) return reply({ error: 'badRequest' });
    const system = ask.summary ? summaryPrompt(ask.study!) : systemPrompt(ask.study);
    const est = estimate(system.length + ask.turns.reduce((a, t) => a + t.text.length, 0));
    const booked = await d.book(uid, est);
    if ('error' in booked) return reply(booked);
    const a = await answer(d.ai, system, ask.turns, { save: booked.save, log: d.log });
    // without an answer the estimate stays booked: some of it may have been used
    if (!a) return reply({ error: 'busy' });
    await d.settle(booked.date, est, a.neurons);
    return reply({ answer: a.text, left: booked.left });
  } catch (e) {
    d.log?.(`assistant: ${e instanceof Error ? e.message.slice(0, 160) : 'failed'}`);
    return reply({ error: 'busy' });
  }
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
