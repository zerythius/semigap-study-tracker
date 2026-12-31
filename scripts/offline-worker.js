/* global bundle, version */
const prefix = "semigap-shell-";
const cacheName = prefix + version;
const assets = new Set(bundle.assets);
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      try {
        // Protected previews need the deployment cookie. Public installs
        // always request anonymous pages, even when an account is signed in.
        const options = {
          credentials: bundle.preview ? "same-origin" : "omit",
          cache: "reload",
          redirect: "error",
        };
        const pages = await Promise.all(
          bundle.routes.map(async (path) => {
            const response = await fetch(path, options);
            if (
              !response.ok ||
              !response.headers.get("content-type")?.startsWith("text/html") ||
              !(await response.clone().text()).includes(
                'name="semigap-shell" content="public-v1"',
              )
            ) {
              throw Error("Invalid offline page: " + path);
            }
            return [path, response];
          }),
        );
        await cache.addAll(
          bundle.assets.map((path) => new Request(path, options)),
        );
        for (const [path, response] of pages) await cache.put(path, response);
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
  if (request.mode === "navigate" && bundle.routes.includes(pathname)) {
    event.respondWith(
      fetch(request).catch(async (error) => {
        const hit = await caches.match(pathname, {
          cacheName,
          ignoreVary: true,
        });
        if (!hit) throw error;
        const headers = new Headers(hit.headers);
        headers.set("Server-Timing", "semigap-offline");
        headers.set("Cache-Control", "no-store");
        headers.delete("Content-Encoding");
        headers.delete("Content-Length");
        return new Response(hit.body, { headers });
      }),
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
