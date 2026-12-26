import type { Aircraft } from '../../engine/fleet';
import type { Vec } from '../../engine/globe';

/**
 * The aircraft as small 3D models, built from their measures and drawn by the graphics chip into a picture of their
 * own. Metres; x to the nose, y to the left wing, z up, the middle of the body at 0.
 */
interface Shape {
  /** Radius of the body. */
  r: number;
  /** The wing: where its root starts (share of the length from the nose), chords at root, kink and tip, sweep. */
  wing: { at: number; root: number; kink: [number, number]; tip: number; sweep: number; up: number; dihedral: number; let: number };
  engines: { y: number; r: number; long: number; ahead: number }[];
  fin: { high: number; root: number; tip: number; sweep: number };
  tail: { span: number; root: number; tip: number; sweep: number; top?: boolean };
  props?: boolean;
  /** Height of the body, as a multiple of its width. */
  tall?: number;
  /** How far the nose sits below the middle of the body and the tail above it, in radii. */
  droop?: number;
  rise?: number;
  /** The upper deck of the 747: how long, as a share of the length. */
  deck?: number;
}
const SHAPES: Record<Aircraft['id'], Shape> = {
  AT76: {
    r: 1.4,
    wing: { at: 0.41, root: 2.75, kink: [0.36, 2.75], tip: 1.55, sweep: 2, up: 1.3, dihedral: 0, let: 0 },
    engines: [{ y: 4.05, r: 0.62, long: 4.4, ahead: 2.1 }],
    fin: { high: 4.7, root: 4.6, tip: 2.3, sweep: 32 },
    tail: { span: 7.3, root: 2, tip: 1.2, sweep: 9, top: true },
    props: true,
  },
  A20N: {
    r: 2,
    wing: { at: 0.32, root: 7.2, kink: [0.36, 3.9], tip: 1.6, sweep: 27, up: -1.1, dihedral: 5, let: 2.4 },
    engines: [{ y: 5.75, r: 1.15, long: 3.6, ahead: 2.5 }],
    fin: { high: 5.9, root: 5.9, tip: 1.9, sweep: 40 },
    tail: { span: 12.45, root: 3.8, tip: 1.4, sweep: 32 },
  },
  A333: {
    r: 2.82,
    wing: { at: 0.335, root: 12, kink: [0.33, 7], tip: 2.4, sweep: 32, up: -1.5, dihedral: 5, let: 2.2 },
    engines: [{ y: 9.35, r: 1.6, long: 5.4, ahead: 3.6 }],
    fin: { high: 8.6, root: 8.6, tip: 3, sweep: 45 },
    tail: { span: 19.4, root: 5.6, tip: 2.1, sweep: 34 },
  },
  B748: {
    r: 3.2,
    wing: { at: 0.27, root: 16, kink: [0.36, 8.4], tip: 2.6, sweep: 41, up: -1.7, dihedral: 6, let: 0.8 },
    engines: [
      { y: 11.7, r: 1.6, long: 5.4, ahead: 4 },
      { y: 20.8, r: 1.6, long: 5.4, ahead: 4 },
    ],
    fin: { high: 9.8, root: 11.5, tip: 3.9, sweep: 48 },
    tail: { span: 22.2, root: 8, tip: 2.4, sweep: 40 },
    deck: 0.42,
  },
  A359: {
    r: 2.98,
    wing: { at: 0.33, root: 13, kink: [0.33, 7.6], tip: 2.2, sweep: 35, up: -1.6, dihedral: 6, let: 2.8 },
    engines: [{ y: 10.5, r: 1.9, long: 5.8, ahead: 4 }],
    fin: { high: 8.9, root: 8.6, tip: 3.1, sweep: 43 },
    tail: { span: 18.9, root: 5.8, tip: 2.1, sweep: 36 },
  },
  A388: {
    r: 3.57,
    tall: 1.18,
    droop: 0.62,
    rise: 0.5,
    wing: { at: 0.3, root: 18.5, kink: [0.36, 11.2], tip: 3.8, sweep: 36, up: -2.2, dihedral: 6, let: 1 },
    engines: [
      { y: 14.9, r: 1.75, long: 6, ahead: 4.6 },
      { y: 25.7, r: 1.75, long: 6, ahead: 4.6 },
    ],
    fin: { high: 15.2, root: 12.8, tip: 4.4, sweep: 44 },
    tail: { span: 30.4, root: 10.4, tip: 3.9, sweep: 38 },
  },
};

/** What a surface is painted like: 0 body, 1 wing, 2 tail, 3 engine, 4 dark, 5 propeller. */
type Paint = 0 | 1 | 2 | 3 | 4 | 5;
const RAD = Math.PI / 180;

