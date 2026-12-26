import type { ReactNode } from 'react';
import { pageOf } from '../pages';
import { Link } from 'react-router-dom';
import Icon, { type IconName } from './Icon';

/**
 * The head of a page: title, a line of context and optional actions. With `page`, its icon stands beside
 * the title, and a setup page gets a way back to the overview.
 */
export default function Hero({
  children,
  page,
  icon,
  back,
}: {
  children: ReactNode;
  page?: string;
  icon?: IconName;
  back?: { to: string; label: string };
}) {
  const p = page ? pageOf(page) : undefined;
  const shown = p?.icon ?? icon;
  const way = back ?? (p && p.group !== 'Daily' ? { to: '/setup', label: 'Setup' } : undefined);
  return (
    <header className={`page-head${shown ? ' with-icon' : ''}`} data-page={p?.to}>
      {shown && (
        <>
          {way && (
            <Link className="eyebrow back" to={way.to}>
              ‹ {way.label}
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
