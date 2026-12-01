
const cachePrefix = 'wn-shell-v3:' + self.registration.scope + ':';
const cacheName = cachePrefix + "fa203395a85303be8e3c";
const assets = ["./index.html", "./manifest.webmanifest", "./style-87314e5e97972c15.css", "./web/aac.js", "./web/app-update.js", "./web/audio.js", "./web/encoder.js", "./web/export-dialog.js", "./web/export-storage.js", "./web/export.js", "./web/icons/wn-192.png", "./web/icons/wn-512.png", "./web/local.js", "./web/mixer.js", "./web/movie.js", "./web/playback-worklet.js", "./web/render.js", "./web/runtime.js", "./web/style.css", "./web/thumbnails.js", "./web/timeline.js", "./web/vendor/aac/LICENSE", "./web/vendor/aac/README.md", "./web/vendor/aac/aac.js", "./web/vendor/aac/licenses/ffmpeg/COPYING.LGPLv2.1", "./web/vendor/aac/licenses/ffmpeg/LICENSE.md", "./web/vendor/aac/src/bridge.c", "./wn-editor-7a61ede3cbbdbc1d_bg.wasm", "./wn-editor-e2d4085e9282eb4a.js"];
self.addEventListener('install', event => {
  // Module URLs stay the same between releases. Populate this version from the server.
  const requests = assets.map(url => new Request(url, {cache: 'reload'}));
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(requests)));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // CacheStorage lists caches in creation order. Preserve any newer waiting build.
    for (const key of keys.slice(0, keys.indexOf(cacheName))) {
      if (key.startsWith(cachePrefix) ||
          (key.startsWith('wn-shell-v2-') && await caches.match('./index.html', {cacheName: key}))) {
        await caches.delete(key);
      }
    }
    await clients.claim();
  })());
});
self.addEventListener('message', event => {
  if (event.data !== 'apply-update' || !event.source || !event.ports[0]) return;
  event.waitUntil((async () => {
    const windows = await clients.matchAll({type: 'window', includeUncontrolled: true});
    if (windows.some(client => client.id !== event.source.id &&
        client.url.startsWith(self.registration.scope))) {
      event.ports[0].postMessage('Close other WN Studio tabs or windows, then try again.');
      return;
    }
    await self.skipWaiting();
  })());
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== location.origin) return;
  event.respondWith(caches.open(cacheName).then(async cache => {
    if (event.request.mode === 'navigate') return await cache.match('./index.html') || fetch(event.request);
    return await cache.match(event.request) || fetch(event.request);
  }));
});
