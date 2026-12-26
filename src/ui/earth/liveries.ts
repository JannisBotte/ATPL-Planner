import type { Aircraft } from '../../engine/fleet';
import type { Vec } from '../../engine/globe';
import { bodyAt, SHAPES } from './shapes';

/** The liveries of the fleet, painted in code after press photos of the real aircraft; no picture of an airline is used. */
/** The picture of a livery, in pixels: the left side from nose to tail, the right side below it, then the fin's. */
export const ART = { wide: 2048, side: 384, badge: 256 };
/** The crane; its ring has the middle at 376, 365 and the radius 308. */
const CRANE =
  'M118 270L160 291L172 280L295 345L285 354L222 320L219 326C260 355 300 373 325 372C375 368 400 330 430 292L455 290C530 290 590 300 645 318L632 332C590 322 540 311 500 311L494 318C540 325 585 332 620 341L607 354C565 345 520 337 486 337L478 344C520 350 560 356 598 366L588 378C550 367 505 361 466 362L458 368C500 371 540 376 575 380L565 393C500 385 430 385 384 412C420 455 470 480 537 487L517 507C430 495 350 450 290 405C230 360 170 305 118 284Z';
type Pen = CanvasRenderingContext2D;
/** The crane around 0, `scale` pixels to a unit, in the fill and stroke colour. */
function drawCrane(g: Pen, scale: number, ring = true) {
  g.scale(scale, scale);
  g.translate(-376, -365);
  g.fill(new Path2D(CRANE));
  g.lineWidth = 20;
  g.beginPath();
  g.arc(376, 365, 308, 0, 7);
  if (ring) g.stroke();
}
/** Outline of the body in the drawing: x, top, belly. */
const OUTLINE = [
  [31, 440, 450],
  [60, 408, 475],
  [120, 352, 498],
  [180, 326, 508],
  [220, 317, 512],
  [300, 309, 517],
  [600, 313, 532],
  [800, 327, 548],
  [1000, 339, 562],
  [1200, 350, 572],
  [1350, 360, 562],
  [1450, 366, 545],
  [1500, 372, 536],
  [1700, 402, 505],
  [1882, 445, 475],
];
/**
 * Lufthansa's anniversary livery of 2026 as D-AIMH wears it, drawn after the airline's press photos. The drawing is in
 * the measures of a photo of the left side: the nose at x 31, the tail at 1882.
 */
