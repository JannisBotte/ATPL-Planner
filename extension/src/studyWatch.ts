/**
 * On an ATPLQ test (/study/<id>): keeps what its "Study analytics" panel shows, per topic and subtopic, with the
 * test's id, so the result read after the test gets its subtopics. Reads the panel whenever it is open and unfolds
 * its topics. Once all questions are answered, it opens the panel by itself for a moment (the score at the bottom
 * left), reads it and closes it again, once per test.
 */
import type { Attempt } from '../../src/shared/schema';
import {
  addToLadder,
  adviceFor,
  knownWrong,
  MARK_NAMES,
  marksOf,
  readLadder,
  type Advice,
  type Ladder,
  type MarkNames,
} from '../../src/shared/ladder';
import { savesBookmark, setBookmarks } from './autoMark';
import { askHint, hideHint, showHint } from './hint';
import { asksWrong, startsTest, TEST_PATH } from './newTestForm';
import {
  analyticsPanel,
  foldedTopics,
  inOpenTest,
  matchNote,
  readPanel,
  studyIdOf,
  withSubtopics,
  type StudyBreakdown,
} from './studyAnalytics';
import {
  breakdownOf,
  lessonCodes,
  loadedQuestion,
  mergeAnswers,
  reportAnswers,
  savedAnswer,
  testQuestions,
  type QuestionPlace,
  type TestAnswers,
} from './studyAnswers';

const KEY = 'studyParts';
const KEEP = 40;

export async function storedBreakdowns(): Promise<StudyBreakdown[]> {
  const v = await chrome.storage.local.get(KEY);
  return Array.isArray(v[KEY]) ? (v[KEY] as StudyBreakdown[]) : [];
}

async function keep(b: StudyBreakdown) {
  const all = (await storedBreakdowns()).filter((x) => x.id !== b.id);
  await chrome.storage.local.set({ [KEY]: [b, ...all].slice(0, KEEP) });
}

const NOTES = 'studyMatch';

/** How the latest tests fared, for the popup's details: figures and ids only. */
export async function matchNotes(): Promise<unknown[]> {
  const v = await chrome.storage.local.get(NOTES);
  return Array.isArray(v[NOTES]) ? v[NOTES] : [];
}

const ANSWERS = 'studyAnswers';
const CODES = 'atplqLessons';

async function storedAnswers(): Promise<TestAnswers[]> {
  const v = await chrome.storage.local.get(ANSWERS);
  return Array.isArray(v[ANSWERS]) ? (v[ANSWERS] as TestAnswers[]) : [];
}

/** The tests' answers counted per subtopic, in the panel's form. */
async function answerBreakdowns(): Promise<StudyBreakdown[]> {
  const [tests, v] = await Promise.all([storedAnswers(), chrome.storage.local.get(CODES)]);
  const codes = (v[CODES] ?? {}) as Record<string, string>;
  return tests.map((t) => breakdownOf(t, codes)).filter((b): b is StudyBreakdown => !!b);
}

// writes one after the other, so two answers in quick succession both stay
let chain: Promise<unknown> = Promise.resolve();
const later = (f: () => Promise<unknown>) => (chain = chain.then(f, f));

function addAnswers(add: Partial<TestAnswers> & { id: string }) {
  later(async () => {
    const all = await storedAnswers();
    const next = mergeAnswers(
      all.find((t) => t.id === add.id),
      { ...add, at: new Date().toISOString() },
    );
    await chrome.storage.local.set({ [ANSWERS]: [next, ...all.filter((t) => t.id !== add.id)].slice(0, KEEP) });
  });
}

const LADDER = 'questionLadder';

/** Every question that was wrong once, with its answers since. Starts with the tests already kept. */
export async function storedLadder(): Promise<Ladder> {
  const v = await chrome.storage.local.get(LADDER);
  if (v[LADDER]) return readLadder(v[LADDER]);
  const [tests, c] = await Promise.all([storedAnswers(), chrome.storage.local.get(CODES)]);
  const codes = (c[CODES] ?? {}) as Record<string, string>;
  return tests.reduce((l, t) => addToLadder(l, t.id, dayOf(t.at), t.answers, placesOf(t.q, codes)), {} as Ladder);
}

