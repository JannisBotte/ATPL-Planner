import { describe, expect, it } from 'vitest';
import { clock, elapsedMs, minutesOf, pauseTimer, resumeTimer, startTimer } from './timer';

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
});
