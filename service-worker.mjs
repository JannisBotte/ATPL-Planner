// The offline worker of the planner, written into the build as sw.js by vite.config.ts (plain JS, like build-info.mjs).

/**
 * The worker's source: it keeps the app's own files of this build, so the planner opens without a network.
 * Pages: the network first, else the copy kept. Files with a hash in their name: the copy kept first.
 * version.json, the gist API and calendar links are never touched, so updates and sync work as before.
 * It also shows the reminders the scheduled job sends (see src/push/send.ts).
 */
export function swSource(cache, files) {
  return `// ATPL Planner offline worker, made by the build
const CACHE = ${JSON.stringify(cache)};
const FILES = ${JSON.stringify(files)};
const KEEP = 2; // this build and the one before, for a page still open across an update

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => {
        const ours = keys.filter((k) => k.startsWith('atpl-') && k !== CACHE);
        return Promise.all(ours.slice(0, Math.max(0, ours.length - (KEEP - 1))).map((k) => caches.delete(k)));
      })
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.endsWith('/version.json') || url.pathname.endsWith('/sw.js')) return;
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          // only the app itself, not another file opened by its address (the Safari script)
          if (res.ok && url.href.split(/[?#]/)[0] === self.registration.scope) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put('./', copy));
          }
          return res;
        })
        .catch(() => caches.match('./', { ignoreSearch: true, ignoreVary: true })),
    );
    return;
  }
  e.respondWith(
    caches.match(req, { ignoreSearch: true, ignoreVary: true }).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          // a file of the app loaded later (the PDF reader) is kept too
          if (res.ok && url.pathname.includes('/assets/')) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});

// reminders from the scheduled job (src/push/send.ts): today's open sets
self.addEventListener('push', (e) => {
  let m = {};
  try {
    m = e.data ? e.data.json() : {};
  } catch {}
  const title = m.title || 'ATPL Planner';
  e.waitUntil(
    self.registration.showNotification(title, {
      body: m.body || 'Open the planner to see today’s sets.',
      tag: m.tag || 'atpl-reminder',
      icon: 'icon-192.png',
      badge: 'favicon.png',
      data: { url: m.url || '#/' },
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '#/', self.registration.scope).href;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => c.url.startsWith(self.registration.scope));
      if (open) return open.focus().then((c) => (c && 'navigate' in c ? c.navigate(url) : c)).catch(() => open.focus());
      return self.clients.openWindow(url);
    }),
  );
});
`;
}
