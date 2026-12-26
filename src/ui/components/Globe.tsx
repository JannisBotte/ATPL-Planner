import { legNav, position } from '../../engine/legNav';
import { useEffect, useMemo, useRef, useState, type PointerEvent as Pointer } from 'react';
import { fmtDate } from '../../domain/dates';
import type { ISODate } from '../../domain/types';
import { distance, network, unproject } from '../../engine/flightMap';
import { type Aircraft, aircraftOf, codeLetter, enroute, flightHours, hangar, heightText, wakeOf } from '../../engine/fleet';
import { AIRPORTS, HUB_CODES, type Airport, type Flight, type Leg } from '../../engine/flights';
import { arc, between, inAir, look, spotOf, sunAt, vecOf, viewOf, type Spot, type Vec } from '../../engine/globe';
import { glide, keepLat, shortWay, zoomAt, type Camera } from '../../engine/glide';
import { CONTINENTS, COUNTRIES, countryOf, passport } from '../../engine/passport';
import { zoneOf } from '../../engine/zones';
import { makeModels, wideOf, type Models, type Pose } from '../earth/aircraft';
import { deepest, makeBall, type Ball } from '../earth/ball';
import fields from '../earth/fields';
import type { Name } from '../earth/names';
import Icon from './Icon';

const n = (x: number) => Math.round(x).toLocaleString('en-GB');
const count = (x: number, one: string, more = `${one}s`) => `${n(x)} ${x === 1 ? one : more}`;
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const GOLD = '#f4c95d';
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
const FARTHEST = 0.8;
/** The Earth's own lines: the tilt of its axis (23.44°) gives the tropics and the polar circles. */
const EARTH_LINES = (
  [
    ['Arctic Circle', 66.56],
    ['Tropic of Cancer', 23.44],
    ['Equator', 0],
    ['Tropic of Capricorn', -23.44],
    ['Antarctic Circle', -66.56],
  ] as const
).map(([name, lat]) => ({ name, way: Array.from({ length: 361 }, (_, i) => vecOf({ lat, lon: i - 180 })) }));

/** The borders between countries (see borders.ts) as lines on the ball, each with its middle and reach. */
function bordersOf(path: string): { way: Vec[]; mid: Vec; reach: number }[] {
  return path
    .split('M')
    .filter(Boolean)
    .map((part) => {
      const xs = part.match(/-?[\d.]+/g)!.map(Number);
      let [x, y] = [0, 0];
      const way: Vec[] = [];
      for (let i = 0; i + 1 < xs.length; i += 2) {
        [x, y] = i ? [x + xs[i], y + xs[i + 1]] : [xs[0], xs[1]];
        way.push(vecOf(unproject({ x, y })));
      }
      const mid = way[way.length >> 1];
      return { way, mid, reach: Math.max(...way.map((v) => Math.hypot(v[0] - mid[0], v[1] - mid[1], v[2] - mid[2]))) };
    });
}
/** The time at an airport now, and whether the sun is up there. */
function timeAt(a: Airport) {
  const now = new Date();
  const [p, s] = [vecOf(a), vecOf(sunAt(now))];
  return {
    clock: new Intl.DateTimeFormat('en-GB', { timeZone: zoneOf(a), hour: '2-digit', minute: '2-digit' }).format(now),
    day: p[0] * s[0] + p[1] * s[1] + p[2] * s[2] > -0.0145,
  };
}

interface Props {
  legs: Leg[];
  days: ISODate[];
  today: Flight | null;
  /** The destination you chose, and the flights until you land there. */
  wish: { to: Airport; left: number } | null;
  /** Whether you may choose one now. */
  free: boolean;
  onChoose: (to: Airport) => void;
}

/** From far away the routes of this many last flights are bright, the older ones step back. */
const LATEST = 14;

