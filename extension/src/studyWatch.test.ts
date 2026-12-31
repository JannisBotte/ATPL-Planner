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

const { noteStudyData, watchStart } = await import('./studyWatch');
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
/** A test on screen: question 7 answered right. */
async function answerRight(test: number, qid = 7) {
  history.pushState(null, '', `/study/${test}`);
  document.body.innerHTML = '';
  noteStudyData('/svc/api/test/gettestdetail', {
    userTest: { id: test, isExam: false },
    questionList: [{ id: qid, bookmarkCategoryIds: [] }],
  });
  noteStudyData('/svc/api/question/getquestion', { question: { id: qid } });
  noteStudyData('/svc/api/test/saveAnswer', { selectOption: 'A', trueOption: 'A' });
  await wait();
}

describe('a test of "Incorrectly answered"', () => {
  beforeEach(() => void (store = {}));

  it('is known also when the filters were folded away before Start Test', async () => {
    form(OPEN);
    tap(document.getElementById('w'));
    await wait(200);
    document.body.innerHTML = FOLDED;
    tap(document.getElementById('go'));
    await answerRight(5101);
    expect(hint()?.textContent).toMatch(/Right on 1 of 2 days/);
  });

  it('says nothing in a test seen to be another one', async () => {
    form(OPEN);
    tap(document.getElementById('go'));
    await answerRight(5102);
    expect(hint()).toBeNull();
  });

  it('asks when the start says nothing, and goes on with the answer', async () => {
    await answerRight(5103);
    expect(hint()?.textContent).toMatch(/Incorrectly answered/);
    tap([...hint()!.querySelectorAll('button')].find((b) => b.textContent === 'Yes'));
    await wait();
    expect(hint()?.textContent).toMatch(/Right on 1 of 2 days/);
    await answerRight(5103, 8);
    expect(hint()?.textContent).toMatch(/Right on 1 of 2 days/);
    await answerRight(5104);
    // 7 is known by now, 9 is not
    await answerRight(5104, 9);
    tap([...hint()!.querySelectorAll('button')].find((b) => b.textContent === 'No'));
    await answerRight(5104, 10);
    expect(hint()).toBeNull();
  });

  it('forgets what the filter said once a saved filter is picked', async () => {
    form(`<button class="sf-item">Mine</button>${OPEN}`);
    tap(document.getElementById('w'));
    await wait(200);
    document.querySelector('.row')!.remove();
    tap(document.querySelector('.sf-item'));
    tap(document.getElementById('go'));
    await answerRight(5105);
    expect(hint()?.textContent).toMatch(/Is this an/);
  });
});
