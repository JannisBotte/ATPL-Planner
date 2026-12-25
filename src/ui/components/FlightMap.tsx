import { useEffect, useMemo, useRef, useState } from 'react';
import {
  along,
  blockHours,
  boxOf,
  distance,
  heading,
  near,
  network,
  project,
  route,
  WORLD,
  type Box,
  type Point,
} from '../../engine/flightMap';
import { COUNTRIES, passport } from '../../engine/passport';
import europePhoto from '../earth/europe.webp';
import flat from '../earth/flat.webp';
import Icon from './Icon';
import { HUB_CODES, type Airport, type Flight, type Leg } from '../../engine/flights';
import { PLANE } from './FlightRow';

const n = (x: number) => Math.round(x).toLocaleString('en-GB');
const flights = (x: number) => `${n(x)} ${x === 1 ? 'flight' : 'flights'}`;

/** Lines of latitude and longitude every 15 degrees. */
const GRID = [
  ...Array.from({ length: 23 }, (_, i) => `M${(i + 1) * 150} 0V1800`),
  ...[75, 60, 45, 30, 15, 0, -15, -30, -45, -60].map((lat) => `M0 ${project(lat, 0).y.toFixed(1)}H3600`),
].join('');

/** The box on its way to a new one, so the view glides between Europe and the world. */
function useGlide(to: Box): Box {
  const [box, setBox] = useState(to);
  const at = useRef(to);
  const { x, y, w, h } = to;
  useEffect(() => {
    const from = at.current;
    const show = (b: Box) => {
      at.current = b;
      setBox(b);
    };
    if (from.x === x && from.y === y && from.w === w && from.h === h) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return show({ x, y, w, h });
    let id = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - start) / 700));
      const k = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
      const mix = (a: number, b: number) => a + (b - a) * k;
      show({ x: mix(from.x, x), y: mix(from.y, y), w: mix(from.w, w), h: mix(from.h, h) });
      if (t < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [x, y, w, h]);
  return box;
}

