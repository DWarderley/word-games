// Offline cache. Bump the version whenever you change any file so the phone picks up the update:
// run python3 tools/bump_version.py (it changes this line and APP_VERSION in js/app.js together).
const VERSION = 'dig-v13';
const CORE = ['./', 'index.html', 'css/style.css', 'js/app.js', 'content.json', 'fonts/andika-bold.woff2',
  'manifest.webmanifest', 'js/garage3d.js', 'js/map3d.js', 'js/vehicles3d.js', 'js/vendor/three.module.min.js',
  'js/vendor/addons/loaders/GLTFLoader.js', 'js/vendor/addons/utils/BufferGeometryUtils.js', 'js/vendor/addons/libs/meshopt_decoder.module.js', 'models/garage-props.glb', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    const fresh = urls => cache.addAll(urls.map(u => new Request(u, { cache: 'reload' })));  // skip the HTTP cache so updates arrive
    await fresh(CORE);
    const c = await (await fetch('content.json')).json();
    const audio = [
      ...Object.keys(c.sounds).map(s => `audio/sounds/${s}.m4a`),
      ...c.words.map(w => `audio/words/${w.w}.m4a`),
      ...Object.keys(c.phrases).map(p => `audio/phrases/${p}.m4a`),
      ...c.vehicles.filter(v => v.model).map(v => `models/vehicles/${v.model}.glb`),
      ...c.words.filter(w => w.img).map(w => w.img),
      ...(c.sfx || []).map(s => `audio/${s.key}.m4a`),
    ];
    await fresh(audio);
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
