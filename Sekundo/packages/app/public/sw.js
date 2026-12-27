/**
 * Sekundo — Sovereign Offline Service Worker
 *
 * Caches:
 * 1. App shell & static vendor assets (`sekundo-shell-v1`)
 * 2. Seen OpenStreetMap tiles (`sekundo-osm-tiles-v1`) for offline field operation
 *
 * Zero telemetry, zero external analytics.
 */

const SHELL_CACHE = 'sekundo-shell-v6';
const TILE_CACHE = 'sekundo-osm-tiles-v2';
const MAX_TILE_CACHE_ENTRIES = 300;

const BASE_PATH = self.location.pathname.replace(/\/sw\.js$/, '') || '';

const PRECACHE_URLS = [
  `${BASE_PATH}/`,
  `${BASE_PATH}/pdfjs/pdf.min.mjs`,
  `${BASE_PATH}/pdfjs/pdf.worker.min.mjs`,
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE_URLS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (k) =>
                (k.startsWith('sekundo-shell-') && k !== SHELL_CACHE) ||
                (k.startsWith('sekundo-osm-tiles-') && k !== TILE_CACHE)
            )
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

const ALLOWED_TILE_HOSTS = new Set([
  'tile.openstreetmap.org',
  'a.tile.openstreetmap.org',
  'b.tile.openstreetmap.org',
  'c.tile.openstreetmap.org',
  'a.tile.openstreetmap.fr',
  'b.tile.openstreetmap.fr',
  'c.tile.openstreetmap.fr',
  'tile.openstreetmap.de',
]);

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Cache-first for OSM & fallback street tiles (strict exact-host allowlist; only cache HTTP 200 ok)
  if (url.protocol === 'https:' && ALLOWED_TILE_HOSTS.has(url.hostname)) {
    event.respondWith(
      caches.open(TILE_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached && cached.ok) return cached;
        try {
          const networkResp = await fetch(req);
          if (networkResp && networkResp.ok) {
            cache.put(req, networkResp.clone()).then(async () => {
              const keys = await cache.keys();
              if (keys.length > MAX_TILE_CACHE_ENTRIES) {
                const excess = keys.slice(0, keys.length - MAX_TILE_CACHE_ENTRIES);
                await Promise.all(excess.map((k) => cache.delete(k)));
              }
            }).catch(() => {});
          }
          return networkResp;
        } catch {
          return cached || Response.error();
        }
      })
    );
    return;
  }

  // Never intercept or cache API, A2A, signaling, capability blobs, short links, SW, or URLs with credentials
  // MEDIUM-03 Fix: Strip BASE_PATH before prefix checks so subpath deployments never bypass exclusions
  const relPath =
    BASE_PATH && url.pathname.startsWith(BASE_PATH)
      ? url.pathname.slice(BASE_PATH.length) || '/'
      : url.pathname;
  if (
    url.origin === self.location.origin &&
    (relPath.startsWith('/api/') ||
      relPath.startsWith('/a2a/') ||
      relPath.startsWith('/signal/') ||
      relPath.startsWith('/share/') ||
      relPath.startsWith('/s/') ||
      relPath === '/view' ||
      relPath.startsWith('/view/') ||
      relPath === '/drive' ||
      relPath.startsWith('/drive/') ||
      relPath.startsWith('/webhooks/') ||
      relPath.endsWith('/sw.js') ||
      url.searchParams.has('api_key') ||
      url.searchParams.has('token') ||
      url.searchParams.has('access_token') ||
      url.searchParams.has('code') ||
      url.searchParams.has('state') ||
      url.searchParams.has('fileId') ||
      url.searchParams.has('data') ||
      url.searchParams.has('r') ||
      url.searchParams.has('w'))
  ) {
    return;
  }

  // Network-first with cache fallback for same-origin navigation & static assets
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((resp) => {
          const cc = (resp?.headers?.get('cache-control') || '').toLowerCase();
          if (resp && resp.ok && !resp.redirected && !cc.includes('no-store') && !cc.includes('private')) {
            const clone = resp.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(req, clone)).catch(() => {});
          }
          return resp;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          return cached || (await caches.match(`${BASE_PATH}/`)) || caches.match('/');
        })
    );
  }
});
