// Cache one self-contained, public document. Never cache app navigations, API or RSC responses.
const shell = 'growth-log-shell-v1';
const offline = '/offline.html';

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const response = await fetch(offline, { cache: 'no-store', credentials: 'omit', redirect: 'error' });
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) throw Error('No shell');
    await (await caches.open(shell)).put(offline, response);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('growth-log-shell-') && key !== shell)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !/^\/(dashboard(\/.*)?)?$/.test(url.pathname)) return;
  const fallback = async () => (await caches.match(offline, { cacheName: shell })) || Response.error();
  // Don't let an HTTP-cached application document start a stale session offline.
  event.respondWith(self.navigator.onLine === false
    ? fallback()
    : fetch(request, { cache: 'no-store' }).catch(fallback));
});
