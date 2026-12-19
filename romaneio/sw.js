/**
 * Service worker: deixa o app abrir sem internet (no estoque, por exemplo).
 * Estratégia "stale-while-revalidate": abre na hora com o que está no cache e
 * busca a versão nova em segundo plano (aparece no próximo carregamento).
 *
 * Ao publicar uma mudança, aumente CACHE_VERSION para forçar a troca do cache.
 */
const CACHE_VERSION = 'romaneio-v1.1.0';

const ASSETS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/styles.css',
  'js/app.js',
  'js/config.js',
  'js/images.js',
  'js/io.js',
  'js/normalize.js',
  'js/pdf.js',
  'js/store.js',
  'js/ui.js',
  'vendor/jspdf.umd.min.js',
  'assets/icon.svg',
  'assets/icon-192.png',
  'assets/icon-512.png',
  // catálogo de fotos (funciona sem internet)
  'catalogo/capas/bumper-glitter.jpg',
  'catalogo/capas/capa-com-furo-para-alca-original.jpg',
  'catalogo/capas/capa-de-vidro.jpg',
  'catalogo/capas/capa-fininha.jpg',
  'catalogo/capas/capa-texturizada-com-suporte.jpg',
  'catalogo/capas/capa-texturizada.jpg',
  'catalogo/capas/courino.jpg',
  'catalogo/capas/emborrachada.jpg',
  'catalogo/capas/evoclear-magsafe.jpg',
  'catalogo/capas/evoclear.jpg',
  'catalogo/capas/mag-ret.jpg',
  'catalogo/capas/nova-evoclear-com-cor-e-suporte-magsafe.jpg',
  'catalogo/capas/nova-evoclear-com-cor-na-borda.jpg',
  'catalogo/capas/original-silicone.jpg',
  'catalogo/capas/space-color.jpg',
  'catalogo/capas/viptop.jpg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    caches.open(CACHE_VERSION).then(async (cache) => {
      const cached = await cache.match(request, { ignoreSearch: true });
      const network = fetch(request)
        .then((response) => {
          if (response.ok) cache.put(request, response.clone());
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
