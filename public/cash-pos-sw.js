// Offline Service Worker for Usman Cloth Rehra - Cash & Inventory POS
const CACHE_NAME = 'usman-cash-pos-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  event.respondWith(
    fetch(event.request).catch(async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(event.request);
      if (cached) return cached;
      if (event.request.mode === 'navigate') {
        const index = await cache.match('/cash-pos.html');
        if (index) return index;
      }
      return new Response('Offline - Usman Cash & Inventory POS running from local cache.', {
        headers: { 'Content-Type': 'text/plain' },
      });
    })
  );
});
