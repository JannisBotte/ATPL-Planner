/** Sends a question to the assistant, signed in as the current user. */
import { ASSISTANT_URL } from './address';
import { recentTurns, type AskError, type AskResponse, type Turn } from './protocol';

export const ERROR_TEXT: Record<AskError | 'offline', string> = {
  signin: 'Your sign-in was not accepted. Sign out and in again, then ask once more.',
  yourLimit: 'You have used today’s questions. They start again at midnight UTC. The Guide has the same answers.',
  fullLimit: 'The free amount for all users is used up for today. It starts again at midnight UTC. The Guide has the same answers.',
  badRequest: 'That question could not be sent. Try a shorter one.',
  busy: 'The assistant did not answer. Try again in a minute.',
  offline: 'The assistant could not be reached. Check your connection and try again.',
};

export async function askAssistant(turns: Turn[], study?: string, summary?: true): Promise<AskResponse | { error: 'offline' }> {
  try {
    const { signedInUser } = await import('../sync/firebase');
    const user = await signedInUser();
    if (!user) return { error: 'signin' };
    const res = await fetch(`${ASSISTANT_URL}/ask`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${await user.getIdToken()}` },
      body: JSON.stringify({ turns: recentTurns(turns), study, summary }),
      signal: AbortSignal.timeout(60_000),
    });
    const r = (await res.json()) as AskResponse;
    if ('answer' in r && typeof r.answer === 'string') return r;
    return { error: 'error' in r && r.error in ERROR_TEXT ? r.error : 'busy' };
  } catch {
    return { error: 'offline' };
  }
}
