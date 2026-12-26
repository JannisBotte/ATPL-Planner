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
    wing: { at: 0.3, root: 18.5, kink: [0.36, 11.2], tip: 3.8, sweep: 36, up: -2.2, dihedral: 6, let: 1 },
    engines: [
      { y: 14.9, r: 1.75, long: 6, ahead: 4.6 },
      { y: 25.7, r: 1.75, long: 6, ahead: 4.6 },
    ],
    fin: { high: 12.6, root: 12.8, tip: 4.8, sweep: 44 },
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
      ring(L / 2 - x, 0, -s.r * 0.22 * (1 - front) ** 2 + s.r * 0.72 * rear ** 1.7, s.r * k + 0.01, s.r * (s.tall ?? 1) * k + 0.01, top),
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
// the anniversary livery: its picture, how coarse to read it, and the mark on the fin (x, z, radius; 0 for none)
uniform sampler2D art; uniform float lod, tall; uniform vec3 mark;
void main() {
  if (shade) { if (kind == 5) discard; color = vec4(0., 0., 0., 1.); return; }
  vec3 n = normalize(face); if (n.z < 0.) n = -n;
  vec3 navy = vec3(.05, .13, .30), gold = vec3(.96, .72, .22), white = vec3(.95, .96, .98);
  vec3 c = white, blue = vec3(.02, .085, .30);
  bool jubilee = mark.z > 0.;
  if (kind == 0) {
    float nose = half_ - at.x;
    // the belly grey, a gold line, the windows, and the cockpit
    c = mix(vec3(.70, .74, .80), white, smoothstep(-.42 * r, -.36 * r, at.z));
    c = mix(c, navy, smoothstep(half_ * 1.62, half_ * 1.66, nose + at.z * 1.1));
    c = mix(c, gold, smoothstep(half_ * 1.58, half_ * 1.585, nose + at.z * 1.1) * (1. - smoothstep(half_ * 1.62, half_ * 1.625, nose + at.z * 1.1)));
    if (jubilee) {
      // around the body: 0 at the top, 1 at the belly; the left side in the upper half of the picture, the right below it
      float v = acos(clamp(at.z / tall / max(length(vec2(at.y, at.z / tall)), .01), -1., 1.)) / 3.14159;
      float u = nose / (2. * half_);
      vec2 where = at.y > 0. ? vec2(u, v * SIDE) : vec2(1. - u, (v + 1.) * SIDE);
      c = mix(blue, white, textureLod(art, where, lod).r);
    }
    float row = 1. - smoothstep(.07 * r, .10 * r, jubilee ? min(abs(at.z + .12 * r), abs(at.z - .56 * r)) : abs(at.z - .16 * r));
    float panes = mix(.45, step(.45, fract(at.x * 1.6)), fine);
    c = mix(c, vec3(.12, .17, .26), row * panes * .85 * step(2.6 * r, nose) * step(nose, half_ * 1.55));
    float glass = smoothstep(.26 * r, .32 * r, at.z) * (1. - smoothstep(.62 * r, .68 * r, at.z));
    c = mix(c, vec3(.06, .09, .15), glass * step(.55 * r, nose) * step(nose, 1.75 * r));
  } else if (kind == 1) c = jubilee ? vec3(.90, .92, .95) : vec3(.80, .83, .88);
  else if (kind == 2 && jubilee) {
    c = blue;
    vec2 q = vec2(mark.x - at.x, mark.y - at.z) / mark.z;
    if (max(abs(q.x), abs(q.y)) < 1.) c = mix(blue, white, textureLod(art, vec2((q.x * .5 + .5) * BADGE.x, 2. * SIDE + (q.y * .5 + .5) * BADGE.y), lod).r);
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

/** The picture of the anniversary livery: metres of the body to pixels, then the two sides and the mark of the fin. */
const ART = { wide: 2048, side: 344, badge: 256 };
/**
 * Lufthansa's anniversary livery of 2026, freely drawn: a large white crane along the deep blue body, its wings running
 * into those of the aircraft, "100" on the left and "1926 | 2026" on the right.
 */
function paintJubilee(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = ART.wide;
  canvas.height = ART.side * 2 + ART.badge;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = g.strokeStyle = '#fff';
  g.lineCap = 'round';
  const crane = () => {
    // head and beak, then the neck, growing into the body
    g.fill(
      new Path2D(
        'M292 152 L352 118 Q384 100 412 122 C470 160 540 172 640 166 C760 150 900 150 1010 176 L1215 196 L1000 262 L640 262 C560 240 470 190 404 152 Q384 140 356 144 Z',
      ),
    );
    // the feathers of the raised wing
    for (const [x, y, tipX, tipY] of [
      [650, 172, 1010, 34],
      [745, 172, 1085, 66],
      [840, 172, 1150, 98],
      [935, 178, 1205, 130],
    ])
      g.fill(new Path2D(`M${x} ${y} Q${x + 130} ${tipY + 20} ${tipX} ${tipY} Q${x + 210} ${tipY + 50} ${x + 100} ${y + 6} Z`));
    // the legs, stretched out behind
    g.lineWidth = 9;
    g.stroke(new Path2D('M1150 200 Q1400 214 1610 196 M1150 212 Q1400 232 1590 216'));
  };
  crane();
  g.font = '700 104px Helvetica, Arial, sans-serif';
  g.fillText('100', 1270, 158);
  g.save();
  g.translate(ART.wide, ART.side);
  g.scale(-1, 1);
  crane();
  g.restore();
  g.font = '700 62px Helvetica, Arial, sans-serif';
  g.fillText('1926 | 2026', ART.wide - 1270 - 330, ART.side + 146);
  // the small crane in its ring
  g.translate(ART.badge / 2, ART.side * 2 + ART.badge / 2);
  g.lineWidth = 11;
  g.beginPath();
  g.arc(0, 0, 112, 0, 7);
  g.stroke();
  g.rotate(-0.5);
  g.scale(0.15, 0.36);
  g.translate(-950, -165);
  crane();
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
    ['turn', 'size', 'sun', 'night', 'half_', 'r', 'fine', 'shade', 'lod', 'tall', 'mark'].map((x) => [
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
      const up = s.fin.high * 0.52;
      const foot = -type.length / 2 + s.fin.root + s.r * 0.75;
      const chord = s.fin.root * 0.92 + (s.fin.tip - s.fin.root * 0.92) * 0.44;
      gl.uniform3f(at.mark, foot - up * Math.tan(s.fin.sweep * RAD) - chord * 0.5, s.r * 0.7 + up, type.id === 'A388' ? 3.1 : 0);
      gl.uniform1i(at.shade, shade ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, n);
      return canvas;
    },
    free: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}
