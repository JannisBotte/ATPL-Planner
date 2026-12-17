import type { ReactNode } from 'react';
import { GROUPS, pageOf } from '../pages';
import { Link } from 'react-router-dom';
import Icon from './Icon';

/**
 * The head of a page: title, a line of context and optional actions. With `page`, it also names the
 * part of the planner the page belongs to and shows its icon, so every page says what it is for.
 */
export default function Hero({ children, page }: { children: ReactNode; page?: string }) {
  const p = page ? pageOf(page) : undefined;
  return (
    <header className={`page-head${p ? ' with-icon' : ''}`} data-page={p?.to}>
      {p && (
        <>
          <span className="page-icon" aria-hidden="true">
            <Icon name={p.icon} />
          </span>
          {p.group === 'Daily' ? (
            <span className="eyebrow">{GROUPS.find((g) => g.id === p.group)?.title}</span>
          ) : (
            // a setup page: back to the overview of everything to set up
            <Link className="eyebrow back" to="/setup">
              ‹ Setup
            </Link>
          )}
        </>
      )}
      {children}
    </header>
  );
}
