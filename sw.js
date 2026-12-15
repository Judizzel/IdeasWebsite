const version = 'ideas-shell-v1';
const assets = [
  './',
  'index.html',
  'style.css',
  'model.js',
  'github.js',
  'app.js',
  'vendor/icons.js',
  'vendor/marked.min.js',
  'vendor/diff.min.js',
  'vendor/purify.min.js',
  'vendor/turndown.js',
  'vendor/turndown-plugin-gfm.js',
];
const urls = assets.map((x) => new URL(x, self.registration.scope).href);
self.addEventListener('install', (event) =>
  event.waitUntil(
    caches
      .open(version)
      .then((c) => c.addAll(urls))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith('ideas-shell-') && key !== version) await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || !urls.includes(event.request.url)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(version);
      try {
        const response = await fetch(event.request);
        if (response.ok) await cache.put(event.request, response.clone());
        return response;
      } catch {
        return cache.match(event.request);
      }
    })(),
  );
});
