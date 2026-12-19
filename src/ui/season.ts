import { useSyncExternalStore } from 'react';
import { today } from '../domain/dates';
import { isChristmas } from '../domain/season';

/** The Christmas look: on by itself in the season, unless turned off on this device. Not synced. */
const KEY = 'atplPlanner.xmas';
const EVENT = 'atpl-xmas';

export const inSeason = () => isChristmas(today());

export function xmasWanted(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

/** Puts the class on the page when it is the season and the look is wanted; ends by itself on 7 January. */
export function applySeason() {
  document.documentElement.classList.toggle('xmas', inSeason() && xmasWanted());
}

export function setXmas(on: boolean) {
  try {
    if (on) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, 'off');
  } catch {
    /* private mode: it still applies for this visit */
  }
  applySeason();
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

export const useXmas = () => useSyncExternalStore(subscribe, xmasWanted, () => true);
