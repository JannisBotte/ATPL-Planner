import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fmtMinutes, today } from '../../domain/dates';
import { SUBJECT, topicById } from '../../domain/syllabus';
import { WRONG_MIN, wrongTopics } from '../../engine/insights';
import { questionsNow } from '../../engine/openQuestions';
import { useQuestions } from '../../sync/questions';
import { usePlanner } from '../hooks';
import { BANK_LABEL, subjectGroup } from '../labels';
import Icon from './Icon';

/** Topics with the most wrong answers still open, each with a wrong-answers set to clear them. */
export default function WrongCard() {
  const s = usePlanner();
  const list = useMemo(() => wrongTopics(s, today()), [s]);
  const once = Object.values(questionsNow(useQuestions((x) => x.ladder)).once).reduce((a, b) => a + b, 0);
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  return (
    <section className="card wrong-card">
      <h2>Wrong answers to clear</h2>
      <p className="sm mut">
        Questions still wrong per topic, from {WRONG_MIN}. Open one for a set that clears them.
        {once > 0 &&
          ` Another ${once} ${once === 1 ? 'is' : 'are'} right again, but only on one day so far: your reviews start with those.`}
      </p>
      {(all ? list : list.slice(0, 5)).map((w) => (
        <details key={w.bank + w.id} className="wrong-item">
          <summary>
            <span>
              <b data-sg={subjectGroup(w.subject)}>{SUBJECT[w.subject].short}</b> {w.id}{' '}
              <span className="mut">
                {topicById(w.id)?.topic.title ?? ''}
                {w.bank === 'freetas' && ` · ${BANK_LABEL.freetas}`}
              </span>
            </span>
            <b className="wrong-n nw">
              {w.source === 'estimate' ? 'about ' : ''}
              {w.wrong}
            </b>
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
