import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { SUBJECT } from '../../domain/syllabus';
import type { DayPlan, ISODate, ResultLog } from '../../domain/types';
import { aircraftOf, flightHours } from '../../engine/fleet';
import { distance } from '../../engine/flightMap';
import type { Airport } from '../../engine/flights';
import { journey, type Journey } from '../../engine/journey';
import { gainOf } from '../../engine/licence';
import { badges, currentRun, longestRun, nextGoals, rankOf, studyChain } from '../../engine/momentum';
import { sunHeight } from '../../engine/globe';
import { doneIds } from '../../engine/setDone';
import { useStore } from '../../store/useStore';
import { usePlanner } from '../hooks';
import Icon from './Icon';
import { useFreshBadges } from './NewBadges';
import { PLANE } from './plane';

/** Comes after the page: the sets are there first. */
const FlightScene = lazy(() => import('./FlightScene'));

const n = (x: number) => x.toLocaleString('en-GB');
export const days = (x: number) => `${x} ${x === 1 ? 'day' : 'days'}`;

/** The journey to the next exam as of now, or null when switched off or before the first result. */
function useJourney(plan: DayPlan, date: ISODate): Journey | null {
  const s = usePlanner();
  const on = s.settings.motivation?.game !== false && s.logs.length > 0;
  return useMemo(() => (on ? journey(s, date, plan) : null), [s, date, on, plan]);
}

/** Everything about keeping going: journey, rank, run and badges; null when switched off or before the first result. */
export function useMomentum(plan: DayPlan, date: ISODate) {
  const s = usePlanner();
  const way = useJourney(plan, date);
  return useMemo(() => {
    if (!way) return null;
    const done = doneIds(s.logs, date, plan.tasks);
    return {
      way,
      rank: rankOf(s),
      weeks: studyChain(s, date, 4),
      run: currentRun(s, date),
      best: longestRun(s, date),
      all: badges(s, date),
      goals: nextGoals(s, date),
      /** Questions still to come in today's sets. */
      ahead: plan.tasks.filter((t) => t.mode !== 'preview' && !done.has(t.id)).reduce((a, t) => a + t.questions, 0),
    };
  }, [s, date, way, plan]);
}

/** Said for a moment when a result of today comes in: what it changed for its subject, and where the flight is now. */
export function SetGain({ plan, date }: { plan: DayPlan; date: ISODate }) {
  const s = usePlanner();
  const way = useJourney(plan, date);
  const before = useRef(s.logs);
  const [gain, setGain] = useState<{ log: ResultLog; questions: number } | null>(null);
  useEffect(() => {
    const was = new Set(before.current.map((l) => l.id));
    before.current = s.logs;
    const fresh = s.logs.filter((l) => !was.has(l.id) && l.date === date && l.mode !== 'preview' && l.questions > 0);
    // many at once is an import or another device, not a set just done
    if (!fresh.length || fresh.length > 4) return;
    const log = fresh.reduce((a, b) => (b.questions > a.questions ? b : a));
    setGain({ log, questions: fresh.reduce((a, l) => a + l.questions, 0) });
  }, [s.logs, date]);
  useEffect(() => {
    if (!gain) return;
    const id = setTimeout(() => setGain(null), 6000);
    return () => clearTimeout(id);
  }, [gain]);
  const what = useMemo(() => (gain && s.logs.includes(gain.log) ? gainOf(s, gain.log) : null), [s, gain]);
  if (!way) return null;
  const f = way.today;
  const name = what && SUBJECT[what.code].short;
  const [a, b] = [what?.before, what?.after].map((x) => (x == null ? null : Math.round(x)));
  return (
    <div className="mo-gain-wrap" role="status">
      {gain && (
        <p className="mo-gain" onClick={() => setGain(null)}>
          <Icon name={what?.ready ? 'wings' : 'plane'} />
          <span>
            <b>
              {what?.ready ? (
                `${name} is exam-ready`
              ) : a != null && b != null && b > a ? (
                <>
                  {name} {a} → {b} %
                </>
              ) : (
                `+${n(gain.questions)} ${name ? `${name} ` : ''}questions`
              )}
            </b>
            {f && (
              <span>
                {f.landed
                  ? `Landed in ${f.leg.to.city}`
                  : f.first?.landed && !f.done
                    ? `Landed in ${f.first.leg.to.city}`
                    : `${n(toGo(f.leg, f.share))} NM to ${f.leg.to.city}`}
              </span>
            )}
          </span>
        </p>
      )}
    </div>
  );
}
const toGo = (leg: Parameters<typeof distance>[0], share: number) => Math.round(distance(leg) * (1 - share));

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
 * Beside the sets on Today: the flight of this study day, with its aircraft under the sky as it is there now, and how
 * far the sets done have brought it. Before the first set you may fly somewhere else. The rest (globe, rank, badges)
 * is on the Logbook page it opens.
 */
