/*
 * Chitrakaari service worker.
 *  - Offline fallback page for navigations (Phase 0).
 *  - Phase 1: cache-first for the on-device models under /models/<version>/ (fetched once,
 *    then instant and offline), cache-first for hashed Next.js assets, and network-first for
 *    /create so the intake flow opens offline.
 * Phase 2: worker scripts are re-wrapped (see workerScript) so two workers that share one bootstrap
 *   script never swap their #params.
 * Phase 3: cache-first for style kit and persona files (/kits, /personas, /api/kit-files). They are
 *   content-hashed or versioned and immutable, so a scene picked once keeps working offline.
 * Nothing user-specific is ever cached: no API responses, no Server Action responses, no photos.
 * Bump VERSION to roll out changes; model caches are keyed by model version instead.
 */
const VERSION = "v4";
const CACHE = `chitrakaari-offline-${VERSION}`;
const ASSETS = `chitrakaari-assets-${VERSION}`;
const MODELS_VERSION = "v1"; // keep in sync with src/lib/rekha/intake/models.manifest.json
const MODELS = `chitrakaari-models-${MODELS_VERSION}`;
// Content-addressed, so this cache never needs a version bump.
const KITS = "chitrakaari-kits";
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png"];
const OFFLINE_PAGES = ["/create"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  const keep = new Set([CACHE, ASSETS, MODELS, KITS]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("chitrakaari-") && !keep.has(k))
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function cacheFirst(cacheName, request) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(request);
  // Only cache complete, same-origin successes (never partial 206 responses).
  if (res.ok && res.status === 200 && res.type === "basic") cache.put(request, res.clone());
  return res;
}

/**
 * Turbopack starts every Web Worker from the same bootstrap script and tells it which chunks to
 * load in the URL fragment (#params=...). A cached Response remembers the URL it was first fetched
 * with, fragment included, and a worker takes its location from the response. Serving the cached
 * response as-is made the outline worker boot with the intake worker's chunks. A fresh Response
 * has no URL of its own, so the worker keeps the URL it was created with.
 */
async function workerScript(request) {
  const res = await cacheFirst(ASSETS, request);
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers: res.headers,
  });
}

async function networkFirstPage(request, path) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(request);
    if (res.ok && res.type === "basic") cache.put(path, res.clone());
    return res;
  } catch {
    return (await cache.match(path)) || (await cache.match(OFFLINE_URL));
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    if (OFFLINE_PAGES.includes(url.pathname) && !url.search) {
      event.respondWith(networkFirstPage(request, url.pathname));
    } else {
      event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
    }
    return;
  }
  if (url.pathname.startsWith(`/models/${MODELS_VERSION}/`)) {
    event.respondWith(cacheFirst(MODELS, request));
    return;
  }
  if (
    (url.pathname.startsWith("/kits/") || url.pathname.startsWith("/personas/")) &&
    !url.pathname.endsWith("/sources.json")
  ) {
    event.respondWith(cacheFirst(KITS, request));
    return;
  }
  if (url.pathname.startsWith("/api/kit-files/")) {
    event.respondWith(cacheFirst(KITS, request));
    return;
  }
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      request.destination === "worker" ? workerScript(request) : cacheFirst(ASSETS, request),
    );
    return;
  }
  if (PRECACHE.includes(url.pathname)) {
    event.respondWith(caches.match(request).then((hit) => hit || fetch(request)));
  }
});
