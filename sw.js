// Decklab service worker.
// Cache name is VERSIONED — bump 'decklab-vN' on EVERY deploy so users never
// get stuck on stale code (the #1 "shipped but old build" bug).
const CACHE_NAME = "decklab-v2";

// App shell: precache the entry document, styles, and every ES module the app
// boots from. Keep this list in sync with web/ as modules are added.
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/styles.css",
  "./js/app.js",
  "./js/config.js",
  "./js/supabase.js",
  "./js/api.js",
  "./js/parser.js",
  "./js/auth.js",
  "./js/import.js",
  "./js/review.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      // addAll is atomic; tolerate not-yet-created modules during early dev.
      Promise.allSettled(APP_SHELL.map((url) => cache.add(url)))
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  // Only handle GET; let the browser pass through everything else (POST to the
  // Edge Function, Supabase auth, etc.).
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Never cache Supabase / Anthropic / cross-origin API traffic.
  if (url.origin !== self.location.origin) return;

  // Network-first for navigations (HTML): always try fresh, fall back to cache.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put("./index.html", copy));
          return response;
        })
        .catch(() =>
          caches.match(request).then((cached) => cached || caches.match("./index.html"))
        )
    );
    return;
  }

  // Cache-first for static assets (css/js/manifest), then network + populate.
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.ok && response.type === "basic") {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
