// Service worker: menyimpan semua berkas aplikasi agar berjalan tanpa jaringan.
const CACHE = 'af3-v0.4.0';
const CORE = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/app.js', './js/db.js', './js/level.js', './js/pose.js', './js/camera.js', './js/detect.js',
  './js/dims.js', './js/editor.js', './js/export.js',
  './js/wall.js', './js/wallcalc.js', './js/walldetect.js',
  './js/depth.js', './js/depthcalc.js', './js/depthdetect.js',
  './vendor/vision_bundle.mjs', './vendor/pose_landmarker_full.task', './vendor/jszip.min.js',
  './vendor/wasm/vision_wasm_internal.js', './vendor/wasm/vision_wasm_internal.wasm',
  './icons/icon-192.png', './icons/icon-512.png',
];
// 'no-cache': tanyakan dulu ke server, supaya berkas lama dari cache browser tidak ikut tersimpan di versi baru.
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(res => {
    if (res.ok && new URL(e.request.url).origin === location.origin) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); }
    return res;
  })));
});
