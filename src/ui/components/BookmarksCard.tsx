import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Settings } from '../../domain/types';
import { BOOKMARK_CATEGORIES, bookmarkName, listed, type BookmarkCategory } from '../../engine/bookmarks';
import { ladderCounts } from '../../shared/ladder';
import { useQuestions } from '../../sync/questions';
import Icon from './Icon';
import SetCard from './SetCard';

/** The bookmark categories in ATPLQ: copy the names over once, rename them or leave some out. */
export default function BookmarksCard({ settings, onChange }: { settings: Settings; onChange: (p: Partial<Settings>) => void }) {
  const [note, setNote] = useState<{ id: string; ok: boolean } | null>(null);
  const ladder = useQuestions((s) => s.ladder);
  const q = useMemo(() => ladderCounts(ladder), [ladder]);
  const auto = [bookmarkName(settings, 'later'), bookmarkName(settings, 'last')].filter((x): x is string => !!x);
  const sort = [bookmarkName(settings, 'calc'), bookmarkName(settings, 'chart')].filter((x): x is string => !!x);
  const save = (id: string, v: string | false | undefined) => onChange({ bookmarks: { ...settings.bookmarks, [id]: v } });
  const copy = async (c: BookmarkCategory) => {
    try {
      await navigator.clipboard.writeText(bookmarkName(settings, c.id) ?? c.name);
      setNote({ id: c.id, ok: true });
    } catch {
      setNote({ id: c.id, ok: false });
    }
  };
  const rows = (extra: boolean) => (
    <ul className="bm-list">
      {BOOKMARK_CATEGORIES.filter((c) => !!c.extra === extra).map((c) => {
        const name = bookmarkName(settings, c.id);
        const own = settings.bookmarks?.[c.id];
        return (
          <li key={c.id} className={name ? '' : 'off'}>
            <input
              type="checkbox"
              checked={!!name}
              aria-label={`Use ${c.name}`}
              onChange={(e) => save(c.id, e.target.checked ? undefined : false)}
            />
            <div className="bm-name">
              {c.given ? (
                <b>{c.name}</b>
              ) : (
                <input
                  key={String(own)}
                  defaultValue={own || c.name}
                  maxLength={40}
                  disabled={!name}
                  aria-label={`Your name for ${c.name}`}
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    if (!v) e.target.value = c.name;
                    if ((v || c.name) !== name) save(c.id, v && v !== c.name ? v : undefined);
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                />
              )}
              {c.given ? (
                <span className="sm mut">comes with ATPLQ</span>
              ) : (
                <button type="button" className="sm" disabled={!name} onClick={() => void copy(c)} aria-label={`Copy ${name ?? c.name}`}>
                  {note?.id === c.id && note.ok ? (
                    <>
                      <Icon name="check" /> Copied
                    </>
                  ) : (
                    'Copy'
                  )}
                </button>
              )}
            </div>
            <p className="sm">
              {c.set} <span className="mut">{c.again}.</span>
            </p>
          </li>
        );
      })}
    </ul>
  );
  return (
    <SetCard id="set-bookmarks" title="Bookmarks in ATPLQ" now={settings.autoBookmark || settings.autoSort ? 'set for you' : 'by hand'}>
      <p className="sm mut" style={{ maxWidth: '75ch' }}>
        Guessed? Bookmark the question in ATPLQ as Review later. That is all you mark yourself.{' '}
        <Link to="/guide#bookmarks">How it works</Link>
      </p>
      {auto.length > 0 && (
        <label className="chk bm-auto">
          <input
            type="checkbox"
            checked={!!settings.autoBookmark}
            onChange={(e) => onChange({ autoBookmark: e.target.checked || undefined })}
          />
          <span>
            <b>Set {listed(auto)} for me</b>
            <span className="sm mut">
              The extension or Safari script does it in ATPLQ, in study tests only. Review later is set before you answer and taken back if
              you are wrong.
            </span>
          </span>
        </label>
      )}
      {sort.length > 0 && (
        <label className="chk bm-auto">
          <input type="checkbox" checked={!!settings.autoSort} onChange={(e) => onChange({ autoSort: e.target.checked || undefined })} />
          <span>
            <b>Sort wrong answers into {listed(sort)}</b>
            <span className="sm mut">
              Only what you get wrong in Mass & Balance, Performance, Flight Planning and General Navigation, charts also in Meteorology.
              Out again once it is safe. Create {sort.length > 1 ? 'both categories' : 'the category'} in ATPLQ first.
            </span>
          </span>
        </label>
      )}
      {q.wrong + q.once + q.safe > 0 && (
        <p className="sm">
          <b>Questions you once got wrong:</b> {q.wrong} still wrong · {q.once} right again, not yet safe · {q.safe} safe
        </p>
      )}
      {rows(false)}
      <details className="set-fine">
        <summary>Extra categories, if you like</summary>
        <p className="sm mut">
          Create them in ATPLQ under these names, or your own. Your sets name those that fit the subject; untick the rest.
        </p>
        {rows(true)}
      </details>
      <p className="sm mut" role="status">
        {note && !note.ok ? 'Copying is not allowed here: type the name in ATPLQ instead.' : ''}
      </p>
    </SetCard>
  );
}
