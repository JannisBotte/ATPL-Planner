import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { PASS_MARK, SUBJECT } from '../../domain/syllabus';
import { mockReports, type MockReport } from '../../engine/mockReport';
import { usePlanner } from '../hooks';
import Icon from './Icon';
import { scoreClass } from './SyncPrompt';

const q = (n: number) => `${n} question${n === 1 ? '' : 's'}`;
const verdict = (r: MockReport) =>
  r.margin > 0 ? `Pass, with ${q(r.margin)} to spare` : r.margin === 0 ? 'Pass, with none to spare' : `${q(-r.margin)} short of a pass`;

/** What the mocks done that day say: pass or not, against the one before, and where the points went, each topic one tap from its set. */
export default function MockCard({ date }: { date: string }) {
  const s = usePlanner();
  const rows = useMemo(() => mockReports(s, date), [s, date]);
  if (!rows.length) return null;
  return (
    <section className="card mocks-today" aria-label="Mock results">
      <h2>{rows.length > 1 ? 'What your mocks say' : 'What your mock says'}</h2>
      <ul>
        {rows.map((r) => (
          <li key={r.id}>
            <b className={`mt-pct ${scoreClass(r.pct)}`}>{r.pct}&nbsp;%</b>
            <div>
              <p>
                <b>{SUBJECT[r.code].name}</b>
                <span className="mut">
                  {verdict(r)}
                  {r.change != null &&
                    r.change !== 0 &&
                    `, ${Math.abs(r.change)}\u00a0% ${r.change > 0 ? 'better' : 'lower'} than last time`}
                </span>
              </p>
              {r.open > 0 && (
                <p className="sm mut">{q(r.open)} left open count as wrong: answer the quick ones first and guess the rest at the end.</p>
              )}
              {r.lost.map((x) => (
                <Link key={x.topic} className="mt-lost" to={`/practise?topic=${x.topic}`}>
                  <span>{x.title}</span>
                  <span className="mut nw">
                    {x.wrong} of {x.questions} wrong
                  </span>
                  <Icon name="chevron" />
                </Link>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <p className="sm mut">The pass mark is {PASS_MARK} %. The plan already counts these results.</p>
    </section>
  );
}
