import type { Vec, viewOf } from '../../engine/globe';
import day from './day.webp';
import lights from './lights.webp';

/**
 * The Earth from space, drawn by the graphics chip: NASA's Blue Marble by day and the lights of the cities by night
 * (both public domain), with the sun where it stands. Loaded only when the globe is opened.
 */
const VERTEX = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`;
const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 mid; uniform float r; uniform vec3 right, up, front, sun; uniform sampler2D day, lights; uniform float ready;
out vec4 color;
const float PI = 3.14159265;
void main() {
  vec2 q = (gl_FragCoord.xy - mid) / r;
  float d = length(q);
  vec3 air = vec3(.30, .58, 1.);
  // the thin blue line around the ball, brighter towards the sun
  vec3 edge = normalize(right * q.x + up * q.y);
  float lit = smoothstep(-.5, .6, dot(edge, sun));
  float halo = exp(-max(d - 1., 0.) * 16.) * (.18 + .62 * lit);
  float z = sqrt(max(0., 1. - d * d));
  vec3 n = right * q.x + up * q.y + front * z;
  float u = atan(n.y, n.x) / (2. * PI) + .5;
  float v = acos(clamp(n.z, -1., 1.)) / PI;
  // across the date line u jumps: take the steps of the copy that does not
  float w = fract(u + .5);
  vec2 dx = vec2(abs(dFdx(u)) < abs(dFdx(w)) ? dFdx(u) : dFdx(w), dFdx(v));
  vec2 dy = vec2(abs(dFdy(u)) < abs(dFdy(w)) ? dFdy(u) : dFdy(w), dFdy(v));
  vec3 land = textureGrad(day, vec2(u, v), dx, dy).rgb;
  float city = textureGrad(lights, vec2(u, v), dx, dy).r;
  float water = smoothstep(.02, .16, land.b - land.r);
  float s = dot(n, sun);
  float light = smoothstep(-.12, .22, s);
  vec3 byDay = land * (.62 + .62 * max(s, 0.));
  byDay += water * pow(max(dot(reflect(-sun, n), front), 0.), 24.) * vec3(.38, .36, .30);
  vec3 byNight = land * vec3(.30, .38, .56) + vec3(.008, .016, .035) + city * vec3(1., .76, .42);
  vec3 c = mix(byNight, byDay, light);
  c = mix(vec3(.05, .13, .27) * (.4 + .6 * light), c, ready);
  c = mix(c, air * (.25 + .75 * light), pow(1. - z, 3.) * .62);
  float in1 = 1. - smoothstep(1. - 1.5 / r, 1. + .5 / r, d);
  color = vec4(mix(air * halo, c, in1), mix(halo, 1., in1));
}`;

export interface Ball {
  draw: (mid: [number, number], r: number, view: ReturnType<typeof viewOf>, sun: Vec) => void;
  free: () => void;
}

/** Null where the browser cannot draw it. `onReady` comes when the pictures are there. */
export function makeBall(canvas: HTMLCanvasElement, onReady: () => void): Ball | null {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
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
  const where = { mid: at('mid'), r: at('r'), right: at('right'), up: at('up'), front: at('front'), sun: at('sun'), ready: at('ready') };
  let ready = 0;
  let gone = false;
  [day, lights].forEach((url, i) => {
    gl.uniform1i(at(i ? 'lights' : 'day'), i);
    gl.activeTexture(gl.TEXTURE0 + i);
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    const img = new Image();
    img.onload = () => {
      if (gone) return;
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
      if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      if (!i) ready = 1;
      onReady();
    };
    img.src = url;
  });
  return {
    draw(mid, r, view, sun) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(where.mid, mid[0], canvas.height - mid[1]);
      gl.uniform1f(where.r, r);
      gl.uniform1f(where.ready, ready);
      gl.uniform3fv(where.right, view.right);
      gl.uniform3fv(where.up, view.up);
      gl.uniform3fv(where.front, view.out);
      gl.uniform3fv(where.sun, sun);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    free() {
      gone = true;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
