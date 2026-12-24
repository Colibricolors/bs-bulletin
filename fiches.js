// Recherche dans l'Instruction d'application. Aucun contenu ici : le document vient du serveur privé et reste dans le téléphone.
var FICHES = (function () {
  // Abréviations du métier : l'une trouve l'autre.
  var ABR = [['sar', 'signal d alerte radio'], ['sal', 'signal d alerte lumineux'], ['pn', 'passage a niveau'], ['cg', 'conduite generale'], ['cp', 'conduite principale'],
    ['em', 'engin moteur'], ['va', 'veille automatique'], ['rst', 'radio sol train'], ['iv', 'indicateur de vitesse'], ['bf', 'bulletin de freinage'],
    ['mav', 'marche a vue'], ['mm', 'marche en manoeuvre'], ['mp', 'marche prudente'], ['bal', 'block automatique lumineux'], ['dds', 'demande de secours'],
    ['ltv', 'limitation temporaire de vitesse'], ['vut', 'voie unique temporaire'], ['um', 'unite multiple'], ['hlp', 'haut le pied'], ['fu', 'freinage d urgence']];
  var VIDES = ' le la les l de du des d un une en et ou a au aux sur dans par pour je j ai mon ma mes il y est que qui quoi faire fais si ne n pas plus se s ce cette ';

  function norme(t) {
    return String(t || '').toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  }

  // Le PDF coupe parfois un mot en deux morceaux : pas d'espace quand ils se touchent.
  function colle(l) {
    var o = '', a = null;
    l.forEach(function (e) { o += (a === null ? '' : Math.abs(e[2] - a[2]) > 3 ? '\n' : e[1] - (a[1] + a[5]) > 1.6 || e[1] < a[1] ? ' ' : '') + e[0]; a = e; });
    return o.replace(/[ \t]+/g, ' ');
  }
  // brut : [{n, i:[[texte, x, y, taille, finDeLigne, largeur]]}] -> pages [{n, f, t, x}]
  function pages(brut) {
    return brut.map(function (p) {
      var it = p.i.filter(function (x) { return x[0].trim() && x[1] >= 45 && x[2] > 40 && x[2] < 783; });     // sans les onglets à gauche, le bandeau du haut et le pied de page
      var tete = it.filter(function (x) { return x[3] >= 12 && x[2] > 640; }).sort(function (a, b) { return Math.abs(b[2] - a[2]) > 3 ? b[2] - a[2] : a[1] - b[1]; });
      var k = -1, f = '', t = '', vu = '', T = [], sommaire = tete.filter(function (x) { return /^\s*fiches?\b/i.test(x[0]); }).length > 2;
      for (var n = 0; n < tete.length && !sommaire; n++) if (/^\s*fiche\s*(\d{4}|$)/i.test(tete[n][0])) { var no = (/^\s*fiche\s*(\d{4})/i.exec(tete[n][0]) || [])[1]; if (k < 0 || (no && no !== vu)) k = n; if (no) vu = no; }
      if (k >= 0) {
        var y = tete[k][2];
        T = tete.slice(k).filter(function (x) { return y - x[2] <= 42 && Math.abs(x[3] - tete[k][3]) <= 2; });
        t = colle(T).replace(/\s+/g, ' ').trim();
        f = (/^fiche\s*(\d{4})/i.exec(t) || [])[1] || '';
        t = t.replace(/^fiche\s*\d{4}\s*:?\s*/i, '').replace(/\(\s*\d+\s*\/\s*\d+\s*\).*$/, '').replace(/[\ue000-\uf8ff]/g, '-').trim();
        if (/^bis\b/i.test(t)) { f += ' bis'; t = t.replace(/^bis\s*/i, ''); }
      }
      var x = colle(f ? it.filter(function (e) { return T.indexOf(e) < 0; }) : it);   // le titre est gardé à part
      // page sans numéro de fiche mais avec un vrai contenu : trouvable quand même
      if ((x.match(/^\s*FICHE \d{4}/gm) || []).length > 2) sommaire = true;
      if (!f && !sommaire && x.length > 400) { f = 'p. ' + p.n; t = colle(tete.slice(0, 3)).replace(/\s+/g, ' ').trim() || 'Page ' + p.n; }
      return { n: p.n, f: f, t: t, x: x };
    });
  }

  // Une entrée par fiche, avec toutes ses pages. Sommaires et intercalaires écartés.
  function index(ps) {
    var l = [], par = {};
    ps.forEach(function (p) {
      if (!p.f) return;
      var e = par[p.f]; if (!e) { e = par[p.f] = { f: p.f, t: p.t, P: [], x: '' }; l.push(e); }
      if (p.t.length > e.t.length) e.t = p.t;
      e.P.push(p.n); e.x += (e.x ? '\n' : '') + p.x;
    });
    l.forEach(function (e) {
      e.st = ' ' + norme(e.f.replace(/^p\. /, 'page ') + ' ' + e.t) + ' '; e.s = ' ' + norme(e.x) + ' ';
      e.liens = []; (e.x.match(/fiches?\s*:?\s*\d{4}(?:\s*bis)?/gi) || []).forEach(function (m) { var n = /\d{4}/.exec(m)[0] + (/bis/i.test(m) ? ' bis' : ''); if (n !== e.f && par[n] && e.liens.indexOf(n) < 0) e.liens.push(n); });
    });
    return l;
  }

  // Question -> groupes de mots équivalents : [['sar', 'signal d alerte radio'], ['tension']]
  function groupes(q) {
    var s = ' ' + norme(q).replace(/\bmanque\b/g, 'absence') + ' ', G = [];
    ABR.forEach(function (a) { if (s.indexOf(' ' + a[1] + ' ') >= 0) { s = s.replace(' ' + a[1] + ' ', ' '); G.push([a[1], a[0]]); } });
    s.trim().split(' ').forEach(function (m) {
      if (!m || VIDES.indexOf(' ' + m + ' ') >= 0) return;
      var a = ABR.filter(function (x) { return x[0] === m; })[0];
      G.push(a ? [m, a[1]] : [m.length > 4 ? m.replace(/[sx]$/, '') : m]);
    });
    return G;
  }
  // Mot court = mot entier (« SAR » ne doit pas trouver « nécessaire ») ; mot long = début de mot (« panto » trouve « pantographe »).
  function compte(texte, m, debut) {
    var c = ' ' + m + (m.length <= 3 && !debut ? ' ' : ''), n = 0, i = -1;
    while ((i = texte.indexOf(c, i + 1)) >= 0) n++;
    return n;
  }

  function chercher(l, q) {
    var G = groupes(q), r = passe(false);
    if (!r.length) r = passe(true);
    return r;
    function passe(debut) {
      if (!G.length) return [];
      var out = [];
      l.forEach(function (e) {
        var pts = 0, ok = 0;
        G.forEach(function (g) {
          var t = 0, c = 0; g.forEach(function (m) { t += compte(e.st, m, debut); c += compte(e.s, m, debut); });
          if (t || c) { ok++; pts += (t ? 20 : 0) + Math.min(c, 8); }
        });
        if (ok === G.length || (G.length > 2 && ok >= G.length - 1)) out.push({ e: e, tous: ok === G.length, pts: pts + (ok === G.length ? 100 : 0) });
      });
      if (out.some(function (o) { return o.tous; })) out = out.filter(function (o) { return o.tous; });
      return out.sort(function (a, b) { return b.pts - a.pts || (a.e.f < b.e.f ? -1 : 1); });
    }
  }

  // Morceaux du texte d'origine à surligner : [[début, fin]]
  function marques(txt, q) {
    var G = groupes(q), out = [], re = /[A-Za-zÀ-ÿŒœ0-9]+/g, m, W = [];
    while ((m = re.exec(txt))) W.push([norme(m[0]), m.index, m.index + m[0].length]);
    G.forEach(function (g) { g.forEach(function (mot) {
      var p = mot.split(' ');
      for (var i = 0; i + p.length <= W.length; i++) {
        var ok = p.every(function (x, k) { var w = W[i + k][0]; return p.length > 1 || x.length <= 3 ? w === x : w.indexOf(x) === 0; });
        if (ok) out.push([W[i][1], W[i + p.length - 1][2]]);
      }
    }); });
    out.sort(function (a, b) { return a[0] - b[0]; });
    return out.filter(function (x, i) { return !i || x[0] >= out[i - 1][1]; });
  }
  return { norme: norme, pages: pages, index: index, chercher: chercher, marques: marques, groupes: groupes };
})();
if (typeof module !== 'undefined') module.exports = FICHES;
