/**
 * The Safari bookmark "ATPL Prepare" for iPad and iPhone, where browser extensions are not at hand: tapped on
 * ATPLQ's New Test page, it takes the set the planner copied (Paste) and fills in the form the same way the
 * extension does. Start Test stays yours to click. Runs only when you tap it; keeps nothing.
 */
import { decodeSet } from '../../src/shared/prepareCode';
import type { PreparedSet } from '../../src/shared/schema';
import { note, showResult } from './banner';
import { fillNewTest, isNewTestPage, newTestLink, openNewTest } from './newTestForm';

async function pasted(): Promise<PreparedSet | null> {
  try {
    const set = decodeSet(await navigator.clipboard.readText());
    if (set) return set;
  } catch {
    // no clipboard access: ask instead
  }
  const typed = window.prompt('Paste the set from the planner (tap Prepare in ATPLQ there first):');
  return typed ? decodeSet(typed) : null;
}

(async () => {
  // the set first: Safari allows Paste only right after the tap
  const set = await pasted();
  if (set && !isNewTestPage(document)) {
    if (!newTestLink(document)) {
      // no menu at hand: New Test is at /test (logged out, ATPLQ shows its login first)
      note('ATPL Planner', 'Opening New Test… Tap ATPL Prepare once more there (log in first if ATPLQ asks).', 'ok');
      location.assign(`${location.origin}/test`);
      return;
    }
    note('ATPL Planner', 'Opening New Test… If the form does not fill in, tap ATPL Prepare once more there.', 'ok');
    if (!(await openNewTest(document))) return;
  }
  if (!set) {
    note('ATPL Planner', 'No set found. In the planner, tap Prepare in ATPLQ on the set, then come back and tap ATPL Prepare.', 'warn');
    return;
  }
  showResult(set, await fillNewTest(document, set));
})();
