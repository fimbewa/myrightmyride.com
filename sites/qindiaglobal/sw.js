// Qindiaglobal web app: service worker.
// Pages, scripts and styles always come fresh from the internet when there is a connection,
// so every update on GitHub main shows at once. A copy is kept only for when the phone is offline.
// Nothing private is kept: /api, the owner pages, downloads and anything that is not a plain GET are never stored.
const VERSION = "qi-pwa-1";
const CORE = `${VERSION}-core`, PAGES = `${VERSION}-pages`, IMAGES = `${VERSION}-images`;
const PRECACHE = ["/offline.html", "/site.css", "/i18n.js", "/i18n-in1.js", "/i18n-in2.js", "/pwa.js", "/favicon.svg", "/icons/icon-192.png", "/icons/icon-512.png"];
const MAX_PAGES = 60, MAX_IMAGES = 120;

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CORE).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("qi-") && !k.startsWith(VERSION + "-")).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const NEVER = /^\/(api|admin|owner|download|p\/)|\.(apk|aab|mp3|mp4|webm|zip|pdf|csv)$/i;
const IMG = /\.(png|svg|jpg|jpeg|webp|gif|ico)$/i;
const ASSET = /\.(css|js|webmanifest|json|woff2?)$/i;

async function trim(name, max) {
  const c = await caches.open(name), keys = await c.keys();
  for (let i = 0; i < keys.length - max; i++) await c.delete(keys[i]);
}
async function networkFirst(req, name, fallback) {
  try {
    const res = await fetch(req);
    if (res.ok && res.type === "basic") {
      const copy = res.clone();
      caches.open(name).then(c => c.put(req, copy)).then(() => trim(name, MAX_PAGES)).catch(() => {});
    }
    return res;
  } catch (err) {
    const hit = await caches.match(req, { ignoreSearch: req.mode === "navigate" });
    if (hit) return hit;
    if (fallback) { const off = await caches.match(fallback); if (off) return off; }
    throw err;
  }
}
async function imageCache(req) {
  const hit = await caches.match(req);
  const fresh = fetch(req).then(res => {
    if (res.ok && res.type === "basic") { const copy = res.clone(); caches.open(IMAGES).then(c => c.put(req, copy)).then(() => trim(IMAGES, MAX_IMAGES)).catch(() => {}); }
    return res;
  });
  if (hit) { fresh.catch(() => {}); return hit; }
  return fresh;
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || NEVER.test(url.pathname) || req.headers.has("range")) return;
  if (req.mode === "navigate") return e.respondWith(networkFirst(req, PAGES, "/offline.html"));
  if (IMG.test(url.pathname)) return e.respondWith(imageCache(req));
  if (ASSET.test(url.pathname)) return e.respondWith(networkFirst(req, CORE));
});
