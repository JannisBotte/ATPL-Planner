/**
 * Geometry of the flight map: positions on a Miller map of the world, great-circle routes and the part of the map
 * to show. Units are tenths of a degree of longitude, as in src/ui/land.ts. Pure.
 */
import type { Airport, Leg } from './flights';

const RAD = Math.PI / 180;
const miller = (lat: number) => (1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * lat * RAD))) / RAD;
const NORTH = 78;
/** Twice as wide as high: the south ends in open sea, a little north of Antarctica. */
export const WORLD = { w: 3600, h: 1800 };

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

const vec = (a: Airport) => {
  const [p, l] = [a.lat * RAD, a.lon * RAD];
  return [Math.cos(p) * Math.cos(l), Math.cos(p) * Math.sin(l), Math.sin(p)];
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

const STEPS = 32;
/** The route as an SVG path. One across the date line leaves the map on one side and comes back on the other. */
export function route(leg: Leg): string {
  let out = '';
  let last: Point | null = null;
  for (let i = 0; i <= STEPS; i++) {
    const p = along(leg, i / STEPS);
    out += `${!last || Math.abs(p.x - last.x) > WORLD.w / 2 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
    last = p;
  }
  return out;
}

/** The direction of flight at a point of the route in degrees, 0 to the right. */
export function heading(leg: Leg, k: number): number {
  const a = along(leg, Math.max(0, k - 0.02));
  const b = along(leg, Math.min(1, k + 0.02));
  const dx = b.x - a.x;
  const w = Math.abs(dx) > WORLD.w / 2 ? dx - Math.sign(dx) * WORLD.w : dx;
  return Math.atan2(b.y - a.y, w) / RAD;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Never closer than this, so the shape of the land stays easy to recognise. */
const CLOSEST = 340;

/** The part of the map that shows these airports with some room around them, `ratio` times as wide as high. */
export function boxOf(ports: Airport[], ratio = 2): Box {
  const ps = ports.map((a) => project(a.lat, a.lon));
  const [x0, x1] = [Math.min(...ps.map((p) => p.x)), Math.max(...ps.map((p) => p.x))];
  const [y0, y1] = [Math.min(...ps.map((p) => p.y)), Math.max(...ps.map((p) => p.y))];
  const w = Math.min(WORLD.w, WORLD.h * ratio, Math.max(CLOSEST, (x1 - x0) * 1.2, (y1 - y0) * ratio * 1.17));
  const h = w / ratio;
  const keep = (v: number, size: number, max: number) => Math.max(0, Math.min(max - size, v));
  return { x: keep((x0 + x1) / 2 - w / 2, w, WORLD.w), y: keep((y0 + y1) / 2 - h / 2, h, WORLD.h), w, h };
}
export const WHOLE: Box = { x: 0, y: 0, ...WORLD };

/** Europe and the shores around it: what the closer view of the network shows. */
export const near = (a: Airport) => a.lat > 27 && a.lat < 72 && a.lon > -26 && a.lon < 40;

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
    if (r) r.times++;
    else all.set(key, { ...l, times: 1 });
  }
  return [...all.values()].sort((a, b) => a.times - b.times);
}
