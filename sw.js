/* =========================================================
   Service worker: caching for a static site.
   - Pages (HTML): network first, so a new deploy shows at once; cached copy when offline.
   - Pinned three.js on jsDelivr: cache first. The version is pinned and every file is
     integrity-checked by the page, so it can never change under us.
   - Our CSS, JS, images and Google Fonts files: stale-while-revalidate.
   Only GET requests, only our own origin plus the two CDNs above, and only complete,
   non-opaque responses are stored. Bump VERSION to drop every old cache.
   ========================================================= */
const VERSION = '2026-12-19-2';
const CACHE = `hr-${VERSION}`;
const PRECACHE = ['/', '/404.html', '/assets/favicon.svg'];
const THREE_CDN = 'https://cdn.jsdelivr.net/npm/three@0.169.0/';
const FONT_ORIGINS = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('hr-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const storable = (res) => res && res.ok && (res.type === 'basic' || res.type === 'cors');

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  const key = new URL(request.url);
  key.search = '';                       // one cached copy per page, whatever the query string
  try {
    const res = await fetch(request);
    if (storable(res)) cache.put(key.href, res.clone());
    return res;
  } catch (err) {
    return (await cache.match(key.href)) || (await cache.match('/')) || Response.error();
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (storable(res)) cache.put(request, res.clone());
  return res;
}

async function staleWhileRevalidate(event) {
  const { request } = event;
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  const update = fetch(request).then((res) => {
    if (storable(res)) cache.put(request, res.clone());
    return res;
  });
  if (hit) {
    event.waitUntil(update.catch(() => {}));
    return hit;
  }
  return update;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (request.mode === 'navigate' && url.origin === self.location.origin) {
    event.respondWith(networkFirst(request));
  } else if (url.href.startsWith(THREE_CDN)) {
    event.respondWith(cacheFirst(request));
  } else if (url.origin === self.location.origin || FONT_ORIGINS.includes(url.origin)) {
    event.respondWith(staleWhileRevalidate(event));
  }
  // anything else goes straight to the network, untouched
});
