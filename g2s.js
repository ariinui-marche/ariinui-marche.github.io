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
// Entrée = clôture de la bougie qui SUIT la bougie inverse (le FVG inverse n'existe qu'à ce moment-là : aucun regard vers la suite). Le CISD est seulement
// repéré (p.cisd : niveau = ouverture de la série de bougies qui a conduit au balayage, franchi en clôture dans les 2 h).
// Stop = début de la 1re bougie du FVG inverse (son bas à l'achat, son haut à la vente) ; plan fermé au stop ou après 24 h. Fonction pure (navigateur et Node).
(function () {
'use strict';
const root = typeof self !== 'undefined' ? self : typeof window !== 'undefined' ? window : globalThis;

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
        const ns = { x: i, t, ext, nm: top.nm, lvl: bars[a][1], lvlT: bars[a][0], zones, tip, iv: null, atr };
        if (ns.zones.length) list.push(ns);
        continue;
      }
      for (let n = list.length - 1; n >= 0; n--) { // le plus récent d'abord : un seul plan par bougie et par sens
        const s = list[n];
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
        s.iv = prev;
        const fib = fibTouched(s.x, i);
        let done = false; // CISD déjà franchi avant ou sur la bougie d'entrée ?
        const cisd = { t1: s.lvlT, t2: null, v: s.lvl };
        for (let k = s.x + 1; k <= i && !done; k++) if (lg ? bars[k][4] > s.lvl : bars[k][4] < s.lvl) { cisd.t2 = bars[k][0]; done = true; }
        const p = { cisd, fib, t0: t, ts: t, te: null, lg, e: c, s: stop, x: s.ext, pic: 0, vis: true, g2s: true, ap: s.iv.pin && s.iv.star, kind: 'g2s', dx: false, end: null, sid: CDX.sidOf(CDX.hourLoc(t)), pips: Math.abs(c - stop) / 0.01, dec: 2, tf: '1',
          ifvg: { t1: s.iv.t1, t2: s.iv.t2, bot: s.iv.bot, top: s.iv.top }, info: { sw: s.nm, swAge: i - s.x, conf: ['FVG ' + s.iv.fvg.join('/'), 'IFVG ' + s.iv.tf + 'm'].concat(s.iv.pin ? ['Pinbar'] : [], s.iv.star ? ['Sweep 4H/D'] : [], done ? ['CISD'] : []), levels: [fib.length ? 'Fibo ' + fib.join(' / ') + '%' : 'no Fibo'] } };
        plans.push(p); open.push(p);
        if (!done) pending.push({ p, until: s.t + SWEEP_MAX * 60 });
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
