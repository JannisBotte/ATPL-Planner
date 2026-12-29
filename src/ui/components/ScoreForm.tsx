import { useState } from 'react';
import { SUBJECT } from '../../domain/syllabus';
import type { SubjectCode } from '../../domain/types';
import type { PastExam } from '../../engine/examDay';
import { blockScores, withScores } from '../../engine/phases';
import { useStore } from '../../store/useStore';

/** Your result per subject, entered after the exam: each against the 75 % pass mark. */
export default function ScoreForm({
  past,
  onDone,
  onSaved,
}: {
  past: PastExam;
  onDone: () => void;
  onSaved?: (scores: Partial<Record<SubjectCode, number>>) => void;
}) {
  const upsert = useStore((x) => x.upsertExam);
  const now = blockScores(past.days);
  const [v, setV] = useState<Record<string, string>>(
    Object.fromEntries(past.subjects.map((c) => [c, now[c] == null ? '' : String(now[c])])),
  );
  return (
    <form
      className="score-form"
      onSubmit={(ev) => {
        ev.preventDefault();
        const scores = Object.fromEntries(
          Object.entries(v)
            .filter(([, x]) => x.trim() !== '')
            .map(([c, x]) => [c, Number(x)]),
        ) as Partial<Record<SubjectCode, number>>;
        for (const d of withScores(past.days, scores)) upsert(d);
        onSaved?.(scores);
        onDone();
      }}
    >
      <div className="score-grid">
        {past.subjects.map((c) => (
          <label key={c} className="f">
            <span>
              <b>{SUBJECT[c].short}</b> <span className="mut sm">{SUBJECT[c].name}</span>
            </span>
            <span className="pct-input">
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                placeholder="–"
                value={v[c] ?? ''}
                onChange={(e) => setV((m) => ({ ...m, [c]: e.target.value }))}
                aria-label={`${SUBJECT[c].name} score in per cent`}
              />
              %
            </span>
          </label>
        ))}
      </div>
      <div className="row">
        <button className="pri" type="submit">
          Save scores
        </button>
        <button type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
