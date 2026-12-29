import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { addDays } from '../../domain/dates';
import type { ISODate } from '../../domain/types';
import { examSheet } from '../../engine/examSheet';
import { usePlanner } from '../hooks';

const some = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** The planner's note on the day before the LBA: this line says it too. */
export const isEveNote = (n: string) => n.startsWith('Exam eve:');

/** The day before an exam: how to spend the evening, and the way to the sheet with your notes and open topics. */
export default function SheetLine({ date, light = false }: { date: ISODate; /** only a light review today */ light?: boolean }) {
  const s = usePlanner();
  const day = addDays(date, 1);
  const sheet = useMemo(() => examSheet(s, day, date), [s, day, date]);
  const filled = !!sheet && sheet.notes + sheet.wrongTopics > 0;
  if (!sheet || !(filled || light)) return null;
  return (
    <div className="evening-line">
      <span>
        <b>{sheet.name} tomorrow.</b>{' '}
        <span className="mut">
          {light && 'Only a light review, no new questions. '}
          {filled && 'Your sheet for tonight: '}
          {[sheet.wrongTopics && some(sheet.wrongTopics, 'topic'), sheet.notes && some(sheet.notes, 'note')].filter(Boolean).join(' and ')}
          {filled && '.'}
        </span>
      </span>
      {filled && (
        <Link className="btn" to={`/sheet?on=${day}`}>
          Read it
        </Link>
      )}
    </div>
  );
}
