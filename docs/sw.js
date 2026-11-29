'use strict';

const cacheName = 'radiation-static-v1';
const coreAssets = ['/', '/index.html', '/404.html', '/app.js'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.addAll(coreAssets))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names.filter((name) => name !== cacheName).map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') {
    return;
  }
  if (new URL(request.url).origin !== self.location.origin) {
    return;
  }
  event.respondWith(networkFirst(request));
});

async function networkFirst(request) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) {
      try {
        await cache.put(request, response.clone());
      } catch {
        // cache へ書けなくても network response は返す。
      }
    }
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) {
      return cached;
    }
    if (request.mode === 'navigate') {
      const cachedNavigation = await cache.match(request, { ignoreSearch: true });
      if (cachedNavigation) {
        return cachedNavigation;
      }
      const offlinePage = await cache.match('/404.html');
      if (offlinePage) {
        const headers = new Headers();
        for (const name of [
          'cache-control',
          'content-security-policy',
          'cross-origin-embedder-policy',
          'cross-origin-opener-policy',
          'cross-origin-resource-policy',
          'permissions-policy',
          'referrer-policy',
          'x-content-type-options',
          'x-frame-options',
        ]) {
          const value = offlinePage.headers.get(name);
          if (value) {
            headers.set(name, value);
          }
        }
        headers.set('Content-Type', 'text/html; charset=utf-8');
        return new Response(offlinePage.body, {
          status: 404,
          statusText: 'Not Found',
          headers,
        });
      }
    }
    throw error;
  }
}
