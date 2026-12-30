/** ATPLQ (app.atplquestions.com): reads what the site loads and shows, including each finished test's report. */
import { attemptsFromAtplq } from './atplqTests';
import { startReader } from './reader';
import { addSubtopics, noteStudyData, watchStart, watchStudy } from './studyWatch';

startReader('atplq', { attemptsIn: attemptsFromAtplq, enrich: addSubtopics, onData: noteStudyData });
if (window.top === window) {
  watchStart();
  watchStudy();
}
