import { addDays, fmtDate } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import { lessonPreview } from '../../engine/preview';
import { bookmarkName, listed, SAVED } from '../../engine/bookmarks';
import { usePlanner } from '../hooks';
import { BANK_LABEL } from '../labels';
import Icon from './Icon';

/** A short read for the evening before: what the next lessons are about. No questions. */
export default function PreviewCard({ date }: { date: string }) {
  const s = usePlanner();
  const p = lessonPreview(s, date);
  if (!p?.items.length) return null;
  const when = p.date === addDays(date, 1) ? 'Tomorrow' : fmtDate(p.date, { weekday: 'long' });
  const ask = bookmarkName(s.settings, 'ask');
  const codes = [...new Set(p.items.map((x) => x.subject))];
  return (
    <section className="card preview-card" aria-labelledby="preview-h">
      <details>
        <summary>
          <h2 id="preview-h">
            <Icon name="school" /> {when} in class
          </h2>
          <span className="preview-topics">{p.items.map((x) => `${SUBJECT[x.subject]?.short} ${x.title}`).join(' · ')}</span>
          <span className="sm mut">A 2-minute read, no questions. Open to read.</span>
        </summary>
        <ul className="preview-list">
          {p.items.map((x) => (
            <li key={x.topic}>
              <p className="preview-head">
                {x.start && <span className="mut">{x.start} · </span>}
                <b>
                  {SUBJECT[x.subject]?.short} {x.topic} {x.title}
                </b>
                {x.again && <span className="tag">continues</span>}
              </p>
              {x.overview && (
                <>
                  <p className="preview-sum">{x.overview.summary}</p>
                  <ul className="preview-points">
                    {x.overview.points.map((pt) => (
                      <li key={pt}>{pt}</li>
                    ))}
                  </ul>
                </>
              )}
              {x.asked.length > 0 && x.askedFrom && (
                <p className="sm">
                  <span className="mut">Most asked in {BANK_LABEL[x.askedFrom]}:</span>{' '}
                  {x.asked.map((a) => `${a.title} (${a.questions})`).join(' · ')}
                </p>
              )}
            </li>
          ))}
        </ul>
        {ask && (
          <p className="sm">
            <b>Anything to ask?</b> In ATPLQ under {SAVED}: <b>{ask}</b> in {listed(codes.map((c) => SUBJECT[c].short))}. Take it along.
          </p>
        )}
        <p className="sm mut">A short study aid to get your bearings; your course notes have the details.</p>
      </details>
    </section>
  );
}
