/** The assistant window: whether it is open, and the conversation until the page is closed (it is never saved). */
import { create } from 'zustand';
import type { Turn } from '../assistant/protocol';

interface AssistantState {
  open: boolean;
  /** A question to ask as soon as the window opens (from the search). */
  first?: string;
  turns: Turn[];
  left?: number;
}

export const useAssistant = create<AssistantState>(() => ({ open: false, turns: [] }));
export const openAssistant = (first?: string) => useAssistant.setState({ open: true, first: first?.trim() || undefined });

const KEY = 'atplPlanner.assistantStudy';
/** Whether plan and scores go along with a question, on this device. */
export const sharesStudy = () => localStorage.getItem(KEY) !== 'off';
export const setSharesStudy = (on: boolean) => localStorage.setItem(KEY, on ? 'on' : 'off');
