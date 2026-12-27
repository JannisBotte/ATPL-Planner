/** Moving the view of the globe: a flight of the camera from one place to another, and zooming towards a point. Pure. */
import { spotOf, viewOf, type Spot, type Vec } from './globe';

export interface Camera extends Spot {
  /** 1 shows the whole ball. */
  zoom: number;
}
const RAD = Math.PI / 180;
export const shortWay = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;
export const keepLat = (lat: number) => Math.max(-85, Math.min(85, lat));

/**
 * The way from one view to another, for 0 to 1. A long way from close by goes up first, then down again. The ground
 * passes at the same pace on the screen throughout, so a place you dive towards stays in the picture. `high`: how far up,
 * less stays closer. `way` is the share of the distance covered.
 */
export function glide(from: Camera, to: Camera, high = 1): { at: (k: number) => Camera & { way: number }; dip: number } {
  const dLon = shortWay(to.lon - from.lon);
  const far = Math.hypot(to.lat - from.lat, dLon * Math.cos(((from.lat + to.lat) / 2) * RAD));
  const dip = Math.max(0, Math.log(Math.min(from.zoom, to.zoom) / Math.max(1.1, 70 / high / Math.max(far, 0.01))));
  const zoom = (k: number) => from.zoom * (to.zoom / from.zoom) ** k * Math.exp(-dip * Math.sin(Math.PI * k));
  const N = 60;
  const way = [0];
  for (let i = 1; i <= N; i++) way.push(way[i - 1] + 1 / zoom((i - 0.5) / N));
  return {
    dip,
    at(k) {
      const x = Math.max(0, Math.min(1, k)) * N;
      const i = Math.min(N - 1, Math.floor(x));
      const p = (way[i] + (way[i + 1] - way[i]) * (x - i)) / way[N];
      return { lat: from.lat + (to.lat - from.lat) * p, lon: from.lon + dLon * p, zoom: zoom(k), way: p };
    },
  };
}

/**
 * Closer or farther so that the ground under a point stays under it: `x` to the right and `y` up from the middle, both
 * in radii of the ball at zoom 1.
 */
export function zoomAt(c: Camera, zoom: number, x: number, y: number): Camera {
  const on = Math.min(1, Math.hypot(x, y) / c.zoom);
  // near the rim, and beyond it, the ball only grows
  const hold = on < 0.75 ? 1 : Math.max(0, (1 - on) / 0.25);
  const k = (hold * (1 / c.zoom - 1 / zoom)) / RAD;
  return { lat: keepLat(c.lat + y * k), lon: c.lon + (x * k) / Math.max(0.2, Math.cos(c.lat * RAD)), zoom };
}

/** The ground under a point of the screen (in radii of the ball from its middle, `y` up); null beside the ball. */
export function groundAt(c: Spot, x: number, y: number): Vec | null {
  const flat = x * x + y * y;
  if (flat > 1) return null;
  const { right, up, out } = viewOf(c);
  const z = Math.sqrt(1 - flat);
  return [0, 1, 2].map((i) => right[i] * x + up[i] * y + out[i] * z) as Vec;
}

/**
 * Turns the ball so that this ground lies under a point of the screen: what you take hold of stays under the finger.
 * North stays up. Null near the rim and the poles, where a small step of the finger would turn the ball a long way.
 */
export function carry(c: Camera, ground: Vec, x: number, y: number): Camera | null {
  if (Math.hypot(x, y) > 0.86) return null;
  const { lat, lon } = spotOf(ground);
  const side = x / Math.cos(lat * RAD);
  if (Math.abs(side) > 0.96) return null;
  const turn = Math.asin(side);
  const [a, b] = [Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(turn)];
  const k = y / Math.hypot(a, b);
  if (Math.abs(k) > 1) return null;
  const base = Math.atan2(b, a);
  const near = (p: number) => Math.abs(p - c.lat);
  const lats = [Math.acos(k) - base, -Math.acos(k) - base].map((p) => shortWay(p / RAD)).sort((p, q) => near(p) - near(q));
  const to = c.lon + shortWay(lon - turn / RAD - c.lon);
  if (Math.abs(lats[0]) > 90) return null;
  return { lat: keepLat(lats[0]), lon: to, zoom: c.zoom };
}
