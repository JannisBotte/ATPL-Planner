import { Link } from 'react-router-dom';
import { fmtDate } from '../../domain/dates';
import type { ISODate } from '../../domain/types';
import { ptStatus } from '../../engine/insights';
import { usePlanner } from '../hooks';
import Icon from './Icon';

/**
 * One line on Today: the next progress test's FreeTAS questions done so far, while they run (above the sets),
 * or when they start (below them: nothing to do about it today).
 */
export default function PtProgress({ date, show, note }: { date: ISODate; show: 'running' | 'coming'; note?: string }) {
  const state = usePlanner();
  const st = ptStatus(state, date);
  if (!st || st.on !== (show === 'running')) return null;
  const name = st.pt.name;
  if (!st.on)
    return (
      <p className="sm mut pt-line">
        <Icon name="exams" /> FreeTAS for {name} starts on {fmtDate(st.start, { weekday: 'short', day: 'numeric', month: 'short' })}. Until
        then ATPLQ only.
      </p>
    );
  const share = st.total ? st.seen / st.total : 0;
  return (
    <Link to="/exams" className="pt-progress" data-tip={note} aria-label={`${name}: ${st.seen} of ${st.total} FreeTAS questions done`}>
      <span>
        <b>{name}</b>
        {st.wrong != null ? ` · ${st.wrong} wrong answers open` : ''} · {st.seen.toLocaleString('en-GB')} of{' '}
        {st.total.toLocaleString('en-GB')} <span className="pt-more">FreeTAS questions</span>
        {st.pct != null ? ` · ${st.pct}\u00a0%\u00a0right` : ''}
      </span>
      <div className="progress" aria-hidden="true">
        <i style={{ width: `${Math.round(share * 100)}%` }} />
      </div>
    </Link>
  );
}
