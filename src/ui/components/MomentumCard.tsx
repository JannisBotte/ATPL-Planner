import { useMemo } from 'react';
import { fmtDate, today } from '../../domain/dates';
import { badges, currentRun, nextGoals, rankOf, studyChain, type ChainDay } from '../../engine/momentum';
import { usePlanner } from '../hooks';
import Icon from './Icon';

const n = (x: number) => x.toLocaleString('en-GB');
const DAYS = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'];

function cellTitle(d: ChainDay): string {
  const when = fmtDate(d.date, { weekday: 'short', day: 'numeric', month: 'short' });
  if (d.kind === 'study') return `${when}: ${n(d.questions)} questions`;
  if (d.kind === 'rest') return `${when}: rest day`;
  if (d.kind === 'missed') return `${when}: no practice`;
  if (d.kind === 'open') return `${when}: today, still open`;
  return when;
}

/** Keeping going: your rank on the way to the captain's seat, the chain of study days and the badges you reached. */
export default function MomentumCard() {
  const s = usePlanner();
  const t = today();
  const on = s.settings.motivation?.game !== false;
  const data = useMemo(() => {
    if (!on || !s.logs.length) return null;
    const weeks = studyChain(s, t, 8);
    const all = badges(s, t);
    return { rank: rankOf(s), weeks, run: currentRun(s, t), all, goals: nextGoals(s, t) };
  }, [s, t, on]);
  if (!data) return null;
  const { rank, weeks, run, all, goals } = data;
  const studied = weeks.flat().filter((d) => d.kind === 'study').length;
  const latest = all.slice(-3).reverse();
  return (
    <section className="card momentum" aria-label="Momentum">
      <div className="shd">
        <h2>Momentum</h2>
        <span className="sm mut">
          {run >= 2 ? (
            <>
              <b className="streak">{run} days</b> in a row
            </>
          ) : (
            `${studied} study days in 8 weeks`
          )}
        </span>
      </div>
      <div className="mo-grid">
        <div className="mo-rank">
          <span className="mo-wings" aria-hidden="true">
            <Icon name="wings" />
            <i>{rank.level}</i>
          </span>
          <div className="mo-rank-text">
            <b>{rank.name}</b>
            <span className="sm mut"> · {n(rank.questions)} questions</span>
            <div
              className="progress"
              role="progressbar"
              aria-label="Way to the next rank"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(rank.progress * 100)}
            >
              <i style={{ width: `${Math.round(rank.progress * 100)}%` }} />
            </div>
            <span className="sm mut">
              {rank.next ? `${n(rank.next.left)} questions to ${rank.next.name}` : 'The top of the ladder. Well flown.'}
            </span>
          </div>
        </div>
        <div className="mo-chain-wrap">
          <div className="mo-days" aria-hidden="true">
            {DAYS.map((d, i) => (
              <span key={i}>{d}</span>
            ))}
          </div>
          <div className="mo-chain" role="img" aria-label={`The last 8 weeks: ${studied} days with practice`}>
            {weeks.map((w) => (
              <div key={w[0].date} className="mo-week">
                {w.map((d) => (
                  <span key={d.date} className={`mo-day ${d.kind}`} title={cellTitle(d)} />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      <p className="sm mut mo-legend">
        <span className="mo-day study" /> practice <span className="mo-day rest" /> rest day <span className="mo-day missed" /> missed ·
        don’t break the chain
      </p>
      {(latest.length > 0 || goals.length > 0) && (
        <details className="mo-badges">
          <summary>
            <span className="sm">
              <b>Badges</b>
              {latest.length > 0 ? (
                <>
                  {' '}
                  · latest: <span className="nw">{latest[0].title}</span>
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
                    <Icon name={b.kind === 'rank' ? 'wings' : 'check'} />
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
