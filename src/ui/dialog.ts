import { useEffect, useRef, useState, type RefObject } from 'react';

const STOPS =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex="0"]';

/**
 * What a window over the page needs: the focus moves into it, the page behind stands still, Tab stays inside, Escape closes it (when `onEscape`
 * is given), and closing puts the focus back on what opened it.
 */
export function useDialog(box: RefObject<HTMLElement | null>, open: boolean, onEscape?: () => void) {
  const esc = useRef(onEscape);
  // taken while rendering: once the window is there, a field in it may hold the focus already
  const [was, setWas] = useState<{ open: boolean; opener: Element | null }>({ open: false, opener: null });
  if (was.open !== open) setWas({ open, opener: open ? document.activeElement : null });
  const opener = was.opener;
  useEffect(() => {
    esc.current = onEscape;
  });
  useEffect(() => {
    if (!open) return;
    const scroll = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const el = box.current;
    if (el && !el.contains(document.activeElement)) {
      el.tabIndex = -1;
      el.focus({ preventScroll: true });
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && esc.current) {
        e.preventDefault();
        esc.current();
        return;
      }
      if (e.key !== 'Tab' || !box.current) return;
      const stops = [...box.current.querySelectorAll<HTMLElement>(STOPS)].filter((x) => x.getClientRects().length);
      if (!stops.length) return;
      const at = document.activeElement;
      const inside = box.current.contains(at);
      const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
      if (inside && at !== edge) return;
      e.preventDefault();
      (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
    };
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      document.body.style.overflow = scroll;
      if (opener instanceof HTMLElement && opener.isConnected && opener !== document.body) opener.focus({ preventScroll: true });
    };
  }, [box, open, opener]);
}
