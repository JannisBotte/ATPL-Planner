import { describe, expect, it } from 'vitest';
import { mergeAttempts } from '../../src/shared/schema';
import { attemptsFromAtplq } from './atplqTests';

// made-up data in the shape ATPLQ's web app loads
const report = {
  test: {
    id: 900001,
    name: 'Practice 021',
    startDate: '2027-01-05T19:00:00',
    endDate: '2027-01-05T19:42:00',
    finish: true,
    isExam: false,
    questionCount: 20,
    trueAnswerCount: 14,
    falseAnswerCount: 4,
    testTimeSecondCount: '2520',
  },
  chart: [
    { lessonName: '021-01 - System Design, Loads, Stresses, Maintenance', questionCount: 12, correctSum: 9, wrongSum: 2, unansweredSum: 1 },
    { lessonName: '021-04 - Landing Gear, Wheels, Tyres, Brakes', questionCount: 8, correctSum: 5, wrongSum: 2, unansweredSum: 1 },
  ],
  isResultsHidden: false,
};

describe('ATPLQ tests', () => {
  it('reads a finished test from its report, with its end time and topics', () => {
    expect(attemptsFromAtplq(report)).toEqual([
      {
        id: '900001',
        at: new Date('2027-01-05T19:42:00').toISOString(),
        subject: '021',
        questions: 18,
        correct: 14,
        topics: ['021-01', '021-04'],
        subtopics: undefined,
        kind: 'practice',
        name: 'Practice 021',
        minutes: 42,
      },
    ]);
  });

  it('leaves out unfinished tests and hidden results', () => {
    expect(attemptsFromAtplq({ ...report, test: { ...report.test, finish: false } })).toEqual([]);
    expect(attemptsFromAtplq({ ...report, isResultsHidden: true })).toEqual([]);
  });

  it('takes the dashboard list as partial tests, and a report of the same test wins', () => {
    const dash = {
      report: {
        studyList: [
          { testId: 900001, createDate: '2027-01-05T19:00:00', isExam: false, lessonName: '021 - Airframe', questionCount: 20, y: 70 },
        ],
        examList: [],
      },
    };
    const partial = attemptsFromAtplq(dash);
    expect(partial).toEqual([expect.objectContaining({ id: '900001', subject: '021', questions: 20, correct: 14, partial: true })]);
    const full = attemptsFromAtplq(report);
    expect(mergeAttempts(full, partial)![0].partial).toBeUndefined();
    expect(mergeAttempts(partial, full)![0].questions).toBe(18);
  });
});
