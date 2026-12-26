import { describe, expect, it } from 'vitest';
import { along, unproject } from './flightMap';
import { AIRPORTS, type Leg } from './flights';
import { legNav, position } from './legNav';

const at = (lat: number, lon: number) => ({ code: 'X', city: 'X', lat, lon });
const leg = (a: [number, number], b: [number, number]): Leg => ({ from: at(...a), to: at(...b) });
const port = (code: string) => AIRPORTS.find((a) => a.code === code)!;

describe('a flight as a navigation exercise', () => {
  it('knows the simple cases', () => {
    expect(legNav(leg([0, 0], [0, 30]))).toMatchObject({ track: 90, lmt: 120, dLong: 30 });
    expect(legNav(leg([10, 20], [50, 20]))).toMatchObject({ track: 0, lmt: 0, convergency: 0 });
    // along 60° N: convergency is d.long × sin 60°, and the track starts half of it before 090
    const n = legNav(leg([60, 0], [60, 20]));
    expect(n.convergency).toBeCloseTo(17.32, 2);
    expect(n.track).toBe(81);
    expect(legNav(leg([-60, 0], [-60, 20])).track).toBe(99);
  });
  it('goes the shorter way over the date line, and gives no convergency across the equator', () => {
    expect(legNav(leg([35, 170], [35, -170]))).toMatchObject({ dLong: 20, lmt: 80 });
    expect(legNav(leg([35, -170], [35, 170]))).toMatchObject({ dLong: -20, lmt: -80 });
    expect(legNav(leg([10, 0], [-10, 20])).convergency).toBeNull();
  });
  it('starts on the great circle the map draws', () => {
    for (const code of ['HECA', 'KJFK', 'SBGR', 'RJTT', 'LIRF']) {
      const l = { from: port('EDDM'), to: port(code) };
      const near = unproject(along(l, 0.001));
      const bit = legNav({ from: l.from, to: at(near.lat, near.lon) });
      expect(Math.abs(((bit.track - legNav(l).track + 540) % 360) - 180)).toBeLessThanOrEqual(1);
    }
  });
  it('writes positions as on a chart', () => {
    expect(position({ lat: 48.35, lon: 11.79 })).toBe('N48°21′ E011°47′');
    expect(position({ lat: -33.95, lon: -0.999 })).toBe('S33°57′ W001°00′');
  });
});
