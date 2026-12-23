import { useEffect, useRef, useState } from 'react';

/** A title (may be empty) and its parts of the page: element id and label. */
export type NavGroup = [title: string, parts: [id: string, label: string][]];

/** The part of the page in view: the last one whose top has passed the upper third of the screen. */
function usePartInView(groups: NavGroup[]) {
  const [at, setAt] = useState(groups[0][1][0][0]);
  useEffect(() => {
    const ids = groups.flatMap(([, parts]) => parts.map(([id]) => id));
    const look = () => {
      const end = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      const passed = ids.filter((id) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) < window.innerHeight / 3);
      setAt((end ? ids.at(-1) : passed.at(-1)) ?? ids[0]);
    };
    look();
    window.addEventListener('scroll', look, { passive: true });
    return () => window.removeEventListener('scroll', look);
  }, [groups]);
  return at;
}

/**
 * The parts of a long page, always in reach: beside it, or as a line at the top. Stands in `.set-grid`,
 * next to `.set-body` (plain buttons: the router owns the URL hash). Keep `groups` a constant.
 */
export default function SideNav({ groups }: { groups: NavGroup[] }) {
  const at = usePartInView(groups);
  const bar = useRef<HTMLElement>(null);
  // on a phone the line scrolls sideways: keep the current part visible in it
  useEffect(() => {
    const el = bar.current;
    const b = el?.querySelector<HTMLElement>('[aria-current]');
    if (el && b && el.scrollWidth > el.clientWidth)
      el.scrollTo({ left: b.offsetLeft - (el.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' });
  }, [at]);
  return (
    <nav className="jump-bar" aria-label="Parts of this page" ref={bar}>
      {groups.map(([title, parts]) => (
        <div key={title} className="jump-group">
          {title && <span className="jump-title">{title}</span>}
          {parts.map(([id, label]) => (
            <button
              key={id}
              className="jump"
              aria-current={at === id || undefined}
              onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            >
              {label}
            </button>
          ))}
        </div>
      ))}
    </nav>
  );
}
