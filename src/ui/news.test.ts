import { describe, expect, it } from 'vitest';
import { NEWS, unread } from './news';

const some = [1, 2, 3, 4, 5].map((n) => ({ ...NEWS[0], n }));
const ns = (l: { n: number }[]) => l.map((x) => x.n);

describe("what's new", () => {
  it('shows what came since the last time, the oldest first', () => {
    expect(ns(unread(some, 3, false))).toEqual([4, 5]);
    expect(unread(some, 5, false)).toEqual([]);
  });
  it('shows only the newest after a long break, or where it was never shown', () => {
    expect(ns(unread(some, 0, false))).toEqual([3, 4, 5]);
    expect(ns(unread(some, null, false))).toEqual([3, 4, 5]);
  });
  it('shows nothing to someone new', () => {
    expect(unread(some, null, true)).toEqual([]);
  });
  it('is numbered without gaps and short enough to read', () => {
    expect(ns(NEWS)).toEqual(NEWS.map((_, i) => i + 1));
    for (const x of NEWS) {
      expect(x.title.length, x.title).toBeLessThanOrEqual(40);
      expect(x.what.length, x.title).toBeLessThanOrEqual(170);
      expect(x.todo.length, x.title).toBeLessThanOrEqual(3);
      for (const t of x.todo) expect(t.length, t).toBeLessThanOrEqual(130);
    }
  });
});
