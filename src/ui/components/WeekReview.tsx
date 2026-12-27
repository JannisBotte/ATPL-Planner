import { useMemo } from 'react';
import { fmtDate, today } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import { weekReview, type Moved } from '../../engine/weekReview';
import { usePlanner } from '../hooks';
import { subjectGroup } from '../labels';

function Row({ m, down = false }: { m: Moved; down?: boolean }) {
  return (
    <li>
      <b data-sg={subjectGroup(m.code)}>{SUBJECT[m.code].short}</b>
      <span className="mut">{m.fresh ? `${m.fresh} new questions` : 'reviews'}</span>
      <span className={down ? 'wr-down' : 'wr-up'}>
        {m.before == null ? (
          <>started, {m.after} %</>
        ) : (
          <>
            <span className="mut">{m.before} →</span> {m.after} %
          </>
        )}
      </span>
    </li>
  );
}

/** On Sunday and Monday: what the week changed per subject, and what the next one holds. */
export default function WeekReview() {
  const s = usePlanner();
  const t = today();
  const r = useMemo(() => weekReview(s, t), [s, t]);
  if (!r) return null;
  const sunday = r.to === t;
  const { next } = r;
  const names = next.subjects.slice(0, 3).map((c) => SUBJECT[c].short);
  return (
    <div className="debrief week-review">
      <h3>{sunday ? 'What this week changed' : 'What last week changed'}</h3>
      {r.up.length + r.down.length > 0 ? (
        <ul>
          {r.up.slice(0, 3).map((m) => (
            <Row key={m.code} m={m} />
          ))}
          {r.down.slice(0, 1).map((m) => (
            <Row key={m.code} m={m} down />
          ))}
        </ul>
      ) : (
        <p className="sm mut">Your scores held steady.</p>
      )}
      {next.days > 0 && (
        <p className="sm">
          <b>{sunday ? 'Next week' : 'This week'}:</b> about {(Math.round(next.questions / 10) * 10).toLocaleString('en-GB')} questions on{' '}
          {next.days} {next.days === 1 ? 'day' : 'days'}, most in{' '}
          {names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]}.
          {next.exams.map((e) => (
            <span key={e.id}>
              {' '}
              <b>{e.name}</b> on {fmtDate(e.date, { weekday: 'long' })}.
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
