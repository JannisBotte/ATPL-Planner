import { useEffect, useMemo, useRef, useState } from 'react';
import { along, boxOf, distance, heading, project, route, WHOLE, type Point } from '../../engine/flightMap';
import type { Airport, Flight, Leg } from '../../engine/flights';
import { PLANE } from './FlightRow';

const n = (x: number) => Math.round(x).toLocaleString('en-GB');
/** The map of your flights: every day with all sets done is a route, today's is dashed with the aircraft on its way. */
export default function FlightMap({ legs, today }: { legs: Leg[]; today: Flight | null }) {
  const [land, setLand] = useState('');
  useEffect(() => {
    let on = true;
    import('../land').then(
      (m) => on && setLand(m.default),
      () => undefined,
    );
    return () => void (on = false);
  }, []);
  const [whole, setWhole] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(340);
  useEffect(() => {
    if (!ref.current) return;
    const o = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    o.observe(ref.current);
    return () => o.disconnect();
  }, []);
  const flying = today && today.done < today.sets ? today : null;
  const ports = useMemo(() => {
    // the latest first, so its name is the one that stays where two would touch
    const all = [...(today ? [today.to, today.from] : []), ...legs.flatMap((l) => [l.from, l.to]).reverse()];
    return [...new Map(all.map((a) => [a.code, a])).values()];
  }, [legs, today]);
  const box = whole ? WHOLE : boxOf(ports);
  const pos = (p: Point) => ({ left: `${((p.x - box.x) / box.w) * 100}%`, top: `${((p.y - box.y) / box.h) * 100}%` });
  const p = flying ? flying.done / flying.sets : 0;
  const px = (q: Point) => ({ x: ((q.x - box.x) / box.w) * width, y: ((q.y - box.y) / box.h) * (width / 2) });
  const dots = ports.map((a) => ({ code: a.code, ...px(project(a.lat, a.lon)) }));
  // a name goes below its airport, else above, and stays away where it would cover another one or the aircraft
  const taken = flying ? [{ ...px(along(flying, p)), w: 24, h: 12 }] : [];
  const named = ports.flatMap((a, i) => {
    const { x, y } = dots[i];
    const w = a.city.length * 6.8 + 4;
    for (const up of [false, true]) {
      const c = { x, y: y + (up ? -14 : 14), w, h: 15 };
      if (x - w / 2 < 2 || x + w / 2 > width - 2 || c.y < 9 || c.y > width / 2 - 9) continue;
      if (taken.some((t) => Math.abs(t.x - x) < (t.w + w) / 2 && Math.abs(t.y - c.y) < (t.h + c.h) / 2)) continue;
      // today's two airports always have their name
      if (!(flying && i < 2) && dots.some((d) => d.code !== a.code && Math.abs(d.x - x) < w / 2 + 4 && Math.abs(d.y - c.y) < 11)) continue;
      taken.push(c);
      return [{ a, up }];
    }
    return [];
  });
  const landed: Airport[] = [...new Map(legs.map((l) => [l.to.code, l.to])).values()];
  return (
    <div>
      <div className="mo-head">
        <h2>Your flights</h2>
        <button type="button" className="link sm" onClick={() => setWhole(!whole)}>
          {whole ? 'Show my flights' : 'Show the whole world'}
        </button>
      </div>
      <div className="fm-cols">
        <div
          ref={ref}
          className="fm"
          role="img"
          aria-label={`Map of your flights. ${landed.length ? `Landed at ${landed.map((a) => a.city).join(', ')}.` : 'No landing yet.'}${flying ? ` Today from ${flying.from.city} to ${flying.to.city}.` : ''}`}
        >
          <svg className="fm-draw" viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}>
            <path className="fm-land" d={land} />
            {legs.map((l, i) => (
              <path key={i} className="fm-leg" d={route(l)} />
            ))}
            {flying && <path className="fm-leg now" d={route(flying)} />}
          </svg>
          {ports.map((a) => (
            <i key={a.code} className={`fm-port${flying?.to.code === a.code ? ' next' : ''}`} style={pos(project(a.lat, a.lon))} />
          ))}
          {named.map(({ a, up }) => (
            <span key={a.code} className={`fm-name${up ? ' up' : ''}`} style={pos(project(a.lat, a.lon))}>
              {a.city}
            </span>
          ))}
          {flying && (
            <svg className="fm-plane" viewBox="0 0 24 24" style={{ ...pos(along(flying, p)), rotate: `${heading(flying, p)}deg` }}>
              <path d={PLANE} />
            </svg>
          )}
        </div>
        <div className="fm-side">
          {legs.length ? (
            <>
              <p className="fm-figs">
                <span>
                  <b>{n(legs.length)}</b> {legs.length === 1 ? 'flight' : 'flights'}
                </span>
                <span>
                  <b>{n(landed.length)}</b> {landed.length === 1 ? 'airport' : 'airports'}
                </span>
                <span>
                  <b>{n(legs.reduce((a, l) => a + distance(l), 0))}</b> NM flown
                </span>
              </p>
              <h3>Latest landings</h3>
              <ol className="fm-log">
                {legs
                  .slice(-5)
                  .reverse()
                  .map((l, i) => (
                    <li key={legs.length - i}>
                      <span>{l.to.city}</span>
                      <small>{n(distance(l))} NM</small>
                    </li>
                  ))}
              </ol>
            </>
          ) : (
            <p className="fm-figs">Do every set of a day to land your first flight.</p>
          )}
        </div>
      </div>
    </div>
  );
}
