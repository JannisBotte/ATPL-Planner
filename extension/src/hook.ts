/**
 * Runs inside the bank's page (main world, before its own scripts) and passes on copies of the JSON
 * the web app loads for itself, so the extension can read figures that are not on screen as tables.
 * It makes no requests of its own and changes nothing. Only the path of each address is passed on,
 * never its query string (which can hold tokens).
 */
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

function pass(url: string, body: unknown) {
  let data = body;
  if (typeof body === 'string') {
    if (body.length > MAX) return;
    const t = body.trimStart();
    if (t[0] !== '{' && t[0] !== '[') return;
    try {
      data = JSON.parse(body);
    } catch {
      return;
    }
  }
  if (data === null || typeof data !== 'object') return;
  try {
    window.postMessage({ type: NET_TYPE, url: where(url), data }, location.origin);
  } catch {
    // not cloneable: ignore
  }
}

const origFetch = window.fetch;
window.fetch = async function (this: unknown, ...args: Parameters<typeof fetch>) {
  const res = await origFetch.apply(this, args);
  try {
    const type = res.headers.get('content-type') ?? '';
    if (/json|text\/plain/.test(type))
      res
        .clone()
        .text()
        .then((t) => pass(res.url, t))
        .catch(() => {});
  } catch {
    // never disturb the page
  }
  return res;
} as typeof fetch;

const origOpen = XMLHttpRequest.prototype.open;
const origSend = XMLHttpRequest.prototype.send;
const urls = new WeakMap<XMLHttpRequest, string>();
XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...args: unknown[]) {
  urls.set(this, String(args[1]));
  return (origOpen as (...a: unknown[]) => void).apply(this, args);
} as typeof XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.send = function (this: XMLHttpRequest, ...args: Parameters<XMLHttpRequest['send']>) {
  this.addEventListener('load', () => {
    try {
      const url = this.responseURL || urls.get(this) || '';
      if (this.responseType === 'json') pass(url, this.response);
      else if (this.responseType === '' || this.responseType === 'text') pass(url, this.responseText);
    } catch {
      // never disturb the page
    }
  });
  return origSend.apply(this, args);
};
export {};
