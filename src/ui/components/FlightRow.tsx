import type { Airport, Flight } from '../../engine/flights';

/** The aircraft from above, nose to the right, in a box of 24 × 24. */
export const PLANE =
  'M22 12c0 .8-1.200 1.400-2.800 1.400h-4.700L9.500 21H7.600l2.300-7.600H5.600l-1.900 2.400H2.200l1-3.800-1-3.800h1.500l1.900 2.400h4.300L7.600 3h1.900l5 7.600h4.700c1.600 0 2.800.6 2.800 1.400z';

function status({ done, sets }: Flight): string {
  const left = sets - done;
  if (!left) return 'Landed';
  if (!done) return `${sets} ${sets === 1 ? 'set' : 'sets'} to fly`;
  return left === 1 ? 'One set to land' : `${left} sets to land`;
}

const Port = ({ port }: { port: Airport }) => (
  <span className="fl-port">
    <b>{port.code}</b>
    <small>{port.city}</small>
  </span>
);

/** Today as a flight, in one quiet line: from, how far your sets have taken you, to. A tap opens the map. */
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
      <Port port={flight.from} />
      <span className="fl-mid">
        <span className="fl-way" style={{ ['--p' as string]: `${p * 100}%` }} aria-hidden="true">
          <i className="fl-flown" />
          {Array.from({ length: flight.sets - 1 }, (_, i) => (i + 1) / flight.sets).map((x) => (
            <i key={x} className={`fl-dot${x <= p ? ' past' : ''}`} style={{ left: `${x * 100}%` }} />
          ))}
          <svg className="fl-plane" viewBox="0 0 24 24">
            <path d={PLANE} />
          </svg>
        </span>
        <small>{status(flight)}</small>
      </span>
      <Port port={flight.to} />
    </button>
  );
}
