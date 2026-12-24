import type { Flight } from '../../engine/flights';
import { AIRCRAFT, aircraftOf } from '../../engine/flights';
import Aircraft from './Aircraft';

const smooth = (k: number) => k * k * (3 - 2 * k);
/** Height at a point of the way, both 0..1: a climb, the cruise, the descent. */
const height = (p: number) => (p < 0.25 ? smooth(p / 0.25) : p > 0.75 ? smooth((1 - p) / 0.25) : 1);
/** The way in percent of the picture: some room at both ends for the runways. */
const left = (p: number) => 9 + p * 82;
const top = (p: number) => 76 - height(p) * 28;

const ROUTE = Array.from({ length: 61 }, (_, i) => `${i ? 'L' : 'M'}${left(i / 60).toFixed(2)} ${top(i / 60).toFixed(2)}`).join('');

const skyOf = (hour: number) => (hour < 6 || hour >= 21 ? 'night' : hour < 9 ? 'dawn' : hour < 17 ? 'day' : 'dusk');

function status({ done, sets, to }: Flight): string {
  const left = sets - done;
  if (!left) return `Landed in ${to.city}`;
  if (!done) return `Ready for take-off: ${sets} ${sets === 1 ? 'set' : 'sets'}`;
  if (left === 1) return 'On approach: one set to land';
  return `${done / sets < 0.3 ? 'Climbing' : 'Cruising'}: ${left} sets to land`;
}

const Cloud = ({ className }: { className: string }) => (
  <svg className={`fl-cloud ${className}`} viewBox="0 0 80 30">
    <path d="M14 28a10 10 0 0 1 1-20 15 15 0 0 1 27-3 12 12 0 0 1 19 7 8.500 8.500 0 0 1 3 16z" />
  </svg>
);

/** Today as a flight: the aircraft of your rank, as far on its way as your sets. */
export default function FlightScene({ flight, level, hour }: { flight: Flight; level: number; hour: number }) {
  const p = flight.done / flight.sets;
  const kind = aircraftOf(level);
  const tilt = p > 0 && p < 0.25 ? -9 : p > 0.75 && p < 1 ? 6 : 0;
  const sky = skyOf(hour);
  return (
    <div className={`flight at-${sky}${p === 1 ? ' landed' : ''}`}>
      <div className="fl-text">
        <span className="fl-route">
          <small>Flight {flight.no}</small>
          <b>
            {flight.from.city} <span aria-label="to">→</span> {flight.to.city}
          </b>
        </span>
        <span className="fl-status">
          <b role="status">{status(flight)}</b>
          <small>{AIRCRAFT[kind]}</small>
        </span>
      </div>
      <div className="fl-sky" aria-hidden="true">
        {sky === 'night' ? <span className="fl-stars" /> : <span className="fl-sun" />}
        <Cloud className="c1" />
        <Cloud className="c2" />
        <Cloud className="c3" />
        <svg className="fl-land" viewBox="0 0 100 20" preserveAspectRatio="none">
          <path className="far" d="M0 20V12L10 6l8 5 9-8 11 9 8-4 10 6 12-9 9 6 8-4 15 8v9z" />
          <path className="near" d="M0 20v-5c20-3 34 1 50 0s30-3 50 0v5z" />
        </svg>
        <div className="fl-way">
          <svg className="fl-line" viewBox="0 0 100 100" preserveAspectRatio="none">
            <path d={ROUTE} />
          </svg>
          {Array.from({ length: flight.sets - 1 }, (_, i) => (i + 1) / flight.sets).map((x) => (
            <i key={x} className={`fl-dot${x <= p ? ' past' : ''}`} style={{ left: `${left(x)}%`, top: `${top(x)}%` }} />
          ))}
          <span className="fl-port" style={{ left: `${left(0)}%` }}>
            {flight.from.code}
          </span>
          <span className="fl-port" style={{ left: `${left(1)}%` }}>
            {flight.to.code}
          </span>
          <span className="fl-plane" style={{ left: `${left(p)}%`, top: `${top(p)}%`, rotate: `${tilt}deg` }}>
            <Aircraft kind={kind} />
          </span>
        </div>
      </div>
    </div>
  );
}
