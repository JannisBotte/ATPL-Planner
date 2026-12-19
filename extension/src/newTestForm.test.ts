// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import type { PreparedSet } from '../../src/shared/schema';
import { fillNewTest, isNewTest } from './newTestForm';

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
