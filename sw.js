// Service Worker: hält die App-Dateien offline bereit. Deine Buchungen liegen NICHT hier,
// sondern verschlüsselt in der IndexedDB. Die Version wird beim Veröffentlichen automatisch gesetzt.
const VERSION = "hb-__BUILD__";
const FILES = [
  "./", "./index.html", "./styles.css", "./manifest.webmanifest",
  "./js/main.js", "./js/util.js", "./js/crypto.js", "./js/db.js", "./js/store.js", "./js/defaults.js", "./js/calc.js", "./js/importer.js",
  "./js/icons.js", "./js/ui.js", "./js/shared.js", "./js/entry.js", "./js/lock.js", "./js/home.js", "./js/list.js", "./js/importview.js",
  "./js/budget.js", "./js/wealth.js", "./js/settings.js", "./js/version.js",
  "./icons/apple-touch-icon.png", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-maskable-512.png"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))));
});
self.addEventListener("message", e => { if (e.data === "SKIP_WAITING") self.skipWaiting(); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Immer aus dem Cache der aktiven Version antworten – so laufen nie alte und neue Dateien gemischt.
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(req, { ignoreSearch: true }) || (req.mode === "navigate" ? await cache.match("./index.html") : undefined);
    if (hit) return hit;
    try { return await fetch(req); } catch (err) { return new Response("Offline", { status: 503 }); }
  })());
});
