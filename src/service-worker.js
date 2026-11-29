const CACHE = __APP_CACHE__;
const PATHS = __APP_PATHS__;
const JAPANESE_FONTS = __APP_JAPANESE_FONTS__;
const DEFERRED_PATHS = __APP_DEFERRED_PATHS__;
let fontPrecache;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PATHS)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith('subtext-shell-') && key !== CACHE)
      .map((key) => caches.delete(key)),
  )).then(() => self.clients.claim()));
});

self.addEventListener('message', (event) => {
  const port = event.ports[0];
  if (event.data !== 'subtext-precache-japanese-fonts' || !port || event.origin !== self.location.origin) return;

  fontPrecache ??= caches.open(CACHE).then(async (cache) => {
    const missing = [];
    for (const path of JAPANESE_FONTS) {
      if (!await cache.match(path)) missing.push(new Request(path, { mode: 'same-origin', redirect: 'error' }));
    }
    if (missing.length) await cache.addAll(missing);
  }).finally(() => { fontPrecache = undefined; });

  event.waitUntil(fontPrecache.then(() => port.postMessage(true), () => port.postMessage(false)));
});

async function fetchDeferredAsset(request) {
  const cache = await caches.open(CACHE).catch(() => undefined);
  const cached = await cache?.match(request).catch(() => undefined);
  if (cached) return cached;
  const response = await fetch(request, { mode: 'same-origin', redirect: 'error' });
  if (response.ok && !response.redirected && response.status !== 206) {
    await cache?.put(request, response.clone()).catch(() => undefined);
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.search) return;

  if (request.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html')) {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match('/index.html')) ?? Response.error();
    }));
  } else if (DEFERRED_PATHS.includes(url.pathname) && !url.hash && !request.headers.has('range')) {
    event.respondWith(fetchDeferredAsset(request));
  } else if (PATHS.includes(url.pathname) || JAPANESE_FONTS.includes(url.pathname)) {
    event.respondWith(caches.open(CACHE).then(async (cache) =>
      (await cache.match(request)) ?? fetch(request),
    ));
  }
});