/** All triangles of a type: position, normal, paint. */
function build(type: Aircraft): Float32Array {
  const s = SHAPES[type.id];
  const L = type.length;
  const out: number[] = [];
  /** A skin over a net of points; `round` closes it around its rows. */
  const skin = (net: Vec[][], paint: Paint, round = true) => {
    const [R, C] = [net.length, net[0].length];
    const p = (i: number, j: number) => net[Math.max(0, Math.min(R - 1, i))][round ? (j + C) % C : Math.max(0, Math.min(C - 1, j))];
    const normal = (i: number, j: number): Vec => {
      const [a, b, c, d] = [p(i - 1, j), p(i + 1, j), p(i, j - 1), p(i, j + 1)];
      const [u, v] = [
        [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
        [d[0] - c[0], d[1] - c[1], d[2] - c[2]],
      ];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = Math.hypot(...n) || 1;
      return [n[0] / l, n[1] / l, n[2] / l];
    };
    const put = (i: number, j: number) => out.push(...p(i, j), ...normal(i, j), paint);
    for (let i = 0; i + 1 < R; i++)
      for (let j = 0; j < (round ? C : C - 1); j++)
        for (const [a, b] of [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 0],
          [1, 1],
          [0, 1],
        ])
          put(i + a, j + b);
  };
  const ring = (x: number, y: number, z: number, ry: number, rz: number, top = 0, n = 24): Vec[] =>
    Array.from({ length: n }, (_, j) => {
      const a = (j / n) * 2 * Math.PI;
      const up = Math.sin(a);
      return [x, y + Math.cos(a) * ry, z + up * (rz + (up > 0 ? top : 0))];
    });

  // the body: a round nose, a long tail that rises towards its end
  const nose = s.r * 3.1;
  const tail = s.r * 6.6;
  const body: Vec[][] = [];
  for (let i = 0; i <= 44; i++) {
    const x = (i / 44) ** 1.25 * L;
    const front = Math.min(1, x / nose);
    const rear = Math.max(0, (x - (L - tail)) / tail);
    const k = Math.sqrt(Math.max(0, 1 - (1 - front) ** 2.1)) * (1 - rear ** 1.7 * 0.9);
    let top = 0;
    if (s.deck) {
      const d = x / L / s.deck;
      top = s.r * 0.42 * Math.max(0, Math.min(1, (d - 0.02) / 0.22)) * Math.max(0, Math.min(1, (1.12 - d) / 0.3));
    }
    body.push(
      ring(
        L / 2 - x,
        0,
        -s.r * (s.droop ?? 0.22) * (1 - front) ** 2 + s.r * (s.rise ?? 0.72) * rear ** 1.7,
        s.r * k + 0.01,
        s.r * (s.tall ?? 1) * k + 0.01,
        top,
      ),
    );
  }
  skin(body, 0);

  /** A wing from one section to the next; a section: front edge, chord, thickness. */
  const foil = (sections: { at: Vec; chord: number; thick: number }[], paint: Paint, upright = false) => {
    const line: [number, number][] = [
      [0, 0],
      [0.05, 0.55],
      [0.25, 1],
      [0.6, 0.7],
      [1, 0.04],
      [0.6, -0.45],
      [0.25, -0.6],
      [0.05, -0.4],
    ];
    const last = sections[sections.length - 1];
    skin(
      [...sections, { ...last, thick: 0.001 }].map(({ at, chord, thick }) =>
        line.map(([c, t]): Vec => {
          const h = t * chord * thick * 0.6;
          return upright ? [at[0] - c * chord, at[1] + h, at[2]] : [at[0] - c * chord, at[1], at[2] + h];
        }),
      ),
      paint,
    );
  };
  const w = s.wing;
  const half = type.span / 2;
  const lead = L / 2 - w.at * L;
  const back = Math.tan(w.sweep * RAD);
  const rise = Math.tan(w.dihedral * RAD);
  const [bend, reach] = [w.kink[0] * half, w.let ? half - 0.9 : half];
  for (const side of [1, -1]) {
    const cut = (y: number, chord: number, thick: number) => ({
      at: [lead - y * back, side * y, w.up + y * rise + (y / half) ** 2 * half * 0.03] as Vec,
      chord,
      thick,
    });
    const tip = cut(reach, w.tip, 0.09);
    const wing = [cut(0, w.root, 0.14), cut(bend, w.kink[1], 0.11), tip];
    if (w.let)
      wing.push(
        { at: [tip.at[0] - 0.7, side * (half - 0.35), tip.at[2] + w.let * 0.3], chord: w.tip * 0.8, thick: 0.09 },
        { at: [tip.at[0] - w.let * 0.9, side * half, tip.at[2] + w.let], chord: w.tip * 0.4, thick: 0.08 },
      );
    foil(wing, 1);
    const t = s.tail;
    const z = t.top ? s.r * 0.7 + s.fin.high : s.r * 0.55;
    const from = t.top ? -L / 2 + s.fin.tip + 0.2 : -L / 2 + t.root + s.r * 0.9;
    foil(
      [
        { at: [from, 0, z], chord: t.root, thick: 0.1 },
        {
          at: [from - (t.span / 2) * Math.tan(t.sweep * RAD), (side * t.span) / 2, z + (t.top ? 0 : t.span * 0.045)],
          chord: t.tip,
          thick: 0.09,
        },
      ],
      1,
    );
    for (const e of s.engines) {
      const front = lead - e.y * back + e.ahead;
      const zE = s.props ? w.up + 0.1 : w.up + e.y * rise - e.r * 1.25;
      const shape: [number, number][] = s.props
        ? [
            [0, 0.5],
            [0.12, 0.9],
            [0.4, 1],
            [0.8, 0.7],
            [1, 0.2],
          ]
        : [
            [0.03, 0.8],
            [0, 0.92],
            [0.08, 1],
            [0.45, 1],
            [0.72, 0.8],
            [0.74, 0.55],
            [1, 0.32],
          ];
      skin(
        shape.map(([k, r]) => ring(front - k * e.long, side * e.y, zE, e.r * r, e.r * r, 0, 18)),
        3,
      );
      if (s.props) {
        const x = front + 0.12;
        skin([ring(x + 0.5, side * e.y, zE, 0.02, 0.02, 0, 12), ring(x - 0.1, side * e.y, zE, 0.3, 0.3, 0, 12)], 4);
        skin([ring(x, side * e.y, zE, 0.25, 0.25, 0, 36), ring(x, side * e.y, zE, 1.96, 1.96, 0, 36)], 5);
      } else {
        skin(
          [
            ring(front - e.long * 0.05, side * e.y, zE, 0.05, 0.05, 0, 18),
            ring(front - e.long * 0.04, side * e.y, zE, e.r * 0.82, e.r * 0.82, 0, 18),
          ],
          4,
        );
        // what it hangs on
        foil(
          [
            { at: [front - e.long * 0.25, side * e.y, zE + e.r * 0.8], chord: e.long * 0.95, thick: 0.1 },
            { at: [front - e.long * 0.62, side * e.y, zE + e.r * 1.35], chord: e.long * 0.8, thick: 0.1 },
          ],
          3,
          true,
        );
      }
    }
  }
  const f = s.fin;
  const foot = -L / 2 + f.root + s.r * (s.props ? 0.6 : 0.75);
  foil(
    [
      { at: [foot + s.r * 0.9, 0, s.r * 0.55], chord: f.root + s.r * 0.9, thick: 0.08 },
      { at: [foot - f.high * 0.14 * Math.tan(f.sweep * RAD), 0, s.r * 0.7 + f.high * 0.14], chord: f.root * 0.92, thick: 0.1 },
      { at: [foot - f.high * Math.tan(f.sweep * RAD), 0, s.r * 0.7 + f.high], chord: f.tip, thick: 0.09 },
    ],
    2,
    true,
  );
  return new Float32Array(out);
}

