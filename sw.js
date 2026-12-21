// Piano Coach offline cache: network first, fall back to the saved copy.
const CACHE = 'piano-coach-v7';
const FILES = ['./', 'index.html', 'app.js', 'aids.js', 'levels.json', 'course.json', 'grade1.json', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-180.png', 'fonts/inter-latin.woff2', 'fonts/playfair-800-latin.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
