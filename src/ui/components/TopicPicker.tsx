import { useState } from 'react';
import { SUBJECT } from '../../domain/syllabus';
import type { SubjectCode } from '../../domain/types';

export interface PickedTopics {
  topics: string[];
  subtopics: string[];
}

/**
 * Topics of a subject to tick, each with its subtopics behind a toggle. A topic ticked without
 * subtopics means the whole topic; ticking a subtopic ticks its topic too.
 */
export default function TopicPicker({
  subject,
  value,
  onChange,
}: {
  subject: SubjectCode;
  value: PickedTopics;
  onChange: (v: PickedTopics) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const has = (id: string) => value.topics.includes(id);
  const subsOf = (id: string) => value.subtopics.filter((s) => s.startsWith(id + '-'));
  const setTopic = (id: string, on: boolean) =>
    onChange({
      topics: on ? [...value.topics.filter((t) => t !== id), id] : value.topics.filter((t) => t !== id),
      subtopics: on ? value.subtopics : value.subtopics.filter((s) => !s.startsWith(id + '-')),
    });
  const setSub = (topic: string, id: string, on: boolean) => {
    const subtopics = on ? [...value.subtopics.filter((s) => s !== id), id] : value.subtopics.filter((s) => s !== id);
    onChange({ topics: on && !has(topic) ? [...value.topics, topic] : value.topics, subtopics });
  };
  return (
    <ul className="topic-pick">
      {SUBJECT[subject].topics.map((t) => {
        const subs = subsOf(t.id);
        return (
          <li key={t.id}>
            <div className="tp-row">
              <label className="chk">
                <input type="checkbox" checked={has(t.id)} onChange={(e) => setTopic(t.id, e.target.checked)} />
                <span>
                  <b>{t.id}</b> {t.title}
                  {has(t.id) && (
                    <span className="sm mut"> · {subs.length ? `${subs.length} of ${t.subtopics.length} subtopics` : 'whole topic'}</span>
                  )}
                </span>
              </label>
              {t.subtopics.length > 0 && (
                <button
                  type="button"
                  className="ghost sm"
                  aria-expanded={open === t.id}
                  onClick={() => setOpen(open === t.id ? null : t.id)}
                >
                  {open === t.id ? 'Hide subtopics' : 'Subtopics'}
                </button>
              )}
            </div>
            {open === t.id && (
              <ul className="tp-subs">
                {t.subtopics.map((s) => (
                  <li key={s.id}>
                    <label className="chk">
                      <input
                        type="checkbox"
                        checked={value.subtopics.includes(s.id)}
                        onChange={(e) => setSub(t.id, s.id, e.target.checked)}
                      />
                      <span>
                        <b>{s.id}</b> {s.title}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}
