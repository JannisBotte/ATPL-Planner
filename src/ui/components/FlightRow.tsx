import type { Airport, Flight } from '../../engine/flights';

/** The aircraft from above, nose to the right, in a box of 24 × 24. */
export const PLANE =
  'M22 12c0 .8-1.200 1.400-2.800 1.400h-4.700L9.500 21H7.600l2.300-7.600H5.600l-1.900 2.400H2.200l1-3.800-1-3.800h1.500l1.900 2.400h4.300L7.600 3h1.900l5 7.600h4.700c1.600 0 2.800.6 2.800 1.400z';

function status({ done, sets, stops }: Flight): string {
  const left = sets - done;
  if (!left) return sets === 1 ? 'Landed' : `Landed, ${sets} flights today`;
  return `Next ${stops[done + 1].city} · ${left} ${left === 1 ? 'flight' : 'flights'} to go`;
}

const Port = ({ port }: { port: Airport }) => (
  <span className="fl-port">
    <b>{port.code}</b>
    <small>{port.city}</small>
  </span>
);

/** Today's flights in one quiet line, one per set: where you start, the stops, where the day ends. A tap opens the map. */
export default function FlightRow({ flight, open, onToggle }: { flight: Flight; open: boolean; onToggle: () => void }) {
  const p = flight.done / flight.sets;
  return (
    <button
      type="button"
      className={`flight${p === 1 ? ' landed' : ''}`}
      aria-expanded={open}
      title={open ? 'Close the flight map' : 'Open the flight map'}
      onClick={onToggle}
    >
      <Port port={flight.stops[0]} />
      <span className="fl-mid">
        <span className="fl-way" style={{ ['--p' as string]: `${p * 100}%` }} aria-hidden="true">
          <i className="fl-flown" />
          {flight.stops.slice(1, -1).map((a, i) => {
            const x = (i + 1) / flight.sets;
            return (
              <i key={i} className={`fl-dot${x <= p ? ' past' : ''}`} style={{ left: `${x * 100}%` }}>
                {flight.sets < 9 && <span>{a.code}</span>}
              </i>
            );
          })}
          <svg className="fl-plane" viewBox="0 0 24 24">
            <path d={PLANE} />
          </svg>
        </span>
        <small className="fl-say">{status(flight)}</small>
      </span>
      <Port port={flight.stops[flight.sets]} />
    </button>
  );
}
