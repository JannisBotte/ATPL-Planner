import type { Aircraft } from '../../engine/fleet';
import type { Vec } from '../../engine/globe';
import { ART, FIN, pictureOf } from './liveries';
import { modelOf, type Model } from './models';
import { bodyAt, SHAPES } from './shapes';

/**
 * The aircraft as small 3D models, drawn by the graphics chip into a picture of their own. Most come from a file (see
 * `models.ts`), the others, and all without a network, are built from their measures. Metres; x to the nose, y to the left wing, z up, the middle of the body at 0.
 */
/** What a surface is painted like: 0 body, 1 wing, 2 tail, 3 engine, 4 fan, 5 propeller, 6 glass. */
type Paint = 0 | 1 | 2 | 3 | 4 | 5;
const RAD = Math.PI / 180;
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec): Vec => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** All triangles of a type: position, normal, paint, and where on its part a point lies (see `put`). */
function build(type: Aircraft): Float32Array {
  const s = SHAPES[type.id];
  const L = type.length;
  const out: number[] = [];
  /** A skin over a net of points; `spot` says where on the part a point lies: around a ring, or along a wing or an engine. */
  const skin = (net: Vec[][], paint: Paint, spot: (i: number, j: number) => [number, number] = () => [0.3, 0]) => {
    const [R, C] = [net.length, net[0].length];
    const p = (i: number, j: number) => net[Math.max(0, Math.min(R - 1, i))][(j + C) % C];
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
    const put = (i: number, j: number) => out.push(...p(i, j), ...normal(i, j), paint, ...spot(i, j % C));
    for (let i = 0; i + 1 < R; i++)
      for (let j = 0; j < C; j++)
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
  const around =
    (n: number) =>
    (_: number, j: number): [number, number] => [Math.cos((j / n) * 2 * Math.PI), Math.sin((j / n) * 2 * Math.PI)];
  const body: Vec[][] = [];
  for (let i = 0; i <= 56; i++) {
    const x = (i / 56) ** 1.35 * L;
    const { mid, ry, rz, top } = bodyAt(s, L, x);
    body.push(ring(L / 2 - x, 0, mid, ry, rz, top, 32));
  }
  skin(body, 0, around(32));
  /** A smooth pod along the body: the fairing where the wing joins, those over the tracks of the flaps. */
  const pod = (x: number, y: number, z: number, long: number, ry: number, rz: number, slope = 0) =>
    skin(
      Array.from({ length: 11 }, (_, i) => {
        const k = Math.sin((i / 10) * Math.PI) ** 0.7;
        return ring(x - (i / 10) * long, y, z + slope * i, ry * k + 0.005, rz * k + 0.005, 0, 14);
      }),
      3,
    );

  /** A wing from one section to the next; a section: front edge, chord, thickness. */
  const foil = (sections: { at: Vec; chord: number; thick: number }[], paint: Paint, upright = false) => {
    const line: [number, number][] = [
      [0, 0],
      [0.05, 0.55],
      [0.25, 1],
      [0.6, 0.7],
      [0.97, 0.09],
      [1, 0.02],
      [0.97, -0.06],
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
      (_, j) => [line[j % line.length][0], 0],
    );
  };
  const w = s.wing;
  const lead = L / 2 - w.at * L;
  if (!s.props) pod(lead + 0.12 * w.root, 0, -s.r * 0.62 * (s.tall ?? 1), w.root * 1.55, s.r * 0.98, s.r * 0.5);
  const half = type.span / 2;
  const back = Math.tan(w.sweep * RAD);
  const rise = Math.tan(w.dihedral * RAD);
  const [bend, reach] = [w.kink[0] * half, half - w.let * 0.45];
  for (const side of [1, -1]) {
    const cut = (y: number, chord: number, thick: number) => ({
      at: [lead - y * back, side * y, w.up + y * rise + (y / half) ** 2 * half * 0.03] as Vec,
      chord,
      thick,
    });
    const tip = cut(reach, w.tip, 0.09);
    const wing = [cut(0, w.root, 0.14), cut(bend, w.kink[1], 0.11), tip];
    // the tip bends up and back
    if (w.let)
      for (const k of [0.25, 0.5, 0.75, 1])
        wing.push({
          at: [
            tip.at[0] - w.let * (0.35 * k + 0.65 * k * k) - (w.rake ?? 0) * k * k,
            side * (reach + (half - reach) * Math.sin((k * Math.PI) / 2)),
            tip.at[2] + w.let * (1 - Math.cos((k * Math.PI) / 2)),
          ],
          chord: w.tip * (1 - 0.62 * k),
          thick: 0.085,
        });
    foil(wing, 1);
    if (!s.props)
      for (const k of [0.24, 0.44, 0.62]) {
        const y = k * half;
        const chord =
          k < w.kink[0]
            ? w.root + ((w.kink[1] - w.root) * k) / w.kink[0]
            : w.kink[1] + ((w.tip - w.kink[1]) * (k - w.kink[0])) / (1 - w.kink[0]);
        const c = cut(y, chord, 0);
        pod(c.at[0] - chord * 0.62, side * y, c.at[2] - chord * 0.035, chord * 0.5, s.r * 0.09, s.r * 0.13);
      }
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
      if (e.nose && side < 0) continue;
      const front = e.nose ? L / 2 + 0.15 + e.ahead : lead - e.y * back + e.ahead;
      const zE = e.nose ? -s.r * 0.1 : s.prop ? w.up + e.y * rise + 0.12 : s.props ? w.up + 0.1 : w.up + e.y * rise - e.r * 1.25;
      const shape: [number, number][] = s.prop
        ? [
            [0.04, 0.5],
            [0, 0.86],
            [0.05, 0.98],
            [0.3, 1],
            [0.42, 0.96],
            [0.44, 0.72],
            [0.75, 0.6],
            [1, 0.3],
          ]
        : s.props
          ? [
              [0, 0.5],
              [0.12, 0.9],
              [0.4, 1],
              [0.8, 0.7],
              [1, 0.2],
            ]
          : [
              [0.035, 0.8],
              [0.005, 0.88],
              [0, 0.93],
              [0.02, 0.975],
              [0.08, 1.01],
              [0.3, 1.03],
              [0.5, 1],
              [0.66, 0.88],
              [0.73, 0.79],
              [0.74, 0.55],
              [0.86, 0.46],
              [1, 0.2],
            ];
      // teeth: every fourth point reaches farthest back, where the cowling ends
      const tooth = (k: number, j: number) => (s.teeth && k > 0.7 && k < 0.8 ? [0, 0.5, 1, 0.5][j % 4] * e.r * 0.3 : 0);
      skin(
        shape.map(([k, r]) =>
          ring(front - k * e.long, side * e.y, zE, e.r * r, e.r * r, 0, s.teeth ? 64 : 24).map(([x, y, z], j): Vec => [
            x - tooth(k, j),
            y,
            z,
          ]),
        ),
        3,
        (i) => [s.props ? 0.3 : shape[i][0], 0],
      );
      if (s.props) {
        const x = front + 0.12;
        if (s.prop)
          skin(
            [ring(front - 0.08, side * e.y, zE, 0.1, 0.1, 0, 36), ring(front - 0.06, side * e.y, zE, e.r * 0.86, e.r * 0.86, 0, 36)],
            4,
            around(36),
          );
        skin(
          [
            ring(x + (s.hub ? 0.18 : s.prop ? 0.3 : 0.5), side * e.y, zE, 0.02, 0.02, 0, 12),
            ring(x - 0.1, side * e.y, zE, s.hub ?? 0.3, s.hub ?? 0.3, 0, 12),
          ],
          4,
        );
        skin(
          [ring(x, side * e.y, zE, s.hub ?? 0.25, s.hub ?? 0.25, 0, 36), ring(x, side * e.y, zE, s.prop ?? 1.96, s.prop ?? 1.96, 0, 36)],
          5,
        );
      } else {
        skin(
          [
            ring(front + e.long * 0.02, side * e.y, zE, 0.01, 0.01, 0, 36),
            ring(front - e.long * 0.05, side * e.y, zE, e.r * 0.26, e.r * 0.26, 0, 36),
            ring(front - e.long * 0.04, side * e.y, zE, e.r * 0.82, e.r * 0.82, 0, 36),
          ],
          4,
          around(36),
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
  for (const [x, y, z, r] of s.gear ?? [])
    for (const side of y ? [1, -1] : [1]) {
      // a wheel: rings around the axle; and the leg above it
      skin(
        [
          [-0.8, 0.01],
          [-0.9, 0.3],
          [-1, 0.75],
          [-0.7, 1],
          [0.7, 1],
          [1, 0.75],
          [0.9, 0.3],
          [0.8, 0.01],
        ].map(([k, q]) => ring(0, 0, 0, r * q, r * q, 0, 24).map(([, a, b]): Vec => [x + a, side * y + k * r * 0.3, z + b])),
        3,
      );
      if (s.spats) {
        pod(x + 0.42, side * y, z + 0.08, 1.05, 0.13, 0.2);
        // the leg: from the wing, or from under the engine
        foil(
          [
            { at: [x + 0.08, side * y, z + 0.1], chord: 0.16, thick: 0.35 },
            { at: [x + (y ? 0.12 : -0.05), side * (y - (y ? 0.12 : 0)), y ? w.up : -s.r * 0.6], chord: 0.2, thick: 0.35 },
          ],
          3,
          true,
        );
      } else if (y)
        foil(
          [
            { at: [x + 0.12, side * (y - 0.32), z], chord: 0.24, thick: 0.5 },
            { at: [x + 0.2, side * (y - 0.1), w.up], chord: 0.4, thick: 0.5 },
          ],
          3,
          true,
        );
    }
  const f = s.fin;
  const foot = -L / 2 + f.root + s.r * (s.props ? 0.6 : 0.75);
  if (s.fins)
    for (const { y, rows } of s.fins)
      for (const side of y ? [1, -1] : [1])
        foil(
          rows.map(([ahead, z, chord]) => ({ at: [-L / 2 + ahead, side * y, z], chord, thick: 0.1 })),
          2,
          true,
        );
  else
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
in vec3 p; in vec3 n; in float paint; in vec2 spot; uniform mat3 turn; uniform float size, unit, near, deep; uniform vec3 mid;
out vec3 at; out vec3 face; out vec2 on; out float over; out vec3 eye; flat out int kind;
void main() {
  at = p * unit; face = turn * n; over = n.z; on = spot; kind = int(paint + .5);
  vec3 q = (turn * at - mid) / size;
  // near: how strongly what is closer looks larger; the middle keeps its size
  eye = vec3(-q.xy * near, 1.);
  gl_Position = vec4(q.xy, -q.z * .5 * deep, 1. - q.z * near);
}`;
const FRAGMENT = `#version 300 es
precision highp float; precision highp sampler2DShadow; in vec3 at; in vec3 face; in vec2 on; in float over; in vec3 eye; flat in int kind; out vec4 color;
// the light: where the sun and the sky are, and what the sun sees (its depth picture)
uniform vec3 sun, sky; uniform bool shaded; uniform mat3 toSun; uniform float reach; uniform sampler2DShadow seen;
uniform float night, half_, wide, r, fine; uniform bool shade, panes;
// the livery: its picture, how coarse to read it, the picture on the fin (x, z, half its size), the fin's colour, its
// front edge where that is white (x at the foot, slope), and the cockpit windows (lower and upper edge, length)
uniform sampler2D art; uniform float lod; uniform vec3 mark, fin, glass; uniform vec2 edge; uniform int type;
/** Corrugated metal; the waves fade before they are finer than the picture. */
vec3 sheet(vec3 c, float v) { float w = v * 5.5; return c * (1. - .2 * (1. - smoothstep(.15, .5, fwidth(w))) * (.5 + .5 * sin(w * 6.2832))); }
/** 1 in the sun, 0 where another part of the aircraft is in between. */
float lit(float slant) {
  if (!shaded) return 1.;
  vec3 q = toSun * at / reach;
  vec3 w = vec3(q.xy * .5 + .5, .5 - q.z * .25 - .0012 - .002 * slant);
  float sum = 0.;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) sum += texture(seen, w + vec3(float(i), float(j), 0.) * .0008);
  return sum / 9.;
}
/** What is seen in a mirror: the ground, the bright haze above the horizon, the blue overhead. */
vec3 around(float up) {
  vec3 air = mix(vec3(.90, .94, 1.), vec3(.30, .50, .82), smoothstep(0., .75, up));
  return mix(vec3(.34, .36, .38), air, smoothstep(-.12, .06, up));
}
void main() {
  if (shade) { if (kind == 5) discard; color = vec4(0., 0., 0., 1.); return; }
  vec3 look = normalize(eye), n = normalize(face); float under = dot(n, look) < 0. ? -over : over; if (dot(n, look) < 0.) n = -n;
  vec3 c = vec3(.957, .961, .973); float gloss = 1., metal = 0.;
  if (kind == 0) {
    float nose = half_ - at.x;
    // seen from the side: 0 at the top, 1 at the belly; not over the edge into the other row
    float rim = min(.5, exp2(ceil(lod)) / ROW);
    float v = clamp(.5 - .5 * on.y / max(length(on), .01), rim, 1. - rim), u = nose / (2. * half_);
    vec2 where = at.y > 0. ? vec2(u, v * SIDE) : vec2(1. - u, (v + 1.) * SIDE);
    c = textureLod(art, where, lod).rgb;
    // the cockpit windows go round the nose, with their posts
    float pane = step(glass.x * r, at.z) * step(at.z, glass.y * r) * step(nose, glass.z * r);
    float turned = atan(abs(at.y), glass.z * r * 1.05 - nose);
    float post = min(abs(turned), min(abs(turned - .75), abs(turned - 1.5)));
    pane *= panes ? 1. : 0.;
    pane *= 1. - .8 * fine * (1. - smoothstep(.025, .045, post));
    c = mix(c, type == 1 ? vec3(.30, .33, .36) : vec3(.07, .09, .13), pane);
    // the outlet of the auxiliary power unit
    if (type == 3) { if (at.z > -.5) c = sheet(c, at.z); gloss = .4; } else if (type < 3 && nose > 2. * half_ - .25) c = vec3(.2);
  } else if (kind == 1) {
    // grey, the front edge bright metal, a line where the flaps begin
    c = mix(vec3(.90, .91, .93), vec3(.66, .69, .74), smoothstep(.05, .09, on.x)); metal = 1. - smoothstep(.05, .09, on.x);
    c *= 1. - .22 * fine * (1. - smoothstep(.008, .02, abs(on.x - .74)));
    if (type == 3) {
      // bare metal, black behind the engines, the registration across both wings
      c = sheet(vec3(.80, .82, .85), at.y);
      float y = abs(at.y);
      if (at.x > 0. && abs(y - 3.5) < .62 + .25 * on.x) c = vec3(.09);
      vec2 q = vec2((at.y > 0. ? 12.4 - at.y : -4.8 - at.y) / 7.6, (on.x - .2) / .5);
      if (at.x > -3. && y > 4.8 && y < 12.4 && q.y > 0. && q.y < 1.) c = mix(c, vec3(.09), textureLod(art, vec2(BADGE.x + (1. - BADGE.x) * (q.x + (at.y > 0. ? 0. : 1.)) * .5, 2. * SIDE + q.y * BADGE.y), lod).r);
    }
    if (type == 4) {
      vec2 q = vec2((-13.4 - at.y) / 7.6, (on.x - .22) / .42);
      if (under > 0. && at.x > -4. && q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.) c = mix(c, vec3(.05, .07, .16), textureLod(art, vec2(BADGE.x + (1. - BADGE.x) * q.x, 2. * SIDE + q.y * BADGE.y), lod).r);
    }
    float tip = smoothstep(.972, .976, abs(at.y) / wide);
    if (type == 2) c = mix(c, at.z > 2.9 ? vec3(.91, .70, .11) : vec3(.29, .51, .81), tip); else if (type != 3) c = mix(c, vec3(.93, .94, .96), tip);
  } else if (kind == 2) {
    c = fin;
    vec2 q = vec2(mark.x - at.x, mark.y - at.z) / mark.z;
    // read from the other side the crane still flies forward
    if (max(abs(q.x), abs(q.y)) < 1.) c = textureLod(art, vec2((q.x * .5 + .5) * BADGE.x, 2. * SIDE + (q.y * .5 + .5) * BADGE.y), lod).rgb;
    if (type == 3) c = sheet(c, at.z);
    if (at.x > edge.x - at.z * edge.y - .62) c = vec3(.95, .96, .98);
  } else if (kind == 3) {
    // the cowling: a lip of bare metal, the hot end dark
    c = mix(vec3(.66, .69, .73), c, smoothstep(.05, .06, on.x)); metal = 1. - smoothstep(.05, .06, on.x);
    c = mix(c, vec3(.36, .36, .38), smoothstep(.735, .745, on.x));
    if (type == 5) { c = vec3(.94, .95, .97); metal = 0.; } else if (type == 3) c = vec3(.09); else if (type == 4) { c = on.x > .8 ? vec3(.3, .27, .25) : vec3(.70, .72, .75); metal = on.x > .8 ? 0. : .6; }
  } else if (kind == 4) {
    // the fan
    float blade = .5 + .5 * sin(atan(on.y, on.x) * 22.);
    c = mix(vec3(.13, .14, .17), vec3(.13 + .22 * blade), fine); gloss = .3;
    // its cone, with the white mark that shows it turning
    float cone = length(on);
    if (cone < .3) c = mix(vec3(.24, .25, .28), vec3(.9), fine * (1. - smoothstep(.02, .05, abs(cone - .06 - .16 * fract(atan(on.y, on.x) / 6.2832)))));
  } else if (kind == 6) {
    c = type == 1 ? vec3(.30, .33, .36) : vec3(.05, .065, .09); gloss = 2.;
  } else { color = vec4(vec3(.75, .8, .88) * .28, .28); return; }
  float facing = dot(n, sun), light = facing > 0. ? facing * lit(1. - facing) : 0.;
  // the sky lights from above, the ground a little from below
  float up = dot(n, sky);
  vec3 day = c * (mix(vec3(.26, .26, .27), vec3(.50, .54, .61), up * .5 + .5) + vec3(.62, .59, .53) * light);
  // the paint mirrors the sky at a flat angle, bare metal always
  float flat_ = pow(1. - clamp(dot(n, look), 0., 1.), 5.);
  vec3 mirror = around(dot(reflect(-look, n), sky));
  day = mix(day, mirror * mix(vec3(1.), c, metal), clamp((.035 + .55 * flat_) * gloss + .5 * metal, 0., .85));
  float glint = max(dot(reflect(-sun, n), look), 0.);
  day += vec3(1., .96, .88) * (pow(glint, 220.) * .9 + pow(glint, 26.) * .10) * min(gloss, 1.) * step(.001, light);
  vec3 dark = c * (.40 + .26 * n.z) * vec3(.72, .82, 1.);
  color = vec4(mix(day, dark, night), 1.);
}`;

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
    options: {
      metres: number;
      pixels: number;
      sun: Vec;
      night: number;
      shade?: boolean;
      /** Seen from close by, `up` pointing to the sky: what is nearer looks larger, and its parts throw shadows on each other. */
      close?: { up: Vec; /** What is in the middle of the picture, in metres from that of the aircraft, as seen by you. */ mid?: Vec };
    },
  ) => HTMLCanvasElement;
  free: () => void;
}
export const wideOf = (t: Aircraft) => Math.hypot(t.span, t.length) * 1.02;

/** Null where the browser cannot draw them. A type whose file still loads is drawn as nothing; `ready` once it is there. */
export function makeModels(ready: () => void = () => {}): Models | null {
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
    if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(x));
    gl.attachShader(program, x);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const at = Object.fromEntries(
    [
      'turn',
      'size',
      'unit',
      'panes',
      'sun',
      'night',
      'half_',
      'wide',
      'r',
      'fine',
      'shade',
      'lod',
      'mark',
      'fin',
      'glass',
      'edge',
      'type',
      'near',
      'deep',
      'mid',
      'sky',
      'shaded',
      'toSun',
      'reach',
      'seen',
    ].map((x) => [x, gl.getUniformLocation(program, x)]),
  );
  // what the sun sees: only how far away it is
  const SEEN = 2048;
  const depth = (size: number) => {
    const x = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, x);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    return x;
  };
  gl.activeTexture(gl.TEXTURE1);
  const none = depth(1);
  let seen: { map: WebGLTexture; into: WebGLFramebuffer } | null = null;
  gl.uniform1i(at.seen, 1);
  gl.activeTexture(gl.TEXTURE0);
  let gone = false;
  type Made = { vao: WebGLVertexArrayObject; art: WebGLTexture; n: number; unit: number; panes: boolean; indexed: boolean };
  const made = new Map<string, Made | null>();
  const make = (type: Aircraft, model: Model | null): Made => {
    const art = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, art);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pictureOf(type, model?.body));
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    const [F, B] = [gl.FLOAT, gl.BYTE];
    const parts: [string, number, number, boolean, number][] = model
      ? [
          ['p', 3, gl.SHORT, false, 0],
          ['n', 3, B, true, 6],
          ['paint', 1, gl.UNSIGNED_BYTE, false, 9],
          ['spot', 2, B, true, 10],
        ]
      : [
          ['p', 3, F, false, 0],
          ['n', 3, F, false, 12],
          ['paint', 1, F, false, 24],
          ['spot', 2, F, false, 28],
        ];
    const data = model ? model.points : build(type);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    for (const [name, size, kind, whole, from] of parts) {
      const a = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, size, kind, whole, model ? 12 : 36, from);
    }
    if (model) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, model.triangles, gl.STATIC_DRAW);
    }
    return {
      vao,
      art,
      n: model ? model.triangles.length : data.length / 9,
      unit: model?.step ?? 1,
      panes: !model?.glass,
      indexed: !!model,
    };
  };
  const get = (type: Aircraft) => {
    const m = made.get(type.id);
    if (m !== undefined) return m;
    made.set(type.id, null);
    void modelOf(type.id).then((model) => {
      if (gone) return;
      made.set(type.id, make(type, model));
      ready();
    });
    return null;
  };
  return {
    draw(type, { nose, left, top }, { metres, pixels, sun, night, shade = false, close }) {
      const px = Math.max(16, Math.min(1024, Math.round(pixels)));
      if (canvas.width !== px) canvas.width = canvas.height = px;
      const m = get(type);
      gl.bindTexture(gl.TEXTURE_2D, m?.art ?? null);
      gl.viewport(0, 0, px, px);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (!m) return canvas;
      gl.bindVertexArray(m.vao);
      gl.uniform1f(at.unit, m.unit);
      gl.uniform1i(at.panes, m.panes ? 1 : 0);
      gl.uniformMatrix3fv(at.turn, false, [...nose, ...left, ...top]);
      gl.uniform1f(at.size, metres / 2);
      gl.uniform3fv(at.sun, sun);
      gl.uniform1f(at.night, night);
      gl.uniform1f(at.half_, type.length / 2);
      gl.uniform1f(at.r, SHAPES[type.id].r);
      gl.uniform1f(at.fine, px / metres > 6 ? 1 : 0);
      const s = SHAPES[type.id];
      gl.uniform1f(at.wide, type.span / 2);
      gl.uniform1f(at.lod, Math.max(0, Math.log2((ART.wide / type.length / px) * metres) - 0.5));
      const file = m.indexed ? s.file : undefined;
      gl.uniform3fv(at.glass, file?.glass ?? s.glass);
      gl.uniform3fv(at.fin, FIN[type.id]);
      // only the anniversary livery has a white front edge
      const back = Math.tan(s.fin.sweep * RAD);
      const [foot, slope] = file?.edge ?? [s.fin.root + s.r * 0.75 + s.r * 0.7 * back, back];
      gl.uniform2f(at.edge, type.id === 'A388' ? foot - type.length / 2 : 1e4, slope);
      const mark = file?.mark ?? s.fin.mark;
      gl.uniform3f(at.mark, mark[0] - type.length / 2, mark[1], mark[2]);
      gl.uniform1i(
        at.type,
        type.id === 'A333' ? 2 : type.id === 'A388' ? 1 : type.id === 'JU52' ? 3 : type.id === 'CONI' ? 4 : type.id === 'SR20' ? 5 : 0,
      );
      const all = () => (m.indexed ? gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0) : gl.drawArrays(gl.TRIANGLES, 0, m.n));
      gl.uniform3fv(at.sky, close?.up ?? [0, 0, 1]);
      gl.uniform1i(at.shaded, 0);
      gl.uniform1f(at.near, 0);
      gl.uniform1f(at.deep, 1);
      gl.uniform3f(at.mid, 0, 0, 0);
      if (close) {
        // first from the sun
        const reach = wideOf(type) / 2 + 2;
        const side = unit(cross(Math.abs(sun[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], sun));
        const over = cross(sun, side);
        const from = [nose, left, top].flatMap((v) => [dot(side, v), dot(over, v), dot(sun, v)]);
        gl.activeTexture(gl.TEXTURE1);
        if (!seen) {
          seen = { map: depth(SEEN), into: gl.createFramebuffer() };
          gl.bindFramebuffer(gl.FRAMEBUFFER, seen.into);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, seen.map, 0);
          gl.drawBuffers([gl.NONE]);
        }
        gl.bindTexture(gl.TEXTURE_2D, none);
        gl.bindFramebuffer(gl.FRAMEBUFFER, seen.into);
        gl.viewport(0, 0, SEEN, SEEN);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.uniform1i(at.shade, 1);
        gl.uniformMatrix3fv(at.turn, false, from);
        gl.uniform1f(at.size, reach);
        all();
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, px, px);
        gl.bindTexture(gl.TEXTURE_2D, seen.map);
        gl.activeTexture(gl.TEXTURE0);
        gl.uniformMatrix3fv(at.turn, false, [...nose, ...left, ...top]);
        gl.uniform1f(at.size, metres / 2);
        gl.uniformMatrix3fv(at.toSun, false, from);
        gl.uniform1f(at.reach, reach);
        gl.uniform1i(at.shaded, 1);
        gl.uniform1f(at.near, 0.16);
        gl.uniform1f(at.deep, Math.min(1, metres / 2 / reach));
        gl.uniform3fv(at.mid, close.mid ?? [0, 0, 0]);
      }
      gl.uniform1i(at.shade, shade ? 1 : 0);
      all();
      return canvas;
    },
    free: () => {
      gone = true;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
