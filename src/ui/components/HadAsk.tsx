import { useMemo, useState } from 'react';
import { fmtDate } from '../../domain/dates';
import { SUBJECT, topicById } from '../../domain/syllabus';
import type { ISODate, SubjectCode, TimetableEntry } from '../../domain/types';
import { hadSoFar, lessonAskId, lessonsToSet, likelyTopics, progressTests } from '../../engine/phases';
import { useStore } from '../../store/useStore';
import { usePlanner } from '../hooks';
import Icon from './Icon';
import { LessonTopics } from './PlanView';

/** Topics to switch on and off. */
function Chips({ topics, on, onChange }: { topics: string[]; on: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="had-chips">
      {topics.map((t) => {
        const is = on.includes(t);
        return (
          <button type="button" key={t} aria-pressed={is} onClick={() => onChange(is ? on.filter((x) => x !== t) : [...on, t])}>
            <span className="had-box" aria-hidden="true">
              {is && <Icon name="check" />}
            </span>
            <span>
              <b>{t}</b> {topicById(t)?.topic.title}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Topics you practised although nothing says class covered them: ticked ones are had, the others not yet. */
function UnsureTopics({ subject, topics }: { subject: SubjectCode; topics: string[] }) {
  const setHadMany = useStore((x) => x.setHadMany);
  const [on, setOn] = useState<string[]>([]);
  const save = (had: string[]) =>
    setHadMany(
      Object.fromEntries(
        topics.map((t) => {
          const subs = topicById(t)?.topic.subtopics.map((x) => x.id) ?? [];
          return [t, had.includes(t) ? (subs.length ? subs : [t]) : []];
        }),
      ),
    );
  // a single topic is a plain yes or no
  if (topics.length === 1)
    return (
      <div className="had-one">
        <p>
          <b>
            Has class covered {topics[0]} {topicById(topics[0])?.topic.title}?
          </b>{' '}
          <span className="mut">
            {SUBJECT[subject].short}. Until you answer, questions on it come only before a progress test that asks it.
          </span>
        </p>
        <div className="start-row">
          <button type="button" className="pri" onClick={() => save(topics)}>
            Yes
          </button>
          <button type="button" onClick={() => save([])}>
            Not yet
          </button>
        </div>
      </div>
    );
  return (
    <div>
      <p>
        <b>Which of these {SUBJECT[subject].name} topics has class covered?</b> Until you answer, questions on them come only before a
        progress test that asks them.
      </p>
      <Chips topics={topics} on={on} onChange={setOn} />
      <div className="start-row">
        <button type="button" className="pri" onClick={() => save(on)}>
          {!on.length ? 'None of them yet' : on.length === topics.length ? 'All of them' : `Only ${on.length === 1 ? 'this one' : 'these'}`}
        </button>
      </div>
    </div>
  );
}

/** A subject whose lessons say nothing of their topics: the ones ticked are had, the others stay as they are. */
function UntoldTopics({ subject }: { subject: SubjectCode }) {
  const setHadMany = useStore((x) => x.setHadMany);
  const [on, setOn] = useState<string[]>([]);
  return (
    <div>
      <p>
        <b>Which {SUBJECT[subject].name} topics has class covered?</b> No new questions in it until you tick some.
      </p>
      <Chips topics={SUBJECT[subject].topics.map((t) => t.id)} on={on} onChange={setOn} />
      <div className="start-row">
        <button
          type="button"
          className="pri"
          disabled={!on.length}
          onClick={() =>
            setHadMany(
              Object.fromEntries(
                on.map((t) => {
                  const subs = topicById(t)?.topic.subtopics.map((x) => x.id) ?? [];
                  return [t, subs.length ? subs : [t]];
                }),
              ),
            )
          }
        >
          Save
        </button>
      </div>
    </div>
  );
}

function LessonAsk({ entry, more }: { entry: TimetableEntry; more: TimetableEntry[] }) {
  const s = usePlanner();
  const upsert = useStore((x) => x.upsertEntry);
  const answer = useStore((x) => x.answerAsk);
  const [on, setOn] = useState<string[]>([]);
  const [all, setAll] = useState(false);
  const offered = useMemo(() => likelyTopics(s, entry), [s, entry]);
  if (all) return <LessonTopics entry={entry} onDone={() => setAll(false)} />;
  return (
    <div>
      <p>
        <b>
          What did {SUBJECT[entry.subject!].name} cover on {fmtDate(entry.date, { weekday: 'long', day: 'numeric', month: 'short' })}?
        </b>{' '}
        Only topics you have had get questions.
      </p>
      <Chips topics={offered} on={on} onChange={setOn} />
      <div className="start-row">
        <button type="button" className="pri" disabled={!on.length} onClick={() => upsert({ ...entry, topics: on, subtopics: undefined })}>
          Save
        </button>
        <button type="button" onClick={() => setAll(true)}>
          Other topics or subtopics
        </button>
        <button type="button" className="ghost" onClick={() => answer(lessonAskId(entry))}>
          Skip
        </button>
        {more.length > 0 && (
          <button type="button" className="link sm" onClick={() => [entry, ...more].forEach((e) => answer(lessonAskId(e)))}>
            Skip all {more.length + 1} lessons
          </button>
        )}
      </div>
    </div>
  );
}

/** One question at a time on Today, where the planner does not know what class covered. */
export default function HadAsk({ date, untold }: { date: ISODate; untold: SubjectCode[] }) {
  const s = usePlanner();
  const { unsure, lessons } = useMemo(() => {
    const by = new Map<SubjectCode, string[]>();
    for (const t of [...hadSoFar(s, date).unsure].sort()) {
      const c = t.slice(0, 3) as SubjectCode;
      by.set(c, [...(by.get(c) ?? []), t]);
    }
    // a subject the next progress test asks matters most
    const pt = new Set(progressTests(s).find((e) => e.date > date)?.subjects);
    const first = [...by].find(([c]) => pt.has(c)) ?? [...by][0];
    return { unsure: first, lessons: lessonsToSet(s, date) };
  }, [s, date]);
  if (!unsure && !lessons.length && !untold.length) return null;
  const asked = [...new Set([...(unsure ? [unsure[0]] : lessons.slice(0, 1).map((e) => e.subject!)), ...untold])];
  return (
    <details className="had-ask">
      <summary>
        <Icon name="school" />
        <span>
          <b>Covered in class?</b> <span className="mut">{asked.map((c) => SUBJECT[c].short).join(', ')}</span>
        </span>
      </summary>
      {unsure ? (
        <UnsureTopics key={unsure[0]} subject={unsure[0]} topics={unsure[1]} />
      ) : lessons.length ? (
        <LessonAsk key={lessons[0].id} entry={lessons[0]} more={lessons.slice(1)} />
      ) : (
        <UntoldTopics key={untold[0]} subject={untold[0]} />
      )}
    </details>
  );
}
