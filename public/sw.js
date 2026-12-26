// Lets the web POS open without a connection. API calls are never cached here.
const CACHE = "proserve-pos-v1";
const IMAGES = "proserve-pos-images-v1";

self.addEventListener("install", (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const page = await fetch("/index.html", { cache: "no-store" });
      const html = await page.clone().text();
      await cache.put("/index.html", page);
      const files = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map(
        (m) => m[1],
      );
      await cache.addAll([...new Set(files)]);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key !== CACHE && key !== IMAGES) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (e) => {
  const { request } = e;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const own = url.origin === self.location.origin;

  if (own && request.mode === "navigate") {
    // Newest version when online, the saved one when not
    e.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        try {
          const res = await fetch(request);
          if (res.ok) await cache.put("/index.html", res.clone());
          return res.ok ? res : ((await cache.match("/index.html")) ?? res);
        } catch {
          return (await cache.match("/index.html")) ?? Response.error();
        }
      })(),
    );
  } else if (own && !url.pathname.startsWith("/api/")) {
    e.respondWith(saved(CACHE, request, url.pathname.startsWith("/assets/")));
  } else if (request.destination === "image") {
    e.respondWith(saved(IMAGES, request, true)); // product photos
  }
});

/** Saved copy first for files that never change, otherwise network first. */
async function saved(name, request, copyFirst) {
  const cache = await caches.open(name);
  const copy = await cache.match(request);
  if (copy && copyFirst) return copy;
  try {
    const res = await fetch(request);
    if (res.status === 200 || res.type === "opaque") {
      await cache.put(request, res.clone());
    }
    return res;
  } catch (err) {
    if (copy) return copy;
    throw err;
  }
}
