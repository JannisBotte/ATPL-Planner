/** ATPLQ (app.atplquestions.com): reads what the site loads and shows, including each finished test's report. */
import { attemptsFromAtplq } from './atplqTests';
import { startReader } from './reader';
import { addSubtopics, watchStudy } from './studyWatch';

startReader('atplq', { attemptsIn: attemptsFromAtplq, enrich: addSubtopics });
if (window.top === window) watchStudy();