const VERTEX = `#version 300 es
in vec3 p; in vec3 n; in float paint; uniform mat3 turn; uniform float size;
out vec3 at; out vec3 face; flat out int kind;
void main() { at = p; face = turn * n; kind = int(paint + .5); vec3 q = turn * p / size; gl_Position = vec4(q.xy, -q.z * .5, 1.); }`;
const FRAGMENT = `#version 300 es
precision highp float; in vec3 at; in vec3 face; flat in int kind; out vec4 color;
uniform vec3 sun; uniform float night, half_, r, fine; uniform bool shade;
// the anniversary livery: its picture, how coarse to read it, the mark on the fin (x, z, radius; 0 for none) and the
// front edge of the fin (x at the foot, slope)
uniform sampler2D art; uniform float lod, tall, droop, rise; uniform vec3 mark; uniform vec2 edge;
void main() {
  if (shade) { if (kind == 5) discard; color = vec4(0., 0., 0., 1.); return; }
  vec3 n = normalize(face); if (n.z < 0.) n = -n;
  vec3 navy = vec3(.05, .13, .30), gold = vec3(.96, .72, .22), white = vec3(.95, .96, .98);
  vec3 c = white, blue = vec3(.051, .086, .25);
  bool jubilee = mark.z > 0.;
  if (kind == 0) {
    float nose = half_ - at.x;
    // the belly grey, a gold line, the windows, and the cockpit
    c = mix(vec3(.70, .74, .80), white, smoothstep(-.42 * r, -.36 * r, at.z));
    c = mix(c, navy, smoothstep(half_ * 1.62, half_ * 1.66, nose + at.z * 1.1));
    c = mix(c, gold, smoothstep(half_ * 1.58, half_ * 1.585, nose + at.z * 1.1) * (1. - smoothstep(half_ * 1.62, half_ * 1.625, nose + at.z * 1.1)));
    if (jubilee) {
      // seen from the side: 0 at the top, 1 at the belly; the left side in the upper row of the picture, the right below
      float front = 1. - min(1., nose / (3.1 * r)), rear = max(0., (nose - 2. * half_ + 6.6 * r) / (6.6 * r));
      float up = (at.z + droop * r * front * front - rise * r * pow(rear, 1.7)) / tall;
      float v = .5 - .5 * up / max(length(vec2(at.y, up)), .01);
      // not over the edge into the other row
      float rim = min(.5, exp2(ceil(lod)) / ROW);
      v = clamp(v, rim, 1. - rim);
      float u = nose / (2. * half_);
      vec2 where = at.y > 0. ? vec2(u, v * SIDE) : vec2(1. - u, (v + 1.) * SIDE);
      c = textureLod(art, where, lod).rgb;
      // the cockpit windows go round the nose
      c = mix(c, vec3(.27, .30, .33), step(-.02 * r, at.z) * step(at.z, .17 * r) * step(nose, 1.12 * r));
    }
    float row = 1. - smoothstep(.07 * r, .10 * r, jubilee ? 9. : abs(at.z - .16 * r));
    float panes = mix(.45, step(.45, fract(at.x * 1.6)), fine);
    c = mix(c, vec3(.12, .17, .26), row * panes * .85 * step(2.6 * r, nose) * step(nose, half_ * 1.55));
    float glass = smoothstep(.26 * r, .32 * r, at.z) * (1. - smoothstep(.62 * r, .68 * r, at.z));
    if (!jubilee) c = mix(c, vec3(.06, .09, .15), glass * step(.55 * r, nose) * step(nose, 1.75 * r));
  } else if (kind == 1) c = jubilee ? vec3(.90, .92, .95) : vec3(.80, .83, .88);
  else if (kind == 2 && jubilee) {
    c = blue;
    vec2 q = vec2(mark.x - at.x, mark.y - at.z) / mark.z;
    if (max(abs(q.x), abs(q.y)) < 1.) c = textureLod(art, vec2((q.x * .5 + .5) * BADGE.x, 2. * SIDE + (q.y * .5 + .5) * BADGE.y), lod).rgb;
    if (at.x > edge.x - at.z * edge.y - .62) c = white;
  } else if (kind == 2) { c = navy; float d = at.x + at.z * .9 + half_ * .86; c = mix(c, gold, step(abs(d - r * 1.4), r * .28)); }
  else if (kind == 3) c = vec3(.90, .92, .95);
  else if (kind == 4) c = vec3(.10, .11, .14);
  else { float ring = length(at.yz); color = vec4(vec3(.75, .8, .88) * .28, .28); return; }
  float light = max(dot(n, sun), 0.);
  float sky = .36 + .20 * n.z;
  vec3 day = c * (sky + .60 * light) + pow(max(dot(reflect(-sun, n), vec3(0., 0., 1.)), 0.), 30.) * .35;
  vec3 dark = c * (.40 + .26 * n.z) * vec3(.72, .82, 1.);
  color = vec4(mix(day, dark, night), 1.);
}`;

