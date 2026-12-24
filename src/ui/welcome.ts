/** The welcome window: sign in (or go on without), a nickname, and a short intro to the planner. */
import { create } from 'zustand';
import { loadAccount } from '../sync/accountSync';
import { accountsAvailable } from '../sync/firebaseConfig';

export type WelcomeStep = 'signin' | 'loading' | 'name' | 'tour';

const WELCOMED = 'atplPlanner.welcomed';
const TOURED = 'atplPlanner.toured';

export const toured = () => !!localStorage.getItem(TOURED);
export const setToured = () => localStorage.setItem(TOURED, new Date().toISOString());
export const welcomed = () => !!localStorage.getItem(WELCOMED);
export const setWelcomed = () => localStorage.setItem(WELCOMED, new Date().toISOString());

/** At start: open on sign-in for someone who has no account here and has not chosen to go on without one. */
function firstStep(): WelcomeStep | null {
  if (!accountsAvailable() || loadAccount() || localStorage.getItem(WELCOMED)) return null;
  return 'signin';
}

export const useWelcome = create<{ step: WelcomeStep | null }>(() => ({ step: firstStep() }));

export const openSignIn = () => useWelcome.setState({ step: 'signin' });
export const openTour = () => useWelcome.setState({ step: 'tour' });
export const closeWelcome = () => {
  setWelcomed();
  useWelcome.setState({ step: null });
};
