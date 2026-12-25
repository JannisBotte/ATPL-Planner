import { look, vecOf, type Vec, type viewOf } from '../../engine/globe';
import clouds from './clouds.webp';
import day from './day.webp';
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

const VERTEX = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`;
const fragment = (slots: number) => `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
uniform vec2 mid; uniform float r, dpr, ready, close; uniform vec3 right, up, front, sun;
uniform sampler2D day, lights, clouds; uniform float sky; uniform sampler2DArray sharp;
uniform int slot[${COLS * ROWS}]; uniform float shown[${slots}];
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
  vec3 byDay = land * (.66 + .58 * max(s, 0.));
  byDay = mix(byDay, vec3(.96, .97, 1.) * (.62 + .42 * max(s, 0.)), cloud);
  byDay += (1. - cloud) * water * pow(max(dot(reflect(-sun, n), front), 0.), 24.) * vec3(.38, .36, .30);
  // dusk: a warm band where the sun is low
  byDay *= mix(vec3(1.), vec3(1.16, .96, .82), smoothstep(.3, .02, s) * .8);
  // from close by the ground can be made out at night too
  vec3 byNight = land * mix(vec3(.30, .38, .56), vec3(.42, .50, .68), close) + vec3(.008, .016, .035) + city * vec3(1., .76, .42) * (1. - .6 * cloud);
  byNight = mix(byNight, vec3(.20, .25, .36), cloud * .5);
  vec3 c = mix(byNight, byDay, light);
  c = mix(vec3(.05, .13, .27) * (.4 + .6 * light), c, ready);
  c = mix(c, air * (.25 + .75 * light), pow(1. - z, 3.) * .62 * (1. - .5 * close));
  color = vec4(mix(air * halo, c, inside), mix(halo, 1., inside));
}`;

export interface Ball {
  draw: (mid: [number, number], r: number, view: ReturnType<typeof viewOf>, sun: Vec) => void;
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
  const program = gl.createProgram();
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, fragment(slots)],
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
    ['sky', 'mid', 'r', 'dpr', 'ready', 'close', 'right', 'up', 'front', 'sun', 'slot', 'shown'].map((x) => [x, at(x)]),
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

  // the sharp pieces: a fixed number of places, the ones least in view make room
  const LEVELS = 3;
  gl.uniform1i(at('sharp'), 2);
  gl.activeTexture(gl.TEXTURE2);
  const sharp = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, sharp);
  let room = false;
  const place = new Int32Array(COLS * ROWS).fill(-1);
  const held: ({ k: number; since: number } | null)[] = Array(slots).fill(null);
  const asked = new Set<number>();
  let waiting = 0;
  let wanted: number[] = [];
  const small = document.createElement('canvas');
  const put = (k: number, img: HTMLImageElement) => {
    if (!wanted.includes(k)) return;
    let s = held.indexOf(null);
    if (s < 0) s = held.findIndex((x) => !wanted.includes(x!.k));
    if (s < 0) return;
    if (held[s]) place[held[s]!.k] = -1;
    gl.activeTexture(gl.TEXTURE2);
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
    place[k] = s;
  };
  const fetchNext = () => {
    for (const k of wanted) {
      if (waiting >= 4) return;
      if (place[k] >= 0 || asked.has(k)) continue;
      asked.add(k);
      waiting++;
      load(PIECES[`./tiles/${k}.webp`], (img) => {
        waiting--;
        asked.delete(k);
        put(k, img);
        onReady();
      });
    }
  };
  /** The pieces in view, the middle first, once the whole picture is no longer sharp enough. */
  const choose = (r: number, view: ReturnType<typeof viewOf>) => {
    if (!ready || r < 700) return (wanted = []);
    const [w, h] = [canvas.width / 2 / r, canvas.height / 2 / r];
    // a piece reaches about 16 degrees from its middle
    const reach = 0.28;
    wanted = MID.map((m, k) => ({ k, ...look(m, view), z: m[0] * view.out[0] + m[1] * view.out[1] + m[2] * view.out[2] }))
      .filter((t) => PIECES[`./tiles/${t.k}.webp`] && t.z > 0 && Math.abs(t.x) < w + reach && Math.abs(t.y) < h + reach)
      .sort((a, b) => b.z - a.z)
      .slice(0, slots)
      .map((t) => t.k);
    fetchNext();
  };

  return {
    draw(mid, r, view, sun) {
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
      gl.uniform1iv(where.slot, place);
      gl.uniform1fv(
        where.shown,
        held.map((x) => (x ? Math.min(1, (now - x.since) / 350) : 0)),
      );
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    busy: () => held.some((x) => x && performance.now() - x.since < 400),
    free() {
      gone = true;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
