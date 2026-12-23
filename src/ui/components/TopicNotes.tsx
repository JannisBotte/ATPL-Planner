import { useState } from 'react';
import { topicById } from '../../domain/syllabus';
import { useStore } from '../../store/useStore';
import Icon from './Icon';

/**
 * Your own notes for some topics. Quiet by design: notes show only when
 * there are some; otherwise a single small "Add a note" link.
 */
export default function TopicNotes({ topics, compact }: { topics: string[]; compact?: boolean }) {
  const notes = useStore((s) => s.notes);
  const setNote = useStore((s) => s.setNote);
  const [edit, setEdit] = useState<string | null>(null);
  const [text, setText] = useState('');
  if (!topics.length) return null;
  const shown = topics.filter((t) => notes?.[t]?.text);
  const open = (t: string) => {
    setEdit(t);
    setText(notes?.[t]?.text ?? '');
  };
  const title = (t: string) => topicById(t)?.topic.title ?? '';

  if (edit != null) {
    return (
      <form
        className="tnote-edit"
        onSubmit={(e) => {
          e.preventDefault();
          setNote(edit, text);
          setEdit(null);
        }}
      >
        {topics.length > 1 && !compact ? (
          <label>
            Topic
            <select value={edit} onChange={(e) => open(e.target.value)}>
              {topics.map((t) => (
                <option key={t} value={t}>
                  {t} {title(t)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label>
          {compact || topics.length === 1 ? `Note for ${edit}` : 'Note'}
          <textarea
            rows={3}
            maxLength={2000}
            value={text}
            autoFocus
            placeholder="e.g. Remember: QNH on ground shows airfield elevation"
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <div className="tnote-btns">
          <button className="pri" type="submit">
            Save note
          </button>
          <button type="button" onClick={() => setEdit(null)}>
            Cancel
          </button>
          {notes?.[edit]?.text ? (
            <button
              type="button"
              className="link"
              onClick={() => {
                setNote(edit, '');
                setEdit(null);
              }}
            >
              Delete
            </button>
          ) : null}
        </div>
      </form>
    );
  }

  if (compact && !shown.length)
    return (
      <button
        type="button"
        className="link tnote-mini"
        onClick={() => open(topics[0])}
        aria-label={`Add a note for ${topics[0]}`}
        title="Add a note"
      >
        <Icon name="pencil" />
      </button>
    );

  return (
    <div className={`tnotes${compact ? ' compact' : ''}`}>
      {shown.map((t) => (
        <p key={t} className="tnote">
          {!compact && <b>{t} </b>}
          <span className="tnote-text">{notes![t].text}</span>{' '}
          <button type="button" className="link" onClick={() => open(t)} aria-label={`Edit note for ${t}`}>
            Edit
          </button>
        </p>
      ))}
      {shown.length < topics.length && (
        <button type="button" className="link tnote-add" onClick={() => open(topics.find((t) => !notes?.[t]?.text)!)}>
          Add a note
        </button>
      )}
    </div>
  );
}
