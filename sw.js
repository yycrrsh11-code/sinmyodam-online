const CACHE_NAME = 'sinmyodam-game-v1';
const CACHE_URLS = ['/game', '/game-enhancements.js'];

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('sinmyodam-game-') && name !== CACHE_NAME).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== 'GET') return;

  const isGame = request.mode === 'navigate' && url.pathname === '/game';
  const isEnhancement = url.pathname === '/game-enhancements.js';
  if (!isGame && !isEnhancement) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const key = new Request(isGame ? `${self.location.origin}/game` : `${self.location.origin}/game-enhancements.js`);
    const cached = await cache.match(key);
    if (cached) return cached;

    const response = await fetch(request);
    if (response.ok) {
      // Cache API stores the full streamed response after it completes. If the
      // phone is low on storage, keep the online response and fail gracefully.
      event.waitUntil(cache.put(key, response.clone()).catch(() => {}));
    }
    return response;
  })());
});
