import { useEffect, useState, type ReactNode } from 'react';
import { OPEN_PART } from '../scroll';
import Icon from './Icon';

/**
 * One part of Settings or the Guide: a line with what is set now, opened by a tap. What it holds stays mounted, so nothing
 * typed is lost. Links open it through `goToPart`.
 */
export default function SetCard(props: { id: string; title: ReactNode; now?: string; className?: string; children: ReactNode }) {
  const { id, title, now, className, children } = props;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = (e: Event) => (e as CustomEvent<string>).detail === id && setOpen(true);
    document.addEventListener(OPEN_PART, on);
    return () => document.removeEventListener(OPEN_PART, on);
  }, [id]);
  const shut = !open;
  return (
    <section className={`card${className ? ` ${className}` : ''} folds${shut ? ' shut' : ''}`} id={id}>
      <h2>
        <button type="button" className="set-fold" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span>{title}</span>
          {shut && now && <span className="set-now">{now}</span>}
          <Icon name="chevron" />
        </button>
      </h2>
      <div className="set-in" hidden={shut}>
        {children}
      </div>
    </section>
  );
}
