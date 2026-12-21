// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import type { PreparedSet } from '../../src/shared/schema';
import { countryNames, fillNewTest, isNewTest, isNewTestPage, newTestLink, openNewTest } from './newTestForm';

/** A made-up New Test page with the same parts as the real one: subject select, Study/Exam, filters, topic tree, count, Start Test. */
const TOPICS: Record<string, [string, string[]][]> = {
  '010 - Air Law': [
    ['010-01 - International law', ['010-01-01 - Chicago convention', '010-01-02 - Other conventions']],
    ['010-05 - Rules of the air', ['010-05-01 - Overview', '010-05-02 - Rules of the air']],
  ],
  '050 - Meteorology': [
    ['050-01 - The atmosphere', ['050-01-01 - Composition', '050-01-02 - Vertical division']],
    ['050-02 - Wind', ['050-02-01 - Definition']],
    ['050-06 - Air masses and fronts', ['050-06-01 - Air masses', '050-06-02 - Fronts']],
  ],
};

function page(subject = '010 - Air Law') {
  document.body.innerHTML = `
    <h1>New Test</h1>
    <select id="subj">${Object.keys(TOPICS)
      .map((s) => `<option value="${s.slice(0, 3)}"${s === subject ? ' selected' : ''}>${s}</option>`)
      .join('')}</select>
    <div><button id="study" class="on"><i></i>STUDY</button><button id="exam"><i></i>EXAM</button></div>
    <div class="row"><input type="checkbox" id="real"><span>Only Real Exam Questions</span></div>
    <button id="more">Show More Filters</button>
    <div id="filters" hidden>
      <div class="row"><input type="checkbox"><span>Incorrectly answered</span></div>
      <div class="row"><input type="checkbox"><span>Previously unseen</span></div>
    </div>
    <div class="row head"><input type="checkbox" id="all" checked><span>SUBJECTS</span><span>QUESTIONS</span></div>
    <div id="tree"></div>
    <div class="count"><span>Contains</span><input type="number" id="n" value="999" max="999"><span>questions of 999</span>
      <input type="range" id="slider" min="1" max="999" value="999"></div>
    <button id="start">▶ Start Test</button>`;
  const tree = document.getElementById('tree')!;
  const render = (s: string) => {
    tree.innerHTML = TOPICS[s]
      .map(
        ([t, subs]) => `<div class="group"><div class="row"><input type="checkbox" class="topic" checked><span>${t}</span><b>10</b></div>
        ${subs.map((x) => `<div class="row"><input type="checkbox" class="sub" checked><span>${x}</span><b>5</b></div>`).join('')}</div>`,
      )
      .join('');
    for (const g of Array.from(tree.querySelectorAll('.group'))) {
      const top = g.querySelector<HTMLInputElement>('.topic')!;
      top.addEventListener('click', () => g.querySelectorAll<HTMLInputElement>('.sub').forEach((x) => (x.checked = top.checked)));
    }
  };
  render(subject);
  const sel = document.getElementById('subj') as HTMLSelectElement;
  sel.addEventListener('change', () => setTimeout(() => render(Object.keys(TOPICS).find((k) => k.startsWith(sel.value))!), 50));
  const all = document.getElementById('all') as HTMLInputElement;
  all.addEventListener('click', () => tree.querySelectorAll<HTMLInputElement>('input').forEach((x) => (x.checked = all.checked)));
  document.getElementById('more')!.addEventListener('click', () => (document.getElementById('filters')!.hidden = false));
  let startClicked = false;
  document.getElementById('start')!.addEventListener('click', () => (startClicked = true));
  return { wasStarted: () => startClicked };
}

const ticked = () =>
  Array.from(document.querySelectorAll<HTMLInputElement>('#tree input'))
    .filter((x) => x.checked)
    .map((x) => x.nextElementSibling!.textContent!.slice(0, x.nextElementSibling!.textContent!.indexOf(' - ')));

const set = (p: Partial<PreparedSet> = {}): PreparedSet => ({
  bank: 'atplq',
  subject: '050',
  topics: ['050-01', '050-06'],
  questions: 80,
  progress: 'Incorrectly answered',
  realExam: true,
  kind: 'study',
  label: 'MET 050-01, 050-06 · 80 questions',
  at: 0,
  ...p,
});
const fast = () => new Promise<void>((r) => setTimeout(r, 60));