function paintJubilee(): HTMLCanvasElement {
  const [canvas, g] = canvasOf();
  const [BLUE, WHITE, GREY] = ['#0d1640', '#f4f5f8', 'rgba(158, 172, 182, 0.7)'];
  /** From the drawing to the picture: along the body, and from its top to its belly. */
  const to = (x: number, y: number): [number, number] => {
    const i = Math.max(
      1,
      Math.min(
        OUTLINE.length - 1,
        OUTLINE.findIndex((o) => o[0] >= x),
      ),
    );
    const [a, b] = [OUTLINE[i - 1], OUTLINE[i]];
    const k = Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0])));
    const [top, belly] = [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    return [((x - 31) / 1851) * ART.wide, ((y - top) / (belly - top)) * ART.side];
  };
  const path = (d: string) => new Path2D(d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => to(+x, +y).join(' ')));
  const fill = (colour: string, d: string) => {
    g.fillStyle = colour;
    g.fill(path(d));
  };
  /** Draws in the measures of the drawing around a place; `flip` for writing on the mirrored side. */
  const near = (x: number, y: number, draw: () => void, flip = false) => {
    const [px, py] = to(x, y);
    const [qx, qy] = to(x + 20, y + 20);
    const [, level] = to(x + 20, y);
    g.save();
    g.transform((qx - px) / 20, (level - py) / 20, 0, (qy - level) / 20, px, py);
    if (flip) g.scale(-1, 1);
    draw();
    g.restore();
  };
  const crane = (scale: number, ring = true) => drawCrane(g, scale, ring);
  const font = (weight: number, size: number) => (g.font = `${weight} ${size}px Inter, Helvetica, Arial, sans-serif`);

  const side = (left: boolean) => {
    g.fillStyle = BLUE;
    g.fillRect(0, 0, ART.wide, ART.side);
    // the large crane: head and neck, the wing running into that of the aircraft, and all of the body behind it
    fill(
      WHITE,
      'M218 340L334 353L364 340C440 346 530 366 600 377L702 393L690 408L512 387C560 405 640 420 730 419C830 414 900 375 1030 330L1520 330L1520 372C1440 371 1390 367 1330 371C1240 380 1180 415 1120 460C1180 500 1260 545 1370 575L1040 590C900 550 700 505 560 466C500 430 440 402 370 384C330 374 290 366 232 362Z',
    );
    // where the wing joins
    fill(WHITE, 'M500 487C520 468 570 464 640 464L1060 470L1040 566C900 552 620 535 540 505Z');
    // the number: see-through grey over both colours
    const grey = document.createElement('canvas');
    [grey.width, grey.height] = [800, 500];
    const h = grey.getContext('2d')!;
    if (left) {
      h.fill(new Path2D('M46 88L121 118L108 392L24 390Z'));
      h.fill(
        new Path2D(
          'M139 135L139 245C139 340 196 392 290 392C386 392 441 340 441 245L441 115C441 80 426 50 401 30L336 80C351 95 354 115 354 140L354 230C354 285 331 315 290 315C248 315 226 285 226 230L226 162Z',
        ),
      );
      h.fill(
        new Path2D(
          'M627 -5C735 -5 791 50 791 150L791 235C791 335 735 387 627 387C520 387 463 335 463 235L463 150C463 50 520 -5 627 -5ZM627 48C575 48 551 80 551 145L551 240C551 280 575 305 627 305C680 305 698 280 698 240L698 145C698 80 680 48 627 48Z',
        ),
        'evenodd',
      );
      // the small crane sits on the first two digits, with a gap around it
      h.setTransform(0.88, 0, 0, 0.8, -100, -205);
      h.lineWidth = 26;
      h.globalCompositeOperation = 'destination-out';
      h.stroke(new Path2D(CRANE));
      h.globalCompositeOperation = 'source-over';
      h.fill(new Path2D(CRANE));
      h.setTransform(1, 0, 0, 1, 0, 0);
    } else {
      h.font = '700 250px Inter, Helvetica, Arial, sans-serif';
      h.textBaseline = 'middle';
      h.fillText('1926', 0, 200, 340);
      h.fillRect(389, 95, 12, 215);
      h.fillText('2026', 440, 200, 355);
    }
    h.globalCompositeOperation = 'source-in';
    h.fillStyle = GREY;
    h.fillRect(0, 0, 800, 500);
    if (left) near(1009, 380, () => g.drawImage(grey, 0, 0, 800 * 0.372, 500 * 0.37));
    else near(1340, 352, () => g.drawImage(grey, 0, 0, 800 * 0.48, 500 * 0.36), true);

    g.strokeStyle = 'rgba(200, 206, 216, 0.9)';
    g.lineWidth = 2;
    for (const [x, y] of [
      [178, 390],
      [445, 404],
      [567, 337],
      [1080, 362],
      [1313, 379],
      [1426, 458],
    ])
      near(x, y, () => g.strokeRect(0, 0, 29, 53));
    for (const [x, y] of [
      [209, 408],
      [477, 423],
      [599, 357],
    ])
      near(x, y, () => {
        g.fillStyle = '#f0ab1e';
        g.fillRect(0, 0, 8, 12);
      });
    const panes = (from: number, until: number, y: (x: number) => number) => {
      for (let x = from; x <= until; x += 16.6)
        near(x, y(x), () => {
          g.fillStyle = '#7d828c';
          g.beginPath();
          g.ellipse(0, 0, 3.8, 5.6, 0, 0, 7);
          g.fill();
        });
    };
    const [low, high] = [(x: number) => 416 + (x - 235) * 0.0555, (x: number) => 351 + (x - 372) * 0.054];
    panes(235, 421, low);
    panes(500, 1406, low);
    panes(372, 548, high);
    panes(622, 1066, high);
    panes(1128, 1300, high);
    panes(1390, 1440, high);

    g.fillStyle = g.strokeStyle = WHITE;
    near(left ? 228 : 322, 449, () => (font(700, 21), g.fillText('Lufthansa', 0, 0, 94)), !left);
    near(left ? 228 : 322, 460, () => (font(600, 8), g.fillText('Airbus A380-800', 0, 0, 46)), !left);
    near(103, 424, () => crane(0.041));
    near(left ? 1320 : 1405, 506, () => (font(700, 13), g.fillText('D-AIMH', left ? 0 : 44, 0, 42)), !left);
    near(1367, 497, () => {
      for (const [i, colour] of ['#1a1a1a', '#c8102e', '#f2b705'].entries()) {
        g.fillStyle = colour;
        g.fillRect(0, i * 3.5, 16, 3.5);
      }
      g.fillStyle = '#2f55b8';
      g.fillRect(20, 0, 16, 10.5);
    });
  };
  /** Nothing may run over into the other row. */
  const clip = () => {
    g.save();
    g.beginPath();
    g.rect(0, 0, ART.wide, ART.side);
    g.clip();
  };
  clip();
  side(true);
  g.restore();
  g.save();
  g.translate(ART.wide, ART.side);
  g.scale(-1, 1);
  clip();
  side(false);
  g.restore();
  g.restore();
  g.translate(0, ART.side * 2);
  paintFin(g, { id: 'A388' });
  return canvas;
}

