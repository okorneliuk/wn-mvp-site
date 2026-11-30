
const cacheName = 'wn-shell-v2-' + "709260ac7b47532341d4";
const assets = ["./index.html", "./style-87314e5e97972c15.css", "./web/aac.js", "./web/audio.js", "./web/encoder.js", "./web/export-dialog.js", "./web/export.js", "./web/local.js", "./web/mixer.js", "./web/movie.js", "./web/playback-worklet.js", "./web/render.js", "./web/runtime.js", "./web/style.css", "./web/thumbnails.js", "./web/timeline.js", "./web/vendor/aac/LICENSE", "./web/vendor/aac/README.md", "./web/vendor/aac/aac.js", "./web/vendor/aac/licenses/ffmpeg/COPYING.LGPLv2.1", "./web/vendor/aac/licenses/ffmpeg/LICENSE.md", "./web/vendor/aac/src/bridge.c", "./wn-editor-ca12d9453f590afc.js", "./wn-editor-ca12d9453f590afc_bg.wasm"];
self.addEventListener('install', event => {
  // Module URLs stay the same between releases. Populate this version from the server.
  const requests = assets.map(url => new Request(url, {cache: 'reload'}));
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(requests)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('wn-shell-') && key !== cacheName).map(key => caches.delete(key))
  )).then(() => clients.claim()));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== location.origin) return;
  event.respondWith(caches.open(cacheName).then(async cache => {
    if (event.request.mode === 'navigate') return await cache.match('./index.html') || fetch(event.request);
    return await cache.match(event.request) || fetch(event.request);
  }));
});
