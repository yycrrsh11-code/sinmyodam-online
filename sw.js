// v9 clears custom motion atlases and restores the bundled V64 character motions.
const CACHE_NAME = 'sinmyodam-game-v13';
const MOTION_CACHE = 'sinmyodam-character-motions-v4';
const CACHE_URLS = ['/game', '/game-enhancements.js'];

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name =>
      (name.startsWith('sinmyodam-game-') && name !== CACHE_NAME) ||
      (name.startsWith('sinmyodam-character-motions-') && name !== MOTION_CACHE)
    ).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== 'GET') return;

  const isGame = request.mode === 'navigate' && url.pathname === '/game';
  const isEnhancement = url.pathname === '/game-enhancements.js';
  const isCharacterMotion = url.pathname === '/character-motion-overrides.js' || /^\/assets\/motions\/(male|female)\/(idle|walk|attack|hit|death)\.webp$/.test(url.pathname);
  if (!isGame && !isEnhancement && !isCharacterMotion) return;

  event.respondWith((async () => {
    const cache = await caches.open(isCharacterMotion ? MOTION_CACHE : CACHE_NAME);
    const key = new Request(isGame ? `${self.location.origin}/game` : isEnhancement ? `${self.location.origin}/game-enhancements.js` : request.url);
    // The enhancement is small and contains loader/game fixes that change
    // between deployments. Always try the live version first so an installed
    // service worker cannot pin a stale 94% loader indefinitely.
    if (isEnhancement) {
      try {
        const response = await fetch(request, { cache: 'no-store' });
        if (response.ok) event.waitUntil(cache.put(key, response.clone()).catch(() => {}));
        return response;
      } catch (error) {
        const fallback = await cache.match(key);
        if (fallback) return fallback;
        throw error;
      }
    }
    if (isGame) {
      // Online game navigation must see the latest server HTML; keep a cached
      // copy only as an offline fallback for mobile clients.
      try {
        const response = await fetch(request, { cache: 'no-store' });
        if (response.ok) event.waitUntil(cache.put(key, response.clone()).catch(() => {}));
        return response;
      } catch (error) {
        const fallback = await cache.match(key);
        if (fallback) return fallback;
        throw error;
      }
    }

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
