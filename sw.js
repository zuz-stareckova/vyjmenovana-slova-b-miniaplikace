const CACHE_NAME = "trenazer-rodice-v3";
const FILES_TO_CACHE = [
  "./",
  "./index.html",
  "./style.css",
  "./game.js",
  "./manifest.json",
  "./sova.jpg",
  "./hrad.jpg",
  "./mapa.jpeg",
  "./icon_crystal.png",
  "./icon_map.png",
  "./icon_mirrors.png",
  "./icon_box.png",
  "./icon_library.png",
  "./icon_lupa.png",
  "./icon_scale.png",
  "./truhla_y.jpg",
];

// Instalace a uložení souborů do paměti zařízení
self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      // Použijeme map + catch, aby případný chybějící obrázek neshodil celou instalaci
      return Promise.allSettled(FILES_TO_CACHE.map((url) => cache.add(url)));
    }),
  );
  self.skipWaiting();
});

// Smazání starých verzí paměti při budoucích aktualizacích
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      ),
  );
  self.clients.claim();
});

// Načítání souborů: nejdříve z paměti (offline), pokud tam není, tak z internetu
self.addEventListener("fetch", (e) => {
  // Dotazy na Google Tabulku (ověřování kódů) nikdy neukládáme do mezipaměti
  if (e.request.url.includes("script.google.com")) return;

  e.respondWith(
    caches.match(e.request).then((response) => {
      return response || fetch(e.request);
    }),
  );
});