const placesOf = (q: Record<string, QuestionPlace>, codes: Record<string, string>) =>
  Object.fromEntries(Object.entries(q).map(([id, p]) => [id, codes[String(p.third)] ?? codes[String(p.sub)]]));

/** What the planner said: your names for the categories, and whether to set the bookmarks for you. */
export interface MarkConfig {
  names: MarkNames;
  auto: boolean;
}
async function markConfig(): Promise<MarkConfig> {
  const v = await chrome.storage.local.get('markConfig');
  return (v.markConfig as MarkConfig | undefined) ?? { names: MARK_NAMES, auto: false };
}

/** The local day of a time, YYYY-MM-DD. */
const dayOf = (iso?: string) => {
  const d = iso ? new Date(iso) : new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const STARTS = 'startsWrong';
const WRONG = 'wrongTests';
/** Tests known not to be one. */
const PLAIN = 'plainTests';
/** From Start Test to the test on screen. */
const START_MS = 2 * 60_000;

/**
 * On New Test: remembers whether the test you start is one of "Incorrectly answered". The filter leaves the page when the
 * filters are folded away, so what it said last counts; a saved filter you pick can change it unseen.
 */
export function watchStart() {
  let seen: boolean | null = null;
  const look = () => {
    if (!TEST_PATH.test(location.pathname)) seen = null;
    else seen = asksWrong(document) ?? seen;
  };
  document.addEventListener(
    'click',
    (e) => {
      if (!(e.target instanceof Element)) return;
      look();
      if (e.target.closest('.sf-item')) seen = null;
      if (startsTest(e.target)) {
        const wrong = seen;
        later(() => chrome.storage.local.set({ [STARTS]: { at: Date.now(), wrong } }));
      }
      // the tap itself may tick the filter
      window.setTimeout(look, 150);
    },
    true,
  );
}
const listed = async (key: string) => ((await chrome.storage.local.get(key))[key] ?? []) as string[];
const enlist = async (key: string, test: string) =>
  chrome.storage.local.set({ [key]: [test, ...(await listed(key)).filter((t) => t !== test)].slice(0, KEEP) });
const wrongTests = () => listed(WRONG);
/** The first test opened after that is the one. */
function noteStarted(test: string) {
  later(async () => {
    const s = (await chrome.storage.local.get(STARTS))[STARTS] as { at?: number; wrong?: boolean | null } | undefined;
    if (!s?.at) return;
    await chrome.storage.local.set({ [STARTS]: null });
    if (Date.now() - s.at < START_MS && s.wrong != null) await enlist(s.wrong ? WRONG : PLAIN, test);
  });
}

/** Counts answers per question; `then` gets the state afterwards. */
function count(
  test: string,
  at: string | undefined,
  answers: Record<string, boolean>,
  q: Record<string, QuestionPlace>,
  then?: (l: Ladder) => void,
) {
  later(async () => {
    const codes = ((await chrome.storage.local.get(CODES))[CODES] ?? {}) as Record<string, string>;
    const places = placesOf(q, codes);
    const old = await storedLadder();
    const known = (await wrongTests()).includes(test) ? knownWrong(old, Object.keys(answers), places) : old;
    const next = addToLadder(known, test, dayOf(at), answers, places);
    await chrome.storage.local.set({ [LADDER]: next });
    then?.(next);
  });
}

/** The test on screen: only in one known to be no exam is anything said about an answer. */
let open: { id: string; exam: boolean | null; saved: Set<string> } | null = null;

/** Bookmarks the site saved since this page was opened. */
let bookmarkSaves = 0;

const MARKED = 'markedOn';
/** The day a question got a bookmark on this device: what was guessed today is not known the same day. */
const markedOn = async () => ((await chrome.storage.local.get(MARKED))[MARKED] ?? {}) as Record<string, string>;
function noteMarked(qid: string) {
  later(async () => {
    const { [qid]: _, ...old } = await markedOn();
    await chrome.storage.local.set({ [MARKED]: Object.fromEntries([...Object.entries(old), [qid, dayOf()]].slice(-500)) });
  });
}

/** A guess you bookmarked is right again on another day: out of "Review later". Says something only when it was in there. */
async function guessKnown(qid: string, later: string, here: () => boolean) {
  if ((await markedOn())[qid] === dayOf() || !here()) return;
  const r = await setBookmarks(document, [{ name: later, on: false }], { saves: () => bookmarkSaves, same: here, saved: true });
  if (!r.ok || !r.changed) return;
  const text = `No longer in ${later}.`;
  if (here()) showHint({ tone: 'safe', title: 'Right again', text, ops: [], done: text });
}

/** How often a test was asked about: not more than three times when you do not answer. */
const asked = new Map<string, number>();

/**
 * A right answer to a question never seen wrong, in a test whose start was not seen (folded filters, a saved filter, a
 * test gone on with): only you know whether it is one of "Incorrectly answered".
 */
async function askKind(qid: string, test: string, here: () => boolean) {
  if ([...(await wrongTests()), ...(await listed(PLAIN))].includes(test)) return;
  const n = asked.get(test) ?? 0;
  if (n >= 3 || !here()) return;
  asked.set(test, n + 1);
  askHint('Is this an “Incorrectly answered” test?', 'Then what you get right here is kept for another look.', (yes) => {
    later(async () => {
      await enlist(yes ? WRONG : PLAIN, test);
      const t = yes ? (await storedAnswers()).find((x) => x.id === test) : undefined;
      // the answers given before the question count, too
      if (t) count(test, undefined, t.answers, t.q, (l) => void advise(l, qid, test, true));
    });
  });
}

/** Says what to do with the question just answered, or does it when you want that. */
async function advise(l: Ladder, qid: string, test: string, right: boolean) {
  const here = () => open?.id === test && open.exam === false && lastQuestion?.qid === qid && studyIdOf(location.pathname) === test;
  if (!here()) return;
  const { names, auto } = await markConfig();
  const saved = open!.saved.has(qid);
  const a: Advice | null = adviceFor(marksOf(l[qid]), saved, names);
  if (!l[qid] && right && saved && auto && names.later) return guessKnown(qid, names.later, here);
  if (!l[qid] && right && !saved && names.later) return askKind(qid, test, here);
  if (!a || !here()) return;
  if (!auto || !a.ops.length) return showHint(a);
  const r = await setBookmarks(document, a.ops, { saves: () => bookmarkSaves, same: here, saved });
  if (r.ok) {
    if (a.ops[0].on) open?.saved.add(qid);
    else open?.saved.delete(qid);
  }
  if (here()) showHint(a, r.ok ? a.done : a.text, r.ok ? undefined : r.log);
}

let lastQuestion: { qid: string; place: QuestionPlace; test: string } | null = null;

/** Data the site loaded: the subject tree, a test's questions, the answer just given, a test's report. */
export function noteStudyData(url: string, data: unknown) {
  const path = url.toLowerCase();
  if (savesBookmark(path) && !(data && typeof data === 'object' && 'success' in data && data.success === false)) {
    bookmarkSaves++;
    if (lastQuestion) noteMarked(lastQuestion.qid);
  }
  if (path.endsWith('/getuserdata')) {
    const codes = lessonCodes(data);
    if (codes) later(() => chrome.storage.local.set({ [CODES]: codes }));
  } else if (path.endsWith('/gettestdetail')) {
    const t = testQuestions(data);
    if (t) {
      noteStarted(t.testId);
      open = { id: t.testId, exam: t.exam, saved: new Set(t.saved) };
      addAnswers({ id: t.testId, q: t.q });
    }
  } else if (path.endsWith('/getquestion')) {
    const q = loadedQuestion(data);
    const test = studyIdOf(location.pathname);
    lastQuestion = q && test ? { ...q, test } : null;
    hideHint();
    if (q && test) addAnswers({ id: test, q: { [q.qid]: q.place } });
  } else if (path.endsWith('/saveanswer')) {
    const right = savedAnswer(data);
    const q = lastQuestion;
    if (right == null || !q || q.test !== studyIdOf(location.pathname)) return;
    // counted before the answer is kept, so the first count of all does not find today's answer already there
    count(q.test, undefined, { [q.qid]: right }, { [q.qid]: q.place }, (l) => void advise(l, q.qid, q.test, right));
    addAnswers({ id: q.test, answers: { [q.qid]: right } });
  } else if (path.endsWith('/getreportdetail')) {
    const r = reportAnswers(data);
    if (r && Object.keys(r.answers).length) {
      count(r.testId, r.at, r.answers, r.q);
      addAnswers({ id: r.testId, answers: r.answers, q: r.q });
    }
  }
}

/** Everything known per test: counted from the answers first, then what the panel showed. */
export async function allBreakdowns(): Promise<StudyBreakdown[]> {
  return [...(await answerBreakdowns()), ...(await storedBreakdowns())];
}

/** Attempts with their subtopics: from the answers counted during the test, else from the panel. */
export async function addSubtopics(attempts: Attempt[] | undefined): Promise<Attempt[] | undefined> {
  if (!attempts?.length) return attempts;
  await chain;
  const kept = await allBreakdowns();
  // the newest tests, and why each got its subtopics or not
  const notes = [...attempts]
    .sort((x, y) => (x.at < y.at ? 1 : -1))
    .slice(0, 12)
    .map((a) => ({
      id: a.id,
      at: a.at,
      subject: a.subject,
      questions: a.questions,
      correct: a.correct,
      partial: !!a.partial,
      note: matchNote(a, kept),
    }));
  await chrome.storage.local.set({ [NOTES]: notes }).catch(() => undefined);
  return kept.length ? attempts.map((a) => withSubtopics(a, kept)) : attempts;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const text = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();

/** The score at the bottom left that opens the panel: a small fixed element with just "80%". */
function scoreButton(doc: Document): HTMLElement | null {
  const h = doc.defaultView?.innerHeight ?? 800;
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>('button, [role=button], a, div, span'))) {
    if (!/^\d{1,3}\s*%$/.test(text(el)) || el.children.length > 4) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.width < 140 && r.left < 160 && r.top > h - 220) return el.closest<HTMLElement>('button, [role=button], a') ?? el;
  }
  return null;
}

