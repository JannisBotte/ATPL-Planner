import { describe, expect, it } from 'vitest';
import { breakDue, clock, elapsedMs, focusMs, minutesOf, pauseTimer, resumeTimer, skipBreak, startTimer, takeBreak } from './timer';

describe('set timer', () => {
  it('counts while running, stands still while paused and goes on after resuming', () => {
    const t0 = startTimer('2027-01-04', 't1', 1000);
    expect(elapsedMs(t0, 61_000)).toBe(60_000);
    const p = pauseTimer(t0, 91_000);
    expect(elapsedMs(p, 500_000)).toBe(90_000);
    expect(pauseTimer(p, 600_000)).toBe(p);
    const r = resumeTimer(p, 500_000);
    expect(elapsedMs(r, 530_000)).toBe(120_000);
  });

  it('gives whole minutes, at least one, and a clock', () => {
    expect(minutesOf(10_000)).toBe(1);
    expect(minutesOf(29 * 60_000 + 40_000)).toBe(30);
    expect(clock(65_000)).toBe('01:05');
    expect(clock(3_725_000)).toBe('1:02:05');
  });

  it('suggests a break after a focus block; the break is not study time and starts a new block', () => {
    const min = 60_000;
    const t = startTimer('2027-01-04', 't1', 0);
    expect(breakDue(t, 49 * min, 50)).toBe(false);
    expect(breakDue(t, 50 * min, 50)).toBe(true);
    expect(breakDue(t, 50 * min, 0)).toBe(false);
    const b = takeBreak(t, 50 * min, 10);
    expect(b.paused).toBe(true);
    expect(b.breakUntil).toBe(60 * min);
    expect(breakDue(b, 55 * min, 50)).toBe(false);
    expect(elapsedMs(b, 58 * min)).toBe(50 * min);
    const r = resumeTimer(b, 61 * min);
    expect(r.breakUntil).toBeUndefined();
    expect(focusMs(r, 71 * min)).toBe(10 * min);
    expect(elapsedMs(r, 71 * min)).toBe(60 * min);
    expect(breakDue(r, 110 * min, 50)).toBe(false);
    expect(breakDue(r, 111 * min, 50)).toBe(true);
  });

  it('skipping a break waits another full block; a plain pause keeps the block', () => {
    const min = 60_000;
    const s = skipBreak(startTimer('2027-01-04', 't1', 0), 26 * min);
    expect(breakDue(s, 50 * min, 25)).toBe(false);
    expect(breakDue(s, 51 * min, 25)).toBe(true);
    const p = resumeTimer(pauseTimer(startTimer('2027-01-04', 't1', 0), 20 * min), 30 * min);
    expect(focusMs(p, 35 * min)).toBe(25 * min);
  });
});
