import { Link } from 'react-router-dom';
import { isCumulativePt } from '../../domain/freetasPts';
import { SUBJECT } from '../../domain/syllabus';
import type { ISODate, SubjectCode } from '../../domain/types';
import { courseTotals, examOn } from '../../engine/examDay';
import { phaseOf } from '../../engine/phases';
import { usePlanner } from '../hooks';
import { subjectGroup } from '../labels';
import Icon from './Icon';

/** The planner's own notes on such a day say the same; the card takes their place. */
export const isExamNote = (n: string) => /^LBA exam day \d|today\. No practice planned|^The LBA exams are behind you/.test(n);

function Subjects({ codes }: { codes: SubjectCode[] }) {
  return (
    <ul className="xd-subjects">
      {codes.map((c) => (
        <li key={c} data-sg={subjectGroup(c)}>
          {SUBJECT[c].name}
        </li>
      ))}
    </ul>
  );
}

/** On the day of an exam: what is asked today, how to go about it, and what comes tomorrow. After the last one: what it all came to. */
export default function ExamDayCard({ date }: { date: ISODate }) {
  const s = usePlanner();
  if (phaseOf(date, s).phase === 'after') {
    const t = courseTotals(s);
    return (
      <section className="card xd done">
        <h2>
          <Icon name="check" /> All exams written
        </h2>
        <p>That was the whole syllabus. Whatever comes next: well done for getting here.</p>
        {t.questions > 0 && (
          <dl className="xd-figs">
            <div>
              <dt>Questions</dt>
              <dd>{t.questions.toLocaleString('en-GB')}</dd>
            </div>
            <div>
              <dt>Study days</dt>
              <dd>{t.studyDays}</dd>
            </div>
            {t.mocks > 0 && (
              <div>
                <dt>Mock exams</dt>
                <dd>{t.mocks}</dd>
              </div>
            )}
            {t.avg != null && (
              <div>
                <dt>Average score</dt>
                <dd>{t.avg} %</dd>
              </div>
            )}
          </dl>
        )}
        <p className="sm">
          <Link to="/subjects">See your progress per subject</Link>
        </p>
      </section>
    );
  }
  const e = examOn(s, date);
  if (!e) return null;
  return (
    <section className={`card xd ${e.kind}`}>
      <h2>
        <Icon name="exams" /> {e.name} today
        {e.days > 1 && (
          <span className="sm mut">
            {' '}
            · day {e.day} of {e.days}
          </span>
        )}
      </h2>
      {e.kind === 'pt' && isCumulativePt(e.name) ? (
        <p>It asks everything from the progress tests before it.</p>
      ) : (
        e.subjects.length > 0 && <Subjects codes={e.subjects} />
      )}
      <p>Read every question to the end. Stuck? Flag it, go on, and come back. Good luck!</p>
      <p className="sm">
        <Link to={`/sheet?on=${date}`}>One last look at your sheet</Link>
      </p>
      {e.tomorrow.length > 0 && (
        <p className="sm mut">
          Tomorrow: {e.tomorrow.map((c) => SUBJECT[c].name).join(', ')}.
          {e.kind === 'lba' && ' The sets below are a light touch for tonight.'}
        </p>
      )}
      {e.kind === 'pt' && (
        <p className="sm mut">
          Got your scores? Add them under <Link to="/exams">Exams</Link>: the plan works on the weakest subject first.
        </p>
      )}
    </section>
  );
}
