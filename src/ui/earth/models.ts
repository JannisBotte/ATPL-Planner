import type { Aircraft } from '../../engine/fleet';

/** The shape of a body along its length: middle, half its height and width, at 65 places from the nose to the tail. */
export type Profile = Float32Array;
export interface Model {
  /** 12 bytes a point: x y z in steps, the normal, the paint, the spot on its part (see `tools/aircraft/convert.py`). */
  points: Uint8Array;
  triangles: Uint16Array;
  /** Metres a step. */
  step: number;
  body: Profile;
  /** It has its cockpit windows; else they are painted on. */
  glass: boolean;
}
const FILES = import.meta.glob<string>('./models/*.bin', { query: '?url', import: 'default', eager: true });
const urlOf = (id: Aircraft['id']): string | undefined => FILES[`./models/${id}.bin`];
const loaded = new Map<string, Promise<Model | null>>();

/** The model of a type, or null where there is none or it cannot be loaded. */
export function modelOf(id: Aircraft['id']): Promise<Model | null> {
  let m = loaded.get(id);
  if (!m) {
    const url = urlOf(id);
    m = url
      ? fetch(url)
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
          .then(read)
          .catch(() => {
            // without a network now, perhaps with one later
            loaded.delete(id);
            return null;
          })
      : Promise.resolve(null);
    loaded.set(id, m);
  }
  return m;
}

function read(data: ArrayBuffer): Model {
  const head = new DataView(data);
  const [n, m] = [head.getUint32(0, true), head.getUint32(4, true)];
  const from = 16 + 65 * 12;
  const points = new Uint8Array(data, from, n * 12);
  let glass = false;
  for (let i = 9; i < points.length && !glass; i += 12) glass = points[i] === 6;
  return {
    points,
    triangles: new Uint16Array(data, from + n * 12, m),
    step: head.getFloat32(8, true),
    body: new Float32Array(data, 16, 65 * 3),
    glass,
  };
}

/** The body of a model at `x` metres from the nose of an aircraft `L` metres long. */
export function sectionAt(body: Profile, L: number, x: number): { mid: number; ry: number; rz: number; top: number } {
  const at = Math.max(0, Math.min(63.999, (x / L) * 64));
  const i = Math.floor(at);
  const [mid, rz, ry] = [0, 1, 2].map((c) => body[i * 3 + c] + (body[i * 3 + 3 + c] - body[i * 3 + c]) * (at - i));
  return { mid, ry, rz, top: 0 };
}
