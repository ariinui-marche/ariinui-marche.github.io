// Plans « G2S » (XAUUSD 1 min) — règle validée le 2026-12-11, dans cet ordre :
// 1. balayage d'une bougie 15m / 1H / 4H / D (détecté à la mèche, sans attendre la clôture de la période : aucun regard vers la suite) ;
// 2. l'extrême du balayage est dans un FVG M15 ou H1 déjà formé ;
// 3. IFVG 1 min après le balayage, dont la zone d'origine chevauche un de ces FVG. Règle de l'utilisateur (2026-12-12) :
//    a) la bougie inverse clôture au-delà du MILIEU du FVG d'origine ;
//    b) elle forme elle-même un FVG dans l'autre sens ;
//    c) son corps et celui de la bougie centrale du FVG d'origine se font face (au moins en partie).
// Entrée = clôture de la bougie qui SUIT la bougie inverse (le FVG inverse n'existe qu'à ce moment-là : aucun regard vers la suite). Le CISD est seulement
// repéré (p.cisd : niveau = ouverture de la série de bougies qui a conduit au balayage, franchi en clôture dans les 2 h).
// Stop = début de la 1re bougie du FVG inverse (son bas à l'achat, son haut à la vente) ; plan fermé au stop ou après 24 h. Fonction pure (navigateur et Node).

