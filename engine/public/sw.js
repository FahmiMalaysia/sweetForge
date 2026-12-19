/*
 * SweetForge offline shell.
 *
 * Lets /play and /game-hub open with no network after they were opened once
 * online. Installed games are read from IndexedDB by the page itself, so this
 * worker only has to keep the HTML/JS shell available.
 *
 * Never cached: /api/*, /storage/* (quota-bearing requests) and the play cache
 * entries, which the page manages itself.
 */
// v3: bump untuk memastikan refresh tab sedia ada terus tarik HTML terkini
// dari server (cache: 'no-store') sambil mengekalkan PKG_CACHE & data user.
const SHELL_CACHE = 'sf-shell-v3';
const PKG_CACHE = 'sf-play-packages-v1'; // owned by app/play/page.tsx
const SHELL_URLS = ['/', '/play', '/game-hub/index.html'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await Promise.all(SHELL_URLS.map((u) => cache.add(u).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL_CACHE, PKG_CACHE]);
    for (const key of await caches.keys()) {
      if (!keep.has(key)) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

function neverCache(url) {
  return (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/storage/') ||
    url.pathname.startsWith('/__sf-package/')
  );
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || neverCache(url)) return;

  // Content-hashed build assets never change for a given URL → cache-first.
  if (url.pathname.includes('/_next/static/')) {
    event.respondWith(cacheFirst(req));
    return;
  }
  // HTML pages (and the explorer iframe document) → network-first, fall back
  // to the cached copy so the app opens offline.
  if (req.mode === 'navigate' || req.destination === 'iframe' || req.destination === 'document') {
    event.respondWith(networkFirst(url));
  }
});

async function cacheFirst(req) {
  const cache = await caches.open(SHELL_CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

async function networkFirst(url) {
  // Key by pathname only: /play?game=X is one shell page, not one per game.
  const key = url.origin + url.pathname;
  const cache = await caches.open(SHELL_CACHE);
  try {
    const res = await fetch(url.href, { cache: 'no-store' });
    if (res.ok) cache.put(key, res.clone());
    return res;
  } catch {
    const hit = await cache.match(key);
    return hit || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
  }
}
