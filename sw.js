// BCM2 Xtra service worker — saves the app on the phone so it opens with no data.
// First load needs data. After that, the saved copy opens offline (SMS still works).
// Network-first with a 3-second timeout: on a "dead" connection (signal but no data)
// the network fetch hangs instead of failing, so after 3s we serve the saved copy
// straight away instead of waiting on air. The network still finishes in the
// background and refreshes the saved copy for next time.
const CACHE = 'bcm2-xtra-v2';
const TIMEOUT_MS = 3000;
const ASSETS = ['./', './index.html', './splash.html', './manifest.json', './icon-180.png', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return; // only cache this app's own files
  // Offline shortcut (?offline=1): the splash page's fallback goes straight to
  // the saved copy with no network wait, so a dead connection cannot stall it.
  if (url.searchParams.has('offline')) {
    event.respondWith((async () => {
      const hit = await caches.match(event.request, { ignoreSearch: true });
      if (hit) return hit;
      const index = await caches.match('./index.html');
      if (index) return index;
      return new Response('Offline', { status: 503 });
    })());
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const network = fetch(event.request).then((response) => {
      if (response && response.ok) cache.put(event.request, response.clone());
      return response;
    }).catch(() => null);
    const winner = await Promise.race([
      network,
      new Promise((resolve) => setTimeout(() => resolve(null), TIMEOUT_MS))
    ]);
    if (winner) return winner;
    const hit = await caches.match(event.request, { ignoreSearch: true });
    if (hit) return hit;
    const index = await caches.match('./index.html');
    if (index) return index;
    const late = await network;
    if (late) return late;
    return new Response('Offline', { status: 503 });
  })());
});
