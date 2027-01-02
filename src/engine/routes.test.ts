import { describe, expect, it } from 'vitest';
import { FLEET, ratedFor, reachOf, usualFor } from './fleet';
import { distance } from './flightMap';
import { AIRPORTS, type Leg } from './flights';
import { typesFor } from './routes';

const leg = (from: string, to: string): Leg => ({ from: AIRPORTS.find((a) => a.code === from)!, to: AIRPORTS.find((a) => a.code === to)! });
const every: Leg[] = AIRPORTS.flatMap((from) => AIRPORTS.filter((to) => to !== from).map((to) => ({ from, to })));
const all = new Set<string>(FLEET.map((x) => x.id));
const TOP = Math.max(...FLEET.map((x) => x.rank));

describe('the aircraft of a route', () => {
  it('flies what really flies there', () => {
    const usual = (from: string, to: string) => usualFor(leg(from, to)).id;
    expect(usual('EDDF', 'EDDM')).toBe('AT76');
    expect(usual('EDDF', 'LEPA')).toBe('A20N');
    expect(usual('EDDF', 'LLBG')).toBe('A21N');
    expect(usual('EDDF', 'KJFK')).toBe('A359');
    // the same city, another type from the other hub
    expect([usual('EDDF', 'RJTT'), usual('EDDM', 'RJTT')]).toEqual(['B748', 'A359']);
    expect([usual('EDDF', 'KLAX'), usual('KLAX', 'EDDM')]).toEqual(['B748', 'A388']);
    expect(usual('SAEZ', 'EDDF')).toBe('B748');
    expect(usual('EDDM', 'VTBS')).toBe('A388');
    expect(usual('EDDF', 'FYWH')).toBe('A333');
    expect(usual('EDDM', 'RKSI')).toBe('A359');
  });

  it('never takes a short-haul aircraft over the ocean, whatever the rank', () => {
    for (let level = 1; level <= TOP; level++)
      for (const flown of [new Set<string>(), all]) {
        const x = ratedFor(leg('LEPA', 'KJFK'), level, flown);
        if (level < 4) expect(x).toBeNull();
        else expect(x!.span).toBeGreaterThan(45);
      }
    expect(usualFor(leg('LEPA', 'KJFK')).id).toBe('A359');
  });

  it('has the freighter only where it has freight at both ends', () => {
    expect(typesFor(leg('VVNB', 'EDDF')).usual).toContain('B77F');
    expect(typesFor(leg('VVNB', 'KORD')).usual).not.toContain('B77F');
    expect(typesFor(leg('VVNB', 'VOMM')).usual.length).toBeGreaterThan(0);
    expect(typesFor(leg('VVNB', 'LQSA')).usual).not.toContain('B77F');
  });

  it('suits every leg there is: not beyond its range, no jumbo on a hop, no single-aisle on long haul', () => {
    const wrong: string[] = [];
    for (const l of every) {
      const far = distance(l);
      const once = typesFor(l).once.map((id) => FLEET.find((t) => t.id === id)!);
      // the usual one, and those of a first flight that reach
      for (const x of [usualFor(l), ...once.filter((x) => far <= x.range)]) {
        const long = x.mtow > 150 || x.id === 'CONI';
        if ((far > x.range && x.id !== 'A359') || (far > 2500 && !long) || (far < 900 && long))
          wrong.push(`${l.from.code}-${l.to.code} ${x.id} ${Math.round(far)}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('has an aircraft for all you may choose within the reach of a rank', () => {
    const none = every.flatMap((l) => {
      const far = distance(l);
      return [1, 2, 3, 4, 5, 7]
        .filter((level) => far <= reachOf(level) && !ratedFor(l, level, all))
        .map((level) => `${l.from.code}-${l.to.code} ${level}`);
    });
    expect(none).toEqual([]);
    expect([1, 2, 3, 4].map(reachOf)).toEqual([620, 2000, 2500, 5000]);
  });
});
