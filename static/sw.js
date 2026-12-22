// The Jekyll theme this blog used until 2026-12 registered a service worker at
// this address that answered every request from its own cache, so returning
// visitors kept seeing the old site. This replacement removes that cache and
// then unregisters itself. Keep the file: a browser that last visited years ago
// still asks for it on its next visit.

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) await caches.delete(key);
      await self.registration.unregister();
      for (const client of await self.clients.matchAll({ type: "window" })) client.navigate(client.url);
    })(),
  );
});
