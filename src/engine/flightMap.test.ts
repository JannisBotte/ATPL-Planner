import { describe, expect, it } from 'vitest';
import { along, blockHours, distance, network, project, unproject } from './flightMap';
import { AIRPORTS, roster, type Leg } from './flights';

const at = (code: string) => AIRPORTS.find((a) => a.code === code)!;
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
  });

  it('has every route once, the busiest last, with all its flights', () => {
    const legs = roster(200);
    const net = network(legs);
    expect(net.reduce((a, r) => a + r.times, 0)).toBe(200);
    expect(new Set(net.map((r) => [r.from.code, r.to.code].sort().join())).size).toBe(net.length);
    expect(net.every((r, i) => !i || r.times >= net[i - 1].times)).toBe(true);
    expect(network([leg('EDDF', 'EDDM'), leg('EDDM', 'EDDF')])).toHaveLength(1);
  });

  it('knows how long a flight takes', () => {
    expect(blockHours(leg('EDDF', 'KJFK'))).toBeGreaterThan(7);
    expect(blockHours(leg('EDDF', 'KJFK'))).toBeLessThan(9);
  });
});
