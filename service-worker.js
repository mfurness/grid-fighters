/* GRID FIGHTERS - offline support. Everything is stored on the first visit,
 * served from the device after that, and refreshed quietly in the background.
 * Change VERSION if you ever want to force every player to download it all again. */
const VERSION = 'grid-fighters-2';
const FILES = ['./', 'index.html', 'style.css', 'main.js', 'game.js', 'screens.js', 'ui.js', 'gfx.js', 'ai.js', 'ai-worker.js', 'characters.js', 'arenas.js', 'animations.js', 'audio.js', 'progression.js', 'manifest.json', 'assets/icon-180.png', 'assets/icon-192.png', 'assets/icon-512.png', 'assets/icon-maskable.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => { // only tidy up this game's own old caches
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('grid-fighters-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const q = e.request; if (q.method !== 'GET' || !q.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const c = await caches.open(VERSION), hit = await c.match(q, { ignoreSearch: true });
    const net = fetch(q).then(r => { if (r.ok && r.type === 'basic') return c.put(q.url.split(/[?#]/)[0], r.clone()).then(() => r); return r; });
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    try { return await net; } catch (x) { if (q.mode === 'navigate') return (await c.match('index.html')) || Response.error(); return Response.error(); }
  })());
});
