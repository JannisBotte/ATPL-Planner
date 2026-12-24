import { useEffect, useState } from 'react';
import { UNDO_MS, useUndo } from '../undo';

/** What was just done, with a button to take it back, for a few seconds (longer while you point at it). */
export default function UndoToast() {
  const { offer, close } = useUndo();
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!offer || held) return;
    const id = setTimeout(close, UNDO_MS);
    return () => clearTimeout(id);
  }, [offer, held, close]);
  return (
    <div className="undo-wrap" role="status">
      {offer && (
        <p
          key={offer.id}
          className="undo-toast"
          onPointerEnter={(e) => e.pointerType === 'mouse' && setHeld(true)}
          onPointerLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
        >
          <span>{offer.text}</span>
          <button
            type="button"
            onClick={() => {
              offer.undo();
              setHeld(false);
              close();
            }}
          >
            Undo
          </button>
        </p>
      )}
    </div>
  );
}
