/* Sai Hospital service worker: offline support for the installed app and the website.
 *
 * Built by vite.config.ts (pwaServiceWorker), which replaces the two placeholders below with
 * the build's file list and a version id. Not used in development.
 *
 * - App files (JS, CSS, fonts, icons): precached at install, served from the cache.
 * - Pages: network first; offline, the cached app shell (index.html) opens instead.
 * - Public API data (doctors, departments, tests, plans, FAQs…): network first, the last copy
 *   offline. Requests that carry a sign-in (Authorization header) and /auth/* are never cached,
 *   so no patient's private data is stored on the device.
 * - Images (doctor photos…): shown from the cache, refreshed in the background.
 */

const VERSION = '__BUILD_ID__';
const PRECACHE = /** @type {string[]} */ (self.__PRECACHE_MANIFEST__);

const SHELL_CACHE = `sai-shell-${VERSION}`;
const DATA_CACHE = 'sai-data-v1';
const IMAGE_CACHE = 'sai-images-v1';
const MAX_IMAGES = 120;
const NETWORK_TIMEOUT_MS = 6000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) =>
      // One file failing (e.g. a flaky connection) shouldn't block the rest.
      Promise.allSettled(PRECACHE.map((url) => cache.add(new Request(url, { cache: 'reload' })))),
    ),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([SHELL_CACHE, DATA_CACHE, IMAGE_CACHE]);
      const names = await caches.keys();
      await Promise.all(
        names.filter((n) => n.startsWith('sai-') && !keep.has(n)).map((n) => caches.delete(n)),
      );
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (!url.protocol.startsWith('http')) return;

  // Page loads: fresh HTML when online, the cached app shell offline.
  if (request.mode === 'navigate') {
    event.respondWith(navigation(event));
    return;
  }

  const isApi = url.pathname.includes('/api/');
  if (isApi) {
    const isPrivate = request.headers.has('Authorization') || url.pathname.includes('/auth/');
    if (!isPrivate) event.respondWith(networkFirst(request, DATA_CACHE));
    return;
  }

  if (
    url.origin === self.location.origin &&
    (PRECACHE.includes(url.pathname) || url.pathname.startsWith('/assets/'))
  ) {
    event.respondWith(cacheFirst(request));
    return;
  }

  if (request.destination === 'image') {
    event.respondWith(staleWhileRevalidate(request));
  }
});

async function navigation(event) {
  try {
    const preload = await event.preloadResponse;
    if (preload) return preload;
    return await withTimeout(fetch(event.request), NETWORK_TIMEOUT_MS);
  } catch {
    const cache = await caches.open(SHELL_CACHE);
    return (
      (await cache.match('/index.html')) ||
      (await cache.match('/offline.html')) ||
      new Response('You are offline.', { status: 503, headers: { 'Content-Type': 'text/plain' } })
    );
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(SHELL_CACHE);
    cache.put(request, response.clone());
  }
  return response;
}

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const network = fetch(request).then((response) => {
    if (response.ok) cache.put(request, response.clone());
    return response;
  });
  try {
    return await withTimeout(network, NETWORK_TIMEOUT_MS);
  } catch {
    // Offline, or a slow connection: the last copy if there is one, else keep waiting.
    const cached = await cache.match(request);
    return cached || network;
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(IMAGE_CACHE);
  const cached = await cache.match(request);
  const refresh = fetch(request)
    .then(async (response) => {
      // Opaque (cross-origin, no CORS) images are cached too: they still display.
      if (response.ok || response.type === 'opaque') {
        await cache.put(request, response.clone());
        trim(cache, MAX_IMAGES);
      }
      return response;
    })
    .catch(() => cached);
  return cached || refresh;
}

async function trim(cache, max) {
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((key) => cache.delete(key)));
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
