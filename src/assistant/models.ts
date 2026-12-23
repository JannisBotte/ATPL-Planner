/**
 * The open models on Cloudflare Workers AI, best first. Which ones the free plan may use changes now and then
 * (a model can be withdrawn or need the paid plan), so the next one steps in when one does not answer.
 */
import type { Turn } from './protocol';

export interface Ai {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

interface Model {
  id: string;
  /** Neurons per million tokens in and out (Cloudflare's pricing page, December 2026). */
  rate: [number, number];
  /** OpenAI's models take `instructions` and `input`; the others `messages`. */
  responses?: boolean;
}

export const MODELS: Model[] = [
  { id: '@cf/openai/gpt-oss-120b', rate: [31_818, 68_182], responses: true },
  { id: '@cf/mistralai/mistral-small-3.1-24b-instruct', rate: [31_876, 50_488] },
  { id: '@cf/openai/gpt-oss-20b', rate: [18_182, 27_273], responses: true },
  { id: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', rate: [26_668, 204_805] },
];

/** Includes the short reasoning of OpenAI's models. */
const MAX_OUT = 1200;
/** Characters per token, on the careful side. */
const tokens = (chars: number) => Math.ceil(chars / 3.5);
const cost = (m: Model, tin: number, tout: number) => Math.ceil((tin * m.rate[0] + tout * m.rate[1]) / 1e6);

/** The most one question can take, whichever model answers. */
export const estimate = (chars: number) => Math.max(...MODELS.map((m) => cost(m, tokens(chars), MAX_OUT)));

/** The text of an answer, in either of the two forms. Reasoning is left out. */
export function textOf(r: unknown): string {
  const o = r as {
    response?: unknown;
    output_text?: unknown;
    output?: { type?: string; content?: { type?: string; text?: string }[] }[];
    choices?: { message?: { content?: unknown } }[];
  } | null;
  const parts = o?.output?.filter((x) => x.type === 'message').flatMap((x) => x.content ?? []) ?? [];
  const text = [parts.map((p) => p.text ?? '').join(''), o?.output_text, o?.response, o?.choices?.[0]?.message?.content].find(
    (x): x is string => typeof x === 'string' && !!x.trim(),
  );
  return (text ?? '').trim();
}

export async function answer(
  ai: Ai,
  system: string,
  turns: Turn[],
  { save = false, log = () => {} }: { save?: boolean; log?: (s: string) => void } = {},
): Promise<{ text: string; neurons: number } | null> {
  const chat = turns.map((t) => ({ role: t.role, content: t.text }));
  const chars = system.length + turns.reduce((a, t) => a + t.text.length, 0);
  const order = save ? [...MODELS].sort((a, b) => a.rate[0] - b.rate[0]) : MODELS;
  let neurons = 0;
  for (const m of order) {
    try {
      const r = await ai.run(
        m.id,
        m.responses
          ? { instructions: system, input: chat, reasoning: { effort: 'low' }, max_output_tokens: MAX_OUT }
          : { messages: [{ role: 'system', content: system }, ...chat], max_tokens: MAX_OUT, temperature: 0.2 },
      );
      const u = (r as { usage?: Record<string, number | undefined> } | null)?.usage ?? {};
      const tin = u.prompt_tokens ?? u.input_tokens ?? tokens(chars);
      const tout = u.completion_tokens ?? u.output_tokens ?? MAX_OUT;
      neurons += cost(m, tin, tout);
      const text = textOf(r);
      if (text) return { text, neurons };
      log(`${m.id}: empty answer`);
    } catch (e) {
      // the error only, never the question
      log(`${m.id}: ${e instanceof Error ? e.message.slice(0, 160) : 'failed'}`);
    }
  }
  return null;
}