describe('preparing a set in the New Test form', () => {
  beforeEach(() => (document.body.innerHTML = ''));

  it('knows the form', () => {
    expect(isNewTest(document)).toBe(false);
    page();
    expect(isNewTest(document)).toBe(true);
  });

  it('chooses the subject, ticks only the set’s topics, sets filters and count, and leaves Start Test to you', async () => {
    const p = page();
    const r = await fillNewTest(document, set(), fast);
    expect((document.getElementById('subj') as HTMLSelectElement).value).toBe('050');
    expect(ticked()).toEqual(['050-01', '050-01-01', '050-01-02', '050-06', '050-06-01', '050-06-02']);
    expect((document.getElementById('real') as HTMLInputElement).checked).toBe(true);
    expect((document.querySelector('#filters input') as HTMLInputElement).checked).toBe(true);
    expect((document.getElementById('n') as HTMLInputElement).value).toBe('80');
    expect((document.getElementById('slider') as HTMLInputElement).value).toBe('80');
    expect(r.start?.id).toBe('start');
    expect(p.wasStarted()).toBe(false);
    expect(r.todo).toEqual([]);
    expect(r.done).toContain('Topics 050-01, 050-06');
  });

  it('ticks single subtopics and keeps the count for "all of them"', async () => {
    page('050 - Meteorology');
    const r = await fillNewTest(document, set({ topics: ['050-06'], subtopics: ['050-06-02'], questions: 0, progress: '' }), fast);
    expect(ticked()).toEqual(['050-06-02']);
    expect((document.getElementById('n') as HTMLInputElement).value).toBe('999');
    expect(r.todo).toEqual([]);
  });

  it('names what it could not do and changes nothing else', async () => {
    page('050 - Meteorology');
    document.getElementById('more')!.remove();
    const r = await fillNewTest(document, set({ topics: ['050-01', '050-09'] }), fast);
    expect(r.todo).toEqual(['Under My progress, pick Incorrectly answered', 'Tick 050-09']);
    expect(ticked()).toEqual(['050-01', '050-01-01', '050-01-02']);
  });
});

/**
 * A made-up countries field like ATPLQ's: "Optional", chips with "×", a combobox input, a list of options that opens on
 * mousedown and closes after each pick; then "Min. Appearance". And a count whose "of N" follows the filters a moment later.
 */
function countries(chosen: string[] = [], opts = ['Austro Control', 'Germany', 'Switzerland']) {
  const real = document.getElementById('real')!.parentElement!;
  real.insertAdjacentHTML(
    'afterend',
    `<div class="cty"><span>Optional</span><div class="ctl"><div class="chips"></div>
      <input type="text" role="combobox" id="cty-in"><span class="clear">×</span><span class="arrow">▾</span></div></div>
     <div class="app"><span>Optional</span><input type="text" placeholder="Min. Appearance"></div>`,
  );
  const chips = document.querySelector('.cty .chips')!;
  const picks: string[] = [];
  const draw = () => {
    chips.innerHTML = chosen.map((c) => `<span class="chip"><span>${c}</span><span class="x">×</span></span>`).join('');
  };
  draw();
  const list = () => document.getElementById('cty-list');
  document.getElementById('cty-in')!.addEventListener('mousedown', () => {
    if (list()) return;
    const ul = document.createElement('div');
    ul.id = 'cty-list';
    ul.setAttribute('role', 'listbox');
    ul.innerHTML = opts.map((o) => `<div role="option" aria-selected="${chosen.includes(o)}"><span>${o}</span></div>`).join('');
    ul.addEventListener('click', (e) => {
      const o = (e.target as HTMLElement).closest('[role=option]');
      if (!o) return;
      const t = o.textContent!.trim();
      picks.push(t);
      chosen = chosen.includes(t) ? chosen.filter((c) => c !== t) : [...chosen, t];
      draw();
      ul.remove();
    });
    document.body.append(ul);
  });
  return { picks };
}

