import type { ReactNode } from 'react';

/** The head of a page: title, a line of context and optional actions. */
export default function Hero({ children }: { children: ReactNode }) {
  return <header className="page-head">{children}</header>;
}
