// Plans « G2S » (XAUUSD 1 min) — règle validée le 2026-12-11, dans cet ordre :
// 1. balayage du plus haut / bas des 15 dernières bougies 1 min (2026-12-17) ou d'une bougie 15m / 1H / 4H / D (détecté à la mèche, sans attendre la clôture de la période : aucun regard vers la suite) ;
// 2. contact avec un FVG 1m / 5m / 15m / 30m / H1 / H4 de MÊME SENS que le plan, formé avant le balayage et pas encore clôturé au-delà :
//    la mèche extrême OU la zone de l'IFVG le touche (2026-12-17) ;
// 3. IFVG 1 min après le balayage. Règle de l'utilisateur (2026-12-12) :
//    a) la bougie inverse clôture au-delà du MILIEU du FVG d'origine ;
//    b) elle forme elle-même un FVG dans l'autre sens ;
//    c) son corps et celui de la bougie centrale du FVG d'origine se font face (au moins en partie).
// 4. (2026-12-17) 1 à 4 bougies entre la bougie centrale du FVG d'origine et la bougie inverse, et parmi elles une pinbar (mèche du côté
//    balayé >= 2/3 de la bougie, couleur libre) OU un balayage 4H / D (étoile / boule).
// 5. (2026-12-17, livre ICT « MSS et liquidité », demande utilisateur) :
//    a) liquidité en plus : haut / bas de Londres (2h-5h New York) et de la session PM (13h30-16h New York), sommets / creux 15m presque égaux ;
//    b) MSS et CISD obligatoires avant l'entrée : mèche au-delà du petit swing formé juste avant l'extrême, et clôture au-delà
//       de l'ouverture de la série de bougies qui a conduit au balayage ;
//    c) entrée AU RETOUR dans le FVG laissé par le retournement (ou à l'ouverture de l'Order Block si elle est touchée avant), sous 60 bougies ;
//    d) objectifs TP1 = ancien haut / bas 15m le plus proche, TP2 = 50 % du mouvement, TP3 = liquidité opposée ; TP1 à moins de 1R = pas de plan.
// Signal = clôture de la bougie qui SUIT la bougie inverse (le FVG inverse n'existe qu'à ce moment-là : aucun regard vers la suite). Le CISD est
// aussi repéré sur le graphique (p.cisd : niveau = ouverture de la série de bougies qui a conduit au balayage, franchi en clôture dans les 2 h).
// Stop = début de la 1re bougie du FVG inverse (son bas à l'achat, son haut à la vente) ; plan fermé au stop ou après 24 h. Fonction pure (navigateur et Node).
(function () {
'use strict';
const root = typeof self !== 'undefined' ? self : typeof window !== 'undefined' ? window : globalThis;

const WAIT = 60; // bougies 1 min laissées au prix pour revenir dans le FVG
// heure de New York : secondes à ajouter à l'UTC (heure d'été du 2e dimanche de mars au 1er dimanche de novembre)
const dstCache = {};
function nyOff(t) {
  const y = new Date(t * 1000).getUTCFullYear();
  const d = dstCache[y] || (dstCache[y] = [[2, 2, 7], [10, 1, 6]].map(([mo, n, h]) => Date.UTC(y, mo, 1 + (7 - new Date(Date.UTC(y, mo, 1)).getUTCDay()) % 7 + 7 * (n - 1), h) / 1000));
  return t >= d[0] && t < d[1] ? -14400 : -18000;
}
// fenêtres de liquidité en heure de New York ; libellés en heure de Tahiti (UTC-10)
const WINDOWS = [{ key: 'ldn', from: 2 * 3600, to: 5 * 3600, nm: ['London 20h-23h', 'London 21h-00h'] }, { key: 'pm', from: 13.5 * 3600, to: 16 * 3600, nm: ['PM 07h30-10h', 'PM 08h30-11h'] }];

const HTF = [60, 300, 900, 1800, 3600, 14400], LTF = [60], BETWEEN = 4, LOCAL = 15, HTF_KEEP = 300, SWEEP_MAX = 120, LIFE = 86400, MIN_RISK = 0.3;

// agrégation au fil des barres : push() renvoie la bougie du tf quand elle vient de se terminer
function agg(sec, key) { // key : découpage du courtier (H4) ; sinon tranches fixes de sec secondes
  let cur = null, ck = null;
  return (b) => {
    const k = key ? key(b[0]) : Math.floor(b[0] / sec) * sec;
    let done = null;
    if (cur && ck !== k) { done = cur; cur = null; } // trou de cotation : la bougie précédente se ferme ici
    if (!cur) { ck = k; cur = [key ? b[0] : k, b[1], b[2], b[3], b[4]]; }
    else { cur[2] = Math.max(cur[2], b[2]); cur[3] = Math.min(cur[3], b[3]); cur[4] = b[4]; }
    if (!key && b[0] + 60 >= k + sec) { const now = cur; cur = null; return done ? [done, now] : [now]; }
    return done ? [done] : [];
  };
}
// FVG formé par les 3 dernières bougies : sens + zone
function gap(a) {
  const n = a.length;
  if (n < 3) return null;
  const x = a[n - 3], m = a[n - 2], y = a[n - 1];
  if (y[3] > x[2]) return { bull: true, bot: x[2], top: y[3], mid: m[0] };
  if (y[2] < x[3]) return { bull: false, bot: y[2], top: x[3], mid: m[0] };
  return null;
}

function compute(bars) {
  const CDX = root.CDX, K = CDX.brokerKeys;
  const keys = [['15m', (t) => Math.floor(t / 900)], ['1H', (t) => Math.floor(t / 3600)], ['4H', K.h4], ['D', K.d1]].map(([nm, f]) => ({ nm, f, k: null, h: 0, l: 0, ph: null, pl: null }));
  const htf = HTF.map((s) => ({ s, push: agg(s, s === 14400 ? K.h4 : null), c: [], g: [] }));
  const ltf = LTF.map((s) => ({ s, push: agg(s), c: [], g: [] }));
  const plans = [], open = [], pending = []; // pending : plans dont le CISD n'est pas encore franchi
  const waiting = []; // signaux en attente du MSS puis du retour dans le FVG
  const wins = WINDOWS.map((w) => ({ w, cur: null }));
  const liq = { 1: {}, '-1': {} }; // liquidité du livre : 1 = bas (achat), -1 = hauts (vente)
  const sw15 = { 1: [], '-1': [] }; // swings 15m encore intacts : 1 = creux, -1 = sommets
  const m15 = agg(900), c15 = [];
  let atr15 = 0;
  const setups = { 1: [], '-1': [] };
  let atr = 0;
  const ball = { 1: new Uint8Array(bars.length), '-1': new Uint8Array(bars.length) }; // bougies qui prennent le bas / haut 4H ou D
  const pinbar = (x, lg) => { const r = x[2] - x[3], w = lg ? Math.min(x[1], x[4]) - x[3] : x[2] - Math.max(x[1], x[4]); return r > 0 && w * 3 >= r * 2 - 1e-9; };
  const touch = (lo, hi, z) => lo <= z.top && hi >= z.bot;
  let dk = null, day = null, prevDay = null; // journée en cours et veille (découpage du courtier), pour les Fibo 38 / 50 / 61 %
  // niveaux de la veille (même calcul que le site, candleFibLevels) que le prix a touchés entre le balayage et l'entrée
  const fibTouched = (from, to) => {
    if (!prevDay) return [];
    let hi = -Infinity, lo = Infinity;
    for (let k = from; k <= to; k++) { if (bars[k][2] > hi) hi = bars[k][2]; if (bars[k][3] < lo) lo = bars[k][3]; }
    const up = prevDay[3] >= prevDay[0], r = prevDay[1] - prevDay[2]; // [o, h, l, c]
    return [[0.382, '38'], [0.5, '50'], [0.618, '61']].filter(([q]) => { const v = up ? prevDay[2] + q * r : prevDay[1] - q * r; return v >= lo && v <= hi; }).map((x) => x[1]);
  };

  const fill = (w, i, e) => {
    const b = bars[i], t = b[0], lg = w.lg, d = lg ? 1 : -1, stop = w.stop, R = Math.abs(e - stop), iv = w.iv;
    const far = (v) => (lg ? v - e : e - v);
    const near = sw15[-d].map((s) => s.v).filter((v) => far(v) > 0 && (lg ? v > b[2] : v < b[3])).sort((p, q) => far(p) - far(q))[0];
    if (near !== undefined && far(near) < R) return; // premier objectif trop proche : pas de plan (livre)
    let ref = bars[w.x][lg ? 2 : 3];
    for (let k = Math.max(0, w.x - 120); k < w.x; k++) ref = lg ? Math.max(ref, bars[k][2]) : Math.min(ref, bars[k][3]);
    const opp = Object.values(liq[-d]).map((v) => v.v).concat(keys.filter((k) => k.nm === 'D' && k.ph !== null).map((k) => (lg ? k.ph : k.pl))).filter((v) => far(v) > 0);
    const tps = [near, (ref + w.ext) / 2, opp.length ? (lg ? Math.max(...opp) : Math.min(...opp)) : undefined]
      .map((v, n) => ({ n: n + 1, v })).filter((x) => x.v !== undefined && far(x.v) > 0);
    const fib = fibTouched(w.x, i);
    let done = false; // CISD déjà franchi avant ou sur la bougie d'entrée ?
    const cisd = { t1: w.lvlT, t2: null, v: w.lvl };
    for (let k = w.x + 1; k <= i && !done; k++) if (lg ? bars[k][4] > w.lvl : bars[k][4] < w.lvl) { cisd.t2 = bars[k][0]; done = true; }
    const p = { cisd, fib, t0: t, ts: t, te: null, lg, e, s: stop, x: w.ext, pic: 0, vis: true, g2s: true, ap: iv.pin && iv.star, kind: 'g2s', dx: false, end: null, sid: CDX.sidOf(CDX.hourLoc(t)), pips: R / 0.01, dec: 2, tf: '1',
      liq: w.liq, tps, ifvg: { t1: iv.t1, t2: iv.t2, bot: iv.bot, top: iv.top },
      info: { sw: w.nm, swAge: i - w.x, conf: ['FVG ' + iv.fvg.join('/'), 'IFVG ' + iv.tf + 'm', 'MSS'].concat(iv.pin ? ['Pinbar'] : [], iv.star ? ['Sweep 4H/D'] : [], done ? ['CISD'] : []),
        levels: [fib.length ? 'Fibo ' + fib.join(' / ') + '%' : 'no Fibo'].concat(tps.map((x) => 'TP' + x.n + ' ' + x.v.toFixed(2))) } };
    plans.push(p);
    if (lg ? b[3] <= stop : b[2] >= stop) { p.te = t; p.end = 'stop'; } else open.push(p); // stop sur la bougie d'entrée : compté perdu
    if (!done) pending.push({ p, until: w.until });
  };

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i], t = b[0], o = b[1], h = b[2], l = b[3], c = b[4];
    atr = i ? atr + (h - l - atr) / Math.min(i + 1, 14) : h - l;
    const dn = K.d1(t);
    if (dn !== dk) { prevDay = day; dk = dn; day = [o, h, l, c]; } else { day[1] = Math.max(day[1], h); day[2] = Math.min(day[2], l); day[3] = c; }

    for (let j = open.length - 1; j >= 0; j--) { // plans en cours
      const p = open[j], R = Math.abs(p.e - p.s);
      if (p.lg ? l <= p.s : h >= p.s) { p.te = t; p.end = 'stop'; }
      else { p.pic = Math.max(p.pic, (p.lg ? h - p.e : p.e - l) / R); if (t - p.t0 >= LIFE) { p.te = t; p.end = 'time'; } }
      if (p.end) open.splice(j, 1);
    }
    for (let j = pending.length - 1; j >= 0; j--) { // CISD franchi après l'entrée : on complète le repère
      const q = pending[j], p = q.p;
      if (t > q.until) { pending.splice(j, 1); continue; }
      if (t > p.t0 && (p.lg ? c > p.cisd.v : c < p.cisd.v)) { p.cisd.t2 = t; p.info.conf.push('CISD'); pending.splice(j, 1); }
    }
    for (const k of keys) { // niveaux de la période précédente
      const id = k.f(t);
      k.bh = id === k.k ? k.h : -Infinity; k.bl = id === k.k ? k.l : Infinity; // extrêmes de la période AVANT cette barre
      if (id !== k.k) { if (k.k !== null) { k.ph = k.h; k.pl = k.l; } k.k = id; k.h = h; k.l = l; }
      else { if (h > k.h) k.h = h; if (l < k.l) k.l = l; }
    }
    for (let j = waiting.length - 1; j >= 0; j--) { // MSS puis retour dans le FVG
      const w = waiting[j], lg = w.lg;
      if (i - w.made > WAIT || (lg ? l < w.ext : h > w.ext)) { waiting.splice(j, 1); continue; } // jamais revenu, ou nouvel extrême : abandon
      const back = lg ? l <= w.level : h >= w.level;
      if (back && w.mss !== null && w.mss < i && w.cd !== null && w.cd < i) {
        waiting.splice(j, 1);
        const e = lg ? Math.min(o, w.level) : Math.max(o, w.level);
        if ((lg ? e - w.stop : w.stop - e) >= MIN_RISK) fill(w, i, e);
        continue;
      }
      if (lg ? l <= w.stop : h >= w.stop) { waiting.splice(j, 1); continue; } // stop atteint avant l'entrée
      if (w.mss === null && w.swing !== null && (lg ? h > w.swing : l < w.swing)) w.mss = i;
      if (w.cd === null && (lg ? c > w.lvl : c < w.lvl)) w.cd = i; // CISD : clôture au-delà de l'ouverture de la série
    }

    const ny = t + nyOff(t), sod = ((ny % 86400) + 86400) % 86400;
    for (const q of wins) { // Londres / PM : niveaux publiés quand la fenêtre est finie
      const W = q.w, inside = sod >= W.from && sod < W.to;
      if (q.cur && (!inside || Math.floor(ny / 86400) !== q.cur.day)) {
        const nm = W.nm[nyOff(q.cur.t) === -14400 ? 0 : 1];
        liq[1][W.key] = { nm, v: q.cur.l, t: q.cur.tl }; liq[-1][W.key] = { nm, v: q.cur.h, t: q.cur.th };
        q.cur = null;
      }
      if (inside) {
        if (!q.cur) q.cur = { day: Math.floor(ny / 86400), t, h, th: t, l, tl: t };
        else { if (h > q.cur.h) { q.cur.h = h; q.cur.th = t; } if (l < q.cur.l) { q.cur.l = l; q.cur.tl = t; } }
      }
    }
    for (const bar of m15(b)) { // swings 15m + creux / sommets presque égaux
      c15.push(bar); if (c15.length > 3) c15.shift();
      atr15 = atr15 ? atr15 + (bar[2] - bar[3] - atr15) / 14 : bar[2] - bar[3];
      if (c15.length < 3) continue;
      const [x, m, y] = c15;
      for (const d of [1, -1]) {
        const lg = d === 1, k = lg ? 3 : 2;
        if (!(lg ? m[k] < x[k] && m[k] <= y[k] : m[k] > x[k] && m[k] >= y[k]) || (lg ? l <= m[k] : h >= m[k])) continue;
        const twin = sw15[d].find((s) => Math.abs(s.v - m[k]) <= 0.25 * atr15);
        if (twin) liq[d].eq = { nm: lg ? 'Equal lows' : 'Equal highs', v: lg ? Math.min(twin.v, m[k]) : Math.max(twin.v, m[k]), t: twin.t };
        sw15[d].push({ v: m[k], t: m[0] });
        if (sw15[d].length > 40) sw15[d].shift();
      }
    }

    const fresh = []; // FVG 1 min / 5 min terminés avec cette barre
    for (const q of ltf) {
      for (const bar of q.push(b)) {
        q.c.push(bar); if (q.c.length > 3) q.c.shift();
        const g = gap(q.c);
        if (g) q.g.push(Object.assign(g, { at: t, sec: q.s }));
        // IFVG : chaque zone n'est franchie qu'UNE fois, par la première clôture au-delà de son milieu ; seule cette bougie peut être la bougie inverse
        for (const z of q.g) if (z.inv === undefined && z.at < t && (z.bull ? bar[4] < (z.bot + z.top) / 2 : bar[4] > (z.bot + z.top) / 2)) z.inv = t;
        fresh.push({ q });
      }
      while (q.g.length && t - q.g[0].mid > 3 * 3600) q.g.shift();
    }

    for (const d of [1, -1]) {
      const lg = d === 1, ext = lg ? l : h;
      const taken = keys.filter((k) => (lg ? k.pl !== null && l < k.pl && l < k.bl : k.ph !== null && h > k.ph && h > k.bh));
      for (const key in liq[d]) { // Londres / PM / niveaux égaux : pris une seule fois, à la mèche
        const v = liq[d][key];
        if (lg ? l < v.v : h > v.v) { taken.push(v); delete liq[d][key]; }
      }
      for (let k = sw15[d].length - 1; k >= 0; k--) if (lg ? l < sw15[d][k].v : h > sw15[d][k].v) sw15[d].splice(k, 1); // swing 15m dépassé
      let loc = i >= LOCAL; // balayage 1 min : nouveau bas / haut des LOCAL dernières bougies
      for (let q = i - LOCAL; loc && q < i; q++) if (lg ? bars[q][3] <= l : bars[q][2] >= h) loc = false;
      if (loc && !taken.length) taken.push({ nm: '1m' });
      // un balayage dont l'extrême est dépassé ou trop ancien est abandonné ; les autres restent actifs, même plus profonds
      let list = setups[d] = setups[d].filter((s) => i - s.x <= SWEEP_MAX && !(lg ? l < s.ext : h > s.ext) && s.zones.length);
      if (taken.some((k) => k.nm === '4H' || k.nm === 'D')) ball[d][i] = 1;
      if (taken.length) {
        const against = (x) => (lg ? x[4] < x[1] : x[4] > x[1]);
        let a = i; while (a > 0 && i - a < 60 && !against(bars[a])) a--;
        while (a > 0 && i - a < 120 && against(bars[a - 1])) a--;
        const zones = [];
        for (const q of htf) for (const g of q.g) if (g.bull === lg && g.top - g.bot >= atr) zones.push(Object.assign({ nm: q.s }, g));
        const tip = zones.filter((z) => (lg ? touch(l, Math.min(o, c), z) : touch(Math.max(o, c), h, z))); // mèche extrême sur un FVG
        const top = taken[taken.length - 1];
        let swing = null; // petit swing (3 bougies) formé juste avant l'extrême : sa cassure = MSS
        for (let k = i - 1; k > 0 && i - k <= 60; k--) {
          if (lg ? bars[k][2] > bars[k - 1][2] && bars[k][2] >= bars[k + 1][2] : bars[k][3] < bars[k - 1][3] && bars[k][3] <= bars[k + 1][3]) { swing = lg ? bars[k][2] : bars[k][3]; break; }
        }
        const ns = { x: i, t, ext, nm: top.nm, lvl: bars[a][1], lvlT: bars[a][0], liq: top.v !== undefined ? { v: top.v, t1: top.t, nm: top.nm } : null, swing, mss: null, zones, tip, iv: null, atr };
        if (ns.zones.length) list.push(ns);
        continue;
      }
      for (let n = list.length - 1; n >= 0; n--) { // le plus récent d'abord : un seul plan par bougie et par sens
        const s = list[n];
        if (s.mss === null && s.swing !== null && (lg ? h > s.swing : l < s.swing)) s.mss = i;
      const prev = s.iv; s.iv = null; // bougie inverse de la barre précédente, à confirmer avec celle-ci
      {
        for (const f of fresh) {
          for (let k = f.q.g.length - 1; k >= 0 && !s.iv; k--) {
            const g = f.q.g[k];
            if (g.bull === lg || g.mid < s.t - 3600 || g.inv !== t || g.top - g.bot < 0.3 * s.atr) continue;
            const hit = s.tip.concat(s.zones.filter((z) => touch(g.bot, g.top, z)));
            if (!hit.length) continue;
            let m = i; while (m > 0 && bars[m][0] > g.mid) m--;
            if (i - m - 1 < 1 || i - m - 1 > BETWEEN) continue;
            let pin = false, star = false;
            for (let j = m + 1; j < i; j++) { if (pinbar(bars[j], lg)) pin = true; if (ball[d][j]) star = true; }
            if (pin || star) s.iv = { m, i, t1: g.mid, t2: t, bot: g.bot, top: g.top, tf: g.sec / 60, pin, star, fvg: [...new Set(hit.map((z) => z.nm))].sort((x, y) => x - y).map((n) => (n < 3600 ? n / 60 + 'm' : 'H' + n / 3600)) };
          }
          if (s.iv) break;
        }
      }
      if (!prev || prev.i !== i - 1) continue;
      const A = bars[prev.m], B = bars[i - 1], C = bars[i - 2]; // bougie du FVG d'origine, bougie inverse, 1re bougie du FVG inverse
      const fvgInv = lg ? l > C[2] : h < C[3];
      const face = Math.min(Math.max(A[1], A[4]), Math.max(B[1], B[4])) > Math.max(Math.min(A[1], A[4]), Math.min(B[1], B[4]));
      const stop = lg ? C[3] : C[2];
      if (fvgInv && face && (lg ? c - stop : stop - c) >= MIN_RISK) {
        const ob = s.lvl > stop + MIN_RISK && (lg ? s.lvl < c : s.lvl > c); // ouverture de l'Order Block entre le stop et le prix
        const edge = lg ? l : h; // bord du FVG laissé par le retournement
        const level = !ob ? edge : lg ? Math.max(edge, s.lvl) : Math.min(edge, s.lvl);
        waiting.push({ lg, made: i, level, stop, ext: s.ext, x: s.x, lvl: s.lvl, lvlT: s.lvlT, liq: s.liq, swing: s.swing, mss: s.mss, cd: null, nm: s.nm, until: s.t + SWEEP_MAX * 60, iv: prev });
        const w0 = waiting[waiting.length - 1]; // CISD déjà franchi en clôture au signal ?
        for (let k = s.x + 1; k <= i && w0.cd === null; k++) if (lg ? bars[k][4] > s.lvl : bars[k][4] < s.lvl) w0.cd = k;
        list.splice(n, 1);
        break;
      }
      }
    }

    for (const q of htf) { // FVG 1m à H4 : ajoutés APRÈS le balayage de cette barre (formés avant lui)
      for (const bar of q.push(b)) {
        q.c.push(bar); if (q.c.length > 3) q.c.shift();
        for (let k = q.g.length - 1; k >= 0; k--) if (q.g[k].bull ? bar[4] < q.g[k].bot : bar[4] > q.g[k].top) q.g.splice(k, 1); // clôture au-delà : FVG fini
        const g = gap(q.c);
        if (g) q.g.push(g);
      }
      while (q.g.length && t - q.g[0].mid > HTF_KEEP * q.s) q.g.shift();
    }
  }
  return plans;
}
const API = { compute };
if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.G2S = API;
})();
