// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import type { Attempt } from '../../src/shared/schema';
import {
  analyticsPanel,
  foldedTopics,
  matchNote,
  partsOf,
  readPanel,
  readingSummary,
  studyIdOf,
  withSubtopics,
  type StudyBreakdown,
} from './studyAnalytics';

/** A made-up "Study analytics" panel like ATPLQ's: score, counts, then topics that unfold into subtopics. */
function panel(open = true) {
  document.body.innerHTML = `
    <main><p>Question 1 of 12</p><div class="score-ring">75%</div></main>
    <aside class="sidebar">
      <div class="head"><span>Study analytics</span><small>010 - Air Law</small><button aria-label="Close">×</button></div>
      <div><b>75%</b> SCORE SO FAR <span>Above the pass mark</span></div>
      <div><b>9</b> Correct</div><div><b>3</b> Wrong</div><div><b>0</b> Unanswered</div>
      <p>ALL 12 QUESTIONS</p><p>Correct so far: 9 / 12</p><p>BY SUBTOPIC</p>
      <div class="topic">
        <div class="row"><span>010-05 - Rules of the Air According to ICAO Annex 2 and SERA</span><span>67%</span>
          <i class="bi ${open ? 'bi-chevron-up' : 'bi-chevron-down'}" id="t1"></i>
          <div><span>✓ 6 correct</span> <span>✗ 3 wrong</span> <span>0 left</span></div></div>
        ${
          open
            ? `<div class="subs">
          <div class="row"><span>010-05-01 - Overview of ICAO Annex 2 and SERA (Commission Implementing Regulation…</span><span>50%</span>
            <div><span>✓ 2 correct</span><span>✗ 2 wrong</span><span>0 left</span></div></div>
          <div class="row"><span>010-05-02 - Rules of the Air</span><span>80%</span>
            <div><span>✓ 4 correct</span><span>✗ 1 wrong</span><span>0 left</span></div></div></div>`
            : ''
        }
      </div>
      <div class="topic">
        <div class="row"><span>010-06 - Aircraft Operations</span><span>100%</span><i class="bi bi-chevron-down" id="t2"></i>
          <div><span>✓ 3 correct</span><span>✗ 0 wrong</span><span>0 left</span></div></div>
      </div>
    </aside>`;
}

const attempt = (p: Partial<Attempt> = {}): Attempt => ({
  id: '4711',
  at: '2026-12-21T20:30:00.000Z',
  subject: '010',
  questions: 12,
  correct: 9,
  topics: ['010-05', '010-06'],
  parts: [
    { id: '010-05', questions: 9, correct: 6 },
    { id: '010-06', questions: 3, correct: 3 },
  ],
  ...p,
});
const seen = (p: Partial<StudyBreakdown> = {}): StudyBreakdown => ({
  id: '4711',
  at: '2026-12-21T20:10:00.000Z',
  subject: '010',
  rows: readPanel(analyticsPanel(document)!),
  ...p,
});

describe('ATPLQ’s Study analytics panel', () => {
  beforeEach(() => panel());

  it('finds the panel and reads topics and unfolded subtopics', () => {
    const p = analyticsPanel(document)!;
    expect(p.className).toBe('sidebar');
    expect(readPanel(p)).toEqual([
      { id: '010-05', correct: 6, wrong: 3, left: 0 },
      { id: '010-05-01', correct: 2, wrong: 2, left: 0 },
      { id: '010-05-02', correct: 4, wrong: 1, left: 0 },
      { id: '010-06', correct: 3, wrong: 0, left: 0 },
    ]);
  });

  it('gives subtopics where shown and the topic where not', () => {
    expect(partsOf(readPanel(analyticsPanel(document)!))).toEqual([
      { id: '010-05-01', questions: 4, correct: 2 },
      { id: '010-05-02', questions: 5, correct: 4 },
      { id: '010-06', questions: 3, correct: 3 },
    ]);
  });

  it('names the folded topics to unfold, not the open ones', () => {
    expect(foldedTopics(analyticsPanel(document)!).map((e) => e.id)).toEqual(['t2']);
    panel(false);
    expect(foldedTopics(analyticsPanel(document)!).map((e) => e.id)).toEqual(['t1', 't2']);
  });

  it('takes the test’s id from the address', () => {
    expect(studyIdOf('/study/53870156')).toBe('53870156');
    expect(studyIdOf('/test')).toBeNull();
  });

  it('adds the subtopics to the finished test by its id', () => {
    const a = withSubtopics(attempt(), [seen()]);
    expect(a.subtopics).toEqual(['010-05-01', '010-05-02']);
    expect(a.parts).toEqual([
      { id: '010-05-01', questions: 4, correct: 2 },
      { id: '010-05-02', questions: 5, correct: 4 },
      { id: '010-06', questions: 3, correct: 3 },
    ]);
    expect(a.topics).toEqual(['010-05', '010-06']);
  });

  it('or by subject, answers and time when the ids differ, and never when the figures do not add up', () => {
    expect(withSubtopics(attempt({ id: '999' }), [seen()]).subtopics).toEqual(['010-05-01', '010-05-02']);
    expect(withSubtopics(attempt({ id: '999', correct: 8 }), [seen()]).subtopics).toBeUndefined();
    expect(withSubtopics(attempt({ id: '999', questions: 20 }), [seen()]).subtopics).toBeUndefined();
    // read long before the test ended: another test
    expect(withSubtopics(attempt({ id: '999' }), [seen({ at: '2026-12-20T08:00:00.000Z' })]).subtopics).toBeUndefined();
  });

  it('also to a dashboard line, timed at the test’s start, whose right answers come from a rounded score', () => {
    // the dashboard gives the start, before the panel was read, and 9 of 12 as 70 %: about 8
    const line = attempt({ id: '999', at: '2026-12-21T19:50:00.000Z', correct: 8, partial: true, topics: ['010-05'] });
    const a = withSubtopics(line, [seen()]);
    expect(a.subtopics).toEqual(['010-05-01', '010-05-02']);
    expect(a.correct).toBe(9);
    // a test's own report is exact
    expect(withSubtopics(attempt({ id: '999', correct: 8 }), [seen()]).subtopics).toBeUndefined();
    expect(withSubtopics({ ...line, correct: 7 }, [seen()]).subtopics).toBeUndefined();
  });

  it('says for the diagnostics what was read and why a test got its subtopics or not', () => {
    expect(readingSummary(seen())).toMatchObject({ id: '4711', subtopics: 2, answered: 12, correct: 9, topicsOnly: ['010-06'] });
    expect(matchNote(attempt(), [seen()])).toBe('matched (2 subtopics)');
    expect(matchNote(attempt({ id: '999', correct: 8 }), [seen()])).toBe(
      "not matched; reading 4711: 12 answered, 9 correct, 2 subtopics, -20 min from the test's time",
    );
    expect(matchNote(attempt(), [])).toBe('no Study analytics reading kept');
  });
});
