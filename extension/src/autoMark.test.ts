// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { bookmarkButton, savesBookmark, setBookmarks } from './autoMark';

const sleep = () => Promise.resolve();
let saves = 0;

/** A made-up question page: a bookmark button that opens a menu of categories. */
function page(kind: 'ticks' | 'plain', on: string[] = []) {
  saves = 0;
  document.body.innerHTML = `<nav><a href="/saved"><i class="bi bi-bookmark"></i>Saved</a></nav>
    <div class="tools"><button id="flag"><i class="bi bi-flag"></i></button><button id="bm"><i class="bi bi-bookmark"></i></button></div>
    <div id="menu"></div>`;
  const set = new Set(on);
  const menu = document.getElementById('menu')!;
  document.getElementById('bm')!.addEventListener('click', () => {
    if (menu.innerHTML) return void (menu.innerHTML = '');
    for (const n of ['Review later', 'Last look', 'Trap']) {
      const row = document.createElement(kind === 'ticks' ? 'label' : 'button');
      if (kind === 'ticks') row.innerHTML = `<input type="checkbox" ${set.has(n) ? 'checked' : ''}><span>${n}</span>`;
      else row.textContent = n;
      row.addEventListener(kind === 'ticks' ? 'change' : 'click', () => {
        if (set.has(n)) set.delete(n);
        else set.add(n);
        saves++;
      });
      menu.append(row);
    }
  });
  return { set, menu };
}
const env = (saved = false) => ({ saves: () => saves, same: () => true, saved, sleep });

describe('bookmarks set in ATPLQ', () => {
  beforeEach(() => void (document.body.innerHTML = ''));
  it('finds the question’s own button, and none when it is not clear', () => {
    page('ticks');
    expect(bookmarkButton(document)?.id).toBe('bm');
    document.querySelector('.tools')!.insertAdjacentHTML('beforeend', '<button title="Bookmark all"></button>');
    expect(bookmarkButton(document)).toBeNull();
  });
  it('takes ATPLQ’s own button beside the question, not the one that opens all bookmarks', () => {
    document.body.innerHTML = `<a id="questionBookmarkButton" class="bookmark-trigger"><i class="bi bi-bookmark"></i></a>
      <button id="bookmarkPanelButton" class="bookmark-fab"><i class="bi bi-bookmarks"></i></button><span class="bookmark-dot"></span><span class="bookmark-dot"></span>`;
    expect(bookmarkButton(document)?.id).toBe('questionBookmarkButton');
  });
  it('saves into the category, says so once confirmed and closes the menu', async () => {
    for (const kind of ['ticks', 'plain'] as const) {
      const p = page(kind);
      expect(await setBookmarks(document, [{ name: 'Review later', on: true }], env())).toMatchObject({ ok: true });
      expect([...p.set]).toEqual(['Review later']);
      expect(p.menu.innerHTML).toBe('');
    }
  });
  it('waits for the button, ignores the closed list of all bookmarks and takes a changed icon as done', async () => {
    let on = false;
    document.body.innerHTML = `<aside style="opacity:0"><span>Review later</span></aside><aside><div>Review later 4</div></aside><div id="q"></div>`;
    setTimeout(() => {
      document.getElementById('q')!.innerHTML = '<a id="questionBookmarkButton"><i class="bi-bookmark"></i></a>';
      const b = document.getElementById('questionBookmarkButton')!;
      b.addEventListener('click', () => {
        const pop = document.querySelector('.pop');
        if (pop) return pop.remove();
        document.body.insertAdjacentHTML('beforeend', '<div class="pop"><div class="cat"><i></i> Review later ✓</div></div>');
        document.querySelector('.cat')!.addEventListener('click', () => {
          on = !on;
          b.firstElementChild!.className = 'bi-bookmark-fill';
        });
      });
    }, 250);
    const r = await setBookmarks(document, [{ name: 'Review later', on: true }], { ...env(), saves: () => 0, sleep: undefined });
    expect([r.ok, on, r.log.at(-1)]).toEqual([true, true, 'confirmed: button changed']);
    expect(document.querySelector('.pop')).toBeNull();
  });
  it('uses a menu that is open already, and leaves it open', async () => {
    const p = page('ticks');
    document.getElementById('bm')!.click();
    expect((await setBookmarks(document, [{ name: 'Review later', on: true }], env())).ok).toBe(true);
    expect([[...p.set], p.menu.children.length]).toEqual([['Review later'], 3]);
  });
  it('describes what opened without its words when the category is not found', async () => {
    page('plain');
    const r = await setBookmarks(document, [{ name: 'Nochmal', on: true }], env());
    expect(r.log.join('\n')).toMatch(/button t12/);
    expect(r.log.join('\n')).not.toMatch(/Trap|Last look/);
  });
  it('takes it out only of the categories it is in', async () => {
    const p = page('ticks', ['Review later', 'Trap']);
    const r = await setBookmarks(
      document,
      [
        { name: 'Review later', on: false },
        { name: 'Last look', on: false },
      ],
      env(true),
    );
    expect(r.ok).toBe(true);
    expect([...p.set]).toEqual(['Trap']);
  });
  it('leaves it to you when it cannot see what is set, or the category is missing', async () => {
    const p = page('plain', ['Trap']);
    expect((await setBookmarks(document, [{ name: 'Review later', on: false }], env(true))).ok).toBe(false);
    expect([...p.set]).toEqual(['Trap']);
    expect((await setBookmarks(document, [{ name: 'Nochmal', on: true }], env())).ok).toBe(false);
    document.body.innerHTML = '<p>no button</p>';
    expect((await setBookmarks(document, [{ name: 'Review later', on: true }], env())).ok).toBe(false);
  });
  it('tells saving from loading the categories', () => {
    expect(savesBookmark('/svc/api/question/saveQuestionBookmark')).toBe(true);
    expect(savesBookmark('/svc/api/question/getbookmarkcategories')).toBe(false);
    expect(savesBookmark('/svc/api/question/bookmarkcategories')).toBe(false);
    expect(savesBookmark('/svc/api/bookmark/save')).toBe(true);
    expect(savesBookmark('/svc/api/bookmark/list')).toBe(false);
  });
  it('does not touch the next question', async () => {
    const p = page('ticks');
    expect((await setBookmarks(document, [{ name: 'Review later', on: true }], { ...env(), same: () => false })).ok).toBe(false);
    expect(p.set.size).toBe(0);
  });
});
