import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fmtMinutes, today } from '../../domain/dates';
import { SUBJECT, topicById } from '../../domain/syllabus';
import { WRONG_MIN, wrongTopics } from '../../engine/insights';
import { usePlanner } from '../hooks';
import { BANK_LABEL, subjectGroup } from '../labels';
import Icon from './Icon';

/** Topics with the most wrong answers still open, each with a wrong-answers set to clear them. */
export default function WrongCard() {
  const s = usePlanner();
  const list = useMemo(() => wrongTopics(s, today()), [s]);
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  return (
    <section className="card wrong-card">
      <h2>Wrong answers to clear</h2>
      <p className="sm mut">
        Topics with {WRONG_MIN} or more questions still wrong. Open one for a set that clears them. “About”: worked out from your scores.
      </p>
      {(all ? list : list.slice(0, 5)).map((w) => (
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
          <Link to={`/practise?topic=${w.id}&kind=wrong${w.bank === 'freetas' ? '&bank=freetas' : ''}`} className="btn sm">
            <Icon name="play" />
            Practise now
          </Link>
        </details>
      ))}
      {!all && list.length > 5 && (
        <button type="button" className="link" onClick={() => setAll(true)}>
          Show all {list.length}
        </button>
      )}
    </section>
  );
}
