/* Service Worker cho PAOS Web Lite: cache tài nguyên tĩnh để chạy offline thực thụ. */
const CACHE_NAME = 'paos-web-lite-v3';
const STATIC_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './nao.js',
  './providers.js',
  './storage.js',
  './app.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './manifest.webmanifest',
  './kynang/ds.json',
  './cho-ky-nang/index.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Chỉ cache tài nguyên cùng nguồn (không đụng tới các cuộc gọi API AI bên ngoài)
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      const fetched = fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return res;
        })
        .catch(() => cached);
      return cached || fetched;
    })
  );
});