const [NAVY, PAINT] = ['#0d1640', '#f4f5f8'];
interface Livery {
  /** Doors: metres from the nose, sill, width, height; `true` for one only on the left. */
  doors: [number, number, number, number, true?][];
  /** Rows of windows: from, until, height above the middle, distance, and one window's size. */
  windows: [number, number, number, number, number][];
  /** The tail: where its colour begins at the top and at the belly, and where it ends before the white cone. */
  tail?: { top: number; belly: number; colours: [string, string]; end?: number };
  title: { text: string; at: number; z: number; tall: number; long: number; colour: string; dot?: string };
  name: string;
  reg: [text: string, at: number, z: number];
  /** The small crane by the nose: from the nose, height, radius. */
  crane?: Vec;
  belly?: string;
}
const lufthansa = (at: number, z: number, tall: number, long: number) => ({ text: 'Lufthansa', at, z, tall, long, colour: '#1b1f45' });
const LIVERIES: Record<Exclude<Aircraft['id'], 'A388'>, Livery> = {
  // as the ATR 72 of Contact Air flew for Lufthansa Regional
  AT76: {
    doors: [
      [4.3, -0.55, 1.25, 1.5],
      [20.7, -0.6, 0.75, 1.7],
    ],
    windows: [[6.3, 19.8, 0.3, 0.76, 0.36]],
    title: { text: 'Lufthansa Regional', at: 6.1, z: 0.66, tall: 0.3, long: 2.75, colour: '#10246b' },
    name: 'ATR 72',
    reg: ['D-ANFK', 21.9, 0.25],
    belly: '#c3c8cf',
  },
  A20N: {
    doors: [
      [4.9, -0.65, 0.85, 1.9],
      [14.6, -0.1, 0.52, 1],
      [15.5, -0.1, 0.52, 1],
      [29.4, -0.6, 0.8, 1.85],
    ],
    windows: [[6.6, 28.6, 0.52, 0.53, 0.34]],
    tail: { top: 32.4, belly: 29.8, colours: [NAVY, NAVY] },
    title: lufthansa(6.5, 0.98, 0.72, 5.9),
    name: 'Airbus A320neo',
    reg: ['D-AINA', 25.6, -0.45],
    crane: [2.8, -0.35, 0.33],
  },
  A333: {
    doors: [
      [5.6, -0.95, 1.05, 1.95],
      [16.8, -0.95, 1.05, 1.95],
      [38.6, -0.9, 0.75, 1.7],
      [50.8, -0.8, 1.05, 1.95],
    ],
    windows: [[7.7, 50.2, 0.45, 0.53, 0.36]],
    tail: { top: 54.6, belly: 48.6, colours: ['#2f4f9f', '#21397a'] },
    title: { text: 'discover', at: 7.9, z: -0.4, tall: 2, long: 8.4, colour: '#1579b8', dot: '#f3b61f' },
    name: '',
    reg: ['D-AIKK', 44.6, -0.2],
  },
  B748: {
    doors: [
      [9.4, -0.5, 1.1, 1.95],
      [21.6, -0.5, 1.1, 1.95],
      [34.2, -0.5, 1.1, 1.95],
      [46.6, -0.45, 1.1, 1.95],
      [60.2, -0.3, 1.1, 1.95],
      [15.8, 2.2, 0.95, 1.6],
    ],
    windows: [
      [4.4, 59.6, 0.55, 0.51, 0.36],
      [10.2, 29.8, 2.95, 0.51, 0.36],
    ],
    tail: { top: 64.6, belly: 59.4, colours: [NAVY, NAVY] },
    title: lufthansa(11.3, 1.18, 1.3, 9.9),
    name: 'Boeing 747-8',
    reg: ['D-ABYA', 54.6, -0.75],
    crane: [6.4, 1.75, 0.5],
  },
  A359: {
    doors: [
      [5.4, -0.75, 1.15, 2.05],
      [17.2, -0.75, 1.15, 2.05],
      [38.4, -0.7, 1.15, 2.05],
      [52.3, -0.55, 1.15, 2.05],
    ],
    windows: [[7.4, 51.6, 0.5, 0.53, 0.4]],
    tail: { top: 56.2, belly: 50.8, colours: [NAVY, NAVY] },
    title: lufthansa(7.2, 1.08, 1.12, 8.7),
    name: 'Airbus A350-900',
    reg: ['D-AIXI', 47.4, -0.35],
    crane: [2.75, -1.05, 0.34],
  },
  A21N: {
    doors: [
      [4.9, -0.65, 0.85, 1.9],
      [18.1, -0.1, 0.52, 1],
      [19, -0.1, 0.52, 1],
      [28.6, -0.6, 0.76, 1.6],
      [36.3, -0.6, 0.8, 1.85],
    ],
    windows: [[6.6, 35.5, 0.52, 0.53, 0.34]],
    tail: { top: 39.3, belly: 36.7, colours: [NAVY, NAVY] },
    title: lufthansa(6.5, 0.98, 0.72, 5.9),
    name: 'Airbus A321neo',
    reg: ['D-AIEA', 32.3, -0.45],
    crane: [2.8, -0.35, 0.33],
  },
  B789: {
    doors: [
      [6, -0.6, 1.1, 2],
      [18.4, -0.6, 1.1, 2],
      [38.6, -0.55, 1.1, 2],
      [53.4, -0.4, 1.1, 2],
    ],
    windows: [[8.6, 52.6, 0.72, 0.58, 0.44]],
    tail: { top: 56.6, belly: 49.6, colours: [NAVY, NAVY], end: 59.8 },
    title: lufthansa(8.5, 1.22, 1.08, 8.4),
    name: 'Boeing 787-9',
    reg: ['D-ABPA', 48, -0.2],
    crane: [3.7, -0.3, 0.38],
  },
  A346: {
    doors: [
      [5.6, -0.95, 1.05, 1.95],
      [19.8, -0.95, 1.05, 1.95],
      [44.4, -0.9, 0.75, 1.7],
      [62.3, -0.8, 1.05, 1.95],
    ],
    windows: [[7.7, 61.6, 0.45, 0.53, 0.36]],
    tail: { top: 67, belly: 59.8, colours: [NAVY, NAVY], end: 72.9 },
    title: lufthansa(7.5, 1.02, 1.02, 7.6),
    name: 'Airbus A340-600',
    reg: ['D-AIHI', 55.2, -0.4],
    crane: [2.9, -0.85, 0.36],
  },
  B77F: {
    doors: [
      [6.7, -0.7, 1.05, 1.95],
      [44.6, -0.35, 3.72, 3.05, true],
    ],
    windows: [],
    tail: { top: 56.4, belly: 49.2, colours: [NAVY, NAVY], end: 59.9 },
    title: { text: 'Lufthansa Cargo', at: 9.4, z: 0.75, tall: 1.12, long: 11, colour: '#10183f' },
    name: 'Boeing 777F',
    reg: ['D-ALFA', 49, 1],
    crane: [3.3, -0.85, 0.4],
  },
};

