/**
 * The service worker: keeps StudyForge's files on the device so saved kits open offline.
 * Served from a route (not public/) so each deploy gets a new version, which clears old files.
 *
 * - Pages: network first, so updates arrive; the saved copy is used only when offline.
 * - /_next/static: content-hashed, so served from the cache once stored.
 * - Icons and the manifest: cache, refreshed in the background.
 * - Everything else (the API, analytics, the bot check, RSC requests): straight to the network.
 */
const VERSION = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ?? "dev";

const SOURCE = `
const CACHE = "studyforge-${VERSION}";
const SHELL = "/";
const MAX_STATIC = 400;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const res = await fetch(SHELL, { cache: "no-store" });
      if (res.ok) {
        const html = await res.clone().text();
        await cache.put(SHELL, res);
        // Precache the scripts, styles and fonts the home page needs.
        const urls = [...new Set(html.match(/\\/_next\\/static\\/[^"'\\s)\\\\]+/g) || [])];
        await Promise.allSettled(urls.map((u) => cache.add(u)));
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith("studyforge-") && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

// The page sends the files it loaded before the worker took over.
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "cache-urls" && Array.isArray(event.data.urls)) {
    const urls = event.data.urls.filter((u) => typeof u === "string" && u.startsWith("/_next/static/"));
    event.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(urls.map((u) => c.match(u).then((hit) => hit || c.add(u))))));
  }
});

async function trim(cache) {
  const keys = (await cache.keys()).filter((r) => new URL(r.url).pathname.startsWith("/_next/static/"));
  for (const r of keys.slice(0, Math.max(0, keys.length - MAX_STATIC))) await cache.delete(r);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.headers.get("RSC") || url.searchParams.has("_rsc")) return;

  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        try {
          const res = await fetch(req);
          if (res.ok && (url.pathname === "/" || url.pathname.startsWith("/kit/"))) cache.put(url.pathname, res.clone());
          return res;
        } catch {
          return (await cache.match(url.pathname)) || (await cache.match(SHELL)) || Response.error();
        }
      })(),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) {
          await cache.put(req, res.clone());
          trim(cache);
        }
        return res;
      })(),
    );
    return;
  }

  if (url.pathname.startsWith("/icons/") || url.pathname === "/manifest.webmanifest" || url.pathname === "/favicon.ico") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const hit = await cache.match(req);
        const fresh = fetch(req)
          .then((res) => {
            if (res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() => hit);
        return hit || fresh;
      })(),
    );
  }
});
`;

export function GET() {
  return new Response(SOURCE, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-cache, no-store, must-revalidate",
    },
  });
}
