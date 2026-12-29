import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { fmtDate } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import type { DayPlan, ISODate, ResultLog } from '../../domain/types';
import { phaseOf } from '../../engine/phases';
import { aircraftOf, flightHours } from '../../engine/fleet';
import { distance } from '../../engine/flightMap';
import type { Airport } from '../../engine/flights';
import type { Journey } from '../../engine/journey';
import { madeReady } from '../../engine/licence';
import { missionOf, type Mission } from '../../engine/mission';
import { badges, goldDay, JOKER_EVERY, nextGoals, RANKS, rankOf, runOf, studyChain } from '../../engine/momentum';
import { sunHeight } from '../../engine/globe';
import { doneIds } from '../../engine/setDone';
import { useStore } from '../../store/useStore';
import { cachedJourney, usePlanner } from '../hooks';
import Epaulette from './Epaulette';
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
  return useMemo(() => (on ? cachedJourney(s, date, plan) : null), [s, date, on, plan]);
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
      run: runOf(s, date),
      all: badges(s, date),
      goals: nextGoals(s, date),
      /** Questions still to come in today's sets. */
      ahead: plan.tasks.filter((t) => t.mode !== 'preview' && !done.has(t.id)).reduce((a, t) => a + t.questions, 0),
    };
  }, [s, date, way, plan]);
}

/** Said for a moment when a result of today comes in: what it added, and where the flight is now. */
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
  const said = useMemo(() => {
    if (!gain || !s.logs.includes(gain.log)) return null;
    const rank = rankOf(s);
    if (rank.questions - gain.questions < RANKS[rank.level - 1].at) return `New rank: ${rank.name}`;
    if (madeReady(s, gain.log)) return `${SUBJECT[gain.log.subject].short} is exam-ready`;
    const old = { ...s, logs: s.logs.filter((l) => l !== gain.log) };
    if (missionOf(s, date)?.done && !missionOf(old, date)?.done) return 'Mission done';
    const [now, was] = [runOf(s, date), runOf(old, date)];
    if (now.jokers > was.jokers) return `${now.now} days in a row: a joker for you`;
    return goldDay(s, date) && !goldDay(old, date) ? 'A golden day: every set done' : null;
  }, [s, gain, date]);
  if (!way) return null;
  const f = way.today;
  return (
    <div className="mo-gain-wrap" role="status">
      {gain && (
        <p className="mo-gain" onClick={() => setGain(null)}>
          <Icon name={said ? 'wings' : 'plane'} />
          <span>
            <b>{said ?? `+${n(gain.questions)} questions`}</b>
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
 * far the sets done have brought it, and the way to the next rank. Before the first set you may fly somewhere else.
 * The rest (globe, licence, badges) is on the Logbook page it opens.
 */
export default function FlightCard({ plan, date }: { plan: DayPlan; date: ISODate }) {
  const s = usePlanner();
  const { rank, week, run, mission } = useMemo(
    () => ({ rank: rankOf(s), week: studyChain(s, date, 1)[0], run: runOf(s, date), mission: missionOf(s, date) }),
    [s, date],
  );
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
                  <span>{n(Math.round(distance(leg)))} NM,</span> <span>{hoursText(flightHours(leg))}</span>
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
                  ? 'Landed, well flown.'
                  : f.done
                    ? `${n(toGo(f.leg, f.share))} NM to go: ${sets(f.sets - f.done).toLowerCase()}`
                    : `${sets(f.sets)} ${f.sets === 1 ? 'flies' : 'fly'} you there`}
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
      <Link className="fly-run" to="/logbook" aria-label="Your days in a row">
        <span className="fly-days" aria-hidden="true">
          {week.map((d) => (
            <span key={d.date} className={`${d.kind}${d.gold ? ' gold' : ''}${d.date === date ? ' today' : ''}`}>
              {fmtDate(d.date, { weekday: 'narrow' })}
              <i>{(d.kind === 'study' || d.kind === 'saved') && <Icon name={d.kind === 'saved' ? 'refresh' : 'check'} />}</i>
            </span>
          ))}
        </span>
        <span className="fly-line">
          <b>{run.now ? `${days(run.now)} in a row` : 'One set starts a new run'}</b>
          <small>
            {run.jokers
              ? `${run.jokers} ${run.jokers === 1 ? 'joker' : 'jokers'}`
              : `joker in ${days(JOKER_EVERY - (run.now % JOKER_EVERY))}`}
          </small>
        </span>
      </Link>
      <Link className="fly-rank" to="/logbook" aria-label={`Your rank: ${rank.name}`}>
        <Epaulette level={rank.level} />
        <Goal
          name={rank.name}
          left={rank.next ? `${n(rank.next.left)} questions to ${rank.next.name}` : 'The top of the ladder'}
          share={rank.progress}
        />
      </Link>
      {mission && phaseOf(date, s).phase !== 'after' && <MissionLine m={mission} joker={!!mission.on && run.earned.has(mission.on)} />}
    </div>
  );
}

/** A name, what is left and a bar: the same for the rank and the mission. */
function Goal({ name, left, share }: { name: string; left: string; share: number }) {
  return (
    <span className="fly-goal">
      <b>{name}</b>
      <small>{left}</small>
      <i aria-hidden="true">
        <i style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }} />
      </i>
    </span>
  );
}

/** The one mission of this week. */
function MissionLine({ m, joker }: { m: Mission; joker: boolean }) {
  const score = m.kind === 'score';
  return (
    <Link className={`fly-rank fly-mission${m.done ? ' done' : ''}`} to={score ? `/subjects?open=${m.code}` : '/logbook'}>
      <span className="fly-mark" aria-hidden="true">
        <Icon name={m.done ? 'check' : 'progress'} />
      </span>
      <Goal
        name={score ? `Mission: ${SUBJECT[m.code].short} to ${m.to} %` : `Mission: ${m.to} golden ${m.to === 1 ? 'day' : 'days'}`}
        left={
          m.done
            ? joker
              ? 'Done: a joker for you'
              : 'Done, well flown'
            : `${score ? `${m.now} % now` : `${m.now} of ${m.to} this week`}, brings a joker`
        }
        share={m.done ? 1 : (m.now - m.from) / (m.to - m.from)}
      />
    </Link>
  );
}
