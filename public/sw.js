// Tidy service worker: makes the app open offline and load instantly after the first visit.
// Firebase sign-in and data traffic are never cached here; Firestore keeps its own offline copy.
const VERSION = 'tidy-v1';
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/favicon.svg',
  '/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon-maskable-512.png', '/icons/apple-touch-icon.png'];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Firebase sign-in handler: always live, never cached.
  if (url.pathname.startsWith('/__/')) return;

  // Pages: network first, so a new deploy shows up at once; the cached shell is the offline fallback.
  if (req.mode === 'navigate' && url.origin === location.origin) {
    event.respondWith(
      fetch(req)
        .then(res => { caches.open(VERSION).then(c => c.put('/index.html', res.clone())); return res; })
        .catch(() => caches.match('/index.html').then(r => r || caches.match('/'))),
    );
    return;
  }

  // Same-origin build files and icons: cache first (file names change with every build).
  if (url.origin === location.origin) {
    event.respondWith(
      caches.match(req).then(hit => hit || fetch(req).then(res => {
        if (res.ok) caches.open(VERSION).then(c => c.put(req, res.clone()));
        return res;
      })),
    );
    return;
  }

  // Fonts: cache first.
  if (FONT_HOSTS.includes(url.hostname)) {
    event.respondWith(
      caches.match(req).then(hit => hit || fetch(req).then(res => {
        caches.open(VERSION).then(c => c.put(req, res.clone()));
        return res;
      })),
    );
  }
  // Everything else (Firebase, Google sign-in) goes straight to the network.
});