export default function FlightCard({ plan, date }: { plan: DayPlan; date: ISODate }) {
  const way = useJourney(plan, date);
  const { fresh } = useFreshBadges();
  const add = useStore((x) => x.addToLogbook);
  const f = way?.today;
  const landing = f?.first && !f.first.landed ? f.first : null;
  const leg = landing?.leg ?? f?.leg;
  const share = landing?.share ?? f?.share ?? 0;
  const sky = useSky(share < 0.5 ? leg?.from : leg?.to);
  if (!way) return null;
  const type = leg && aircraftOf(leg);
  const news = fresh.find((b) => b.kind === 'rank') ?? fresh[0];
  const { trip } = way;
  const sets = (x: number) => (x === 1 ? 'One set' : `${x} sets`);
  return (
    <div className="card fly">
      <Link to="/logbook" aria-label="Your logbook">
        {leg && type && (
          <span className={`fly-sky ${sky}`}>
            <span aria-hidden="true">
              <Suspense fallback={null}>
                <FlightScene key={`${leg.from.code}${leg.to.code}`} type={type} sky={sky} />
              </Suspense>
            </span>
            <span className="fly-type">{type.name}</span>
            {trip && (
              <span className="fly-trip">
                Day {trip.day} of {trip.of} to {trip.exam}
              </span>
            )}
          </span>
        )}
        <span className="fly-text">
          {leg ? (
            <>
              <span className="fly-leg">
                <span>
                  <b>{leg.from.code}</b>
                  <small>{leg.from.city}</small>
                </span>
                <small className="fly-far">
                  {n(Math.round(distance(leg)))} NM, {hoursText(flightHours(leg))}
                </small>
                <span>
                  <b>{leg.to.code}</b>
                  <small>{leg.to.city}</small>
                </span>
              </span>
              <span className="fly-way" style={{ ['--k' as string]: share }} aria-hidden="true">
                <i />
                <svg viewBox="0 0 24 24">
                  <path d={PLANE} />
                </svg>
              </span>
            </>
          ) : (
            <b>Your logbook</b>
          )}
          <small>
            {!f
              ? trip
                ? `Day off. ${trip.exam[0].toUpperCase()}${trip.exam.slice(1)} in ${trip.of - trip.day + 1} study days.`
                : 'No flight today'
              : landing
                ? `Still in the air: your first set lands it${f.own ? `, then on to ${f.leg.to.city}` : ''}`
                : f.landed
                  ? `Landed. ${way.toLong ? `${way.toLong} more ${way.toLong === 1 ? 'landing earns' : 'landings earn'} a long-haul flight` : 'Next time you may fly long-haul'}`
                  : f.done
                    ? `${n(toGo(f.leg, f.share))} NM to go: ${sets(f.sets - f.done).toLowerCase()}`
                    : `${sets(f.sets)} ${f.sets === 1 ? 'flies' : 'fly'} you there${f.tail ? ', with a tailwind from your extra set' : ''}`}
          </small>
          {news && (
            <small>
              <b className="fly-new">
                {news.kind === 'rank' ? 'New rank' : 'New badge'}: {news.title}
              </b>
            </small>
          )}
        </span>
      </Link>
      {f && f.options.length > 1 && !landing && (
        <div className="fly-other" role="group" aria-label="Fly somewhere else today">
          <small>Or to</small>
          {f.options
            .filter((a: Airport) => a !== f.leg.to)
            .map((a) => (
              <button key={a.code} type="button" onClick={() => add({ flights: { [date]: a.code } })}>
                {a.city}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
