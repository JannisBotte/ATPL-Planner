// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import type { PreparedSet } from '../../src/shared/schema';
import { asksWrong, countryNames, fillNewTest, isNewTest, isNewTestPage, newTestLink, openNewTest, startsTest } from './newTestForm';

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

  it('takes off the progress filter of the set prepared before', async () => {
    page();
    const on = () =>
      Array.from(document.querySelectorAll<HTMLInputElement>('#filters input'))
        .filter((x) => x.checked)
        .map((x) => x.nextElementSibling!.textContent);
    await fillNewTest(document, set(), fast);
    expect(on()).toEqual(['Incorrectly answered']);
    await fillNewTest(document, set({ progress: 'Previously unseen' }), fast);
    expect(on()).toEqual(['Previously unseen']);
    await fillNewTest(document, set({ progress: '' }), fast);
    expect(on()).toEqual([]);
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

/**
 * A made-up page with ATPLQ's real structure (Angular, Bootstrap): #lesson, #onlyRealExam that shows a
 * "Select Country" multiselect, #selectAll, topic boxes "subNNN" with folded subtopics, .subj-max and Start.
 * Its total is a running sum that goes wrong when a box changes while it still recounts, like the real one.
 */
function atplq(opts: { saved?: string; countryList?: boolean } = {}) {
  const tree: [string, number, [string, number][]][] = [
    [
      '010-01 - International law',
      80,
      [
        ['010-01-01 - Chicago convention', 50],
        ['010-01-02 - Other conventions', 30],
      ],
    ],
    [
      '010-06 - Aircraft Operations',
      385,
      [
        ['010-06-02 - Definitions', 19],
        ['010-06-03 - Departure procedures', 17],
      ],
    ],
  ];
  let id = 2100;
  document.body.innerHTML = `
    <nav><a title="Test" class="nav-link" href="https://app.atplquestions.com/test">TEST</a></nav>
    <h2>New Test</h2>
    <select id="lesson"><option value="0: 0">Please select a subject!</option><option value="1: 2000">010 - Air Law </option></select>
    <div ngbdropdown class="dropdown"><button ngbdropdowntoggle class="dropdown-toggle">Saved filters</button>
      <div class="dropdown-menu sf-menu" style="display:none">${
        opts.saved
          ? `<button class="dropdown-item sf-item"><span class="sf-item-name">${opts.saved}</span><span>Only RE (2 countries)</span></button>`
          : ''
      }</div></div>
    <div class="ntf-row"><input type="checkbox" id="onlyRealExam"><label for="onlyRealExam">Only Real Exam Questions</label></div>
    <div id="cty"></div>
    <div class="subj-header"><div class="cs-checkbox"><input type="checkbox" id="selectAll" class="lessonSub"><label for="selectAll"></label></div>
      <span class="subj-header-title"><i></i> Subjects</span></div>
    <div id="accordion2"></div>
    <div class="subj-footer"><label>Contains</label><input type="text" class="totalQuestionCount"><label>questions of</label><span class="subj-max">0</span></div>
    <input id="questionRange" type="range" min="0" max="0">
    <button class="btn startStudy"><i class="bi bi-play-fill"></i>Start Test </button>`;
  const max = document.querySelector('.subj-max')!;
  const range = document.getElementById('questionRange') as HTMLInputElement;
  let sum = 0;
  let busy = false;
  const counts = new Map<HTMLInputElement, number>();
  const show = () => {
    max.textContent = String(sum);
    range.max = String(sum);
  };
  // a running total: each change adds or takes away; a change during a recount is counted twice
  const change = (b: HTMLInputElement) => {
    const n = counts.get(b)!;
    sum += (b.checked ? n : -n) * (busy ? 2 : 1);
    busy = true;
    setTimeout(() => {
      busy = false;
      show();
    }, 150);
  };
  const lesson = document.getElementById('lesson') as HTMLSelectElement;
  lesson.addEventListener('change', () =>
    setTimeout(() => {
      document.getElementById('accordion2')!.innerHTML = tree
        .map(([t, n, subs]) => {
          const tid = id++;
          return `<div class="accordion-group"><div role="button" class="accordion-heading sub-lesson-text">
            <div class="cs-checkbox"><input type="checkbox" class="lessonSub" id="sub${tid}" data-n="${n}"><label for="sub${tid}"></label></div>
            <span>${n}</span><span data-value="${tid}"><div> ${t} </div></span></div>
            ${subs
              .map(
                ([s, k]) => `<div class="collapse" style="display:none"><div class="accordion-inner"><span>${k}</span>
                <div class="cs-checkbox"><input type="checkbox" class="lessonSub thirdLessonSub" id="sub${id++}" data-n="${k}"><label></label></div>
                <div class="lesson-child-name">${s}</div></div></div>`,
              )
              .join('')}</div>`;
        })
        .join('');
      for (const b of Array.from(document.querySelectorAll<HTMLInputElement>('#accordion2 input'))) {
        counts.set(b, Number(b.dataset.n));
        b.addEventListener('change', () => {
          change(b);
          // a topic ticks its subtopics (without counting them again)
          if (!b.classList.contains('thirdLessonSub'))
            b.closest('.accordion-group')!
              .querySelectorAll<HTMLInputElement>('.thirdLessonSub')
              .forEach((x) => (x.checked = b.checked));
        });
      }
    }, 50),
  );
  const cty = document.getElementById('cty')!;
  const real = document.getElementById('onlyRealExam') as HTMLInputElement;
  const picked: string[] = [];
  real.addEventListener('change', () => {
    cty.innerHTML = real.checked
      ? `<div class="multiselect-dropdown"><div><span class="dropdown-btn"><span>${picked.length ? picked.map((p) => `<span class="selected-item"><span>${p} </span><a>x</a></span>`).join('') : 'Select Country'}</span><span class="dropdown-multiselect__caret"></span></span></div>
         <div class="dropdown-list" hidden><ul class="item2">${['Austria', 'Germany', 'Switzerland']
           .map((c) => `<li class="multiselect-item-checkbox"><input type="checkbox"><div>${c}</div></li>`)
           .join('')}</ul></div></div><div class="ntf-row"><input type="text" placeholder="Min. Appearance"></div>`
      : '';
    if (!real.checked || opts.countryList === false) return;
    const list = cty.querySelector<HTMLElement>('.dropdown-list')!;
    // opens on a click on its button (Angular's (click) on .dropdown-btn), closes on a click outside
    cty.querySelector('.dropdown-btn')!.addEventListener('click', () => (list.hidden = !list.hidden));
    document.addEventListener('click', (e) => !cty.contains(e.target as Node) && (list.hidden = true));
    for (const li of Array.from(list.querySelectorAll('li')))
      li.addEventListener('click', () => {
        const c = li.textContent!.trim();
        if (!picked.includes(c)) picked.push(c);
        li.querySelector('input')!.checked = true;
        cty.querySelector('.dropdown-btn > span')!.innerHTML = picked
          .map((p) => `<span class="selected-item"><span>${p} </span><a>x</a></span>`)
          .join('');
      });
  });
  const menu = document.querySelector<HTMLElement>('.sf-menu')!;
  document.querySelector('.dropdown-toggle')!.addEventListener('click', () => (menu.style.display = 'block'));
  document.querySelector('.sf-item')?.addEventListener('click', () => {
    menu.style.display = 'none';
    if (!real.checked) real.click();
    picked.splice(0, 9, 'Austria', 'Germany');
    real.dispatchEvent(new Event('change'));
  });
  return { picked };
}

const boxOf = (code: string) =>
  Array.from(document.querySelectorAll<HTMLInputElement>('#accordion2 input')).find((b) =>
    b.closest('.accordion-heading, .accordion-inner')!.textContent!.includes(code + ' - '),
  )!;

describe('on ATPLQ’s real New Test page', () => {
  beforeEach(() => (document.body.innerHTML = ''));

  it('finds New Test by the menu link "TEST" to /test', () => {
    atplq();
    expect(newTestLink(document)?.getAttribute('href')).toBe('https://app.atplquestions.com/test');
    document.body.innerHTML = '<a href="/dashboard">Dashboard</a><a href="/test">Practice</a><button>▶ Start Test</button>';
    expect(newTestLink(document)?.textContent).toBe('Practice');
  });

  it('chooses the subject, the countries in the "Select Country" list and the topic, with a total that stays right', async () => {
    const p = atplq();
    const r = await fillNewTest(
      document,
      set({ subject: '010', topics: ['010-06'], progress: '', questions: 50, countries: ['Germany (LBA)', 'Austria (Austro Control)'] }),
      fast,
    );
    expect(p.picked).toEqual(['Germany', 'Austria']);
    expect(r.done).toContain('Countries Germany, Austria');
    expect(boxOf('010-06').checked).toBe(true);
    expect(boxOf('010-06-02').checked).toBe(true);
    expect(boxOf('010-01').checked).toBe(false);
    expect(document.querySelector('.subj-max')!.textContent).toBe('385');
    expect(document.querySelector<HTMLInputElement>('.totalQuestionCount')!.value).toBe('50');
    expect(document.querySelector<HTMLElement>('.dropdown-list')!.hidden).toBe(true);
    expect(r.todo).toEqual([]);
    expect(r.start?.className).toContain('startStudy');
    expect(r.log.join('\n')).toMatch(/countries field: div\.multiselect-dropdown/);
  });

  it('knows New Test by its address before Start Test shows (only once a subject and Study are chosen)', () => {
    atplq();
    for (const el of Array.from(document.querySelectorAll('button')).filter((b) => /Start Test/.test(b.textContent ?? ''))) el.remove();
    document.querySelectorAll('.accordion-group').forEach((el) => el.remove());
    history.replaceState(null, '', '/dashboard');
    expect(isNewTestPage(document)).toBe(false);
    history.replaceState(null, '', '/test');
    expect(isNewTestPage(document)).toBe(true);
    history.replaceState(null, '', '/');
  });

  it('waits for ATPLQ to load its subjects when the page has just opened', async () => {
    atplq();
    const lesson = document.getElementById('lesson') as HTMLSelectElement;
    const air = lesson.options[1];
    air.remove();
    setTimeout(() => lesson.append(air), 400);
    const r = await fillNewTest(document, set({ subject: '010', topics: ['010-06'], progress: '', questions: 50, realExam: false }), fast);
    expect(r.done.some((d) => d.startsWith('Subject 010'))).toBe(true);
    expect(r.todo.join()).not.toMatch(/Choose subject/);
    expect(boxOf('010-06').checked).toBe(true);
  });

  it('ticks a folded-away subtopic by its box', async () => {
    atplq();
    const r = await fillNewTest(
      document,
      set({ subject: '010', topics: ['010-06'], subtopics: ['010-06-03'], progress: '', questions: 0, realExam: false }),
      fast,
    );
    expect(boxOf('010-06-03').checked).toBe(true);
    expect(boxOf('010-06-02').checked).toBe(false);
    expect(document.querySelector('.subj-max')!.textContent).toBe('17');
    expect(r.todo).toEqual([]);
  });

  it('uses a saved filter of yours with the countries when the list does not open', async () => {
    const p = atplq({ saved: 'Real Examen, Austria+Germany', countryList: false });
    const r = await fillNewTest(
      document,
      set({ subject: '010', topics: ['010-01'], progress: '', countries: ['Germany (LBA)', 'Austria (Austro Control)'] }),
      fast,
    );
    expect(p.picked).toEqual(['Austria', 'Germany']);
    expect(r.done).toContain('Countries from your saved filter "Real Examen, Austria+Germany"');
    expect(r.todo).toEqual([]);
  });

  it('ticks the set’s topic once more when ATPLQ’s total went below zero, and never sets a count against it', async () => {
    atplq();
    const one = set({ subject: '010', topics: ['010-06'], progress: '', realExam: false });
    expect((await fillNewTest(document, one, fast)).todo).toEqual([]);
    document.querySelector('.subj-max')!.textContent = '-1175';
    const again = await fillNewTest(document, one, fast);
    expect(again.log.join('\n')).toMatch(/ticked again/);
    expect(document.querySelector('.subj-max')!.textContent).toBe('385');
    expect(again.todo).toEqual([]);
    document.querySelector('.subj-max')!.textContent = '-1175';
    const stuck = await fillNewTest(document, { ...one, topics: [] }, fast);
    expect(stuck.todo.join(' ')).toMatch(/no valid total \(-1175\)/);
  });
});

describe('starting a test', () => {
  const form = (on: boolean, hidden = false) =>
    (document.body.innerHTML = `<div ${hidden ? 'hidden' : ''}><div class="row"><input type="checkbox" ${on ? 'checked' : ''}><span>Incorrectly answered</span></div>
      <div class="row"><input type="checkbox" checked><span>Previously unseen questions</span></div></div><button id="go"><i>▶</i> Start Test</button><button id="no">Reset</button>`);
  it('knows the button and whether it asks for wrong answers, also with the filters folded', () => {
    form(true);
    expect([startsTest(document.querySelector('#go i')), startsTest(document.getElementById('no'))]).toEqual([true, false]);
    expect(asksWrong(document)).toBe(true);
    form(true, true);
    expect(asksWrong(document)).toBe(true);
    form(false);
    expect(asksWrong(document)).toBe(false);
    document.body.innerHTML = '<button class="ntf-more">Show More Filters</button><button>Start Test</button>';
    expect(asksWrong(document)).toBeNull();
  });
});

/** The made-up form with ATPLQ's "Bookmarked questions": ticked, it holds every category as a chip, and only topics with one are listed. */
function bookmarks(own: string[], withSome: string[]) {
  page('050 - Meteorology');
  const group = document.createElement('div');
  group.innerHTML = `<h5>My markings</h5><div class="g"><div class="row"><input type="checkbox" id="bm"><label for="bm">Bookmarked questions</label><b>NEW</b></div><div id="sel"></div></div>`;
  document.getElementById('more')!.before(group);
  const sel = document.getElementById('sel')!;
  let chosen: string[] = [];
  const asked: string[][] = [];
  const draw = () => {
    sel.innerHTML = `<ng-select><div class="ng-select-container">${chosen
      .map((c) => `<div class="ng-value"><span><i></i>${c}</span><span class="ng-value-icon right">×</span></div>`)
      .join('')}<input role="combobox"></div><span class="ng-clear-wrapper"><span class="ng-clear">×</span></span></ng-select>`;
    sel.querySelector('.ng-clear')!.addEventListener('click', () => ((chosen = []), draw()));
    sel.querySelectorAll('.ng-value-icon').forEach((x, i) =>
      x.addEventListener('click', () => {
        chosen.splice(i, 1);
        asked.push([...chosen]);
        draw();
      }),
    );
  };
  const box = document.getElementById('bm') as HTMLInputElement;
  box.addEventListener('click', () => {
    chosen = box.checked ? [...own] : [];
    if (box.checked) draw();
    else sel.innerHTML = '';
    const tree = document.getElementById('tree')!;
    for (const g of Array.from(tree.querySelectorAll('.group')))
      if (box.checked && !withSome.some((t) => g.textContent!.includes(`${t} - `))) g.remove();
    const n = box.checked ? withSome.length * 3 : 999;
    document.querySelector('.count span:nth-of-type(2)')!.textContent = `questions of ${n}`;
    document.getElementById('n')!.setAttribute('max', String(n));
    document.getElementById('slider')!.setAttribute('max', String(n));
  });
  return { chosen: () => chosen, box, asked };
}
const MARKED = { progress: 'Bookmarked questions', realExam: false, questions: 8 } as const;

describe('a test over your bookmarks', () => {
  const OWN = ['Easy', 'Review later', 'Hard', 'Last look', 'Calculation', 'By Heart'];
  it('keeps only the categories of the set, and its topics that have some', async () => {
    const b = bookmarks(OWN, ['050-01', '050-02']);
    const r = await fillNewTest(document, set({ ...MARKED, bookmarks: ['Review later', 'calculation', 'Chart'] }), fast);
    expect(b.chosen()).toEqual(['Review later', 'Calculation']);
    expect(ticked().filter((x) => x.split('-').length === 2)).toEqual(['050-01']);
    expect(r.todo).toEqual([]);
    expect(r.done.join()).toMatch(/Bookmarked questions: Review later, calculation.*no bookmarks in 050-06/);
    expect((document.getElementById('n') as HTMLInputElement).value).toBe('6');
  }, 15000);
  it('says so when nothing is saved there, and never empties the field', async () => {
    const b = bookmarks(OWN, ['050-02']);
    const r = await fillNewTest(document, set({ ...MARKED, bookmarks: ['Review later'] }), fast);
    expect(r.todo).toEqual([expect.stringMatching(/No bookmarks saved here/)]);
    expect(b.asked.every((x) => x.length)).toBe(true);
    const c = bookmarks(['Easy', 'Hard'], ['050-01', '050-06']);
    const q = await fillNewTest(document, set({ ...MARKED, bookmarks: ['Review later'] }), fast);
    expect(c.chosen()).toEqual(['Easy', 'Hard']);
    expect(q.todo.join()).toMatch(/keep only Review later/);
  }, 15000);
  it('takes the filter off again for the next set', async () => {
    const b = bookmarks(OWN, ['050-01']);
    b.box.click();
    await fillNewTest(document, set(), fast);
    expect(b.box.checked).toBe(false);
  }, 15000);
});
