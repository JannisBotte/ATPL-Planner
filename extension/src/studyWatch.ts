/**
 * On an ATPLQ test (/study/<id>): keeps what its "Study analytics" panel shows, per topic and subtopic, with the
 * test's id, so the result read after the test gets its subtopics. Reads the panel whenever it is open and unfolds
 * its topics. Once all questions are answered, it opens the panel by itself for a moment (the score at the bottom
 * left), reads it and closes it again, once per test.
 */
import type { Attempt } from '../../src/shared/schema';
import { analyticsPanel, foldedTopics, matchNote, readPanel, studyIdOf, withSubtopics, type StudyBreakdown } from './studyAnalytics';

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

/** Attempts with the subtopics their panel showed. */
export async function addSubtopics(attempts: Attempt[] | undefined): Promise<Attempt[] | undefined> {
  if (!attempts?.length) return attempts;
  const kept = await storedBreakdowns();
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
      }
      if (!id) return;
      if (await read()) return;
      // every question answered: open the panel for a moment, read it, close it again (once per test)
      if (!opened.has(id) && /\b100\s*%\s*answered\b/i.test(document.body.innerText ?? '')) {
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
