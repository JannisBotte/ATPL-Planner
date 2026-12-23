import type { ReactNode } from 'react';
import { pageOf } from '../pages';
import { Link } from 'react-router-dom';
import Icon from './Icon';

/**
 * The head of a page: title, a line of context and optional actions. With `page`, its icon stands beside
 * the title, and a setup page gets a way back to the overview.
 */
export default function Hero({ children, page }: { children: ReactNode; page?: string }) {
  const p = page ? pageOf(page) : undefined;
  return (
    <header className={`page-head${p ? ' with-icon' : ''}`} data-page={p?.to}>
      {p && (
        <>
          {p.group !== 'Daily' && (
            <Link className="eyebrow back" to="/setup">
              ‹ Setup
            </Link>
          )}
          <span className="page-icon" aria-hidden="true">
            <Icon name={p.icon} />
          </span>
        </>
      )}
      {children}
    </header>
  );
}