function closeButton(panel: HTMLElement): HTMLElement | null {
  return (
    panel
      .querySelector<HTMLElement>('[aria-label*="close" i], .btn-close, button .bi-x, button .bi-x-lg')
      ?.closest<HTMLElement>('button') ??
    Array.from(panel.querySelectorAll<HTMLElement>('button')).find((b) => /^[×✕x]$/i.test(text(b))) ??
    null
  );
}

export function watchStudy() {
  let id: string | null = null;
  let last = '';
  const unfolded = new Set<string>();
  const opened = new Set<string>();
  let busy = false;

  const read = async () => {
    const panel = analyticsPanel(document);
    if (!panel || !id) return false;
    // unfold each topic once, so its subtopics show
    for (const el of foldedTopics(panel)) {
      const k = `${id}:${text(el.parentElement ?? el).slice(0, 12)}`;
      if (unfolded.has(k)) continue;
      unfolded.add(k);
      el.click();
      await sleep(250);
    }
    const rows = readPanel(panel);
    if (!rows.length) return true;
    const subject = rows[0].id.slice(0, 3);
    const key = JSON.stringify(rows);
    if (key !== last) {
      last = key;
      await keep({ id, at: new Date().toISOString(), subject, rows });
    }
    return true;
  };

  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const now = studyIdOf(location.pathname);
      if (now !== id) {
        id = now;
        last = '';
        hideHint();
      }
      if (!id) return;
      if (await read()) return;
      // every question answered: open the panel for a moment, read it, close it again (once per test)
      if (!opened.has(id) && !inOpenTest(location.pathname, document.body.innerText ?? '')) {
        opened.add(id);
        const btn = scoreButton(document);
        if (!btn) return;
        btn.click();
        for (let i = 0; i < 10 && !analyticsPanel(document); i++) await sleep(200);
        await read();
        await sleep(300);
        await read();
        const panel = analyticsPanel(document);
        if (panel) closeButton(panel)?.click();
      }
    } finally {
      busy = false;
    }
  };

  window.setInterval(() => void tick(), 2000);
  void tick();
}
