// Fiche train : itinéraire sur les vraies lignes, gares de la marche, position. Tout est calculé dans le téléphone.
// Tracés de ligne.json : données ouvertes SNCF Réseau et contributeurs OpenStreetMap (licence ODbL).
var LIGNE = (function () {
  var N = [], V = [], GA = [], pret = false;       // N : [lat, lon, pk, ligne]  V : voisins [i, km]
  var dist = function (a, b, c, d) { var x = (b - d) * Math.cos(a * Math.PI / 180) * 111.32, y = (a - c) * 110.95; return Math.sqrt(x * x + y * y); };
  var simple = function (t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9()]+/g, ' ').trim(); };
  // Le tracé public est décalé par rapport aux PK du terrain sur quatre lignes (mesuré sur les signaux publics de SNCF Réseau) : [PK du tracé, correction], valeurs intermédiaires calculées
  var RECALE = { 640000: [[401.41,-0.37],[405.06,-0.36],[405.17,-0.32],[405.5,0.22],[405.6,0.22],[405.69,0.21],[405.77,0.17],[406.74,-0.09],[407.26,-0.15],[407.56,-0.32],[408.72,-0.37],[413.32,-0.34],[414.53,-0.37],[419.75,-0.37],[421.29,-0.32],[421.64,-0.37],[422.26,-0.36],[424.01,-0.55],[424.8,-0.36],[432.5,-0.36],[432.56,-0.36],[432.8,-0.5],[433.08,-0.61],[433.25,-0.72],[433.52,-0.69],[434.42,-0.43],[434.75,-0.37],[434.91,-0.43],[435.42,-0.54],[435.89,-0.39],[436.12,-0.36],[450.26,-0.36],[451.31,-0.4],[452.06,-0.4],[453.06,-0.36],[469.37,-0.36],[472.51,-0.38],[472.68,-0.36],[473.21,-0.36],[474.8,-0.38]], 810000: [[73.5,0],[75.04,-0.05],[75.67,-0.05],[76.03,-0.14],[77.09,-0.23],[77.38,-0.22],[77.56,-0.26],[78.44,-0.33],[79.08,-0.2],[80.4,0]], 830000: [[617.07,0.14],[621.15,0.13],[623.9,0.09],[624.08,0.06],[625.71,0.12],[634.34,0.12],[637.01,0.15],[669.98,0.12],[676.66,0.15],[682.23,0.12],[690.92,0.15],[693.68,0.11],[694.84,0.14],[701.92,0.12],[711.17,0.13],[711.97,0.15],[712.28,0.13],[712.84,0.13],[728.24,0.14],[729.29,0.13],[735.19,0.15],[739.64,0.13],[741.58,0.11],[742.17,0.08],[742.33,0.09],[742.57,0.15],[742.85,0.11],[743.82,0.08],[744.38,0.03],[744.51,0.08],[744.64,0.1],[746.34,0.05],[748.31,0.05],[750.18,0.1],[760.98,0.13]], 834000: [[0, 0], [27, 0.19], [67.7, 0.79], [80.7, 0.97], [85.2, 1.19]] }, FIN = { 834000: 85.2 };
  function recale(k, pk) {
    var c = RECALE[k]; if (!c) return pk; if (pk <= c[0][0]) return pk + c[0][1];
    for (var i = 1; i < c.length; i++) if (pk <= c[i][0]) return pk + c[i - 1][1] + (c[i][1] - c[i - 1][1]) * (pk - c[i - 1][0]) / (c[i][0] - c[i - 1][0]);
    return pk + c[c.length - 1][1];
  }
  function charger(j) {
    var seul = j.R || {}, permis = function (a, b) { return (!seul[a] || seul[a].indexOf(b) >= 0) && (!seul[b] || seul[b].indexOf(a) >= 0); };
    N = []; V = []; GA = j.G; var bouts = [];
    var lie = function (a, b, d) { V[a].push([b, d]); V[b].push([a, d]); };
    Object.keys(j.L).forEach(function (k) {
      var t = j.L[k], p = [0, 0, 0], prec = -1;
      for (var i = 0; i < t.length; i += 3) {
        p = [p[0] + t[i], p[1] + t[i + 1], p[2] + t[i + 2]]; if (FIN[k] && p[0] / 10 > FIN[k] + 0.01) break; var n = N.length; N.push([p[1] / 1e5, p[2] / 1e5, recale(k, p[0] / 10), k]); V.push([]);
        var d = prec < 0 ? 9 : dist(N[n][0], N[n][1], N[prec][0], N[prec][1]);
        if (d < 0.7) lie(prec, n, d); else { if (prec >= 0) bouts.push(prec); bouts.push(n); }
        prec = n;
      }
      bouts.push(prec);
    });
    // Les lignes se rejoignent seulement par leurs extrémités (jamais là où elles se croisent)
    bouts.forEach(function (b) {
      var m = {}; N.forEach(function (x, i) { if (x[3] === N[b][3] || !permis(x[3], N[b][3])) return; var d = dist(N[b][0], N[b][1], x[0], x[1]); if (d < 1 && (!m[x[3]] || d < m[x[3]][1])) m[x[3]] = [i, d]; });
      Object.keys(m).forEach(function (k) { lie(b, m[k][0], m[k][1] * 1.5 + 0.05); });
    });
    pret = true;
  }
  function proche(lat, lon, seuil) { var b = -1, e = seuil || 1.5; N.forEach(function (x, i) { var d = dist(lat, lon, x[0], x[1]); if (d < e) { e = d; b = i; } }); return b; }
  function chemin(a, z) {      // Dijkstra avec un tas
    var D = {}, P = {}, F = {}, T = [[0, a]]; D[a] = 0;
    var pousser = function (x) { var i = T.push(x) - 1; while (i) { var p = (i - 1) >> 1; if (T[p][0] <= T[i][0]) break; var t = T[p]; T[p] = T[i]; T[i] = t; i = p; } };
    var tirer = function () { var r = T[0], f = T.pop(); if (T.length) { T[0] = f; var i = 0; for (;;) { var g = 2 * i + 1, m = i; if (g < T.length && T[g][0] < T[m][0]) m = g; if (g + 1 < T.length && T[g + 1][0] < T[m][0]) m = g + 1; if (m === i) break; var t = T[m]; T[m] = T[i]; T[i] = t; i = m; } } return r; };
    while (T.length) {
      var c = tirer(), u = c[1]; if (F[u]) continue; F[u] = 1; if (u === z) break;
      V[u].forEach(function (v) { var d = c[0] + v[1]; if (D[v[0]] === undefined || d < D[v[0]]) { D[v[0]] = d; P[v[0]] = u; pousser([d, v[0]]); } });
    }
    if (D[z] === undefined) return null;
    var l = [z]; while (l[0] !== a) l.unshift(P[l[0]]); return l;
  }
  function long(c) { var d = 0; for (var i = 1; i < c.length; i++) d += dist(N[c[i - 1]][0], N[c[i - 1]][1], N[c[i]][0], N[c[i]][1]); return d; }
  // Les deux bouts de trajet se replient-ils l'un sur l'autre à moins de 2 km de leur point commun ?
  function demiTour(a, b) {
    var S = a.concat(b.slice(1)), z = a.length - 1, K = [0]; for (var i = 1; i < S.length; i++) K.push(K[i - 1] + dist(N[S[i - 1]][0], N[S[i - 1]][1], N[S[i]][0], N[S[i]][1]));
    for (i = 0; i < S.length; i++) {
      if (Math.abs(K[i] - K[z]) > 2) continue; var g = i, d = i; while (g > 0 && K[i] - K[g] < 0.3) g--; while (d < S.length - 1 && K[d] - K[i] < 0.3) d++;
      if (K[i] - K[g] < 0.25 || K[d] - K[i] < 0.25) continue;
      var f = Math.cos(N[S[i]][0] * Math.PI / 180), x1 = (N[S[i]][1] - N[S[g]][1]) * f, y1 = N[S[i]][0] - N[S[g]][0], x2 = (N[S[d]][1] - N[S[i]][1]) * f, y2 = N[S[d]][0] - N[S[i]][0];
      if ((x1 * x2 + y1 * y2) / (Math.sqrt((x1 * x1 + y1 * y1) * (x2 * x2 + y2 * y2)) || 1) < -0.5) return true;
    }
    return false;
  }
  var ALIAS = { CWF: 'PBO' };
  function parCode(c) { c = ALIAS[c] || c; return GA.filter(function (g) { return g[1] === c; })[0] || null; }
  function parNom(n) { n = simple(n); return GA.filter(function (g) { return simple(g[0]) === n; }); }
  // etapes : [[lat, lon], …] -> { t: [[km, lat, lon, pk, ligne], …], km }
  function trace(etapes) {
    var I = etapes.map(function (e) { return proche(e[0], e[1]); }).filter(function (i, k, l) { return i >= 0 && i !== l[k - 1]; }), S = [];
    if (I.length < 2) return null;
    var C = []; for (var k = 1; k < I.length; k++) { var c = chemin(I[k - 1], I[k]); if (!c) return null; C.push(c); }
    // Gare citée dans la marche mais évitée par un raccordement (Livron, La Voulte, Villeneuve) : y aller ferait faire demi-tour au train, on prend le raccordement
    for (var e = 1; e < I.length - 1; e++) {
      if (!demiTour(C[e - 1], C[e])) continue;
      var dr = chemin(I[e - 1], I[e + 1]); if (!dr || long(dr) > long(C[e - 1]) + long(C[e]) - 0.5 || !dr.some(function (n) { return dist(N[n][0], N[n][1], N[I[e]][0], N[I[e]][1]) < 2.5; })) continue;
      I.splice(e, 1); C.splice(e - 1, 2, dr); e = Math.max(0, e - 2);
    }
    C.forEach(function (c) { S = S.concat(S.length ? c.slice(1) : c); });
    // Une étape placée sur la ligne d'à côté ferait un aller-retour : on l'enlève
    for (var modif = true; modif;) { modif = false; for (var q = 1; q < S.length - 1; q++) if (S[q - 1] === S[q + 1]) { S.splice(q, 2); q = Math.max(0, q - 2); modif = true; } }
    var km = 0, t = S.map(function (n, i) { if (i) km += dist(N[n][0], N[n][1], N[S[i - 1]][0], N[S[i - 1]][1]); return [km, N[n][0], N[n][1], N[n][2], N[n][3]]; });
    return { t: t, km: km, av: avantDepart(S) };
  }
  // Voie avant la première gare, en kilomètres négatifs : jusqu'à la gare précédente (3 km au moins, 25 au plus). Le train attend souvent en amont
  function avantDepart(S) { var r = amont(S), x = r.gare ? null : amont(S, 1); return x && x.gare ? x : r; }      // aucune gare tout droit : on essaie l'autre branche (Narbonne, côté Perpignan)
  function amont(S, autre) {
    var r = [], u = S[0], km = 0, k = 1, gare = null, bout = 0; while (k < S.length - 1 && dist(N[u][0], N[u][1], N[S[k]][0], N[S[k]][1]) < 0.2) k++;
    var cap = function (a, z) { var x = (N[z][1] - N[a][1]) * Math.cos(N[a][0] * Math.PI / 180), y = N[z][0] - N[a][0], n = Math.sqrt(x * x + y * y) || 1; return [x / n, y / n]; }, c = cap(u, S[k]), vu = {}; vu[u] = 1; S.slice(0, k + 1).forEach(function (n) { vu[n] = 1; });
    r.push([0, N[u][0], N[u][1], N[u][2], N[u][3]]);
    while (km > (gare ? -3 : -25)) {
      var m = null, note = autre ? -0.3 : 0.3, av = r.filter(function (p) { return p[0] - km > 0.25; })[0]; if (av) { var ax = (av[2] - N[u][1]) * Math.cos(N[u][0] * Math.PI / 180), ay = av[1] - N[u][0], an = Math.sqrt(ax * ax + ay * ay) || 1; c = [ax / an, ay / an]; }      // direction prise sur 250 m : deux points très proches ne la donnent pas
      V[u].forEach(function (v) { var n = v[0]; if (vu[n]) return; var d = cap(n, u), pres = dist(N[n][0], N[n][1], N[u][0], N[u][1]) < 0.08, s = pres ? 0.6 : d[0] * c[0] + d[1] * c[1]; if (s < (autre ? -0.3 : 0.3)) return; if (autre ? N[n][3] !== N[u][3] && N[n][3].slice(3) === '000' : N[n][3] === N[S[k]][3]) s += autre ? 2 : 1; else if (N[n][3] === N[u][3]) s += 0.8; if (s > note) { note = s; m = n; } });
      if (m === null) break;
      km -= dist(N[m][0], N[m][1], N[u][0], N[u][1]); if (!av && km < -0.1) c = cap(m, S[0]); vu[m] = 1; u = m; r.unshift([km, N[u][0], N[u][1], N[u][2], N[u][3]]); if (km > -3) bout++;
      if (km < -1 && !gare) GA.forEach(function (g) { if (!gare && g[1] !== 'MCN' && g[1].indexOf('/') < 0 && dist(g[2], g[3], N[u][0], N[u][1]) < 0.3) gare = { nom: g[0], km: km, pk: N[u][2], ligne: N[u][3] }; });
    }
    if (!gare && km < -3) r = r.slice(-(bout + 2));      // pas de gare connue avant : 3 km
    r.gare = gare; return r;
  }
  // Point du trajet le plus proche : la position est projetée sur la voie, entre deux points, et le PK calculé au même endroit
  function placer(t, lat, lon, de, a) {
    var b = null, m = 1e9, c = Math.cos(lat * Math.PI / 180) * 111.32; de = de || 0;
    for (var i = 1; i < t.length; i++) {
      var u = t[i - 1], v = t[i], l = v[0] - u[0]; if (v[0] < de || a !== undefined && u[0] > a) continue;
      var ux = (u[2] - lon) * c, uy = (u[1] - lat) * 110.95, dx = (v[2] - lon) * c - ux, dy = (v[1] - lat) * 110.95 - uy, n = dx * dx + dy * dy, x = n ? -(ux * dx + uy * dy) / n : 0;
      x = Math.max(0, Math.min(1, x)); if (l > 0) { x = Math.max(x, (de - u[0]) / l); if (a !== undefined) x = Math.min(x, (a - u[0]) / l); }
      var px = ux + dx * x, py = uy + dy * x, d = px * px + py * py;
      if (d < m) { m = d; var p = x < 0.5 ? u : v; b = { km: u[0] + l * x, pk: u[4] === v[4] ? u[3] + (v[3] - u[3]) * x : p[3], ligne: p[4] }; }
    }
    if (b) b.ecart = Math.sqrt(m); return b;
  }
  function mn(h) { var x = /^(\d\d?):(\d\d)/.exec(h || ''); return x ? +x[1] * 60 + +x[2] : null; }
  function ecartH(a, z) { return a === null || z === null ? null : ((z - a) % 1440 + 1440) % 1440; }
  // marche : [[gare, heure, arrivée, départ, voie], …] ou null ; de / a / via : sigles de la commande ; ici : [lat, lon] pour recaler l'itinéraire
  function fiche(marche, de, a, via, ici) {
    if (!pret) return null;
    var G, etapes, A = parCode(de), Z = parCode(a), c = function (g) { return [g[2], g[3]]; };
    if (marche && marche.length > 1) {
      G = marche.map(function (m) { return { nom: m[0], h: m[1] || m[3] || m[2], arr: m[2], dep: m[3], voie: m[4], c: parNom(m[0]) }; });
      etapes = G.filter(function (g) { return g.c.length; }).map(function (g) { return c(g.c[0]); });
    } else {
      if (!A || !Z) return null;
      // Fret : contournement de Nîmes et Montpellier ; rive droite par Remoulins et Le Teil ; dans le sens de la marche
      var nord = Z[2] > A[2], E = ici ? [] : ['MCN'].concat(via === 'VAV' ? ['RMS', 'VAV', 'LTE'] : via ? [via] : []).map(parCode).filter(function (g) { return g && g[2] > Math.min(A[2], Z[2]) && g[2] < Math.max(A[2], Z[2]); });
      etapes = [c(A)].concat(ici ? [ici] : (nord ? E : E.reverse()).map(c), [c(Z)]);
    }
    var r = etapes.length > 1 ? trace(etapes) : null;
    if (!G) {
      if (!r) return null; var vu = {};
      G = GA.filter(function (g) { return g[1] !== 'MCN' && (g[1].indexOf('/') < 0 || g === A || g === Z); }).map(function (g) { var p = placer(r.t, g[2], g[3]); return { nom: g[0], c: [g], p: p }; }).filter(function (g) { if (g.p.ecart > 0.35 || vu[g.nom]) return false; vu[g.nom] = 1; return true; })
        .sort(function (x, y) { return x.p.km - y.p.km; });
    }
    var min = 0; G.forEach(function (g) {
      var p = r && g.c.length ? placer(r.t, g.c[0][2], g.c[0][3], min) : null;
      if (p && p.ecart < 0.6) { g.km = p.km; g.pk = p.pk; g.ligne = p.ligne; min = p.km; } delete g.p; delete g.c;
    });
    // Gares sans coordonnées publiques : placées à peu près, d'après les heures de la marche (sinon à intervalles égaux)
    for (var i = 0; i < G.length; i++) if (G[i].km === undefined && i && G[i - 1].km !== undefined) {
      var z = i; while (z < G.length && G[z].km === undefined) z++; if (z === G.length) break;
      var u = G[i - 1], w = G[z], h0 = mn(u.dep || u.h), dh = ecartH(h0, mn(w.arr || w.h));
      for (var n = i; n < z; n++) { var e = ecartH(h0, mn(G[n].h)), q = dh > 0 && e !== null && e <= dh ? e / dh : (n - i + 1) / (z - i + 1); G[n].km = u.km + (w.km - u.km) * q; G[n].approx = true; }
      i = z;
    }
    return { G: G, t: r ? r.t : [], av: r ? r.av : [], T: r ? r.av.slice(0, -1).concat(r.t) : [], Gav: r && r.av.gare || null, km: r ? r.km : 0, marche: !!(marche && marche.length > 1) };
  }
  // Position sur la fiche ; dernier : kilomètre précédent, pour ne pas sauter sur une autre partie du parcours
  function position(f, lat, lon, dernier) {
    if (!f || !f.t.length) return null;
    var p = dernier === undefined ? null : placer(f.t, lat, lon, dernier - 5, dernier + 15);
    if (!p || p.ecart > 0.5) p = placer(f.t, lat, lon);
    if (p.km < 0.02 && f.av && f.av.length > 1) { var q = placer(f.av, lat, lon, -9); if (q && q.km < -0.005 && q.ecart < p.ecart) p = q; }      // avant la première gare
    var ici = Math.max(0, p.km);
    var avant = null, apres = null; f.G.forEach(function (g) { if (g.km === undefined) return; if (g.km <= ici + 0.05) avant = g; else if (!apres) apres = g; });
    p.avant = avant; p.apres = apres; p.reste = apres ? apres.km - p.km : 0; p.prevu = null;
    // Heure prévue à cet endroit, entre les deux points horaires qui l'encadrent
    var h1 = avant && mn(avant.dep || avant.h), h2 = apres && mn(apres.arr || apres.h);
    if (avant && apres && h1 !== null && h2 !== null) p.prevu = h1 + ecartH(h1, h2) * Math.max(0, Math.min(1, (ici - avant.km) / (apres.km - avant.km || 1)));
    if (p.km < -0.3 && f.G[0].km !== undefined) { p.apres = f.G[0]; p.avant = f.Gav; p.reste = f.G[0].km - p.km; p.prevu = null; }      // pas encore à ma gare de départ
    return p;
  }
  // Sigle SNCF d'une gare d'après son nom ; s'il y a des homonymes, la plus proche de la position
  function sigle(nom, lat, lon) { var b = '', m = 60; parNom(nom).forEach(function (g) { var d = dist(lat, lon, g[2], g[3]); if (g[1] && d < m) { m = d; b = g[1]; } }); return b.split('/')[0]; }
  return { sigle: sigle, charger: charger, fiche: fiche, position: position, surLigne: function (a, o) { return proche(a, o, 0.4) >= 0; }, pret: function () { return pret; } };
})();
if (typeof module !== 'undefined') module.exports = LIGNE;
