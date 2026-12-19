import { useEffect, useState } from 'react';

/**
 * Asks the browser to keep this app's data (results, plans, settings) even when space runs low or the site
 * has not been opened for a while; Safari otherwise may clear it. Chrome and Safari decide without asking;
 * Firefox would show a prompt, so there it is only asked from the button in Settings.
 */
export async function keepStorage(ask = false): Promise<boolean | null> {
  const st = typeof navigator !== 'undefined' ? navigator.storage : undefined;
  if (!st?.persist || !st.persisted) return null;
  try {
    if (await st.persisted()) return true;
    if (!ask && /firefox/i.test(navigator.userAgent)) return false;
    return await st.persist();
  } catch {
    return null;
  }
}

/** Whether the browser keeps the data for good: true, false, or null when it cannot tell. */
export function useStorageKept(): [boolean | null, () => void] {
  const [kept, setKept] = useState<boolean | null>(null);
  useEffect(() => {
    void navigator.storage
      ?.persisted?.()
      .then(setKept)
      .catch(() => setKept(null));
  }, []);
  return [kept, () => void keepStorage(true).then(setKept)];
}
