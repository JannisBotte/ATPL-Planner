import { useState } from 'react';
import { SUBJECT } from '../../domain/syllabus';
import type { TotalChange } from '../../import/bankTotals';
import { refLabel } from '../labels';

/** Question counts a bank shows that differ from yours, to tick and take over. */
export function useTotalsPick(changes: TotalChange[], source = 'FreeTAS', named = false) {
  const [pick, setPick] = useState<Record<string, boolean>>({});
  const on = (c: TotalChange) => pick[c.id] ?? !c.mine;
  return {
    chosen: changes.filter(on),
    view: (
      <TotalsList
        source={named ? undefined : source}
        changes={changes}
        on={on}
        set={(ids, v) => setPick((p) => ({ ...p, ...Object.fromEntries(ids.map((i) => [i, v])) }))}
      />
    ),
  };
}

function TotalsList({
  source,
  changes,
  on,
  set,
}: {
  /** Left out where the text above names the bank already. */
  source?: string;
  changes: TotalChange[];
  on: (c: TotalChange) => boolean;
  set: (ids: string[], v: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const n = changes.filter(on).length;
  const mine = changes.filter((c) => c.mine).length;
  const name = (c: TotalChange) =>
    /^\d{3}$/.test(c.id) ? `${SUBJECT[c.subject].short} (whole subject)` : `${SUBJECT[c.subject].short} ${refLabel(c.id)}`;
  return (
    <div className="totals-pick">
      <p>
        {source && (
          <>
            <b>Question counts from {source}</b>:{' '}
          </>
        )}
        {changes.length} differ from yours
        {n < changes.length && `, ${n} ticked to take over`}
        {mine
          ? mine > 1
            ? ` (${mine} you typed yourself stay as they are unless you tick them)`
            : ' (1 you typed yourself stays as it is unless you tick it)'
          : ''}
        .{' '}
        <button type="button" className="ghost sm" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Hide list' : 'Show list'}
        </button>
      </p>
      {open && (
        <>
          <div className="row">
            <button
              type="button"
              className="ghost sm"
              onClick={() =>
                set(
                  changes.map((c) => c.id),
                  true,
                )
              }
            >
              Tick all
            </button>
            <button
              type="button"
              className="ghost sm"
              onClick={() =>
                set(
                  changes.map((c) => c.id),
                  false,
                )
              }
            >
              Untick all
            </button>
          </div>
          <ul className="ext-list">
            {changes.map((c) => (
              <li key={c.id}>
                <label className="chk">
                  <input type="checkbox" checked={on(c)} onChange={(e) => set([c.id], e.target.checked)} />
                  <span>
                    {name(c)}: {c.from != null ? `${c.from} → ` : ''}
                    <b>{c.to}</b>
                    {c.mine && <span className="sm mut"> · you typed {c.from}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
