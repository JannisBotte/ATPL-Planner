/** Geometry of the globe: places as points on a ball, great circles in the air above it, and where the sun stands. Pure. */
export type Vec = [number, number, number];
export interface Spot {
  lat: number;
  lon: number;
}
const RAD = Math.PI / 180;

/** x to 0° east on the equator, y to 90° east, z to the north pole. */
export const vecOf = ({ lat, lon }: Spot): Vec => [
  Math.cos(lat * RAD) * Math.cos(lon * RAD),
  Math.cos(lat * RAD) * Math.sin(lon * RAD),
  Math.sin(lat * RAD),
];
export const spotOf = ([x, y, z]: Vec): Spot => ({ lat: Math.atan2(z, Math.hypot(x, y)) / RAD, lon: Math.atan2(y, x) / RAD });
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The point `k` (0 to 1) of the way along the great circle, on the ground. */
export function between(a: Vec, b: Vec, k: number): Vec {
  const d = Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
  if (d < 1e-6) return a;
  const [p, q] = [Math.sin((1 - k) * d) / Math.sin(d), Math.sin(k * d) / Math.sin(d)];
  return [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q];
}

/** The place `k` (0 to 1) of the way through the air: the longer the flight, the higher (1 is the ground). */
export function inAir(a: Vec, b: Vec, k: number): Vec {
  const r = 1 + 0.2 * Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) * Math.sin(Math.PI * k);
  const v = between(a, b, k);
  return [v[0] * r, v[1] * r, v[2] * r];
}
export function arc(from: Spot, to: Spot, steps = 40): Vec[] {
  const [a, b] = [vecOf(from), vecOf(to)];
  return Array.from({ length: steps + 1 }, (_, i) => inAir(a, b, i / steps));
}

/** Axes of the view from above a place: to the right, up and towards you. */
export function viewOf({ lat, lon }: Spot): { right: Vec; up: Vec; out: Vec } {
  const [p, l] = [lat * RAD, lon * RAD];
  return {
    right: [-Math.sin(l), Math.cos(l), 0],
    up: [-Math.sin(p) * Math.cos(l), -Math.sin(p) * Math.sin(l), Math.cos(p)],
    out: vecOf({ lat, lon }),
  };
}

/** A point on the screen, in radii from the middle, y up; `seen` is false behind the ball. */
export function look(v: Vec, view: ReturnType<typeof viewOf>): { x: number; y: number; seen: boolean } {
  const [x, y, z] = [dot(v, view.right), dot(v, view.up), dot(v, view.out)];
  return { x, y, seen: z > 0 || x * x + y * y > 1 };
}

/** The place where the sun is overhead, to about a degree. */
export function sunAt(time: Date): Spot {
  const day = (time.getTime() - Date.UTC(2000, 0, 1, 12)) / 864e5;
  const g = (357.529 + 0.98560028 * day) * RAD;
  const long = (280.459 + 0.98564736 * day + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const tilt = 23.439 * RAD;
  const lat = Math.asin(Math.sin(tilt) * Math.sin(long)) / RAD;
  const ascension = Math.atan2(Math.cos(tilt) * Math.sin(long), Math.cos(long)) / RAD;
  const sidereal = 280.46062 + 360.98564737 * day;
  return { lat, lon: ((((ascension - sidereal + 180) % 360) + 360) % 360) - 180 };
}

/** How high the sun stands over a place, in degrees; below 0 it has set. */
export const sunHeight = (spot: Spot, time: Date): number =>
  Math.asin(Math.max(-1, Math.min(1, dot(vecOf(spot), vecOf(sunAt(time)))))) / RAD;
