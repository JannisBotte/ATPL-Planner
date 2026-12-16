/**
 * Runs inside the bank's page (main world, before its own scripts) and passes on copies of the JSON
 * the web app loads for itself, so the extension can read figures that are not on screen as tables.
 * It makes no requests of its own and changes nothing. Only the path of each address is passed on,
 * never its query string (which can hold tokens). A plain same-site GET without a query or an
 * Authorization header is marked "replay": the reader may load that same address again later, with
 * the browser's own cookies, to stay current while the tab is open.
 */
import { frames } from './frames';

const NET_TYPE = 'atpl-planner/net';
const MAX = 3_000_000;

function where(url: string): string {
  try {
    const u = new URL(url, location.href);
    return (u.host === location.host ? '' : u.host) + u.pathname;
  } catch {
    return '';
  }
}

/** Same site, GET, no query string, no credentials of its own: safe to load again as it is. */
function replayable(url: string, method: string, authHeader: boolean): string | null {
  try {
    const u = new URL(url, location.href);
    if (u.origin !== location.origin || u.search || method.toUpperCase() !== 'GET' || authHeader) return null;
    return u.pathname;
  } catch {
    return null;
  }
}

function hasAuth(h: HeadersInit | undefined): boolean {
  if (!h) return false;
  try {
    return new Headers(h).has('authorization');
  } catch {
    return false;
  }
}

function pass(url: string, body: unknown, replay: string | null = null) {
  let data = body;
  if (typeof body === 'string') {
    if (body.length > MAX) return;
    const t = body.trimStart();
    if (/^\d{1,9}\n/.test(t)) {
      const { items } = frames(t);
      if (items.length) send(url, items, null);
      return;
    }
    if (t[0] !== '{' && t[0] !== '[') return;
    try {
      data = JSON.parse(body);
    } catch {
      return;
    }
  }
  send(url, data, replay);
}

function send(url: string, data: unknown, replay: string | null) {
  if (data === null || typeof data !== 'object') return;
  try {
    window.postMessage({ type: NET_TYPE, url: where(url), data, replay }, location.origin);
  } catch {
    // not cloneable: ignore
  }
}

const origFetch = window.fetch;
window.fetch = async function (this: unknown, ...args: Parameters<typeof fetch>) {
  const res = await origFetch.apply(this, args);
  try {
    const [input, init] = args;
    const req = input instanceof Request ? input : null;
    const replay = replayable(res.url, init?.method ?? req?.method ?? 'GET', hasAuth(init?.headers) || !!req?.headers.has('authorization'));
    const type = res.headers.get('content-type') ?? '';
    if (/json|text\/plain/.test(type))
      res
        .clone()
        .text()
        .then((t) => pass(res.url, t, replay))
        .catch(() => {});
  } catch {
    // never disturb the page
  }
  return res;
} as typeof fetch;

const origOpen = XMLHttpRequest.prototype.open;
const origSend = XMLHttpRequest.prototype.send;
const origHeader = XMLHttpRequest.prototype.setRequestHeader;
const urls = new WeakMap<XMLHttpRequest, string>();
const info = new WeakMap<XMLHttpRequest, { method: string; auth: boolean }>();
XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...args: unknown[]) {
  urls.set(this, String(args[1]));
  info.set(this, { method: String(args[0] ?? 'GET'), auth: false });
  return (origOpen as (...a: unknown[]) => void).apply(this, args);
} as typeof XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.setRequestHeader = function (this: XMLHttpRequest, name: string, value: string) {
  if (name.toLowerCase() === 'authorization') {
    const i = info.get(this);
    if (i) i.auth = true;
  }
  return origHeader.call(this, name, value);
};
XMLHttpRequest.prototype.send = function (this: XMLHttpRequest, ...args: Parameters<XMLHttpRequest['send']>) {
  // streamed answers (long-lived channels) are read as they arrive, frame by frame
  let used = 0;
  const stream = () => {
    try {
      if (this.readyState < 3 || !(this.responseType === '' || this.responseType === 'text')) return;
      const text = this.responseText;
      if (used === 0 && !/^\s*\d{1,9}\n/.test(text)) return;
      if (text.length - used > MAX) return;
      const f = frames(text.slice(used));
      used += f.used;
      if (f.items.length) send(this.responseURL || urls.get(this) || '', f.items, null);
    } catch {
      // never disturb the page
    }
  };
  this.addEventListener('progress', stream);
  this.addEventListener('load', () => {
    try {
      const url = this.responseURL || urls.get(this) || '';
      const i = info.get(this);
      const replay = replayable(url, i?.method ?? 'GET', !!i?.auth);
      if (this.responseType === 'json') pass(url, this.response, replay);
      else if (this.responseType === '' || this.responseType === 'text') {
        if (/^\s*\d{1,9}\n/.test(this.responseText)) stream();
        else pass(url, this.responseText, replay);
      }
    } catch {
      // never disturb the page
    }
  });
  return origSend.apply(this, args);
};
