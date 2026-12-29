import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

/** The device asks for less motion: things change at once. */
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const GLIDE = 'cubic-bezier(0.22, 0.8, 0.24, 1)';

/** A box grows from one height to another, or shrinks, and its content fades with it. */
export const slide = (el: HTMLElement, from: number, to: number, open: boolean) =>
  el.animate(
    { height: [`${from}px`, `${to}px`], opacity: open ? [0, 1] : [1, 0], overflow: ['clip', 'clip'] },
    { duration: Math.min(320, 170 + Math.abs(to - from) * 0.25), easing: GLIDE, fill: open ? 'none' : 'forwards' },
  );

/** In a row of choices the mark slides from the old choice to the new one, everywhere at once. */
export function useChoices() {
  useEffect(() => {
    const watch = new MutationObserver((list) => {
      if (still()) return;
      const off = new Map<Element, HTMLElement>();
      const on = new Map<Element, HTMLElement>();
      for (const { target } of list) {
        const button = target as HTMLElement;
        const row = button.closest('.seg');
        if (row) (button.getAttribute('aria-pressed') === 'true' ? on : off).set(row, button);
      }
      for (const [row, to] of on) {
        const from = off.get(row);
        if (!from || from === to) continue;
        const [a, b] = [from.getBoundingClientRect(), to.getBoundingClientRect()];
        if (!b.width) continue;
        to.animate(
          {
            transformOrigin: ['0 0', '0 0'],
            transform: [`translate(${a.left - b.left}px, ${a.top - b.top}px) scaleX(${a.width / b.width})`, 'none'],
          },
          { duration: 260, easing: GLIDE, pseudoElement: '::before' },
        );
      }
    });
    watch.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
    return () => watch.disconnect();
  }, []);
}

/** Every fold (`<details>`) opens and closes smoothly instead of jumping. */
export function useFolds() {
  useEffect(() => {
    const going = new WeakMap<HTMLDetailsElement, { move: Animation; open: boolean }>();
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || still()) return;
      const target = e.target as HTMLElement;
      const summary = target.closest('summary');
      const el = summary?.parentElement;
      // a link or button in the headline does its own thing
      if (!(el instanceof HTMLDetailsElement) || target.closest('a, button, input, select, label')) return;
      e.preventDefault();
      const before = el.offsetHeight;
      const was = going.get(el);
      const open = was ? !was.open : !el.open;
      was?.move.cancel();
      el.open = open;
      const after = el.offsetHeight;
      // closing: the content stays until the fold has shut
      el.open = true;
      const far = Math.abs(after - before);
      if (far < 2) {
        el.open = open;
        return;
      }
      el.classList.add('folding');
      const move = el.animate(
        { height: [`${before}px`, `${after}px`], overflow: ['clip', 'clip'], boxSizing: ['border-box', 'border-box'] },
        { duration: Math.min(320, 170 + far * 0.25), easing: GLIDE },
      );
      el.dataset.fold = open ? 'open' : 'shut';
      going.set(el, { move, open });
      const end = () => {
        if (going.get(el)?.move !== move) return;
        going.delete(el);
        el.open = open;
        el.classList.remove('folding');
        delete el.dataset.fold;
      };
      move.onfinish = end;
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);
}

/** A soft mark behind the page you are on, sliding to the next one: sets --mark-x and --mark-w on the bar. */
export function useMark(bar: RefObject<HTMLElement | null>, path: string) {
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    const put = () => {
      const on = el.querySelector<HTMLElement>('a.active');
      el.style.setProperty('--mark-x', `${on?.offsetLeft ?? 0}px`);
      el.style.setProperty('--mark-w', `${on?.offsetWidth ?? 0}px`);
      // a page behind no tab (the Logbook): no mark
      el.style.setProperty('--mark-o', on ? '1' : '0');
    };
    put();
    // in place first, sliding only from then on: on opening it would come in from the left
    const slide = setTimeout(() => el.classList.add('mark-on'), 600);
    const watch = new ResizeObserver(put);
    watch.observe(el);
    return () => {
      clearTimeout(slide);
      watch.disconnect();
    };
  }, [bar, path]);
}

/** Not a place where a sideways move or an arrow key means something else. */
const OWN_MOVES = 'input, textarea, select, [contenteditable="true"], [role="dialog"], dialog, [role="listbox"], .subj-topics, canvas';

