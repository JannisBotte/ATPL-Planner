import { useState } from 'react';
import { addDays } from '../../domain/dates';
import { PASS_MARK, SUBJECT } from '../../domain/syllabus';
import type { ISODate, SubjectCode } from '../../domain/types';
import { scoresToAsk } from '../../engine/examDay';
import { examBoost } from '../../engine/phases';
import { usePlanner } from '../hooks';
import Icon from './Icon';
import ScoreForm from './ScoreForm';

/** After an exam: one folded line that takes your scores right on Today, then says what the plan makes of them. */
export default function ScoreAsk({ date, hour }: { date: ISODate; hour: number }) {
  const s = usePlanner();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<{ name: string; scores: Partial<Record<SubjectCode, number>> } | null>(null);
  const past = scoresToAsk(s, date, hour);
  if (past)
    return (
      <details className="had-ask" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>
          <Icon name="exams" />
          <span>
            <b>How did {past.kind === 'lba' ? `the ${past.name}` : past.name} go?</b> <span className="mut">Add your scores</span>
          </span>
        </summary>
        <ScoreForm
          key={past.key}
          past={past}
          onDone={() => setOpen(false)}
          onSaved={(scores) => Object.keys(scores).length && setSaved({ name: past.name, scores })}
        />
      </details>
    );
  if (!saved) return null;
  const codes = Object.keys(saved.scores) as SubjectCode[];
  const lifted = codes.filter((c) => examBoost(s, c, addDays(date, 1)));
  return (
    <p className="callout" role="status">
      <Icon name="check" />
      <span>
        <b>
          {saved.name}: {codes.filter((c) => saved.scores[c]! >= PASS_MARK).length} of {codes.length} passed.
        </b>{' '}
        {lifted.length ? `The plan brings ${lifted.map((c) => SUBJECT[c].short).join(', ')} up more often for the next weeks.` : 'Saved.'}
      </span>
    </p>
  );
}