// Filtre SMC / ICT (2026-12-16) : un plan n'est émis que si la confluence est nette —
// a) CISD confirmé (le changement de structure a bien eu lieu) ;
// b) achat en discount / vente en premium du range de la veille (équilibre = 50 %) ;
// c) entrée dans une killzone (Asie, Londres, NY AM, NY Lunch) ;
// d) niveau clé : un Fibo 38/50/61 % de la veille touché entre le balayage et l'entrée, ou le balayage pris dans un FVG H1.
// Chaque condition est réglable dans STRICT (false = condition ignorée).
// Renfort du 2026-12-16 (veille web) : un balayage + FVG seul est proche de l'équilibre sur l'or
// (backtests publics : 33-36 % de réussite, PF 1,0-1,16). Ajouts pour la robustesse :
// e) biais journalier D1 (HH/HL vs LH/LL) : jamais à contre-biais ;
// f) objectif d'au moins 2R vers la liquidité opposée (veille, 15m, 1H, 4H) sinon plan ignoré ;
// g) stop derrière la mèche du balayage + 0,1 ATR (et non au bord du FVG) ;
// h) sortie temporelle à 8 h au lieu de 24 h (setup intraday) ;
// i) une seule prise par sens et par killzone ;
// j) order block M15 obligatoire : dernière bougie opposée avant un déplacement, dont la zone couvre le balayage.
// k) panoplie complémentaire notée (MIN_SCORE) : OTE 62-79 % de la jambe, cassure de structure M15,
//    liquidité égale balayée, déplacement >= 1 ATR M15, entrée au CE du FVG, Fibo de la veille, FVG H1.
// l) breaker block M15, fenêtres Silver Bullet (22 h, 05 h, 09 h locales) et divergence SMT or / argent :
//    compute(bars, bougiesJournalièresXAGUSD) ;
// m) volume profile de la veille (POC, VAL, VAH) approché en temps-prix, les bougies n'ayant pas de volume.
(function () {
'use strict';
const root = typeof self !== 'undefined' ? self : typeof window !== 'undefined' ? window : globalThis;

const HTF = [900, 3600], LTF = [60], HTF_KEEP = 300, SWEEP_MAX = 120, LIFE = 28800, MIN_RISK = 0.3;
const STRICT = { cisd: true, pd: true, kz: true, key: true, bias: true, biasNeutral: true, rr: true, ob: true, obDisp: false, score: true, dedupe: true };
const MIN_RR = 2; // objectif minimal vers la liquidité opposée
const MIN_SCORE = 4; // confluences exigées (OTE, BOS M15, EQL/EQH, déplacement, CE du FVG, Fibo, FVG H1, breaker, Silver Bullet, SMT XAG)

// agrégation au fil des barres : push() renvoie la bougie du tf quand elle vient de se terminer
function agg(sec) {
  let cur = null;
  return (b) => {
    const k = Math.floor(b[0] / sec) * sec;
    let done = null;
    if (cur && cur[0] !== k) { done = cur; cur = null; } // trou de cotation : la bougie précédente se ferme ici
    if (!cur) cur = [k, b[1], b[2], b[3], b[4]];
    else { cur[2] = Math.max(cur[2], b[2]); cur[3] = Math.min(cur[3], b[3]); cur[4] = b[4]; }
    if (b[0] + 60 >= k + sec) { const now = cur; cur = null; return done ? [done, now] : [now]; }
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

function compute(bars, alt) {
  const CDX = root.CDX, K = CDX.brokerKeys;
  const altMap = new Map(); // bougies journalières XAGUSD : divergence SMT
  if (alt && alt.length) for (const b of alt) altMap.set(CDX.tdkey ? CDX.tdkey(b[0]) : Math.floor(b[0] / 86400), b);
  const keys = [['15m', (t) => Math.floor(t / 900)], ['1H', (t) => Math.floor(t / 3600)], ['4H', K.h4], ['D', K.d1]].map(([nm, f]) => ({ nm, f, k: null, h: 0, l: 0, ph: null, pl: null }));
  const htf = HTF.map((s) => ({ s, push: agg(s), c: [], g: [] }));
  const ltf = LTF.map((s) => ({ s, push: agg(s), c: [], g: [] }));
  const plans = [], open = [], pending = [], kzTaken = new Set(); // une prise par sens et par killzone
  const m15h = []; // bougies M15 closes, pour les order blocks
  let m15atr = 0; // pending : plans dont le CISD n'est pas encore franchi
  const setups = { 1: [], '-1': [] };
  let atr = 0;
  let dk = null, day = null, prevDay = null, dayStart = 0, prevRange = null; const dhist = []; // journées closes, pour le biais D1 // journée en cours et veille (découpage du courtier), pour les Fibo 38 / 50 / 61 %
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
    if (dn !== dk) { if (day) { dhist.push(day); if (dhist.length > 12) dhist.shift(); prevRange = [dayStart, i - 1]; } prevDay = day; dk = dn; day = [o, h, l, c]; dayStart = i; } else { day[1] = Math.max(day[1], h); day[2] = Math.min(day[2], l); day[3] = c; }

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
      // un balayage dont l'extrême est dépassé ou trop ancien est abandonné ; les autres restent actifs, même plus profonds
      let list = setups[d] = setups[d].filter((s) => i - s.x <= SWEEP_MAX && !(lg ? l < s.ext : h > s.ext) && s.zones.length);
      if (taken.length) {
        const against = (x) => (lg ? x[4] < x[1] : x[4] > x[1]);
        let a = i; while (a > 0 && i - a < 60 && !against(bars[a])) a--;
        while (a > 0 && i - a < 120 && against(bars[a - 1])) a--;
        const zones = [];
        for (const q of htf) for (const g of q.g) if (ext <= g.top && ext >= g.bot && g.top - g.bot >= atr) zones.push({ bull: g.bull, bot: g.bot, top: g.top, mid: g.mid, sec: q.s });
        const top = taken[taken.length - 1];
        const ns = { x: i, t, ext, nm: top.nm, lvl: bars[a][1], lvlT: bars[a][0], zones, iv: null, atr };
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
            const z = s.zones.find((z) => g.bot <= z.top && g.top >= z.bot);
            if (z) { let m = i; while (m > 0 && bars[m][0] > g.mid) m--; s.iv = { m, i, t1: g.mid, t2: t, bot: g.bot, top: g.top, tf: g.sec / 60 }; }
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
        // ---- filtre SMC / ICT (conditions réglables dans STRICT, en tête de fichier)
        const sid = CDX.sidOf(CDX.hourLoc(t)), mid = prevDay ? (prevDay[1] + prevDay[2]) / 2 : null;
        const h1z = s.zones.some((z) => z.sec === 3600); // balayage dans un déséquilibre H1
        const stp = lg ? Math.min(s.ext, stop) - 0.1 * atr : Math.max(s.ext, stop) + 0.1 * atr; // derrière la mèche du balayage
        const risk = Math.abs(c - stp);
        const nday = dhist.length, dA = nday ? dhist[nday - 1] : null, dB = nday > 1 ? dhist[nday - 2] : null;
        const bias = dA && dB ? (dA[1] > dB[1] && dA[2] > dB[2] ? 1 : dA[1] < dB[1] && dA[2] < dB[2] ? -1 : 0) : 0;
        const ups = [], dns = [];
        if (prevDay) { ups.push(prevDay[1]); dns.push(prevDay[2]); }
        for (const k of keys) { if (k.ph !== null) ups.push(k.ph); if (k.pl !== null) dns.push(k.pl); }
        const rrOk = risk > 0 && (lg ? ups.some((v) => v >= c + MIN_RR * risk) : dns.some((v) => v <= c - MIN_RR * risk));
        // order block M15 : dernière bougie opposée avant un déplacement, dont la zone couvre le balayage/le stop
        const zTol = 0.5 * atr, zLo = Math.min(s.iv.bot, stp) - zTol, zHi = Math.max(s.iv.top, c) + zTol; // zone d'entrée : IFVG + stop
        const obz = (() => {
          for (let k = m15h.length - 3; k >= Math.max(0, m15h.length - 40); k--) {
            const b = m15h[k], nx = m15h[k + 1];
            if (!nx) continue;
            if (!(lg ? b[4] < b[1] : b[4] > b[1])) continue; // bougie opposée au sens du plan
            const top = Math.max(b[1], b[4]), bot = Math.min(b[1], b[4]);
            if (top < zLo || bot > zHi) continue;
            if (STRICT.obDisp && (lg ? nx[4] - nx[1] : nx[1] - nx[4]) < 0.5 * (m15atr || 1)) continue; // déplacement optionnel // déplacement qui suit
            return { bot, top };
          }
          return null;
        })();
        // ---- panoplie complémentaire : OTE 62-79 %, structure M15, liquidité égale, déplacement, CE du FVG
        const legHi = (() => { let m = -Infinity; for (let k = s.x; k <= i; k++) if (bars[k][2] > m) m = bars[k][2]; return m; })();
        const legLo = (() => { let m = Infinity; for (let k = s.x; k <= i; k++) if (bars[k][3] < m) m = bars[k][3]; return m; })();
        const leg = lg ? legHi - s.ext : s.ext - legLo;
        const retr = leg > 0 ? (lg ? (legHi - c) / leg : (c - legLo) / leg) : 0;
        const oteOk = retr >= 0.62 && retr <= 0.95; // entrée dans l'OTE
        const dispOk = leg >= (m15atr || 1); // déplacement d'au moins 1 ATR M15
        const eqOk = (() => { let q = 0; for (let k = Math.max(0, m15h.length - 40); k < m15h.length; k++) { const v = lg ? m15h[k][3] : m15h[k][2]; if (Math.abs(v - s.ext) <= 0.15 * (m15atr || 1)) q++; } return q >= 2; })();
        const bosOk = (() => { for (let k = m15h.length - 2; k >= Math.max(2, m15h.length - 30); k--) {
            const w = m15h.slice(k - 2, k + 3); if (w.length < 5) continue;
            const piv = lg ? Math.max(...w.map((x) => x[2])) : Math.min(...w.map((x) => x[3]));
            if (lg ? m15h[k][2] === piv : m15h[k][3] === piv) return lg ? c > piv : c < piv;
          } return false; })();
        const ceOk = (() => { const z = s.iv, md = (z.bot + z.top) / 2, hw = (z.top - z.bot) / 6; return Math.abs(c - md) <= hw; })();
        // breaker block : bougie du sens du plan couvrant la zone, cassée puis reprise
        const brkOk = (() => {
          for (let k = m15h.length - 3; k >= Math.max(1, m15h.length - 40); k--) {
            const b = m15h[k];
            if (!(lg ? b[4] > b[1] : b[4] < b[1])) continue;
            const top = Math.max(b[1], b[4]), bot = Math.min(b[1], b[4]);
            if (!(top >= zLo && bot <= zHi)) continue;
            let broke = false;
            for (let j = k + 1; j < m15h.length; j++) {
              const cj = m15h[j][4];
              if (lg ? cj < bot : cj > top) broke = true;
              else if (broke && (lg ? cj > top : cj < bot)) return true;
            }
          }
          return false;
        })();
        // volume profile de la veille, approximated en temps-prix (les bougies n'ont pas de volume)
        const vp = (() => {
          if (!prevRange || !prevDay) return null;
          const a0 = prevRange[0], a1 = prevRange[1];
          if (a1 - a0 < 120) return null;
          const step = Math.max(0.25, Math.round(((prevDay[1] - prevDay[2]) / 60) * 4) / 4);
          const bins = new Map();
          for (let k = a0; k <= a1; k++) {
            const b = bars[k], f = Math.floor((b[3] - prevDay[2]) / step), tt = Math.floor((b[2] - prevDay[2]) / step);
            const q = Math.max(1, tt - f + 1);
            for (let z = f; z <= tt; z++) bins.set(z, (bins.get(z) || 0) + 1 / q);
          }
          let tot = 0, pk = 0, pv = -1;
          for (const [z, v] of bins) { tot += v; if (v > pv) { pv = v; pk = z; } }
          if (!tot) return null;
          let va = bins.get(pk) || 0, blo = pk, bhi = pk;
          while (va < 0.7 * tot && (bins.has(blo - 1) || bins.has(bhi + 1))) {
            const dn2 = bins.get(blo - 1) || 0, up2 = bins.get(bhi + 1) || 0;
            if (up2 >= dn2) { bhi++; va += up2; } else { blo--; va += dn2; }
          }
          return { poc: prevDay[2] + (pk + 0.5) * step, val: prevDay[2] + blo * step, vah: prevDay[2] + (bhi + 1) * step, step };
        })();
        const vpOk = !!vp && (lg ? c <= vp.poc : c >= vp.poc); // achat sous le POC, vente au-dessus
        const hLoc = CDX.hourLoc(t);
        const sbOk = hLoc === 22 || hLoc === 5 || hLoc === 9; // Silver Bullet : Londres 08-09 UTC, NY AM 15-16, NY PM 19-20
        const sIdx = CDX.tdkey ? CDX.tdkey(t) : Math.floor(t / 86400), sCur = altMap.get(sIdx), sPrev = altMap.get(sIdx - 1);
        const smtOk = !!sCur && !!sPrev && !!prevDay && (lg ? (day[2] < prevDay[2] && sCur[3] >= sPrev[3]) : (day[1] > prevDay[1] && sCur[2] <= sPrev[2]));
        const score = [dispOk, oteOk, bosOk, eqOk, ceOk, fib.length > 0, h1z, brkOk, sbOk, smtOk, vpOk].filter(Boolean).length;
        const kzKey = Math.floor(t / 86400) + ':' + sid + ':' + (lg ? 'b' : 's');
        const ok = risk >= MIN_RISK
          && (!STRICT.cisd || done)
          && (!STRICT.pd || mid === null || (lg ? c <= mid : c >= mid))
          && (!STRICT.kz || sid !== 0)
          && (!STRICT.key || fib.length > 0 || h1z)
          && (!STRICT.bias || bias === (lg ? 1 : -1) || (STRICT.biasNeutral && bias === 0))
          && (!STRICT.rr || rrOk)
          && (!STRICT.ob || !!obz)
          && (!STRICT.score || score >= MIN_SCORE)
          && (!STRICT.dedupe || !kzTaken.has(kzKey));
        if (!ok) { s.iv = null; continue; }
        kzTaken.add(kzKey);
        const p = { cisd, fib, t0: t, ts: t, te: null, lg, e: c, s: stp, x: s.ext, pic: 0, vis: true, g2s: true, kind: 'g2s', dx: false, end: null, sid, pips: risk / 0.01, dec: 2, tf: '1',
          ifvg: { t1: s.iv.t1, t2: s.iv.t2, bot: s.iv.bot, top: s.iv.top }, info: { sw: s.nm, swAge: i - s.x, conf: ['FVG M15/H1', 'IFVG ' + s.iv.tf + 'm'].concat(done ? ['CISD'] : [], ['SMC/ICT', 'OB M15', 'Score ' + score + '/' + MIN_SCORE, ...(smtOk ? ['SMT XAG'] : []), ...(brkOk ? ['Breaker'] : []), ...(sbOk ? ['Silver Bullet'] : []), ...(vpOk ? ['VP ' + vp.poc.toFixed(2) + ' / ' + vp.val.toFixed(2) + '-' + vp.vah.toFixed(2)] : []), 'Biais D1 ' + (bias === 1 ? 'haussier' : bias === -1 ? 'baissier' : 'neutre'), 'RR >= ' + MIN_RR]), levels: [fib.length ? 'Fibo ' + fib.join(' / ') + '%' : 'no Fibo'] } };
        plans.push(p); open.push(p);
        if (!done) pending.push({ p, until: s.t + SWEEP_MAX * 60 });
        list.splice(n, 1);
        break;
      }
      }
    }

    for (const q of htf) { // FVG M15 / H1 : ajoutés APRÈS le balayage de cette barre (formés avant lui)
      for (const bar of q.push(b)) {
        q.c.push(bar); if (q.c.length > 3) q.c.shift();
        const g = gap(q.c);
        if (g) q.g.push(g);
        if (q.s === 900) { m15h.push(bar); if (m15h.length > 80) m15h.shift(); m15atr = m15atr ? m15atr + ((bar[2] - bar[3]) - m15atr) / Math.min(m15h.length, 14) : bar[2] - bar[3]; }
      }
      while (q.g.length && t - q.g[0].mid > HTF_KEEP * q.s) q.g.shift();
    }
  }
  return plans;
}
const API = { compute };
if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.G2S = API;
})();