/**
 * Pages that follow each other (a day, the weeks of the calendar): swipe sideways and the page follows the finger, or press the arrow
 * keys. `at` is what is shown now; `go` moves on and says if there is anything there. The step it returns is for the buttons.
 */
export function usePaging(page: RefObject<HTMLElement | null>, at: string, go: (by: 1 | -1) => boolean) {
  const move = useRef(go);
  const from = useRef<1 | -1 | null>(null);
  useEffect(() => {
    move.current = go;
  });
  const step = (by: 1 | -1, x = 0) => {
    const el = page.current;
    if (!el || still()) return void move.current(by);
    if (from.current) return;
    from.current = by;
    const out = el.animate(
      { transform: [`translateX(${x}px)`, `translateX(${x - by * 40}px)`], opacity: [1 - Math.abs(x) / 400, 0] },
      { duration: 110, easing: 'ease-in', fill: 'forwards' },
    );
    out.onfinish = () => {
      if (move.current(by)) return;
      from.current = null;
      out.cancel();
      if (x) el.animate({ transform: [`translateX(${x}px)`, 'none'] }, { duration: 220, easing: GLIDE });
    };
  };
  const stepRef = useRef(step);
  useEffect(() => {
    stepRef.current = step;
  });
  useLayoutEffect(() => {
    const by = from.current;
    const el = page.current;
    if (!by || !el) return;
    from.current = null;
    for (const a of el.getAnimations()) a.cancel();
    el.animate({ transform: [`translateX(${by * 40}px)`, 'none'], opacity: [0, 1] }, { duration: 260, easing: GLIDE });
  }, [at, page]);
  useEffect(() => {
    const el = page.current;
    if (!el) return;
    let start: { x: number; y: number; t: number } | null = null;
    let side = false;
    const back = (x: number) => {
      el.style.transform = '';
      el.style.opacity = '';
      if (x && !still()) el.animate({ transform: [`translateX(${x}px)`, 'none'] }, { duration: 220, easing: GLIDE });
    };
    const down = (e: TouchEvent) => {
      const { clientX: x, clientY: y } = e.touches[0];
      side = false;
      // the edge of the screen belongs to the browser's own way back
      start =
        e.touches.length > 1 || (e.target as HTMLElement).closest(OWN_MOVES) || x < 24 || x > innerWidth - 24
          ? null
          : { x, y, t: e.timeStamp };
    };
    const drag = (e: TouchEvent) => {
      if (!start) return;
      const dx = e.touches[0].clientX - start.x;
      const dy = e.touches[0].clientY - start.y;
      if (!side) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) start = null;
        else if (Math.abs(dx) > 12 && Math.abs(dx) > 1.5 * Math.abs(dy)) side = true;
      }
      if (!side || still()) return;
      el.style.transform = `translateX(${dx * 0.6}px)`;
      el.style.opacity = String(1 - Math.min(0.5, Math.abs(dx * 0.6) / 400));
    };
    const up = (e: TouchEvent) => {
      const s = start;
      start = null;
      if (!s || !side) return;
      side = false;
      const dx = e.changedTouches[0].clientX - s.x;
      const fast = Math.abs(dx) / Math.max(1, e.timeStamp - s.t) > 0.5;
      const x = still() ? 0 : dx * 0.6;
      if (e.type === 'touchend' && (Math.abs(dx) > 90 || (fast && Math.abs(dx) > 35))) {
        el.style.transform = '';
        el.style.opacity = '';
        stepRef.current(dx < 0 ? 1 : -1, x);
      } else back(x);
    };
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        document.querySelector('[aria-modal="true"], dialog:modal')
      )
        return;
      if (e.target instanceof HTMLElement && e.target.closest(OWN_MOVES)) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        stepRef.current(e.key === 'ArrowRight' ? 1 : -1);
      }
    };
    el.classList.add('paging');
    el.addEventListener('touchstart', down, { passive: true });
    el.addEventListener('touchmove', drag, { passive: true });
    el.addEventListener('touchend', up);
    el.addEventListener('touchcancel', up);
    window.addEventListener('keydown', key);
    return () => {
      el.classList.remove('paging');
      el.removeEventListener('touchstart', down);
      el.removeEventListener('touchmove', drag);
      el.removeEventListener('touchend', up);
      el.removeEventListener('touchcancel', up);
      window.removeEventListener('keydown', key);
    };
  }, [page]);
  return (by: 1 | -1) => step(by);
}
