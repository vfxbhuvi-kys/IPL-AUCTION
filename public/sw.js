// Keeps a copy of the site on the phone so it opens with no internet.
const CACHE = 'auction-arena-v2';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const page = await fetch('/', { cache: 'reload' });
    if (!page.ok) throw new Error('Could not load the page');
    const assets = (await page.clone().text()).match(/\/assets\/[^"']+/g) ?? [];
    await cache.addAll([...assets, '/manifest.webmanifest', '/icon.svg',
      ...['CSK', 'MI', 'RCB', 'KKR', 'SRH', 'RR', 'DC', 'PBKS', 'GT', 'LSG', 'DCH', 'PWI', 'RPS', 'KTK', 'GL'].map((t) => `/logos/${t}.png`)]);
    await cache.put('/', page);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
  await self.clients.claim();
})()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  // Only this site's own files. The auction server is never cached.
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    // Newest page when the network answers quickly, the saved one when it is weak or gone.
    const fresh = fetch(request).then(async (response) => {
      if (response.ok) await (await caches.open(CACHE)).put('/', response.clone());
      return response;
    });
    const slow = new Promise((resolve) => setTimeout(resolve, 3000));
    event.respondWith(Promise.race([fresh.catch(() => undefined), slow])
      .then(async (response) => response ?? await caches.match('/') ?? fresh));
    event.waitUntil(fresh.catch(() => {}));
    return;
  }

  event.respondWith((async () => {
    const saved = await caches.match(request, { ignoreVary: true });
    if (saved) return saved;
    const response = await fetch(request);
    if (response.ok) await (await caches.open(CACHE)).put(request, response.clone());
    return response;
  })());
});
