/** Loading a timetable calendar link: directly, or through the browser extension when the site blocks it. */
import { FETCH_TYPE, type FetchReply } from '../shared/schema';

export const normaliseUrl = (url: string) => url.trim().replace(/^webcals?:\/\//i, 'https://');

const looksLikeCalendar = (t: string) => /BEGIN:VCALENDAR/i.test(t);

function viaExtension(url: string, timeout = 8000): Promise<string> {
  return new Promise((resolve, reject) => {
    const id = Math.random().toString(36).slice(2);
    const done = (fn: () => void) => {
      clearTimeout(timer);
      window.removeEventListener('message', onMsg);
      fn();
    };
    const onMsg = (ev: MessageEvent) => {
      const r = ev.data as FetchReply;
      if (ev.source !== window || ev.origin !== location.origin || r?.type !== `${FETCH_TYPE}/reply` || r.id !== id) return;
      done(() => (r.ok && r.text ? resolve(r.text) : reject(new Error(r.error || 'The extension could not load the link.'))));
    };
    const timer = setTimeout(() => done(() => reject(new Error('no extension'))), timeout);
    window.addEventListener('message', onMsg);
    window.postMessage({ type: FETCH_TYPE, id, url }, location.origin);
  });
}

/** The calendar text behind a link. Throws an error with a message for the user. */
export async function fetchCalendar(link: string): Promise<string> {
  const url = normaliseUrl(link);
  if (!/^https:\/\//i.test(url)) throw new Error('The link has to start with https:// or webcal://.');
  try {
    const r = await fetch(url, { cache: 'no-store' });
    if (r.ok) {
      const t = await r.text();
      if (looksLikeCalendar(t)) return t;
      throw new Error('This link does not lead to a calendar (.ics).');
    }
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('This link')) throw e;
    // blocked by the browser (CORS) or offline: try the extension
  }
  try {
    const t = await viaExtension(url);
    if (looksLikeCalendar(t)) return t;
    throw new Error('This link does not lead to a calendar (.ics).');
  } catch (e) {
    if (e instanceof Error && e.message !== 'no extension') throw e;
    throw new Error(
      'The browser blocked this link. Install the ATPL Planner extension (see Guide) and try again, or download the calendar as an .ics file and import the file.',
    );
  }
}