function canvasOf(): [HTMLCanvasElement, Pen] {
  const canvas = document.createElement('canvas');
  canvas.width = ART.wide;
  canvas.height = ART.side * 2 + ART.badge;
  return [canvas, canvas.getContext('2d')!];
}

/** A livery in metres: `x` from the nose, `z` above the middle of the body. */
function paint(type: Aircraft, l: Livery): HTMLCanvasElement {
  const s = SHAPES[type.id];
  const [canvas, g] = canvasOf();
  const px = ART.wide / type.length;
  const rowOf = (x: number, z: number) => {
    const b = bodyAt(s, type.length, x);
    const up = z - b.mid;
    return ART.side * (0.5 - 0.5 * Math.max(-1, Math.min(1, up / (b.rz + (up > 0 ? b.top : 0)))));
  };
  /** Draws in metres around a place, z down; `mirrored` for writing on the right side, `long` metres of it. */
  const near = (x: number, z: number, draw: () => void, mirrored = false, long = 0) => {
    const y = rowOf(x, z);
    const down = (rowOf(x, z - 0.3) - rowOf(x, z + 0.3)) / 0.6;
    g.save();
    g.transform(px, 0, 0, down, (x + (mirrored ? long : 0)) * px, y);
    if (mirrored) g.scale(-1, 1);
    draw();
    g.restore();
  };
  const write = (text: string, tall: number, weight = 700) => {
    // letters are drawn large and scaled down: small sizes would be rounded
    g.scale(tall / 73, tall / 73);
    g.font = `${weight} 100px Inter, Helvetica, Arial, sans-serif`;
    return (wide?: number) => {
      if (wide) g.scale((wide * 73) / tall / g.measureText(text).width, 1);
      g.fillText(text, 0, 0);
    };
  };
  const side = (left: boolean) => {
    g.fillStyle = PAINT;
    g.fillRect(0, 0, ART.wide, ART.side);
    if (l.belly) {
      g.fillStyle = l.belly;
      g.fillRect(0, ART.side * 0.62, ART.wide, ART.side);
    }
    if (l.tail) {
      const fade = g.createLinearGradient(0, 0, 0, ART.side);
      fade.addColorStop(0.35, l.tail.colours[0]);
      fade.addColorStop(0.8, l.tail.colours[1]);
      g.fillStyle = fade;
      g.beginPath();
      g.moveTo(l.tail.top * px, 0);
      g.lineTo(l.tail.belly * px, ART.side);
      const end = (l.tail.end ?? type.length - 1.6) * px;
      g.lineTo(end, ART.side);
      g.lineTo(end, 0);
      g.fill();
    }
    const t = l.title;
    near(
      t.at,
      t.z,
      () => {
        g.fillStyle = t.colour;
        g.save();
        write(t.text, t.tall, 800)(t.long);
        g.restore();
        if (!t.dot) return;
        g.fillStyle = t.dot;
        g.beginPath();
        g.arc(t.long + 0.35, -0.3, 0.32, 0, 7);
        g.fill();
      },
      !left,
      t.long,
    );
    g.fillStyle = '#262b3c';
    if (l.name) near(t.at, -0.5, () => write(l.name, 0.2, 600)(type.id === 'AT76' ? 0.8 : 2.1), !left, 2.1);
    const [reg, at, z] = l.reg;
    const size = type.id === 'AT76' ? 0.24 : 0.36;
    near(at, z, () => write(reg, size)(size * 5), !left, size * 5);
    near(at + size * 5.8, z, () => {
      for (const [i, colour] of ['#1a1a1a', '#c8102e', '#f2b705'].entries()) {
        g.fillStyle = colour;
        g.fillRect(0, (i / 3 - 1) * size, size * 1.6, size / 3 + 0.01);
      }
      g.fillStyle = '#2f55b8';
      g.fillRect(size * 2, -size, size * 1.6, size);
    });
    for (const [from, until, z, step, size] of l.windows)
      for (let x = from; x <= until; x += step) {
        if (l.doors.some((d) => x > d[0] - 0.25 && x < d[0] + d[2] + 0.25 && z > d[1] && z < d[1] + d[3])) continue;
        near(x, z, () => {
          g.fillStyle = '#3a4254';
          g.beginPath();
          g.ellipse(0, 0, size * 0.36, size * 0.52, 0, 0, 7);
          g.fill();
        });
      }
    g.lineWidth = 0.05;
    for (const [x, z, wide, tall, onlyLeft] of l.doors) {
      if (onlyLeft && !left) continue;
      const dark = l.tail && x + wide > l.tail.belly + 1;
      near(x, z + tall / 2, () => {
        g.strokeStyle = dark ? 'rgba(210,215,225,.9)' : '#8d94a1';
        g.beginPath();
        g.roundRect(0, -tall / 2, wide, tall, 0.16);
        g.stroke();
        if (onlyLeft) return;
        g.fillStyle = '#5b6376';
        g.beginPath();
        g.ellipse(wide / 2, -tall * 0.2, 0.09, 0.14, 0, 0, 7);
        g.fill();
      });
      // the yellow tab of Lufthansa beside its boarding doors
      if (t.text.startsWith('Lufthansa') && l.crane && x < 20 && tall > 1.8 && z < 1)
        near(x + wide + 0.12, z + tall * 0.62, () => {
          g.fillStyle = '#f0ab1e';
          g.fillRect(0, -0.2, 0.26, 0.42);
        });
    }
    if (l.crane) {
      g.fillStyle = g.strokeStyle = '#1b1f45';
      near(l.crane[0], l.crane[1], () => drawCrane(g, l.crane![2] / 308));
    }
  };
  for (const left of [true, false]) {
    g.save();
    if (!left) {
      g.translate(ART.wide, ART.side);
      g.scale(-1, 1);
    }
    g.beginPath();
    g.rect(0, 0, ART.wide, ART.side);
    g.clip();
    side(left);
    g.restore();
  }
  g.translate(0, ART.side * 2);
  paintFin(g, type);
  return canvas;
}

