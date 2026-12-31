import { describe, expect, it } from 'vitest';
import { partsOf, withSubtopics } from './studyAnalytics';
import { breakdownOf, lessonCodes, loadedQuestion, mergeAnswers, reportAnswers, savedAnswer, testQuestions } from './studyAnswers';

// made-up data in the shape ATPLQ loads (ids and figures only)
const userdata = {
  lessons: [
    {
      id: 22,
      name: 'Instrumentation',
      children: [
        {
          id: 2202,
          name: '022-02 - Air Data',
          children: [
            { id: 220201, name: '022-02-01 - Pressure measurement', children: [] },
            { id: 220204, name: '022-02-04 - Altimeter', children: [] },
          ],
        },
      ],
    },
  ],
};
const codes = lessonCodes(userdata)!;

describe('subtopics counted from the answers ATPLQ saves', () => {
  it('reads the subject tree, a test’s questions, the question loaded and the answer saved', () => {
    expect(codes).toEqual({ '2202': '022-02', '220201': '022-02-01', '220204': '022-02-04' });
    expect(
      testQuestions({
        userTest: { id: 900 },
        questionList: [
          { id: 1, subLessonId: 2202, thirdSubLessonId: 220201 },
          { id: 2, subLessonId: 2202 },
        ],
      }),
    ).toEqual({
      testId: '900',
      q: { '1': { third: 220201, sub: 2202 }, '2': { third: undefined, sub: 2202 } },
      exam: null,
      saved: [],
      answered: [],
    });
    expect(loadedQuestion({ question: { id: 3, subLessonId: 2202, thirdSubLessonId: 220204 } })).toEqual({
      qid: '3',
      place: { third: 220204, sub: 2202 },
    });
    expect(savedAnswer({ answer: true, hasAnswered: true, selectOption: 'B', trueOption: 'B', success: true })).toBe(true);
    expect(savedAnswer({ answer: false, hasAnswered: true, selectOption: 'A', trueOption: 'C', success: true })).toBe(false);
    expect(savedAnswer({ ok: true })).toBeNull();
  });

  it('knows an exam from a study test, and which questions have a bookmark', () => {
    const t = (userTest: object) =>
      testQuestions({
        userTest: { id: 900, ...userTest },
        questionList: [
          { id: 1, bookmarkCategoryIds: [4] },
          { id: 2, bookmarkCategoryIds: [] },
        ],
      });
    expect(t({ isExam: false })).toMatchObject({ exam: false, saved: ['1'] });
    expect(t({ isExam: true })?.exam).toBe(true);
    expect(t({ isExam: false, isSecureExam: true })?.exam).toBe(true);
  });

  it('takes every answered question from the report, not the unanswered ones', () => {
    const r = reportAnswers({
      test: { id: 900 },
      questionList: [
        { id: 1, answer: true, selectOption: 'A', trueOption: 'A', subLessonId: 2202 },
        { id: 2, answer: false, selectOption: 'C', trueOption: 'D', subLessonId: 2202 },
        { id: 3, answer: false, selectOption: '', trueOption: 'B', subLessonId: 2202 },
      ],
    });
    expect(r?.answers).toEqual({ '1': true, '2': false });
  });

  it('gives the test’s parts per subtopic, and what has no subtopic stays on the topic', () => {
    let t = mergeAnswers(undefined, {
      id: '900',
      at: '2026-12-22T14:00:00.000Z',
      q: { '1': { third: 220201, sub: 2202 }, '2': { third: 220201, sub: 2202 }, '3': { third: 220204, sub: 2202 }, '4': { sub: 2202 } },
    });
    t = mergeAnswers(t, { id: '900', at: '2026-12-22T14:05:00.000Z', answers: { '1': true, '2': false, '3': true, '4': true } });
    const b = breakdownOf(t, codes)!;
    expect(b.source).toBe('answers');
    expect(partsOf(b.rows)).toEqual([
      { id: '022-02', questions: 1, correct: 1 },
      { id: '022-02-01', questions: 2, correct: 1 },
      { id: '022-02-04', questions: 1, correct: 1 },
    ]);
    // and the finished test gets them, as its figures add up
    const a = withSubtopics({ id: '900', at: '2026-12-22T14:06:00.000Z', subject: '022', questions: 4, correct: 3, topics: ['022-02'] }, [
      b,
    ]);
    expect(a.subtopics).toEqual(['022-02-01', '022-02-04']);
  });

  it('gives nothing when a question’s place is not known', () => {
    const t = mergeAnswers(undefined, { id: '901', at: '2026-12-22T14:00:00.000Z', answers: { '7': true } });
    expect(breakdownOf(t, codes)).toBeNull();
  });
});
