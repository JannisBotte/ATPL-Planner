import type { ReactNode } from 'react';
import { GROUPS, pageOf } from '../pages';
import Icon from './Icon';

/**
 * The head of a page: title, a line of context and optional actions. With `page`, it also names the
 * part of the planner the page belongs to and shows its icon, so every page says what it is for.
 */
export default function Hero({ children, page }: { children: ReactNode; page?: string }) {
  const p = page ? pageOf(page) : undefined;
  return (
    <header className={`page-head${p ? ' with-icon' : ''}`}>
      {p && (
        <>
          <span className="page-icon" aria-hidden="true">
            <Icon name={p.icon} />
          </span>
          <span className="eyebrow">{GROUPS.find((g) => g.id === p.group)?.title}</span>
        </>
      )}
      {children}
    </header>
  );
}
