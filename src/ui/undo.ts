import { create } from 'zustand';

/** How long a change can be taken back at a tap. */
export const UNDO_MS = 8000;

interface UndoStore {
  offer: { id: number; text: string; undo: () => void } | null;
  close: () => void;
}
export const useUndo = create<UndoStore>()((set) => ({ offer: null, close: () => set({ offer: null }) }));

let count = 0;
/** Says what was just done and offers to take it back. A newer offer replaces an older one. */
export const offerUndo = (text: string, undo: () => void) => useUndo.setState({ offer: { id: ++count, text, undo } });
