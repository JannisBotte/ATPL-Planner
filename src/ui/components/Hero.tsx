import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Renders page-specific content into the blue header band. */
export default function Hero({ children }: { children: ReactNode }) {
  // the band is rendered in the same pass as the page, so look it up after mounting
  const [el, setEl] = useState<HTMLElement | null>(() => document.getElementById('hero'));
  useEffect(() => setEl(document.getElementById('hero')), []);
  return el ? createPortal(children, el) : null;
}
