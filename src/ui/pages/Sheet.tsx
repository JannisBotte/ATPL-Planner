import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fmtDate, today } from '../../domain/dates';
import { subtopicById, SUBJECT } from '../../domain/syllabus';
import { bookmarkName, SAVED } from '../../engine/bookmarks';
import { hardest, questionsNow } from '../../engine/openQuestions';
import { useQuestions } from '../../sync/questions';
import { examSheet, sheetDays } from '../../engine/examSheet';
import Hero from '../components/Hero';
import TopicNotes from '../components/TopicNotes';
import { usePlanner } from '../hooks';
import { subjectGroup } from '../labels';

/** One page to read on the evening before an exam: your notes and the topics with the most still open. */
export default function Sheet() {
  const s = usePlanner();
  const [params] = useSearchParams();
  const t = today();
  const days = useMemo(() => sheetDays(s, t), [s, t]);
  const day = days.find((d) => d === params.get('on')) ?? days.at(-1);
  const sheet = useMemo(() => (day ? examSheet(s, day, t) : null), [s, day, t]);
  const last = bookmarkName(s.settings, 'last');
  const now = questionsNow(useQuestions((x) => x.ladder));
  const full = sheet?.subjects.filter((x) => x.topics.length) ?? [];
  const none = sheet?.subjects.filter((x) => !x.topics.length) ?? [];
  return (
    <main className="sheet">
      <Hero>
        <h1>Your exam sheet</h1>
        <p className="lede">
          {sheet
            ? `${sheet.name}, ${sheet.date === t ? 'today' : 'tomorrow'} (${fmtDate(sheet.date)}). Ten minutes to read, then call it a day.`
            : 'It is here from the day before an exam: your notes and the topics with the most wrong answers.'}
        </p>
      </Hero>
      {!sheet && (
        <p>
          No exam today or tomorrow. See the dates under <Link to="/exams">Exams</Link>, or read <Link to="/subjects">your notes</Link>.
        </p>
      )}
      {full.map((x) => (
        <section key={x.code} className="card sheet-subj">
          <h2>
            <b data-sg={subjectGroup(x.code)}>{SUBJECT[x.code].short}</b> {SUBJECT[x.code].name}
          </h2>
          <ul>
            {x.topics.map((p) => (
              <li key={p.id}>
                <div className="sheet-topic">
                  <b>{p.title}</b>
                  {p.wrong > 0 && <span className="sheet-wrong">{p.wrong} wrong</span>}
                </div>
                {(() => {
                  const hard = hardest(now, x.code, [p.id]);
                  if (hard)
                    return (
                      <p className="sm mut">
                        Read this once more: {hard.title}, {hard.n} questions wrong three times or more
                      </p>
                    );
                  return (
                    p.weak && (
                      <p className="sm mut">
                        Weakest part: {subtopicById(p.weak.id)?.subtopic.title ?? p.weak.id}, {p.weak.pct}&nbsp;%
                      </p>
                    )
                  );
                })()}
                {p.note && <TopicNotes topics={[p.id]} compact />}
              </li>
            ))}
          </ul>
          <TopicNotes topics={x.topics.filter((p) => !p.note).map((p) => p.id)} />
        </section>
      ))}
      {sheet && last && (
        <p className="sm">
          In ATPLQ under {SAVED}: read <b>{last}</b> for these subjects, then stop. <Link to="/guide#bookmarks">How it works</Link>
        </p>
      )}
      {none.length > 0 && <p className="sm mut">Nothing much open and no notes: {none.map((x) => SUBJECT[x.code].short).join(', ')}.</p>}
    </main>
  );
}
