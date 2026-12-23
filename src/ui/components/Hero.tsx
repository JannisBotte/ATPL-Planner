import type { ReactNode } from 'react';
import { pageOf } from '../pages';
import { Link } from 'react-router-dom';
import Icon, { type IconName } from './Icon';

/**
 * The head of a page: title, a line of context and optional actions. With `page`, its icon stands beside
 * the title, and a setup page gets a way back to the overview.
 */
export default function Hero({ children, page, icon }: { children: ReactNode; page?: string; icon?: IconName }) {
  const p = page ? pageOf(page) : undefined;
  const shown = p?.icon ?? icon;
  return (
    <header className={`page-head${shown ? ' with-icon' : ''}`} data-page={p?.to}>
      {shown && (
        <>
          {p && p.group !== 'Daily' && (
            <Link className="eyebrow back" to="/setup">
              ‹ Setup
            </Link>
          )}
          <span className="page-icon" aria-hidden="true">
            <Icon name={shown} />
          </span>
        </>
      )}
      {children}
    </header>
  );
}
