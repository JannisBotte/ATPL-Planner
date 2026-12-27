import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { assistantAvailable } from '../../assistant/address';
import { today } from '../../domain/dates';
import { PASS_MARK, SAFE_MARK, SUBJECT } from '../../domain/syllabus';
import { buildModel } from '../../engine/model';
import { openAssistant } from '../assistant';
import { usePlanner } from '../hooks';
import { subjectGroup } from '../labels';
import { scrollWhenThere } from '../scroll';
import { dayPlace, examPlaces, findPlaces, PLACES, practisePlaces, SYLLABUS_PLACES, type Place } from '../search';
import { useDialog } from '../dialog';
import Icon, { type IconName } from './Icon';

/** Shown before anything is typed: the pages themselves. */
const START = PLACES.filter((p) => !p.id && p.title !== 'Setup');

/** A search button in the app bar (also Ctrl+K or /) that finds subjects, topics, days, exams, pages, settings and guide sections. */
export default function Search() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable="true"]');
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey)) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <>
      <button
        type="button"
        className="ghost theme-toggle search-btn"
        onClick={() => setOpen(true)}
        aria-label="Search the planner"
        title="Search (Ctrl+K)"
      >
        <Icon name="search" />
      </button>
      {/* on the page itself: inside the app bar it would only cover the bar (its blur holds fixed boxes) */}
      {open && createPortal(<SearchDialog onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

const PAGE_ICON: Record<string, IconName> = {
  '/': 'today',
  '/calendar': 'calendar',
  '/subjects': 'progress',
  '/history': 'history',
  '/add': 'plus',
  '/practise': 'play',
  '/timetable': 'timetable',
  '/exams': 'exams',
  '/counts': 'counts',
  '/setup': 'setup',
  '/settings': 'settings',
  '/guide': 'guide',
};

/** What stands before a result: the subject's short name in its colour, or the icon of the page. */
function Mark({ p }: { p: Place }) {
  if (p.subject)
    return (
      <b className="search-mark subj" data-sg={subjectGroup(p.subject)}>
        {SUBJECT[p.subject].short}
      </b>
    );
  return (
    <span className="search-mark">
      <Icon name={p.kind === 'day' ? 'calendar' : (PAGE_ICON[p.to] ?? 'right')} />
    </span>
  );
}

function Score({ v }: { v: number | null }) {
  if (v == null) return null;
  const n = Math.round(v);
  return <b className={`search-score ${n < PASS_MARK ? 'bad' : n >= SAFE_MARK ? 'ok' : 'warn'}`}>{n}&nbsp;%</b>;
}

function SearchDialog({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useDialog(box, true, onClose);
  const navigate = useNavigate();
  const s = usePlanner();
  const model = useMemo(() => buildModel(s, null), [s]);
  const list = useMemo(() => {
    if (!q.trim()) return START;
    const own = practisePlaces(q);
    if (own.length) return own;
    const day = dayPlace(q, today());
    const found = findPlaces(q, [...PLACES, ...examPlaces(s.exams), ...SYLLABUS_PLACES]);
    return day ? [day, ...found.slice(0, 7)] : found;
  }, [q, s.exams]);
  const scoreOf = (p: Place) =>
    p.kind === 'topic' ? model.topics[p.topic!].score : p.kind === 'subject' ? model.subjects[p.subject!].score : null;
  useEffect(() => {
    input.current?.focus();
  }, []);
  useEffect(() => {
    document.getElementById(`search-r${sel}`)?.scrollIntoView({ block: 'nearest' });
  }, [sel]);
  const go = (p: Place) => {
    onClose();
    navigate(p.to);
    if (p.id) scrollWhenThere(p.id);
    else window.scrollTo(0, 0);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') setSel((i) => Math.min(i + 1, list.length - 1));
    else if (e.key === 'ArrowUp') setSel((i) => Math.max(i - 1, 0));
    else if (e.key === 'Enter' && list[sel]) go(list[sel]);
    else return;
    e.preventDefault();
  };
  return (
    <div className="search-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className="search-box card" role="dialog" aria-modal="true" aria-label="Search the planner" onKeyDown={onKey}>
        <div className="search-field">
          <Icon name="search" />
          <input
            ref={input}
            type="search"
            value={q}
            placeholder="Subject, topic, day, page…"
            aria-label="Search"
            aria-controls="search-results"
            aria-activedescendant={list[sel] ? `search-r${sel}` : undefined}
            enterKeyHint="go"
            autoComplete="off"
            onChange={(e) => {
              setQ(e.target.value);
              setSel(0);
            }}
          />
          <button type="button" className="ghost search-close" onClick={onClose}>
            Close
          </button>
        </div>
        {list.length ? (
          <ul className="search-results" id="search-results" role="listbox" aria-label="Results">
            {list.map((p, i) => (
              <li
                key={`${p.to}#${p.id ?? ''}#${p.title}`}
                id={`search-r${i}`}
                role="option"
                aria-selected={i === sel}
                onMouseEnter={() => setSel(i)}
                onClick={() => go(p)}
              >
                <Mark p={p} />
                <span className="search-txt">
                  <b>{p.subject && p.kind === 'subject' ? SUBJECT[p.subject].name : p.title}</b>
                  <span className="sm mut">{p.where}</span>
                </span>
                <Score v={scoreOf(p)} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="sm mut search-none">Nothing found. Try a subject, a topic number like 050-02, a day like 15 Jan, or a page.</p>
        )}
        {assistantAvailable() && q.trim() && (
          <button
            type="button"
            className="ghost search-ask"
            onClick={() => {
              onClose();
              openAssistant(q);
            }}
          >
            <Icon name="chat" />
            <span>Ask the planner: “{q.trim()}”</span>
          </button>
        )}
      </div>
    </div>
  );
}
