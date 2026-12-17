import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { fmtMinutes, today } from '../../domain/dates';
import { SUBJECT, topicById } from '../../domain/syllabus';
import { WRONG_MIN, wrongTopics } from '../../engine/insights';
import { usePlanner } from '../hooks';
import { BANK_LABEL, subjectGroup } from '../labels';

/** Topics with the most wrong answers still open, each with a wrong-answers set to clear them. */
export default function WrongCard() {
  const s = usePlanner();
  const list = useMemo(() => wrongTopics(s, today()), [s]);
  if (!list.length) return null;
  return (
    <section className="card wrong-card">
      <h2>Wrong answers to clear</h2>
      <p className="sm mut">
        Topics with the most questions you got wrong and have not answered right since ({WRONG_MIN} or more). The bank’s own count where the
        extension read it, else worked out from your scores (“about”). Open one for a wrong-answers set.
      </p>
      {list.map((w) => (
        <details key={w.bank + w.id} className="resting-item">
          <summary>
            <b className="wrong-n nw">
              {w.source === 'estimate' ? 'about ' : ''}
              {w.wrong}
            </b>{' '}
            <b data-sg={subjectGroup(w.subject)}>{SUBJECT[w.subject].short}</b> {w.id}{' '}
            <span className="mut sm">
              {topicById(w.id)?.topic.title ?? ''} · {BANK_LABEL[w.bank]}
            </span>
          </summary>
          <p className="sm mut">
            {w.set.questions} questions, about {fmtMinutes(w.set.minutes)}:
          </p>
          <ol className="steps">
            {w.set.steps.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ol>
          <Link to="/add" className="sm">
            Enter the result
          </Link>
        </details>
      ))}
    </section>
  );
}
