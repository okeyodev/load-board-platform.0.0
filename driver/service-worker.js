const CACHE_VERSION = "loadboard-driver-v4";
const APP_SHELL = [
  "./index.html",
  "./jobs.html",
  "./job-details.html",
  "./pickup.html",
  "./transit.html",
  "./delivery.html",
  "./history.html",
  "./profile.html",
  "./offline.html",
  "./manifest.webmanifest",
  "./icon.svg",
  "../components/driver/header.txt",
  "../components/driver/bottom-nav.html",
  "../css/reset.css",
  "../css/variables.css",
  "../css/typography.css",
  "../css/global.css",
  "../css/components.css",
  "../css/driver.css",
  "../js/driver/home.js",
  "../js/driver/offline.js",
  "../js/components/loader-page.js",
  "../js/components/loader.js",
  "../js/components/modal.js",
  "../js/core/api.js",
  "../js/core/config.js",
  "../js/core/runtime-config.js",
  "../js/core/errors.js",
  "../js/core/utils.js",
  "../js/core/auth.js",
  "../js/core/permissions.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith("loadboard-driver-") && key !== CACHE_VERSION,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/")
  )
    return;
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok)
            event.waitUntil(
              caches
                .open(CACHE_VERSION)
                .then((cache) => cache.put(request, response.clone())),
            );
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request, { ignoreSearch: true });
          return cached || (await caches.match("./offline.html"));
        }),
    );
    return;
  }
  if (!/\.(?:css|js|svg|webmanifest|html|txt)$/.test(url.pathname)) return;
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response.ok)
            event.waitUntil(
              caches
                .open(CACHE_VERSION)
                .then((cache) => cache.put(request, response.clone())),
            );
          return response;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
self.addEventListener("sync", (event) => {
  if (event.tag !== "driver-actions") return;
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        clients.forEach((client) =>
          client.postMessage({ type: "DRIVER_SYNC_REQUEST" }),
        );
      }),
  );
});
