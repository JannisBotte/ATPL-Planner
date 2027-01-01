// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

let store: Record<string, unknown> = {};
vi.stubGlobal('chrome', {
  storage: {
    local: {
      get: async (k: string) => (k in store ? { [k]: structuredClone(store[k]) } : {}),
      set: async (o: Record<string, unknown>) => void Object.assign(store, structuredClone(o)),
    },
  },
});
// jsdom draws nothing: every element counts as visible
Element.prototype.getClientRects = () => [{}] as unknown as DOMRectList;

const { addSubtopics, noteStudyData, watchStart } = await import('./studyWatch');
watchStart();

const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const hint = () => document.getElementById('atpl-planner-hint');
const tap = (el: Element | null | undefined) => (el as HTMLElement).click();
const FOLDED = '<button class="ntf-more">Show More Filters</button><button id="go">Start Test</button>';
const OPEN = `<div class="row"><input id="w" type="checkbox"><label for="w">Incorrectly answered</label></div>${FOLDED}`;

const form = (html: string) => {
  history.pushState(null, '', '/test');
  document.body.innerHTML = html;
};
/** ATPLQ's question page: its bookmark link opens the categories; `marks` holds what each question is in. */
let marks: Record<number, Set<string>> = {};
function draw(qid: number) {
  document.body.innerHTML = `<a id="questionBookmarkButton" class="bookmark-trigger"><i class="bi bi-bookmark"></i></a>
    <button id="bookmarkPanelButton" class="bookmark-fab"></button><div id="menu"></div>`;
  const menu = document.getElementById('menu')!;
  document.getElementById('questionBookmarkButton')!.addEventListener('click', () => {
    if (menu.innerHTML) return void (menu.innerHTML = '');
    for (const n of ['Review later', 'Last look', 'Calculation']) {
      const row = document.createElement('label');
      const set = (marks[qid] ??= new Set());
      row.innerHTML = `<input type="checkbox" ${set.has(n) ? 'checked' : ''}><span>${n}</span>`;
      row.addEventListener('change', () => void (set.has(n) ? set.delete(n) : set.add(n)));
      menu.append(row);
    }
  });
}
function start(test: number, ids: number[]) {
  history.pushState(null, '', `/study/${test}`);
  noteStudyData('/svc/api/test/gettestdetail', {
    userTest: { id: test, isExam: false },
    questionList: ids.map((id) => ({ id, answer: null, bookmarkCategoryIds: marks[id]?.size ? [1] : [] })),
  });
}
function load(qid: number, more: object = {}) {
  noteStudyData('/svc/api/question/getquestion', { question: { id: qid, ...more } });
  draw(qid);
}
const answer = (right: boolean) => noteStudyData('/svc/api/test/saveAnswer', { selectOption: right ? 'A' : 'B', trueOption: 'A' });
const button = (name: string) => [...hint()!.querySelectorAll('button')].find((b) => b.textContent === name);
const inLater = () => Object.keys(marks).filter((q) => marks[+q].has('Review later'));
const within = (name: string) => Object.keys(marks).filter((q) => marks[+q].has(name));
/** A made-up calculation in 061-02. */
const CALC = {
  subLessonId: 5,
  detail: { title: 'Given: TAS 120 kt, wind 240/30 kt. Find the ground speed.', optionA: '90 kt', optionB: '95 kt', optionC: '99 kt' },
};
const AUTO = { markConfig: { auto: true, names: { later: 'Review later', last: 'Last look' } } };

describe('a test of "Incorrectly answered"', () => {
  beforeEach(() => {
    store = structuredClone(AUTO);
    marks = {};
  });

  it('bookmarks what you get right although the next question comes at once, and nothing you get wrong', async () => {
    form(OPEN);
    tap(document.getElementById('w'));
    await wait(200);
    // folded away before Start Test
    document.body.innerHTML = FOLDED;
    tap(document.getElementById('go'));
    start(5101, [7, 8, 9]);
    load(7);
    await wait(500);
    answer(true);
    load(8);
    await wait(500);
    answer(false);
    await wait(300);
    expect(inLater()).toEqual(['7']);
    load(9);
    await wait(500);
    answer(true);
    await wait(300);
    expect(inLater()).toEqual(['7', '9']);
    expect(hint()?.textContent).toMatch(/Right on 1 of 2 days.*Saved in Review later/);
  });

  it('says and marks nothing in a test seen to be another one', async () => {
    form(OPEN);
    tap(document.getElementById('go'));
    start(5102, [7]);
    load(7);
    await wait(500);
    expect(hint()).toBeNull();
    answer(true);
    await wait(300);
    expect([hint(), inLater()]).toEqual([null, []]);
  });

  it('asks when the start says nothing, and goes on with the answer', async () => {
    start(5103, [7, 8]);
    load(7);
    await wait(500);
    tap(button('Yes'));
    await wait(500);
    expect(inLater()).toEqual(['7']);
    answer(true);
    load(8);
    await wait(500);
    expect(inLater()).toEqual(['7', '8']);
    start(5104, [9, 10]);
    load(9);
    await wait(500);
    tap(button('No'));
    load(10);
    await wait(500);
    expect(hint()).toBeNull();
  });

  it('forgets what the filter said once a saved filter is picked', async () => {
    form(`<button class="sf-item">Mine</button>${OPEN}`);
    tap(document.getElementById('w'));
    await wait(200);
    document.querySelector('.row')!.remove();
    tap(document.querySelector('.sf-item'));
    tap(document.getElementById('go'));
    start(5105, [7]);
    load(7);
    await wait(500);
    expect(hint()?.textContent).toMatch(/Is this an/);
  });

  it('takes a safe question out of Review later the next time it is on screen', async () => {
    marks = { 7: new Set(['Review later']) };
    store.questionLadder = { 7: '022-02|a-1,c+2' };
    store.plainTests = ['5106', '5107'];
    start(5106, [7, 8]);
    load(7);
    await wait(500);
    answer(true);
    load(8);
    await wait(500);
    expect(inLater()).toEqual(['7']);
    start(5107, [7]);
    load(7);
    await wait(500);
    expect(inLater()).toEqual([]);
  });

  it('says that it does not work and stays over the next question, until tapped', async () => {
    store.wrongTests = ['5109'];
    start(5109, [7, 8, 9]);
    load(7);
    document.getElementById('questionBookmarkButton')!.replaceWith(document.createElement('hr'));
    await wait(4800);
    expect(hint()?.textContent).toMatch(/not being set.*Copy details/);
    answer(true);
    const note = hint();
    noteStudyData('/svc/api/question/getquestion', { question: { id: 8 } });
    await wait();
    expect(hint()).toBe(note);
    tap(note);
    expect(hint()).toBeNull();
  }, 9000);

  it('says when this browser never heard from the planner', async () => {
    delete store.markConfig;
    store.wrongTests = ['5110'];
    start(5110, [7]);
    load(7);
    await wait(500);
    expect(hint()?.textContent).toMatch(/Open the planner once in this same browser/);
  });

  it('leaves answered questions and exams alone', async () => {
    store.questionLadder = { 7: '022-02|a-1' };
    start(5108, [7]);
    noteStudyData('/svc/api/test/gettestdetail', { userTest: { id: 5108, isExam: false }, questionList: [{ id: 7, answer: true }] });
    load(7);
    await wait(500);
    noteStudyData('/svc/api/test/gettestdetail', { userTest: { id: 5108, isExam: true }, questionList: [{ id: 7, answer: null }] });
    load(7);
    await wait(500);
    expect(inLater()).toEqual([]);
  });
});

