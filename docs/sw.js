'use strict';

const cacheName = 'radiation-static-v89';
const cachePrefix = 'radiation-static-';
const cacheLimit = 217;
const assetManifestVersion = 100;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(cacheName)
      .then(async (cache) => {
        const response = await fetch('/asset-manifest.json');
        const manifest = await response.json();
        if (manifest.version !== assetManifestVersion) {
          throw new Error('asset manifest version mismatch');
        }
        await cache.addAll(manifest.precache);
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names.filter((name) => name.startsWith(cachePrefix) && name !== cacheName).map((name) => caches.delete(name)),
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


async function trimRuntimeCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= cacheLimit) {
    return;
  }
  const protectedUrls = new Set();
  const manifestResponse = await cache.match('/asset-manifest.json');
  if (manifestResponse) {
    const manifest = await manifestResponse.json();
    for (const asset of manifest.precache) {
      protectedUrls.add(new URL(asset, self.location.origin).href);
    }
  }
  const excess = keys.length - cacheLimit;
  let removed = 0;
  for (const key of keys) {
    if (removed >= excess) {
      break;
    }
    if (protectedUrls.has(key.url)) {
      continue;
    }
    await cache.delete(key);
    removed += 1;
  }
}

async function networkFirst(request) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) {
      try {
        if (!new URL(request.url).search) {
          await cache.put(request, response.clone());
          await trimRuntimeCache(cache);
        }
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
      const canonical = new URL(request.url);
      if (!canonical.pathname.endsWith('/')) {
        canonical.pathname = canonical.pathname.endsWith('/index.html')
          ? canonical.pathname.slice(0, -'index.html'.length)
          : `${canonical.pathname}/`;
        const cachedDirectory = await cache.match(canonical.href, { ignoreSearch: true });
        if (cachedDirectory) {
          return cachedDirectory;
        }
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
