/** Keeps one side's counts per question in step with the box, sending only what the box lacks. */
import { mergeLadders, type Ladder } from '../shared/ladder';

export class Counts {
  /** What the box has, as far as this side knows; null before the first answer. */
  private box: Ladder | null = null;
  lv = 0;

  /** What the box lacks of `mine`. */
  missing(mine: Ladder): Ladder | undefined {
    if (!this.box) return undefined;
    const box = this.box;
    const news = Object.entries(mine).filter(([id, v]) => box[id] !== v);
    return news.length ? Object.fromEntries(news) : undefined;
  }

  /** The box's answer to a call that carried `sent`. Returns the counts to take in, if any came. */
  answered(r: { lv: number; questions?: Ladder }, sent: Ladder | undefined, asked: boolean): Ladder | undefined {
    if (sent && this.box) this.box = mergeLadders(this.box, sent);
    // without asking, a new version is only noticed, not known
    if (!asked) return undefined;
    this.lv = r.lv;
    if (r.questions) this.box = r.questions;
    return r.questions;
  }
}
