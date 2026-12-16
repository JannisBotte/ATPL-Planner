/** ATPLQ (app.atplquestions.com): reads what the site loads and shows, including each finished test's report. */
import { attemptsFromAtplq } from './atplqTests';
import { startReader } from './reader';

startReader('atplq', { attemptsIn: attemptsFromAtplq });
