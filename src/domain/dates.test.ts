import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, eachDay, fmtDate, fmtMinutes, isISODate, weekday } from './dates';

describe('date sums', () => {
  it('adds days across month and year ends and leap days', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2027-03-01', 0)).toBe('2027-03-01');
  });

  it('is not thrown off by the clocks changing (last Sundays of March and October)', () => {
    expect(addDays('2027-03-27', 1)).toBe('2027-03-28');
    expect(addDays('2027-03-28', 1)).toBe('2027-03-29');
    expect(addDays('2027-10-30', 2)).toBe('2027-11-01');
    expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2);
    expect(daysBetween('2027-10-30', '2027-11-01')).toBe(2);
  });

  it('counts days between, negative backwards, and is the inverse of adding', () => {
    expect(daysBetween('2026-12-22', '2027-01-15')).toBe(24);
    expect(daysBetween('2027-01-15', '2026-12-22')).toBe(-24);
    for (const n of [-400, -1, 0, 1, 59, 366]) expect(daysBetween('2027-01-01', addDays('2027-01-01', n))).toBe(n);
  });

  it('knows the weekday, Sunday 0', () => {
    expect(weekday('2026-12-22')).toBe(2);
    expect(weekday('2026-12-27')).toBe(0);
    expect(weekday('2027-01-01')).toBe(5);
  });

  it('walks every day from one date to another, both included', () => {
    expect([...eachDay('2026-12-30', '2027-01-02')]).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    expect([...eachDay('2027-01-02', '2027-01-01')]).toEqual([]);
  });

  it('tells an ISO date from anything else', () => {
    expect(isISODate('2027-01-05')).toBe(true);
    expect(isISODate('2027-1-5')).toBe(false);
    expect(isISODate('05.01.2027')).toBe(false);
    expect(isISODate(20270105)).toBe(false);
    expect(isISODate(undefined)).toBe(false);
  });
});

describe('dates and minutes in words', () => {
  it('writes a date the same way everywhere, also when asked again', () => {
    expect(fmtDate('2027-01-15')).toBe('Fri 15 Jan');
    expect(fmtDate('2027-01-15')).toBe('Fri 15 Jan');
    expect(fmtDate('2027-01-15', { day: 'numeric', month: 'long' })).toBe('15 January');
  });

  it('writes minutes as hours and minutes, rounded', () => {
    expect(fmtMinutes(0)).toBe('0 min');
    expect(fmtMinutes(45.4)).toBe('45 min');
    expect(fmtMinutes(59.6)).toBe('1 h');
    expect(fmtMinutes(60)).toBe('1 h');
    expect(fmtMinutes(373)).toBe('6 h 13 min');
  });
});
