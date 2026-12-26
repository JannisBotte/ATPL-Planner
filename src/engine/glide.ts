/** Moving the view of the globe: a flight of the camera from one place to another, and zooming towards a point. Pure. */
import type { Spot } from './globe';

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
