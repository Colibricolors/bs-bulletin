// Service worker : l'appli s'ouvre instantanément, même sans réseau (les appels à Google ne sont jamais interceptés).
// Une nouvelle version se télécharge en entier à part, puis attend l'accord donné dans l'appli (bouton « Mettre à jour »).
var V = 'bs-v59';       // le même numéro est écrit dans index.html (VERSION)
var OCR = 'bs-ocr-1';   // moteur de lecture des photos : gardé d'une version à l'autre
var FICHIERS = ['index.html', 'regles.js', 'photobf.js', 'ligne.js', 'etude.js', 'fiches.js', 'ligne.json', 'pdfjs/pdf.min.mjs', 'pdfjs/pdf.worker.min.mjs', 'pdfjs/LiberationSans-Regular.ttf', 'pdfjs/LiberationSans-Bold.ttf', 'pdfjs/LiberationSans-BoldItalic.ttf', 'pdfjs/LiberationSans-Italic.ttf', 'pdfjs/FoxitSerif.pfb', 'pdfjs/jbig2.wasm', 'pdfjs/openjpeg.wasm', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];
var FIXES = /^pdfjs\//;  // jamais modifiés : repris de la version d'avant (à retirer d'ici si on change la bibliothèque PDF)
var POIDS = { 'index.html': 175, 'ligne.json': 109, 'regles.js': 37, 'pdfjs/pdf.min.mjs': 525, 'pdfjs/pdf.worker.min.mjs': 1296 };
function dire(m) { return self.clients.matchAll({ includeUncontrolled: true }).then(function (l) { l.forEach(function (c) { c.postMessage(m); }); }); }
function ancienne(f) {
  return caches.keys().then(function (ks) { return ks.filter(function (k) { return /^bs-v/.test(k) && k !== V; }).reduce(function (p, k) { return p.then(function (r) { return r || caches.open(k).then(function (c) { return c.match(f); }); }); }, Promise.resolve(null)); });
}
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) {
    var fait = 0, total = 0;
    return Promise.all(FICHIERS.map(function (f) { return (FIXES.test(f) ? ancienne(f) : Promise.resolve(null)).then(function (r) { if (!r) total += POIDS[f] || 20; return [f, r]; }); })).then(function (L) {
      return Promise.all(L.map(function (x) {
        var f = x[0]; if (x[1]) return c.put(f, x[1]);
        return fetch(new Request(f, { cache: 'reload' })).then(function (r) {
          if (!r.ok) throw new Error(f + ' ' + r.status);
          if (f !== 'index.html') return c.put(f, r);
          return r.clone().text().then(function (t) { if (t.indexOf("'" + V + "'") < 0) throw new Error('Mise en ligne pas terminée'); return Promise.all([c.put('./', r.clone()), c.put(f, r)]); });
        }).then(function () { fait += POIDS[f] || 20; return dire({ maj: Math.round(100 * fait / total) }); });
      }));
    });
  }).then(function () { return caches.keys(); }).then(function (ks) {
    // Les versions jusqu'à la 46 n'avaient pas le bouton : pour elles, la nouvelle s'installe toute seule
    if (ks.some(function (k) { return /^bs-v\d+$/.test(k) && +k.slice(4) < 47; })) return self.skipWaiting();
  }));
});
self.addEventListener('message', function (e) { if (e.data === 'installer') self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== V && k !== OCR; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin || /\.apk$/.test(r.url)) return;
  var ocr = /\/ocr\//.test(r.url);
  // Toujours les fichiers d'une seule et même version, jamais un mélange
  e.respondWith(caches.open(ocr ? OCR : V).then(function (c) { return c.match(r, { ignoreSearch: true }).then(function (hit) {
    return hit || fetch(r).then(function (res) { if (ocr && res && res.ok) c.put(r, res.clone()); return res; });
  }); }));
});
