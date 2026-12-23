/**
 * Keeps the assistant free: Cloudflare gives 10,000 "neurons" a day, and this stops well before that,
 * whatever plan the Cloudflare account is on. Each user also has a number of questions a day. Pure.
 */
export const FREE_NEURONS = 10_000;
/** Kept below the free amount, because a request is counted by estimate first. */
export const DAY_NEURONS = 8_000;
export const PER_USER = 15;
/** From here on a smaller model answers first, so the rest of the day goes further. */
export const SAVE_FROM = 4_000;

export interface Day {
  /** UTC date: Cloudflare's free amount starts again at 00:00 UTC. */
  date: string;
  neurons: number;
  users: Record<string, number>;
}

export const dayOf = (kept: Day | undefined, now: Date): Day => {
  const date = now.toISOString().slice(0, 10);
  return kept?.date === date ? kept : { date, neurons: 0, users: {} };
};

/** Books a question with its estimated cost, or says which limit is reached. */
export function book(
  day: Day,
  uid: string,
  estimate: number,
): { day: Day; left: number; save: boolean } | { error: 'yourLimit' | 'fullLimit' } {
  const used = day.users[uid] ?? 0;
  if (used >= PER_USER) return { error: 'yourLimit' };
  if (day.neurons + estimate > DAY_NEURONS) return { error: 'fullLimit' };
  return {
    day: { ...day, neurons: day.neurons + estimate, users: { ...day.users, [uid]: used + 1 } },
    left: PER_USER - used - 1,
    save: day.neurons >= SAVE_FROM,
  };
}

/** Replaces the estimate with what the answer really took. */
export const settle = (day: Day, date: string, estimate: number, real: number): Day =>
  day.date === date ? { ...day, neurons: Math.max(0, day.neurons - estimate + real) } : day;
