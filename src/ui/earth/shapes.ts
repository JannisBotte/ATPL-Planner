import type { Aircraft } from '../../engine/fleet';
import type { Vec } from '../../engine/globe';

/** The measures the aircraft are built from. Metres; x to the nose, y to the left wing, z up, the middle of the body at 0. */
export interface Shape {
  /** Radius of the body. */
  r: number;
  /** The wing: where its root starts (share of the length from the nose), chords at root, kink and tip, sweep. */
  wing: {
    at: number;
    root: number;
    kink: [number, number];
    tip: number;
    sweep: number;
    up: number;
    dihedral: number;
    let: number;
    /** Metres the tip is swept back further, where it is raked. */ rake?: number;
  };
  /** `nose` for the one in front of the body. */
  engines: { y: number; r: number; long: number; ahead: number; nose?: boolean }[];
  /** What is painted on the fin sits here: metres before the tail's end, height above the middle, half its size. */
  fin: { high: number; root: number; tip: number; sweep: number; mark: Vec };
  tail: { span: number; root: number; tip: number; sweep: number; top?: boolean };
  props?: boolean;
  /** Half the width of a propeller's circle. */
  prop?: number;
  /** A landing gear that stays out: how far forward of the middle, to the side and down, and the wheel's radius. */
  gear?: [number, number, number, number][];
  /** Its wheels sit in fairings. */
  spats?: boolean;
  /** Radius of the propeller's hub. */
  hub?: number;
  /** A cabin that stands above the body: where it starts, is full, begins to fall and ends (metres from the nose), and how high. */
  cabin?: [number, number, number, number, number];
  /** More than one fin: how far to the side, then from its foot to its top the front edge ahead of the end, height, chord. */
  fins?: { y: number; rows: Vec[] }[];
  /** The cowlings end in teeth, which make the engines quieter. */
  teeth?: boolean;
  /** Height of the body, as a multiple of its width. */
  tall?: number;
  /** How far the nose sits below the middle of the body and the tail above it, in radii. */
  droop: number;
  rise: number;
  /** The cockpit windows: lower and upper edge, and how far back they reach, in radii. */
  glass: Vec;
  /** Where the model from a file differs: what is painted on the fin, the cockpit windows, its fin's front edge (x at the foot, slope). */
  file?: { mark: Vec; glass?: Vec; edge?: [number, number] };
  /** How long the rounded nose is, in radii; without it 3.1. */
  snout?: number;
  /** The upper deck of the 747: how long, as a share of the length. */
  deck?: number;
}
/** The rounded top of a Constellation's fin. */
const FIN_TOP: Vec[] = [
  [2.95, 1.9, 2.9],
  [2.8, 2.8, 2.75],
  [2.4, 3.7, 2.2],
  [1.95, 4.4, 1.5],
  [1.55, 4.72, 0.75],
];
export const SHAPES: Record<Aircraft['id'], Shape> = {
  SR20: {
    r: 0.6,
    tall: 0.86,
    snout: 2.1,
    droop: 0.16,
    rise: 0.42,
    glass: [9, 9, 0],
    cabin: [1.75, 2.95, 3.7, 6.2, 0.36],
    wing: { at: 0.285, root: 1.5, kink: [0.5, 1.2], tip: 0.78, sweep: 1.5, up: -0.4, dihedral: 4.5, let: 0 },
    engines: [{ y: 0, r: 0.16, long: 0.5, ahead: -0.34, nose: true }],
    fin: { high: 1.2, root: 1.05, tip: 0.62, sweep: 33, mark: [0.7, 1.05, 0.75] },
    tail: { span: 3.92, root: 0.9, tip: 0.6, sweep: 6 },
    props: true,
    prop: 0.96,
    hub: 0.15,
    gear: [
      [0.35, 1.65, -1.08, 0.19],
      [2.75, 0, -1.08, 0.17],
    ],
    spats: true,
  },
  AT76: {
    file: { mark: [2.45, 3.1, 0.95] },
    r: 1.4,
    droop: 0.35,
    rise: 0.72,
    glass: [0.2, 0.58, 1.75],
    wing: { at: 0.41, root: 2.75, kink: [0.36, 2.75], tip: 1.55, sweep: 2, up: 1.3, dihedral: 0, let: 0 },
    engines: [{ y: 4.05, r: 0.62, long: 4.4, ahead: 2.1 }],
    fin: { high: 4.7, root: 4.6, tip: 2.3, sweep: 32, mark: [3.1, 3.5, 1] },
    tail: { span: 7.3, root: 2, tip: 1.2, sweep: 9, top: true },
    props: true,
  },
  A20N: {
    r: 2.03,
    droop: 0.4,
    rise: 0.6,
    glass: [0.1, 0.46, 1.7],
    wing: { at: 0.32, root: 7.2, kink: [0.36, 3.9], tip: 1.6, sweep: 27, up: -1.1, dihedral: 5, let: 2.4 },
    engines: [{ y: 5.75, r: 1.15, long: 3.6, ahead: 2.5 }],
    fin: { high: 6.5, root: 5.9, tip: 1.9, sweep: 40, mark: [3.4, 3.9, 1.4] },
    tail: { span: 12.45, root: 3.8, tip: 1.4, sweep: 32 },
  },
  A333: {
    r: 2.82,
    droop: 0.45,
    rise: 0.62,
    glass: [0.04, 0.34, 1.35],
    wing: { at: 0.335, root: 12, kink: [0.33, 7], tip: 2.4, sweep: 32, up: -1.5, dihedral: 5, let: 2.2 },
    engines: [{ y: 9.35, r: 1.6, long: 5.4, ahead: 3.6 }],
    fin: { high: 9.1, root: 8.6, tip: 3, sweep: 44, mark: [5.6, 6, 6] },
    tail: { span: 19.4, root: 5.6, tip: 2.1, sweep: 34 },
  },
  B748: {
    file: { mark: [7.4, 7.2, 2.4] },
    teeth: true,
    r: 3.25,
    droop: 0.34,
    rise: 0.6,
    glass: [0.92, 1.14, 2.55],
    wing: { at: 0.27, root: 16, kink: [0.36, 8.4], tip: 2.6, sweep: 41, up: -1.7, dihedral: 6, let: 0.8, rake: 1.6 },
    engines: [
      { y: 11.7, r: 1.6, long: 5.4, ahead: 4 },
      { y: 20.8, r: 1.6, long: 5.4, ahead: 4 },
    ],
    fin: { high: 10.8, root: 11.5, tip: 3.9, sweep: 46, mark: [5.9, 7.2, 2.4] },
    tail: { span: 22.2, root: 8, tip: 2.4, sweep: 40 },
    deck: 0.42,
  },
  B744: {
    file: { mark: [7.4, 7.2, 2.4] },
    r: 3.25,
    droop: 0.34,
    rise: 0.6,
    glass: [0.92, 1.14, 2.55],
    wing: { at: 0.27, root: 16, kink: [0.36, 8.4], tip: 2.6, sweep: 41, up: -1.7, dihedral: 6, let: 1.8, rake: 0 },
    engines: [
      { y: 12.6, r: 1.36, long: 5.4, ahead: 4 },
      { y: 20.4, r: 1.36, long: 5.4, ahead: 4 },
    ],
    fin: { high: 10.8, root: 11.5, tip: 3.9, sweep: 46, mark: [5.9, 7.2, 2.4] },
    tail: { span: 22.2, root: 8, tip: 2.4, sweep: 40 },
    deck: 0.36,
  },
  A359: {
    file: { mark: [5.5, 6.3, 2] },
    r: 3.02,
    droop: 0.6,
    rise: 0.6,
    glass: [-0.12, 0.22, 1.1],
    wing: { at: 0.33, root: 13, kink: [0.33, 7.6], tip: 2.2, sweep: 35, up: -1.6, dihedral: 6, let: 2.8 },
    engines: [{ y: 10.5, r: 1.9, long: 5.8, ahead: 4 }],
    fin: { high: 10.2, root: 8.6, tip: 3.2, sweep: 43, mark: [4.45, 6.3, 2] },
    tail: { span: 18.9, root: 5.8, tip: 2.1, sweep: 36 },
  },
  A388: {
    file: { mark: [8.3, 8.2, 3.1], edge: [21.68, 0.978] },
    r: 3.57,
    tall: 1.18,
    droop: 0.62,
    rise: 0.5,
    glass: [-0.02, 0.17, 1.12],
    wing: { at: 0.3, root: 18.5, kink: [0.36, 11.2], tip: 3.8, sweep: 36, up: -2.2, dihedral: 6, let: 1 },
    engines: [
      { y: 14.9, r: 1.75, long: 6, ahead: 4.6 },
      { y: 25.7, r: 1.75, long: 6, ahead: 4.6 },
    ],
    fin: { high: 15.2, root: 12.8, tip: 4.4, sweep: 44, mark: [6.2, 8.2, 3.25] },
    tail: { span: 30.4, root: 10.4, tip: 3.9, sweep: 38 },
  },
  A21N: {
    file: { mark: [3.85, 3.9, 1.4] },
    r: 2.03,
    droop: 0.4,
    rise: 0.6,
    glass: [0.1, 0.46, 1.7],
    wing: { at: 0.365, root: 7.2, kink: [0.36, 3.9], tip: 1.6, sweep: 27, up: -1.1, dihedral: 5, let: 2.4 },
    engines: [{ y: 5.75, r: 1.15, long: 3.6, ahead: 2.5 }],
    fin: { high: 6.5, root: 5.9, tip: 1.9, sweep: 40, mark: [3.4, 3.9, 1.4] },
    tail: { span: 12.45, root: 3.8, tip: 1.4, sweep: 32 },
  },
  B789: {
    file: { mark: [6.3, 6.4, 1.95] },
    teeth: true,
    r: 2.9,
    tall: 1.02,
    droop: 0.55,
    rise: 0.62,
    glass: [0.1, 0.36, 1.3],
    wing: { at: 0.315, root: 12.6, kink: [0.35, 7], tip: 2, sweep: 33, up: -1.7, dihedral: 7, let: 1.2, rake: 2.6 },
    engines: [{ y: 9.9, r: 1.85, long: 5.6, ahead: 4 }],
    fin: { high: 9.6, root: 8.4, tip: 2.7, sweep: 41, mark: [4.15, 6.6, 2.1] },
    tail: { span: 19.8, root: 6, tip: 2, sweep: 36 },
  },
  A346: {
    file: { mark: [6.35, 6.1, 2.1], glass: [0.29, 0.56, 1.2] },
    r: 2.82,
    droop: 0.45,
    rise: 0.62,
    glass: [0.04, 0.34, 1.35],
    wing: { at: 0.335, root: 13.6, kink: [0.33, 7.8], tip: 2.4, sweep: 32, up: -1.5, dihedral: 5, let: 2.2 },
    engines: [
      { y: 9.4, r: 1.5, long: 5.2, ahead: 3.6 },
      { y: 19.3, r: 1.5, long: 5.2, ahead: 3.6 },
    ],
    fin: { high: 9.3, root: 8.9, tip: 3.1, sweep: 43, mark: [5.1, 6.1, 2.1] },
    tail: { span: 21.5, root: 6.2, tip: 2.3, sweep: 34 },
  },
  B77F: {
    file: { mark: [6.3, 6.9, 2.15] },
    r: 3.1,
    droop: 0.42,
    rise: 0.58,
    glass: [0.2, 0.47, 1.6],
    wing: { at: 0.305, root: 14.6, kink: [0.33, 8.6], tip: 2.1, sweep: 33, up: -1.7, dihedral: 6, let: 0.7, rake: 2.4 },
    engines: [{ y: 9.7, r: 2.05, long: 6.4, ahead: 4.6 }],
    fin: { high: 10.4, root: 9.4, tip: 3.2, sweep: 42, mark: [4.6, 6.9, 2.15] },
    tail: { span: 21.5, root: 7, tip: 2.4, sweep: 36 },
  },
  A35K: {
    file: { mark: [5.5, 6.3, 2] },
    r: 3.02,
    droop: 0.6,
    rise: 0.6,
    glass: [-0.12, 0.22, 1.1],
    wing: { at: 0.345, root: 13.6, kink: [0.33, 7.9], tip: 2.2, sweep: 35, up: -1.6, dihedral: 6, let: 2.8 },
    engines: [{ y: 10.5, r: 1.98, long: 6.1, ahead: 4.2 }],
    fin: { high: 10.2, root: 8.6, tip: 3.2, sweep: 43, mark: [4.45, 6.3, 2] },
    tail: { span: 18.9, root: 5.8, tip: 2.1, sweep: 36 },
  },
  JU52: {
    r: 0.84,
    tall: 1.22,
    droop: 0.12,
    rise: 0.62,
    glass: [9, 9, 0],
    wing: { at: 0.185, root: 4.9, kink: [0.24, 4.2], tip: 2, sweep: 9, up: -0.72, dihedral: 5.5, let: 0 },
    engines: [
      { y: 0, r: 0.72, long: 1.9, ahead: 0, nose: true },
      { y: 3.5, r: 0.74, long: 2.4, ahead: 1.5 },
    ],
    fin: { high: 2.75, root: 2.7, tip: 1.35, sweep: 24, mark: [1.12, 2, 0.44] },
    tail: { span: 9.6, root: 2.5, tip: 1.5, sweep: 8 },
    props: true,
    prop: 1.45,
    gear: [
      [4.6, 2.05, -2.25, 0.58],
      [-7.6, 0, -0.55, 0.2],
    ],
  },
  CONI: {
    r: 1.77,
    droop: 0.5,
    rise: 0.62,
    glass: [0.3, 0.6, 2.35],
    wing: { at: 0.335, root: 5.6, kink: [0.3, 4.5], tip: 1.75, sweep: 6, up: -0.95, dihedral: 7, let: 0 },
    engines: [
      { y: 5.9, r: 0.74, long: 5.6, ahead: 3.1 },
      { y: 11.7, r: 0.74, long: 4.8, ahead: 2.9 },
    ],
    // the pictures on its fins reach over all of each
    fin: { high: 3.2, root: 3.2, tip: 1, sweep: 20, mark: [1.5, 2.5, 2.4] },
    fins: [
      { y: 0, rows: [[3.5, 1, 3.3], ...FIN_TOP] },
      {
        y: 6.9,
        rows: [[2.1, 0.1, 1.1], [2.55, 0.5, 2], [2.85, 1.2, 2.7], ...FIN_TOP],
      },
    ],
    tail: { span: 15.2, root: 3.1, tip: 1.9, sweep: 8 },
    props: true,
    prop: 2.56,
  },
};

