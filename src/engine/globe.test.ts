import { describe, expect, it } from 'vitest';
import { arc, look, spotOf, sunAt, sunHeight, vecOf, viewOf } from './globe';

const FRA = { lat: 50, lon: 8.6 };

describe('globe', () => {
  it('goes to the ball and back', () => {
    const s = spotOf(vecOf({ lat: -33.9, lon: 151.2 }));
    expect(s.lat).toBeCloseTo(-33.9);
    expect(s.lon).toBeCloseTo(151.2);
  });
  it('shows the place looked at in the middle, north up, and hides the far side', () => {
    const v = viewOf(FRA);
    expect(look(vecOf(FRA), v)).toMatchObject({ seen: true });
    expect(look(vecOf(FRA), v).x).toBeCloseTo(0);
    expect(look(vecOf({ lat: 60, lon: 8.6 }), v).y).toBeGreaterThan(0.1);
    expect(look(vecOf({ lat: 50, lon: 20 }), v).x).toBeGreaterThan(0.1);
    expect(look(vecOf({ lat: -45, lon: 170 }), v).seen).toBe(false);
  });
  it('starts and lands on the ground and flies higher the farther it goes', () => {
    const r = (v: number[]) => Math.hypot(...v);
    const near = arc(FRA, { lat: 48.4, lon: 11.8 });
    const far = arc(FRA, { lat: 35.6, lon: 139.8 });
    expect(r(far[0])).toBeCloseTo(1);
    expect(r(far.at(-1)!)).toBeCloseTo(1);
    expect(r(far[20])).toBeGreaterThan(r(near[20]) + 0.05);
  });
  it('knows where the sun stands', () => {
    const summer = sunAt(new Date('2026-06-21T12:00:00Z'));
    expect(summer.lat).toBeCloseTo(23.4, 0);
    expect(Math.abs(summer.lon)).toBeLessThan(2);
    const winter = sunAt(new Date('2026-12-21T18:00:00Z'));
    expect(winter.lat).toBeCloseTo(-23.4, 0);
    expect(winter.lon).toBeCloseTo(-90, -1);
  });

  it('says how high the sun stands over a place', () => {
    const frankfurt = { lat: 50.03, lon: 8.56 };
    // 90° less the latitude, with the tilt of the axis for or against you
    expect(sunHeight(frankfurt, new Date('2026-06-21T11:27:00Z'))).toBeCloseTo(63.4, 0);
    expect(sunHeight(frankfurt, new Date('2026-12-21T11:24:00Z'))).toBeCloseTo(16.5, 0);
    expect(sunHeight(frankfurt, new Date('2026-12-21T23:00:00Z'))).toBeLessThan(-50);
  });
});
