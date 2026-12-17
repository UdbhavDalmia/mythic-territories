const CACHE_NAME = 'mythic-cache-v4';
const PRECACHE_URLS = [
  '/fonts/almendra-sc-latin.woff2',
  '/fonts/rye-latin.woff2',
  '/site.webmanifest'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && response.type === 'basic') {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response.clone());
  }
  return response;
}

async function staleWhileRevalidate(request) {
  const cached = await caches.match(request);
  const update = fetch(request, { cache: 'no-cache' })
    .then(async (response) => {
      if (response.ok && response.type === 'basic') {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    })
    .catch((error) => {
      if (cached) return cached;
      throw error;
    });
  return cached || update;
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/fonts/')) {
    event.respondWith(cacheFirst(event.request));
    return;
  }

  if (
    url.pathname.startsWith('/images/') ||
    url.pathname.startsWith('/units/') ||
    url.pathname.startsWith('/badges/') ||
    url.pathname.startsWith('/sounds/')
  ) {
    event.respondWith(staleWhileRevalidate(event.request));
    return;
  }

  // Navigation, manifests, and API-like requests remain network-first so a
  // previous deployment cannot pin stale application code.
  event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));
});
