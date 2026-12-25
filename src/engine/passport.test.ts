import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { FlightRequest, PlannerState } from '../domain/types';
import { AIRPORTS, flightDays, flightsTo, legsFlown, mayChoose, roster } from './flights';
import { zoneOf } from './zones';
import { COUNTRIES, countryOf, passport, undiscovered } from './passport';

const wish = (to: string, at: number, full = 1): FlightRequest => ({ to, at, full });
/** A result per day outside a set: one flight each. */
const flown = (n: number, requests: FlightRequest[] = []): PlannerState => {
  const s = defaultState();
  return {
    ...s,
    settings: { ...s.settings, motivation: { requests } },
    logs: Array.from({ length: n }, (_, i) => ({
      id: `l${i}`,
      date: `2027-01-${String(i + 1).padStart(2, '0')}`,
      bank: 'atplq',
      subject: '050',
      topics: ['050-01'],
      mode: 'unseen',
      questions: 20,
      source: 'manual',
    })),
  };
};

describe('passport', () => {
  it('knows the country of every airport, and an airport in every country', () => {
    for (const a of AIRPORTS) expect(countryOf(a), a.code).toBeDefined();
    expect(new Set(AIRPORTS.map((a) => countryOf(a).id)).size).toBe(COUNTRIES.length);
  });
  it('knows the time zone of every airport', () => {
    for (const a of AIRPORTS) {
      const zone = zoneOf(a);
      expect(zone, a.code).not.toBe('UTC');
      // within three hours of the sun, or the zone is a wrong one
      const at = new Date('2027-01-15T12:00:00Z');
      const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: 'numeric', hourCycle: 'h23' }).format(at));
      expect(Math.abs(((hour - 12 - a.lon / 15 + 36) % 24) - 12), a.code).toBeLessThan(3);
    }
  });
  it('stamps a country once, on the day of the first landing', () => {
    const s = flown(12);
    const legs = legsFlown(s, '2027-01-12');
    const p = passport(legs, flightDays(s, '2027-01-12'));
    expect(new Set(p.stamps.map((x) => x.id)).size).toBe(p.stamps.length);
    expect(p.stamps[0]).toMatchObject({ first: legs[0].to, date: '2027-01-01' });
    expect(p.stamps.reduce((a, x) => a + x.landings, 0)).toBe(12);
    expect(undiscovered(legs).length + p.airports).toBe(AIRPORTS.length);
  });
});

describe('a destination you chose', () => {
  it('leaves the flights flown as they were and comes next, still in one unbroken line', () => {
    const plain = roster(30);
    const r = roster(30, [wish('RJTT', 9)]);
    expect(r.slice(0, 9)).toEqual(plain.slice(0, 9));
    expect(r.slice(9, 13).some((l) => l.to.code === 'RJTT')).toBe(true);
    for (let i = 1; i < r.length; i++) expect(r[i].from).toBe(r[i - 1].to);
  });
  it('reaches far islands by way of a long-haul airport', () => {
    const codes = roster(16, [wish('NZAA', 6)]).map((l) => l.to.code);
    expect(codes[codes.indexOf('NZAA') - 1]).toBe('WSSS');
  });
  it('counts down to the landing, then the next full day earns another choice', () => {
    const ask = [wish('KJFK', 4, 2)];
    const left = flightsTo(flown(4, ask), 4)!.left;
    expect(left).toBeGreaterThan(0);
    expect(mayChoose(flown(4, ask), 3, 4)).toBe(false);
    expect(flightsTo(flown(4 + left, ask), 4 + left)).toBeNull();
    expect(mayChoose(flown(4 + left, ask), 2, 4 + left)).toBe(false);
    expect(mayChoose(flown(4 + left, ask), 3, 4 + left)).toBe(true);
  });
  it('needs a first full day', () => {
    expect(mayChoose(flown(3), 0, 3)).toBe(false);
    expect(mayChoose(flown(3), 1, 3)).toBe(true);
  });
});
