/* ============================================================
   Cadence — Offline Service Worker (App Shell Only)
   Keeps iPhone Home Screen launch instant & offline-ready.
   Never caches Firebase API/Auth traffic.
   ============================================================ */

const CACHE_NAME = 'cadence-shell-v12';
const SHELL_FILES = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './sync.js',
  './firebase-config.js',
  './manifest.json',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_FILES)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Skip cross-origin requests (Firebase, Google Fonts, etc.)
  if (url.origin !== self.location.origin) return;

  // Network-first for HTML/JS/CSS so updates arrive promptly, falling back to cache offline
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
  );
});
