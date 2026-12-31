/* global bundle, version */
const prefix = "semigap-shell-";
const cacheName = prefix + version;
const assets = new Set(bundle.assets);
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      try {
        await cache.addAll(
          bundle.assets.map(
            (path) =>
              new Request(path, {
                credentials: "omit",
                cache: "reload",
                redirect: "error",
              }),
          ),
        );
      } catch (error) {
        await caches.delete(cacheName);
        throw error;
      }
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(prefix) && key !== cacheName)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "activate-update") event.waitUntil(self.skipWaiting());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const { origin, pathname } = new URL(request.url);
  if (origin !== self.location.origin) return;
  if (request.mode === "navigate" && Object.hasOwn(bundle.pages, pathname)) {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(bundle.pages[pathname], {
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "no-store",
            },
          }),
      ),
    );
  } else if (assets.has(pathname)) {
    // Match deployment query strings only for known public build files.
    event.respondWith(
      caches
        .match(pathname, { cacheName, ignoreVary: true })
        .then((hit) => hit ?? fetch(request)),
    );
  }
});
