/*
 * Offline support. The page is fetched from the network when possible and
 * cached only once the files it needs are cached, so the offline copy always
 * works. Built files under assets/ have hashed names and never change.
 * Change CACHE to throw away everything cached before.
 */
const PREFIX = 'heirloom-';
const CACHE = `${PREFIX}shell-v1`;
const SCOPE = new URL('./', self.location.href);
const SHELL = [
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
].map((path) => new URL(path, SCOPE).href);
// Servers that vary on Origin or encoding must not turn cached files into misses.
const MATCH = { ignoreVary: true };

function assetsOf(html) {
  const urls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((match) => new URL(match[1], SCOPE))
    .filter((url) => url.href.startsWith(`${SCOPE.href}assets/`))
    .map((url) => url.href);
  // cache.addAll rejects the whole batch if a URL appears twice (for example a
  // modulepreload link plus its script tag), which would break offline play.
  return [...new Set(urls)];
}

async function cachePage(response) {
  const cache = await caches.open(CACHE);
  await cache.addAll(assetsOf(await response.clone().text()));
  await cache.put(SCOPE.href, response);
}

async function install() {
  const page = await fetch(SCOPE.href, { cache: 'reload' });
  if (!page.ok) throw new Error(`Page request failed: ${page.status}`);
  await cachePage(page);
  const cache = await caches.open(CACHE);
  await cache.addAll(SHELL);
  await self.skipWaiting();
}

async function activate() {
  // Caches are shared by the whole origin, so only delete our own.
  const names = await caches.keys();
  await Promise.all(
    names
      .filter((name) => name.startsWith(PREFIX) && name !== CACHE)
      .map((name) => caches.delete(name)),
  );
  await self.clients.claim();
}

async function appPage(event) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(event.request);
    if (response.ok) {
      event.waitUntil(cachePage(response.clone()).catch(() => {}));
      return response;
    }
    return (await cache.match(SCOPE.href, MATCH)) ?? response;
  } catch (error) {
    const cached = await cache.match(SCOPE.href, MATCH);
    if (cached) return cached;
    throw error;
  }
}

async function file(event, immutable) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(event.request, MATCH);
  if (cached && immutable) return cached;
  const fresh = fetch(event.request).then(async (response) => {
    if (response.ok) await cache.put(event.request, response.clone());
    return response;
  });
  if (!cached) return fresh;
  // Serve what we have now and refresh it for next time.
  event.waitUntil(fresh.catch(() => {}));
  return cached;
}

self.addEventListener('install', (event) => event.waitUntil(install()));
self.addEventListener('activate', (event) => event.waitUntil(activate()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || !url.href.startsWith(SCOPE.href)) return;
  if (request.mode === 'navigate') {
    const isApp = url.pathname === SCOPE.pathname || url.pathname === `${SCOPE.pathname}index.html`;
    if (isApp) event.respondWith(appPage(event));
    return;
  }
  event.respondWith(file(event, url.pathname.startsWith(`${SCOPE.pathname}assets/`)));
});
