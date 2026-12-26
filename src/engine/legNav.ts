/** A flight between two airports as a General Navigation exercise, worked out from their positions. Pure. */
import type { Leg } from './flights';

const RAD = Math.PI / 180;

export interface LegNav {
  /** Difference in longitude the shorter way, in degrees; east is positive. */
  dLong: number;
  /** Local mean time at the destination against the start, in minutes. */
  lmt: number;
  /** Initial great-circle track, degrees true. */
  track: number;
  /** Convergency by d.long × sin mean latitude, in degrees; null when the flight crosses the equator, where the rule does not hold. */
  convergency: number | null;
  meanLat: number;
}

export function legNav({ from, to }: Leg): LegNav {
  const dLong = ((to.lon - from.lon + 540) % 360) - 180;
  const [a, b, d] = [from.lat * RAD, to.lat * RAD, dLong * RAD];
  const track = Math.atan2(Math.sin(d) * Math.cos(b), Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(d)) / RAD;
  const meanLat = Math.abs(from.lat + to.lat) / 2;
  return {
    dLong,
    // the Earth turns 1° in 4 minutes
    lmt: Math.round(dLong * 4),
    track: (Math.round(track) + 360) % 360,
    convergency: from.lat * to.lat > 0 ? Math.abs(dLong) * Math.sin(meanLat * RAD) : null,
    meanLat,
  };
}

/** A position as it stands on a chart, e.g. N48°21′ E011°47′. */
export function position({ lat, lon }: { lat: number; lon: number }): string {
  const part = (v: number, plus: string, minus: string, width: number) => {
    const min = Math.round(Math.abs(v) * 60);
    return `${v < 0 ? minus : plus}${String(Math.floor(min / 60)).padStart(width, '0')}°${String(min % 60).padStart(2, '0')}′`;
  };
  return `${part(lat, 'N', 'S', 2)} ${part(lon, 'E', 'W', 3)}`;
}
