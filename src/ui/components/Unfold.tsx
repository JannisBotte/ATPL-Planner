import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { slide, still } from '../motion';

/** What a tap folds out: it opens and closes smoothly. The content is made only while it is to be seen. */
export default function Unfold({
  open,
  id,
  className,
  children,
}: {
  open: boolean;
  id?: string;
  className?: string;
  children: () => ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(open);
  const was = useRef(open);
  if (open && !shown) setShown(true);
  useLayoutEffect(() => {
    if (was.current === open) return;
    was.current = open;
    const el = box.current;
    if (!el || still()) {
      setShown(open);
      return;
    }
    const running = el.getAnimations()[0];
    const from = running || !open ? el.offsetHeight : 0;
    running?.cancel();
    const move = slide(el, from, open ? el.offsetHeight : 0, open);
    if (!open) move.onfinish = () => setShown(false);
  }, [open]);
  if (!shown) return null;
  return (
    <div ref={box} inert={!open} className="unfold">
      <div id={id} className={className}>
        {children()}
      </div>
    </div>
  );
}
