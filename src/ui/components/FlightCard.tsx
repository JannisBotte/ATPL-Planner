import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { DayPlan, ISODate } from '../../domain/types';
import { flightDays, flightOf, flightsTo, legsFlown, mayChoose } from '../../engine/flights';
import { badges, currentRun, fullDays, longestRun, nextGoals, rankOf, studyChain, type Rank } from '../../engine/momentum';
import { countryOf } from '../../engine/passport';
import { doneIds } from '../../engine/setDone';
import { usePlanner } from '../hooks';
import Epaulette from './Epaulette';
import { PLANE } from './FlightRow';
import Icon from './Icon';
import { useFreshBadges } from './NewBadges';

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

/**
 * Keeping going, in one quiet card beside the sets on Today: the day's next flight, the run of days, and what is new.
 * The rest (map, globe, rank, badges) is on the Logbook page it opens.
 */
export default function FlightCard({ plan, date }: { plan: DayPlan; date: ISODate }) {
  const data = useMomentum(plan, date);
  const { fresh } = useFreshBadges();
  if (!data) return null;
  const { rank, run, flight, free } = data;
  const landed = !!flight && flight.done === flight.sets;
  const choose = free && landed;
  const p = flight ? flight.done / flight.sets : 0;
  return (
    <Link className={`card fly${choose ? ' choose' : ''}`} to={choose ? '/logbook?globe=1' : '/logbook'} aria-label="Your logbook">
      <span className="fly-top">
        <b>
          {choose
            ? 'Choose where you fly next'
            : !flight
              ? 'Your logbook'
              : landed
                ? `Landed in ${flight.stops[flight.sets].city}`
                : `${flight.stops[flight.done].city} to ${flight.stops[flight.done + 1].city}`}
        </b>
        <Icon name="right" />
      </span>
      {flight && (
        <span className={`fl-way${landed ? ' landed' : ''}`} style={{ ['--p' as string]: `${p * 100}%` }} aria-hidden="true">
          <i className="fl-flown" />
          <svg className="fl-plane" viewBox="0 0 24 24">
            <path d={PLANE} />
          </svg>
        </span>
      )}
      <small>
        {fresh.length > 0 ? (
          <b className="fly-new">
            {fresh.some((b) => b.kind === 'rank') ? 'New rank' : 'New badge'}: {(fresh.find((b) => b.kind === 'rank') ?? fresh[0]).title}
          </b>
        ) : (
          rank.name
        )}
        {run > 1 && ` · ${days(run)} in a row`}
      </small>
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
