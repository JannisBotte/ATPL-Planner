/** A small joke when a new result holds a number worth one, a bit like the screen above a bowling lane. Pure. */
import type { ResultLog } from '../domain/types';

export interface Gag {
  id: string;
  title: string;
  text: string;
  /** Bowling: how many of the six pins fall (the last ones a second throw picks up), or none and the ball in the gutter. */
  pins?: number;
  /** Two digits that go up and down in turn. */
  seesaw?: boolean;
}

/** A result smaller than this gets no joke: 1 of 1 is no strike. */
const MIN_QUESTIONS = 5;

const BY_SCORE: Record<number, Omit<Gag, 'id'>> = {
  99: { title: '99 %', text: 'One pin still standing. It knows what it did.', pins: 5 },
  75: { title: '75 %', text: 'Landed on minimum fuel. A landing is a landing.' },
  74: { title: '74 %', text: 'One pin short of the pass mark. Ouch.', pins: 5 },
  69: { title: '69 %', text: 'Nice.' },
  67: { title: '67', text: 'Six seven. Your score said it, not us.', seesaw: true },
  50: { title: '50 %', text: 'Perfectly balanced, as all things should be.' },
  42: { title: '42 %', text: 'The answer to everything. Just not to the exam.' },
};
const BY_COUNT: Record<number, Omit<Gag, 'id'>> = {
  69: { title: '69 questions', text: 'Nice.' },
  67: { title: '67', text: 'Six seven questions. It had to happen.', seesaw: true },
  42: { title: '42 questions', text: 'And one answer to all of them.' },
};

const forResult = (l: ResultLog): Gag | null => {
  if (l.mode === 'preview' || l.questions < MIN_QUESTIONS) return null;
  if (l.pct === 100)
    return l.mode === 'wrong'
      ? { id: 'spare', title: 'Spare!', text: 'The ones you missed, all cleaned up.', pins: 6 }
      : { id: 'strike', title: 'Strike!', text: `${l.questions} of ${l.questions}. Nothing left standing.`, pins: 6 };
  if (l.pct === 0) return { id: 'gutter', title: 'Gutter ball', text: 'Happens to everyone. Next throw.', pins: 0 };
  const score = l.pct == null ? undefined : BY_SCORE[Math.round(l.pct)];
  if (score) return { id: `score-${Math.round(l.pct!)}`, ...score };
  const count = BY_COUNT[l.questions];
  return count ? { id: `count-${l.questions}`, ...count } : null;
};

/** The one joke for the results just added, if any. `before`: questions answered in all until then. */
export function gagFor(added: ResultLog[], before: number): Gag | null {
  const after = before + added.reduce((a, l) => a + l.questions, 0);
  if (before <= 9000 && after > 9000)
    return { id: 'over-9000', title: 'It’s over 9000!', text: `${after.toLocaleString('en-GB')} questions answered.` };
  const all = added.map(forResult).filter((g): g is Gag => !!g);
  return all.find((g) => g.pins === 6) ?? all[0] ?? null;
}
