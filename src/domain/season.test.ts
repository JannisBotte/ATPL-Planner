import { describe, expect, it } from 'vitest';
import { holidayAsk, isChristmas, reviewYear, seasonGreeting } from './season';

describe('Christmas season', () => {
  it('runs from 1 December to 6 January', () => {
    expect(isChristmas('2026-11-30')).toBe(false);
    expect(isChristmas('2026-12-01')).toBe(true);
    expect(isChristmas('2026-12-19')).toBe(true);
    expect(isChristmas('2026-12-31')).toBe(true);
    expect(isChristmas('2027-01-01')).toBe(true);
    expect(isChristmas('2027-01-06')).toBe(true);
    expect(isChristmas('2027-01-07')).toBe(false);
    expect(isChristmas('2027-07-15')).toBe(false);
  });

  it('greets for Christmas and the New Year, otherwise as usual', () => {
    expect(seasonGreeting('2026-12-23', 'Good evening')).toBe('Good evening');
    expect(seasonGreeting('2026-12-24', 'Good evening')).toBe('Merry Christmas');
    expect(seasonGreeting('2026-12-26', 'Good morning')).toBe('Merry Christmas');
    expect(seasonGreeting('2026-12-27', 'Good morning')).toBe('Good morning');
    expect(seasonGreeting('2026-12-31', 'Good evening')).toBe('Happy New Year');
    expect(seasonGreeting('2027-01-01', 'Good morning')).toBe('Happy New Year');
    expect(seasonGreeting('2027-01-02', 'Good morning')).toBe('Good morning');
  });

  it('looks back on the year from 15 December to 6 January', () => {
    expect(reviewYear('2026-12-14')).toBeNull();
    expect(reviewYear('2026-12-15')).toBe(2026);
    expect(reviewYear('2026-12-31')).toBe(2026);
    expect(reviewYear('2027-01-06')).toBe(2026);
    expect(reviewYear('2027-01-07')).toBeNull();
  });
});

describe('holiday ask', () => {
  it('asks about 24 to 26 December from 15 to 23 December', () => {
    expect(holidayAsk('2026-12-14')).toBeNull();
    expect(holidayAsk('2026-12-15')).toEqual({ id: 'xmas-2026', days: ['2026-12-24', '2026-12-25', '2026-12-26'] });
    expect(holidayAsk('2026-12-23')?.id).toBe('xmas-2026');
    expect(holidayAsk('2026-12-24')).toBeNull();
    expect(holidayAsk('2027-06-20')).toBeNull();
  });
});
