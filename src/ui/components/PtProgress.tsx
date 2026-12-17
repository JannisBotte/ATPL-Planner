import { Link } from 'react-router-dom';
import { fmtDate } from '../../domain/dates';
import type { ISODate } from '../../domain/types';
import { ptStatus } from '../../engine/insights';
import { usePlanner } from '../hooks';
import Icon from './Icon';

/** One line on Today: the next progress test's FreeTAS questions, done so far, or when they start. */
export default function PtProgress({ date }: { date: ISODate }) {
  const state = usePlanner();
  const st = ptStatus(state, date);
  if (!st) return null;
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
    <Link to="/exams" className="pt-progress" aria-label={`${name}: ${st.seen} of ${st.total} FreeTAS questions done`}>
      <span>
        <b>{name}</b>
        {st.wrong != null ? ` · ${st.wrong} wrong answers open` : ''} · {st.seen.toLocaleString('en-GB')} of{' '}
        {st.total.toLocaleString('en-GB')} questions done{st.pct != null ? ` · ${st.pct} % right` : ''}
      </span>
      <div className="progress" aria-hidden="true">
        <i style={{ width: `${Math.round(share * 100)}%` }} />
      </div>
    </Link>
  );
}
