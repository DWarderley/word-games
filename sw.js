// Offline cache. Bump VERSION whenever you change any file so the phone picks up the update.
const VERSION = 'dig-v1';
const CORE = ['./', 'index.html', 'css/style.css', 'js/app.js', 'content.json', 'fonts/andika-bold.woff2',
  'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(CORE);
    const c = await (await fetch('content.json')).json();
    const audio = [
      ...Object.keys(c.sounds).map(s => `audio/sounds/${s}.m4a`),
      ...c.words.map(w => `audio/words/${w.w}.m4a`),
      ...Object.keys(c.phrases).map(p => `audio/phrases/${p}.m4a`),
    ];
    await cache.addAll(audio);
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
