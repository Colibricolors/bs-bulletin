// Service worker : l'appli s'ouvre instantanément, même sans réseau (les appels à Google ne sont jamais interceptés).
var V = 'bs-v32';
var FICHIERS = ['./', 'index.html', 'regles.js', 'ligne.js', 'etude.js', 'fiches.js', 'ligne.json', 'pdfjs/pdf.min.mjs', 'pdfjs/pdf.worker.min.mjs', 'pdfjs/LiberationSans-Regular.ttf', 'pdfjs/LiberationSans-Bold.ttf', 'pdfjs/LiberationSans-BoldItalic.ttf', 'pdfjs/LiberationSans-Italic.ttf', 'pdfjs/FoxitSerif.pfb', 'pdfjs/jbig2.wasm', 'pdfjs/openjpeg.wasm', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) { return c.addAll(FICHIERS.map(function (f) { return new Request(f, { cache: 'reload' }); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== V; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin || /\.apk$/.test(r.url)) return;
  e.respondWith(caches.match(r, { ignoreSearch: true }).then(function (hit) {
    var reseau = fetch(r, { cache: 'no-cache' }).then(function (res) {
      if (res && res.ok) { var cp = res.clone(); caches.open(V).then(function (c) { c.put(r, cp); }); }
      return res;
    }).catch(function () { return hit; });
    return hit || reseau;   // cache d'abord, mise à jour en arrière-plan
  }));
});
