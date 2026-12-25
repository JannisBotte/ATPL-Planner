import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { fmtDate } from '../../domain/dates';
import type { DayPlan, ISODate } from '../../domain/types';
import {
  badges,
  currentRun,
  fullDays,
  longestRun,
  nextGoals,
  rankOf,
  RANKS,
  studyChain,
  type Badge,
  type BadgeKind,
  type ChainDay,
  type Goal,
  type Rank,
} from '../../engine/momentum';
import { flightDays, flightOf, flightsTo, legsFlown, mayChoose } from '../../engine/flights';
import { doneIds } from '../../engine/setDone';
import { countryOf } from '../../engine/passport';
import { useStore } from '../../store/useStore';
import { usePlanner } from '../hooks';
import Epaulette from './Epaulette';
import FlightMap from './FlightMap';
import FlightRow from './FlightRow';
import Icon, { type IconName } from './Icon';

const Globe = lazy(() => import('./Globe'));

const n = (x: number) => x.toLocaleString('en-GB');
const days = (x: number) => `${x} ${x === 1 ? 'day' : 'days'}`;
const BADGE_ICON: Record<BadgeKind, IconName> = { rank: 'wings', run: 'plane', days: 'calendar', questions: 'today', clean: 'check' };
const SHOWN = 6;

function dayTip(d: ChainDay): string {
  const when = fmtDate(d.date, { weekday: 'short', day: 'numeric', month: 'short' });
  if (d.kind === 'study') return `${when}: ${n(d.questions)} questions`;
  if (d.kind === 'rest') return `${when}: rest day`;
  if (d.kind === 'missed') return `${when}: no practice`;
  if (d.kind === 'open') return `${when}: today, still open`;
  if (d.kind === 'future') return `${when}: ahead`;
  return `${when}: before your plan`;
}

