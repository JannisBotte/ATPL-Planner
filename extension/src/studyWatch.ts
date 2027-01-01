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
  standing,
  type Advice,
  type Ladder,
  type MarkNames,
  type MarkOp,
  type SortNames,
} from '../../src/shared/ladder';
import { questionKind, type Kind } from './questionKind';
import { savesBookmark, setBookmarks, type MarkResult } from './autoMark';
import { askHint, hideHint, showHint } from './hint';
import { asksMarked, asksWrong, startsTest, TEST_PATH } from './newTestForm';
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
  /** Where calculations and charts you get wrong go; missing: nowhere. */
  sort?: SortNames;
}
async function markConfig(): Promise<MarkConfig> {
  const v = await chrome.storage.local.get('markConfig');
  return (v.markConfig as MarkConfig | undefined) ?? { names: MARK_NAMES, auto: false };
}

const heardOfPlanner = async () => !!(await chrome.storage.local.get('markConfig')).markConfig;

/** The local day of a time, YYYY-MM-DD. */
const dayOf = (iso?: string) => {
  const d = iso ? new Date(iso) : new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const STARTS = 'startsWrong';
const WRONG = 'wrongTests';
/** Tests known not to be one. */
const PLAIN = 'plainTests';
/** Tests over your bookmarks: they come on top of a set's own tests. */
const MARKED_TESTS = 'markedTests';
/** From Start Test to the test on screen. */
const START_MS = 2 * 60_000;

/**
 * On New Test: remembers whether the test you start is one of "Incorrectly answered". The filter leaves the page when the
 * filters are folded away, so what it said last counts; a saved filter you pick can change it unseen.
 */
export function watchStart() {
  let seen: boolean | null = null;
  let marked: boolean | null = null;
  const look = () => {
    if (!TEST_PATH.test(location.pathname)) seen = marked = null;
    else {
      seen = asksWrong(document) ?? seen;
      marked = asksMarked(document) ?? marked;
    }
  };
  document.addEventListener(
    'click',
    (e) => {
      if (!(e.target instanceof Element)) return;
      look();
      if (e.target.closest('.sf-item')) seen = marked = null;
      if (startsTest(e.target)) {
        const [wrong, over] = [seen, marked];
        later(() => chrome.storage.local.set({ [STARTS]: { at: Date.now(), wrong, marked: over } }));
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
    const s = (await chrome.storage.local.get(STARTS))[STARTS] as
      { at?: number; wrong?: boolean | null; marked?: boolean | null } | undefined;
    if (!s?.at) return;
    await chrome.storage.local.set({ [STARTS]: null });
    if (Date.now() - s.at >= START_MS) return;
    if (s.marked) await enlist(MARKED_TESTS, test);
    if (s.wrong != null) await enlist(s.wrong ? WRONG : PLAIN, test);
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
let open: { id: string; exam: boolean | null; saved: Set<string>; answered: Set<string> } | null = null;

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

/**
 * ATPLQ goes to the next question the moment an answer is right, so a bookmark cannot wait for the answer: a question that
 * needs one once it is right gets it as soon as it is on screen, and loses it again when the answer is wrong (then ATPLQ
 * keeps it under "Incorrectly answered"). What is to leave a category goes the next time the question is on screen.
 */
const early = new Set<string>();
/** Questions in Calculation or Chart, by this: a bookmark they have says nothing about Review later. */
const sorted = new Set<string>();
const OFF = 'markOff';
const toTakeOff = async () => ((await chrome.storage.local.get(OFF))[OFF] ?? {}) as Record<string, string[]>;
const noteTakeOff = (qid: string, names: string[] | null) =>
  later(async () => {
    const { [qid]: old = [], ...rest } = await toTakeOff();
    const now = names && [...new Set([...old, ...names])];
    await chrome.storage.local.set({ [OFF]: Object.fromEntries([...Object.entries(rest), ...(now ? [[qid, now]] : [])].slice(-500)) });
  });

/** One bookmark after the other: two at work on the same menu would close it for each other. */
let marking: Promise<unknown> = Promise.resolve();
function mark(ops: MarkOp[], qid: string, same: () => boolean, mine = false): Promise<MarkResult> {
  const run = async (): Promise<MarkResult> => {
    if (!same()) return { ok: false, log: ['next question'] };
    const r = await setBookmarks(document, ops, { saves: () => bookmarkSaves, same, saved: !!open?.saved.has(qid), mine });
    if (r.ok) {
      if (ops[0].on) open?.saved.add(qid);
      else if (!sorted.has(qid)) open?.saved.delete(qid);
    }
    return r;
  };
  const p = marking.then(run, run);
  marking = p.catch(() => undefined);
  return p;
}
/** What happened with the bookmarks in this test, for the details to copy: steps only, no words from the page. */
let trace: string[] = [];
const note = (s: string) => void (trace = [...trace, s].slice(-12));
/** Right answers in a row that should have a bookmark and got none. */
let missed = 0;
/** Tests in which you tapped the note away. */
const quiet = new Set<string>();

/**
 * It did not work: says so once per test, and stays, as ATPLQ goes on to the next question at once.
 */
function tellFailed(test: string, text: string, log: string[]) {
  if (quiet.has(test) || open?.id !== test || open.exam !== false) return;
  const title = 'Bookmarks are not being set';
  showHint({ tone: 'hard', title, text, ops: [], done: '' }, text, [...log, '--', ...trace], () => quiet.add(test));
}

const showing = (qid: string, test: string) => () =>
  open?.id === test && open.exam === false && lastQuestion?.qid === qid && studyIdOf(location.pathname) === test;

/** For ATPLQ to draw the question it just loaded. */
const DRAW_MS = 200;

/** A question comes on screen: asks what kind of test this is if that is not known, and sets its bookmark ahead of the answer. */
async function prepareMark(qid: string, test: string, kind: KindOf = () => Promise.resolve(null)) {
  const here = showing(qid, test);
  await sleep(DRAW_MS);
  await chain;
  if (!here() || open!.answered.has(qid)) {
    note(
      `left alone: ${!open ? 'test not seen' : open.id !== test ? 'other test' : open.exam !== false ? `exam ${open.exam}` : open.answered.has(qid) ? 'answered' : 'next question'}`,
    );
    return;
  }
  const { names, auto, sort } = await markConfig();
  const off = (await toTakeOff())[qid];
  if (off && (auto || sort)) {
    if (
      !open!.saved.has(qid) ||
      (
        await mark(
          off.map((name) => ({ name, on: false })),
          qid,
          here,
        )
      ).ok
    )
      noteTakeOff(qid, null);
    return;
  }
  if (!names.later) return note('Review later not used');
  const had = open!.saved.has(qid);
  if (had) {
    // in Calculation or Chart since it was wrong: once right it needs Review later as well
    const k = sort && (await kind());
    const counted = !!(await storedLadder())[qid] || (await wrongTests()).includes(test);
    if (!auto || !k || !sort[k] || !counted) return note('has a bookmark');
    sorted.add(qid);
  }
  let l = await storedLadder();
  if (!l[qid]) {
    if (!(await wrongTests()).includes(test)) return askKind(qid, test, here);
    l = knownWrong(l, [qid]);
  }
  if (!auto) {
    note('not switched on');
    // never heard from the planner: it is not switched off, it is not known
    if (!(await heardOfPlanner()))
      tellFailed(
        test,
        'This browser does not know your planner yet. Open the planner once in this same browser, signed in, then reload this page.',
        [],
      );
    return;
  }
  // as if it were right
  const a = adviceFor([...marksOf(l[qid]).filter((m) => m[2] !== test), [dayOf(), 1, test]], false, names);
  if (a?.tone !== 'save') return note('needs none');
  const r = await mark(a.ops, qid, here);
  if (had && !(r.ok && r.changed)) return note('has a bookmark');
  note(r.ok ? 'set' : (r.log.at(-1) ?? 'failed'));
  if (r.ok) {
    early.add(`${test}:${qid}`);
    missed = 0;
  } else if (!r.log.at(-1)?.startsWith('next question'))
    tellFailed(test, `Until this is fixed: right? Save it in ${names.later} yourself.`, r.log);
}

/** A guess you bookmarked is right again on another day: out of "Review later". Says something only when it was in there. */
async function guessKnown(qid: string, name: string, here: () => boolean) {
  if ((await markedOn())[qid] === dayOf()) return;
  const r = await mark([{ name, on: false }], qid, here);
  if (!r.ok && !here()) return void noteTakeOff(qid, [name]);
  if (!r.ok || !r.changed) return;
  const text = `No longer in ${name}.`;
  if (here()) showHint({ tone: 'safe', title: 'Right again', text, ops: [], done: text });
}

/** How often a test was asked about: not more than three times when you do not answer. */
const asked = new Map<string, number>();

/**
 * A question never seen wrong, in a test whose start was not seen (folded filters, a saved filter, a test gone on with):
 * only you know whether it is one of "Incorrectly answered".
 */
async function askKind(qid: string, test: string, here: () => boolean) {
  if ((await listed(PLAIN)).includes(test)) return;
  const n = asked.get(test) ?? 0;
  if (n >= 3 || !here()) return;
  asked.set(test, n + 1);
  askHint('Is this an “Incorrectly answered” test?', 'Then what you get right here is kept for another look.', (yes) => {
    later(async () => {
      await enlist(yes ? WRONG : PLAIN, test);
      if (!yes) return;
      // the answers given before the question count, too
      const t = (await storedAnswers()).find((x) => x.id === test);
      if (t && Object.keys(t.answers).length) count(test, undefined, t.answers, t.q);
      if (here()) void prepareMark(qid, test, lastQuestion?.kind);
    });
  });
}

/** After an answer: Review later and Last look first, then Calculation and Chart. */
async function answered(l: Ladder, qid: string, test: string, right: boolean, kind: KindOf) {
  const was = open?.id === test && open.saved.has(qid);
  await advise(l, qid, test, right);
  await sortOut(l, qid, test, right, kind, was);
}

/** Says what to do with the question just answered, or does it when you want that. */
async function advise(l: Ladder, qid: string, test: string, right: boolean) {
  if (open?.id !== test || open.exam !== false) return;
  const here = showing(qid, test);
  // a bookmark on its way comes first
  await marking;
  const { names, auto } = await markConfig();
  if (open?.id !== test) return;
  const ahead = early.delete(`${test}:${qid}`);
  if (ahead && !right && names.later) await mark([{ name: names.later, on: false }], qid, here, true);
  const saved = open.saved.has(qid);
  if (right && !ahead && !saved && auto && names.later && (await wrongTests()).includes(test) && ++missed === 3)
    tellFailed(test, 'The last three right answers have no bookmark.', []);
  if (!l[qid] && right && saved && auto && names.later) return guessKnown(qid, names.later, here);
  const a: Advice | null = adviceFor(marksOf(l[qid]), saved && !ahead, names);
  if (!a) return;
  if (ahead && right) return here() ? showHint(a, a.done) : undefined;
  if (!auto || !a.ops.length) return here() ? showHint(a) : undefined;
  const r = await mark(a.ops, qid, here);
  if (here()) showHint(a, r.ok ? a.done : a.text, r.ok ? undefined : r.log);
  else if (!r.ok && !a.ops[0].on)
    noteTakeOff(
      qid,
      a.ops.map((o) => o.name),
    );
}

/** The kind of a question, once its topic is looked up. */
type KindOf = () => Promise<Kind | null>;

/** Tests in which it was said that a category is missing. */
const toldSort = new Set<string>();

/**
 * A calculation or chart you got wrong goes into that category, and out of it once it is safe. `was`: it had a
 * bookmark before this answer.
 */
async function sortOut(l: Ladder, qid: string, test: string, right: boolean, kindOf: KindOf, was: boolean) {
  const { sort } = await markConfig();
  if (!sort || open?.id !== test || open.exam !== false) return;
  const kind = await kindOf();
  note(`kind: ${kind ?? 'none'}`);
  const name = kind && sort[kind];
  if (!name) return;
  const here = showing(qid, test);
  if (right) {
    if (!was || standing(marksOf(l[qid])).stage !== 'safe') return;
    const r = await mark([{ name, on: false }], qid, here);
    if (r.ok) sorted.delete(qid);
    else if (!here()) noteTakeOff(qid, [name]);
    return;
  }
  const r = await mark([{ name, on: true }], qid, here);
  if (r.ok) sorted.add(qid);
  if (!here() || document.getElementById('atpl-planner-hint')) return;
  const title = kind === 'calc' ? 'A calculation' : 'A chart question';
  if (r.ok) {
    if (r.changed !== false) showHint({ tone: 'save', title, text: `Saved in ${name}.`, ops: [], done: '' });
  } else if (!was && !toldSort.has(test)) {
    toldSort.add(test);
    showHint(
      {
        tone: 'hard',
        title,
        text: `Could not be saved in ${name}. Is there a category with exactly this name in ATPLQ?`,
        ops: [],
        done: '',
      },
      undefined,
      [...r.log, '--', ...trace],
    );
  }
}

let lastQuestion: { qid: string; place: QuestionPlace; test: string; kind: KindOf } | null = null;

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
      if (open?.id !== t.testId) [trace, missed] = [[], 0];
      open = { id: t.testId, exam: t.exam, saved: new Set(t.saved), answered: new Set(t.answered) };
      addAnswers({ id: t.testId, q: t.q });
    }
  } else if (path.endsWith('/getquestion')) {
    const q = loadedQuestion(data);
    const test = studyIdOf(location.pathname);
    // where it belongs is looked up when needed; the question itself goes with the next one
    const kind: KindOf = async () => {
      const codes = ((await chrome.storage.local.get(CODES))[CODES] ?? {}) as Record<string, string>;
      return q && questionKind(data, placesOf({ [q.qid]: q.place }, codes)[q.qid]);
    };
    lastQuestion = q && test ? { ...q, test, kind } : null;
    hideHint();
    if (q && test) {
      addAnswers({ id: test, q: { [q.qid]: q.place } });
      void prepareMark(q.qid, test, kind);
    }
  } else if (path.endsWith('/saveanswer')) {
    const right = savedAnswer(data);
    const q = lastQuestion;
    if (right == null || !q || q.test !== studyIdOf(location.pathname)) return;
    open?.answered.add(q.qid);
    // counted before the answer is kept, so the first count of all does not find today's answer already there
    count(q.test, undefined, { [q.qid]: right }, { [q.qid]: q.place }, (l) => void answered(l, q.qid, q.test, right, q.kind));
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
  const over = await listed(MARKED_TESTS);
  attempts = attempts.map((a) => (over.includes(a.id.split(':')[0]) ? { ...a, marked: true } : a));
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
