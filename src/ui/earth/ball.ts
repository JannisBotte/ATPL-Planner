import { look, vecOf, viewOf, type Spot, type Vec } from '../../engine/globe';
import clouds from './clouds.webp';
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
 * Still closer: satellite pictures, each 1024 pixels wide. `a` pieces of a 64 x 32 grid, about 600 m a pixel; `b` the
 * surroundings of an airport, about 70 m; `c` the airport itself, 11 to 17 m, so its runways can be seen.
 */
const CLOSER = import.meta.glob<string>('./near/*/*.webp', { eager: true, query: '?url', import: 'default' });
export interface Near {
  level: 'a' | 'b' | 'c';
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
const GRID = 360 / 64;
/** Height of the surroundings of an airport in degrees. */
const AROUND = 0.65;
export const NEAR: Near[] = Object.entries(CLOSER).map(([path, url]) => {
  const [, level, name] = /(\w)\/(\w+)\.webp$/.exec(path)! as unknown as [string, Near['level'], string];
  let [n, w, high, wide] = [0, 0, GRID, GRID];
  let fade: Near['fade'] = [1, 1, 1, 1];
  if (level === 'a') {
    const [row, col] = [Math.floor(+name / 64), +name % 64];
    [n, w] = [90 - row * GRID, col * GRID - 180];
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
  for (const p of NEAR) if (inside(p, p.level === 'a' ? 1 : 0.95)) best = Math.max(best, { a: 45, b: 260, c: 1000 }[p.level]);
  return best;
}
/** From this radius of the ball in pixels on, the next pieces are sharper than what is there. */
const FROM = { a: 5200, b: 20000, c: 130000 };

const VERTEX = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`;
const fragment = (slots: number, near: number) => `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
uniform vec2 mid; uniform float r, dpr, ready, close; uniform vec3 right, up, front, sun;
uniform sampler2D day, lights, clouds; uniform float sky; uniform sampler2DArray sharp;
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
  if (h < .94) return vec3(0.);
  float glow = smoothstep(.2, 0., length(fract(p) - .5)) * (.25 + .75 * hash(id + 7.));
  return glow * mix(vec3(.75, .86, 1.), vec3(1., .9, .78), hash(id + 3.));
}
void main() {
  vec2 q = (gl_FragCoord.xy - mid) / r;
  float d = length(q);
  vec3 air = vec3(.30, .58, 1.);
  float inside = 1. - smoothstep(1. - 1.5 / r, 1. + .5 / r, d);
  // the thin blue line around the ball, brighter towards the sun
  vec3 edge = normalize(right * q.x + up * q.y);
  float lit = smoothstep(-.5, .6, dot(edge, sun));
  float out1 = max(d - 1., 0.);
  float halo = (exp(-out1 * 60.) * .55 + exp(-out1 * 13.) * .45) * (.16 + .7 * lit);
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
  // clouds, only from far away: over them the light, under them a soft shadow
  float cloud = 0.;
  if (sky > 0.) {
    vec2 drift = vec2(.04, 0.);
    cloud = textureGrad(clouds, vec2(u, v) + drift, dx, dy).r * sky;
    vec2 away = vec2(dot(sun, vec3(-n.y, n.x, 0.)), dot(sun, vec3(n.x * n.z, n.y * n.z, n.z * n.z - 1.))) * .003;
    land *= 1. - .38 * sky * textureGrad(clouds, vec2(u, v) + drift + away, dx, dy).r;
  }
  float city = textureGrad(lights, vec2(u, v), dx, dy).r;
  float water = smoothstep(.02, .16, land.b - land.r);
  float s = dot(n, sun);
  float light = smoothstep(-.12, .22, s);
  vec3 byDay = land * mix(.66 + .58 * max(s, 0.), 1.08, low * .8);
  byDay = mix(byDay, vec3(.96, .97, 1.) * (.62 + .42 * max(s, 0.)), cloud);
  byDay += (1. - cloud) * (1. - low) * water * pow(max(dot(reflect(-sun, n), front), 0.), 24.) * vec3(.38, .36, .30);
  // dusk: a warm band where the sun is low
  byDay *= mix(vec3(1.), vec3(1.16, .96, .82), smoothstep(.3, .02, s) * .8);
  // from close by the ground can be made out at night too
  vec3 byNight = land * mix(mix(vec3(.30, .38, .56), vec3(.42, .50, .68), close), vec3(.60, .66, .80), low) + vec3(.008, .016, .035) + city * vec3(1., .76, .42) * (1. - .6 * cloud) * glow;
  byNight = mix(byNight, vec3(.20, .25, .36), cloud * .5);
  vec3 c = mix(byNight, byDay, light);
  c = mix(vec3(.05, .13, .27) * (.4 + .6 * light), c, ready);
  c = mix(c, air * (.25 + .75 * light), pow(1. - z, 3.) * .62 * (1. - .5 * close));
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
  const places = phone ? 14 : 22;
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
      'sky',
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
  let cloudy = 0;
  [day, lights, clouds].forEach((url, i) => {
    // the third place is the sharp pieces'
    const unit = i === 2 ? 3 : i;
    gl.uniform1i(at(['day', 'lights', 'clouds'][i]), unit);
    gl.activeTexture(gl.TEXTURE0 + unit);
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    load(url, (img) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      // on a phone, or where the chip takes no larger picture, the lights at half their size
      let from: TexImageSource = img;
      if (i === 1 && (phone || gl.getParameter(gl.MAX_TEXTURE_SIZE) < img.width)) {
        const c = document.createElement('canvas');
        [c.width, c.height] = [img.width / 2, img.height / 2];
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
        from = c;
      }
      if (i) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, from);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, from);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      crisp(gl.TEXTURE_2D);
      if (!i) ready = 1;
      if (i === 2) cloudy = 1;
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
    if (!ready || r < 700) return (sharp.wanted = near.wanted = []);
    const [w, h] = [canvas.width / 2 / r, canvas.height / 2 / r];
    // a piece reaches about 16 degrees from its middle
    const reach = 0.28;
    sharp.wanted = MID.map((m, k) => ({ k, ...look(m, view), z: m[0] * view.out[0] + m[1] * view.out[1] + m[2] * view.out[2] }))
      .filter((t) => PIECES[`./tiles/${t.k}.webp`] && t.z > 0 && Math.abs(t.x) < w + reach && Math.abs(t.y) < h + reach)
      .sort((a, b) => b.z - a.z)
      .slice(0, slots)
      .map((t) => t.k);
    // the coarse satellite pictures first, then the finer ones; a piece out of the picture is not fetched
    near.wanted =
      r < FROM.a
        ? []
        : NEAR.map((p, k) => ({ p, k, ...look(p.mid, view) }))
            .filter(({ p, x, y, seen }) => {
              const [half, side] = [(p.high * Math.PI) / 360, ((p.wide * Math.PI) / 360) * Math.hypot(p.mid[0], p.mid[1]) * 1.06];
              return seen && r > FROM[p.level] && Math.abs(x) < w + side && Math.abs(y) < h + half;
            })
            .sort((a, b) => (a.p.level < b.p.level ? -1 : a.p.level > b.p.level ? 1 : Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y)))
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
      gl.uniform1f(where.dpr, Math.min(2, window.devicePixelRatio || 1));
      gl.uniform1f(where.ready, ready);
      // the sky clears as you come closer
      const size = r / Math.min(canvas.width, canvas.height);
      gl.uniform1f(where.sky, cloudy * 0.85 * Math.max(0, Math.min(1, (0.85 - size) / 0.35)));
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
      const there = near.held
        .map((x, slot) => ({ x, slot }))
        .filter(({ x }) => x && r > FROM[NEAR[x.k].level] * 0.8)
        .map(({ x, slot }) => ({ p: NEAR[x!.k], slot, on: since(x) * Math.min(1, (r / FROM[NEAR[x!.k].level] - 0.8) * 5) }))
        .sort((a, b) => (a.p.level < b.p.level ? -1 : a.p.level > b.p.level ? 1 : 0));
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
      gl.uniform1f(where.glow, 1 - Math.max(0, Math.min(1, Math.log(r / 2200) / 1.8)) * 0.93);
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
