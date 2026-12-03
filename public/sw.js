// Minimal service worker: makes the app installable and serves a fallback when offline.
// Data always comes from the network (a CRM must not show stale pipeline numbers).
const CACHE = "jms-crm-v1";
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/icon.svg", "/manifest.webmanifest"])));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(
    fetch(e.request).catch(
      () => new Response("<h1 style='font-family:sans-serif;padding:24px'>You're offline</h1><p style='font-family:sans-serif;padding:0 24px'>Reconnect to use the CRM.</p>", { headers: { "Content-Type": "text/html" } }),
    ),
  );
});