/** The picture of the anniversary livery, in pixels: the two sides, then the mark of the fin. */
const ART = { wide: 2048, side: 384, badge: 256 };
/** The crane; its ring has the middle at 376, 365 and the radius 308. */
const CRANE =
  'M118 270L160 291L172 280L295 345L285 354L222 320L219 326C260 355 300 373 325 372C375 368 400 330 430 292L455 290C530 290 590 300 645 318L632 332C590 322 540 311 500 311L494 318C540 325 585 332 620 341L607 354C565 345 520 337 486 337L478 344C520 350 560 356 598 366L588 378C550 367 505 361 466 362L458 368C500 371 540 376 575 380L565 393C500 385 430 385 384 412C420 455 470 480 537 487L517 507C430 495 350 450 290 405C230 360 170 305 118 284Z';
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
  const canvas = document.createElement('canvas');
  canvas.width = ART.wide;
  canvas.height = ART.side * 2 + ART.badge;
  const g = canvas.getContext('2d')!;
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
  const crane = (scale: number, ring = true) => {
    g.scale(scale, scale);
    g.translate(-376, -365);
    g.fill(new Path2D(CRANE));
    g.lineWidth = 20;
    g.beginPath();
    g.arc(376, 365, 308, 0, 7);
    if (ring) g.stroke();
  };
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
  g.fillStyle = BLUE;
  g.fillRect(0, 0, ART.badge, ART.badge);
  g.fillStyle = g.strokeStyle = WHITE;
  g.translate(ART.badge / 2, ART.badge / 2);
  crane(ART.badge / 2 / 328);
  return canvas;
}

