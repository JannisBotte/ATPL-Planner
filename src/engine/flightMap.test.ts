import { describe, expect, it } from 'vitest';
import { along, blockHours, boxOf, distance, heading, near, network, project, route, unproject, WORLD } from './flightMap';
import { AIRPORTS, roster, type Airport, type Leg } from './flights';

const FIJI: Airport = { code: 'NFFN', city: 'Fiji', lat: -17.8, lon: 177.4 };
const at = (code: string) => [...AIRPORTS, FIJI].find((a) => a.code === code)!;
const leg = (a: string, b: string): Leg => ({ from: at(a), to: at(b) });

describe('the flight map', () => {
  it('goes to the map and back', () => {
    const p = unproject(project(-33.9, 151.2));
    expect(p.lat).toBeCloseTo(-33.9);
    expect(p.lon).toBeCloseTo(151.2);
  });
  it('measures great circles in nautical miles', () => {
    expect(distance(leg('EDDF', 'EDDM'))).toBeCloseTo(162, -1);
    // London to New York is about 2,990 NM
    expect(Math.abs(distance(leg('EGLL', 'KJFK')) - 2991)).toBeLessThan(15);
  });

  it('starts and ends at the airports and curves north across the Atlantic', () => {
    const l = leg('EGLL', 'KJFK');
    const [a, b] = [project(l.from.lat, l.from.lon), project(l.to.lat, l.to.lon)];
    expect(along(l, 0).x).toBeCloseTo(a.x, 3);
    expect(along(l, 1).y).toBeCloseTo(b.y, 3);
    expect(along(l, 0.5).y).toBeLessThan((a.y + b.y) / 2);
    expect(Math.abs(heading(l, 0.5))).toBeGreaterThan(90);
  });

  it('breaks a route at the date line instead of crossing the whole map', () => {
    expect(route(leg('NFFN', 'PHNL')).match(/M/g)).toHaveLength(2);
    expect(route(leg('EDDF', 'EDDM')).match(/M/g)).toHaveLength(1);
    // to the east although the x of Hawaii is smaller
    expect(Math.abs(heading(leg('NFFN', 'PHNL'), 0.5))).toBeLessThan(90);
  });

  it('has every route once, the busiest last, with all its flights', () => {
    const legs = roster(200);
    const net = network(legs);
    expect(net.reduce((a, r) => a + r.times, 0)).toBe(200);
    expect(new Set(net.map((r) => [r.from.code, r.to.code].sort().join())).size).toBe(net.length);
    expect(net.every((r, i) => !i || r.times >= net[i - 1].times)).toBe(true);
    expect(network([leg('EDDF', 'EDDM'), leg('EDDM', 'EDDF')])).toHaveLength(1);
  });

  it('knows how long a flight takes and what is close to home', () => {
    expect(blockHours(leg('EDDF', 'KJFK'))).toBeGreaterThan(7);
    expect(blockHours(leg('EDDF', 'KJFK'))).toBeLessThan(9);
    expect([near(at('LPMA')), near(at('BIKF')), near(at('OMDB')), near(at('KJFK'))]).toEqual([true, true, false, false]);
  });

  it('shows every airport inside the map and the part it picks', () => {
    for (const n of [1, 2, 10, 33, AIRPORTS.length]) {
      const ports = AIRPORTS.slice(0, n);
      const b = boxOf(ports);
      expect(b.w).toBeCloseTo(b.h * 2);
      expect(boxOf(ports.filter(near), 1.25).w).toBeCloseTo(boxOf(ports.filter(near), 1.25).h * 1.25);
      expect(b.y >= 0 && b.y + b.h <= WORLD.h + 0.01 && b.x >= 0 && b.x + b.w <= WORLD.w).toBe(true);
      for (const p of ports.map((a) => project(a.lat, a.lon)))
        expect(p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h, `${n}`).toBe(true);
    }
  });
});
