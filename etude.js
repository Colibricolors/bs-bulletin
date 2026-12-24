// Étude de ligne : place les éléments reçus du serveur sur l'itinéraire du jour et calcule la vitesse à l'endroit où je suis.
// Aucune donnée ici : elles viennent du serveur après le code d'accès.
var ETUDE = (function () {
  var simple = function (t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); };
  var SANS_R = 6;      // km : au-delà, un TIV dont la reprise n'est pas notée n'est plus compté
  // Éléments d'origine + mes changements
  function fusion(base, modifs) {
    var vus = {}, l = (base.E || []).map(function (e) { vus[e.id] = 1; var m = modifs[e.id]; if (!m || m.orig) return e; return m.sup ? null : Object.assign({ change: 1 }, m); });
    Object.keys(modifs).forEach(function (id) { var m = modifs[id]; if (!vus[id] && !m.sup && !m.orig) l.push(Object.assign({ perso: 1 }, m)); });
    return l.filter(Boolean);
  }
  // Kilomètre du trajet pour un PK : [{ km, sens }] ; croit : sens dans lequel les PK de la ligne augmentent
  function places(t, l, pk, croit) {
    var r = [], bout = null; l = String(l);
    for (var i = 1; i < t.length; i++) {
      var a = t[i - 1], b = t[i]; if (a[4] !== l || b[4] !== l || a[3] === b[3]) continue;
      var s = (b[3] > a[3]) === ((croit || {})[l] !== 'I') ? 'P' : 'I', x = (pk - a[3]) / (b[3] - a[3]);
      if (x >= 0 && x <= 1) { var km = a[0] + (b[0] - a[0]) * x; if (!r.length || km - r[r.length - 1].km > 1) r.push({ km: km, sens: s }); }
      else { [a, b].forEach(function (p) { var e = Math.abs(p[3] - pk); if (e < 0.7 && (!bout || e < bout.e)) bout = { km: p[0], sens: s, e: e }; }); }
    }
    return r.length ? r : bout ? [{ km: bout.km, sens: bout.sens }] : [];
  }
  function un(t, p, croit) { var x = p ? places(t, p[0], p[1], croit) : []; return x.length ? x[0].km : undefined; }
  // Prépare tout pour un itinéraire ; f : fiche de LIGNE, cat : MA100, ME100, ME120…
  function preparer(f, base, modifs, cat) {
    var t = f && f.t || [], n = (base.cats || []).indexOf(cat), R = [], V = [], croit = base.croit;
    if (!t.length || n < 0) return null;
    fusion(base, modifs || {}).forEach(function (e, i) {
      places(t, e.l, e.k, croit).forEach(function (p) {
        if (e.s && e.s !== p.sens) return;
        var o = Object.assign({}, e, { km: p.km, sens: p.sens, i: i });
        if (e.t === 'tiv') {
          o.kz = un(t, e.z, croit); o.kr = un(t, e.r, croit); if (o.kz !== undefined && o.kz < o.km - 0.05) o.kz = undefined; if (o.kr !== undefined && o.kr < o.km) o.kr = undefined;
          if (e.vo) f.G.forEach(function (g) { var v = simple(g.nom).indexOf(simple(e.vo[0])) === 0 && e.vo[1][String(g.voie || '').toUpperCase().replace(/^V(?=[A-Z])/, '')]; if (v) { o.v = v; o.voieG = g.voie; } });
          o.debut = o.kz === undefined ? o.km : o.kz;
        }
        R.push(o);
      });
    });
    base.V.forEach(function (v) {     // tronçons de vitesse, coupés au trajet
      var deb = null, fin = null;
      for (var i = 1; i < t.length; i++) {
        var a = t[i - 1], b = t[i]; if (a[4] !== String(v[0]) || b[4] !== a[4] || a[3] === b[3]) continue;
        var s = (b[3] > a[3]) === (croit[v[0]] !== 'I') ? 'P' : 'I'; if (v[1] && v[1] !== s) continue;
        var g = Math.max(v[2], Math.min(a[3], b[3])), d = Math.min(v[3], Math.max(a[3], b[3])); if (g >= d) continue;
        var k = function (p) { return a[0] + (b[0] - a[0]) * (p - a[3]) / (b[3] - a[3]); }, x = Math.min(k(g), k(d)), y = Math.max(k(g), k(d));
        deb = deb === null ? x : Math.min(deb, x); fin = fin === null ? y : Math.max(fin, y);
      }
      if (deb !== null) V.push([deb, fin, v[4][n]]);
    });
    V.sort(function (a, b) { return a[0] - b[0]; });
    // Petits trous au raccord de deux lignes : le tronçon précédent est prolongé ; deux tronçons de même vitesse n'en font qu'un
    V = V.reduce(function (l, v) { var p = l[l.length - 1]; if (p && v[0] - p[1] < 1.5) { p[1] = Math.max(p[1], v[0]); if (p[2] === v[2]) { p[1] = Math.max(p[1], v[1]); return l; } } l.push(v.slice()); return l; }, []);
    if (V.length && V[0][0] < 1.5) V[0][0] = 0;
    if (V.length && f.km - V[V.length - 1][1] < 1.5) V[V.length - 1][1] = f.km;
    R.sort(function (a, b) { return a.km - b.km || a.i - b.i; });
    var o = { R: R, V: V, km: f.km };
    R.forEach(function (e) { if (e.t === 'tiv') { e.fin = finTiv(o, e); e.utile = plusHaut(o, e); e.manqueR = !e.r && !e.nr && e.utile; } });
    return o;
  }
  function ligneA(o, km) { for (var i = 0; i < o.V.length; i++) if (km >= o.V[i][0] - 1e-6 && km < o.V[i][1] + 1e-6) return o.V[i][2]; return null; }
  // La vitesse de ligne dépasse-t-elle celle du TIV juste après lui ? Sinon il ne change rien pour cette catégorie.
  function plusHaut(o, e) { return o.V.some(function (v) { return v[2] > e.v && v[1] > e.debut + 0.05 && v[0] < e.fin; }); }
  function finTiv(o, e) {
    if (e.kr !== undefined) return e.kr;
    if (e.r) return Math.max(e.debut, o.km);      // reprise au-delà de l'arrivée
    if (e.nr) for (var i = 0; i < o.V.length; i++) if (o.V[i][2] <= e.v && o.V[i][1] > e.debut) return Math.max(e.debut, o.V[i][0]);
    return e.debut + SANS_R;
  }
  // Situation à un kilomètre du trajet ; long : longueur du train en km (0 si inconnue). Une remontée de vitesse attend le dégagement de la queue.
  function etat(o, km, long) {
    long = long || 0; var q = Math.max(0, km - long), l = ligneA(o, km), r = { v: l, ligne: l, tiv: null, queue: 0, suivant: null, rappels: [], noterR: null, reprise: null };
    if (l === null) { r.reste = o.V.filter(function (v) { return v[0] > km; }).map(function (v) { return v[0] - km; })[0]; }
    else {
      o.V.forEach(function (v) { if (v[1] > q && v[1] <= km && v[2] < r.v) { r.v = v[2]; r.queue = Math.max(0, v[1] + long - km); } });
      o.R.forEach(function (e) {
        if (e.t !== 'tiv' || e.debut > km + 1e-6) return;
        var fin = e.kr !== undefined ? e.fin + long : e.fin; if (km >= fin) return;
        if (e.v < r.v) { r.v = e.v; r.tiv = e; r.queue = e.kr !== undefined && km >= e.kr ? fin - km : 0; }
      });
      if (r.tiv && r.tiv.kr !== undefined && km < r.tiv.kr) r.reprise = r.tiv.kr - km;
      if (r.tiv && r.tiv.manqueR) r.noterR = r.tiv;
    }
    // Prochain changement : un TIV devant moi, ou une baisse de la vitesse de ligne
    o.R.forEach(function (e) {
      if (e.t !== 'tiv') return; var z = e.km <= km + 0.02 && e.kz !== undefined, x = (z ? e.kz : e.km) - km;      // losange déjà passé : c'est la zone qui vient
      if (x > 0.02 && (!r.suivant || x < r.suivant.dans)) r.suivant = { v: e.v, dans: x, e: e, f: e.f || 'l', zone: z };
    });
    var base = l; o.V.forEach(function (v) { if (v[0] <= km) return; if (base !== null && v[2] < base && (!r.suivant || v[0] - km < r.suivant.dans)) r.suivant = { v: v[2], dans: v[0] - km, f: 'v' }; base = v[2]; });
    o.R.forEach(function (e) { var d = e.km - km; if ((e.t === 'danger' && d < 3 || e.t === 'note' && d < 1.5) && d > -0.3) r.rappels.push({ e: e, dans: d }); });
    return r;
  }
  return { fusion: fusion, places: places, preparer: preparer, etat: etat, ligneA: ligneA, simple: simple };
})();
if (typeof module !== 'undefined') module.exports = ETUDE;
