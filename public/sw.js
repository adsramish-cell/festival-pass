/* Festival Entry Pass — service worker (offline app shell) */
const CACHE_NAME = 'festival-pass-v3';

const ASSETS = [
  '/',
  '/index.html',
  '/admin',
  '/guard',
  '/pickup',
  '/poster',
  '/styles.css',
  '/js/common.js',
  '/js/sha256.js',
  '/js/admin.js',
  '/js/guard.js',
  '/js/pickup.js',
  '/js/poster.js',
  '/vendor/jsQR.js',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // API hamesha network se (offline logic app me hai)
  if (url.pathname.startsWith('/api/')) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(req, { ignoreSearch: true });
      if (cached) return cached;

      try {
        const res = await fetch(req);
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      } catch (err) {
        if (req.mode === 'navigate') {
          const fallback = await cache.match('/');
          if (fallback) return fallback;
        }
        throw err;
      }
    })()
  );
});
