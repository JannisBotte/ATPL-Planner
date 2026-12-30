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
  const used = BOOKMARK_CATEGORIES.filter((c) => bookmarkName(settings, c.id)).length;
  const save = (id: string, v: string | false | undefined) => onChange({ bookmarks: { ...settings.bookmarks, [id]: v } });
  const copy = async (c: BookmarkCategory) => {
    try {
      await navigator.clipboard.writeText(bookmarkName(settings, c.id) ?? c.name);
      setNote({ id: c.id, ok: true });
    } catch {
      setNote({ id: c.id, ok: false });
    }
  };
  return (
    <SetCard id="set-bookmarks" title="Bookmarks in ATPLQ" now={`${used} of ${BOOKMARK_CATEGORIES.length} used`}>
      <p className="sm mut" style={{ maxWidth: '75ch' }}>
        Create these once as your own categories in ATPLQ. Each set then names the ones that fit its subject, and says when to open them
        again. Rename them as you like, or untick what you do not need: your sets follow at once.{' '}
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
              The extension or Safari script does it in ATPLQ after your answer, in study tests only. The other categories stay yours.
            </span>
          </span>
        </label>
      )}
      {q.wrong + q.once + q.safe > 0 && (
        <p className="sm">
          <b>Questions you once got wrong:</b> {q.wrong} still wrong · {q.once} right again, not yet safe · {q.safe} safe
        </p>
      )}
      <ul className="bm-list">
        {BOOKMARK_CATEGORIES.map((c) => {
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
      <p className="sm mut" role="status">
        {note && !note.ok ? 'Copying is not allowed here: type the name in ATPLQ instead.' : ''}
      </p>
    </SetCard>
  );
}
