const APP_SCOPE = self.registration.scope;
const CACHE_NAME = 'courier-jobs-v3-' + APP_SCOPE;
const CACHE_PATTERN = /^courier-jobs-v\d+-/;
const APP_SHELL = [
  './',
  './index.html',
  './styles.css?v=3',
  './app.js?v=3',
  './partners.json',
  './manifest.json',
  './icons/icon.svg',
  './icons/favicon-32.png',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './og-preview.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
    .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key !== CACHE_NAME && CACHE_PATTERN.test(key) && key.replace(CACHE_PATTERN, '') === APP_SCOPE) {
        await caches.delete(key);
      }
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (!url.href.startsWith(APP_SCOPE)) return;

  const networkFirst = request.mode === 'navigate' || url.pathname.endsWith('/') ||
    url.pathname.endsWith('/index.html') || url.pathname.endsWith('/partners.json');

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    if (!networkFirst) {
      const match = await cache.match(request);
      if (match) return match;
    }
    try {
      const response = await fetch(request);
      if (response.ok && response.type === 'basic') {
        await cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    } catch {
      const cached = await cache.match(request);
      if (cached) return cached;
      if (request.mode === 'navigate') {
        return (await cache.match(new URL('index.html', APP_SCOPE).href)) || Response.error();
      }
      return Response.error();
    }
  })());
});
