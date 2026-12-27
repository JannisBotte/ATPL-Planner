/**
 * Distances and routes between airports, and positions on a Miller map of the world, in which the borders of
 * src/ui/borders.ts are kept (tenths of a degree of longitude). Pure.
 */
import type { Airport, Leg } from './flights';

const RAD = Math.PI / 180;
const miller = (lat: number) => (1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * lat * RAD))) / RAD;
const NORTH = 78;

export interface Point {
  x: number;
  y: number;
}
export const project = (lat: number, lon: number): Point => ({ x: (lon + 180) * 10, y: (miller(NORTH) - miller(lat)) * 10 });

/** Back from the map to latitude and longitude. */
export const unproject = ({ x, y }: Point) => ({
  lat: (Math.atan(Math.exp(0.8 * (miller(NORTH) - y / 10) * RAD)) / RAD - 45) * 2.5,
  lon: x / 10 - 180,
});

const VEC = new WeakMap<Airport, readonly [number, number, number]>();
const vec = (a: Airport) => {
  let v = VEC.get(a);
  if (!v) {
    const [p, l] = [a.lat * RAD, a.lon * RAD];
    VEC.set(a, (v = [Math.cos(p) * Math.cos(l), Math.cos(p) * Math.sin(l), Math.sin(p)]));
  }
  return v;
};
const angle = (a: Airport, b: Airport) => {
  const [u, v] = [vec(a), vec(b)];
  return Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2])));
};

/** Great-circle distance in nautical miles. */
export const distance = ({ from, to }: Leg) => (angle(from, to) / RAD) * 60;

/** A point of the great circle, `k` from 0 (start) to 1 (landing). */
export function along({ from, to }: Leg, k: number): Point {
  const d = angle(from, to);
  if (!d) return project(from.lat, from.lon);
  const [u, v] = [vec(from), vec(to)];
  const [a, b] = [Math.sin((1 - k) * d) / Math.sin(d), Math.sin(k * d) / Math.sin(d)];
  const [x, y, z] = u.map((c, i) => a * c + b * v[i]);
  return project(Math.atan2(z, Math.hypot(x, y)) / RAD, Math.atan2(y, x) / RAD);
}

/** Hours from off the blocks to on: cruise at the speed of a jet unless given, and half an hour for taxi, climb and approach. */
export const blockHours = (leg: Leg, knots = 450) => distance(leg) / knots + 0.5;

export interface Route extends Leg {
  /** Flights on it, both ways. */
  times: number;
}
/** Every route once with how often it was flown, the busiest last so it is drawn on top. */
export function network(legs: Leg[]): Route[] {
  const all = new Map<string, Route>();
  for (const l of legs) {
    const key = [l.from.code, l.to.code].sort().join();
    const r = all.get(key);
    // with the aircraft that flew it last
    if (r) Object.assign(r, { times: r.times + 1, by: l.by });
    else all.set(key, { ...l, times: 1 });
  }
  return [...all.values()].sort((a, b) => a.times - b.times);
}
