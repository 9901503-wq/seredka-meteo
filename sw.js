// Хранит только саму программу. Прогноз приложение сохраняет само вместе со временем получения,
// поэтому старые данные не могут выглядеть свежими.
const CACHE = 'seredka-v7';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'core.js', 'map.js', 'manifest.webmanifest', 'icons/icon-192.png', 'vendor/icons.svg',
  'vendor/fonts/golos-text-cyrillic-wght-normal.woff2', 'vendor/fonts/golos-text-latin-wght-normal.woff2', 'vendor/fonts/sofia-xc-cyrillic.woff2', 'vendor/fonts/sofia-xc-latin.woff2', 'img/map-36km-sm.webp', 'img/map-36km.webp'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('seredka-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Вся программа берётся из одной версии кэша, чтобы при обновлении не смешались старые и новые файлы.
// Новая версия ставится в фоне и включается при следующем открытии.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/data/')) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(u.origin + u.pathname)).then(r => r || fetch(e.request)));
});
