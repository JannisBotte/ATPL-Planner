import { look, vecOf, viewOf, type Spot, type Vec } from '../../engine/globe';
import day from './day.webp';
import fields from './fields';
import lights from './lights.webp';

/**
 * The Earth from space, drawn by the graphics chip, with the sun where it stands. One picture of the whole world, and
 * where you come closer the sharp pieces of what is in view (see README.md). Loaded only when the globe is opened.
 */
const PIECES = import.meta.glob<string>('./tiles/*.webp', { eager: true, query: '?url', import: 'default' });
/** The whole world in sharp pieces of 1024 pixels, row by row from the north west; open sea has none. */
const [COLS, ROWS, SIZE] = [16, 8, 1024];
const MID = Array.from({ length: COLS * ROWS }, (_, k) =>
  vecOf({ lat: 90 - ((Math.floor(k / COLS) + 0.5) * 180) / ROWS, lon: (((k % COLS) + 0.5) * 360) / COLS - 180 }),
);

/**
 * Still closer: satellite pictures, each 1024 pixels wide. `m` pieces of a 32 x 16 grid, 1.2 km a pixel, all land there
 * is; `a` pieces of a 64 x 32 grid, about 600 m; `b` the
 * surroundings of an airport, about 70 m; `c` the airport itself, 11 to 17 m, so its runways can be seen.
 */
const CLOSER = import.meta.glob<string>('./near/*/*.webp', { eager: true, query: '?url', import: 'default' });
export interface Near {
  level: 'm' | 'a' | 'b' | 'c';
  url: string;
  /** North and west edge, height and width in degrees. */
  n: number;
  w: number;
  high: number;
  wide: number;
  mid: Vec;
  /** Where nothing joins on: its edge fades out (west, east, north, south). */
  fade: [number, number, number, number];
}
/** The coarse ones first. */
const ORDER = { m: 0, a: 1, b: 2, c: 3 };
/** Height of the surroundings of an airport in degrees. */
const AROUND = 0.65;
export const NEAR: Near[] = Object.entries(CLOSER).map(([path, url]) => {
  const [, level, name] = /(\w)\/(\w+)\.webp$/.exec(path)! as unknown as [string, Near['level'], string];
  const grid = 360 / (level === 'm' ? 32 : 64);
  let [n, w, high, wide] = [0, 0, grid, grid];
  let fade: Near['fade'] = [1, 1, 1, 1];
  if (level === 'm') {
    // cut from the same picture as what lies under it: no edge to hide
    [n, w] = [90 - Math.floor(+name / 32) * grid, (+name % 32) * grid - 180];
    fade = [0, 0, 0, 0];
  } else if (level === 'a') {
    const [row, col] = [Math.floor(+name / 64), +name % 64];
    [n, w] = [90 - row * grid, col * grid - 180];
    const none = (r: number, c: number) => (CLOSER[`./near/a/${r * 64 + ((c + 64) % 64)}.webp`] ? 0 : 1);
    fade = [none(row, col - 1), none(row, col + 1), none(row - 1, col), none(row + 1, col)];
  } else {
    const f = fields.find((x) => x.code === name)!;
    high = level === 'b' ? AROUND : f.high;
    wide = high / Math.cos((f.lat * Math.PI) / 180);
    [n, w] = [f.lat + high / 2, f.lon - wide / 2];
  }
  return { level, url, n, w, high, wide, mid: vecOf({ lat: n - high / 2, lon: w + wide / 2 }), fade };
});
/** How close you may come at a place before the ground gets blurred, as zoom of the globe. */
export function deepest({ lat, lon }: Spot): number {
  const inside = (p: Near, by: number) =>
    Math.abs(lat - p.n + p.high / 2) < (p.high / 2) * by &&
    Math.abs(((((lon - p.w - p.wide / 2 + 180) % 360) + 360) % 360) - 180) < (p.wide / 2) * by;
  let best = 14;
  for (const p of NEAR)
    if (inside(p, p.level < 'b' || p.level === 'm' ? 1 : 0.95)) best = Math.max(best, { m: 24, a: 45, b: 260, c: 1000 }[p.level]);
  return best;
}
/** From this radius of the ball in pixels on, the next pieces are sharper than what is there; on a finer screen later. */
const FROM = { m: 2300, a: 4800, b: 15000, c: 100000 };
const fineness = () => Math.max(1, Math.min(3, window.devicePixelRatio || 1) * 0.7);

