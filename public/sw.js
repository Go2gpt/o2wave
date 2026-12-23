// Service worker mínimo y conservador para o2Wave (PWA instalable).
// NO cachea JS/CSS/API: solo precachea un par de estáticos y da un
// fallback offline en las navegaciones. Así cumple el requisito de
// "instalable" de Chrome sin arriesgar servir assets viejos.
const CACHE = "o2wave-shell-v1";
const PRECACHE = ["/offline.html", "/icons/icon-192.png", "/manifest.json"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  // Solo intervenimos en navegaciones de página: red primero, y si no hay
  // conexión, mostramos la página offline. El resto (JS, CSS, API, imágenes)
  // va directo a la red, sin caché, para no servir nada obsoleto.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() => caches.match("/offline.html"))
    );
  }
});
