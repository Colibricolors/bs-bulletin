// Contrôle des durées de travail et de repos. Les durées à respecter (L) viennent du serveur.
// Tout est en minutes. niv : 'ko' = dépassé, 'warn' = à vérifier (dérogation possible), 'ok', 'info'.
var REGLES = (function () {
  function hm(h) { var x = /^(\d\d?):(\d\d)$/.exec(h || ''); return x ? +x[1] * 60 + +x[2] : null; }
  function mod(n) { return ((n % 1440) + 1440) % 1440; }
  function abs(d, h) {   // « 23/12/26 » ou « 23/12/2026 » + heure -> minutes absolues (heure locale)
    var x = /^(\d\d)\/(\d\d)\/(\d\d(?:\d\d)?)$/.exec(d || ''), m = hm(h); if (!x || m === null) return null;
    return Math.round(new Date(+x[3] < 100 ? 2000 + +x[3] : +x[3], x[2] - 1, +x[1], 0, m).getTime() / 60000);
  }
  function dur(m) { m = Math.round(m); return Math.floor(m / 60) + ' h ' + ('0' + m % 60).slice(-2); }
  function quand(t) { var d = new Date(t * 60000), p = function (n) { return ('0' + n).slice(-2); }; return p(d.getDate()) + '/' + p(d.getMonth() + 1) + ' à ' + p(d.getHours()) + ':' + p(d.getMinutes()); }
  function heureDe(t) { var d = new Date(t * 60000); return d.getHours() * 60 + d.getMinutes(); }
  function minuit(t) { var d = new Date(t * 60000); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 60000; }
  function joursEntre(a, b) { return Math.round((minuit(b) - minuit(a)) / 1440); }

  // Minutes de l'intervalle [a,b] comprises chaque jour entre h1 et h2 (h2 peut dépasser minuit)
  function dansPlage(a, b, h1, h2) {
    var s = 0;
    for (var j = minuit(a) - 1440; j <= b; j += 1440) s += Math.max(0, Math.min(b, j + h2) - Math.max(a, j + h1));
    return s;
  }

  // Une journée de service à partir du bulletin (b) et de la commande (pf). null si les heures manquent.
  function service(jour, b, pf, L) {
    pf = pf || {};
    var ref = pf.psReelle || b.psReelle, base = abs(pf.datePS || jour, ref), r = hm(b.psReelle), f = hm(b.fsReelle);
    if (base === null || r === null || f === null || r === f) return null;
    var ec = mod(r - hm(ref)); if (ec > 720) ec -= 1440;
    var ps = base + ec, fs = ps + mod(f - r);
    var at = function (h) { var m = hm(h); return m === null ? null : ps + mod(m - r); };
    var sg = function (v) { return String(v || '').trim().split(/[\/ ]/)[0].toUpperCase(); };   // « PPN Agence » = PPN
    var s = { jour: jour, ps: ps, fs: fs, lieuPS: sg(b.lieuPS), lieuFS: sg(b.lieuFS), conduites: [], taxi: 0, vsApres: 0, pause: 0, pauseDeb: null };
    var legs = pf.legs || [], intact = legs.length && b.depReelle === pf.depReelle && b.arrReelle === pf.arrReelle;
    (intact ? legs : [{ hd: b.depReelle, ha: b.arrReelle }]).forEach(function (l) {
      var x = at(l.hd), y = hm(l.ha); if (x === null || y === null) return;
      y = x + mod(y - hm(l.hd)); if (y > x) s.conduites.push([x, y]);
    });
    if (b.pause && hm(b.pauseDeb) !== null && hm(b.pauseFin) !== null) { s.pauseDeb = at(b.pauseDeb); s.pause = mod(hm(b.pauseFin) - hm(b.pauseDeb)); }
    // Une pause prise pendant le trajet coupe la conduite en deux
    if (s.pauseDeb !== null && s.pause) s.conduites = s.conduites.reduce(function (l, c) {
      var p1 = s.pauseDeb, p2 = p1 + s.pause; if (p2 <= c[0] || p1 >= c[1]) return l.concat([c]);
      return l.concat([[c[0], p1], [p2, c[1]]].filter(function (x) { return x[1] > x[0]; }));
    }, []);
    var finC = s.conduites.length ? s.conduites[s.conduites.length - 1][1] : null;
    (b.trajets || []).forEach(function (t) {
      var x = at(t.hd), y = hm(t.ha); if (x === null || y === null) return;
      var d = mod(y - hm(t.hd));
      if (/Taxi|Train voyageur|Train DB/.test(t.mode)) s.taxi += d * (100 - (+t.pct || L.taxiPct)) / 100;
      if (t.mode === 'Véhicule de service' && finC !== null && x >= finC) s.vsApres += d;
    });
    var ecart = function (x, y) { x = hm(x); y = hm(y); if (x === null || y === null) return 0; var d = mod(y - x); return Math.min(d, 1440 - d); };
    s.decPS = ecart(pf.psPrevue, pf.psReelle); s.decFS = ecart(pf.fsPrevue, pf.fsReelle);   // décalages annoncés par la commande, pas les retards du jour
    s.amp = fs - ps;
    s.tte = s.amp - s.pause - s.taxi;
    s.conduite = s.conduites.reduce(function (n, c) { return n + c[1] - c[0]; }, 0);
    var av = 0, ap = 0; s.conduites.forEach(function (c) { if (s.pauseDeb !== null && s.pause >= L.pause && c[0] >= s.pauseDeb) ap += c[1] - c[0]; else av += c[1] - c[0]; });
    s.conduiteSuite = Math.max(av, ap);                                       // la plus longue sans pause
    s.pauseCmd = pf.pause === undefined ? !!b.pause : !!pf.pause;             // c'est la pause de la commande qui donne droit à la conduite la plus longue
    var nuitP = s.pauseDeb === null ? 0 : dansPlage(s.pauseDeb, s.pauseDeb + s.pause, 1320, 1740);
    s.minNuit = dansPlage(ps, fs, 1320, 1740) - nuitP;
    s.nuit = s.minNuit >= L.nuit;                 // 2 h 30 entre 22 h et 5 h
    s.conduiteNuit = s.conduites.reduce(function (n, c) { return n + dansPlage(c[0], c[1], 30, 270); }, 0);   // entre 0 h 30 et 4 h 30
    return s;
  }

  // Jours sans service entre deux services, d'après le planning : R123 = repos périodique, rien d'écrit = journée blanche.
  // null si le planning ne couvre pas tous ces jours.
  function entre(p, s, plan) {
    var l = [], n = joursEntre(p.fs, s.ps); if (!plan) return null;
    for (var i = 1; i < n; i++) { var d = new Date((minuit(p.fs) + i * 1440 + 180) * 60000), z = function (x) { return ('0' + x).slice(-2); }, j = z(d.getDate()) + '/' + z(d.getMonth() + 1) + '/' + d.getFullYear(); if (plan[j] === undefined) return null; l.push({ j: j.slice(0, 5), v: plan[j], r: /^R\d+$/.test(plan[j]), t: minuit(d.getTime() / 60000) }); }
    return l;
  }
  function suiteR(l) { var o = []; l.some(function (x) { if (x.r) o.push(x); return !x.r && o.length; }); return o; }     // premiers R qui se suivent
  // Le repos périodique tient-il ? Un R seul : de 22 h la veille à 5 h le lendemain ; deux ou trois : de 23 h à 3 h.
  function tient(R, fs, ps) { var x = R.length > 1; return { x: x, fin: R[0].t - (x ? 60 : 120), deb: R[R.length - 1].t + 1440 + (x ? 180 : 300), ok: (fs === null || fs <= R[0].t - (x ? 60 : 120)) && (ps === null || ps >= R[R.length - 1].t + 1440 + (x ? 180 : 300)) }; }

  // Marque les grandes périodes de travail : un repos d'au moins 31 h à la résidence avec un jour entier libre en ouvre une nouvelle,
  // sauf si le planning montre seulement des journées blanches, sans repos périodique.
  function periodes(S, L, plan) {
    var g = 0;
    S.forEach(function (s, i) {
      if (i) { var p = S[i - 1]; if (p.lieuFS === L.residence && s.ps - p.fs >= 1860 && joursEntre(p.fs, s.ps) >= 2) { var e = entre(p, s, plan); if (!e || e.some(function (x) { return x.v !== ''; })) g++; } }
      s.gpt = g;
    });
  }

  // Repos réduit déjà utilisé ? (RJR : une fois par période ; RHR : une fois toutes les 3 périodes)
  function dejaReduit(S, p, n, L) {
    var maison = p.lieuFS === L.residence, min = maison ? L.rjr : L.rhr, deja = null;
    for (var i = 1; i < S.length; i++) {
      var a = S[i - 1], b = S[i];
      if (b === n || (a.lieuFS === L.residence) !== maison) continue;
      if (maison ? b.gpt !== n.gpt : Math.abs(b.gpt - n.gpt) > 2) continue;
      if (b.ps - a.fs < min) deja = b;
    }
    return deja;
  }
  // Repos périodiques annoncés par le planning juste après ce service
  function rpApres(S, s, plan) {
    var RP = [], q0 = minuit(s.fs) + 1440;
    if (plan) for (var y = 0; y < 5; y++) { var dj = new Date((q0 + y * 1440 + 180) * 60000), cj = ('0' + dj.getDate()).slice(-2) + '/' + ('0' + (dj.getMonth() + 1)).slice(-2) + '/' + dj.getFullYear(), tj = minuit(dj.getTime() / 60000);
      if (plan[cj] === undefined || S.some(function (x) { return minuit(x.ps) === tj; })) break; var er = /^R\d+$/.test(plan[cj]); if (!er && (RP.length || plan[cj] !== '')) break; if (er) RP.push({ j: cj.slice(0, 5), v: plan[cj], t: tj }); }
    return RP;
  }
  // Premier et dernier service de l'absence de la résidence qui contient le service k
  function absence(S, k, L) {
    var a = k; while (a > 0 && S[a].lieuPS !== L.residence && S[a - 1].lieuFS !== L.residence && S[a].ps - S[a - 1].fs < 2880) a--;
    var z = k; while (z < S.length - 1 && S[z].lieuFS !== L.residence && S[z + 1].lieuPS !== L.residence && S[z + 1].ps - S[z].fs < 2880) z++;
    return [a, z];
  }

  // Jusqu'où peut aller cette journée ? fin : fin de service la plus tardive, avec la prise de service actuelle ;
  // decal : toute la journée déplacée en bloc. On avance minute par minute jusqu'à la première règle dépassée.
  function marge(liste, jour, b, pf, L, plan) {
    var S = liste.filter(Boolean).sort(function (x, y) { return x.ps - y.ps; }); periodes(S, L, plan);
    var k = -1; S.forEach(function (s, i) { if (s.jour === jour) k = i; }); if (k < 0) return null;
    var s = S[k], p = S[k - 1], n = S[k + 1], RP = rpApres(S, s, plan), E = p ? entre(p, s, plan) : null, RA = E ? suiteR(E) : [];
    var finRP = RP.length ? tient(RP, s.fs, null).fin : null, debRP = RA.length ? tient(RA, null, s.ps).deb : null;
    var amp14 = !S.some(function (x) { return x !== s && x.gpt === s.gpt && x.amp > L.amplitude; });
    var lundi = minuit(s.ps) - ((new Date(s.ps * 60000).getDay() + 6) % 7) * 1440, tot = function (f) { return S.reduce(function (m, x) { return x !== s && f(x) ? m + x.tte : m; }, 0); };
    var sem = tot(function (x) { return x.ps >= lundi - 60 && x.ps < lundi + 10080; }), gpt = tot(function (x) { return x.gpt === s.gpt; });
    var repos = function (x, y, der) { var maison = x.lieuFS === L.residence, nuit = x.nuit || y.nuit; return der && !dejaReduit(S, x === s2_ ? s : x, y === s2_ ? s : y, L) ? (maison ? (nuit ? L.rjrMinNuit : L.rjrMin) : L.rhrMin) : maison ? L.rjr : L.rhr; }, s2_ = null;
    var h = function (m) { return Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + ('0' + m % 60).slice(-2) : ''); };
    // première règle dépassée par la journée x, ou '' ; der : avec les dérogations encore disponibles
    var casse = function (x, der) {
      s2_ = x; var mA = x.nuit ? L.amplitudeNuit : der && amp14 ? L.amplitudeMax : L.amplitude, mT = x.conduiteNuit >= 120 ? L.tteNuitConduite : x.nuit ? L.tteNuit : L.tte, r;
      if (x.amp > mA) return 'amplitude' + (x.nuit ? ' de nuit' : '') + ', ' + h(mA);
      if (x.tte > mT) return 'temps de travail' + (x.nuit ? ' de nuit' : '') + ', ' + h(mT);
      if (sem + x.tte > L.tteSemaine) return 'travail sur la semaine, ' + h(L.tteSemaine);
      if (gpt + x.tte > L.tteSemaine) return 'travail sur la période, ' + h(L.tteSemaine);
      if (x.nuit && x.conduite >= L.conduiteNuitVS && x.vsApres > L.vsApresNuit) return 'véhicule de service après conduite de nuit, ' + h(L.vsApresNuit);
      if (p && p.gpt === s.gpt && x.ps - p.fs < (r = repos(p, x, der))) return 'repos avant, ' + h(r);
      if (n && n.gpt === s.gpt && n.ps - x.fs < (r = repos(x, n, der))) return 'repos avant le service suivant, ' + h(r);
      if (debRP !== null && x.ps < debRP) return 'repos périodique avant, jusqu\'à ' + quand(debRP).split(' à ')[1];
      if (finRP !== null && x.fs > finRP) return 'repos périodique qui commence à ' + quand(finRP).split(' à ')[1];
      var S2 = S.map(function (y) { return y === s ? x : y; }), az = absence(S2, k, L);
      if (S2[az[0]].lieuPS === L.residence && S2[az[1]].lieuFS === L.residence && S2[az[1]].fs - S2[az[0]].ps > L.absence) return 'absence de Perpignan, ' + h(L.absence);
      return '';
    };
    var copie = function (o) { return JSON.parse(JSON.stringify(o || {})); }, heure = function (m) { m = mod(m); return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2); };
    var finA = function (t) { var c = copie(b); c.fsReelle = heure(hm(b.psReelle) + t - s.ps); return service(jour, c, pf, L); };
    var blocA = function (d) {
      var c = copie(b), q = copie(pf); q.psReelle = q.psReelle || b.psReelle; var m = function (o, k) { if (o && hm(o[k]) !== null) o[k] = heure(hm(o[k]) + d); };
      ['psReelle', 'fsReelle', 'depReelle', 'arrReelle', 'pauseDeb', 'pauseFin'].forEach(function (k) { m(c, k); }); ['depReelle', 'arrReelle'].forEach(function (k) { m(q, k); });
      (c.trajets || []).forEach(function (t) { m(t, 'hd'); m(t, 'ha'); }); (q.legs || []).forEach(function (l) { m(l, 'hd'); m(l, 'ha'); });
      return service(jour, c, q, L);
    };
    var finMax = function (der) {
      var t = s.fs, r = casse(s, der), x;
      if (r) { while (t > s.ps + 60) { x = finA(--t); if (x && !casse(x, der)) return { t: t, r: r }; } return { t: null, r: r }; }
      while (t < s.ps + 1439) { x = finA(t + 1); r = x ? casse(x, der) : ''; if (!x || r) break; t++; }
      return { t: t, r: r };
    };
    var N = finMax(false), D = finMax(true), dec = null, pas = function (sens) { var d = 0, r = '', x; while (Math.abs(d) < 719) { x = blocA(d + sens); r = x ? casse(x, false) : ''; if (!x || r) break; d += sens; } return { t: s.ps + d, r: r }; };
    if (!casse(s, false)) dec = { tot: pas(-1), tard: pas(1) };
    return { ps: s.ps, fs: s.fs, fin: N, der: D.t !== null && (N.t === null || D.t > N.t) ? D : null, decal: dec,
      suivant: n && n.gpt === s.gpt ? null : RP.length ? null : { repos: s.lieuFS === L.residence ? L.rjr : L.rhr } };
  }

  function controler(liste, jour, L, hist, plan) {
    var S = liste.filter(Boolean).sort(function (a, b) { return a.ps - b.ps; }), R = [];
    periodes(S, L, plan);
    var k = -1; S.forEach(function (s, i) { if (s.jour === jour) k = i; }); if (k < 0) return R;
    var s = S[k], G = S.filter(function (x) { return x.gpt === s.gpt; });
    var add = function (id, niv, titre, valeur, max, detail) { R.push({ id: id, niv: niv, titre: titre, valeur: valeur, max: max, detail: detail || '' }); };
    var dep = function (v, m) { return 'Dépassement de ' + dur(v - m) + '.'; };

    // Amplitude
    var maxA = s.nuit ? L.amplitudeNuit : L.amplitude, autres;
    if (s.amp <= maxA) add('amp', 'ok', 'Amplitude' + (s.nuit ? ' de nuit' : ''), dur(s.amp), dur(maxA));
    else if (s.nuit || s.amp > L.amplitudeMax) add('amp', 'ko', 'Amplitude' + (s.nuit ? ' de nuit' : ''), dur(s.amp), dur(s.nuit ? maxA : L.amplitudeMax), dep(s.amp, s.nuit ? maxA : L.amplitudeMax));
    else {
      autres = G.filter(function (x) { return x !== s && x.amp > L.amplitude; });
      add('amp', autres.length ? 'ko' : 'warn', 'Amplitude', dur(s.amp), dur(L.amplitude), autres.length
        ? 'Jusqu\'à ' + dur(L.amplitudeMax) + ' une seule fois par période : déjà utilisé le ' + autres[0].jour.slice(0, 5) + '.'
        : 'Permis jusqu\'à ' + dur(L.amplitudeMax) + ', une seule fois par période de travail.');
    }

    // Temps de travail
    var maxT = L.tte, pq = '';
    if (s.nuit) { maxT = L.tteNuit; pq = 'Service de nuit. '; }
    if (s.conduiteNuit >= 120) { maxT = L.tteNuitConduite; pq = 'Au moins 2 h de conduite entre 0 h 30 et 4 h 30. '; }
    add('tte', s.tte > maxT ? 'ko' : 'ok', 'Temps de travail', dur(s.tte), dur(maxT), pq + (s.tte > maxT ? dep(s.tte, maxT) + ' ' : '') +
      (s.tte > L.rcTte ? 'RC gagné : ' + dur(s.tte - L.rcTte) + '.' : s.tte < L.ttePaye ? 'Payé ' + dur(L.ttePaye) + ' au minimum.' : ''));

    // Conduite
    if (s.conduite) {
      var maxC = s.pauseCmd ? L.conduite : L.conduiteSuite, quoi = s.pauseCmd ? 'Avec une pause dans la commande.' : 'Pas de pause dans la commande.';
      add('cond', s.conduite > maxC ? 'ko' : 'ok', 'Temps de conduite', dur(s.conduite), dur(maxC), quoi + (s.conduite > maxC ? ' ' + dep(s.conduite, maxC) : s.conduiteSuite > L.conduiteSuite ? ' Dont ' + dur(s.conduiteSuite) + ' sans pause : le tableau dit ' + dur(L.conduiteSuite) + ' consécutives.' : ''));
      if (s.nuit && s.conduite >= L.conduiteNuitVS && s.vsApres > L.vsApresNuit) add('vs', 'ko', 'Véhicule de service après conduite de nuit', dur(s.vsApres), dur(L.vsApresNuit), dep(s.vsApres, L.vsApresNuit));
    }

    // Pause
    if (s.pauseDeb !== null) {
      if (s.pause < L.pause) add('pause', 'ko', 'Pause', s.pause + ' min', L.pause + ' min', 'La pause doit durer au moins ' + L.pause + ' min d\'un seul tenant.');
      else if (s.pauseDeb - s.ps < L.pauseDebut) add('pause', 'warn', 'Pause trop tôt', dur(s.pauseDeb - s.ps) + ' après la PS', dur(L.pauseDebut), 'Pas de pause avant 1 h 30 de travail, sauf repas.');
      else add('pause', 'ok', 'Pause', s.pause + ' min', L.pause + ' min');
    }

    // Repos avant et après
    var repos = function (p, n, id, titre) {
      var g = n.ps - p.fs; if (g < 0 || n.gpt !== p.gpt) return;
      var maison = p.lieuFS === L.residence, nuit = p.nuit || n.nuit;
      var min = maison ? L.rjr : L.rhr, plancher = maison ? (nuit ? L.rjrMinNuit : L.rjrMin) : L.rhrMin, nom = titre + (maison ? ' (RJR)' : ' (RHR)'), rc = !maison && g < L.rcRhr ? 'RC gagné : ' + dur(L.rcRhr - g) + '.' : '';
      if (g >= min) { add(id, 'ok', nom, dur(g), dur(min), rc); return; }
      if (g < plancher) { add(id, 'ko', nom, dur(g), dur(min), 'Il manque ' + dur(min - g) + '. Même en réduction, le minimum est ' + dur(plancher) + '.'); return; }
      var deja = dejaReduit(S, p, n, L);
      add(id, deja ? 'ko' : 'warn', nom, dur(g), dur(min), 'Réduction permise jusqu\'à ' + dur(plancher) + ', une seule fois ' + (maison ? 'par période de travail' : 'toutes les 3 périodes') +
        (deja ? ' : déjà utilisée avant le ' + deja.jour.slice(0, 5) + '.' : '.') + (rc ? ' ' + rc : ''));
    };
    if (k > 0) repos(S[k - 1], s, 'avant', 'Repos avant');
    if (k < S.length - 1) repos(s, S[k + 1], 'apres', 'Repos après');

    // Repos périodique avant : d'après le planning quand il couvre ces jours, sinon d'après les jours sans commande
    var E = k > 0 ? entre(S[k - 1], s, plan) : null, RA = E ? suiteR(E) : [], blancs = E ? E.filter(function (x) { return x.v === ''; }) : [];
    var noms = function (l) { return l.map(function (x) { return x.v + ' le ' + x.j; }).join(', '); }, blanc = blancs.length ? 'Journée blanche le ' + blancs.map(function (x) { return x.j; }).join(' et le ') + '.' : '';
    if (RA.length) {
      var tr = tient(RA, S[k - 1].fs, s.ps);
      add('rp', tr.ok ? 'ok' : 'warn', 'Repos périodique avant', dur(s.ps - S[k - 1].fs), '', noms(RA) + '. ' + (blanc ? blanc + ' ' : '') + (tr.ok ? '' : 'À vérifier : ' + [S[k - 1].fs > tr.fin ? 'fin de service le ' + quand(S[k - 1].fs) + ' au lieu de ' + quand(tr.fin).split(' à ')[1] + ' au plus tard' : '', s.ps < tr.deb ? 'reprise le ' + quand(s.ps) + ' au lieu de ' + quand(tr.deb).split(' à ')[1] + ' au plus tôt' : ''].filter(Boolean).join(', ') + '.'));
    } else if (E && blancs.length) add('rp', 'info', 'Avant ce service', '', '', blanc + ' Pas de repos périodique au planning ce jour-là.');
    if (k > 0 && S[k - 1].gpt !== s.gpt && !E) {
      var p = S[k - 1], libres = joursEntre(p.fs, s.ps) - 1, d1 = libres > 1 ? 1380 : 1320, d2 = libres > 1 ? 180 : 300;
      if (libres <= 3) add('rp', heureDe(p.fs) > d1 || heureDe(s.ps) < d2 ? 'warn' : 'ok', 'Repos périodique avant', dur(s.ps - p.fs), '', heureDe(p.fs) > d1 || heureDe(s.ps) < d2
        ? 'Pas de planning reçu pour ces jours. À vérifier : fin de service avant ' + d1 / 60 + ' h et reprise après ' + d2 / 60 + ' h.' : '');
    }
    // Repos périodique après, dès que le planning l'annonce : la fin de service doit le laisser commencer à l'heure
    var RP = rpApres(S, s, plan);
    if (RP.length) {
      var tp = tient(RP, s.fs, null), long6 = RP.length === 1 && joursEntre(G[0].ps, s.ps) + 1 >= L.gptJours;
      add('rpa', tp.ok && !long6 ? 'ok' : 'warn', 'Repos périodique après', '', '', noms(RP) + '.' + (tp.ok ? '' : ' À vérifier : fin de service prévue le ' + quand(s.fs) + ', après le ' + quand(tp.fin) + '.') + (long6 ? ' Après une période de ' + L.gptJours + ' jours, il doit être double.' : ''));
    }

    var jours = function (g) { var l = S.filter(function (x) { return x.gpt === g; }); return joursEntre(l[0].ps, l[l.length - 1].ps) + 1; };
    if (k > 0 && S[k - 1].gpt !== s.gpt) {
      if ((E ? RA.length === 1 : libres === 1) && jours(S[k - 1].gpt) >= L.gptJours) add('rpd', blancs.length ? 'warn' : 'ko', 'Repos périodique double', '1 jour', '2 jours', 'Après une période de ' + L.gptJours + ' jours, le repos périodique double est obligatoire.');
      for (var q = k, rs = 0; q > 0; q--) if (S[q - 1].gpt !== S[q].gpt) { var eq = entre(S[q - 1], S[q], plan); if (eq ? suiteR(eq).length !== 1 : joursEntre(S[q - 1].fs, S[q].ps) !== 2) break; rs++; }
      if (rs > L.rpSimples) add('rps', 'ko', 'Repos périodiques simples de suite', String(rs), String(L.rpSimples), 'Le repos périodique devait être double.');
    }

    // Absence de la résidence : de la PS à Perpignan jusqu'à la FS à Perpignan
    var az = absence(S, k, L), a = az[0], z = az[1];
    if (S[a].lieuPS === L.residence && (a !== z || S[z].lieuFS !== L.residence)) {
      var limite = S[a].ps + L.absence;
      if (S[z].lieuFS === L.residence) {
        var ab = S[z].fs - S[a].ps;
        add('abs', ab > L.absence ? 'ko' : 'ok', 'Absence de Perpignan', dur(ab), dur(L.absence), ab > L.absence
          ? 'De la prise de service du ' + quand(S[a].ps) + ' à la fin de service du ' + quand(S[z].fs) + '. Tu devais finir au plus tard le ' + quand(limite) + '. À justifier (aléa).'
          : 'Fin de service à Perpignan au plus tard le ' + quand(limite) + '.');
      } else add('abs', 'info', 'Retour à Perpignan', '', dur(L.absence), 'Fin de service au plus tard le ' + quand(limite) + '.');
    }

    // Semaine (lundi-dimanche) et période de travail
    var lundi = minuit(s.ps) - ((new Date(s.ps * 60000).getDay() + 6) % 7) * 1440;
    var som = function (l) { return l.reduce(function (n, x) { return n + x.tte; }, 0); };
    var sem = som(S.filter(function (x) { return x.ps >= lundi - 60 && x.ps < lundi + 10080; })), gpt = som(G);
    add('sem', sem > L.tteSemaine ? 'ko' : 'ok', 'Travail sur la semaine', dur(sem), dur(L.tteSemaine), sem > L.tteSemaine ? dep(sem, L.tteSemaine) : '');
    if (gpt > L.tteSemaine) add('gptT', 'ko', 'Travail sur la période', dur(gpt), dur(L.tteSemaine), dep(gpt, L.tteSemaine));
    var nj = joursEntre(G[0].ps, G[G.length - 1].ps) + 1;
    add('gpt', nj > L.gptJours || G.length > L.gptJS ? 'warn' : 'ok', 'Période de travail', nj + ' jour' + (nj > 1 ? 's' : '') + ', ' + G.length + ' service' + (G.length > 1 ? 's' : ''), L.gptJours + ' jours',
      nj > L.gptJours || G.length > L.gptJS ? 'À vérifier : 6 jours et 6 services au plus entre deux repos périodiques.' : nj === L.gptJours ? 'Repos périodique double obligatoire ensuite.' : '');
    // Moyenne sur 4 semaines glissantes, avec les journées gardées par l'appli
    if (hist && L.tteMoyenne) {
      var tot = 0, vieux = null, fin = minuit(s.ps);
      Object.keys(hist).forEach(function (x) { var t = hist[x].ps, n = joursEntre(t, fin); if (n < 0) return; if (n < 28) tot += hist[x].tte; if (vieux === null || n > vieux) vieux = n; });
      if (vieux >= 27 || tot > 4 * L.tteMoyenne) add('moy', tot > 4 * L.tteMoyenne ? 'ko' : 'ok', 'Moyenne sur 4 semaines', dur(tot / 4), dur(L.tteMoyenne), tot > 4 * L.tteMoyenne ? dep(tot / 4, L.tteMoyenne) : '');
    }
    return R;
  }
  // Primes de la journée : { titre, detail, eur } ; eur vide = majoration en pourcentage
  function primes(liste, jour, L) {
    var S = liste.filter(Boolean).sort(function (a, b) { return a.ps - b.ps; }), P = L.primes, R = [], k = -1;
    S.forEach(function (s, i) { if (s.jour === jour) k = i; }); if (k < 0 || !P) return R;
    var s = S[k], p = S[k - 1], d = Math.max(s.decPS, s.decFS), v;
    if (d) {
      v = P.decalage.filter(function (x) { return d <= x[0]; })[0];
      if (v) R.push({ titre: 'Décalage', detail: [s.decPS ? 'PS de ' + dur(s.decPS) : '', s.decFS ? 'FS de ' + dur(s.decFS) : ''].filter(Boolean).join(', '), eur: v[1] });
    }
    if (p && p.lieuFS !== L.residence && s.lieuPS !== L.residence && s.ps - p.fs < 2880) {
      v = P.rhr.filter(function (x) { return s.ps - p.fs >= x[0]; }).pop();
      if (v) R.push({ titre: 'RHR', detail: dur(s.ps - p.fs), eur: v[1] });
    } else if (p && p.lieuFS === L.residence && s.lieuPS && s.lieuPS !== L.residence) R.push({ titre: 'PS délocalisée', detail: s.lieuPS, eur: P.deloc });
    if (s.minNuit > 0) R.push({ titre: 'Heures de nuit', detail: dur(s.minNuit), pct: P.nuitPct });
    return R;
  }
  return { service: service, controler: controler, marge: marge, primes: primes, duree: dur };
})();

