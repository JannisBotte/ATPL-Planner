import { useEffect, useRef } from 'react';
import type { Vec } from '../../engine/globe';
import type { Aircraft } from '../../engine/fleet';
import { makeModels } from '../earth/aircraft';

const unit = (v: Vec): Vec => {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** A strip of clouds that repeats sideways. */
function clouds(canvas: HTMLCanvasElement, seed: number, colour: string) {
  const g = canvas.getContext('2d')!;
  const { width: w, height: h } = canvas;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  g.clearRect(0, 0, w, h);
  for (let bank = 0; bank < 7; bank++) {
    const [x, y, wide] = [rnd() * w, h * (0.62 + rnd() * 0.4), w * (0.06 + rnd() * 0.1)];
    for (let i = 0; i < 34; i++) {
      const k = rnd() * 2 - 1;
      const r = h * (0.1 + rnd() * 0.2) * (1.15 - Math.abs(k));
      const [px, py] = [x + k * wide, y - rnd() * h * 0.22 * (1 - k * k)];
      for (const over of [-w, 0, w]) {
        const puff = g.createRadialGradient(px + over, py, 0, px + over, py, r);
        puff.addColorStop(0, `rgb(${colour} / 0.42)`);
        puff.addColorStop(1, `rgb(${colour} / 0)`);
        g.fillStyle = puff;
        g.fillRect(px + over - r, py - r, 2 * r, 2 * r);
      }
    }
  }
}
const CLOUD = { day: '255 255 255', low: '255 214 196', night: '96 116 160' };
/** Where the light comes from, seen by you. */
const SUN: Record<keyof typeof CLOUD, Vec> = { day: [0.35, 0.8, 0.55], low: [0.8, 0.3, 0.55], night: [0.1, 0.8, 0.5] };

/** The last aircraft drawn, kept for the next visit to the page: drawing one costs more than all the rest of it. */
let last: { key: string; picture: HTMLCanvasElement } | undefined;

/**
 * The aircraft of a flight above the clouds. It is drawn once its model is there; only the browser's compositor moves the pictures, so the
 * page stays as light as before.
 */
export default function FlightScene({ type, sky }: { type: Aircraft; sky: keyof typeof CLOUD }) {
  const plane = useRef<HTMLCanvasElement>(null);
  const near = useRef<HTMLCanvasElement>(null);
  const far = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    clouds(far.current!, 77, CLOUD[sky]);
    clouds(near.current!, 4711, CLOUD[sky]);
  }, [sky]);
  useEffect(() => {
    const { width: w, height: h } = plane.current!;
    const g = plane.current!.getContext('2d')!;
    const key = `${type.id} ${sky}`;
    if (last?.key === key) {
      g.clearRect(0, 0, w, h);
      g.drawImage(last.picture, 0, 0);
      return;
    }
    let real = false;
    const models = makeModels(() => {
      real = true;
      draw();
    });
    if (!models) return;
    // flying to the right and a little towards you, seen from slightly above
    const nose = unit([0.9, 0.07, 0.42]);
    const left = unit(cross([-0.05, 0.94, 0.3], nose));
    const top = cross(nose, left);
    const metres = Math.max(type.length * 1.12, type.span * 0.98);
    const draw = () => {
      g.clearRect(0, 0, w, h);
      g.drawImage(
        models.draw(
          type,
          { nose, left, top },
          { metres, pixels: w, sun: unit(SUN[sky]), night: sky === 'night' ? 0.55 : 0, close: { up: top } },
        ),
        0,
        (h - w) / 2 + h * 0.06,
      );
      if (!real) return;
      const picture = document.createElement('canvas');
      [picture.width, picture.height] = [w, h];
      picture.getContext('2d')!.drawImage(plane.current!, 0, 0);
      last = { key, picture };
    };
    draw();
    return models.free;
  }, [type, sky]);
  return (
    <>
      <canvas ref={far} className="sc-far" width={900} height={150} />
      <canvas ref={plane} className="sc-plane" width={900} height={520} />
      <canvas ref={near} className="sc-near" width={900} height={150} />
    </>
  );
}
