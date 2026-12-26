/* This game moved to https://mfurness.github.io/dropfist/. This version clears
 * the old offline copy and sends open pages to the new address. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('grid-fighters-')) await caches.delete(k);
  await self.registration.unregister();
})()));
