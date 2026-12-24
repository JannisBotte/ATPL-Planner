/** What the planner and its assistant (src/assistant/service.ts, on Cloudflare) say to each other. */

export interface Turn {
  role: 'user' | 'assistant';
  text: string;
}

export interface AskRequest {
  /** The conversation so far, the new question last. */
  turns: Turn[];
  /** A short summary of the plan and the scores (src/assistant/context.ts), when the user lets the assistant see it. */
  study?: string;
  /** The figures are a debrief to write out in a few sentences (the card on Today), not a question. */
  summary?: true;
}

export type AskError = 'signin' | 'yourLimit' | 'fullLimit' | 'badRequest' | 'busy';
export type AskResponse = { answer: string; left: number } | { error: AskError };

export const MAX_QUESTION = 600;
export const MAX_STUDY = 5000;
/** Earlier turns sent along, so a follow-up question makes sense. */
export const MAX_TURNS = 7;
const MAX_ANSWER = 4000;

/** Checks a request from outside: right shape, and small enough. */
export function parseAsk(v: unknown): AskRequest | null {
  const r = v as Partial<AskRequest> | null;
  if (!r || typeof r !== 'object' || !Array.isArray(r.turns) || !r.turns.length || r.turns.length > MAX_TURNS) return null;
  const ok = r.turns.every(
    (t) =>
      !!t &&
      (t.role === 'user' || t.role === 'assistant') &&
      typeof t.text === 'string' &&
      !!t.text.trim() &&
      t.text.length <= (t.role === 'user' ? MAX_QUESTION : MAX_ANSWER),
  );
  if (!ok || r.turns[0].role !== 'user' || r.turns[r.turns.length - 1].role !== 'user') return null;
  if (r.study !== undefined && (typeof r.study !== 'string' || r.study.length > MAX_STUDY)) return null;
  if (r.summary !== undefined && (r.summary !== true || !r.study || r.turns.length > 1)) return null;
  return {
    turns: r.turns.map((t) => ({ role: t.role, text: t.text })),
    study: r.study,
    ...(r.summary ? { summary: true as const } : {}),
  };
}

/** The turns to send: the last ones, starting with a question, long answers cut. */
export function recentTurns(all: Turn[]): Turn[] {
  let t = all.slice(-MAX_TURNS);
  while (t.length && t[0].role !== 'user') t = t.slice(1);
  return t.map((x) => (x.role === 'assistant' ? { ...x, text: x.text.slice(0, MAX_ANSWER) } : x));
}