const VERTEX = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`;
const fragment = (slots: number, near: number) => `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
uniform vec2 mid; uniform float r, dpr, ready, close; uniform vec3 right, up, front, sun;
uniform sampler2D day, lights; uniform sampler2DArray sharp;
uniform int slot[${COLS * ROWS}]; uniform float shown[${slots}];
// the satellite pictures: how many, coarse ones first, each with its place, edges and how far it has faded in
uniform sampler2DArray near; uniform int many; uniform vec4 box[${near}]; uniform vec4 rim[${near}]; uniform vec2 which[${near}];
uniform vec2 tilt; uniform float low, glow;
out vec4 color;
const float PI = 3.14159265;
float hash(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
// a sky that turns with the Earth
vec3 stars(vec3 dir) {
  vec3 p = dir * 70.; vec3 id = floor(p); float h = hash(id);
  if (h < .975) return vec3(0.);
  float glow = smoothstep(.16, 0., length(fract(p) - .5)) * (.12 + .5 * hash(id + 7.));
  return glow * mix(vec3(.75, .86, 1.), vec3(1., .9, .78), hash(id + 3.));
}
void main() {
  vec2 q = (gl_FragCoord.xy - mid) / r;
  float d = length(q);
  vec3 air = vec3(.30, .58, 1.);
  float inside = 1. - smoothstep(1. - 1.5 / r, 1. + .5 / r, d);
  // the air around the ball: a fine bright line and a soft glow, a little stronger where the light comes from
  float lit = smoothstep(-1.2, 1.2, dot(vec2(-.45, .7), q));
  float out1 = max(d - 1., 0.);
  float halo = exp(-out1 * 60.) * (.42 + .45 * lit) + exp(-out1 * 14.) * (.10 + .26 * lit);
  if (inside == 0.) {
    vec3 dir = normalize(right * (gl_FragCoord.x - mid.x) + up * (gl_FragCoord.y - mid.y) - front * dpr * 900.);
    vec3 s = stars(dir) * (1. - halo);
    color = vec4(mix(s, air, 0.) + air * halo, max(halo, max(s.r, max(s.g, s.b))));
    return;
  }
  float z = sqrt(max(0., 1. - d * d));
  vec3 n = right * q.x + up * q.y + front * z;
  float u = atan(n.y, n.x) / (2. * PI) + .5;
  float v = acos(clamp(n.z, -1., 1.)) / PI;
  // across the date line u jumps: take the steps of the copy that does not
  float w = fract(u + .5);
  vec2 dx = vec2(abs(dFdx(u)) < abs(dFdx(w)) ? dFdx(u) : dFdx(w), dFdx(v));
  vec2 dy = vec2(abs(dFdy(u)) < abs(dFdy(w)) ? dFdy(u) : dFdy(w), dFdy(v));
  vec3 land = textureGrad(day, vec2(u, v), dx, dy).rgb;
  vec2 cell = vec2(min(u, .999999) * ${COLS}., min(v, .999999) * ${ROWS}.);
  int s0 = slot[int(cell.y) * ${COLS} + int(cell.x)];
  if (s0 >= 0) {
    vec2 k = vec2(${COLS}., ${ROWS}.);
    vec3 fine = textureGrad(sharp, vec3(fract(cell), float(s0)), dx * k, dy * k).rgb;
    land = mix(land, fine, shown[s0] * smoothstep(.12, .3, z));
  }
  if (many > 0) {
    // degrees from the middle of the picture, worked out from there, so they stay exact from very close by
    float a = tilt.x * z - tilt.y * q.y;
    float c1 = length(vec2(q.x, a));
    vec2 off = vec2(atan(q.x, a), asin(clamp(q.y - q.x * q.x / (c1 + a) * tilt.y, -1., 1.))) * 57.29577951;
    vec2 ox = dFdx(off), oy = dFdy(off);
    if (a > 0.) for (int i = 0; i < many; i++) {
      vec2 size = box[i].zw;
      vec2 k = box[i].xy + off * size;
      if (k.x < 0. || k.y < 0. || k.x > 1. || k.y > 1.) continue;
      vec4 e = mix(vec4(1.), smoothstep(0., .09, vec4(k.x, 1. - k.x, k.y, 1. - k.y)), rim[i]);
      land = mix(land, textureGrad(near, vec3(k, which[i].x), ox * size, oy * size).rgb, which[i].y * e.x * e.y * e.z * e.w);
    }
  }
  float city = textureGrad(lights, vec2(u, v), dx, dy).r;
  float far = 1. - low;
  float water = smoothstep(.08, .22, land.b - land.r) * (1. - smoothstep(.6, .8, land.r));
  // the light comes from over your left shoulder, so the ball is round and no part of it is lost in the dark
  float shape = max(dot(vec3(q, z), normalize(vec3(-.42, .52, .85))), 0.);
  vec3 c = clamp(mix(vec3(dot(land, vec3(.3, .59, .11))), land, 1. + .14 * far), 0., 1.);
  c *= mix(.58 + .62 * shape, 1.03, max(low, close * .75));
  // the sun on the sea: a wide soft sheen with a small bright middle
  c += far * (1. - close * .8) * water * (pow(shape, 14.) * vec3(.05, .09, .13) + pow(shape, 90.) * vec3(.13, .14, .13));
  // where it is night now: a blue veil and the lights of the towns, with a warm seam where the sun rises and sets
  float high = dot(n, sun);
  float night = 1. - smoothstep(-.18, .12, high);
  c *= mix(vec3(1.), vec3(1.10, .97, .86), far * exp(-pow((high - .05) * 11., 2.)) * .8);
  vec3 veil = c * mix(vec3(.46, .55, .76), vec3(.60, .66, .82), max(low, close * .5)) + vec3(.004, .010, .030);
  c = mix(c, veil + pow(city, 1.15) * vec3(1., .78, .46) * glow * 1.15, night);
  c = mix(vec3(.05, .15, .31) * (.5 + .6 * shape), c, ready);
  // looking through more and more air towards the edge
  float haze = pow(1. - z, 2.4);
  c = mix(c, vec3(.34, .60, .98) * (.50 + .55 * lit), haze * .72 * (1. - .6 * close));
  color = vec4(mix(air * halo, c, inside), mix(halo, 1., inside));
}`;

export interface Ball {
  draw: (mid: [number, number], r: number, spot: Spot, sun: Vec) => void;
  /** Whether a sharp piece is still fading in, so another picture has to follow. */
  busy: () => boolean;
  free: () => void;
}

/** Null where the browser cannot draw it. `onReady` comes when the pictures are there. */
export function makeBall(canvas: HTMLCanvasElement, onReady: () => void): Ball | null {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true });
  if (!gl) return null;
  const phone = Math.min(window.screen.width, window.screen.height) < 700;
  const slots = phone ? 12 : 24;
  const places = phone ? 16 : 26;
  const program = gl.createProgram();
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, fragment(slots, places)],
  ] as const) {
    const s = gl.createShader(kind)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(p);
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  const at = (name: string) => gl.getUniformLocation(program, name);
  const where = Object.fromEntries(
    [
      'mid',
      'r',
      'dpr',
      'ready',
      'close',
      'right',
      'up',
      'front',
      'sun',
      'slot',
      'shown',
      'many',
      'box',
      'rim',
      'which',
      'tilt',
      'low',
      'glow',
    ].map((x) => [x, at(x)]),
  );
  const fine = gl.getExtension('EXT_texture_filter_anisotropic');
  const crisp = (kind: number) => fine && gl.texParameterf(kind, fine.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  let ready = 0;
  let gone = false;
  const load = (url: string, then: (img: HTMLImageElement) => void) => {
    const img = new Image();
    img.onload = () => !gone && then(img);
    img.onerror = () => {
      waiting = Math.max(0, waiting - 1);
    };
    img.src = url;
  };
  [day, lights].forEach((url, unit) => {
    gl.uniform1i(at(['day', 'lights'][unit]), unit);
    gl.activeTexture(gl.TEXTURE0 + unit);
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    load(url, (img) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      // on a phone, or where the chip takes no larger picture, the lights at half their size
      let from: TexImageSource = img;
      if (unit && (phone || gl.getParameter(gl.MAX_TEXTURE_SIZE) < img.width)) {
        const c = document.createElement('canvas');
        [c.width, c.height] = [img.width / 2, img.height / 2];
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
        from = c;
      }
      if (unit) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, from);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, from);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      crisp(gl.TEXTURE_2D);
      if (!unit) ready = 1;
      onReady();
    });
  });

  // the sharp pieces: a fixed number of places each, the ones least in view make room
  const LEVELS = 3;
  const small = document.createElement('canvas');
  let waiting = 0;
  const store = (unit: number, name: string, slots: number, urlOf: (k: number) => string) => {
    gl.uniform1i(at(name), unit);
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, gl.createTexture());
    let room = false;
    const held: ({ k: number; since: number } | null)[] = Array(slots).fill(null);
    const asked = new Set<number>();
    const put = (k: number, img: HTMLImageElement) => {
      if (!mine.wanted.includes(k)) return;
      let s = held.indexOf(null);
      if (s < 0) s = held.findIndex((x) => !mine.wanted.includes(x!.k));
      if (s < 0) return;
      gl.activeTexture(gl.TEXTURE0 + unit);
      if (!room) {
        gl.texStorage3D(gl.TEXTURE_2D_ARRAY, LEVELS, gl.RGB8, SIZE, SIZE, slots);
        gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        crisp(gl.TEXTURE_2D_ARRAY);
        room = true;
      }
      for (let level = 0; level < LEVELS; level++) {
        const size = SIZE >> level;
        let from: TexImageSource = img;
        if (level) {
          small.width = small.height = size;
          small.getContext('2d')!.drawImage(img, 0, 0, size, size);
          from = small;
        }
        gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, level, 0, 0, s, size, size, 1, gl.RGB, gl.UNSIGNED_BYTE, from);
      }
      held[s] = { k, since: performance.now() };
    };
    const mine = {
      held,
      wanted: [] as number[],
      fetch() {
        for (const k of mine.wanted) {
          if (waiting >= 6) return;
          if (asked.has(k) || held.some((x) => x?.k === k)) continue;
          asked.add(k);
          waiting++;
          load(urlOf(k), (img) => {
            waiting--;
            asked.delete(k);
            put(k, img);
            onReady();
          });
        }
      },
    };
    return mine;
  };
  const sharp = store(2, 'sharp', slots, (k) => PIECES[`./tiles/${k}.webp`]);
  const near = store(4, 'near', places, (k) => NEAR[k].url);
  const place = new Int32Array(COLS * ROWS);
  /** The pieces in view, the middle first, once the whole picture is no longer sharp enough. */
  const choose = (r: number, view: ReturnType<typeof viewOf>) => {
    if (!ready || r < 520) return (sharp.wanted = near.wanted = []);
    const [w, h] = [canvas.width / 2 / r, canvas.height / 2 / r];
    // a piece reaches about 16 degrees from its middle
    const reach = 0.28;
    sharp.wanted = MID.map((m, k) => ({ k, ...look(m, view), z: m[0] * view.out[0] + m[1] * view.out[1] + m[2] * view.out[2] }))
      .filter((t) => PIECES[`./tiles/${t.k}.webp`] && t.z > 0 && Math.abs(t.x) < w + reach && Math.abs(t.y) < h + reach)
      .sort((a, b) => b.z - a.z)
      .slice(0, slots)
      .map((t) => t.k);
    // the coarse satellite pictures first, then the finer ones; a piece out of the picture is not fetched. Where finer
    // ones come, only the middle ones of the coarser, so there is room for all
    const at = r / fineness();
    const left = { m: at > FROM.a ? 6 : places, a: at > FROM.b ? 6 : places, b: places, c: places };
    near.wanted =
      at < FROM.m
        ? []
        : NEAR.map((p, k) => ({ p, k, ...look(p.mid, view) }))
            .filter(({ p, x, y, seen }) => {
              const [half, side] = [(p.high * Math.PI) / 360, ((p.wide * Math.PI) / 360) * Math.hypot(p.mid[0], p.mid[1]) * 1.06];
              return seen && at > FROM[p.level] && Math.abs(x) < w + side && Math.abs(y) < h + half;
            })
            .sort((a, b) => ORDER[a.p.level] - ORDER[b.p.level] || Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))
            .filter(({ p }) => left[p.level]-- > 0)
            .slice(0, places)
            .map((t) => t.k);
    near.fetch();
    sharp.fetch();
  };

  return {
    draw(mid, r, spot, sun) {
      const view = viewOf(spot);
      choose(r, view);
      const now = performance.now();
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(where.mid, mid[0], canvas.height - mid[1]);
      gl.uniform1f(where.r, r);
      gl.uniform1f(where.dpr, Math.min(3, window.devicePixelRatio || 1));
      gl.uniform1f(where.ready, ready);
      gl.uniform1f(where.close, Math.max(0, Math.min(1, r / Math.min(canvas.width, canvas.height) - 0.5)));
      gl.uniform3fv(where.right, view.right);
      gl.uniform3fv(where.up, view.up);
      gl.uniform3fv(where.front, view.out);
      gl.uniform3fv(where.sun, sun);
      place.fill(-1);
      sharp.held.forEach((x, i) => x && (place[x.k] = i));
      gl.uniform1iv(where.slot, place);
      const since = (x: { since: number } | null) => (x ? Math.min(1, (now - x.since) / 350) : 0);
      gl.uniform1fv(where.shown, sharp.held.map(since));
      // what is there of the satellite pictures, coarse ones first
      const at = r / fineness();
      const there = near.held
        .map((x, slot) => ({ x, slot }))
        .filter(({ x }) => x && at > FROM[NEAR[x.k].level] * 0.8)
        .map(({ x, slot }) => ({ p: NEAR[x!.k], slot, on: since(x) * Math.min(1, (at / FROM[NEAR[x!.k].level] - 0.8) * 5) }))
        .sort((a, b) => ORDER[a.p.level] - ORDER[b.p.level]);
      gl.uniform1i(where.many, there.length);
      if (there.length) {
        const turn = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;
        gl.uniform4fv(
          where.box,
          there.flatMap(({ p }) => [turn(spot.lon - p.w - p.wide / 2) / p.wide + 0.5, (p.n - spot.lat) / p.high, 1 / p.wide, -1 / p.high]),
        );
        gl.uniform4fv(
          where.rim,
          there.flatMap(({ p }) => p.fade),
        );
        gl.uniform2fv(
          where.which,
          there.flatMap(({ slot, on }) => [slot, on]),
        );
      }
      const tilt = (spot.lat * Math.PI) / 180;
      gl.uniform2f(where.tilt, Math.cos(tilt), Math.sin(tilt));
      // the lights are a coarse picture: from close by they would be blots
      gl.uniform1f(where.glow, 1 - Math.max(0, Math.min(1, Math.log(r / 1300) / 1.25)) * 0.97);
      gl.uniform1f(where.low, Math.max(0, Math.min(1, Math.log(r / 9000) / 2.4)));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    busy: () => [...sharp.held, ...near.held].some((x) => x && performance.now() - x.since < 400),
    free() {
      gone = true;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
