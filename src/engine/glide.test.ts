import { describe, expect, it } from 'vitest';
import { look, vecOf, viewOf } from './globe';
import { carry, glide, groundAt, zoomAt } from './glide';

const FRA = { lat: 50.03, lon: 8.56 };
const SYD = { lat: -33.95, lon: 151.18 };

describe('glide', () => {
  it('starts and ends where it should, the short way round', () => {
    const g = glide({ lat: 0, lon: 170, zoom: 2 }, { lat: 10, lon: -170, zoom: 4 });
    expect(g.at(0)).toMatchObject({ lat: 0, lon: 170, zoom: 2 });
    expect(g.at(1).lon).toBeCloseTo(190);
    expect(g.at(1).zoom).toBeCloseTo(4);
  });
  it('goes up on a long way from close by, not when it only dives', () => {
    const long = glide({ ...FRA, zoom: 600 }, { ...SYD, zoom: 600 });
    expect(long.at(0.5).zoom).toBeLessThan(2);
    expect(glide({ ...FRA, zoom: 3 }, { ...FRA, zoom: 600 }).dip).toBe(0);
  });
  it('keeps the place it dives towards in the picture', () => {
    const g = glide({ lat: 48, lon: 6, zoom: 5 }, { ...FRA, zoom: 600 });
    for (let k = 0; k <= 1; k += 0.05) {
      const c = g.at(k);
      const p = look(vecOf(FRA), viewOf(c));
      expect(Math.hypot(p.x, p.y) * c.zoom).toBeLessThan(0.25);
    }
  });
});

describe('zoomAt', () => {
  it('holds the ground under the finger', () => {
    const c = { lat: 47, lon: 9, zoom: 20 };
    const p = look(vecOf(FRA), viewOf(c));
    const [x, y] = [p.x * c.zoom, p.y * c.zoom];
    const d = zoomAt(c, 26, x, y);
    const q = look(vecOf(FRA), viewOf(d));
    expect(q.x * d.zoom).toBeCloseTo(x, 1);
    expect(q.y * d.zoom).toBeCloseTo(y, 1);
  });
  it('only grows when the point lies beside the ball', () => {
    expect(zoomAt({ lat: 10, lon: 20, zoom: 1 }, 2, 1.4, 0)).toEqual({ lat: 10, lon: 20, zoom: 2 });
  });
});

describe('holding the ground', () => {
  it('keeps what you take hold of exactly under the finger', () => {
    let tried = 0;
    for (const lat of [-50, -10, 20, 48, 65])
      for (const zoom of [1, 4, 60])
        for (const [x, y, u, v] of [
          [0, 0, 0.3, 0.1],
          [0.2, -0.3, -0.2, 0.3],
          [-0.4, 0.2, 0.1, -0.1],
        ]) {
          const c = { lat, lon: 175, zoom };
          const k = zoom > 1 ? 1 / zoom : 1;
          const held = groundAt(c, x * k, y * k)!;
          const d = carry(c, held, u * k, v * k);
          if (!d || Math.abs(d.lat) === 85) continue;
          tried++;
          const p = look(held, viewOf(d));
          expect(p.x).toBeCloseTo(u * k, 6);
          expect(p.y).toBeCloseTo(v * k, 6);
          expect(d.zoom).toBe(zoom);
          // never the long way round
          expect(Math.abs(d.lon - c.lon)).toBeLessThan(120);
        }
    expect(tried).toBeGreaterThan(38);
  });
  it('lets go beside the ball, at its rim and at the poles', () => {
    expect(groundAt(FRA, 0.8, 0.8)).toBeNull();
    expect(carry({ ...FRA, zoom: 1 }, vecOf(FRA), 0.9, 0)).toBeNull();
    expect(carry({ lat: 80, lon: 0, zoom: 1 }, vecOf({ lat: 89, lon: 0 }), 0.3, 0)).toBeNull();
  });
});
