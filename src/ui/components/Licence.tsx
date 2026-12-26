import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { fmtDate } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import { licence, type Endorsement } from '../../engine/licence';
import { usePlanner } from '../hooks';
import SubjectIcon from './SubjectIcon';

const STAMP = { pt: 'PT', ready: 'READY', lba: 'LBA' } as const;

const said = (e: Endorsement) =>
  e.stage === 'lba'
    ? `LBA exam passed with ${e.pct} % on ${fmtDate(e.exam!.date)}`
    : e.stage === 'ready'
      ? 'exam-ready by your results'
      : e.stage === 'pt'
        ? `${e.exam!.name} passed with ${e.pct} %, ${Math.round(e.coverage * 100)} % of the ATPLQ questions seen`
        : e.stage === 'started'
          ? `${Math.round(e.coverage * 100)} % of the ATPLQ questions seen`
          : 'not started';

/** Your ATPL theory as a licence: 13 fields, stamped by the progress test, by being exam-ready and by the LBA exam. */
export default function Licence() {
  const s = usePlanner();
  const fields = useMemo(() => licence(s), [s]);
  const n = (...stages: string[]) => fields.filter((f) => stages.includes(f.stage)).length;
  const passed = n('lba');
  return (
    <section className="card licence" aria-label="Your licence">
      <div className="mo-head">
        <h2>Your licence</h2>
        <span className="sm mut">
          {passed === 13
            ? 'All 13 passed. Congratulations, Captain.'
            : `${n('pt', 'ready', 'lba')} of 13 stamped${passed ? `, ${passed} by the LBA` : ''}`}
        </span>
      </div>
      <ul>
        {fields.map((f) => (
          <li key={f.code} className={f.stage}>
            <Link
              to={`/subjects?open=${f.code}`}
              title={`${SUBJECT[f.code].name}: ${said(f)}`}
              aria-label={`${SUBJECT[f.code].name}: ${said(f)}`}
            >
              <span className="lic-name">
                <SubjectIcon code={f.code} />
                {SUBJECT[f.code].short}
              </span>
              {f.stage in STAMP ? (
                <span className="lic-stamp">
                  <b>{STAMP[f.stage as keyof typeof STAMP]}</b>
                  {f.pct != null && <small>{f.pct} %</small>}
                </span>
              ) : (
                <span className="lic-way" aria-hidden="true">
                  <i style={{ width: `${f.coverage * 100}%` }} />
                </span>
              )}
            </Link>
          </li>
        ))}
        <li className="lic-key sm mut">
          <span>
            Stamps for a progress test, for being exam-ready and for the LBA. Scores go under <Link to="/exams">Exams</Link>.
          </span>
        </li>
      </ul>
    </section>
  );
}