/** How the aircraft lies in the picture: its nose, left wing and top as seen by you (right, up, towards you). */
export interface Pose {
  nose: Vec;
  left: Vec;
  top: Vec;
}
export interface Models {
  /** The picture of an aircraft; a square, `metres` wide. Valid until the next one is drawn. */
  draw: (
    type: Aircraft,
    pose: Pose,
    options: { metres: number; pixels: number; sun: Vec; night: number; shade?: boolean },
  ) => HTMLCanvasElement;
  free: () => void;
}
export const wideOf = (t: Aircraft) => Math.hypot(t.span, t.length) * 1.02;

/** Null where the browser cannot draw them. */
export function makeModels(): Models | null {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const x = gl.createShader(kind)!;
    gl.shaderSource(
      x,
      source
        .replaceAll('ROW', ART.side.toFixed(1))
        .replaceAll('SIDE', (ART.side / (ART.side * 2 + ART.badge)).toFixed(6))
        .replaceAll('BADGE', `vec2(${(ART.badge / ART.wide).toFixed(6)}, ${(ART.badge / (ART.side * 2 + ART.badge)).toFixed(6)})`),
    );
    gl.compileShader(x);
    gl.attachShader(program, x);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const at = Object.fromEntries(
    ['turn', 'size', 'sun', 'night', 'half_', 'r', 'fine', 'shade', 'lod', 'tall', 'droop', 'rise', 'mark', 'edge'].map((x) => [
      x,
      gl.getUniformLocation(program, x),
    ]),
  );
  const made = new Map<string, { vao: WebGLVertexArrayObject; n: number }>();
  const get = (type: Aircraft) => {
    let m = made.get(type.id);
    if (!m) {
      const data = build(type);
      if (type.id === 'A388') {
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paintJubilee());
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      }
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      for (const [name, size, from] of [
        ['p', 3, 0],
        ['n', 3, 12],
        ['paint', 1, 24],
      ] as const) {
        const a = gl.getAttribLocation(program, name);
        gl.enableVertexAttribArray(a);
        gl.vertexAttribPointer(a, size, gl.FLOAT, false, 28, from);
      }
      made.set(type.id, (m = { vao, n: data.length / 7 }));
    }
    return m;
  };
  return {
    draw(type, { nose, left, top }, { metres, pixels, sun, night, shade = false }) {
      const px = Math.max(16, Math.min(1024, Math.round(pixels)));
      if (canvas.width !== px) canvas.width = canvas.height = px;
      const { vao, n } = get(type);
      gl.viewport(0, 0, px, px);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.bindVertexArray(vao);
      gl.uniformMatrix3fv(at.turn, false, [...nose, ...left, ...top]);
      gl.uniform1f(at.size, metres / 2);
      gl.uniform3fv(at.sun, sun);
      gl.uniform1f(at.night, night);
      gl.uniform1f(at.half_, type.length / 2);
      gl.uniform1f(at.r, SHAPES[type.id].r);
      gl.uniform1f(at.fine, px / metres > 6 ? 1 : 0);
      const s = SHAPES[type.id];
      gl.uniform1f(at.tall, s.tall ?? 1);
      gl.uniform1f(at.lod, Math.max(0, Math.log2((ART.wide / type.length / px) * metres) - 0.5));
      gl.uniform1f(at.droop, s.droop ?? 0);
      gl.uniform1f(at.rise, s.rise ?? 0);
      const back = Math.tan(s.fin.sweep * RAD);
      gl.uniform2f(at.edge, -type.length / 2 + s.fin.root + s.r * 0.75 + s.r * 0.7 * back, back);
      gl.uniform3f(at.mark, -type.length / 2 + 6.2, 8.2, type.id === 'A388' ? 3.25 : 0);
      gl.uniform1i(at.shade, shade ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, n);
      return canvas;
    },
    free: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}
