import { describe, expect, it } from 'vitest';
import type { FlightRequest } from '../domain/types';
import { AIRPORTS, roster } from './flights';
import { zoneOf } from './zones';
import { COUNTRIES, countryOf, passport, undiscovered } from './passport';

const wish = (to: string, at: number, full = 1): FlightRequest => ({ to, at, full });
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
    const legs = roster(12);
    const p = passport(
      legs,
      legs.map((_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`),
    );
    expect(new Set(p.stamps.map((x) => x.id)).size).toBe(p.stamps.length);
    expect(p.stamps[0]).toMatchObject({ first: legs[0].to, date: '2026-11-01' });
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
});
