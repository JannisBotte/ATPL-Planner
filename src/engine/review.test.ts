import { describe, expect, it } from 'vitest';
import { addDays } from '../domain/dates';
import { defaultState, reviewConfig } from '../domain/defaults';
import type { TopicModel } from './model';
import { AFTER_LESSON_DAYS, dueOn, recentLesson, reviewsPaused, reviewSize } from './review';

const D0 = '2027-01-04';

// a made-up topic practised on the given days (offsets from D0)
function topic(practices: [number, number | null][], extra: Partial<TopicModel> = {}): TopicModel {
  const ps = practices.map(([day, pct]) => ({ date: addDays(D0, day), pct, questions: 20 }));
  return {
    id: '050-01',
    subject: '050',
    total: 200,
    seen: 40,
    subTotal: {},
    subSeen: {},
    practices: ps,
    lastPractice: ps.at(-1)?.date ?? null,
    wrongOpen: 0,
    score: ps.at(-1)?.pct ?? null,
    ...extra,
  };
}

describe('recentLesson', () => {
  it('keeps a lesson for a few days only', () => {
    expect(recentLesson(D0, D0)).toBe(D0);
    expect(recentLesson(D0, addDays(D0, AFTER_LESSON_DAYS))).toBe(D0);
    expect(recentLesson(D0, addDays(D0, AFTER_LESSON_DAYS + 1))).toBeNull();
    expect(recentLesson(null, D0)).toBeNull();
  });
});

describe('dueOn', () => {
  it('is due after the first gap and counts the days it is overdue', () => {
    const m = topic([[0, 80]]);
    expect(dueOn(m, null, D0)).toBeNull();
    expect(dueOn(m, null, addDays(D0, 1))).toMatchObject({ step: 0, overdue: 0, dueDate: addDays(D0, 1), afterLesson: null });
    expect(dueOn(m, null, addDays(D0, 4))).toMatchObject({ overdue: 3, dueDate: addDays(D0, 1) });
  });

  it('reviews a lesson the day after it, not on the day itself', () => {
    const m = topic([[0, 80]]);
    const lesson = addDays(D0, 10);
    expect(dueOn(m, lesson, lesson)).toBeNull();
    expect(dueOn(m, lesson, addDays(lesson, 1))).toMatchObject({ step: 0, afterLesson: lesson, dueDate: addDays(lesson, 1) });
  });

  it('forgets a lesson that is too old and follows the ladder again', () => {
    const m = topic([[0, 80]]);
    const lesson = addDays(D0, 2);
    const r = dueOn(m, lesson, addDays(lesson, AFTER_LESSON_DAYS + 1));
    expect(r?.afterLesson).toBeNull();
    expect(r?.dueDate).toBe(addDays(D0, 1));
  });

  it('brings a topic back sooner when an exam is close', () => {
    const m = topic([
      [0, 95],
      [3, 95],
      [10, 95],
    ]);
    const far = dueOn(m, null, addDays(D0, 40));
    const near = dueOn(m, null, addDays(D0, 40), reviewConfig({}), addDays(D0, 16));
    expect(near!.dueDate < far!.dueDate).toBe(true);
    expect(near!.dueDate <= addDays(D0, 14)).toBe(true);
  });
});

describe('reviewSize', () => {
  it('asks for fewer questions higher up the ladder and more after a weak score', () => {
    expect(reviewSize(topic([[0, 80]]), 0)).toBe(15);
    expect(reviewSize(topic([[0, 80]]), 2)).toBe(10);
    expect(reviewSize(topic([[0, 60]]), 0)).toBe(20);
    expect(reviewSize(topic([[0, 60]]), 3)).toBe(15);
  });

  it('covers the open wrong answers, up to 30', () => {
    expect(reviewSize(topic([[0, 80]], { wrongOpen: 12 }), 2)).toBe(20);
    expect(reviewSize(topic([[0, 80]], { wrongOpen: 2 }), 0)).toBe(15);
    expect(reviewSize(topic([[0, 80]], { wrongOpen: 200 }), 0)).toBe(30);
  });
});

describe('reviewConfig', () => {
  it('keeps settings in their range and falls back to the standard ladder', () => {
    expect(reviewConfig({}).intervals).toEqual([1, 3, 7, 14, 30]);
    expect(reviewConfig({ review: { preset: 'standard', keepMark: 99 } }).keepMark).toBe(90);
    expect(reviewConfig({ review: { preset: 'standard', keepMark: 40 } }).keepMark).toBe(60);
    expect(reviewConfig({ review: { preset: 'standard', afterMiss: 'restart' } }).afterMiss).toBe('restart');
    expect(reviewConfig({ review: { preset: 'standard', beforeExams: false } }).beforeExams).toBe(false);
  });
});

describe('reviewsPaused', () => {
  it('from the mock weeks on, when the plan holds mocks instead of reviews', () => {
    const s = defaultState();
    s.exams = [{ id: 'l', kind: 'lba', name: 'LBA', date: '2027-06-01', endDate: '2027-06-04', subjects: [], prepDays: 0 }];
    expect(reviewsPaused(s, '2027-03-08')).toBe(false);
    expect(reviewsPaused(s, '2027-05-25')).toBe(true);
    expect(reviewsPaused(s, '2027-06-10')).toBe(true);
    expect(reviewsPaused(defaultState(), '2027-05-25')).toBe(false);
  });
});