/** The network you have flown: one flight per set done, busy routes brighter, today's in gold. */
export default function FlightMap({
  legs,
  today,
  wish,
  free,
  onGlobe,
}: {
  legs: Leg[];
  today: Flight | null;
  wish: { to: Airport; left: number } | null;
  free: boolean;
  onGlobe: () => void;
}) {
  const pass = useMemo(() => passport(legs), [legs]);
  const [map, setMap] = useState({ land: '', borders: '' });
  useEffect(() => {
    let on = true;
    Promise.all([import('../land'), import('../borders')]).then(
      ([l, b]) => on && setMap({ land: l.default, borders: b.default }),
      () => undefined,
    );
    return () => void (on = false);
  }, []);
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(340);
  useEffect(() => {
    if (!ref.current) return;
    const o = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    o.observe(ref.current);
    return () => o.disconnect();
  }, []);

  const { routes, ports, visits } = useMemo(() => {
    const visits = new Map<string, number>();
    for (const l of legs) visits.set(l.to.code, (visits.get(l.to.code) ?? 0) + 1);
    const todays = today?.stops ?? [];
    const all = new Map([...todays, ...legs.flatMap((l) => [l.from, l.to])].map((a) => [a.code, a]));
    // who gets its name first where two would touch: today's airports, the hubs, then the ones you know best
    const rank = (a: Airport) => (todays.includes(a) ? 2000 : 0) + (HUB_CODES.includes(a.code) ? 1000 : 0) + (visits.get(a.code) ?? 0);
    return { routes: network(legs), ports: [...all.values()].sort((a, b) => rank(b) - rank(a)), visits };
  }, [legs, today]);

  const europe = ports.filter(near);
  const far = europe.length < ports.length;
  const [picked, setPicked] = useState<'europe' | 'world' | null>(null);
  const view = !far ? 'europe' : (picked ?? (today?.stops.every(near) ? 'europe' : 'world'));
  const [ratio, setRatio] = useState(2);
  useEffect(() => setRatio(view === 'europe' && width < 560 ? 1.25 : 2), [view, width]);
  const box = useGlide(boxOf(view === 'europe' ? europe : ports, ratio));
  const height = width / ratio;

  const done = today?.done ?? 0;
  const todays: Leg[] = (today?.stops ?? []).slice(1).map((to, i) => ({ from: today!.stops[i], to }));
  const next = todays[done];
  const [sel, setSel] = useState<string | null>(null);
  const chosen = ports.find((a) => a.code === sel);
  const of = (l: Leg) => !sel || l.from.code === sel || l.to.code === sel;

  const pos = (p: Point) => ({ left: `${((p.x - box.x) / box.w) * 100}%`, top: `${((p.y - box.y) / box.h) * 100}%` });
  const px = (q: Point) => ({ x: ((q.x - box.x) / box.w) * width, y: ((q.y - box.y) / box.h) * height });
  const seen = ports.map((a) => ({ a, ...px(project(a.lat, a.lon)) })).filter((d) => d.x > 0 && d.x < width && d.y > 0 && d.y < height);
  // a name goes below its airport, else above or beside it, and stays away where it would cover another one or the aircraft
  const taken = next ? [{ ...px(along(next, 0.5)), w: 26, h: 20 }] : [];
  const named = [...seen]
    .sort((p, q) => Number(q.a.code === sel) - Number(p.a.code === sel))
    .flatMap(({ a, x, y }) => {
      const w = a.city.length * 6.6 + 6;
      for (const side of ['', 'up', 'right', 'left'] as const) {
        const c = {
          x: x + (side === 'right' ? 1 : side === 'left' ? -1 : 0) * (w / 2 + 6),
          y: y + (side === 'up' ? -14 : side ? 0 : 14),
          w,
          h: 15,
        };
        if (c.x - w / 2 < 2 || c.x + w / 2 > width - 2 || c.y < 9 || c.y > height - 9) continue;
        if (taken.some((t) => Math.abs(t.x - c.x) < (t.w + w) / 2 && Math.abs(t.y - c.y) < (t.h + c.h) / 2)) continue;
        const main = a.code === sel || HUB_CODES.includes(a.code) || today?.stops.includes(a);
        if (!main && seen.some((d) => d.a !== a && Math.abs(d.x - c.x) < w / 2 + 3 && Math.abs(d.y - c.y) < 9)) continue;
        taken.push(c);
        return [{ a, side }];
      }
      return [];
    });

  const lines = useMemo(() => new Map(routes.map((r) => [r, route(r)])), [routes]);
  const links = chosen ? routes.filter(of).sort((a, b) => b.times - a.times) : [];
  const landed = [...visits.keys()].length;
  return (
    <div>
      <div className="mo-head">
        <h2>Your network</h2>
        {far && (
          <div className="seg fm-seg" role="group" aria-label="Part of the map">
            {(['europe', 'world'] as const).map((v) => (
              <button key={v} type="button" className={view === v ? 'on' : ''} aria-pressed={view === v} onClick={() => setPicked(v)}>
                {v === 'europe' ? 'Europe' : 'World'}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="fm-cols">
        <div>
          <div ref={ref} className="fm" style={{ aspectRatio: String(ratio) }} onClick={() => setSel(null)}>
            <svg
              className="fm-draw"
              viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
              role="img"
              aria-label={`Map of your flights. ${legs.length ? `${flights(legs.length)} to ${landed} airports.` : 'No landing yet.'}${next ? ` Next from ${next.from.city} to ${next.to.city}.` : ''}`}
            >
              <path className="fm-grid" d={GRID} />
              {map.land && (
                <>
                  <clipPath id="fm-shore">
                    <path d={map.land} />
                  </clipPath>
                  <g className="fm-photo">
                    <image href={flat} width={WORLD.w} height={WORLD.h} preserveAspectRatio="none" className="sea" />
                    <g clipPath="url(#fm-shore)">
                      <image href={flat} width={WORLD.w} height={WORLD.h} preserveAspectRatio="none" />
                      <image href={europePhoto} x={1480} y={60} width={760} height={680} preserveAspectRatio="none" />
                    </g>
                  </g>
                </>
              )}
              <path className="fm-land" d={map.land} />
              <path className="fm-borders" d={map.borders} />
              <g className={map.land ? 'fm-net in' : 'fm-net'}>
                {routes.map((r) => (
                  <g
                    key={r.from.code + r.to.code}
                    className={!of(r) ? 'off' : !sel && view === 'europe' && !(near(r.from) && near(r.to)) ? 'beyond' : ''}
                    style={{ ['--o' as string]: Math.min(1, 0.42 + r.times * 0.1) }}
                  >
                    <path className="fm-glow" d={lines.get(r)} strokeWidth={3.5 + Math.min(5, r.times)} />
                    <path className="fm-leg" d={lines.get(r)} strokeWidth={0.9 + Math.min(1.1, r.times * 0.16)} />
                  </g>
                ))}
                {todays.map((l, i) => (
                  <path key={i} className={`fm-leg now${i < done ? '' : ' ahead'}${of(l) ? '' : ' off'}`} d={route(l)} />
                ))}
              </g>
            </svg>
            {seen.map(({ a }) => (
              <button
                key={a.code}
                type="button"
                tabIndex={-1}
                className={`fm-port${HUB_CODES.includes(a.code) ? ' hub' : ''}${today?.stops.includes(a) ? ' now' : ''}${a.code === sel ? ' on' : ''}`}
                style={pos(project(a.lat, a.lon))}
                aria-label={a.city}
                onClick={(e) => {
                  e.stopPropagation();
                  setSel(a.code === sel ? null : a.code);
                }}
              />
            ))}
            {named.map(({ a, side }) => (
              <span
                key={a.code}
                className={`fm-name${side ? ` ${side}` : ''}${HUB_CODES.includes(a.code) ? ' hub' : ''}`}
                style={pos(project(a.lat, a.lon))}
              >
                {a.city}
              </span>
            ))}
            {next && (
              <svg className="fm-plane" viewBox="0 0 24 24" style={{ ...pos(along(next, 0.5)), rotate: `${heading(next, 0.5)}deg` }}>
                <path d={PLANE} />
              </svg>
            )}
          </div>
          <p className="fm-say sm mut" role="status">
            {chosen ? (
              <>
                <b>
                  {chosen.code} {chosen.city}
                </b>
                {' · '}
                {links.length
                  ? `${n(visits.get(chosen.code) ?? 0)} ${visits.get(chosen.code) === 1 ? 'landing' : 'landings'} · ${links
                      .slice(0, 4)
                      .map((r) => `${(r.from.code === sel ? r.to : r.from).city} ${n(distance(r))} NM`)
                      .join(', ')}${links.length > 4 ? ` and ${links.length - 4} more` : ''}`
                  : 'not landed there yet'}
              </>
            ) : (
              'Every set done is a flight. Tap an airport to see its routes.'
            )}
          </p>
        </div>
        <div className="fm-side">
          <dl className="fm-figs">
            {[
              [legs.length, legs.length === 1 ? 'flight' : 'flights'],
              [landed, landed === 1 ? 'airport' : 'airports'],
              [legs.reduce((a, l) => a + distance(l), 0), 'NM'],
              [legs.reduce((a, l) => a + blockHours(l), 0), 'hours'],
            ].map(([x, what]) => (
              <div key={what}>
                <dt>{what}</dt>
                <dd>{n(x as number)}</dd>
              </div>
            ))}
          </dl>
          {pass.stamps.length > 0 && (
            <>
              <h3>Passport</h3>
              <p className="sm mut fm-pass">
                {pass.stamps.length} of {COUNTRIES.length} countries, last new: {pass.stamps.at(-1)!.name}
              </p>
            </>
          )}
          <button type="button" className="fm-open" onClick={onGlobe}>
            <Icon name="globe" />
            Open the globe
          </button>
          <p className="sm mut fm-pass">
            {wish
              ? `Next stop you chose: ${wish.to.city}, in ${wish.left} ${wish.left === 1 ? 'set' : 'sets'}.`
              : free
                ? 'A full day done: choose your next destination there.'
                : 'Finish every set of a day to choose a destination.'}
          </p>
        </div>
      </div>
    </div>
  );
}
