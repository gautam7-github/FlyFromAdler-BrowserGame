const prefix = "twr-ctrl-";
const cacheName = prefix + "__BUILD__";
const files = "__PRE_CACHE__";
const allowed = new Set(files.map((file) => new URL(file, self.registration.scope).href));

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(files);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    await Promise.all((await caches.keys())
      .filter((name) => name.startsWith(prefix) && name !== cacheName)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  if (request.mode === "navigate") {
    const url = new URL(request.url);
    const scope = new URL(self.registration.scope);
    if (url.origin !== scope.origin) return;
    const routes = new Map([
      [scope.pathname, "./index.html"],
      [scope.pathname + "index.html", "./index.html"],
      [scope.pathname + "features.html", "./features.html"],
      [scope.pathname + "how-to-play.html", "./how-to-play.html"],
      [scope.pathname + "privacy.html", "./privacy.html"],
      [scope.pathname + "architecture.html", "./architecture.html"],
      [scope.pathname + "build-airport.html", "./build-airport.html"],
    ]);
    const target = routes.get(url.pathname);
    if (!target) return;
    event.respondWith(fetch(request).then(async (res) => {
      if (res.status >= 500) {
        const cached = await (await caches.open(cacheName)).match(target);
        if (cached) return cached;
      }
      return res;
    }).catch(async () => {
      const response = await (await caches.open(cacheName)).match(target);
      return response || Response.error();
    }));
  } else if (allowed.has(request.url)) {
    event.respondWith((async () => (await (await caches.open(cacheName)).match(request)) || fetch(request))());
  } else {
    const url = new URL(request.url);
    const scope = new URL(self.registration.scope);
    if (
      url.origin === scope.origin &&
      (url.pathname.startsWith(scope.pathname + "diagrams/") || url.pathname.startsWith(scope.pathname + "guide/"))
    ) {
      event.respondWith((async () => {
        const cache = await caches.open(cacheName);
        const hit = await cache.match(request);
        if (hit) return hit;
        const res = await fetch(request);
        if (res.ok) await cache.put(request, res.clone());
        return res;
      })());
    }
  }
});