// Cohérence entre la commande (pf), le bulletin de freinage et le relevé (f), et ce qui est saisi (b).
// Chaque point : { id, niv, titre, valeur, max, detail, fix: { k, v } } ; fix = correction proposée d'un appui, jamais faite toute seule.
function COHERENCE(f, b, pf) {
  var R = [], W = f.W || [], nb = W.length;
  var add = function (id, niv, titre, valeur, detail, fix) { R.push({ id: 'bf:' + id, niv: niv, titre: titre, valeur: valeur || '', max: '', detail: detail || '', fix: fix || null }); };
  var oui = function (v) { return v ? 'Oui' : 'Non'; }, pos = function (l) { return l.length === nb ? 'tous les wagons' : 'wagon' + (l.length > 1 ? 's ' : ' ') + l.map(function (w) { return w.p; }).join(', '); };
  var ch = function (s) { return String(s || '').replace(/\D/g, ''); };
  if (f.erreur) { add('lu', 'warn', 'Bulletin de freinage illisible', '', f.erreur + '. Remplis les champs à la main.'); return R; }

  if (f.local && f.mauvais) { add('num', 'ko', 'Bulletin d\'un autre train', '', 'Tu as répondu que ce n\'est pas le bon numéro : rien n\'a été repris.'); return R; }
  // Photo : ce que j'ai saisi moi-même n'est plus « non lu »
  var manque = f.local ? f.manque.filter(function (m) { return m !== 'numéro de train' && !b[m]; }) : f.manque;

  // Le bon train d'abord
  var no = pf.numOptions || [], paire = function (n) { return Math.floor(+n / 2); };
  if (f.nums.length && b.numTrain) {
    var okn = f.nums.some(function (n) { return paire(n) === paire(b.numTrain); });
    add('num', okn ? 'ok' : 'ko', okn ? 'Numéro de train' : 'Bulletin d\'un autre train', f.nums.join(' / '), okn ? '' : 'Ta commande dit ' + (no.join(' / ') || b.numTrain) + '. Ce n\'est pas le bulletin de freinage de ce train : rien n\'a été repris.');
    if (!okn) return R;
  }

  if (f.apercu) add('apercu', 'ko', 'Bulletin de freinage provisoire', '', 'C\'est une « Preview » : elle sert à préparer le train. Il faut le bulletin définitif avant le départ. Dès qu\'il arrive, il remplace celui-ci.');

  if (f.local) { var aq = ['md', 'te', 'chargeD', 'avarie'].filter(function (k) { return f[k] === null; }).length + Object.keys(f.doute || {}).length + (f.nums.length || !b.numTrain ? 0 : 1); if (aq) add('cases', 'warn', 'À confirmer avec le papier', aq + (aq > 1 ? ' réponses' : ' réponse'), 'Réponds par Oui ou Non sous le bulletin de freinage.'); }

  // Départ interdit ou freinage insuffisant
  if (f.avarie === true) add('avarie', 'ko', 'Véhicule avarié en queue', 'Oui', 'Pas de départ avec un véhicule avarié en queue.');
  else if (f.avarie === false && f.photo && !f.local) add('avarie', 'warn', 'Véhicule avarié en queue', 'Non', 'Lu sur ta photo : confirme la case 13 sur le papier.');
  else if (f.avarie === false) add('avarie', 'ok', 'Véhicule avarié en queue', 'Non');
  if (f.masseFreinee !== '' && f.necessaire !== '') add('frein', f.masseFreinee < f.necessaire ? 'ko' : 'ok', 'Masse freinée', f.masseFreinee + ' t', 'Nécessaire : ' + f.necessaire + ' t.');
  if (f.pct !== '' && f.masse && f.masseFreinee && Math.abs(f.pct - f.masseFreinee * 100 / f.masse) > 1) add('pct', 'ko', 'Pourcentage de freinage', f.pct + ' %', 'Le calcul donne ' + Math.round(f.masseFreinee * 100 / f.masse) + ' %.');
  if (f.nonSatisfait && /\d/.test(f.nonSatisfait.replace(/in\/in\/en/g, ''))) add('case10', 'ko', 'Règles de freinage non satisfaites', '', 'Case 10 du bulletin : ' + f.nonSatisfait + '.');
  if (f.freinIsole) add('isole', 'warn', 'Frein isolé', '', f.freinIsole);
  if (f.vmax) add('vmax', 'warn', 'Vitesse limitée par un transport', f.vmax + ' km/h');
  if (f.explosif) add('explosif', 'warn', 'Explosifs', 'Oui');

  // Heure, loco, indice
  var jr = function (d) { var x = /^(\d\d)\/(\d\d)\/(\d\d(?:\d\d)?)$/.exec(d || ''); return x ? Date.UTC(+x[3] < 100 ? 2000 + +x[3] : +x[3], x[2] - 1, +x[1]) / 864e5 : null; };
  if (jr(f.date) !== null && jr(pf.datePS) !== null && Math.abs(jr(f.date) - jr(pf.datePS)) > 1) add('date', 'ko', 'Date différente', f.date, 'Ce bulletin de freinage n\'est pas de cette journée.');
  if (f.depart && b.depPrevue && f.depart !== b.depPrevue) add('heure', 'warn', 'Heure de départ prévue', f.depart, 'Ta commande dit ' + b.depPrevue + '.');
  var loc = ch(b.loc);
  if (f.locos.length && loc) {
    var okl = f.locos.indexOf(loc) >= 0;
    add('loco', okl ? 'ok' : 'ko', okl ? 'Locomotive' : 'Locomotive différente', f.locos.join(' + '), okl ? '' : 'Ton bulletin dit ' + loc + '. Vérifie laquelle est vraiment en tête.', okl || f.locos.length > 1 ? null : { k: 'loc', v: f.locos[0] });
  }
  if (f.locsRem) add('vehicule', 'warn', 'Locomotive remorquée', String(f.locsRem), 'Vérifie le statut de la loco dans Kernix.');
  if (pf.indiceCmd && f.indice && pf.indiceCmd !== f.indice.split('/')[0]) add('indice', 'ko', 'Indice différent', f.indice, 'Ta commande dit ' + pf.indiceCmd + '.');

  var ib = b.indice + (b.p100 && /^M[AE]100$/.test(b.indice) ? '/P100' : '');
  var ia = f.indiceK || f.indice;
  if (ia && b.indice && ib !== ia) add('indice2', 'ko', 'Indice : ta saisie', ib, 'Le bulletin de freinage donne ' + ia + '.');

  // Transport exceptionnel et ATE
  var wa = W.filter(function (w) { return /\bATE\b/.test(w.o); }), noms = [];
  wa.forEach(function (w) { var m = /\bATE\s+(GB\b|\d[\d ]{6,}\d(?:\s*\/?\s*R\d+)?)/.exec(w.o), n = m ? 'ATE ' + m[1].replace(/\s+/g, ' ') : 'ATE'; if (noms.indexOf(n) < 0) noms.push(n); });
  if (f.te === true && !b.ate) add('te', 'ko', 'Transport exceptionnel sans ATE', '', 'Le bulletin de freinage dit « transport exceptionnel : oui »' + (noms.length ? ' (' + noms.join(', ') + ')' : '') + ', mais il n\'y a pas d\'ATE dans ta commande.');
  else if (f.te === false && b.ate) add('te', 'ko', 'ATE sans transport exceptionnel', b.ateNum, 'Ta commande a une ATE, mais le bulletin de freinage dit « transport exceptionnel : non ».');
  else if (f.te !== null) {
    var brut = String(pf.ateBrut || '') + ' ' + String(b.ateNum || ''), autres = noms.filter(function (n) {
      var c = ch(n.replace(/R\d+$/, '')); return c ? ch(brut).indexOf(c) < 0 : n !== 'ATE' && !/\bGB\b/.test(brut); });
    if (autres.length) add('ate', 'ko', 'ATE différente', autres.join(', '), 'Ta commande dit ' + (b.ateNum || 'rien') + '.');
    else add('ate', 'ok', 'Transport exceptionnel', oui(f.te), f.te ? (noms.join(', ') || 'ATE') + ' : ' + (wa.length ? pos(wa) : 'non précisé sur le relevé') + '.' : '');
  }
  if (f.te === false && wa.length) add('ate2', 'ko', 'ATE sur le relevé', pos(wa), 'Le bulletin de freinage dit « transport exceptionnel : non ».');
  if (f.te === true && nb && !wa.length) add('ate3', 'ko', 'Transport exceptionnel', 'Oui', 'Aucun wagon avec une ATE sur le relevé de composition.');
  if (f.te === true && f.ordreFR === false) add('ordre', 'warn', 'Transport exceptionnel sans ordre écrit', '', 'Case 8, FR : non.');

  // Matières dangereuses et charge D
  var paireOui = function (id, titre, bul, liste, saisi, k) {
    if (bul === null || bul === undefined) return;
    if (nb && bul && !liste.length) add(id, 'ko', titre, 'Oui', 'Aucun wagon concerné sur le relevé de composition.');
    else if (nb && !bul && liste.length) add(id, 'ko', titre, 'Non', 'Le relevé en signale : ' + pos(liste) + '.');
    else add(id, 'ok', titre, oui(bul), liste.length ? pos(liste) + '.' : '');
    if (!!saisi !== bul) add(id + '2', 'ko', titre + ' : ta saisie', oui(saisi), 'Le bulletin de freinage dit ' + oui(bul).toLowerCase() + '.', { k: k, v: bul });
  };
  var md = W.filter(function (w) { return /dangereuse|\bUN\s*:|MDQL|\bMD\b|\bRID\b/i.test(w.o); });
  var ql = md.filter(function (w) { return !/dangereuse|\bUN\s*:/i.test(w.o.replace(/marchandises? dangereuses?[^.]*quantit\S* limit\S*/ig, '')); });
  if (f.md === false && !f.explosif && ql.length && ql.length === md.length) { add('mdql', 'warn', 'Quantités limitées (MDQL)', pos(ql), 'Le bulletin de freinage dit « matières dangereuses : non ».'); md = []; }
  paireOui('md', 'Matières dangereuses', f.md === null ? null : f.md || f.explosif === true, md, b.matDang, 'matDang');
  paireOui('charged', 'Charge D', f.chargeD, W.filter(function (w) { return /charge\s*D\b/i.test(w.o); }), b.chargeD, 'chargeD');
  var un = []; md.forEach(function (w) { var m = /UN\s*:?\s*(\d{4})(?:.*?danger\s*:?\s*(\w+))?/i.exec(w.o); if (m) un.push('wagon ' + w.p + ' : UN ' + m[1] + (m[2] ? ', danger ' + m[2] : '')); });
  if (un.length) add('un', 'info', 'Codes des matières dangereuses', '', un.join(' ; ') + '.');

  // Bulletin de freinage et relevé : mêmes wagons, mêmes totaux
  if (nb) {
    var som = function (k) { return W.reduce(function (n, w) { return n + (w[k] || 0); }, 0); }, L = som('l'), M = som('m'), pb = [];
    if (f.wagons !== '' && f.wagons !== nb) pb.push('nombre de wagons : ' + f.wagons + ' au bulletin, ' + nb + ' au relevé');
    if (f.longWag !== '' && Math.abs(f.longWag - L) > 2) pb.push('longueur : ' + f.longWag + ' m au bulletin, ' + Math.round(L) + ' m au relevé');
    if (f.masseWag !== '' && Math.abs(f.masseWag - M) > 3) pb.push('masse : ' + f.masseWag + ' t au bulletin, ' + Math.round(M) + ' t au relevé');
    if (f.freinWag !== '' && f.freinWag - som('f') > 3) pb.push('masse freinée : ' + f.freinWag + ' t au bulletin, ' + Math.round(som('f')) + ' t au relevé');
    if (f.total && (Math.abs(f.total.l - L) > 0.1 || Math.abs(f.total.m - M) > 0.1)) pb.push('le total du relevé ne correspond pas à la somme des wagons');
    var ex = f.extremes || []; if (ex.length === 2 && ex[0].length === 12 && ex[1].length === 12 && !(W[0].n === ex[0] && W[nb - 1].n === ex[1])) pb.push('premier ou dernier wagon différent');
    if (W.some(function (w, i) { return w.p !== i + 1; })) pb.push('numérotation des wagons incomplète');
    if (W.some(function (w, i) { return W.some(function (z, j) { return j > i && z.n === w.n; }); })) pb.push('un wagon est en double');
    add('compo', pb.length ? (f.photo ? 'warn' : 'ko') : 'ok', 'Bulletin et relevé', nb + ' wagons', pb.length ? pb.join(' ; ') + '.' + (f.photo ? ' Peut venir d\'une photo mal lue : compare avec le papier.' : '') : 'Nombre, longueur, masse et wagons d\'extrémité identiques.');
  }
  [['nbVeh', 'Nombre de véhicules', ''], ['longueur', 'Longueur', ' m'], ['masse', 'Masse', ' t'], ['masseFreinee', 'Masse freinée', ' t']].forEach(function (x) {
    if (f[x[0]] !== '' && b[x[0]] !== '' && b[x[0]] !== undefined && +b[x[0]] !== +f[x[0]]) add(x[0], 'ko', x[1] + ' : ta saisie', b[x[0]] + x[2], 'Le bulletin de freinage dit ' + f[x[0]] + x[2] + '.', { k: x[0], v: String(f[x[0]]) });
  });
  if (f.change) add('change', 'warn', 'La composition change en route', '', 'L\'appli a pris la première colonne du bulletin. Vérifie que c\'est bien ta partie du parcours.');
  if (manque.length) add('manque', 'warn', f.photo ? 'Non lu sur la photo' : 'Non lu dans le document', '', manque.map(function (m) { return { nbVeh: 'nombre de véhicules', longueur: 'longueur', masse: 'masse', masseFreinee: 'masse freinée' }[m] || m; }).join(', ') + (f.local ? ' : à saisir dans Composition.' : ' : à vérifier à la main.'));
  return R;
}