/** The colour of a fin around its picture. */
export const FIN: Record<Aircraft['id'], Vec> = {
  AT76: [0.05, 0.12, 0.38],
  A20N: [0.051, 0.086, 0.25],
  A333: [0.18, 0.31, 0.62],
  B748: [0.051, 0.086, 0.25],
  A359: [0.051, 0.086, 0.25],
  A388: [0.051, 0.086, 0.25],
  A21N: [0.051, 0.086, 0.25],
  B789: [0.051, 0.086, 0.25],
  A346: [0.051, 0.086, 0.25],
  B77F: [0.051, 0.086, 0.25],
};
function paintFin(g: Pen, type: Pick<Aircraft, 'id'>) {
  const size = ART.badge;
  g.fillStyle = `rgb(${FIN[type.id].map((x) => Math.round(x * 255)).join(' ')})`;
  g.fillRect(0, 0, size, size);
  if (type.id === 'A333') {
    // Discover: the horizon, from the sea up to a yellow sun, in metres above the middle of the body
    const { mark } = SHAPES.A333.fin;
    const y = (z: number) => ((mark[1] + mark[2] - z) / (2 * mark[2])) * size;
    const bands: [number, string, string][] = [
      [11.2, '#e9b41c', '#e9b41c'],
      [10, '#6fa5e0', '#8cbbe9'],
      [7.75, '#4a83cf', '#5b92d8'],
      [4.5, '#2f4f9f', '#4470b8'],
    ];
    for (const inSun of [false, true]) {
      g.save();
      if (inSun) {
        g.beginPath();
        g.arc(((mark[2] + mark[0] - 3.1) / (2 * mark[2])) * size, y(6.4), (2.7 / (2 * mark[2])) * size, 0, 7);
        g.clip();
      }
      for (const [from, plain, sun] of bands) {
        g.fillStyle = inSun ? sun : plain;
        g.fillRect(0, y(from), size, size);
      }
      g.restore();
    }
    return;
  }
  g.translate(size / 2, size / 2);
  g.fillStyle = g.strokeStyle = PAINT;
  if (type.id === 'AT76') {
    // the older sign: the crane in blue on a yellow disc
    g.fillStyle = '#f7b500';
    g.beginPath();
    g.arc(0, 0, size * 0.47, 0, 7);
    g.fill();
    g.fillStyle = g.strokeStyle = '#0d1f61';
  }
  drawCrane(g, size / 2 / (type.id === 'AT76' ? 360 : 328));
}

export const pictureOf = (type: Aircraft) => (type.id === 'A388' ? paintJubilee() : paint(type, LIVERIES[type.id]));
