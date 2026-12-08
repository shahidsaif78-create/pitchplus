/*
 * Service worker: caches the app so it works fully offline.
 * When you change ANY file, increase VERSION (and APP_VERSION in app.js).
 * Users then see an "update available" bar inside the app.
 */
const VERSION = '1.4.1';
const CACHE = 'pitchplus-' + VERSION;
const ASSETS = [
  './', './index.html', './style.css', './engine.js', './app.js', './manifest.json',
  './changelog.json', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png'
];

self.addEventListener('install', (e) => {
  // always fetch fresh copies from the network, not the browser's HTTP cache
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => caches.keys())
      .then((keys) => {
        // Activate straight away on first install, or when the phone still has an old
        // version (1.0/1.1) that has no "Update" button – otherwise it would wait forever.
        // Versions with the update bar have caches named "pitchplus-…" and wait for the user to tap Update.
        const hasUpdateBar = keys.some((k) => k.startsWith('pitchplus-') && k !== CACHE);
        if (!self.registration.active || !hasUpdateBar) return self.skipWaiting();
      })
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
  if (e.data === 'GET_VERSION' && e.ports && e.ports[0]) e.ports[0].postMessage({ version: VERSION, cache: CACHE });
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) =>
      hit || fetch(e.request).then((res) => {
        if (res.ok && new URL(e.request.url).origin === location.origin) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      }).catch(() => caches.match('./index.html'))
    )
  );
});
