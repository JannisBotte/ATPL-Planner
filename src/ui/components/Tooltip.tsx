import { useEffect, useRef, useState } from 'react';

interface Shown {
  text: string;
  x: number;
  y: number;
  below: boolean;
}

/**
 * One tooltip for the whole app: hovering over (or tapping, on a touch screen) an element with
 * `data-tip` shows its text next to it, kept inside the window.
 */
export default function Tooltip() {
  const [tip, setTip] = useState<Shown | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const current = useRef<Element | null>(null);

  useEffect(() => {
    const show = (el: Element) => {
      const text = el.getAttribute('data-tip');
      if (!text) return;
      current.current = el;
      const r = el.getBoundingClientRect();
      const below = r.top < 120;
      setTip({ text, x: r.left + r.width / 2, y: below ? r.bottom + 8 : r.top - 8, below });
    };
    const hide = () => {
      current.current = null;
      setTip(null);
    };
    const tipOf = (t: EventTarget | null) => (t instanceof Element ? t.closest('[data-tip]') : null);
    const over = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const el = tipOf(e.target);
      if (el && el !== current.current) show(el);
      else if (!el && current.current) hide();
    };
    // touch: a tap on a term shows its tip, a tap elsewhere hides it
    const tap = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return;
      // inside a button or link the tap is for that; its tip is for the mouse
      const el = tipOf(e.target);
      if (el && el !== current.current && !el.closest('button, a, summary, select, label')) show(el);
      else hide();
    };
    const focus = (e: FocusEvent) => {
      const el = tipOf(e.target);
      if (el && (e.target as Element).matches(':focus-visible')) show(el);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && hide();
    document.addEventListener('pointerover', over);
    document.addEventListener('pointerdown', tap);
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', hide);
    document.addEventListener('keydown', key);
    window.addEventListener('scroll', hide, { passive: true, capture: true });
    window.addEventListener('resize', hide);
    return () => {
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointerdown', tap);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('keydown', key);
      window.removeEventListener('scroll', hide, { capture: true });
      window.removeEventListener('resize', hide);
    };
  }, []);

  // keep it inside the window once its width is known
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!tip || !box.current) return;
    const w = box.current.offsetWidth;
    setLeft(Math.max(8, Math.min(window.innerWidth - w - 8, tip.x - w / 2)));
  }, [tip]);

  if (!tip) return null;
  return (
    <div
      ref={box}
      className={`tooltip${tip.below ? ' below' : ''}`}
      role="tooltip"
      style={{ left, top: tip.y, transform: tip.below ? undefined : 'translateY(-100%)' }}
    >
      {tip.text}
    </div>
  );
}
