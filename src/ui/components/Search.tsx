import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { assistantAvailable } from '../../assistant/address';
import { openAssistant } from '../assistant';
import { scrollWhenThere } from '../scroll';
import { findPlaces, PLACES, type Place } from '../search';
import Icon from './Icon';

/** Shown before anything is typed: the pages themselves. */
const START = PLACES.filter((p) => !p.id && p.title !== 'Setup');

/** A search button in the app bar (also Ctrl+K or /) that finds pages, settings and guide sections. */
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
      {open && <SearchDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function SearchDialog({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const list = q.trim() ? findPlaces(q) : START;
  useEffect(() => {
    input.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  const go = (p: Place) => {
    onClose();
    navigate(p.to);
    if (p.id) scrollWhenThere(p.id);
    else window.scrollTo(0, 0);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowDown') setSel((i) => Math.min(i + 1, list.length - 1));
    else if (e.key === 'ArrowUp') setSel((i) => Math.max(i - 1, 0));
    else if (e.key === 'Enter' && list[sel]) go(list[sel]);
    else return;
    e.preventDefault();
  };
  return (
    <div className="search-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="search-box card" role="dialog" aria-modal="true" aria-label="Search the planner" onKeyDown={onKey}>
        <div className="search-field">
          <Icon name="search" />
          <input
            ref={input}
            type="search"
            value={q}
            placeholder="Pages, settings, guide…"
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
                key={`${p.to}#${p.id ?? ''}`}
                id={`search-r${i}`}
                role="option"
                aria-selected={i === sel}
                onMouseEnter={() => setSel(i)}
                onClick={() => go(p)}
              >
                <b>{p.title}</b>
                <span className="sm mut">{p.where}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="sm mut search-none">Nothing found. Try another word, or look in the Guide.</p>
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
