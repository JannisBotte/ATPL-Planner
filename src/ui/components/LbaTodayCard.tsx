import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { today } from '../../domain/dates';
import { PASS_MARK, SUBJECT } from '../../domain/syllabus';
import { examGap } from '../../engine/examGap';
import type { LbaEstimate } from '../../engine/insights';
import { lbaToday } from '../../engine/lbaToday';
import type { Model } from '../../engine/model';
import { usePlanner } from '../hooks';
import { subjectGroup } from '../labels';

/** Where a score sits on a strip that runs from 20 % to 100 %. */
const at = (v: number) => `${Math.max(0, Math.min(1, (v - 20) / 80)) * 100}%`;
const OUTLOOK: Record<LbaEstimate['outlook'], string> = {
  pass: 'likely pass',
  close: 'close call',
  risk: 'at risk',
  early: 'too early to say',
  open: 'no results yet',
};
const SHOWN = 3;

/** "If the LBA were today": how many subjects you would likely pass, the ones to work on, and the topic that helps most. */
export default function LbaTodayCard({ model }: { model: Model }) {
  const s = usePlanner();
  const t = today();
  const now = useMemo(() => lbaToday(s, t, model), [s, t, model]);
  const gap = useMemo(() => examGap(s), [s]);
  const [all, setAll] = useState(false);
  if (!now) return null;
  const known = now.rows.filter((r) => r.est != null);
  const count = (o: LbaEstimate['outlook']) => now.rows.filter((r) => r.outlook === o).length;
  const groups = (['pass', 'close', 'risk', 'early', 'open'] as const).filter(count);
  return (
    <section className="card lba-today" id="find-forecast">
      <h2>If the LBA were today</h2>
      <p className="lt-count">
        <b>
          {now.pass} <small>of {now.rows.length}</small>
        </b>
        <span>
          {now.rows.length === 1 ? 'subject' : 'subjects'} you would likely pass.
          {now.before != null && now.before !== now.pass && ` Two weeks ago it was ${now.before}.`}
        </span>
      </p>
      <div className="lt-strip" aria-hidden="true">
        {groups.flatMap((o) => Array.from({ length: count(o) }, (_, i) => <i key={o + i} className={`fc-${o}`} />))}
      </div>
      <p className="lt-key sm">
        {groups.map((o) => (
          <span key={o} className={`fc-${o}`}>
            {count(o)} {OUTLOOK[o]}
          </span>
        ))}
      </p>
      {now.next && (
        <div className="lt-next">
          <p>
            <b>Helps most now:</b> {SUBJECT[now.next.code].short}, {now.next.title} <span className="mut nw">({now.next.topic})</span>.
            Mastered, your {SUBJECT[now.next.code].short} score rises by about {now.next.points}&nbsp;%.
          </p>
          <Link className="btn pri" to={`/practise?topic=${now.next.topic}`}>
            Practise it
          </Link>
        </div>
      )}
      <ul className="cf-list">
        {(all ? known : known.slice(0, SHOWN)).map((r) => (
          <li key={r.code} className={`lf-row fc-${r.outlook}`}>
            <b data-sg={subjectGroup(r.code)} title={SUBJECT[r.code].name}>
              {SUBJECT[r.code].short}
            </b>
            <span className="lf-bar" aria-hidden="true">
              <i className="lf-range" style={{ left: at(r.low), right: `calc(100% - ${at(r.high)})` }} />
              <i className="lf-pass" style={{ left: at(PASS_MARK) }} />
              <i className="lf-dot" style={{ left: at(r.est!) }} />
            </span>
            <span className="lf-est">
              <b>about {r.est} %</b>{' '}
              <span className="mut nw">
                ({r.low}–{r.high})
              </span>
            </span>
          </li>
        ))}
      </ul>
      {known.length > SHOWN && (
        <button type="button" className="link" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `All ${known.length} subjects`}
        </button>
      )}
      <details className="lt-how sm mut">
        <summary>How this is estimated</summary>
        <p>
          From your recent ATPLQ scores, how much of the bank you have seen and your last two mocks. Questions not seen yet count as your
          sets on new ones went, or lower while there are few; mocks count most.{' '}
          {gap && Math.abs(gap.by) >= 1
            ? `Your past exams went ${gap.by < 0 ? 'less well' : 'better'} than the practice before them (${gap.scores} scores), so it counts ${Math.round(Math.abs(gap.by))} % ${gap.by < 0 ? 'lower' : 'higher'}. `
            : ''}
          The bar shows the likely range, the line the pass mark of {PASS_MARK} %. A likely pass has its whole range above it. Too early:
          your scores pass, but too few questions are seen to tell.
        </p>
      </details>
    </section>
  );
}
