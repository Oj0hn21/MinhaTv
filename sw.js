// Guarda os arquivos do app para abrir rápido e funcionar como app instalado.
// Busca na rede primeiro, então atualizações do código aparecem sem limpar cache.
const CACHE = "minha-tv-v1";
const SHELL = [
  "./", "index.html", "styles.css", "manifest.json", "icon.svg",
  "js/app.js", "js/auth.js", "js/config.js", "js/player.js", "js/schedule.js",
  "js/store.js", "js/takeout.js", "js/youtube.js",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
        return res;
      })
      .catch(() => caches.match(req))
  );
});
