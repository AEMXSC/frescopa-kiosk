/* Fréscopa Roast Bar service worker: keeps the kiosk working offline.
 *  - /api/menu (AEM content via the BFF): network-first, falls back to the last menu
 *  - Product images (EDS media on aem.live): cache-first
 *  - App shell (pages, JS, CSS, fonts): stale-while-revalidate
 * Bump VERSION to force a fresh cache on every kiosk.
 */
const VERSION = 'roast-bar-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const cacheable = (resp) => resp && (resp.ok || resp.type === 'opaque');

async function networkFirst(request) {
  const cache = await caches.open(VERSION);
  try {
    const resp = await fetch(request);
    if (resp.ok) cache.put(request, resp.clone());
    return resp;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw error;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(VERSION);
  const cached = await cache.match(request);
  if (cached) return cached;
  const resp = await fetch(request);
  if (cacheable(resp)) cache.put(request, resp.clone());
  return resp;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(VERSION);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((resp) => {
      if (resp.ok) cache.put(request, resp.clone());
      return resp;
    })
    .catch(() => cached);
  return cached || network;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/menu')) {
    event.respondWith(networkFirst(request));
  } else if (url.hostname.endsWith('.aem.live') && /\/media_[0-9a-f]+\./.test(url.pathname)) {
    event.respondWith(cacheFirst(request));
  } else if (url.origin === self.location.origin) {
    event.respondWith(staleWhileRevalidate(request));
  }
});
