import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';

/** Renders page-specific content into the blue header band. */
export default function Hero({ children }: { children: ReactNode }) {
  const el = document.getElementById('hero');
  return el ? createPortal(children, el) : null;
}