/** Every rank as a climb: reached ones in gold, the way to the next filling up. */
function Ladder({ rank }: { rank: Rank }) {
  const box = useRef<HTMLOListElement>(null);
  // on a phone the climb scrolls sideways: start at your rank
  useEffect(() => {
    const el = box.current;
    const me = el?.querySelector<HTMLElement>('[aria-current]');
    if (el && me) el.scrollLeft = me.offsetLeft - el.offsetLeft - 24;
  }, [rank.level]);
  return (
    <ol className="mo-ladder" ref={box} aria-label="Ranks" tabIndex={0}>
      {RANKS.map((r, i) => {
        const level = i + 1;
        const state = level < rank.level ? 'had' : level === rank.level ? 'now' : level === rank.level + 1 ? 'next' : 'ahead';
        return (
          <li key={r.name} className={state} aria-current={state === 'now' ? 'step' : undefined}>
            <Epaulette level={level} />
            <span className="mo-step" style={{ height: 10 + i * 6 }}>
              {state === 'next' && <i style={{ height: `${Math.max(6, rank.progress * 100)}%` }} />}
            </span>
            <b>{r.name}</b>
            <span className="sm mut">{state === 'now' ? 'You are here' : n(r.at)}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** The last four weeks as a small calendar: the more questions, the stronger the day. */
function Logbook({ weeks }: { weeks: ChainDay[][] }) {
  const strength = (q: number) => (q >= 100 ? 4 : q >= 60 ? 3 : q >= 30 ? 2 : 1);
  return (
    <ol className="mo-cal" aria-label="The last 4 weeks">
      {weeks.flat().map((d) => (
        <li
          key={d.date}
          className={`${d.kind}${d.kind === 'study' ? ` s${strength(d.questions)}` : ''}`}
          data-tip={dayTip(d)}
          tabIndex={0}
          aria-label={dayTip(d)}
        >
          <span aria-hidden="true">{+d.date.slice(8)}</span>
        </li>
      ))}
    </ol>
  );
}

function Goals({ goals }: { goals: Goal[] }) {
  return (
    <ul className="mo-goals">
      {goals.map((g) => (
        <li key={g.title}>
          <span className="mo-ring" style={{ ['--p' as string]: `${Math.round((g.have / g.need) * 100)}%` }} aria-hidden="true">
            <Icon name={BADGE_ICON[g.kind]} />
          </span>
          <span>
            <b>{g.title}</b>
            <span className="sm mut">{g.left}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function Earned({ all }: { all: Badge[] }) {
  const [open, setOpen] = useState(false);
  const list = [...all].reverse();
  return (
    <>
      <ul className="mo-medals">
        {(open ? list : list.slice(0, SHOWN)).map((b) => (
          <li key={b.id} data-tip={b.text}>
            <span className="mo-badge-icon" aria-hidden="true">
              <Icon name={BADGE_ICON[b.kind]} />
            </span>
            <b>{b.title}</b>
            <span className="sm mut">{fmtDate(b.date, { day: 'numeric', month: 'short' })}</span>
          </li>
        ))}
      </ul>
      {!open && list.length > SHOWN && (
        <button type="button" className="link" onClick={() => setOpen(true)}>
          Show all {list.length}
        </button>
      )}
    </>
  );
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
 * Keeping going, near the top of Today: your rank, the way to the next one with what today's sets add, and this
 * week's days. Unfolded: the climb through all ranks, the logbook of four weeks and the badges.
 */
export default function MomentumCard({ plan, date }: { plan: DayPlan; date: ISODate }) {
  const s = usePlanner();
  const setMotivation = useStore((x) => x.setMotivation);
  const [open, setOpen] = useState(false);
  const [globe, setGlobe] = useState(false);
  const on = s.settings.motivation?.game !== false;
  const data = useMemo(() => {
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
  if (!data) return null;
  const { rank, weeks, run, best, all, goals, ahead, flight, legs, wish, free } = data;
  const week = weeks[weeks.length - 1];
  const today = week.find((d) => d.date === date);
  const pct = rank.progress * 100;
  const span = rank.next ? rank.next.at - RANKS[rank.level - 1].at : 1;
  const aheadPct = Math.min(100 - pct, (ahead / span) * 100);
  const promoted = !!rank.next && ahead >= rank.next.left;
  return (
    <section className={`momentum${open ? ' open' : ''}`} aria-label="Momentum">
      {flight && <FlightRow flight={flight} open={open} onToggle={() => setOpen(!open)} />}
      {/* the reward of a full day, right where the last flight lands */}
      {free && !open && flight?.done === flight?.sets && (
        <button type="button" className="fl-choose" onClick={() => setGlobe(true)}>
          <Icon name="globe" />
          <span>
            <b>Full day!</b> Choose where you fly next
          </span>
          <Icon name="chevron" />
        </button>
      )}
      <button type="button" className="mo-strip" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Epaulette level={rank.level} />
        <span className="mo-who">
          <small>
            Rank {rank.level} of {RANKS.length}
          </small>
          <b>{rank.name}</b>
        </span>
        <span className="mo-way">
          <span className="mo-bar" aria-hidden="true">
            <i style={{ width: `${pct}%` }} />
            <i className="ahead" style={{ width: `${aheadPct}%` }} />
          </span>
          <small>
            {rank.next ? (
              <>
                <b>{n(rank.next.left)}</b> questions to {rank.next.name}
                {ahead > 0 && (
                  <span className="mo-plus">{promoted ? ' · today’s sets take you there' : ` · today’s sets add ${n(ahead)}`}</span>
                )}
              </>
            ) : (
              'The top of the ladder. Well flown, Captain.'
            )}
          </small>
        </span>
        <span className="mo-streak">
          <span className="mo-dots" aria-hidden="true">
            {week.map((d) => (
              <span key={d.date} className={`${d.kind}${d.date === date ? ' today' : ''}`}>
                <i>{d.kind === 'study' && <Icon name="check" />}</i>
                {fmtDate(d.date, { weekday: 'narrow' })}
              </span>
            ))}
          </span>
          <small>
            {run > 0 ? (
              <>
                <b>{days(run)}</b> in a row{today?.kind === 'open' && ', a set today keeps it'}
              </>
            ) : (
              <>One set starts a new run{best > 1 && <span className="mo-plus"> · best {days(best)}</span>}</>
            )}
          </small>
        </span>
        <Icon name="chevron" className="icon mo-chev" label={open ? 'Less' : 'More'} />
      </button>
      {open && (
        <div className="mo-more">
          {(flight || legs.length > 0) && <FlightMap legs={legs} today={flight} wish={wish} free={free} onGlobe={() => setGlobe(true)} />}
          <div>
            <div className="mo-head">
              <h2>Your climb</h2>
              <span className="sm mut">{n(rank.questions)} questions answered</span>
            </div>
            <Ladder rank={rank} />
          </div>
          <div className="mo-two">
            <div>
              <div className="mo-head">
                <h2>Logbook</h2>
                <span className="sm mut">last 4 weeks{best > 1 && ` · longest run ${days(best)}`}</span>
              </div>
              <Logbook weeks={weeks} />
              <p className="mo-key sm mut">
                <i className="s1" />
                <i className="s2" />
                <i className="s3" />
                <i className="s4" /> more questions
                <i className="rest" /> rest day
              </p>
            </div>
            <div>
              <div className="mo-head">
                <h2>Badges</h2>
                <span className="sm mut">{all.length} earned</span>
              </div>
              <Goals goals={goals} />
              {all.length > 0 && <Earned all={all} />}
            </div>
          </div>
        </div>
      )}
      <Gain today={today?.questions ?? 0} rank={rank} run={run} stamp={data.stamp} />
      {globe && (
        <Suspense fallback={null}>
          <Globe
            legs={legs}
            days={data.days}
            today={flight}
            wish={wish}
            free={free}
            onClose={() => setGlobe(false)}
            onChoose={(to) =>
              setMotivation({ requests: [...(s.settings.motivation?.requests ?? []), { to: to.code, at: legs.length, full: data.full }] })
            }
          />
        </Suspense>
      )}
    </section>
  );
}
