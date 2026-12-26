import type { ReactNode } from 'react';
import { pageOf } from '../pages';
import { Link } from 'react-router-dom';

/**
 * The head of a page: title, a line of context and optional actions. With `page`, a setup page
 * gets a way back to the overview.
 */
export default function Hero({ children, page, back }: { children: ReactNode; page?: string; back?: { to: string; label: string } }) {
  const p = page ? pageOf(page) : undefined;
  const way = back ?? (p && p.group !== 'Daily' ? { to: '/setup', label: 'Setup' } : undefined);
  return (
    <header className="page-head">
      {way && (
        <Link className="eyebrow back" to={way.to}>
          ‹ {way.label}
        </Link>
      )}
      {children}
    </header>
  );
}
