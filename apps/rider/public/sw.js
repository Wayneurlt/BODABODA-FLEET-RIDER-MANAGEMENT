/* EndeshaPay Rider service worker.
 * - Static assets: cache-first (app shell works offline).
 * - API: network-first; only GET /api/v1/me/dashboard is kept so the home screen
 *   can show "your last update" while offline. Nothing else from the API is cached,
 *   and nothing is ever replayed: payments are never submitted offline.
 * - Phone notifications: sw-push.js (shared with the other apps).
 */
importScripts('/sw-push.js'); // phone notifications

const VERSION = 'bm-rider-v2';
const SHELL_CACHE = `${VERSION}-shell`;
const DATA_CACHE = `${VERSION}-data`;
const SHELL = ['/', '/manifest.webmanifest', '/icon.svg', '/icon-192.png'];
const CACHEABLE_API = ['/api/v1/me/dashboard'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  // Sent on logout so the next person on a shared phone never sees cached data.
  if (event.data === 'clear-data') event.waitUntil(caches.delete(DATA_CACHE));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/api/')) {
    if (!CACHEABLE_API.includes(url.pathname)) return; // straight to network
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(DATA_CACHE).then((c) => c.put(url.pathname, copy));
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(url.pathname, { cacheName: DATA_CACHE });
          if (cached) {
            const headers = new Headers(cached.headers);
            headers.set('X-From-Cache', '1');
            return new Response(await cached.blob(), { status: 200, headers });
          }
          return new Response(JSON.stringify({ error: { code: 'OFFLINE', message: "You're offline." } }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          });
        }),
    );
    return;
  }

  // Navigation requests: SPA fallback to cached shell when offline.
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match('/', { cacheName: SHELL_CACHE })));
    return;
  }

  // Static assets: cache-first.
  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && (url.pathname.startsWith('/_nuxt/') || /\.(svg|png|woff2?|css|js)$/.test(url.pathname))) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