describe('calculations and charts you get wrong', () => {
  const SORT = { markConfig: { ...AUTO.markConfig, sort: { calc: 'Calculation', chart: 'Chart' } }, atplqLessons: { 5: '061-02' } };
  beforeEach(() => {
    store = structuredClone(SORT);
    marks = {};
  });

  it('go into their category when wrong, not when right, and not in an exam', async () => {
    store.plainTests = ['5201'];
    start(5201, [7, 8, 9]);
    load(7, CALC);
    await wait(400);
    answer(false);
    await wait(400);
    expect(within('Calculation')).toEqual(['7']);
    expect(hint()?.textContent).toMatch(/A calculation.*Saved in Calculation/);
    load(8, CALC);
    await wait(400);
    answer(true);
    await wait(400);
    load(9, { subLessonId: 5, detail: { title: 'What is a rhumb line?', optionA: 'a', optionB: 'b', optionC: 'c' } });
    await wait(400);
    answer(false);
    await wait(400);
    expect(within('Calculation')).toEqual(['7']);
    noteStudyData('/svc/api/test/gettestdetail', { userTest: { id: 5201, isExam: true }, questionList: [{ id: 8, answer: null }] });
    load(8, CALC);
    await wait(300);
    answer(false);
    await wait(400);
    expect(within('Calculation')).toEqual(['7']);
  });

  it('still get Review later once right, and leave both when safe', async () => {
    marks = { 7: new Set(['Calculation']) };
    store.questionLadder = { 7: '061-02|a-1' };
    store.wrongTests = ['5202'];
    start(5202, [7]);
    load(7, CALC);
    await wait(500);
    expect([...marks[7]]).toEqual(['Calculation', 'Review later']);
    answer(false);
    await wait(500);
    expect([...marks[7]]).toEqual(['Calculation']);
    marks = { 8: new Set(['Calculation', 'Review later']) };
    store.questionLadder = { 8: '061-02|a-1,c+2' };
    start(5203, [8]);
    load(8, CALC);
    await wait(500);
    answer(true);
    await wait(800);
    expect([...marks[8]]).toEqual([]);
  });

  it('say so once when the category is missing, and do nothing when not switched on', async () => {
    store.markConfig = { ...SORT.markConfig, sort: { calc: 'Rechnen', chart: null } };
    store.plainTests = ['5204', '5205'];
    start(5204, [7]);
    load(7, CALC);
    await wait(400);
    answer(false);
    await wait(3000);
    expect(hint()?.textContent).toMatch(/Could not be saved in Rechnen/);
    store = structuredClone({ ...SORT, ...AUTO, plainTests: ['5205'] });
    start(5205, [8]);
    load(8, CALC);
    await wait(400);
    answer(false);
    await wait(400);
    expect([hint(), within('Calculation')]).toEqual([null, []]);
  }, 9000);
});

it('tells the planner which test was over your bookmarks', async () => {
  store = structuredClone(AUTO);
  form(`<div class="row"><input id="b" type="checkbox"><label for="b">Bookmarked questions</label></div>${OPEN}`);
  tap(document.getElementById('b'));
  await wait(200);
  tap(document.getElementById('go'));
  start(5301, [7]);
  await wait();
  const a = { at: '2027-01-01T10:00:00Z', subject: '061', questions: 1 } as const;
  const r = await addSubtopics([
    { ...a, id: '5301' },
    { ...a, id: '5302' },
  ]);
  expect(r!.map((x) => !!x.marked)).toEqual([true, false]);
});
