import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { fmtDate } from '../../domain/dates';
import type { DayPlan, ISODate } from '../../domain/types';
import { RANKS, type Badge, type BadgeKind, type ChainDay, type Goal, type Rank } from '../../engine/momentum';
import { useStore } from '../../store/useStore';
import { usePlanner } from '../hooks';
import Epaulette from './Epaulette';
import { days, useMomentum } from './FlightCard';
import FlightMap from './FlightMap';
import Licence from './Licence';
import Icon, { type IconName } from './Icon';

const Globe = lazy(() => import('./Globe'));

const n = (x: number) => x.toLocaleString('en-GB');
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

/** The Logbook page's content: today's flights on the map, the rank and the way to the next, the last weeks, badges. */
export default function MomentumDetails({ plan, date }: { plan: DayPlan; date: ISODate }) {
  const s = usePlanner();
  const setMotivation = useStore((x) => x.setMotivation);
  const [view, setView] = useState<'globe' | 'europe' | 'world'>('globe');
  const data = useMomentum(plan, date);
  if (!data)
    return (
      <p className="card">
        {s.settings.motivation?.game === false ? (
          <>
            Flights, rank and badges are switched off. Turn them on under <Link to="/settings#set-motivation">Settings</Link>.
          </>
        ) : (
          'Your first set done is your first flight. It shows here.'
        )}
      </p>
    );
  const { rank, weeks, run, best, all, goals, ahead, flight, legs, wish, free } = data;
  const week = weeks[weeks.length - 1];
  const today = week.find((d) => d.date === date);
  const pct = rank.progress * 100;
  const span = rank.next ? rank.next.at - RANKS[rank.level - 1].at : 1;
  const aheadPct = Math.min(100 - pct, (ahead / span) * 100);
  const promoted = !!rank.next && ahead >= rank.next.left;
  return (
    <div className="logbook">
      {(flight || legs.length > 0) && (
        <section className="card net">
          <div className="mo-head">
            <h2>Your network</h2>
            <div className="seg fm-seg" role="group" aria-label="View">
              {(['globe', 'europe', 'world'] as const).map((v) => (
                <button key={v} type="button" className={view === v ? 'on' : ''} aria-pressed={view === v} onClick={() => setView(v)}>
                  {v === 'globe' ? 'Globe' : v === 'europe' ? 'Europe' : 'World'}
                </button>
              ))}
            </div>
          </div>
          {view !== 'globe' ? (
            <FlightMap legs={legs} today={flight} part={view} />
          ) : (
            <Suspense fallback={<div className="globe-soon" aria-hidden="true" />}>
              <Globe
                legs={legs}
                days={data.days}
                today={flight}
                wish={wish}
                free={free}
                onChoose={(to) =>
                  setMotivation({
                    requests: [...(s.settings.motivation?.requests ?? []), { to: to.code, at: legs.length, full: data.full }],
                  })
                }
              />
            </Suspense>
          )}
        </section>
      )}
      <section className="mo-strip" aria-label="Your rank">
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
      </section>
      <Licence />
      <div className="mo-two">
        <section className="card">
          <div className="mo-head">
            <h2>Last 4 weeks</h2>
            {best > 1 && <span className="sm mut">longest run {days(best)}</span>}
          </div>
          <Logbook weeks={weeks} />
          <p className="mo-key sm mut">
            <i className="s1" />
            <i className="s2" />
            <i className="s3" />
            <i className="s4" /> more questions
            <i className="rest" /> rest day
          </p>
        </section>
        <section className="card">
          <div className="mo-head">
            <h2>Badges</h2>
            <span className="sm mut">{all.length} earned</span>
          </div>
          <Goals goals={goals} />
          {all.length > 0 && <Earned all={all} />}
        </section>
      </div>
      <details className="card climb">
        <summary>
          <h2>All ranks</h2>
          <span className="sm mut">{n(rank.questions)} questions answered</span>
        </summary>
        <Ladder rank={rank} />
      </details>
    </div>
  );
}
