const SHELL_CACHE = "zenith-shell-v1";
const RUNTIME_CACHE = "zenith-runtime-v1";

const PRECACHE_URLS = [
  "/",
  "/manifest.json",
  "/manifest-eclipse.json",
  "/manifest-singularity.json",
  "/logos/zenith-logo-1.jpg",
  "/logos/zenith-logo-2.jpg",
  "/icons/eclipse-192.png",
  "/icons/eclipse-512.png",
  "/icons/eclipse-maskable-512.png",
  "/icons/eclipse-apple-180.png",
  "/icons/singularity-192.png",
  "/icons/singularity-512.png",
  "/icons/singularity-maskable-512.png",
  "/icons/singularity-apple-180.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(() => {})
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE && k !== RUNTIME_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

function shouldBypassCache(url) {
  if (url.pathname.startsWith("/__/auth")) return true;
  if (url.hostname.includes("googleapis.com") && !url.hostname.includes("fonts")) {
    return true;
  }
  if (url.hostname.includes("firebaseapp.com")) return true;
  if (url.hostname.includes("accounts.google.com")) return true;
  if (url.hostname.includes("apis.google.com")) return true;
  return false;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.protocol !== "http:" && url.protocol !== "https:") return;
  if (shouldBypassCache(url)) return;

  // Navigation requests: network-first, falling back to cached shell when offline
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          return caches.match("/");
        })
    );
    return;
  }

  // Runtime stale-while-revalidate for favicons, Next static assets, fonts, and images
  const isSameOriginAsset =
    url.origin === self.location.origin &&
    (url.pathname.startsWith("/_next/static/") ||
      url.pathname.startsWith("/icons/") ||
      url.pathname.startsWith("/logos/") ||
      url.pathname.startsWith("/manifest"));
  const isFaviconOrImage =
    request.destination === "image" ||
    url.hostname === "www.google.com" && url.pathname.startsWith("/s2/favicons");

  if (isSameOriginAsset || isFaviconOrImage) {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && (response.ok || response.type === "opaque")) {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => null);

        return cached || (await networkPromise) || new Response("", { status: 504 });
      })
    );
  }
});