/** "questions of N" that changes a moment after the topics change, like the real page. */
function liveCount(n: number) {
  const of = document.querySelector('.count span:last-of-type')!;
  document.getElementById('tree')!.addEventListener('click', () => setTimeout(() => (of.textContent = `questions of ${n}`), 100));
  const field = document.getElementById('n') as HTMLInputElement;
  field.addEventListener('input', () => {
    const left = n - Number(field.value);
    document.querySelector('.count')!.setAttribute('data-left', String(left));
    if (left < 0) of.textContent = `questions of ${n} (${left})`;
  });
}

describe('countries and the number of questions', () => {
  beforeEach(() => (document.body.innerHTML = ''));

  it('reads a country from Settings in ATPLQ’s words', () => {
    expect(countryNames('Austria (Austro Control)')).toEqual(['austria (austro control)', 'austria', 'austro control']);
    expect(countryNames('Germany')).toEqual(['germany']);
  });

  it('chooses the countries from Settings in the field after Only Real Exam Questions', async () => {
    page('050 - Meteorology');
    const c = countries();
    const r = await fillNewTest(document, set({ countries: ['Germany (LBA)', 'Austria (Austro Control)'] }), fast);
    expect(c.picks).toEqual(['Germany', 'Austro Control']);
    expect(r.done).toContain('Countries Germany, Austro Control');
    expect(r.todo).toEqual([]);
    expect(document.querySelector<HTMLInputElement>('[placeholder="Min. Appearance"]')!.value).toBe('');
  });

  it('leaves a country already there as it is, and names one it cannot find', async () => {
    page('050 - Meteorology');
    const c = countries(['Germany']);
    const r = await fillNewTest(document, set({ countries: ['Germany (LBA)', 'Atlantis (AAA)'] }), fast);
    expect(c.picks).toEqual([]);
    expect(r.todo).toContain('Choose countries: Atlantis (AAA)');
  });

  it('asks for no more questions than ATPLQ has left', async () => {
    page('050 - Meteorology');
    liveCount(59);
    const r = await fillNewTest(document, set({ questions: 80, progress: '' }), fast);
    expect((document.getElementById('n') as HTMLInputElement).value).toBe('59');
    expect(document.querySelector('.count')!.getAttribute('data-left')).toBe('0');
    expect(r.done).toContain('59 questions (all ATPLQ has for this)');
  });

  it('for every wrong answer, takes all ATPLQ has instead of a number left over from before', async () => {
    page('050 - Meteorology');
    liveCount(59);
    const r = await fillNewTest(document, set({ questions: 0 }), fast);
    expect((document.getElementById('n') as HTMLInputElement).value).toBe('59');
    expect(r.done).toContain('All 59 questions');
    expect(r.todo).toEqual([]);
  });
});

describe('getting to New Test', () => {
  beforeEach(() => (document.body.innerHTML = ''));

  it('goes there by the menu link, also while the menu is folded away, and waits for the form', async () => {
    document.body.innerHTML = `<nav hidden><a href="/dashboard">Dashboard</a><a href="/new-test" id="go"><i>+</i> New Test</a></nav><h1>Dashboard</h1>`;
    let clicked = 0;
    document.getElementById('go')!.addEventListener('click', (e) => {
      e.preventDefault();
      clicked++;
      // the site's own page change, a moment later
      setTimeout(() => page('050 - Meteorology'), 100);
    });
    expect(isNewTestPage(document)).toBe(false);
    expect(newTestLink(document)?.id).toBe('go');
    expect(await openNewTest(document, fast, 2000)).toBe(true);
    expect(clicked).toBe(1);
    expect(isNewTest(document)).toBe(true);
  });

  it('is already there, or has no way there yet (logged out)', async () => {
    page();
    expect(await openNewTest(document, fast)).toBe(true);
    document.body.innerHTML = '<h1>Log in</h1><button>Log in</button>';
    expect(await openNewTest(document, fast)).toBe(false);
  });

  it('fills in a New Test page whose topics show only after Study', async () => {
    page('050 - Meteorology');
    const tree = document.getElementById('tree')!;
    const html = tree.innerHTML;
    tree.innerHTML = '';
    expect(isNewTestPage(document)).toBe(true);
    document.getElementById('study')!.addEventListener('click', () => setTimeout(() => (tree.innerHTML = html), 100));
    const r = await fillNewTest(document, set({ topics: ['050-02'], questions: 0, progress: '' }), fast);
    expect(r.todo).toEqual([]);
    expect(r.done).toContain('Topics 050-02');
  });
});
