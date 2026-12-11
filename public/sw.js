/*
 * SafeRoute service worker.
 * Caches ONLY the app itself (HTML shell, hashed JS/CSS bundles, icons) so
 * SafeRoute opens without a connection. It never intercepts or caches
 * cross-origin requests, so private data (Supabase), locations, routes and
 * map tiles are never stored by the service worker.
 */
const VERSION = 'v2';
const SHELL_CACHE = `saferoute-shell-${VERSION}`;
const ASSET_CACHE = `saferoute-assets-${VERSION}`;
/** Keep in step with the pages marked `prerender` in src/lib/seo.ts. */
const PRERENDERED = new Set(['/', '/about', '/help', '/privacy', '/terms', '/contact']);
const SHELL = ['/app.html', '/manifest.webmanifest', '/favicon.svg', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('saferoute-') && ![SHELL_CACHE, ASSET_CACHE].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // never touch APIs, tiles or private data
  if (url.pathname.startsWith('/borrowed-time')) return; // the game is a separate page; never cache it as SafeRoute's shell

  // Page navigations: network first (always fresh), cached shell when offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            // Public pages are pre-rendered, so keep each under its own path;
            // every other route is the app shell.
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put(PRERENDERED.has(url.pathname) ? url.pathname : '/app.html', copy));
          }
          return res;
        })
        .catch(() => caches.match(url.pathname).then((hit) => hit || caches.match('/app.html'))),
    );
    return;
  }

  // Hashed build assets never change: cache first.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(ASSET_CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })),
    );
    return;
  }

  // Icons, manifest, favicon: serve cached, refresh in the background.
  if (SHELL.includes(url.pathname) || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.match(req).then((hit) => {
        const network = fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }).catch(() => hit);
        return hit || network;
      }),
    );
  }
});