// Paramètres KVB : classe, vitesse, longueur, décélération. Les tableaux (T) viennent du serveur privé, jamais de cette page.
function KVB(b, T) {
  var i = String(b.indice || '').split('/')[0], r = { v: '', l: '', d: '', c: '', err: '', manque: [], det: '' };
  if (i === 'HLP') { r.c = 'ME'; r.v = '10'; r.l = '0'; r.d = '057'; r.det = 'Une ou deux machines seules, sans bulletin de freinage.'; return r; }
  var m = /^(ME|MA)(80|90|100|120|140)$/.exec(i);
  if (!m) { r.manque.push('l\'indice'); } else { r.c = m[1]; r.v = ('0' + (+m[2] / 10)).slice(-2); }
  var n = function (v) { v = parseFloat(String(v || '').replace(',', '.')); return v > 0 ? v : 0; }, L = n(b.longueur), M = n(b.masse), F = n(b.masseFreinee);
  if (L) { r.l = String(Math.min(9, Math.ceil(L / 100))); if (L > 800) r.det = 'Plus de 800 m : mets 8 si la version du KVB est UC 512. '; } else r.manque.push('la longueur');
  if (!M) r.manque.push('la masse'); if (!F) r.manque.push('la masse freinée');
  if (!m || !M || !F) return r;
  var t = T && T[m[1] === 'MA' ? 'MA100' : i]; if (!t) { r.err = 'Tableau pas encore reçu : appuie sur Actualiser.'; return r; }
  if (F > M * 1.6) { r.err = 'Masse freinée trop grande par rapport à la masse : vérifie les chiffres.'; return r; }
  var x = t.r.filter(function (z) { return Math.ceil(M) >= z[0] && Math.ceil(M) <= z[1]; })[0];
  if (!x) { r.err = 'Masse hors du tableau de la fiche 7030.'; return r; }
  var k = -1; for (var q = 0; q < 8; q++) if (Math.floor(F) >= x[q + 2]) k = q;
  if (k < 0) { r.err = 'Masse freinée trop faible pour ' + i + ' : il faut au moins ' + x[2] + ' t. Voir « Situations exceptionnelles », fiche 0001.'; r.bas = true; return r; }
  r.d = t.d[k]; r.det += 'Ligne ' + x[0] + ' à ' + x[1] + ' t : ' + x[k + 2] + ' t freinées suffisent pour 0,' + r.d.slice(1) + (k < 7 ? ', il en faudrait ' + x[k + 3] + ' pour 0,' + t.d[k + 1].slice(1) : '') + '.';
  return r;
}
if (typeof module !== 'undefined') { module.exports = REGLES; module.exports.KVB = KVB; module.exports.COHERENCE = COHERENCE; }