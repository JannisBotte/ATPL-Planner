import { useMemo } from 'react';
import { fmtDate, today } from '../../domain/dates';
import { badges, currentRun, nextGoals, rankOf, RANKS, studyChain, type ChainDay } from '../../engine/momentum';
import { usePlanner } from '../hooks';
import Icon from './Icon';

const n = (x: number) => x.toLocaleString('en-GB');

/** Gold stripes on the shoulder board, as on an airline uniform: one for the first ranks, four for Captain. */
export const stripesOf = (level: number) => (level >= RANKS.length ? 4 : level >= 9 ? 3 : level >= 6 ? 2 : 1);

function dayTip(d: ChainDay): string {
  const when = fmtDate(d.date, { weekday: 'short', day: 'numeric', month: 'short' });
  if (d.kind === 'study') return `${when}: ${n(d.questions)} questions`;
  if (d.kind === 'rest') return `${when}: rest day`;
  if (d.kind === 'missed') return `${when}: no practice`;
  if (d.kind === 'open') return `${when}: today, still open`;
  return `${when}: before your plan`;
}

/** The rank's shoulder board: navy, a gold button and its stripes. */
function Epaulette({ level }: { level: number }) {
  const stripes = stripesOf(level);
  return (
    <svg className="mo-epaulette" viewBox="0 0 44 72" aria-hidden="true">
      <path className="board" d="M6 14 L22 3 L38 14 V66 a3 3 0 0 1-3 3 H9 a3 3 0 0 1-3-3 Z" />
      <circle className="gold" cx="22" cy="14" r="3.2" />
      {Array.from({ length: stripes }, (_, i) => (
        <rect key={i} className="gold" x="9" y={60 - i * 7} width="26" height="4" rx="0.6" />
      ))}
    </svg>
  );
}

/**
 * The logbook: the last four weeks as a flight route. Every day with practice is a waypoint on one line; rest days
 * keep the line going, a day without practice breaks it. Today is the aircraft at the end.
 */
function Logbook({ days }: { days: ChainDay[] }) {
  const broken = (d: ChainDay) => d.kind === 'missed';
  return (
    <ol className="mo-log" aria-label={`The last ${days.length} days`}>
      {days.map((d, i) => {
        const nx = days[i + 1];
        const link = !nx || nx.kind === 'future' ? 'none' : broken(d) || broken(nx) ? 'broken' : d.kind === 'before' ? 'faint' : 'ok';
        const monday = new Date(d.date + 'T12:00:00').getDay() === 1;
        return (
          <li key={d.date} className={`mo-wp ${d.kind} link-${link}`} data-tip={dayTip(d)} tabIndex={0} aria-label={dayTip(d)}>
            <span className="mo-mark" aria-hidden="true">
              {d.kind === 'open' ? <Icon name="plane" /> : d.kind === 'missed' ? '×' : null}
            </span>
            {monday && <span className="mo-tick">{fmtDate(d.date, { day: 'numeric', month: 'short' })}</span>}
          </li>
        );
      })}
    </ol>
  );
}

/** Keeping going: your rank on the way to the captain's seat, the logbook of study days and the badges you reached. */
export default function MomentumCard() {
  const s = usePlanner();
  const t = today();
  const on = s.settings.motivation?.game !== false;
  const data = useMemo(() => {
    if (!on || !s.logs.length) return null;
    const days = studyChain(s, t, 4)
      .flat()
      .filter((d) => d.date <= t);
    return { rank: rankOf(s), days: days.slice(-28), run: currentRun(s, t), all: badges(s, t), goals: nextGoals(s, t) };
  }, [s, t, on]);
  if (!data) return null;
  const { rank, days, run, all, goals } = data;
  const flown = days.filter((d) => d.kind === 'study').length;
  const pct = Math.round(rank.progress * 100);
  const latest = all.at(-1);
  return (
    <section className="card momentum" aria-label="Momentum">
      <div className="shd">
        <h2>Momentum</h2>
        {run >= 2 && (
          <span className="mo-run" data-tip="Days in a row with practice; rest days don’t break it">
            <Icon name="check" />
            {run} days in a row
          </span>
        )}
      </div>

      <div className="mo-top">
        <div className="mo-rank">
          <Epaulette level={rank.level} />
          <div className="mo-rank-text">
            <span className="mo-label">
              Rank {rank.level} of {RANKS.length}
            </span>
            <b>{rank.name}</b>
            <span className="sm mut">{n(rank.questions)} questions answered</span>
          </div>
        </div>

        {rank.next ? (
          <div
            className="mo-route"
            role="progressbar"
            aria-label={`Way to ${rank.next.name}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
          >
            <span className="mo-icao">{rank.name}</span>
            <div className="mo-track">
              <i style={{ width: `${pct}%` }} />
              <span className="mo-plane" style={{ left: `${pct}%` }} aria-hidden="true">
                <Icon name="plane" />
              </span>
            </div>
            <span className="mo-icao to">{rank.next.name}</span>
            <span className="mo-eta sm mut">{n(rank.next.left)} questions to go</span>
          </div>
        ) : (
          <p className="sm mut">The top of the ladder. Well flown, Captain.</p>
        )}
      </div>

      <div className="mo-logbook">
        <div className="mo-log-head">
          <span className="mo-label">Logbook · last 4 weeks</span>
          <span className="sm mut">
            <b>{flown}</b> of {days.length} days with practice
          </span>
        </div>
        <Logbook days={days} />
        <p className="mo-legend sm mut">
          <span className="nw">
            <span className="mo-key study" /> practice
          </span>
          <span className="nw">
            <span className="mo-key rest" /> rest day
          </span>
          <span className="nw">
            <span className="mo-key missed">×</span> missed: it breaks the line
          </span>
        </p>
      </div>

      {(all.length > 0 || goals.length > 0) && (
        <details className="mo-badges">
          <summary>
            <span className="sm">
              <b>Badges</b>
              {latest ? (
                <>
                  {' '}
                  · {all.length} earned, latest <span className="nw">{latest.title}</span>
                </>
              ) : (
                ' · none yet'
              )}
            </span>
          </summary>
          {all.length > 0 && (
            <ul className="mo-badge-list">
              {[...all].reverse().map((b) => (
                <li key={b.id} className={`mo-badge ${b.kind}`}>
                  <span className="mo-badge-icon" aria-hidden="true">
                    <Icon name={b.kind === 'rank' ? 'wings' : b.kind === 'run' || b.kind === 'days' ? 'plane' : 'check'} />
                  </span>
                  <span>
                    <b>{b.title}</b>
                    <span className="sm mut"> · {fmtDate(b.date)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {goals.length > 0 && (
            <p className="sm mut">
              Next:{' '}
              {goals.map((g, i) => (
                <span key={g.title}>
                  {i > 0 && ' · '}
                  <span className="nw">
                    {g.title} ({g.left})
                  </span>
                </span>
              ))}
            </p>
          )}
        </details>
      )}
    </section>
  );
}