/** The flight as a small General Navigation exercise: the questions first, the answers on a tap. */
function LegNav({ leg }: { leg: Leg }) {
  const [shown, setShown] = useState(false);
  const x = legNav(leg);
  const h = Math.floor(Math.abs(x.lmt) / 60);
  const lmt = `${h ? `${h} h ` : ''}${Math.abs(x.lmt) % 60} min`;
  const dLong = Math.abs(x.dLong).toFixed(1);
  const rows: [string, string, string][] = [
    ['Local mean time there?', x.lmt ? `${lmt} ${x.lmt > 0 ? 'ahead' : 'behind'}` : 'the same', `${dLong}° × 4 min`],
    ['Initial great-circle track?', `${String(x.track || 360).padStart(3, '0')}° T`, ''],
    ...(x.convergency == null
      ? []
      : [['Convergency?', `${x.convergency.toFixed(1)}°`, `${dLong}° × sin ${x.meanLat.toFixed(1)}°`] as [string, string, string]]),
  ];
  return (
    <details className="gl-nav">
      <summary>Work it out: GNAV</summary>
      <p className="gl-dim">
        {leg.from.city} {position(leg.from)}
        <br />
        {leg.to.city} {position(leg.to)}
      </p>
      <dl>
        {rows.map(([q, a, how]) => (
          <div key={q}>
            <dt>{q}</dt>
            <dd>
              {shown ? (
                <>
                  <b>{a}</b> {how && <span className="gl-dim">{how}</span>}
                </>
              ) : (
                <span className="gl-dim">–</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {!shown && (
        <button type="button" className="gl-show" onClick={() => setShown(true)}>
          Show the answers
        </button>
      )}
    </details>
  );
}

const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec): Vec => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** Nose along `ahead`, top towards `up`. */
function poseOf(ahead: Vec, up: Vec): Pose {
  const nose = unit(ahead);
  const left = unit(cross(up, nose));
  return { nose, left, top: cross(nose, left) };
}

/** Where the models come from, with their licence and how they were made. */
const MODELS = 'https://github.com/JannisBotte/ATPL-Planner/tree/main/src/ui/earth/models';

/**
 * The aircraft you have flown, with what an exam asks about them. One turns slowly; drag it to see it from any side, two
 * fingers or a double tap bring you to its cockpit.
 */
function Hangar({ legs, onPick }: { legs: Leg[]; onPick: (type: Aircraft | null) => void }) {
  const all = useMemo(() => hangar(legs), [legs]);
  const have = all.filter((x) => x.flights).length;
  const [open, setOpen] = useState(false);
  const [id, setId] = useState(() => ([...all].reverse().find((x) => x.flights) ?? all[0]).type.id);
  const at = all.findIndex((x) => x.type.id === id);
  const { type, flights, hours } = all[at];
  const from = at ? all[at - 1].type.upTo : 0;
  const canvas = useRef<HTMLCanvasElement>(null);
  /** How far it is turned, how much of its top you see, how close you are; `to`: where that is going. */
  const spin = useRef({ angle: 0, tip: 0.34, zoom: 1, to: 1 });
  const held = useRef(new Map<number, { x: number; y: number }>());
  const closer = (to: number) => (spin.current.to = Math.max(1, Math.min(4, to)));
  useEffect(() => {
    if (!open) return;
    let shown = '';
    const models = makeModels(() => (shown = ''));
    const g = canvas.current!.getContext('2d')!;
    if (!models) return;
    let frame = 0;
    // from its left side, the nose a little towards you
    spin.current = { angle: Math.PI + 0.45, tip: 0.34, zoom: 1, to: 1 };
    let last = performance.now();
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const s = spin.current;
      const ms = Math.min(100, now - last);
      last = now;
      // it turns by itself until you hold it or come closer
      if (!still() && !held.current.size && s.to === 1) s.angle += ms / 6500;
      s.zoom = still() || Math.abs(s.to - s.zoom) < 0.004 ? s.to : s.zoom + (s.to - s.zoom) * (1 - Math.exp(-ms / 110));
      const key = `${s.angle} ${s.tip} ${s.zoom}`;
      if (key === shown || !canvas.current) return;
      shown = key;
      const [w, h] = [canvas.current.width, canvas.current.height];
      const flat = (x: number, y: number, z: number): Vec => [
        x,
        y * Math.sin(s.tip) + z * Math.cos(s.tip),
        z * Math.sin(s.tip) - y * Math.cos(s.tip),
      ];
      const [cos, sin] = [Math.cos(s.angle), Math.sin(s.angle)];
      const up = flat(0, 0, 1);
      const pose = { nose: flat(cos, sin, 0), left: flat(-sin, cos, 0), top: up };
      g.clearRect(0, 0, w, h);
      // as large as it fits; the small ones a little smaller
      const long = Math.max(type.span, type.length);
      const metres = (long * (1.1 + 0.4 * Math.sin(s.tip) ** 4) * (80 / long) ** 0.12) / s.zoom;
      // closer means towards the cockpit
      const k = type.length * 0.42 * (1 - 1 / s.zoom);
      const mid: Vec = [pose.nose[0] * k, pose.nose[1] * k, pose.nose[2] * k];
      const picture = models.draw(type, pose, { metres, pixels: w, sun: unit([-0.45, 0.8, 0.5]), night: 0, close: { up, mid } });
      g.drawImage(picture, 0, (h - w) / 2 + 24 / s.zoom);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      models.free();
    };
  }, [open, type]);
  return (
    <details
      className="gl-part gl-hangar"
      onToggle={(e) => {
        setOpen(e.currentTarget.open);
        if (!e.currentTarget.open) onPick(null);
      }}
    >
      <summary>
        <b>Hangar</b>
        <span className="gl-bar" aria-hidden="true">
          <i style={{ width: `${(have / all.length) * 100}%` }} />
        </span>
        <span className="gl-dim">{have === all.length ? 'complete' : `${have} of ${all.length}`}</span>
      </summary>
      <div className="gl-types" role="group" aria-label="Aircraft">
        {all.map((x) => (
          <button
            key={x.type.id}
            type="button"
            aria-pressed={x.type.id === id}
            className={x.flights ? '' : 'closed'}
            onClick={() => {
              setId(x.type.id);
              onPick(x.flights ? x.type : null);
            }}
          >
            {x.type.id}
          </button>
        ))}
      </div>
      <canvas
        ref={canvas}
        width={840}
        height={570}
        role="img"
        aria-label={type.name}
        onPointerDown={(e) => {
          held.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const was = held.current.get(e.pointerId);
          if (!was) return;
          const s = spin.current;
          const [dx, dy] = [e.clientX - was.x, e.clientY - was.y];
          const n = held.current.size;
          const other = n === 2 ? [...held.current].find(([id]) => id !== e.pointerId)![1] : null;
          if (other) {
            const far = (p: { x: number; y: number }) => Math.hypot(p.x - other.x, p.y - other.y) || 1;
            s.zoom = closer((s.to * far({ x: e.clientX, y: e.clientY })) / far(was));
          }
          s.angle += dx / 90 / s.zoom / n;
          s.tip = Math.max(-0.5, Math.min(1.45, s.tip + dy / 140 / n));
          held.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }}
        onPointerUp={(e) => held.current.delete(e.pointerId)}
        onPointerCancel={(e) => held.current.delete(e.pointerId)}
        onDoubleClick={() => closer(spin.current.to > 1 ? 1 : 2.6)}
      />
      <p>
        <b>{type.name}</b>
        <br />
        <span className="gl-dim">
          {flights
            ? `${count(flights, 'flight')}, ${count(Math.round(hours), 'hour')}`
            : type.only
              ? `Not flown yet: it flies to ${type.only.map((code) => AIRPORTS.find((x) => x.code === code)!.city).join(', ')}`
              : `Not flown yet: it flies legs of more than ${n(from)} NM`}
          <br />
          Span {type.span} m, length {type.length} m, MTOM {type.mtow} t
          <br />
          Wake category {wakeOf(type)}, code letter {codeLetter(type)}
          <br />
          Livery: {type.livery}
        </span>
      </p>
    </details>
  );
}

/**
 * The whole world to turn and look at, with every flight so far, and the passport: a stamp for each country. It lies in
 * the page; the same globe fills the screen when you ask for it, and only there it keeps the wheel and every swipe.
 */
export default function Globe({ legs, days, today, wish, free, onChoose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  /** On the whole screen: the dialog is open. Closed, it stands in the page like any other box. */
  const [full, setFull] = useState(false);
  const fill = () => {
    dialog.current!.showModal();
    setFull(true);
  };
  const stage = useRef<HTMLDivElement>(null);
  const earth = useRef<HTMLCanvasElement>(null);
  const ground = useRef<HTMLCanvasElement>(null);
  const air = useRef<HTMLCanvasElement>(null);
  const borders = useRef<ReturnType<typeof bordersOf>>([]);
  const names = useRef<(Name & { v: Vec })[]>([]);
  const cities = useRef<{ rank: number; name: string; v: Vec }[]>([]);
  const side = useRef<HTMLElement>(null);
  const [sel, setSel] = useState<Airport | null>(null);
  /** The aircraft tapped in the hangar: its routes are bright. */
  const [kind, setKind] = useState<Aircraft | null>(null);
  /** Flights shown while the journey plays again; null when it does not. */
  const [replay, setReplay] = useState<number | null>(null);

  /** The flight you ride along on, and its numbers a few times a second. */
  const [ride, setRide] = useState<Leg | null>(null);
  const [now, setNow] = useState({ track: 0, toGo: 0, feet: 0 });
  const riding = useRef<{ leg: Leg; at: ReturnType<typeof glide>['at']; start: number; ms: number; told: number } | null>(null);

  const shown = replay == null ? legs : legs.slice(0, Math.floor(replay));
  const pass = useMemo(() => passport(shown, days), [shown.length, legs, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const routes = useMemo(() => {
    const pair = (a: Airport, b: Airport) => [a.code, b.code].sort().join();
    const late = new Set(shown.slice(-LATEST).map((l) => pair(l.from, l.to)));
    // the latest on top
    return network(shown)
      .map((r) => ({ ...r, type: aircraftOf(r), way: arc(r.from, r.to), late: late.has(pair(r.from, r.to)) }))
      .sort((a, b) => +a.late - +b.late);
  }, [shown.length, legs]); // eslint-disable-line react-hooks/exhaustive-deps
  const visits = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of shown) m.set(l.to.code, (m.get(l.to.code) ?? 0) + 1);
    return m;
  }, [shown.length, legs]); // eslint-disable-line react-hooks/exhaustive-deps
  const ports = useMemo(() => AIRPORTS.map((a) => ({ a, v: vecOf(a) })), []);
  const done = today?.done ?? 0;
  const ahead = useMemo(
    () => (today?.stops ?? []).slice(1).map((to, i) => ({ from: today!.stops[i], to, flown: i < done, way: arc(today!.stops[i], to) })),
    [today, done],
  );
  const here = today?.stops[done] ?? legs.at(-1)?.to ?? AIRPORTS[0];
  const next = ahead[done];

  const cam = useRef<Camera>({ lat: here.lat - 24, lon: here.lon - 110, zoom: 0.8 });
  const move = useRef<{ at: (k: number) => Camera; start: number; ms: number } | null>(null);
  const spin = useRef({ lat: 0, lon: 0 });
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  /** `dpr`: the Earth's sharpness, lower while a slow device turns it; `full`: what the screen can show. */
  const size = useRef({ w: 1, h: 1, dpr: 1, full: 1 });
  /** When the camera last moved. */
  const turned = useRef({ at: 0, key: '' });
  const wake = useRef(() => {});
  const paint = useRef<(now: number) => boolean>(() => false);

  const leave = () => {
    if (!riding.current) return;
    riding.current = null;
    setRide(null);
  };
  const goTo = (s: Spot, zoom: number, ms = 1100) => {
    leave();
    spin.current = { lat: 0, lon: 0 };
    const to = { lat: keepLat(s.lat), lon: s.lon, zoom };
    if (still()) cam.current = to;
    else {
      const { at, dip } = glide(cam.current, to);
      const deep = Math.abs(Math.log(zoom / cam.current.zoom));
      move.current = { at, start: performance.now(), ms: Math.max(ms * (1 + dip / 2.5), Math.min(3200, deep * 620)) };
    }
    wake.current();
  };

  const radius = (zoom: number) => Math.min(size.current.w, size.current.h) * 0.43 * zoom;

  /** Closer or farther, the ground under a point of the screen stays under it. */
  const toward = (e: { clientX: number; clientY: number }, k: number) => {
    const box = stage.current!.getBoundingClientRect();
    const c = cam.current;
    const most = Math.max(c.zoom, deepest(c));
    const unit = radius(1);
    const zoom = Math.max(FARTHEST, Math.min(most, c.zoom * k));
    cam.current = zoomAt(c, zoom, (e.clientX - box.x - box.width / 2) / unit, -(e.clientY - box.y - box.height / 2) / unit);
  };
  /** Turns the ball with the finger; says by how much. */
  const pan = (dx: number, dy: number) => {
    const c = cam.current;
    const k = 180 / Math.PI / radius(c.zoom);
    const turn = { lon: (-dx * k) / Math.max(0.3, Math.cos((c.lat * Math.PI) / 180)), lat: dy * k };
    cam.current = { lat: keepLat(c.lat + turn.lat), lon: c.lon + turn.lon, zoom: c.zoom };
    return turn;
  };

  // what one picture looks like; says whether another one has to follow
  paint.current = (now) => {
    const { w, h, dpr, full } = size.current;
    let again = false;
    const m = move.current;
    const on = riding.current;
    /** How far along the leg the aircraft is that you ride on. */
    let along = 0;
    if (on) {
      const t = Math.min(1, Math.max(0, (now - on.start) / on.ms));
      const v = on.at(0.45 * t + 0.55 * t * t * (3 - 2 * t));
      along = v.way;
      cam.current = { ...spotOf(between(vecOf(on.leg.from), vecOf(on.leg.to), along)), zoom: v.zoom };
      if (now - on.told > 200) {
        on.told = now;
        setNow(enroute(on.leg, along));
      }
      if (t === 1) {
        riding.current = null;
        setRide(null);
        setSel(on.leg.to);
      }
      again = true;
    } else if (m) {
      const t = Math.min(1, Math.max(0, (now - m.start) / m.ms));
      cam.current = m.at(ease(t));
      if (t === 1) move.current = null;
      again = true;
    } else if (Math.hypot(spin.current.lat, spin.current.lon) * cam.current.zoom > 0.01) {
      cam.current.lon += spin.current.lon;
      cam.current.lat = keepLat(cam.current.lat + spin.current.lat);
      spin.current = { lat: spin.current.lat * 0.9, lon: spin.current.lon * 0.9 };
      again = true;
    } else if (!fingers.current.size && !riding.current && cam.current.zoom > deepest(cam.current) * 1.5) {
      // past the edge of the sharp pictures: back up to where the ground is sharp again
      goTo(cam.current, deepest(cam.current), 700);
      again = true;
    }
    const c = cam.current;
    const view = viewOf(c);
    const r = radius(c.zoom);
    // the aircraft moves all the time, the Earth is drawn anew only when it has to be
    const place = [c.lat, c.lon, r].join();
    if (place !== turned.current.key) turned.current = { at: now, key: place };
    const key = [place, w, h, dpr, Math.floor(Date.now() / 6e4)].join();
    if (key !== drawn.current) {
      drawn.current = key;
      ball.current?.draw([(w / 2) * dpr, (h / 2) * dpr], r * dpr, c, vecOf(sunAt(new Date())));
      if (ball.current?.busy()) {
        drawn.current = '';
        again = true;
      }
      const b = ground.current?.getContext('2d');
      if (b) {
        b.setTransform(dpr, 0, 0, dpr, 0, 0);
        b.clearRect(0, 0, w, h);
        // from very close by they would lie beside what the pictures show
        const strong = Math.max(0, Math.min(1, (c.zoom - 1.1) / 1.2)) * Math.max(0, Math.min(1, (90 - c.zoom) / 50));
        if (strong) {
          const wide = Math.min(1.2, Math.hypot(w, h) / 2 / r);
          b.beginPath();
          for (const { way, mid, reach } of borders.current) {
            const m = look(mid, view);
            if (Math.hypot(m.x, m.y) > wide + reach || (!m.seen && reach < 0.3)) continue;
            let on = false;
            for (const v of way) {
              const p = look(v, view);
              if (p.seen) b[on ? 'lineTo' : 'moveTo'](w / 2 + p.x * r, h / 2 - p.y * r);
              on = p.seen;
            }
          }
          b.lineJoin = 'round';
          b.strokeStyle = `rgba(255,255,255,${0.42 * strong})`;
          b.lineWidth = Math.min(1.4, 0.6 + c.zoom * 0.12);
          b.stroke();
          // the lines of the Earth, fine and dashed, below everything else
          b.beginPath();
          for (const { way } of EARTH_LINES) {
            let on = false;
            for (const v of way) {
              const p = look(v, view);
              if (p.seen) b[on ? 'lineTo' : 'moveTo'](w / 2 + p.x * r, h / 2 - p.y * r);
              on = p.seen;
            }
          }
          b.setLineDash([5, 6]);
          b.strokeStyle = `rgba(190,220,255,${0.4 * strong})`;
          b.lineWidth = 1;
          b.stroke();
          b.setLineDash([]);
        }
      }
    }

    const g = air.current?.getContext('2d');
    if (!g) return again;
    g.setTransform(full, 0, 0, full, 0, 0);
    g.clearRect(0, 0, w, h);
    if (!ball.current) {
      g.fillStyle = '#1b4377';
      g.beginPath();
      g.arc(w / 2, h / 2, r, 0, 7);
      g.fill();
    }
    const at = (v: Vec) => {
      const p = look(v, view);
      return { x: w / 2 + p.x * r, y: h / 2 - p.y * r, seen: p.seen };
    };
    const line = (way: Vec[], upTo = 1) => {
      g.beginPath();
      let on = false;
      for (const v of way.slice(0, Math.max(2, Math.ceil(way.length * upTo)))) {
        const p = at(v);
        if (p.seen) g[on ? 'lineTo' : 'moveTo'](p.x, p.y);
        on = p.seen;
      }
    };
    g.lineCap = 'round';
    g.lineJoin = 'round';
    // from very close by the signs of the runways take the place of dots and routes
    const signs = Math.max(0, Math.min(1, (c.zoom - 110) / 60));
    // from close by the routes step back, so the ground shows; the ones of the airport you tapped stay clear
    const thin = Math.max(0.3, Math.min(1, 1.5 / c.zoom)) * Math.max(0, Math.min(1, (160 - c.zoom) / 100));
    // many routes from far away: the older ones only as a fine net, so the Earth stays in view
    const net = Math.max(0.35, Math.min(1, 20 / Math.max(1, routes.length)));
    for (const x of thin ? routes : []) {
      const off = sel ? x.from !== sel && x.to !== sel : kind && x.type !== kind;
      const on = !off && (sel || kind);
      const soft = thin * (x.late ? 1 : net);
      line(x.way);
      g.strokeStyle = `rgba(150,205,255,${off ? 0.03 : on ? 0.22 * Math.min(1, thin * 4) : 0.13 * soft})`;
      g.lineWidth = 4 + Math.min(4, x.times);
      g.stroke();
      g.strokeStyle = `rgba(205,232,255,${off ? 0.1 : on ? 0.95 * Math.min(1, thin * 4) : Math.min(0.9, 0.36 + x.times * 0.08) * soft})`;
      g.lineWidth = 1 + Math.min(1.2, x.times * 0.15);
      g.stroke();
    }
    if (replay == null)
      for (const x of ahead) {
        line(x.way);
        g.setLineDash(x.flown ? [] : [2, 7]);
        g.strokeStyle = GOLD;
        g.globalAlpha = (sel && x.from !== sel && x.to !== sel ? 0.25 : 1) * (1 - signs);
        g.lineWidth = 2.2;
        g.stroke();
        g.setLineDash([]);
        g.globalAlpha = 1;
      }

    // the airports: landed at, still to find (a ring), and the chosen one; then as many names as fit
    const dots = ports
      .map(({ a, v }) => ({ a, ...at(v), been: visits.get(a.code) ?? 0 }))
      .filter((d) => d.seen && d.x > -8 && d.x < w + 8 && d.y > -22 && d.y < h + 8);
    const served = new Set(kind && !sel ? routes.filter((x) => x.type === kind).flatMap((x) => [x.from, x.to]) : []);
    const rank = (d: (typeof dots)[number]) =>
      (d.a === sel ? 9e4 : 0) +
      (served.has(d.a) ? 6e4 : 0) +
      (wish?.to === d.a ? 5e4 : 0) +
      (today?.stops.includes(d.a) ? 2e4 : 0) +
      (HUB_CODES.includes(d.a.code) ? 1e4 : 0) +
      d.been;
    dots.sort((p, q) => rank(q) - rank(p));
    for (const d of signs ? [] : [...dots].reverse()) {
      const gold = d.a === wish?.to || (replay == null && today?.stops.includes(d.a));
      const s = HUB_CODES.includes(d.a.code) && d.been ? 4.5 : c.zoom < 1.3 ? 2.2 : 3;
      g.beginPath();
      g.arc(d.x, d.y, d.a === sel ? s + 2 : s, 0, 7);
      if (d.been || gold) {
        g.fillStyle = gold ? GOLD : '#fff';
        g.shadowColor = gold ? GOLD : '#9cd0ff';
        g.shadowBlur = c.zoom < 1.3 && !gold ? 4 : 8;
        g.fill();
        g.shadowBlur = 0;
      } else {
        g.fillStyle = 'rgba(8,20,40,.55)';
        g.fill();
        g.strokeStyle = 'rgba(255,255,255,.75)';
        g.lineWidth = 1.2;
        g.stroke();
      }
      if (d.a === sel) {
        g.beginPath();
        g.arc(d.x, d.y, 11, 0, 7);
        g.strokeStyle = '#fff';
        g.lineWidth = 1.5;
        g.stroke();
      }
    }
    const taken: { x: number; y: number; w: number }[] = [];
    if (signs)
      for (const f of fields) {
        const mid = at(vecOf(f));
        if (!mid.seen || Math.hypot(mid.x - w / 2, mid.y - h / 2) > w + h) continue;
        g.globalAlpha = signs;
        g.font = '700 12px Inter, system-ui, sans-serif';
        g.textAlign = 'center';
        for (const { ends } of f.runways) {
          const [p, q] = ends.map((e) => at(vecOf(e)));
          const long = Math.hypot(q.x - p.x, q.y - p.y) || 1;
          [p, q].forEach((e, i) => {
            const o = i ? p : q;
            // outside the threshold, like the signs at the holding point: white on red
            const [x, y] = [e.x + ((e.x - o.x) / long) * 20, e.y + ((e.y - o.y) / long) * 16];
            if (x < 0 || x > w || y < 0 || y > h) return;
            const wide = g.measureText(ends[i].name).width + 10;
            if (taken.some((t) => Math.abs(t.x - x) < (t.w + wide) / 2 && Math.abs(t.y - y) < 18)) return;
            g.fillStyle = '#c3202b';
            g.strokeStyle = 'rgba(255,255,255,.9)';
            g.lineWidth = 1.2;
            g.beginPath();
            g.roundRect(x - wide / 2, y - 9, wide, 18, 3);
            g.fill();
            g.stroke();
            g.fillStyle = '#fff';
            g.fillText(ends[i].name, x, y + 4.3);
            taken.push({ x, y, w: wide });
          });
        }
        g.globalAlpha = 1;
      }
    for (const d of signs ? [] : dots) {
      const main = rank(d) >= 1e4;
      if (!main && c.zoom < (d.been ? 1.15 : 2)) continue;
      // from closer by the towns have their own names
      const text = c.zoom > 26 ? d.a.code : d.a.city;
      g.font = `${main ? 650 : 500} 13px Inter, system-ui, sans-serif`;
      const wide = g.measureText(text).width;
      const x = Math.max(wide / 2 + 6, Math.min(w - wide / 2 - 6, d.x));
      const y = d.y + 18;
      if (taken.some((t) => Math.abs(t.x - x) < (t.w + wide) / 2 + 6 && Math.abs(t.y - y) < 17)) continue;
      taken.push({ x, y, w: wide });
      g.textAlign = 'center';
      g.lineWidth = 3.5;
      g.strokeStyle = 'rgba(4,12,28,.85)';
      g.strokeText(text, x, y);
      g.fillStyle = d.been || main ? '#fff' : 'rgba(255,255,255,.72)';
      g.fillText(text, x, y);
    }

    // countries and seas, where there is room between the airports
    if (c.zoom > 1.25 && c.zoom < 60) {
      g.textAlign = 'center';
      for (const x of names.current) {
        if (c.zoom < [0, 1.25, 1.6, 2.2, 3, 4.2, 7.5][x.rank]) continue;
        const p = at(x.v);
        if (!p.seen || p.x < 0 || p.x > w || p.y < 0 || p.y > h) continue;
        g.font = x.water ? 'italic 500 13px Inter, system-ui, sans-serif' : `600 ${x.rank <= 2 ? 13 : 12}px Inter, system-ui, sans-serif`;
        g.letterSpacing = x.water ? '0.06em' : '0.12em';
        const text = x.water ? x.name : x.name.toUpperCase();
        const wide = g.measureText(text).width;
        if (taken.some((t) => Math.abs(t.x - p.x) < (t.w + wide) / 2 + 8 && Math.abs(t.y - p.y) < 18)) continue;
        taken.push({ x: p.x, y: p.y, w: wide });
        g.lineWidth = 3;
        g.strokeStyle = x.water ? 'rgba(4,18,44,.45)' : 'rgba(4,12,28,.6)';
        g.strokeText(text, p.x, p.y);
        g.fillStyle = x.water ? 'rgba(170,208,255,.85)' : 'rgba(255,244,214,.88)';
        g.fillText(text, p.x, p.y);
      }
      g.letterSpacing = '0px';
    }

    // the lines of the Earth, named at their left end in view
    if (c.zoom > 1.6) {
      g.textAlign = 'left';
      g.font = '500 11.5px Inter, system-ui, sans-serif';
      for (const { name, way } of EARTH_LINES) {
        const p = way.map(at).find((q) => q.seen && q.x > 12 && q.x < w / 3 && q.y > 70 && q.y < h - 40);
        if (!p) continue;
        const wide = g.measureText(name).width;
        const mid = { x: p.x + wide / 2, y: p.y - 7 };
        if (taken.some((t) => Math.abs(t.x - mid.x) < (t.w + wide) / 2 + 8 && Math.abs(t.y - mid.y) < 18)) continue;
        taken.push({ ...mid, w: wide });
        g.lineWidth = 3;
        g.strokeStyle = 'rgba(4,12,28,.55)';
        g.strokeText(name, p.x, p.y - 6);
        g.fillStyle = 'rgba(190,220,255,.9)';
        g.fillText(name, p.x, p.y - 6);
      }
    }

    // other cities, smaller, once you come closer
    if (c.zoom > 2.4) {
      g.textAlign = 'left';
      g.font = '500 11.5px Inter, system-ui, sans-serif';
      for (const x of cities.current) {
        if (c.zoom < [0, 2.4, 3.2, 4.4, 6, 16, 26][x.rank]) break;
        const p = at(x.v);
        if (!p.seen || p.x < 0 || p.x > w || p.y < 0 || p.y > h) continue;
        const wide = g.measureText(x.name).width + 9;
        const mid = p.x + wide / 2 - 3;
        if (taken.some((t) => Math.abs(t.x - mid) < (t.w + wide) / 2 + 14 && Math.abs(t.y - p.y) < 26)) continue;
        taken.push({ x: mid, y: p.y, w: wide });
        g.fillStyle = 'rgba(236,242,250,.8)';
        g.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
        g.lineWidth = 3;
        g.strokeStyle = 'rgba(4,12,28,.7)';
        g.strokeText(x.name, p.x + 6, p.y + 4);
        g.fillText(x.name, p.x + 6, p.y + 4);
      }
    }

    // how far things are: a bar of a round number of nautical miles; one is a minute of arc
    if (c.zoom > 1.6) {
      const nm = (r * Math.PI) / 180 / 60;
      const most = 120 / nm;
      const ten = 10 ** Math.floor(Math.log10(most));
      const far = [5, 2, 1].map((x) => x * ten).find((x) => x <= most)!;
      const [x, y] = [w - 16, h - 18];
      g.beginPath();
      g.moveTo(x - far * nm, y - 6);
      g.lineTo(x - far * nm, y);
      g.lineTo(x, y);
      g.lineTo(x, y - 6);
      for (const [wide, colour] of [
        [4, 'rgba(4,12,28,.6)'],
        [1.6, '#fff'],
      ] as const) {
        g.lineWidth = wide;
        g.strokeStyle = colour;
        g.stroke();
      }
      g.textAlign = 'right';
      g.font = '600 11.5px Inter, system-ui, sans-serif';
      g.lineWidth = 3;
      g.strokeStyle = 'rgba(4,12,28,.7)';
      const text = `${far < 1 ? far.toFixed(1) : n(far)} NM`;
      g.strokeText(text, x, y - 10);
      g.fillStyle = '#fff';
      g.fillText(text, x, y - 10);
    }

    // the aircraft: on today's next flight, or on the last one while the journey plays again
    const leg = on ? on.leg : replay == null ? (next ?? legs.at(-1)) : legs[Math.min(legs.length - 1, Math.floor(replay))];
    if (leg) {
      const k = on ? along : replay != null ? replay % 1 : still() ? 0.5 : 0.04 + 0.92 * ((now / 16000) % 1);
      const [a, b] = [vecOf(leg.from), vecOf(leg.to)];
      if (replay != null) {
        line(arc(leg.from, leg.to), k);
        g.strokeStyle = GOLD;
        g.lineWidth = 2.2;
        g.stroke();
      }
      const place = (x: number) => (on ? between(a, b, x) : inAir(a, b, x));
      const v = place(k);
      const p = at(v);
      if (p.seen && p.x > -200 && p.x < w + 200 && p.y > -200 && p.y < h + 200) {
        const type = aircraftOf(leg);
        const [e, f] = [place(Math.max(0, k - 0.002)), place(Math.min(1, k + 0.002))];
        const ahead: Vec = [f[0] - e[0], f[1] - e[1], f[2] - e[2]];
        const pose = poseOf(ahead, unit(v));
        const seen = (x: Vec): Vec => [dot(x, view.right), dot(x, view.up), dot(x, view.out)];
        const mine: Pose = { nose: seen(pose.nose), left: seen(pose.left), top: seen(pose.top) };
        const sun = vecOf(sunAt(new Date()));
        const night = Math.max(0, Math.min(1, 0.4 - dot(unit(v), sun) * 5));
        // a small one far away, larger the closer you are; the larger types a little larger
        const near = on ? 1 : Math.max(0, Math.min(1, Math.log(c.zoom) / 3));
        const s = (46 + (on ? 84 : 44) * near) * (type.length / 37.57) ** 0.4;
        const metres = wideOf(type);
        const high = on ? Math.min(1, enroute(leg, k).feet / 30000) : 1;
        const picture = (shade: boolean) => models.current?.draw(type, mine, { metres, pixels: s * full, sun: seen(sun), night, shade });
        if (near && night < 1) {
          const shadow = picture(true);
          if (shadow) {
            g.globalAlpha = 0.28 * near * (1 - night);
            // the higher it flies, the farther its shadow
            const far = 3 + high * s * 0.28;
            g.drawImage(shadow, p.x - s / 2 + far * 0.8, p.y - s / 2 + far, s, s);
            g.globalAlpha = 1;
          }
        }
        const model = picture(false);
        if (model) g.drawImage(model, p.x - s / 2, p.y - s / 2, s, s);
        else {
          g.fillStyle = GOLD;
          g.beginPath();
          g.arc(p.x, p.y, 5, 0, 7);
          g.fill();
        }
        // in the dark: red on the left, green on the right, white at the tail, and the beacon
        if (night > 0.3) {
          const light = (x: number, y: number, z: number, colour: string, size: number) => {
            const [q, r_] = [0, 1].map((i) => ((mine.nose[i] * x + mine.left[i] * y + mine.top[i] * z) / metres) * s);
            const [cx, cy] = [p.x + q, p.y - r_];
            const glow = g.createRadialGradient(cx, cy, 0, cx, cy, size);
            glow.addColorStop(0, '#fff');
            glow.addColorStop(0.25, colour);
            glow.addColorStop(1, 'rgba(0,0,0,0)');
            g.globalAlpha = night;
            g.fillStyle = glow;
            g.fillRect(cx - size, cy - size, size * 2, size * 2);
          };
          const size = s * 0.07;
          light(-type.length * 0.08, type.span / 2, 1, '#ff2a2a', size);
          light(-type.length * 0.08, -type.span / 2, 1, '#19e06a', size);
          light(-type.length / 2, 0, 1, '#e8f0ff', size * 0.9);
          if (!still() && now % 1300 < 110) light(0, 0, 3, '#ff4030', size * 1.8);
          g.globalAlpha = 1;
        }
      }
      if (!still()) again = true;
    }
    return again;
  };
  const ball = useRef<Ball | null>(null);
  const models = useRef<Models | null>(null);
  const drawn = useRef('');
  /** This browser cannot draw the pictures of the Earth. */
  const [plain, setPlain] = useState(false);

  useEffect(() => {
    let id = 0;
    let on = true;
    // scrolled out of view it rests
    let inView = true;
    const sharp = (dpr: number) => {
      const { w, h } = size.current;
      size.current.dpr = dpr;
      drawn.current = '';
      for (const c of [earth.current!, ground.current!]) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
    };
    // where turning it is not smooth, the Earth is drawn coarser while it moves, and sharp again once it stands still
    let last = 0;
    let gap = 16;
    let slow = false;
    const step = (now: number) => {
      id = 0;
      // leaving the page, the canvases go before this is cleaned up
      if (!on || !air.current) return;
      const moving = now - turned.current.at < 250;
      if (moving && now - last < 300) gap += (now - last - gap) * 0.15;
      last = now;
      if (gap > 42) slow = true; // not at the 30 pictures a second of a phone saving power
      const { dpr, full } = size.current;
      const want = slow && moving ? full / 2 : full;
      if (want !== dpr) sharp(want);
      if (paint.current(now) || want !== full) wake.current();
    };
    wake.current = () => {
      if (on && inView && !id) id = requestAnimationFrame(step);
    };
    ball.current = makeBall(earth.current!, () => {
      drawn.current = '';
      wake.current();
    });
    setPlain(!ball.current);
    models.current = makeModels(() => wake.current());
    void Promise.all([import('../borders'), import('../earth/names'), import('../earth/cities')]).then(([b, x, y]) => {
      cities.current = y.default.map((c) => ({ rank: c.rank, name: c.name, v: vecOf(c) }));
      borders.current = bordersOf(b.default);
      names.current = x.default.map((y) => ({ ...y, v: vecOf(y) }));
      drawn.current = '';
      wake.current();
    });
    const o = new ResizeObserver(([e]) => {
      if (!air.current) return;
      const { width: w, height: h } = e.contentRect;
      const full = Math.min(2, window.devicePixelRatio || 1);
      size.current = { w, h, dpr: full, full };
      sharp(full);
      air.current.width = Math.round(w * full);
      air.current.height = Math.round(h * full);
      paint.current(performance.now());
      wake.current();
    });
    o.observe(stage.current!);
    const watch = new IntersectionObserver(([e]) => {
      inView = e.isIntersecting;
      wake.current();
    });
    watch.observe(stage.current!);
    goTo(here, 1, 2400);
    return () => {
      on = false;
      cancelAnimationFrame(id);
      o.disconnect();
      watch.disconnect();
      ball.current?.free();
      ball.current = null;
      models.current?.free();
      models.current = null;
    };
    // once, when the globe opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => wake.current());

  // over the globe in the page the wheel scrolls the page on; with a pinch, or on the whole screen, it zooms
  useEffect(() => {
    const el = stage.current!;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !dialog.current?.open) return;
      e.preventDefault();
      move.current = null;
      riding.current = null;
      setRide(null);
      toward(e, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)));
      wake.current();
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  // the whole journey again in at most 25 seconds, the view along with the aircraft
  useEffect(() => {
    if (replay !== 0) return;
    const ms = Math.max(90, Math.min(900, 25000 / legs.length));
    const start = performance.now();
    let id = 0;
    const step = (now: number) => {
      const t = Math.max(0, now - start) / ms;
      if (t >= legs.length) {
        setReplay(null);
        goTo(here, 1.1);
        return;
      }
      const l = legs[Math.floor(t)];
      const to = spotOf(between(vecOf(l.from), vecOf(l.to), t % 1));
      const c = cam.current;
      const dl = shortWay(to.lon - c.lon);
      cam.current = { lat: c.lat + (to.lat - c.lat) * 0.04, lon: c.lon + dl * 0.04, zoom: c.zoom + (1.1 - c.zoom) * 0.05 };
      setReplay(Math.max(0.001, t));
      id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    stop.current = () => cancelAnimationFrame(id);
    // runs on its own from the start to the end
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replay === 0]);
  const stop = useRef(() => {});
  useEffect(() => () => stop.current(), []);

  const drag = useRef({ far: 0, t: 0 });
  const down = (e: Pointer) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.current.size === 1) drag.current = { far: 0, t: e.timeStamp };
    move.current = null;
    leave();
    spin.current = { lat: 0, lon: 0 };
  };
  const slide = (e: Pointer) => {
    const was = fingers.current.get(e.pointerId);
    if (!was) return;
    const all = [...fingers.current.entries()];
    const now = { x: e.clientX, y: e.clientY };
    if (all.length === 2) {
      const other = all.find(([id]) => id !== e.pointerId)![1];
      const gap = (p: typeof now) => Math.hypot(p.x - other.x, p.y - other.y);
      pan((now.x - was.x) / 2, (now.y - was.y) / 2);
      toward({ clientX: (now.x + other.x) / 2, clientY: (now.y + other.y) / 2 }, gap(now) / Math.max(20, gap(was)));
      drag.current.far = 99;
    } else if (all.length === 1) {
      const [dx, dy] = [now.x - was.x, now.y - was.y];
      const turn = pan(dx, dy);
      spin.current = still() ? { lat: 0, lon: 0 } : turn;
      drag.current.far += Math.hypot(dx, dy);
      drag.current.t = e.timeStamp;
    }
    fingers.current.set(e.pointerId, now);
    paint.current(performance.now());
  };
  const lift = (e: Pointer) => {
    if (!fingers.current.delete(e.pointerId) || fingers.current.size) return;
    // held still before letting go: it stays where it is
    if (e.timeStamp - drag.current.t > 60) spin.current = { lat: 0, lon: 0 };
    if (drag.current.far < 6) {
      const box = stage.current!.getBoundingClientRect();
      const view = viewOf(cam.current);
      const r = radius(cam.current.zoom);
      let best: { a: Airport; d: number } | null = null;
      for (const { a, v } of ports) {
        const p = look(v, view);
        if (!p.seen) continue;
        const d = Math.hypot(box.x + box.width / 2 + p.x * r - e.clientX, box.y + box.height / 2 - p.y * r - e.clientY);
        if (d < (best?.d ?? 24)) best = { a, d };
      }
      setSel(best?.a ?? null);
      setKind(null);
    }
    wake.current();
  };
  const zoom = (k: number) => {
    const c = cam.current;
    goTo(c, Math.max(FARTHEST, Math.min(Math.max(c.zoom, deepest(c)), c.zoom * k)), 350);
  };
  const keys = (e: React.KeyboardEvent) => {
    const d = 12 / Math.max(1, cam.current.zoom / 1.5);
    const by = { ArrowLeft: [0, -d], ArrowRight: [0, d], ArrowUp: [d, 0], ArrowDown: [-d, 0] }[e.key];
    if (by) {
      e.preventDefault();
      goTo({ lat: cam.current.lat + by[0], lon: cam.current.lon + by[1] }, cam.current.zoom, 250);
    } else if (e.key === '+' || e.key === '-') zoom(e.key === '+' ? 1.4 : 1 / 1.4);
  };
  const pick = (a: Airport) => {
    setSel(a);
    setKind(null);
    goTo(a, Math.max(3.2, Math.min(5, cam.current.zoom)), 1500);
    side.current?.scrollTo({ top: 0, behavior: still() ? 'auto' : 'smooth' });
  };

  /** Down to an airport until its runways fill the picture. */
  const land = (a: Airport) => {
    const f = fields.find((x) => x.code === a.code)!;
    goTo(f, 0.9 / (0.43 * ((f.high * Math.PI) / 180)), 1500);
  };
  /** From runway to runway with the aircraft, in about a minute; touching the globe ends it. */
  const board = (leg: Leg) => {
    const ends = [leg.from, leg.to].map((a) => ({ lat: a.lat, lon: a.lon, zoom: 300 }));
    move.current = null;
    spin.current = { lat: 0, lon: 0 };
    setSel(null);
    setRide(leg);
    setNow(enroute(leg, 0));
    riding.current = {
      leg,
      at: glide(ends[0], ends[1], 0.45).at,
      start: performance.now(),
      ms: 40000 + Math.min(25000, distance(leg) * 8),
      told: 0,
    };
    side.current?.scrollTo({ top: 0 });
    wake.current();
  };
  const leg = next ?? legs.at(-1);
  /** Shows where an aircraft has flown: over the middle of its routes, from far enough to see them. */
  const trace = (type: Aircraft | null) => {
    setKind(type);
    if (!type) return;
    setSel(null);
    const ends = legs.filter((l) => aircraftOf(l) === type).flatMap((l) => [vecOf(l.from), vecOf(l.to)]);
    const mid = unit(ends.reduce<Vec>((a, v) => [a[0] + v[0], a[1] + v[1], a[2] + v[2]], [0, 0, 0]));
    const wide = Math.max(...ends.map((v) => Math.acos(Math.min(1, dot(mid, v)))));
    goTo(spotOf(mid), Math.max(0.85, Math.min(5, 0.8 / Math.sin(Math.min(1.2, wide)))));
  };
  const field = sel && fields.find((x) => x.code === sel.code);

  // the page of the newest stamp lies open
  const lastNew = useMemo(() => passport(legs).stamps.at(-1)?.continent, [legs]);
  const known = new Map(pass.stamps.map((s) => [s.id, s]));
  const home = legs[0]?.from ?? AIRPORTS[0];
  const there = sel && timeAt(sel);
  const been = sel ? (visits.get(sel.code) ?? 0) : 0;
  const mine = sel ? network(legs).filter((r) => r.from === sel || r.to === sel) : [];
  return (
    <dialog ref={dialog} className="globe" aria-labelledby="globe-h" onClose={() => setFull(false)}>
      <div
        ref={stage}
        className="gl-stage"
        tabIndex={0}
        role="application"
        aria-label="Globe with your flights. Arrow keys turn it, plus and minus zoom."
        onPointerDown={down}
        onPointerMove={slide}
        onPointerUp={lift}
        onPointerCancel={lift}
        onKeyDown={keys}
        onDoubleClick={(e) => {
          const was = cam.current;
          toward(e, 2.5);
          const to = cam.current;
          cam.current = was;
          goTo(to, to.zoom, 450);
        }}
      >
        <canvas ref={earth} />
        <canvas ref={ground} />
        <canvas ref={air} />
      </div>
      <div className="gl-tools">
        <button type="button" onClick={() => zoom(2)} aria-label="Closer">
          <Icon name="plus" />
        </button>
        <button type="button" onClick={() => zoom(1 / 2)} aria-label="Farther away">
          <span aria-hidden="true">−</span>
        </button>
        {legs.length > 2 && !still() && (
          <button
            type="button"
            className="gl-play"
            onClick={() => {
              if (replay == null) {
                leave();
                setKind(null);
                setSel(null);
                setReplay(0);
              } else {
                stop.current();
                setReplay(null);
              }
            }}
          >
            <Icon name={replay == null ? 'play' : 'pause'} />
            {replay == null ? 'Replay my flights' : `Flight ${Math.min(legs.length, Math.floor(replay) + 1)} of ${legs.length}`}
          </button>
        )}
      </div>
      <button
        type="button"
        className="gl-close"
        onClick={() => (full ? dialog.current!.close() : fill())}
        aria-label={full ? 'Back to the page' : 'Whole screen'}
      >
        <Icon name={full ? 'close' : 'expand'} />
      </button>
      <aside ref={side} className="gl-side">
        <h2 id="globe-h">Your world</h2>
        <dl className="gl-figs">
          <div>
            <dd>
              {pass.stamps.length} <small>of {COUNTRIES.length}</small>
            </dd>
            <dt>countries</dt>
          </div>
          <div>
            <dd>
              {pass.airports} <small>of {AIRPORTS.length}</small>
            </dd>
            <dt>airports</dt>
          </div>
          <div>
            <dd>{pass.laps < 10 ? pass.laps.toFixed(1) : n(pass.laps)}×</dd>
            <dt>around the Earth</dt>
          </div>
        </dl>

        <div className="gl-card" role={ride ? undefined : 'status'}>
          {ride ? (
            <>
              <p>
                <b>
                  {ride.from.city} to {ride.to.city}
                </b>
                <br />
                <span className="gl-dim">{aircraftOf(ride).name}</span>
              </p>
              <dl className="gl-figs gl-now">
                <div>
                  <dd>{String(now.track || 360).padStart(3, '0')}°</dd>
                  <dt>initial track</dt>
                </div>
                <div>
                  <dd>{n(now.toGo)}</dd>
                  <dt>NM to go</dt>
                </div>
                <div>
                  <dd>{heightText(now.feet)}</dd>
                  <dt>{now.feet >= 6000 ? 'level' : 'height'}</dt>
                </div>
              </dl>
              <button type="button" className="gl-show" onClick={() => goTo(cam.current, Math.min(cam.current.zoom, 6))}>
                Stop here
              </button>
            </>
          ) : sel ? (
            <>
              <p>
                <b>{sel.city}</b> <span className="gl-dim">{sel.code}</span>
                <br />
                <span className="gl-dim">
                  {countryOf(sel).name}
                  {been ? ` · ${count(been, 'landing')} · ${count(mine.length, 'route')}` : ' · not landed there yet'}
                  <br />
                  {there!.clock} there, {there!.day ? 'daylight' : 'night'}
                  {sel !== home &&
                    ` · ${n(distance({ from: home, to: sel }))} NM, about ${Math.round(flightHours({ from: home, to: sel }) * 2) / 2} h from ${home.city}`}
                </span>
              </p>
              {wish?.to === sel ? (
                <p>You land there in {count(wish.left, 'set')}.</p>
              ) : HUB_CODES.includes(sel.code) ? null : free ? (
                <button type="button" className="gl-go" onClick={() => onChoose(sel)}>
                  Fly there next
                </button>
              ) : (
                <p className="gl-dim">
                  {wish
                    ? `First to ${wish.to.city}, in ${count(wish.left, 'set')}.`
                    : 'Finish every set of a day and you choose the next destination.'}
                </p>
              )}
              {field && field.runways.length > 0 && (
                <p className="gl-rwy">
                  <span className="gl-dim">
                    {field.runways.length === 1 ? 'Runway' : 'Runways'}{' '}
                    {field.runways.map((x) => x.ends.map((e) => e.name).join('/')).join(', ')}, {field.runways.length > 1 && 'longest '}
                    {n(Math.max(...field.runways.map((x) => x.metres)))} m
                  </span>
                  <button type="button" className="gl-show" onClick={() => land(sel)}>
                    See it from above
                  </button>
                </p>
              )}
              {sel !== home && <LegNav key={sel.code} leg={{ from: home, to: sel }} />}
            </>
          ) : wish ? (
            <p>
              <b>On the way to {wish.to.city}</b>
              <br />
              <span className="gl-dim">You land there in {count(wish.left, 'set')}.</span>
            </p>
          ) : free ? (
            <p>
              <b>You choose the next destination</b>
              <br />
              <span className="gl-dim">Your reward for a day with every set done. Tap an airport.</span>
            </p>
          ) : (
            <p>
              {next ? (
                <b>
                  Next: {next.from.city} to {next.to.city}, {n(distance(next))} NM
                </b>
              ) : (
                <b>You are in {here.city}</b>
              )}
              <br />
              <span className="gl-dim">Every set is a flight. Finish all sets of a day and you choose a destination.</span>
            </p>
          )}
          {!ride && !sel && leg && !still() && (
            <button type="button" className="gl-show" onClick={() => board(leg)}>
              Ride along
            </button>
          )}
        </div>

        {!full && (
          <button type="button" className="gl-show" onClick={fill}>
            {legs.length > 0 ? 'Hangar and passport' : 'Passport'}
          </button>
        )}
        {full && legs.length > 0 && <Hangar legs={legs} onPick={trace} />}
        {full && (
          <>
            <h3>Passport</h3>
            <input
              type="search"
              className="gl-find"
              list="gl-ports"
              placeholder="Find an airport or city"
              aria-label="Find an airport"
              onChange={(e) => {
                const said = e.target.value.trim().toLowerCase();
                const to = AIRPORTS.find((a) => said === a.code.toLowerCase() || said === a.city.toLowerCase());
                if (!to) return;
                e.target.value = '';
                e.target.blur();
                pick(to);
              }}
            />
            <datalist id="gl-ports">
              {AIRPORTS.map((a) => (
                <option key={a.code} value={a.city}>
                  {a.code}, {countryOf(a).name}
                </option>
              ))}
            </datalist>
          </>
        )}
        {(full ? CONTINENTS : []).map((c) => {
          const all = COUNTRIES.filter((x) => x.continent === c);
          const got = pass.stamps.filter((x) => x.continent === c);
          return (
            <details key={c} className="gl-part" open={c === lastNew ? true : undefined}>
              <summary>
                <b>{c}</b>
                <span className="gl-bar" aria-hidden="true">
                  <i style={{ width: `${(got.length / all.length) * 100}%` }} />
                </span>
                <span className="gl-dim">{got.length === all.length ? 'complete' : `${got.length} of ${all.length}`}</span>
              </summary>
              <ul className="gl-stamps">
                {[...all]
                  .sort((a, b) => Number(known.has(b.id)) - Number(known.has(a.id)))
                  .map((x, i) => {
                    const s = known.get(x.id);
                    const to = s?.first ?? AIRPORTS.find((a) => countryOf(a) === x)!;
                    return (
                      <li key={x.id}>
                        <button
                          type="button"
                          className={s ? 'got' : ''}
                          style={{ rotate: s ? `${((i * 7) % 5) - 2}deg` : undefined }}
                          title={s ? `${x.name}: first landing in ${s.first.city}` : `${x.name}: not there yet`}
                          aria-label={s ? `${x.name}, ${count(s.landings, 'landing')}` : `${x.name}, not there yet`}
                          onClick={() => pick(to)}
                        >
                          <b>{x.id}</b>
                          <small>{s?.date ? fmtDate(s.date, { day: 'numeric', month: 'short' }) : x.name}</small>
                        </button>
                      </li>
                    );
                  })}
              </ul>
            </details>
          );
        })}
        <p className="gl-dim gl-by">
          {plain
            ? 'This browser cannot show the Earth itself, only the flights.'
            : 'Day and night as they are right now. Pictures: NASA; © ESA WorldCover 2021, contains modified Copernicus Sentinel data. Not for navigation.'}{' '}
          Aircraft:{' '}
          <a href={MODELS} target="_blank" rel="noreferrer">
            models of the FlightGear project
          </a>
          , changed, GPL version 2.
        </p>
      </aside>
    </dialog>
  );
}
