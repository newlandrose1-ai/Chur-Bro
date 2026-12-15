const SHELL_CACHE_NAME = "korero-app-shell-v2";
const ASSETS_CACHE_NAME = "korero-assets-v2";
const ACTIVE_CACHES = new Set([SHELL_CACHE_NAME, ASSETS_CACHE_NAME]);

const APP_SHELL_ASSETS = [
  "/",
  "/index.html",
  "/offline.html",
  "/manifest.webmanifest",
  "/icon.svg",
  "/pwa-192x192.png",
  "/pwa-512x512.png",
  "/pwa-maskable-512x512.png",
  "/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE_NAME).then((cache) => cache.addAll(APP_SHELL_ASSETS))
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !ACTIVE_CACHES.has(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isApiRoute(pathname) {
  return (
    pathname === "/api" ||
    pathname.startsWith("/api/") ||
    pathname === "/api/transcribe" ||
    pathname === "/api/polish" ||
    pathname === "/api/merge"
  );
}

function isHashedAsset(pathname) {
  return (
    pathname.startsWith("/assets/") &&
    /\.(?:js|css|woff2?|png|svg)$/i.test(pathname)
  );
}

function isStaticAppAsset(pathname) {
  return (
    pathname === "/manifest.webmanifest" ||
    pathname === "/offline.html" ||
    /\.(?:js|css|svg|png|ico|webmanifest|woff2?)$/i.test(pathname)
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;

  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) {
    return;
  }

  // Never cache /api/transcribe, /api/polish, /api/merge, or any /api/* routes.
  if (isApiRoute(url.pathname)) {
    return;
  }

  // Network-first for document navigations, falling back to cached shell or offline.html.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(SHELL_CACHE_NAME).then((cache) => {
              cache.put("/index.html", copy);
            });
          }
          return response;
        })
        .catch(async () => {
          const cachedShell = await caches.match("/index.html");
          if (cachedShell) {
            return cachedShell;
          }
          return caches.match("/offline.html");
        })
    );
    return;
  }

  // Cache-first for Vite hashed immutable assets (/assets/*).
  if (isHashedAsset(url.pathname)) {
    event.respondWith(
      caches.open(ASSETS_CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) {
          return cached;
        }
        const response = await fetch(request);
        if (response.ok) {
          cache.put(request, response.clone());
        }
        return response;
      })
    );
    return;
  }

  // Cache-first with background refresh for static icons/manifest/app-shell assets.
  if (isStaticAppAsset(url.pathname)) {
    event.respondWith(
      caches.open(SHELL_CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            if (response.ok) {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => cached);

        return cached || networkPromise;
      })
    );
  }
});
