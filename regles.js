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
    var s = { jour: jour, ps: ps, fs: fs, lieuPS: b.lieuPS, lieuFS: b.lieuFS, conduites: [], taxi: 0, vsApres: 0, pause: 0, pauseDeb: null };
    var legs = pf.legs || [], intact = legs.length && b.depReelle === pf.depReelle && b.arrReelle === pf.arrReelle;
    (intact ? legs : [{ hd: b.depReelle, ha: b.arrReelle }]).forEach(function (l) {
      var x = at(l.hd), y = hm(l.ha); if (x === null || y === null) return;
      y = x + mod(y - hm(l.hd)); if (y > x) s.conduites.push([x, y]);
    });
    if (b.pause && hm(b.pauseDeb) !== null && hm(b.pauseFin) !== null) { s.pauseDeb = at(b.pauseDeb); s.pause = mod(hm(b.pauseFin) - hm(b.pauseDeb)); }
    var finC = s.conduites.length ? s.conduites[s.conduites.length - 1][1] : null;
    (b.trajets || []).forEach(function (t) {
      var x = at(t.hd), y = hm(t.ha); if (x === null || y === null) return;
      var d = mod(y - hm(t.hd));
      if (/Taxi|Train voyageur|Train DB/.test(t.mode)) s.taxi += d * (100 - (+t.pct || L.taxiPct)) / 100;
      if (t.mode === 'Véhicule de service' && finC !== null && x >= finC) s.vsApres += d;
    });
    s.amp = fs - ps;
    s.tte = s.amp - s.pause - s.taxi;
    s.conduite = s.conduites.reduce(function (n, c) { return n + c[1] - c[0]; }, 0);
    s.conduiteSuite = s.conduites.reduce(function (n, c) { return Math.max(n, c[1] - c[0]); }, 0);
    var nuitP = s.pauseDeb === null ? 0 : dansPlage(s.pauseDeb, s.pauseDeb + s.pause, 1320, 1740);
    s.nuit = dansPlage(ps, fs, 1320, 1740) - nuitP >= L.nuit;                 // 2 h 30 entre 22 h et 5 h
    s.conduiteNuit = s.conduites.reduce(function (n, c) { return n + dansPlage(c[0], c[1], 30, 270); }, 0);   // entre 0 h 30 et 4 h 30
    return s;
  }

  // Marque les grandes périodes de travail : un repos d'au moins 31 h à la résidence avec un jour entier libre en ouvre une nouvelle.
  function periodes(S, L) {
    var g = 0;
    S.forEach(function (s, i) {
      if (i) { var p = S[i - 1]; if (p.lieuFS === L.residence && s.ps - p.fs >= 1860 && joursEntre(p.fs, s.ps) >= 2) g++; }
      s.gpt = g;
    });
  }

  function controler(liste, jour, L) {
    var S = liste.filter(Boolean).sort(function (a, b) { return a.ps - b.ps; }), R = [];
    periodes(S, L);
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
    add('tte', s.tte > maxT ? 'ko' : 'ok', 'Temps de travail', dur(s.tte), dur(maxT), pq + (s.tte > maxT ? dep(s.tte, maxT) : ''));

    // Conduite
    if (s.conduite) {
      add('cond', s.conduite > L.conduite ? 'ko' : 'ok', 'Temps de conduite', dur(s.conduite), dur(L.conduite), s.conduite > L.conduite ? dep(s.conduite, L.conduite) : '');
      if (s.conduiteSuite > L.conduiteSuite) add('suite', 'warn', 'Conduite sans arrêt', dur(s.conduiteSuite), dur(L.conduiteSuite), 'À vérifier : les arrêts en route ne sont pas connus de l\'appli.');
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
      var min = maison ? L.rjr : L.rhr, plancher = maison ? (nuit ? L.rjrMinNuit : L.rjrMin) : L.rhrMin, nom = titre + (maison ? ' (RJR)' : ' (RHR)');
      if (g >= min) { add(id, 'ok', nom, dur(g), dur(min)); return; }
      if (g < plancher) { add(id, 'ko', nom, dur(g), dur(min), 'Il manque ' + dur(min - g) + '. Même en réduction, le minimum est ' + dur(plancher) + '.'); return; }
      var deja = null;
      for (var i = 1; i < S.length; i++) {
        var a = S[i - 1], b = S[i];
        if (b === n || (a.lieuFS === L.residence) !== maison) continue;
        if (maison ? b.gpt !== n.gpt : Math.abs(b.gpt - n.gpt) > 2) continue;
        if (b.ps - a.fs < min) deja = b;
      }
      add(id, deja ? 'ko' : 'warn', nom, dur(g), dur(min), 'Réduction permise jusqu\'à ' + dur(plancher) + ', une seule fois ' + (maison ? 'par période de travail' : 'toutes les 3 périodes') +
        (deja ? ' : déjà utilisée avant le ' + deja.jour.slice(0, 5) + '.' : '.'));
    };
    if (k > 0) repos(S[k - 1], s, 'avant', 'Repos avant');
    if (k < S.length - 1) repos(s, S[k + 1], 'apres', 'Repos après');

    // Repos périodique avant (22 h - 5 h pour un jour libre, 23 h - 3 h pour deux ou trois)
    if (k > 0 && S[k - 1].gpt !== s.gpt) {
      var p = S[k - 1], libres = joursEntre(p.fs, s.ps) - 1, d1 = libres > 1 ? 1380 : 1320, d2 = libres > 1 ? 180 : 300;
      if (libres <= 3) add('rp', heureDe(p.fs) > d1 || heureDe(s.ps) < d2 ? 'warn' : 'ok', 'Repos périodique avant', dur(s.ps - p.fs), '', heureDe(p.fs) > d1 || heureDe(s.ps) < d2
        ? 'À vérifier : fin de service avant ' + d1 / 60 + ' h et reprise après ' + d2 / 60 + ' h.' : '');
    }

    // Absence de la résidence : de la PS à Perpignan jusqu'à la FS à Perpignan
    var a = k; while (a > 0 && S[a].lieuPS !== L.residence && S[a - 1].lieuFS !== L.residence && S[a].ps - S[a - 1].fs < 2880) a--;
    var z = k; while (z < S.length - 1 && S[z].lieuFS !== L.residence && S[z + 1].lieuPS !== L.residence && S[z + 1].ps - S[z].fs < 2880) z++;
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
      nj > L.gptJours || G.length > L.gptJS ? 'À vérifier : 6 jours et 6 services au plus entre deux repos périodiques.' : '');
    return R;
  }
  return { service: service, controler: controler, duree: dur };
})();
if (typeof module !== 'undefined') module.exports = REGLES;
