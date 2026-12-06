// Сначала сеть, при отказе кэш: на аэродроме связь бывает слабой.
const CACHE = 'seredka-v4';
const SHELL = ['./', 'index.html', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png', 'img/map-20km-sm.webp', 'img/map-20km.webp',
  'vendor/phosphor/style.css', 'vendor/phosphor/Phosphor.woff2',
  'vendor/fonts/geist-cyrillic-wght-normal.woff2', 'vendor/fonts/geist-latin-wght-normal.woff2',
  'vendor/fonts/geist-mono-cyrillic-wght-normal.woff2', 'vendor/fonts/geist-mono-latin-wght-normal.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const key = url.origin === location.origin ? url.origin + url.pathname : e.request.url.split('?')[0] + '?' + url.searchParams.get('latitude');
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
    return r;
  }).catch(() => caches.match(key).then(r => r || caches.match(e.request))));
});
