const CACHE_NAME = 'rf4-recipes-v27';
const ASSETS = [
  './',
  'index.html',
  'ui.html',
  'css/style.css',
  'js/app.js',
  'js/router.js',
  'js/components/search.js',
  'js/components/detail.js',
  'js/components/craft-planner.js',
  'js/components/recipe-context.js',
  'js/components/stat-grid.js',
  'js/models/game-data.js',
  'js/models/equipment.js',
  'js/models/upgrade.js',
  'js/models/sources.js',
  'js/components/item-sources.js',
  'js/components/picker.js',
  'js/components/upgrade-planner.js',
  'js/components/recipe-viewer.js',
  'js/components/loadout-builder.js',
  'js/components/planner.js',
  'js/models/custom-item.js',
  'js/models/craft-calculator.js',
  'js/models/game-tables.js',
  'js/models/item-data.js',
  'js/utils/stat-info.js',
  'data/data.json',
  'manifest.json',
  'icon-192.png',
  'icon-512.png'
];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS))
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => {
      return Promise.all(keys.map(key => {
        if (key !== CACHE_NAME) return caches.delete(key);
      }));
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  e.respondWith(
    fetch(e.request)
      .then(networkResponse => {
        if(networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(e.request, responseToCache));
        }
        return networkResponse;
      })
      .catch(() => {
        return caches.match(e.request);
      })
  );
});
