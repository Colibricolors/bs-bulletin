// Lecture d'une photo du bulletin de freinage, sur le téléphone, sans IA et sans rien envoyer.
// L'image est nettoyée (ombres et traits du tableau retirés), les chiffres sont reconnus par Tesseract,
// puis une valeur n'est gardée que si les additions du bulletin la confirment. Sinon elle reste vide.
var PHOTOBF = (function () {
  // Gris -> inclinaison de la page en degrés (-6 à 6), d'après les lignes horizontales
  function angle(g, w, h) {
    var p = Math.max(1, Math.round(w / 700)), W = Math.floor(w / p), H = Math.floor(h / p), X = [], Y = [], x, y;
    for (y = 1; y < H - 1; y++) for (x = 0; x < W; x += 2) { var i = y * p * w + x * p; if (g[i - p * w] - g[i] > 25) { X.push(x); Y.push(y); } }
    var note = function (a) { var t = Math.tan(a * Math.PI / 180), n = new Float64Array(H + 400), s = 0; for (var k = 0; k < X.length; k++) n[Math.round(Y[k] - X[k] * t) + 200]++; for (k = 0; k < n.length; k++) s += n[k] * n[k]; return s; };
    var best = 0, m = note(0) * 1.02, a, v; for (a = -6; a <= 6; a += 0.5) { v = note(a); if (v > m) { m = v; best = a; } }
    var c = best; for (a = c - 0.4; a <= c + 0.41; a += 0.1) { v = note(a); if (v > m) { m = v; best = a; } }
    return best;
  }
  // Gris -> gris sur fond blanc, sans ombres ni traits
  function nettoyer(g, w, h) {
    var p = 12, W = Math.ceil(w / p), H = Math.ceil(h / p), f = new Uint8Array(W * H), x, y, i, k;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { k = Math.floor(y / p) * W + Math.floor(x / p); i = g[y * w + x]; if (i > f[k]) f[k] = i; }
    var F = new Float32Array(W * H);
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) { var l = []; for (var a = -2; a <= 2; a++) for (var c = -2; c <= 2; c++) l.push(f[Math.min(H - 1, Math.max(0, y + a)) * W + Math.min(W - 1, Math.max(0, x + c))]); l.sort(function (u, v) { return u - v; }); F[y * W + x] = l[12]; }
    var o = new Uint8Array(w * h);
    for (y = 0; y < h; y++) { var yy = Math.min(H - 1.001, Math.max(0, y / p - 0.5)), y0 = Math.floor(yy), dy = yy - y0, y1 = Math.min(H - 1, y0 + 1);
      for (x = 0; x < w; x++) { var xx = Math.min(W - 1.001, Math.max(0, x / p - 0.5)), x0 = Math.floor(xx), dx = xx - x0, x1 = Math.min(W - 1, x0 + 1);
        var b = (F[y0 * W + x0] * (1 - dx) + F[y0 * W + x1] * dx) * (1 - dy) + (F[y1 * W + x0] * (1 - dx) + F[y1 * W + x1] * dx) * dy;
        i = y * w + x; o[i] = Math.max(0, Math.min(255, g[i] * 255 / Math.max(40, b))); } }
    // traits : longues suites de points foncés
    var noir = function (n) { return o[n] < 170; }, t = new Uint8Array(w * h), nh = Math.round(w * 0.03), nv = Math.round(w * 0.02), d;
    for (y = 0; y < h; y++) for (x = 0, d = -1; x <= w; x++) { if (x < w && noir(y * w + x)) { if (d < 0) d = x; } else { if (d >= 0 && x - d >= nh) for (k = d; k < x; k++) t[y * w + k] = 1; d = -1; } }
    for (x = 0; x < w; x++) for (y = 0, d = -1; y <= h; y++) { if (y < h && noir(y * w + x)) { if (d < 0) d = y; } else { if (d >= 0 && y - d >= nv) for (k = d; k < y; k++) t[k * w + x] = 1; d = -1; } }
    for (y = 2; y < h - 2; y++) for (x = 2; x < w - 2; x++) if (t[y * w + x]) for (a = -2; a <= 2; a++) for (c = -2; c <= 2; c++) o[(y + a) * w + x + c] = 255;
    return o;
  }

  var CODES = ['161', '162', '163', '164', '171', '172', '173', '174', '181', '182', '183', '184', '191', '192', '193', '194', '201', '202', '203', '2041', '2042', '211', '212'];
  var med = function (l) { l = l.slice().sort(function (a, b) { return a - b; }); return l[Math.floor(l.length / 2)]; };
  // Une lecture (mots avec leur place) -> { code de ligne : nombres lus dans la première colonne }
  function lignes(M, w) {
    var ch = M.map(function (m) { var s = m.s.replace(/[|\[\]_'’`´"~°;:!]/g, ''); return { s: s, x: m.x0, X: m.x1, y: (m.y0 + m.y1) / 2, n: /^\d+(?:[.,]\d+)?[.,]?$/.test(s) }; });
    // la colonne : la droite (un peu oblique si la photo est prise de biais) où s'arrêtent le plus de nombres
    var N = ch.filter(function (m) { return m.n && m.X > w * 0.3 && m.X < w * 0.85; }), nb = 0, K = 0, X0 = 0, xc = function (y) { return X0 + K * y; };
    N.forEach(function (a) { N.forEach(function (b) { if (b.y - a.y < w * 0.2) return; var k = (b.X - a.X) / (b.y - a.y), o = a.X - k * a.y; if (Math.abs(k) > 0.12) return;
      var e = 0, n = 0; N.forEach(function (z) { var v = Math.abs(z.X - o - k * z.y); if (v < w * 0.008) { n++; e += v; } }); n -= e / (w * 0.08); if (n > nb) { nb = n; K = k; X0 = o; } }); });
    if (nb < 6) return null; var bord = function (m, tol) { return Math.abs(m.X - xc(m.y)) < w * tol; };
    var C = []; ch.forEach(function (m) {
      if (m.x > xc(m.y) - w * 0.1) return; var c = m.s.replace(/[.,\-]/g, ''), k = -1;
      CODES.forEach(function (z, i) { if (c === z || (i > 18 && c.indexOf(z) === 0)) k = i; });
      if (k >= 0) C.push({ k: k, x: m.x, X: m.X, y: m.y });
    });
    var pente = 0, P = [];   // la page peut rester un peu penchée
    C.forEach(function (c) { N.forEach(function (v) { if (bord(v, 0.01) && Math.abs(v.y - c.y) < w * 0.009) P.push((v.y - c.y) / (v.X - c.x)); }); });
    if (P.length > 4) pente = med(P);
    C.forEach(function (c) { c.y += pente * (xc(c.y) - c.x); });
    C.sort(function (a, b) { return a.y - b.y; });       // plus longue suite dans le bon ordre : écarte les numéros mal lus
    var best = [], L = C.map(function (c, i) { var m = []; for (var j = 0; j < i; j++) if (C[j].k < c.k && C[j].l.length > m.length) m = C[j].l; c.l = m.concat([c]); if (c.l.length > best.length) best = c.l; return c; });
    if (L.length < 5 || best.length < 5) return null;
    var Y = {}; best.forEach(function (c) { Y[c.k] = c.y; });
    CODES.forEach(function (z, i) { if (Y[i] !== undefined) return; var a = i, b = i; while (a >= 0 && Y[a] === undefined) a--; while (b < CODES.length && Y[b] === undefined) b++;
      if (a >= 0 && b < CODES.length && b - a <= 3) Y['~' + i] = Y[a] + (Y[b] - Y[a]) * (i - a) / (b - a); });
    var R = {}, col = ch.filter(function (m) { return m.X <= xc(m.y) + w * 0.012 && m.x > xc(m.y) - w * 0.1 && /^[\d.,]+$/.test(m.s) && /\d/.test(m.s); });
    CODES.forEach(function (z, i) { var y = Y[i] === undefined ? Y['~' + i] : Y[i]; if (y === undefined) return;
      var l = col.filter(function (m) { return Math.abs(m.y - y) < w * 0.0095; }).sort(function (a, b) { return a.x - b.x; });
      if (l.length && xc(y) - l[l.length - 1].X < w * 0.03) R[z] = l.map(function (m) { return m.s; }).join('').replace(/[.,]$/, ''); });
    R.droite = ch.filter(function (m) { return m.n && m.X > xc(m.y) + w * 0.08 && m.X < xc(m.y) + w * 0.2 && Y[0] && m.y > Y[0] - w * 0.01 && Y[18] && m.y < Y[18]; }).length; R.haut = Y[0] || 0;
    return R;
  }
  function nombres(l) { var r = []; l.forEach(function (s) { if (s === undefined) return; var v = parseFloat(s.replace(',', '.')); if (isFinite(v) && r.indexOf(v) < 0) r.push(v); }); return r; }

  // passes : [{ mots }] ; w : largeur. Renvoie le document (même forme que la lecture du PDF), cases à cocher = null (à demander)
  function valeurs(passes, w, attendus) {   // attendus : numéros de train de la commande
    var R = passes.map(function (M) { return lignes(M, w); }), D = R.filter(Boolean), d = { manque: [], photo: true, local: true, obs: [], W: [], locos: [], extremes: [], total: null, depart: '', vmax: '', nonSatisfait: '', freinIsole: '', serie: '', indice: '', indiceDE: '', date: '', nums: [] };
    ['explosif', 'md', 'te', 'ordreFR', 'chargeD', 'avarie'].forEach(function (k) { d[k] = null; });
    if (!D.length) return null;
    var c = function (z) { return nombres(D.map(function (r) { return r[z]; })); };
    // total confirmé par l'addition loco + remorquées + wagons
    var somme = function (z, tot, tol, dec) {
      var A = c(z + '1'), B = c(z + '2'), W = c(z + '3'), T = c(tot), ok = null; if (B.indexOf(0) < 0) B.push(0);
      if (dec) { var cent = function (l) { return l.concat(l.filter(function (v) { return v > 1000 && v % 1 === 0; }).map(function (v) { return v / 100; })); }; A = cent(A); W = cent(W); }
      T.forEach(function (t) { A.forEach(function (a) { B.forEach(function (b) { W.forEach(function (x) { if (!ok && t > 0 && x > 0 && Math.abs(a + b + x - t) <= tol) ok = { t: t, a: a, b: b, w: x }; }); }); }); });
      return ok;
    };
    var v = somme('16', '164', 0), l = somme('18', '184', 1.01, true), m = somme('19', '194', 1), f = somme('20', '2041', 1), pct = c('2042'), nec = c('211'), pn = c('212');
    d.locs = v ? v.a : ''; d.locsRem = v ? v.b : ''; d.wagons = v ? v.w : ''; d.nbVeh = v && v.t % 1 === 0 ? v.t : '';
    d.longueur = l ? l.t : ''; d.longWag = l ? l.w : ''; d.masse = m ? m.t : ''; d.masseWag = m ? m.w : '';
    if (!f && m) c('2041').forEach(function (t) { if (!f && pct.some(function (q) { return q > 20 && Math.abs(t * 100 / m.t - q) <= 0.6; })) f = { t: t, w: '' }; });
    d.masseFreinee = f ? f.t : ''; d.freinWag = f ? f.w : '';
    d.pct = ''; if (m && f) pct.forEach(function (q) { if (Math.abs(f.t * 100 / m.t - q) <= 1) d.pct = q; });
    d.necessaire = d.pctNec = ''; if (m) nec.forEach(function (t) { pn.forEach(function (q) { if (Math.abs(t * 100 / m.t - q) <= 1) { d.necessaire = t; d.pctNec = q; } }); });
    d.change = D.some(function (r) { return r.droite >= 6; }); d.apercu = false;
    // Total lu mais pas confirmé par l'addition : à demander, jamais rempli tout seul
    d.doute = {}; [['nbVeh', '164', 2, 80], ['longueur', '184', 40, 1000], ['masse', '194', 80, 4000], ['masseFreinee', '2041', 60, 4000]].forEach(function (x) { var l = c(x[1]).filter(function (n) { return n % 1 === 0 && n >= x[2] && n <= x[3] && D.filter(function (r) { return r[x[1]] === String(n); }).length > 1; }); if (d[x[0]] === '' && l.length === 1) d.doute[x[0]] = l[0]; });
    // En-tête : une date ou un numéro n'est gardé que s'il est lu pareil deux fois
    var haut = Math.max.apply(null, D.map(function (r) { return r.haut; })), H = passes.map(function (M) { return M.filter(function (x) { return !haut || x.y1 < haut - w * 0.25; }); });
    var tous = function (re) { return H.map(function (M) { var o = []; M.forEach(function (x) { var q = x.s.match(re); if (q) q.forEach(function (z) { if (o.indexOf(z) < 0) o.push(z); }); }); return o; }); };
    var N = tous(/(?:^|[^\d])\d{5,6}(?![\d.,])/g).map(function (o) { return o.map(function (z) { return z.replace(/\D/g, ''); }); });
    d.nums = (N[0] || []).filter(function (n) { return !N[1] || N[1].indexOf(n) >= 0; });
    if (!d.nums.length) d.nums = [].concat.apply([], N).filter(function (n, i, l) { return l.indexOf(n) === i && (attendus || []).some(function (a) { return Math.floor(a / 2) === Math.floor(n / 2); }); });
    var dt = H.map(function (M) { var q = /(\d\d)[.\/](\d\d)[.\/](20\d\d)/.exec(M.map(function (x) { return x.s; }).join(' ')); return q ? q[1] + '/' + q[2] + '/' + q[3] : ''; }); d.date = dt.length > 1 && dt[0] && dt[1] && dt[0] !== dt[1] ? '' : dt[0] || dt[1] || '';
    var I = []; H.forEach(function (M) { M.forEach(function (x) { var q = /^\W*(M[AE])(80|90|100|120|140)\b/.exec(x.s.toUpperCase().replace(/[O]/g, '0')); if (q && x.x0 > w * 0.6) I.push({ v: q[1] + q[2], x: x.x0 }); }); });
    I.sort(function (a, b) { return a.x - b.x; }); var fr = I.filter(function (x) { return x.x < I[0].x + w * 0.05; }); if (fr.length && fr.every(function (x) { return x.v === fr[0].v; })) d.indice = fr[0].v;
    H.forEach(function (M) { M.forEach(function (x) { var q = /^\W*(P100|G100|G90)\b/.exec(x.s.toUpperCase()); if (q && fr.length && x.x0 > fr[0].x + w * 0.06) d.indiceDE = q[1]; }); });
    return finir(d);
  }
  // À refaire après chaque réponse Oui / Non
  function finir(d) {
    var p = {}, m = []; ['nbVeh', 'longueur', 'masse', 'masseFreinee'].forEach(function (k) { if (d[k] !== '') p[k] = String(d[k]); else if (d.doute[k] === undefined) m.push(k); });
    if (d.indice) { var k = d.indiceDE ? d.indice + '/' + d.indiceDE : d.indice; d.indiceK = ['MA100/P100', 'ME100/P100', 'MA90/G90', 'MA100/G90', 'MA100/G100'].indexOf(k) >= 0 ? k : d.indice; p.p100 = /\/P100$/.test(d.indiceK); p.indice = d.indiceK.replace(/\/P100$/, ''); } else m.push('indice');
    if (d.md !== null) p.matDang = d.md; if (d.chargeD !== null) p.chargeD = d.chargeD;
    d.manque = m; d.champs = p; return d;
  }
  return { angle: angle, nettoyer: nettoyer, valeurs: valeurs, finir: finir };
})();
if (typeof module !== 'undefined') module.exports = PHOTOBF;
