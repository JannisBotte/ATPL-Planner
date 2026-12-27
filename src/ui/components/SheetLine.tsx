import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { addDays } from '../../domain/dates';
import type { ISODate } from '../../domain/types';
import { examSheet } from '../../engine/examSheet';
import { usePlanner } from '../hooks';

const some = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** The day before an exam: the way to the sheet with your notes and open topics. */
export default function SheetLine({ date }: { date: ISODate }) {
  const s = usePlanner();
  const day = addDays(date, 1);
  const sheet = useMemo(() => examSheet(s, day, date), [s, day, date]);
  if (!sheet || !(sheet.notes + sheet.wrongTopics)) return null;
  return (
    <div className="evening-line">
      <span>
        <b>{sheet.name} tomorrow.</b>{' '}
        <span className="mut">
          Your sheet for tonight:{' '}
          {[sheet.wrongTopics && some(sheet.wrongTopics, 'topic'), sheet.notes && some(sheet.notes, 'note')].filter(Boolean).join(' and ')}.
        </span>
      </span>
      <Link className="btn" to={`/sheet?on=${day}`}>
        Read it
      </Link>
    </div>
  );
}
