import { useMemo, useState } from 'react';
import { fmtDate } from '../../domain/dates';
import { SUBJECT } from '../../domain/syllabus';
import type { Bank } from '../../domain/types';
import { suspectReasons } from '../../import/checkResults';
import { snapshot, useStore } from '../../store/useStore';
import { BANK_LABEL } from '../labels';
import { offerUndo } from '../undo';
import Icon from './Icon';

/**
 * Every result that came from the extension, to check and clean up: the ones that look wrong are
 * flagged and ticked, removing takes them out of History, Progress and the plan (and they are not offered again).
 */
export default function ExtensionCheck() {
  const store = useStore();
  const removeLogs = useStore((s) => s.removeLogs);
  const restoreLogs = useStore((s) => s.restoreLogs);
  const [bank, setBank] = useState<Bank | ''>('');
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<Record<string, boolean>>({});
  const state = snapshot(store);
  const rows = useMemo(
    () =>
      state.logs
        .filter((l) => l.source === 'extension')
        .map((l) => ({ l, why: suspectReasons(state, l) }))
        .sort((a, b) => (b.l.date + (b.l.at ?? '')).localeCompare(a.l.date + (a.l.at ?? ''))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store.logs, store.settings.planStart],
  );
  if (!rows.length) return null;
  const flagged = rows.filter((r) => r.why.length).length;
  const shown = rows.filter((r) => !bank || r.l.bank === bank);
  const on = (id: string, why: string[]) => pick[id] ?? why.length > 0;
  const chosen = shown.filter((r) => on(r.l.id, r.why)).map((r) => r.l.id);

  return (
    <section className={`card ext-check${flagged ? ' has-flags' : ' fine'}`}>
      <div className="shd">
        <h2>
          <Icon name={flagged ? 'alert' : 'check'} />{' '}
          {flagged ? 'Results from the extension' : `${rows.length} results from the extension, none look wrong`}
        </h2>
        <button className="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Close' : 'Check them'}
        </button>
      </div>
      {flagged > 0 && (
        <p className="sm mut">
          <b className="bad">
            {flagged} look{flagged === 1 ? 's' : ''} wrong
          </b>{' '}
          of {rows.length}. Open the list: what is ticked and removed is gone from History, Progress and the plan, and is not offered again.
        </p>
      )}
      {open && !flagged && <p className="sm mut">Tick any you do not trust and remove them.</p>}
      {open && (
        <>
          <div className="row wrap" style={{ margin: '8px 0' }}>
            <div className="seg" role="group" aria-label="Bank">
              {(['freetas', 'atplq', ''] as const).map((b) => (
                <button key={b || 'all'} type="button" aria-pressed={bank === b} onClick={() => setBank(b)}>
                  {b ? BANK_LABEL[b] : 'Both'}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="ghost"
              onClick={() => setPick({ ...pick, ...Object.fromEntries(shown.map((r) => [r.l.id, true])) })}
            >
              Tick all shown
            </button>
            <button
              type="button"
              className="ghost"
              onClick={() => setPick({ ...pick, ...Object.fromEntries(shown.map((r) => [r.l.id, false])) })}
            >
              Untick all shown
            </button>
          </div>
          <ul className="ext-list">
            {shown.map(({ l, why }) => (
              <li key={l.id} className={why.length ? 'flag' : ''}>
                <label className="chk">
                  <input type="checkbox" checked={on(l.id, why)} onChange={(e) => setPick({ ...pick, [l.id]: e.target.checked })} />
                  <span>
                    <b>
                      {fmtDate(l.date)} · {BANK_LABEL[l.bank]} · {SUBJECT[l.subject]?.short ?? l.subject} {l.topics.join(', ')}
                    </b>
                    <br />
                    <span className="sm">
                      {l.questions} questions{l.pct != null ? ` · ${l.pct} %` : ''}
                      {l.name ? ` · ${l.name}` : ''}
                    </span>
                    {why.length > 0 && <span className="sm bad"> · {why.join('; ')}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="row">
            <button
              className="danger"
              disabled={!chosen.length}
              onClick={() => {
                const back = state.logs.filter((l) => chosen.includes(l.id));
                removeLogs(chosen);
                setPick({});
                offerUndo(`${chosen.length} result${chosen.length > 1 ? 's' : ''} removed.`, () => restoreLogs(back));
              }}
            >
              Remove ticked ({chosen.length})
            </button>
          </div>
        </>
      )}
    </section>
  );
}
