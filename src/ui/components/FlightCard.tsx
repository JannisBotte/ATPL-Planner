import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { DayPlan, ISODate } from '../../domain/types';
import { aircraftOf } from '../../engine/fleet';
import { blockHours, distance } from '../../engine/flightMap';
import { flightDays, flightOf, flightsTo, legsFlown, mayChoose, type Airport } from '../../engine/flights';
import { badges, currentRun, fullDays, longestRun, nextGoals, rankOf, studyChain, type Rank } from '../../engine/momentum';
import { sunHeight } from '../../engine/globe';
import { countryOf } from '../../engine/passport';
import { doneIds } from '../../engine/setDone';
import { usePlanner } from '../hooks';
import Epaulette from './Epaulette';
import { useFreshBadges } from './NewBadges';

/** Comes after the page: the sets are there first. */
const FlightScene = lazy(() => import('./FlightScene'));

const n = (x: number) => x.toLocaleString('en-GB');
export const days = (x: number) => `${x} ${x === 1 ? 'day' : 'days'}`;

/** Everything about keeping going: rank, run, badges and flights; null when switched off or before the first result. */
export function useMomentum(plan: DayPlan, date: ISODate) {
  const s = usePlanner();
  const on = s.settings.motivation?.game !== false;
  return useMemo(() => {
    if (!on || !s.logs.length) return null;
    const done = doneIds(s.logs, date, plan.tasks);
    const weeks = studyChain(s, date, 4);
    const legs = legsFlown(s, date);
    const full = fullDays(s, date);
    const last = legs.at(-1);
    const country = last && countryOf(last.to);
    return {
      rank: rankOf(s),
      weeks,
      run: currentRun(s, date),
      best: longestRun(s, date),
      all: badges(s, date),
      goals: nextGoals(s, date),
      flight: flightOf(s, plan),
      legs,
      days: flightDays(s, date),
      full,
      wish: flightsTo(s, legs.length),
      free: mayChoose(s, full, legs.length),
      // the country of the last landing, if it was the first one there
      stamp: country && !legs.slice(0, -1).some((l) => countryOf(l.to) === country) ? country.name : null,
      ahead: plan.tasks.filter((t) => t.mode !== 'preview' && !done.has(t.id)).reduce((a, t) => a + t.questions, 0),
    };
  }, [s, date, on, plan]);
}
/** Said for a moment when a result of today comes in: what it added and what is left to the next rank. */
function Gain({ today, rank, run, stamp }: { today: number; rank: Rank; run: number; stamp: string | null }) {
  const before = useRef(today);
  const [gain, setGain] = useState<{ q: number; first: boolean } | null>(null);
  useEffect(() => {
    const was = before.current;
    before.current = today;
    if (today > was) setGain({ q: today - was, first: was === 0 });
  }, [today]);
  useEffect(() => {
    if (!gain) return;
    const id = setTimeout(() => setGain(null), 5000);
    return () => clearTimeout(id);
  }, [gain]);
  return (
    <div className="mo-gain-wrap" role="status">
      {gain && (
        <p className="mo-gain" onClick={() => setGain(null)}>
          <Epaulette level={rank.level} />
          <span>
            <b>+{n(gain.q)} questions</b>
            <span>
              {stamp
                ? `New stamp in your passport: ${stamp}`
                : gain.first && run > 1
                  ? `${days(run)} in a row`
                  : rank.next
                    ? `${n(rank.next.left)} to ${rank.next.name}`
                    : 'Well flown, Captain'}
            </span>
          </span>
        </p>
      )}
    </div>
  );
}

const hoursText = (h: number) => `${Math.floor(h)} h ${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;

/** Day, low sun or night over an airport now. */
function useSky(port: Airport | undefined) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 10 * 60_000);
    return () => clearInterval(id);
  }, []);
  const high = port ? sunHeight(port, now) : 90;
  return high > 9 ? 'day' : high > -7 ? 'low' : 'night';
}

/**
 * Keeping going, beside the sets on Today: the flight your next set flies, with the aircraft it flies on, under the sky
 * as it is there now. The rest (map, globe, rank, badges) is on the Logbook page it opens.
 */
export default function FlightCard({ plan, date }: { plan: DayPlan; date: ISODate }) {
  const data = useMomentum(plan, date);
  const { fresh } = useFreshBadges();
  const flight = data?.flight ?? null;
  const landed = !!flight && flight.done === flight.sets;
  // the leg your next set flies; once the day is done, the one that brought you there
  const at = flight ? Math.min(flight.done, flight.sets - 1) : 0;
  const leg = flight ? { from: flight.stops[at], to: flight.stops[at + 1] } : null;
  const sky = useSky(landed ? leg?.to : leg?.from);
  if (!data) return null;
  const { rank, free } = data;
  const choose = free && landed;
  const type = leg && aircraftOf(leg);
  const news = fresh.find((b) => b.kind === 'rank') ?? fresh[0];
  return (
    <Link className={`card fly${choose ? ' choose' : ''}`} to={choose ? '/logbook?globe=1' : '/logbook'} aria-label="Your logbook">
      {leg && type && (
        <span className={`fly-sky ${sky}`} aria-hidden="true">
          <Suspense fallback={null}>
            <FlightScene key={`${leg.from.code}${leg.to.code}`} type={type} sky={sky} />
          </Suspense>
          <span className="fly-type">{type.name}</span>
        </span>
      )}
      <span className="fly-text">
        {leg ? (
          <span className="fly-leg">
            <span>
              <b>{leg.from.code}</b>
              <small>{leg.from.city}</small>
            </span>
            <small className="fly-far">
              {Math.round(distance(leg)).toLocaleString('en-GB')} NM
              <i />
              {hoursText(blockHours(leg))}
            </small>
            <span>
              <b>{leg.to.code}</b>
              <small>{leg.to.city}</small>
            </span>
          </span>
        ) : (
          <b>Your logbook</b>
        )}
        <span className="fly-foot">
          <small>
            {news ? (
              <b className="fly-new">
                {news.kind === 'rank' ? 'New rank' : 'New badge'}: {news.title}
              </b>
            ) : choose ? (
              <b>Choose where you fly next</b>
            ) : landed ? (
              `Landed. ${flight.sets === 1 ? 'Well flown' : `${flight.sets} flights today`}`
            ) : flight ? (
              `Your ${flight.done ? 'next' : 'first'} set flies you there`
            ) : (
              rank.name
            )}
          </small>
          {flight && flight.sets > 1 && flight.sets < 13 && (
            <span className="fly-dots" aria-hidden="true">
              {flight.stops.slice(1).map((_, i) => (
                <i key={i} className={i < flight.done ? 'done' : i === flight.done ? 'next' : ''} />
              ))}
            </span>
          )}
        </span>
      </span>
    </Link>
  );
}

/** The gain of a set just done, over the page wherever the card stands. */
export function SetGain({ plan, date }: { plan: DayPlan; date: ISODate }) {
  const data = useMomentum(plan, date);
  if (!data) return null;
  const today = data.weeks[data.weeks.length - 1].find((d) => d.date === date);
  return <Gain today={today?.questions ?? 0} rank={data.rank} run={data.run} stamp={data.stamp} />;
}
