import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { OPEN_PART } from '../scroll';
import Icon from './Icon';

const phone = typeof window === 'undefined' ? undefined : window.matchMedia?.('(max-width: 759px)');
const usePhone = () =>
  useSyncExternalStore(
    (cb) => (phone?.addEventListener('change', cb), () => phone?.removeEventListener('change', cb)),
    () => !!phone?.matches,
    () => false,
  );

/**
 * One part of Settings or the Guide. On a phone it is a line with what is set now, opened by a tap; on larger screens it is
 * always open. What it holds stays mounted, so nothing typed is lost. Links open it through `goToPart`.
 */
export default function SetCard(props: { id: string; title: ReactNode; now?: string; className?: string; children: ReactNode }) {
  const { id, title, now, className, children } = props;
  const folds = usePhone();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = (e: Event) => (e as CustomEvent<string>).detail === id && setOpen(true);
    document.addEventListener(OPEN_PART, on);
    return () => document.removeEventListener(OPEN_PART, on);
  }, [id]);
  const shut = folds && !open;
  return (
    <section className={`card${className ? ` ${className}` : ''}${folds ? ' folds' : ''}${shut ? ' shut' : ''}`} id={id}>
      <h2>
        {folds ? (
          <button type="button" className="set-fold" aria-expanded={open} onClick={() => setOpen(!open)}>
            <span>{title}</span>
            {shut && now && <span className="set-now">{now}</span>}
            <Icon name="chevron" />
          </button>
        ) : (
          title
        )}
      </h2>
      <div className="set-in" hidden={shut}>
        {children}
      </div>
    </section>
  );
}
