import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { fmtDate, fmtMinutes } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import { nextDayPreview } from '../../engine/insights';
import Icon from './Icon';
import { usePlanner } from '../hooks';
import { BANK_LABEL, DAY_LABEL, LESSON_LABEL, MODE_LABEL, subjectGroup } from '../labels';

/** The day after `date` at a glance: sets and time, school, exams. Assumes today's open sets get done. */
export default function TomorrowCard({ date }: { date: string }) {
  const s = usePlanner();
  const p = useMemo(() => nextDayPreview(s, date), [s, date]);
  if (p.date < s.settings.planStart) return null;
  const n = p.plan.tasks.length;
  return (
    <section className="card tomorrow">
      <div className="tomorrow-head">
        <h2>Tomorrow</h2>
        <span className="mut sm">
          {fmtDate(p.date, { weekday: 'long', day: 'numeric', month: 'short' })} · {p.rest ? 'rest day' : DAY_LABEL[p.plan.dayType]}
        </span>
      </div>
      {p.exams.map((e) => (
        <p key={e.id} className={`tomorrow-exam kind-${e.kind}`}>
          <b>{e.name}</b>
          {e.endDate !== e.date && ` (${p.date === e.date ? 'first day' : p.date === e.endDate ? 'last day' : 'continues'})`}
        </p>
      ))}
      {p.lessons.length > 0 && (
        <p className="tomorrow-school sm">
          <Icon name="school" />{' '}
          {p.lessons.map((e, i) => (
            <span key={e.id}>
              {i > 0 && ' · '}
              {e.start && <span className="mut">{e.start} </span>}
              {e.subject ? <b data-sg={subjectGroup(e.subject)}>{SUBJECT[e.subject].short}</b> : LESSON_LABEL[e.kind]}
            </span>
          ))}
        </p>
      )}
      <p className="tomorrow-sum">
        {n ? (
          <>
            <b>
              {n} {n === 1 ? 'set' : 'sets'}
            </b>
            , about <b>{fmtMinutes(p.minutes)}</b>
          </>
        ) : p.rest ? (
          'No sets: a day off from studying.'
        ) : (
          'No sets planned.'
        )}
      </p>
      {n > 0 && (
        <ul className="tomorrow-sets">
          {p.plan.tasks.map((t) => (
            <li key={t.id}>
              <b data-sg={subjectGroup(t.subject)}>{SUBJECT[t.subject].short}</b> {MODE_LABEL[t.mode]}
              {t.topics.length > 0 && (
                <span className="mut">
                  {' '}
                  {t.topics.slice(0, 2).join(', ')}
                  {t.topics.length > 2 && ` +${t.topics.length - 2}`}
                </span>
              )}
              {t.bank === 'freetas' && <span className="mut"> · {BANK_LABEL.freetas}</span>}
              <span className="mut">
                {' '}
                · <span className="nw">{fmtMinutes(t.minutes)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <Link to={`/day/${p.date}`} className="sm">
        See tomorrow’s plan
      </Link>
    </section>
  );
}
