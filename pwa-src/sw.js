// Lunchtime Animator's service worker: keeps the app on the device, so it opens
// and works with no network. build.py fills in VERSION and FILES.
//
// A new version waits until the page says 'go' (src/install.js). It never takes
// over by itself, because the page may load a file later, for an export.
const VERSION = '__VERSION__';
const PREFIX = 'lunchtime-animator-', CACHE = PREFIX + VERSION;     // other apps share this origin: the prefix is ours alone
const FILES = __FILES__;             // [name, its SHA-256]

self.addEventListener('install', (e) => {
  // All the files or none, and each exactly as it was built: a mixture of two
  // versions, while the site is being updated, is refused and tried again later.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map(([f, sha]) => new Request(f, { cache: 'reload', integrity: 'sha256-' + sha })))));
});
self.addEventListener('message', (e) => { if (e.data === 'go') self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE) await caches.delete(k);
    await self.clients.claim();      // the first visit works offline too
  })());
});

const HOME = new URL('./', self.location).pathname;
self.addEventListener('fetch', (e) => {
  const { method, mode, url } = e.request, { origin, pathname } = new URL(url);
  if (method !== 'GET' || origin !== self.location.origin) return;
  const home = mode === 'navigate' && (pathname === HOME || pathname === HOME + 'index.html');
  e.respondWith(caches.match(home ? './' : e.request, { cacheName: CACHE, ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
});