const ease = (k: number) => {
  const x = Math.max(0, Math.min(1, k));
  return x * x * (3 - 2 * x);
};
const hump = ([from, full, until, end, high]: NonNullable<Shape['cabin']>, x: number) =>
  high * ease((x - from) / (full - from)) * ease((end - x) / (end - until));

/** The body at `x` metres from the nose: the height of its middle, half its width and height, and the upper deck. */
export function bodyAt(s: Shape, L: number, x: number): { mid: number; ry: number; rz: number; top: number } {
  const front = Math.min(1, x / (s.r * (s.snout ?? 3.1)));
  const rear = Math.max(0, (x - (L - s.r * 6.6)) / (s.r * 6.6));
  const k = Math.sqrt(Math.max(0, 1 - (1 - front) ** 2.1)) * (1 - rear ** 1.7 * 0.9);
  const d = s.deck ? x / L / s.deck : 0;
  return {
    mid: -s.r * s.droop * (1 - front) ** 2 + s.r * s.rise * rear ** 1.7,
    ry: s.r * k + 0.01,
    rz: s.r * (s.tall ?? 1) * k + 0.01,
    top: s.cabin
      ? hump(s.cabin, x)
      : s.deck
        ? s.r * 0.42 * Math.max(0, Math.min(1, (d - 0.02) / 0.22)) * Math.max(0, Math.min(1, (1.12 - d) / 0.3))
        : 0,
  };
}
