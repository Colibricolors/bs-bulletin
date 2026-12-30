// Étude de ligne : place les éléments reçus du serveur sur l'itinéraire du jour et calcule la vitesse à l'endroit où je suis.
// Aucune donnée ici : elles viennent du serveur après le code d'accès.
var ETUDE = (function () {
  var simple = function (t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); };
  var SANS_R = 6;      // km : au-delà, un TIV dont la reprise n'est pas notée n'est plus compté
  // Éléments d'origine + mes changements
  function fusion(base, modifs) {
    var vus = {}, l = (base.E || []).map(function (e) { vus[e.id] = 1; var m = modifs[e.id]; if (!m || m.orig) return e; if (m.sup) return null; var o = Object.assign({ change: 1 }, m); ['par', 'sauf', 'bout', 'avant', 'am'].forEach(function (c) { if (e[c]) o[c] = e[c]; }); return o; });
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
  function un(t, p, croit, min) { var x = p ? places(t, p[0], p[1], croit) : []; return x.length ? (x.filter(function (y) { return min !== undefined && y.km >= min - 0.05; })[0] || x[0]).km : undefined; }
  var voieDe = function (v) { return String(v || '').toUpperCase().replace(/^V(?=.)/, ''); };
  // Partie du trajet comprise entre deux PK d'une ligne : [début, fin] en km, ou null
  function morceau(t, l, p1, p2, s, croit) {
    var deb = null, fin = null;
    for (var i = 1; i < t.length; i++) {
      var a = t[i - 1], b = t[i]; if (a[4] !== String(l) || b[4] !== a[4] || a[3] === b[3]) continue;
      if (s && s !== ((b[3] > a[3]) === (croit[l] !== 'I') ? 'P' : 'I')) continue;
      var g = Math.max(p1, Math.min(a[3], b[3])), d = Math.min(p2, Math.max(a[3], b[3])); if (g >= d) continue;
      var k = function (p) { return a[0] + (b[0] - a[0]) * (p - a[3]) / (b[3] - a[3]); }, x = Math.min(k(g), k(d)), y = Math.max(k(g), k(d));
      deb = deb === null ? x : Math.min(deb, x); fin = fin === null ? y : Math.max(fin, y);
    }
    return deb === null ? null : [deb, fin];
  }
  // Restrictions de l'ATE : chacune est placée sur la ligne où se trouve une des deux gares citées. vague : PK possible sur mon trajet mais gare inconnue
  function placerAte(t, base, ates) {
    var nom = function (x) { return simple(String(x || '').split(/ ?- (?=\S)| -(?=\S)/)[0]).replace(/\bste?\b/g, function (m) { return m === 'st' ? 'saint' : 'sainte'; }); }, G = (base.E || []).filter(function (e) { return e.t === 'gare'; }).map(function (e) { return { l: e.l, k: e.k, n: simple(e.x).replace(/\bst\b/g, 'saint') }; }), E = [], vague = [], n = 0;
    ates.forEach(function (a, i) { (a.V || []).forEach(function (v, j) {
      n++; var pk = v[3], c = [];
      [v[5], v[6]].forEach(function (g, w) { var s = nom(g); if (s) G.forEach(function (q) { if ((q.n === s || q.n.indexOf(s + ' ') === 0 || s.indexOf(q.n + ' ') === 0) && Math.abs(q.k - pk) < 12) c.push({ l: q.l, k: q.k, w: w, d: Math.abs(q.k - pk) }); }); });
      c.sort(function (x, y) { return x.d - y.d; }); var ici = c.filter(function (x) { return places(t, x.l, pk, base.croit).length; })[0] || c[0];
      if (!ici) { if (t.some(function (p, z) { var o = t[z - 1]; return o && o[4] === p[4] && Math.abs(p[3] - o[3]) < 2 * (p[0] - o[0]) + 1 && pk >= Math.min(o[3], p[3]) && pk <= Math.max(o[3], p[3]); })) vague.push(v); return; }
      var monte = v[4] !== pk ? v[4] > pk : ici.w ? ici.k > pk : pk > ici.k;     // les PK sont donnés dans le sens de marche
      E.push({ id: 'ate' + i + '-' + j, ate: i + 1, l: ici.l, k: pk, s: monte === ((base.croit || {})[ici.l] !== 'I') ? 'P' : 'I', t: 'tiv', f: 'z', v: v[0], x: v[2], voie: v[1], r: [ici.l, v[4]] });
    }); });
    // Voies interdites : seulement celles dont une gare citée est sur mes lignes
    var I = []; ates.forEach(function (a, i) { (a.I || []).forEach(function (v) { var l = null; [v[3], v[4]].forEach(function (g) { var s = nom(g); if (s) G.forEach(function (q) { if (q.n === s && Math.min(Math.abs(q.k - v[1]), Math.abs(q.k - v[2])) < 12) l = l || q.l; }); }); if (l) I.push({ ate: i + 1, l: l, v: v }); }); });
    return { E: E, I: I, vague: vague, n: n };
  }
  // Passages de l'ATE : [code, nom, ligne, PK] ; un passage de mon trajet que l'ATE ne cite pas est signalé
  var PASSAGES = [['rem', 'par Remoulins', 800000, 765], ['tar', 'par Tarascon', 810000, 5], ['rd', 'rive droite, par Bagnols et Le Teil', 800000, 700], ['rg', 'rive gauche, par Orange et Montélimar', 830000, 690]];
  // Prépare tout pour un itinéraire ; f : fiche de LIGNE, cat : MA100, ME100, ME120…
  function preparer(f, base, modifs, cat, ates) {
    var t = f && f.t || [], n = (base.cats || []).indexOf(cat), R = [], V = [], croit = base.croit;
    if (!t.length || n < 0) return null;
    var T = f.T && f.T.length ? f.T : t, min = Math.min(0, T[0][0]);      // T : le trajet, et la voie depuis la gare d'avant (kilomètres négatifs)
    ates = ates || []; var pa = placerAte(t, base, ates), br = ates.length && ates.every(function (a) { return a.br; }) ? function (c) { return ates.some(function (a) { return a.br[c]; }); } : null, vmax = ates.reduce(function (m, a) { return a.vmax ? Math.min(m, a.vmax) : m; }, 999);
    fusion(base, modifs || {}).concat(pa.E).forEach(function (e, i) {
      if (e.par && !t.some(function (p) { return p[4] === String(e.par); })) return;      // seulement si le trajet passe par cette ligne
      if (e.bout && ![f.G[0], f.G[f.G.length - 1]].some(function (g) { return g && simple(g.nom) === simple(e.bout); })) return;      // seulement si le trajet part de cette gare ou y arrive
      if (e.sauf && t.some(function (p) { return p[4] === String(e.sauf); })) return;      // jamais si le trajet y passe
      places(e.t === 'recap' ? t : T, e.l, e.k, croit).forEach(function (p) {
        if (e.s && e.s !== p.sens) return;
        if (e.avant && !t.some(function (q) { return q[4] === String(e.avant) && q[0] > p.km; })) return;      // seulement si le trajet rejoint cette ligne plus loin
        var o = Object.assign({}, e, { km: p.km, sens: p.sens, i: i }); if (e.eq && br && (base.br || {})[e.id] && !br(base.br[e.id])) o.horsAte = 1;      // itinéraire équivalent que l'ATE ne cite pas
        if (e.eq && ates.some(function (a) { return a.carte && !a.br; })) o.sansCarte = 1;      // itinéraires sur des schémas qu'on n'a pas
        if (e.si && !(e.si[3] && f.G[0] && simple(f.G[0].nom).indexOf(simple(e.si[0])) === 0)) { var vs = f.G.filter(function (g) { return simple(g.nom).indexOf(simple(e.si[0])) === 0 && g.voie; }).map(function (g) { return voieDe(g.voie); }); if (vs.length ? !vs.some(function (v) { return e.si[1].indexOf(v) >= 0; }) : !e.si[2]) return; }
        if (e.t === 'tiv') {
          if (e.vc) o.v = e.vc[n];
          o.kz = un(T, e.z, croit, o.km); o.kr = un(T, e.r, croit, o.km); if (o.kz !== undefined && o.kz < o.km - 0.05) o.kz = undefined; if (o.kr !== undefined && o.kr < o.km) o.kr = undefined;
          if (e.vo) f.G.forEach(function (g) { var v = simple(g.nom).indexOf(simple(e.vo[0])) === 0 && e.vo[1][voieDe(g.voie)]; if (v) { o.v = v; o.voieG = g.voie; } });
          if (o.km < 0 && !e.am && e.r && o.kr === undefined) return;      // avant mon départ et sans fin sur mon trajet : pas pour moi
          o.debut = o.kz === undefined ? o.km : o.kz;
        }
        R.push(o);
      });
    });
    base.V.forEach(function (v) {     // tronçons de vitesse, coupés au trajet
      var m = morceau(T, v[0], v[2], v[3], v[1], croit); if (m) V.push([m[0], m[1], Math.min(v[4][n], vmax)]);
    });
    V.sort(function (a, b) { return a[0] - b[0]; });
    // Petits trous au raccord de deux lignes : le tronçon précédent est prolongé ; deux tronçons de même vitesse n'en font qu'un
    V = V.reduce(function (l, v) { var p = l[l.length - 1]; if (p && v[0] - p[1] < 1.5) { p[1] = Math.max(p[1], v[0]); if (p[2] === v[2]) { p[1] = Math.max(p[1], v[1]); return l; } } l.push(v.slice()); return l; }, []);
    if (V.length) { var v0 = V[0][0]; if (v0 < min + 1.5) V[0][0] = min; else if (v0 > 0 && v0 < 1.5) V[0][0] = 0; if (V[0][0] <= 0) min = V[0][0]; }      // pas de vitesse connue avant : on ne l'invente pas
    if (V.length && f.km - V[V.length - 1][1] < 1.5) V[V.length - 1][1] = f.km;
    pa.I.forEach(function (x, j) { var v = x.v, m = morceau(t, x.l, Math.min(v[1], v[2]), Math.max(v[1], v[2]), '', croit), p = function (k) { return String(k).replace('.', ','); }; if (m && m[1] - m[0] > 0.05) R.push({ id: 'atv' + j, ate: x.ate, l: x.l, k: v[1], np: 1, t: 'danger', km: m[0], fin: m[1], i: 0, voie: v[0], x: 'ATE : voie ' + v[0] + ' interdite', d: 'PK ' + p(v[1]) + ' à ' + p(v[2]) + (v[3] ? ', ' + v[3] + (v[4] ? ' à ' + v[4] : '') : '') }); });
    R.sort(function (a, b) { return a.km - b.km || a.i - b.i; });
    var Z = []; (base.zones || []).forEach(function (z) { var m = morceau(T, z.l, z.a, z.z, '', croit); if (m) Z.push(Object.assign({}, z, { deb: m[0], fin: m[1] })); });
    Z.sort(function (a, b) { return a.deb - b.deb; });
    // Livrets de ligne du trajet, dans l'ordre : [{ n, deb, fin }]
    var N = []; (base.livrets || []).forEach(function (v) { var m = morceau(t, v[0], v[1], v[2], '', croit); if (!m || m[1] - m[0] < 0.2) return; var d = N.filter(function (x) { return x.n === v[3]; })[0]; if (d) { d.deb = Math.min(d.deb, m[0]); d.fin = Math.max(d.fin, m[1]); } else N.push({ n: v[3], deb: m[0], fin: m[1] }); });
    N.sort(function (a, b) { return a.deb - b.deb; });
    var o = { R: R, V: V, Z: Z, N: N, km: f.km, min: min };
    if (ates.length) { var la = R.filter(function (e) { return e.ate && e.t === 'tiv' && (e.kr === undefined ? e.km : e.kr) > -0.02; }); o.A = { ici: la, ailleurs: pa.n - la.length - pa.vague.length, vague: pa.vague, trajet: br ? PASSAGES.filter(function (p) { return !br(p[0]) && places(t, p[2], p[3], croit).length; }).map(function (p) { return p[1]; }) : [] }; }
    R.forEach(function (e) { if (e.t === 'tiv') { e.fin = finTiv(o, e); e.utile = plusHaut(o, e); e.aRemplir = !e.r && !!(!e.nr || e.ar); e.manqueR = e.aRemplir && e.utile; var lv = ligneA(o, e.debut); e.inutile = lv !== null && (e.ate ? e.v >= lv : e.v > lv) && ((e.f || 'l') === 'l' && !e.ate || !e.change && !e.perso); e.sonne = e.inutile && !e.ate && (e.f || 'l') === 'l'; } });      // sonne : TIV sur pointe qui ne change rien à ma vitesse, mais qui sonne en cabine
    return o;
  }
  function ligneA(o, km) { for (var i = 0; i < o.V.length; i++) if (km >= o.V[i][0] - 1e-6 && km < o.V[i][1] + 1e-6) return o.V[i][2]; return null; }
  // La vitesse de ligne dépasse-t-elle celle du TIV juste après lui ? Sinon il ne change rien pour cette catégorie.
  function plusHaut(o, e) { return o.V.some(function (v) { return v[2] > e.v && v[1] > e.debut + 0.05 && v[0] < e.fin; }); }
  function finTiv(o, e) {
    var bas;
    if (e.kr !== undefined) return e.kr;
    if (e.r) return Math.max(e.debut, o.km);      // reprise au-delà de l'arrivée
    if (e.nr) o.R.forEach(function (x) { if (x.t === 'tiv' && x !== e && x.v < e.v && x.debut > e.debut + 0.05 && (bas === undefined || x.debut < bas)) bas = x.debut; });      // un TIV plus bas prend la suite
    if (e.nr) for (var i = 0; i < o.V.length; i++) if (o.V[i][2] <= e.v && o.V[i][1] > e.debut) return Math.min(Math.max(e.debut, o.V[i][0]), bas === undefined ? 1e9 : bas);
    if (bas !== undefined) return bas;
    return e.debut + SANS_R;
  }
  // Situation à un kilomètre du trajet ; long : longueur du train en km (0 si inconnue). Une remontée de vitesse attend le dégagement de la queue.
  function etat(o, km, long) {
    long = long || 0; var vrai = km; var min = o.min || 0; km = Math.max(min, km);      // plus loin que la gare d'avant : mêmes vitesses qu'à cette gare, mais vraies distances
    var q = Math.max(min, km - long), l = ligneA(o, km); if (l === null && km < 0) l = ligneA(o, 0);
    var r = { v: l, ligne: l, tiv: null, queue: 0, suivant: null, rappels: [], noterR: null, reprise: null, sonne: null };
    if (l === null) { r.reste = o.V.filter(function (v) { return v[0] > km; }).map(function (v) { return v[0] - km; })[0]; }
    else {
      o.V.forEach(function (v) { if (v[1] > q && v[1] <= km && v[2] < r.v) { r.v = v[2]; r.queue = Math.max(0, v[1] + long - km); } });
      o.R.forEach(function (e) {
        if (e.t !== 'tiv' || e.debut > km + 1e-6) return;
        var fin = e.kr !== undefined ? e.fin + long : e.fin; if (vrai >= fin) return;
        if (e.v < r.v) { r.v = e.v; r.tiv = e; r.queue = e.kr !== undefined && vrai >= e.kr ? fin - vrai : 0; }
      });
      if (r.tiv && r.tiv.kr !== undefined && vrai < r.tiv.kr) r.reprise = r.tiv.kr - vrai;
      if (r.tiv && r.tiv.manqueR) r.noterR = r.tiv;
    }
    // Prochain changement : un TIV devant moi, ou une baisse de la vitesse de ligne
    o.R.forEach(function (e) {
      if (e.sonne) { var dz = e.km - km; if (dz > 0.02 && dz < 3 && (!r.sonne || dz < r.sonne.dans)) r.sonne = { e: e, dans: dz }; }
      if (e.t !== 'tiv' || e.inutile) return; var z = e.km <= km + 0.02 && e.kz !== undefined, x = (z ? e.kz : e.km) - km;      // losange déjà passé : c'est la zone qui vient
      if (x > 0.02 && (!r.suivant || x < r.suivant.dans)) r.suivant = { v: e.v, dans: x, e: e, f: e.f || 'l', zone: z };
    });
    var base = l; o.V.forEach(function (v) { if (v[0] <= km) return; if (base !== null && v[2] < base && (!r.suivant || v[0] - km < r.suivant.dans)) r.suivant = { v: v[2], dans: v[0] - km, f: 'v' }; base = v[2]; });
    if (vrai < km) { if (r.suivant) r.suivant.dans += km - vrai; if (r.sonne) r.sonne.dans += km - vrai; }
    if (r.suivant && r.suivant.dans > 50) r.suivant = null;     // trop loin pour être utile
    o.R.forEach(function (e) { var d = e.km - vrai; if ((e.t === 'danger' && d < 3 || e.t === 'note' && d < 1.5) && d > -0.3) r.rappels.push({ e: e, dans: d }); });
    return r;
  }
  // Limitation de l'ATE à annoncer : 2 km avant une petite baisse (20 km/h au plus), 3 km jusqu'à 40, 5 km au-delà
  function annonce(o, km, v) { var r = null; o.R.forEach(function (e) { if (!e.ate || e.t !== 'tiv' || e.inutile || !(e.v < v)) return; var d = e.km - km, b = v - e.v; if (d > 0.02 && d <= (b > 40 ? 5 : b > 20 ? 3 : 2) && (!r || d < r.dans)) r = { e: e, dans: d }; }); return r; }
  // Repère important en deux mots, pour le petit bandeau : [texte, texte court] ; null si ce n'en est pas un
  function court(e) {
    var x = String(e.x || ''), v = /(1|25) ?[05]00 V/.exec(x), an = /^annonce/i.test(x);
    if (e.sonne) return ['TIV ' + e.v + ' sur pointe', 'TIV ' + e.v];
    if (e.t !== 'danger' && e.t !== 'note') return null;
    if (e.ate) return ['Voie ' + e.voie + ' interdite', 'V' + e.voie + ' interdite'];
    if (e.perso || e.change) return x.length <= 24 ? [x, x.slice(0, 15)] : e.t === 'danger' ? ['Attention', 'Attention'] : ['Rappel', 'Rappel'];
    if (an && /panto/.test(x)) return ['Annonce panto', 'Annonce panto'];
    if (an && /section/.test(x)) return ['Annonce sectionnement', 'Annonce section.'];
    if (/baisser le panto/i.test(x)) return ['Baisser panto', 'Baisser panto'];
    if (/^relever le panto/i.test(x)) return v ? ['Relever panto, ' + v[0], 'Panto ' + v[0]] : ['Relever panto', 'Relever panto'];
    if (/refermer le disjoncteur/i.test(x)) return ['Refermer disjoncteur', 'Refermer DJ'];
    if (/ouvrir le disjoncteur/i.test(x)) return ['Ouvrir disjoncteur', 'Ouvrir DJ'];
    if (/couper (la traction|le courant)|coupez-courant/i.test(x)) return ['Couper courant', 'Couper courant'];
    if (/^essai/i.test(x)) return ['Essai de frein', 'Essai de frein'];
    if (/siffler/.test(x)) return ['Siffler', 'Siffler'];
    if (/appeler|le dire au/.test(x) && !/\bsi\b/i.test(x)) return ['Appel à faire', 'Appel'];
    if (e.t !== 'danger') return null;
    if (/direction/i.test(x + (e.d || '')) || e.ok || e.eq || e.mv && !/maintenance/.test(e.mv)) return ['Direction', 'Direction'];
    return /^si /i.test(x) ? null : ['Signal à vérifier', 'Signal'];
  }
  // Le prochain repère important : { t, c, dans, e } ; il reste affiché 100 m après, sauf si un autre suit de près
  function important(o, km) { var r = null, p = null; o.R.forEach(function (e) { var d = e.km - km, c; if (d < -0.1 || d > (e.sonne ? 3 : 50) || d >= 0 && r || !(c = court(e))) return; c = { t: c[0], c: c[1], dans: d, e: e }; if (d >= 0) r = c; else p = c; }); return p && !(r && r.dans < 0.15) ? p : r; }
  function zoneA(o, km) { var r = null; km = Math.max(o.min || 0, km); o.Z.forEach(function (z) { if (z.deb <= km + 0.3 && km < z.fin + 1.5) r = z; }); return r; }
  // Heures réelles d'après les positions. S : mémoire du trajet ; renvoie {dep} ou {arr} (instant) quand l'heure est sûre.
  // Départ : noté dès 150 m parcourus sur l'itinéraire (deux positions de suite), à l'heure du dernier instant à l'arrêt. S'il s'arrête encore à moins
  // de 250 m de là (manœuvre, retour en arrière) ; un arrêt plus loin, à un signal, ne change rien. De même s'il était parti bien avant l'heure (S.prevu, instant) : le départ suivant le remplace. Arrivée : début du dernier arrêt près de la fin.
  function horaire(S, p, lat, lon, t, fin, v) {
    var d = function (a) { var x = (a.lon - lon) * Math.cos(lat * Math.PI / 180) * 111.32, y = (a.lat - lat) * 110.95; return Math.sqrt(x * x + y * y); }, r = null, trou = S.f && t - S.f > 120000; S.f = t;
    if (trou && !(S.a && d(S.a) < 0.06)) { S.a = null; S.o = null; }     // appli fermée pendant que le train roulait : on ne devine pas
    var fixe = !S.a || (v >= 0 && v !== null ? v < 0.6 : d(S.a) < 0.02);     // vraiment immobile : ts est le dernier instant avant la traction
    if (S.a && d(S.a) < 0.06) { S.a.t1 = t; if (fixe) S.a.ts = t; } else S.a = { lat: lat, lon: lon, t0: t, t1: t, ts: t, sur: !trou && !!S.a };
    var arret = S.a.t1 - S.a.t0 >= 60000;
    if (p.ecart < 0.6 && p.km > 5 && fin - p.km > 5) S.roule = S.loin = 1;
    if (!S.loin) {
      if (arret && p.km < 2.5 && p.km > -1.5 && p.ecart < 0.6) { if (!S.dep || S.o && p.km - S.o.km < 0.25 || S.prevu && S.dep < S.prevu - 1200000) { S.o = { t: S.a.ts || S.a.t1, km: p.km }; S.n = 0; S.neuf = 1; } }
      else if (S.neuf && S.o && p.km - S.o.km > 0.15 && p.ecart < 0.6) { if (++S.n > 1 || p.km - S.o.km > 1) { S.neuf = 0; S.dep = S.o.t; S.roule = 1; r = { dep: S.dep }; } }
      else S.n = 0;
    }
    if (S.roule && arret && S.a.sur && fin - p.km < 2.5 && p.ecart < 1.2 && S.a.t0 !== S.arr && (!S.arr || S.a.t0 - S.arr < 1800000)) { S.arr = S.a.t0; r = { arr: S.arr }; }
    return r;
  }
  return { annonce: annonce, zoneA: zoneA, important: important, court: court, horaire: horaire, fusion: fusion, places: places, preparer: preparer, etat: etat, ligneA: ligneA, simple: simple };
})();
if (typeof module !== 'undefined') module.exports = ETUDE;
