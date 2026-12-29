// Image des jeux de bougies d'une paire, pour les alertes Telegram : renderSetsPng(pair, titre, { tfs }) -> Buffer PNG, ou null.
// 2026-12-15 : seuls les jeux CONCERNÉS par l'alerte sont dessinés (opts.tfs ; sans tfs : 30m, 1h, 4h, D comme avant) ; FVG de couleur de session avec ligne médiane (mitigé) ; bandes Fibo à 20 % ; boules / étoiles de sweep.
// Dessin refait d'après le site (candleSetsOf / candleSetSweeps / candleSvg de script.js) : 5 bougies par jeu, mêmes couleurs, bougies jaunes,
// boules D / étoiles 4H / W / M seulement si l'extrême balayé sort de la bande de Bollinger (SMA 20, 2 sd) de la bougie du jeu, heure UTC-10 des bougies de sweep.
// Données : fichiers IC du workflow (OUT/5, OUT/60, OUT/240, data/candles/1D), comme les alertes. Aucun appel Vercel.
// Approché : le site affiche le direct Deriv / Binance quand il est disponible, l'image utilise IC.
import { readFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const load = (file, name) => { const m = { exports: {} }; new Function('module', readFileSync(new URL('../' + file, import.meta.url), 'utf8'))(m); if (!m.exports[name]) throw new Error(file + ' : ' + name + ' absent'); return m.exports; };
const { sweepMarks: SM } = load('cdx-plans.js', 'sweepMarks');
const { brokerKeys: K } = load('cdx-engine.js', 'brokerKeys');

const OUT = process.env.OUT || 'out', GAP = 2;
const ALL_SETS = [['5', '5m', 300], ['15', '15m', 900], ['30', '30m', 1800], ['60', '1h', 3600], ['240', '4h', 14400], ['1D', 'D', 86400]], DEFAULT_TFS = ['30', '60', '240', '1D'];
const PLAN_SESS = { 0: '#787b86', 1: '#2962ff', 2: '#f23645', 3: '#089981', 4: '#f5b642' }; // couleur de session des FVG (comme le site) : hors session, Asia, London, NY AM, NY Lunch
const PIV = [[1, 14, 17], [2, 22, 2], [3, 2, 3], [4, 3, 7]]; // sessions en heures UTC-10 : Asia, London, NY AM, NY Lunch
const UP = '#00a3e0', DN = '#ffffff', YEL = '#ffe500', YEL_LINE = '#b22833';
const DAYFR = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
const weekKey = (t) => Math.floor((Math.floor((t + 7200) / 86400) + 3) / 7);
const monthKey = (t) => { const d = new Date((t + 7200) * 1000); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
const read = (f) => JSON.parse(readFileSync(f, 'utf8')).bars;

function yellowLevel(prev, b, prev2) { // = candleYellowLevel (script.js)
  // longue mèche exigée du côté balayé (demandé 2026-12-29) : au moins aussi longue que le corps ET au moins 1/3 de la bougie
  const meche = b && (b[4] > b[1] ? b[1] - b[3] : b[2] - b[1]);
  if (b && (meche < Math.abs(b[4] - b[1]) || meche * 3 < b[2] - b[3])) return null;
  if (!prev || !b) return null;
  if (b[4] > b[1] && b[3] < prev[3] && b[4] > prev[1] && (prev[4] > prev[1] || (prev2 && b[3] < prev2[3]))) return prev[3];
  if (b[4] < b[1] && b[2] > prev[2] && b[4] < prev[1] && (prev[4] < prev[1] || (prev2 && b[2] > prev2[2]))) return prev[2];
  return null;
}
function bbAt(bars, i) { // = candleBbAt : SMA 20, 2 écarts-types (population)
  if (i < 19 || i >= bars.length) return null;
  let s = 0, v = 0;
  for (let q = i - 19; q <= i; q++) s += bars[q][4];
  const m = s / 20;
  for (let q = i - 19; q <= i; q++) v += (bars[q][4] - m) ** 2;
  const d = 2 * Math.sqrt(v / 20);
  return { u: m + d, l: m - d };
}
function agg(bars, sec, off) { // = candleAgg
  const g = new Map();
  for (const b of bars) {
    const k = Math.floor((b[0] - off) / sec) * sec + off, x = g.get(k);
    if (!x) g.set(k, { first: b[0], bar: [k, b[1], b[2], b[3], b[4]] });
    else { x.bar[2] = Math.max(x.bar[2], b[2]); x.bar[3] = Math.min(x.bar[3], b[3]); x.bar[4] = b[4]; }
  }
  return [...g.values()];
}
function completeDaily(daily, h1) { // daily (fichier toutes les 4 h) complété par les 1h : comme build-bb.mjs
  const last = daily[daily.length - 1], day = K.d1, lastK = day(last[0]), out = daily.slice();
  for (const b of h1) {
    const k = day(b[0]);
    if (b[0] < last[0] || k < lastK) continue;
    const g = out[out.length - 1];
    if (day(g[0]) === k) out[out.length - 1] = [g[0], g[1], Math.max(g[2], b[2]), Math.min(g[3], b[3]), b[4]];
    else out.push([b[0], b[1], b[2], b[3], b[4]]);
  }
  return out;
}
function fvgSess(t, sec, lo, hi, h1) { // = candleFvgSess : session du FVG = heure de la bougie du milieu ; 4h et D : heure de la bougie 1h de la période qui traverse le plus la zone
  if (sec >= 14400) {
    const from = sec >= 86400 ? Math.floor((t + 7200) / 86400) * 86400 - 7200 : t;
    let a = 0, b = h1 ? h1.length : 0, best = 0;
    while (a < b) { const m = (a + b) >> 1; if (h1[m][0] < from) a = m + 1; else b = m; }
    t = null;
    for (let i = a; h1 && i < h1.length && h1[i][0] < from + sec; i++) { const o = Math.min(h1[i][2], hi) - Math.max(h1[i][3], lo); if (o > best) { best = o; t = h1[i][0]; } }
    if (t === null) return 0;
  }
  const hr = Math.floor((((t - 36000) % 86400) + 86400) % 86400 / 3600), ses = PIV.find(([, x, z]) => (x < z ? hr >= x && hr < z : hr >= x || hr < z));
  return ses ? ses[0] : 0;
}
function fvgOf(items, sec, h1) { // = candleSetFvg : 3 bougies du jeu, la 3e close ; mitigé = une mèche suivante entre dans la zone ; effacé = une bougie suivante clôture au-delà de toute la zone
  const now = Date.now() / 1000, done = (x) => x.t + sec <= now, out = [];
  for (let k = 2; k < items.length; k++) {
    const a = items[k - 2], b = items[k];
    if (!a || !b || !a.c || !b.c || !done(b)) continue;
    const up = b.c[2] > a.c[1];
    if (!up && !(b.c[1] < a.c[2])) continue;
    const lo = up ? a.c[1] : b.c[1], hi = up ? b.c[2] : a.c[2];
    let mit = false, dead = false;
    for (let j = k + 1; j < items.length && !dead; j++) {
      const x = items[j]; if (!x || !x.c) continue;
      if (up ? x.c[2] < hi : x.c[1] > lo) mit = true;
      if (done(x) && (up ? x.c[3] < lo : x.c[3] > hi)) dead = true;
    }
    if (!dead) out.push({ i: k - 2, up, lo, hi, mit, sid: fvgSess(items[k - 1].t, sec, lo, hi, h1) });
  }
  return out;
}
function baseMarks(m5) { // série 5 min STABLE pour les marques des jeux 5m / 15m / 30m (comme le site) : début ancré sur une journée du courtier, 6 jours
  if (!m5 || m5.length < 600) return null;
  const dk = K.d1(m5[m5.length - 1][0]) - 6;
  let i0 = m5.length - 1; while (i0 > 0 && K.d1(m5[i0 - 1][0]) >= dk) i0--;
  return m5.slice(i0);
}
function setSweeps(tf, sec, bars, h1, base5) { // = candleSetSweeps
  if (!bars || bars.length < 22) return {};
  const sm = (b, key) => SM(b, 0, b[0][0] + 2 * 86400, key, false);
  const per = (b, key) => { const k0 = key(b[0][0]), f = b.find((x) => key(x[0]) >= k0 + 2); return f ? SM(b, 0, f[0], key, false) : []; };
  const fine = tf === '5' || tf === '15' || tf === '30', src = fine && base5 ? base5 : tf === '240' ? h1 : bars, marks = [];
  const add = (list, kind) => { for (const m of list || []) marks.push({ t: m.t, p: m.p, hi: m.hi, kind }); };
  try {
    if (tf === '1D') { add(SM(bars, 0, bars[2][0], (t) => t, false), 'D'); add(per(bars, (t) => weekKey(t + 7200)), 'W'); add(per(bars, (t) => monthKey(t + 7200)), 'M'); }
    else { add(sm(src, K.d1), 'D'); add(sm(src, K.h4), '4H'); if (tf === '60' || tf === '240') { add(per(src, weekKey), 'W'); add(per(src, monthKey), 'M'); } }
  } catch { return {}; }
  const by = {};
  for (const m of marks) {
    let a = 0, b = bars.length - 1; while (a < b) { const q = (a + b + 1) >> 1; if (bars[q][0] <= m.t) a = q; else b = q - 1; }
    if (m.t >= bars[a][0] + sec) continue;
    if (fine) { (by[bars[a][0]] || (by[bars[a][0]] = [])).push(m); continue; } // jeux 5m / 15m / 30m : toutes les boules D et étoiles 4H, comme le graphique et le site
    const bb = bbAt(bars, a);
    if (bb && (m.hi ? m.p > bb.u : m.p < bb.l)) (by[bars[a][0]] || (by[bars[a][0]] = [])).push(m);
  }
  return by;
}
function completeWeekly(weekly, daily) { // hebdo (fichier toutes les 4 h) complété par les journalières, comme completeDaily
  const last = weekly[weekly.length - 1], wk = K.w1, lastK = wk(last[0]), out = weekly.slice();
  for (const b of daily) {
    const k = wk(b[0]);
    if (b[0] < last[0] || k < lastK) continue;
    const g = out[out.length - 1];
    if (wk(g[0]) === k) out[out.length - 1] = [g[0], g[1], Math.max(g[2], b[2]), Math.min(g[3], b[3]), b[4]];
    else out.push([b[0], b[1], b[2], b[3], b[4]]);
  }
  return out;
}
function biasOf(b) { // = candleBias (script.js) : dernière clôture au-dessus des EMA 8 ET 21 -> 1, en dessous des deux -> -1, sinon 0 ; EMA sur les 300 dernières barres, au moins 60 barres
  const L = b ? b.length : 0;
  if (L < 60) return 0;
  const c = b[L - 1][4];
  let up = 0, dn = 0;
  for (const n of [8, 21]) {
    const al = 2 / (n + 1), q0 = Math.max(0, L - 300);
    let m = b[q0][4];
    for (let q = q0 + 1; q < L; q++) m = b[q][4] * al + m * (1 - al);
    if (c >= m) up++; else dn++;
  }
  return up === 2 ? 1 : dn === 2 ? -1 : 0;
}
function fibLevels(dly) { // = candleFibLevels (script.js) : 38 / 50 / 61 % de la bougie D-1, depuis son bas si elle est haussière, depuis son haut sinon
  const a = (dly || []).slice(-4);
  if (a.length < 2) return null;
  const d1 = a[a.length - 2], up = d1[4] >= d1[1], r = d1[2] - d1[3];
  return [[0.382, '38'], [0.5, '50'], [0.618, '61']].map(([p, t]) => ({ t, v: up ? d1[3] + p * r : d1[2] - p * r }));
}
function fibBands(fl, dly, hist) { // = candleFibBands (script.js), sur les 5 min de la journée D0 : up = bleu, dn = rouge, x = gris (zone traversée)
  if (!fl || fl.length < 3 || !dly || !dly.length || !hist || !hist.length) return [];
  const t0 = dly[dly.length - 1][0], bars = hist.filter((b) => b[0] >= t0);
  if (!bars.length) return [];
  const out = [];
  for (const [va, vb] of [[fl[0].v, fl[1].v], [fl[1].v, fl[2].v]]) {
    const zl = Math.min(va, vb), zh = Math.max(va, vb);
    let origin = bars[0][1] > zh ? 'a' : bars[0][1] < zl ? 'b' : null, touched = false, col = null;
    for (const b of bars) {
      const h = b[2], l = b[3], c = b[4];
      if (origin === 'a') {
        if (l <= zh) touched = true;
        if (touched && c > zh) { col = 'up'; touched = false; } else if (c < zl) { col = 'x'; origin = 'b'; touched = false; }
      } else if (origin === 'b') {
        if (h >= zl) touched = true;
        if (touched && c < zl) { col = 'dn'; touched = false; } else if (c > zh) { col = 'x'; origin = 'a'; touched = false; }
      } else { origin = c > zh ? 'a' : c < zl ? 'b' : null; }
    }
    if (col) out.push({ zl, zh, col });
  }
  return out;
}
function periodLevels(bars, d0t) { // = candlePeriodLevels (script.js) : PWH/PWL (vert) et PMH/PML (bleu) de la semaine / du mois précédant celui de D0
  if (!bars || !bars.length || !d0t) return [];
  const date = (t) => new Date((t + 7200) * 1000), week = (t) => Math.floor((Math.floor((t + 7200) / 86400) + 3) / 7), month = (t) => date(t).getUTCFullYear() * 12 + date(t).getUTCMonth();
  const out = [];
  for (const [key, th, tl, c] of [[week, 'PWH', 'PWL', '#22c55e'], [month, 'PMH', 'PML', '#3b82f6']]) {
    const cur = key(d0t);
    let k = null, hi = -Infinity, lo = Infinity;
    for (let i = bars.length - 1; i >= 0; i--) {
      const b = bars[i], kb = key(b[0]);
      if (kb >= cur) continue;
      if (k === null) k = kb; else if (kb !== k) break;
      if (b[2] > hi) hi = b[2];
      if (b[3] < lo) lo = b[3];
    }
    if (k !== null) out.push([hi, th, c], [lo, tl, c]);
  }
  return out;
}
function seriesOf(pair) {
  const m5 = read(`${OUT}/5/${pair}.json`), h1 = read(`${OUT}/60/${pair}.json`), h4 = read(`${OUT}/240/${pair}.json`);
  const fineBars = (sec) => { // jeux 5m / 15m / 30m : 5 min agrégées, calées comme le site
    const g = agg(m5.slice(-1500), sec, h1[h1.length - 1][0] % sec);
    if (g.length && g[0].first - g[0].bar[0] > 360) g.shift(); // 1er groupe tronqué
    return g.map((x) => x.bar);
  };
  const withM5 = (bars, sec) => { // dernière bougie en formation complétée par les 5 min, comme le site
    const lastT = bars[bars.length - 1][0], map = new Map(bars.map((b) => [b[0], b]));
    for (const g of agg(m5.filter((b) => b[0] >= lastT), sec, lastT % sec)) if (g.bar[0] >= lastT && g.first - g.bar[0] <= 360) map.set(g.bar[0], g.bar);
    return [...map.values()].sort((a, b) => a[0] - b[0]);
  };
  const d1 = completeDaily(read(`data/candles/1D/${pair}.json`), h1);
  let w1 = null;
  try { w1 = completeWeekly(read(`data/candles/1W/${pair}.json`), d1); } catch { w1 = null; } // hebdo absent : W1 neutre
  const bias = { w: biasOf(w1), d: biasOf(d1), h: biasOf(withM5(h4.slice(-320), 14400)), u: biasOf(withM5(h1.slice(-320), 3600)) }; // BIAS W1 / D1 / H4 / H1 (demandé 2026-12-02)
  const fl = fibLevels(d1), fib = fl ? { fl, bands: fibBands(fl, d1, m5) } : null; // Fibo du site (2026-12-02)
  const pd = d1.length > 1 ? d1[d1.length - 2] : null; // PDH / PDL = plus haut / plus bas de D-1 (jaune), puis PWH/PWL et PMH/PML (2026-12-02)
  const levels = (pd ? [[pd[2], 'PDH', '#F5B700'], [pd[3], 'PDL', '#F5B700']] : []).concat(periodLevels(d1, d1[d1.length - 1][0]));
  return { '5': fineBars(300), '15': fineBars(900), '30': fineBars(1800), base5: baseMarks(m5), '60': withM5(h1.slice(-80), 3600), '240': withM5(h4.slice(-80), 14400), '1D': d1, h1, bias, fib, levels };
}
const star = (cx, cy, r) => Array.from({ length: 10 }, (_, k) => { const a = -Math.PI / 2 + k * Math.PI / 5, q = k % 2 ? r * 0.42 : r; return (cx + q * Math.cos(a)).toFixed(1) + ',' + (cy + q * Math.sin(a)).toFixed(1); }).join(' ');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const hh = (t) => String(new Date((t - 36000) * 1000).getUTCHours()).padStart(2, '0');

const POH_SLOTS = { '12': [0, 2], '14': [2, 3], '15': [3, 5], '17': [5, 10], '22': [10, 11], '23': [11, 14], '02': [14, 15], '03': [15, 19], '07': [19, 24] }; // tranches POH (heures UTC+2), comme fetch-poh-candles.mjs
function sweepOf(d1, h1) { // = candleSweep (script.js) : D0 dépasse le haut de D-1 et clôture dessous (rouge) / casse son bas et clôture dessus (bleu) ; heure = tranche POH (2026-12-16)
  if (!d1 || d1.length < 2 || !h1 || !h1.length) return null;
  const P = d1[d1.length - 2], ymd = (t) => new Date((t + 7200) * 1000).toISOString().slice(0, 10), day = ymd(h1[h1.length - 1][0]), c = {};
  for (const b of h1) {
    if (ymd(b[0]) !== day) continue;
    const hr = new Date((b[0] + 7200) * 1000).getUTCHours();
    for (const [k, [a, z]] of Object.entries(POH_SLOTS)) {
      if (hr < a || hr >= z) continue;
      if (!c[k]) c[k] = [b[1], b[2], b[3], b[4]]; else { c[k][1] = Math.max(c[k][1], b[2]); c[k][2] = Math.min(c[k][2], b[3]); c[k][3] = b[4]; }
    }
  }
  let hi = false, lo = false, hiT = '', loT = '';
  for (const k of Object.keys(POH_SLOTS)) {
    const x = c[k]; if (!x) continue;
    if (x[1] > P[2] && x[3] < P[2]) { hi = true; hiT = k + 'h'; } else if (x[3] > P[2]) hi = false;
    if (x[2] < P[3] && x[3] > P[3]) { lo = true; loT = k + 'h'; } else if (x[3] < P[3]) lo = false;
  }
  return { lo: lo ? loT : '', hi: hi ? hiT : '' };
}
const PIVC = [[1, 14, 17, '#2962ff'], [2, 22, 2, '#f23645'], [3, 2, 3, '#089981'], [4, 3, 7, '#ffeb3b']]; // Asia, London, NY AM, NY Lunch (heures UTC-10) = CANDLE_PIV du site
function pivotsOf(hist, nd = 2) { // = candlePivots (script.js) : hauts / bas de chaque session, prolongés jusqu'à la 1re bougie qui les dépasse ; nd jours de trading (2 = veille + jour en cours) (2026-12-17)
  const n = hist.length; if (!n) return [];
  const cut = hist[n - 1][0] - (nd * 2 + 4) * 86400;
  let a = 0, b = n; while (a < b) { const m = (a + b) >> 1; if (hist[m][0] < cut) a = m + 1; else b = m; }
  const out = []; let open = [], cur = null, prevSid = 0, prevT = 0;
  for (let i = a; i < n; i++) {
    const [t, , h, l] = hist[i], hr = Math.floor((((t - 36000) % 86400) + 86400) % 86400 / 3600);
    const ses = PIVC.find(([, x, z]) => (x < z ? hr >= x && hr < z : hr >= x || hr < z)), sid = ses ? ses[0] : 0;
    for (const p of open) if (p.end === null && (p.hi ? h > p.p : l < p.p)) p.end = i;
    open = open.filter((p) => p.end === null);
    if (sid && (sid !== prevSid || t - prevT > 14400)) {
      if (cur) open.push(...cur);
      const d = Math.floor((t - 36000 - 43200) / 86400);
      cur = [{ hi: true, p: h, i, d, col: ses[3], end: null }, { hi: false, p: l, i, d, col: ses[3], end: null }];
      out.push(...cur);
    } else if (sid) {
      if (h > cur[0].p) { cur[0].p = h; cur[0].i = i; }
      if (l < cur[1].p) { cur[1].p = l; cur[1].i = i; }
    } else if (cur) {
      for (const p of cur) if (p.hi ? h > p.p : l < p.p) p.end = i;
      open.push(...cur.filter((p) => p.end === null));
      cur = null;
    }
    prevSid = sid; prevT = t;
  }
  const first = [...new Set(out.map((p) => p.d))].slice(-nd)[0];
  return out.filter((p) => p.d >= first).map((p) => ({ p: p.p, col: p.col, t: hist[p.i][0], te: p.end === null ? null : hist[p.end][0] }));
}
// Détails d'une bougie jaune pour le message Telegram (2026-12-17) : position, FVG touchés (15m, 30m, 1h, 4h, D), previous / Fibo / lignes de session balayés (mèche, clôture revenue) ou cassés (clôture au-delà).
// Tous les niveaux sont ceux connus AVANT la bougie (aucun regard vers la suite). Niveaux « veille » = journée du courtier précédant celle de la bougie.
const SES_NAME = { '#2962ff': 'Asia', '#f23645': 'London', '#089981': 'NY AM', '#ffeb3b': 'NY Lunch' };
// FVG 15m / 30m / 1h / 4h / D formés la veille ou le jour même, AVANT la bougie jaune, non effacés (clôture au travers) et touchés par elle (demandé 2026-12-18) : mêmes FVG sur l'image et dans le message
function touchedFvg(S, t, c) {
  const d1 = S['1D'].filter((b) => K.d1(b[0]) <= K.d1(t)), from = d1.length > 1 ? K.d1(d1[d1.length - 2][0]) : K.d1(t), out = [];
  for (const [ftf, sec, name] of [['15', 900, '15m'], ['30', 1800, '30m'], ['60', 3600, '1h'], ['240', 14400, '4h'], ['1D', 86400, 'D']]) {
    const bars = (S[ftf] || []).filter((b) => b[0] + sec <= t).slice(-200);
    for (let k = 2; k < bars.length; k++) {
      const a = bars[k - 2], b = bars[k], up = b[3] > a[2];
      if ((!up && !(b[2] < a[3])) || K.d1(bars[k - 1][0]) < from) continue;
      const lo = up ? a[2] : b[2], hi = up ? b[3] : a[3];
      if (bars.slice(k + 1).some((x) => (up ? x[4] < lo : x[4] > hi))) continue; // effacé
      if (c[2] >= lo && c[3] <= hi) out.push({ name, up, lo, hi, t: a[0], mid: bars[k - 1][0] });
    }
  }
  return out;
}
export function detailsOf(pair, tf, t) {
  let S; try { S = seriesOf(pair); } catch { return []; }
  const SECS = { '15': 900, '30': 1800, '60': 3600, '240': 14400, '1D': 86400 }, NAMES = { '15': '15m', '30': '30m', '60': '1h', '240': '4h', '1D': 'D' };
  const c = (S[tf] || []).find((b) => b[0] === t); if (!c) return [];
  const [, o, h, l, cl] = c, dec = h >= 1000 ? 2 : h >= 10 ? 3 : 5, f = (v) => v.toFixed(dec);
  const hr = Math.floor((((t - 36000) % 86400) + 86400) % 86400 / 3600), ses = PIVC.find(([, x, z]) => (x < z ? hr >= x && hr < z : hr >= x || hr < z));
  const d1 = S['1D'].filter((b) => K.d1(b[0]) <= K.d1(t)), pd = d1.length > 1 ? d1[d1.length - 2] : null, out = [], lines = [];
  // franchissement : sweep = mèche au-delà puis clôture revenue ; cassé = clôture au-delà (ouverture de l'autre côté)
  const cross = (v, high) => (high ? (o <= v && h > v ? (cl > v ? 'cassé' : 'sweep') : null) : (o >= v && l < v ? (cl < v ? 'cassé' : 'sweep') : null));
  const where = [];
  if (tf !== '1D') where.push((ses ? 'session ' + SES_NAME[ses[3]] : 'hors session'));
  if (pd) where.push(cl > pd[2] ? 'au-dessus du haut de la veille' : cl < pd[3] ? 'sous le bas de la veille' : 'dans le range de la veille (' + Math.round((cl - pd[3]) / ((pd[2] - pd[3]) || 1) * 100) + ' %)');
  out.push('Position : ' + where.join(', '));
  const fvgs = touchedFvg(S, t, c).map((z) => z.name + (z.up ? ' haussier ' : ' baissier ') + f(z.lo) + '–' + f(z.hi));
  out.push('FVG touché : ' + (fvgs.join(' · ') || 'aucun'));
  const prev = [];
  if (pd) {
    for (const [v, n, high] of [[pd[2], 'PDH', true], [pd[3], 'PDL', false]].concat(periodLevels(d1, d1[d1.length - 1][0]).map(([v, n]) => [v, n, n.endsWith('H')]))) {
      const r = cross(v, high); if (r) prev.push(r + ' ' + n + ' ' + f(v));
    }
  }
  out.push('Previous : ' + (prev.join(' · ') || 'aucun'));
  const fib = [];
  for (const x of fibLevels(d1) || []) { const r = cross(x.v, o <= x.v); if (r) fib.push(r + ' ' + x.t + ' % (' + f(x.v) + ')'); }
  out.push('Fibo : ' + (fib.join(' · ') || 'aucun'));
  if (tf !== '1D' && S.base5) {
    const seen = new Set();
    for (const q of pivotsOf(S.base5.filter((b) => b[0] < t), 2)) {
      if (q.te !== null || (ses && q.col === ses[3] && t - q.t < 18000)) continue; // déjà franchie avant, ou session encore en cours
      const high = q.p >= o, r = cross(q.p, high);
      if (r && !seen.has(q.col + high)) { seen.add(q.col + high); lines.push(r + ' ' + SES_NAME[q.col] + (high ? ' haut ' : ' bas ') + f(q.p)); }
    }
    out.push('Sessions : ' + (lines.join(' · ') || 'aucune'));
  }
  return out;
}
export function renderSetsPng(pair, title = '', opts = {}) {
  let S;
  try { S = seriesOf(pair); } catch { return null; }
  if (opts.biasOnly) return S.bias; // essai : BIAS seul (comparaison avec le site)
  const tfs = Array.isArray(opts.tfs) && opts.tfs.length ? opts.tfs.map(String) : DEFAULT_TFS, SETS = ALL_SETS.filter(([tf]) => tfs.includes(tf));
  if (!SETS.length) return null;
  const N = opts.n || (SETS.length === 1 ? 12 : SETS.length === 2 ? 8 : 5); // un seul jeu concerné : plus de bougies, bien lisibles (FVG visibles)
  const now = Date.now() / 1000, cs = [], fvgs = [], pivs = [], piv = SETS.some(([tf]) => ['5', '15', '30'].includes(tf)) && S.base5 && S.base5.length > 50 ? pivotsOf(S.base5, 2) : null;
  let pos = 1;
  SETS.forEach(([tf, name, sec], g) => {
    const bars = S[tf] || [], sw = setSweeps(tf, sec, bars, S.h1, S.base5), items = [];
    for (let j = 0; j < N; j++) {
      const i = bars.length - N + j, b = i >= 0 ? bars[i] : null;
      items.push(b ? { t: b[0], c: b.slice(1, 5) } : null);
      const yl = b && b[0] + sec <= now ? yellowLevel(bars[i - 1], b, bars[i - 2]) : null, marks = b ? sw[b[0]] || null : null;
      let dn = '';
      if (b && tf === '1D') dn = DAYFR[new Date((b[0] + 7200) * 1000).getUTCDay()];
      if (b && tf === '60' && [12, 14, 17, 22, 2, 7].includes(+hh(b[0]))) dn = hh(b[0]) + 'h';
      if (b && tf !== '1D' && (marks || yl !== null)) dn = ['5', '15', '30'].includes(tf) ? hh(b[0]) + 'h' + String(Math.floor(new Date((b[0] - 36000) * 1000).getUTCMinutes() / (sec / 60)) * (sec / 60)).padStart(2, '0') : hh(b[0]) + 'h';
      cs.push({ g, name, tf, t: b ? b[0] : null, pos: pos + 0.5, first: j === 0, c: b ? b.slice(1, 5) : null, yl, sw: marks, dn });
      pos += 1;
    }
    fvgs.push(fvgOf(items, sec, S.h1));
    pivs.push(piv && ['5', '15', '30'].includes(tf) ? { sec, list: piv } : null);
    pos += GAP;
  });
  const vals = cs.filter((x) => x.c);
  if (!vals.length) return null;
  const secOf = (tf) => SETS.find((s) => s[0] === tf)[2];
  if (opts.listYellows) return cs.filter((x, i) => x.yl !== null && !cs.slice(i + 1).some((z) => z.tf === x.tf && z.yl !== null)).map((x) => ({ tf: x.tf, t: x.t, sec: secOf(x.tf), bull: x.c[3] > x.c[0], close: x.c[3] }));
  for (const x of cs) x.sl = x.yl !== null && opts.sl ? opts.sl[x.tf + '|' + x.t] : undefined; // SL de la bougie jaune : prix, null = « wait », absent = 1 min indisponible
  const lastYel = cs.filter((x, i) => x.yl !== null && !cs.slice(i + 1).some((z) => z.tf === x.tf && z.yl !== null)); // dernière jaune de chaque jeu : ses FVG touchés sont dessinés
  for (const x of lastYel) { // FVG touchés formés avant les bougies affichées : dessinés comme les autres (session + médiane)
    const own = cs.filter((z) => z.g === x.g), bar = S[x.tf].find((b) => b[0] === x.t), sec = secOf(x.tf);
    const name = { 15: '15m', 30: '30m', 60: '1h', 240: '4h', '1D': 'D' }[x.tf]; // seulement la durée du jeu
    for (const z of bar ? touchedFvg(S, x.t, bar) : []) {
      if (z.name !== name || fvgs[x.g].some((q) => q.lo === z.lo && q.hi === z.hi)) continue;
      const first = own.find((q) => q.t !== null && q.t + sec > z.t) || x;
      const dead = S[x.tf].some((b) => b[0] > x.t && b[0] + sec <= now && (z.up ? b[4] < z.lo : b[4] > z.hi)); // effacé après la jaune : s'arrête à la jaune
      fvgs[x.g].push({ i: own.indexOf(first), end: dead ? x.pos : null, up: z.up, lo: z.lo, hi: z.hi, mit: true, sid: fvgSess(z.mid, sec, z.lo, z.hi, S.h1) });
    }
  }
  if (opts.scoreOnly) return { yellow: cs.filter((x) => x.yl !== null).length, marks: cs.reduce((a, x) => a + (x.sw ? x.sw.length : 0), 0), kinds: new Set(cs.flatMap((x) => (x.sw || []).map((m) => m.kind))).size }; // essai : ce que l'image montrerait
  const W = 540, H = 960, TOP = 90, BOT = 40, LEFT = 8, AX = 58, /* format 9:16 debout (demandé 2026-12-02), exporté x2 = 1080 x 1920 */ units = pos - GAP + 1;
  let hi = Math.max(...vals.map((x) => Math.max(x.c[1], x.sl || x.c[1]))), lo = Math.min(...vals.map((x) => Math.min(x.c[2], x.sl || x.c[2])));
  const pad = (hi - lo) * 0.08 || hi * 0.001; hi += pad; lo -= pad;
  const y = (v) => TOP + (1 - (v - lo) / (hi - lo)) * (H - TOP - BOT), step = (W - AX - LEFT) / units, bw = step * 0.74;
  const dec = hi >= 1000 ? 2 : hi >= 10 ? 3 : 5;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#0b0b0b"/>`;
  svg += `<text x="14" y="30" style="fill:#d1d4dc;font:700 20px DejaVu Sans,Arial,sans-serif">${esc(pair)}<tspan dx="10">${SETS.map(([, n]) => n.toUpperCase()).join(' · ')}</tspan></text>`; // timeframe(s) du jeu affiché à droite du nom (demandé 2026-12-15)
  if (title) svg += `<text x="14" y="52" style="fill:#9598a1;font:13px DejaVu Sans,Arial,sans-serif">${esc(title.length > 70 ? title.slice(0, 68) + '…' : title)}</text>`;
  const raw = (hi - lo) / 6, p10 = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 2.5, 5, 10].map((k) => k * p10).find((k) => k >= raw) || raw;
  const grid = []; // prix de l'échelle : écrits à la fin, sauf s'ils touchent une étiquette Fibo / PDH... (2026-12-02)
  for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) { svg += `<line x1="${LEFT}" x2="${W - AX}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="#1c1f26"/>`; grid.push(v); }
  const tags = []; // étiquettes de l'échelle de prix (Fibo, PDH/PDL, PWH/PWL, PMH/PML) : dessinées à la fin, écartées si elles se chevauchent (la ligne reste à sa place)
  if (S.fib) { // Fibo sur toute la largeur des 4 jeux, sous les bougies ; niveau ou zone hors de l'échelle : non affiché (échelle inchangée, comme le site)
    const FB = { up: '#4da6ff', dn: '#ff5252', x: '#b0b7c3' }, yT = TOP, yB = H - BOT, X0 = LEFT, X1 = W - AX; // comme le site : couleurs claires, opacité 20 %
    const boxes = [];
    fvgs.forEach((list, g) => { const own = cs.filter((x) => x.g === g); for (const z of list) { const x1 = LEFT + step * own[z.i].pos, x2 = LEFT + step * ((z.end ?? own[own.length - 1].pos) + 0.37); boxes.push(`<rect x="${x1.toFixed(1)}" y="${y(z.hi).toFixed(1)}" width="${(x2 - x1).toFixed(1)}" height="${Math.max(1, y(z.lo) - y(z.hi)).toFixed(1)}" fill="#000"/>`); } });
    let bandSvg = '';
    for (const z of S.fib.bands) {
      const a = Math.max(yT, y(z.zh)), b = Math.min(yB, y(z.zl));
      if (b > a) bandSvg += `<rect x="${X0}" y="${a.toFixed(1)}" width="${X1 - X0}" height="${(b - a).toFixed(1)}" fill="${FB[z.col]}" fill-opacity="0.2"/>`;
    }
    svg += boxes.length && bandSvg ? `<mask id="fm" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect x="0" y="0" width="${W}" height="${H}" fill="#fff"/>${boxes.join('')}</mask><g mask="url(#fm)">${bandSvg}</g>` : bandSvg; // la couleur du FVG prime sur la bande Fibo
    for (const fv of S.fib.fl) {
      if (fv.v < lo || fv.v > hi) continue;
      const yy = y(fv.v).toFixed(1);
      svg += `<line x1="${X0}" x2="${X1}" y1="${yy}" y2="${yy}" stroke="#ff7a00" stroke-opacity="0.85" stroke-width="1.2" stroke-dasharray="1.5 5" stroke-linecap="round"/>`;
      tags.push({ y: +yy, t: fv.t + '%', c: '#ff7a00' });
    }
  }
  for (const [v, t, c] of S.levels || []) { // PDH/PDL, PWH/PWL, PMH/PML : pointillés sur toute la largeur des 4 jeux, comme le Fibo ; hors de l'échelle = non affiché
    if (v < lo || v > hi) continue;
    const yy = y(v).toFixed(1);
    svg += `<line x1="${LEFT}" x2="${W - AX}" y1="${yy}" y2="${yy}" stroke="${c}" stroke-opacity="0.85" stroke-width="1.2" stroke-dasharray="1.5 4"/>`;
    tags.push({ y: +yy, t, c });
  }
  pivs.forEach((pv, g) => { // lignes de session (hauts / bas Asia, London, NY AM, NY Lunch) des jeux 5m / 15m / 30m : veille + jour en cours, comme le site
    if (!pv) return;
    const own = cs.filter((x) => x.g === g);
    for (const q of pv.list) {
      const f = own.findIndex((x) => x.t !== null && q.t < x.t + pv.sec), e = q.te === null ? own.length - 1 : own.findIndex((x) => x.t !== null && q.te < x.t + pv.sec);
      if (f < 0 || (q.te !== null && (e < 0 || e < f)) || q.p < lo || q.p > hi) continue;
      const yy = y(q.p).toFixed(1), x1 = LEFT + step * (own[f].pos - 0.37), x2 = LEFT + step * (own[e].pos + 0.37);
      svg += `<line x1="${x1.toFixed(1)}" x2="${x2.toFixed(1)}" y1="${yy}" y2="${yy}" stroke="${q.col}" stroke-width="1.5"/>`;
    }
  });
  fvgs.forEach((list, g) => { // FVG : rectangle de la couleur de session (30 %), du début du FVG jusqu'à la fin du jeu ; mitigé = ligne médiane pointillée blanche
    const own = cs.filter((x) => x.g === g);
    for (const z of list) {
      const x1 = LEFT + step * own[z.i].pos, x2 = LEFT + step * ((z.end ?? own[own.length - 1].pos) + 0.37), yy = y((z.lo + z.hi) / 2).toFixed(1);
      const y1 = Math.max(TOP, y(z.hi)), y2 = Math.min(H - BOT, y(z.lo)); if (y2 < y1) continue; // zone coupee aux bords du graphique
      svg += `<rect x="${x1.toFixed(1)}" y="${y1.toFixed(1)}" width="${(x2 - x1).toFixed(1)}" height="${Math.max(1, y2 - y1).toFixed(1)}" fill="${PLAN_SESS[z.sid]}" fill-opacity="0.3"/>`;
      if (z.mit && +yy > TOP && +yy < H - BOT) svg += `<line x1="${x1.toFixed(1)}" x2="${x2.toFixed(1)}" y1="${yy}" y2="${yy}" stroke="#ffffff" stroke-width="1.3" stroke-dasharray="4 4"/>`;
    }
  });
  let slSvg = ''; // SL dessinés après toutes les bougies
  for (const x of cs) {
    if (!x.c) continue;
    const cx = LEFT + step * x.pos, [o, h, l, c] = x.c, yel = x.yl !== null;
    const col = yel ? YEL : c >= o ? UP : DN, top = y(Math.max(o, c)), ht = Math.max(1, Math.abs(y(o) - y(c)));
    svg += `<line x1="${cx.toFixed(1)}" x2="${cx.toFixed(1)}" y1="${y(h).toFixed(1)}" y2="${y(l).toFixed(1)}" stroke="${col}" stroke-width="1.4"/>`;
    if (yel && !x.first) svg += `<line x1="${(cx - step).toFixed(1)}" x2="${(cx + bw / 2).toFixed(1)}" y1="${y(x.yl).toFixed(1)}" y2="${y(x.yl).toFixed(1)}" stroke="${YEL_LINE}" stroke-width="2"/>`;
    svg += `<rect x="${(cx - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${ht.toFixed(1)}" fill="${c >= o && !yel ? '#0b0b0b' : col}" stroke="${col}" stroke-width="1.4"/>`;
    let up = 0;
    for (const [q, m] of (x.sw || []).entries()) {
      const pm = m.kind === 'W' || m.kind === 'M', yy = y(m.p) + (pm ? (m.hi ? -1 : 1) * (16 + q * 5) : 0), cc = m.hi ? '#FF8A80' : '#00E676';
      if (m.hi) up = Math.max(up, pm ? 30 : 14);
      if (m.kind === '4H') svg += `<polygon points="${star(cx, yy, 10)}" fill="${cc}"/>`; // étoile dessinée : ne dépend d'aucune police
      else if (m.kind === 'D') svg += `<circle cx="${cx.toFixed(1)}" cy="${yy.toFixed(1)}" r="8" fill="${cc}" fill-opacity="0.9"/>`;
      else svg += `<circle cx="${cx.toFixed(1)}" cy="${yy.toFixed(1)}" r="9" fill="${m.kind === 'W' ? '#22c55e' : '#3b82f6'}" fill-opacity=".95"/><text x="${cx.toFixed(1)}" y="${(yy + 4).toFixed(1)}" text-anchor="middle" style="fill:#0b0b0b;font:700 11px DejaVu Sans,sans-serif">${m.kind}</text>`;
    }
    if (x.dn) svg += `<text x="${cx.toFixed(1)}" y="${Math.max(TOP - 4, y(h) - 8 - up).toFixed(1)}" text-anchor="middle" style="fill:${col};font:11px DejaVu Sans,Arial,sans-serif">${x.dn}</text>`;
    if (x.sl === null) svg += `<text x="${cx.toFixed(1)}" y="${(c > o ? y(l) + 18 : y(h) - 22 - up).toFixed(1)}" text-anchor="middle" style="fill:#d1d4dc;font:700 12px DejaVu Sans,Arial,sans-serif">wait ${c > o ? 'BUY' : 'SELL'}</text>`;
    else if (x.sl) {
      const yy = y(x.sl).toFixed(1), x2 = Math.min(W - AX - 2, cx + Math.max(step * 2.5, 50));
      slSvg += `<line x1="${(cx - bw / 2).toFixed(1)}" x2="${x2.toFixed(1)}" y1="${yy}" y2="${yy}" stroke="#ff5252" stroke-width="1.8" stroke-dasharray="5 3"/><text x="${x2.toFixed(1)}" y="${(y(x.sl) + (c > o ? 13 : -4)).toFixed(1)}" text-anchor="end" style="fill:#ff5252;font:700 12px DejaVu Sans,Arial,sans-serif">SL ${x.sl.toFixed(dec)}</text>`;
    }
  }
  svg += slSvg;
  for (const v of grid) if (!tags.some((a) => Math.abs(a.y - y(v)) < 14)) svg += `<text x="${W - AX + 6}" y="${(y(v) + 4).toFixed(1)}" style="fill:#787b86;font:11px DejaVu Sans,Arial,sans-serif">${v.toFixed(dec)}</text>`;
  tags.sort((a, b) => a.y - b.y);
  for (let i = 1; i < tags.length; i++) if (tags[i].y - tags[i - 1].y < 17) tags[i].y = tags[i - 1].y + 17; // pas de chevauchement
  for (const a of tags) svg += `<rect x="${W - AX + 1}" y="${(a.y - 8).toFixed(1)}" width="${AX - 2}" height="16" rx="3" fill="${a.c}" fill-opacity=".92"/><text x="${(W - AX / 2).toFixed(1)}" y="${(a.y + 4).toFixed(1)}" text-anchor="middle" style="fill:#0b0b0b;font:700 11px DejaVu Sans,Arial,sans-serif">${a.t}</text>`;
  for (let g = 0; g < SETS.length; g++) { // nom de chaque jeu en bas, sous ses bougies (au-dessus, il chevauchait les heures et les marques)
    const own = cs.filter((x) => x.g === g), v = own.filter((x) => x.c);
    if (!v.length) continue;
    const cx = LEFT + step * (own[0].pos + own[own.length - 1].pos) / 2;
    svg += `<text x="${cx.toFixed(1)}" y="${H - 12}" text-anchor="middle" style="fill:#d1d4dc;font:700 14px DejaVu Sans,Arial,sans-serif">${own[0].name}</text>`;
  }
  { // BIAS en haut à gauche (+ W1) : grandes pastilles pleines, bien visibles (demandé 2026-12-29) ; flèches dessinées (ne dépendent d'aucune police)
    const col = (v) => (v > 0 ? '#089981' : v < 0 ? '#f23645' : '#4a4e5a');
    let x = 62;
    svg += `<text x="10" y="73" style="fill:#ffffff;font:800 18px DejaVu Sans,Arial,sans-serif">BIAS</text>`;
    for (const [lab, k] of [['W1', 'w'], ['D1', 'd'], ['H4', 'h'], ['H1', 'u']]) {
      const v = S.bias ? S.bias[k] : 0, ax = x + 53, ay = 67;
      svg += `<rect x="${x}" y="50" width="70" height="34" rx="6" fill="${col(v)}"/><text x="${x + 8}" y="73" style="fill:#ffffff;font:800 18px DejaVu Sans,Arial,sans-serif">${lab}</text>`;
      svg += v > 0 ? `<polygon points="${ax - 9},${ay + 7} ${ax + 9},${ay + 7} ${ax},${ay - 9}" fill="#fff"/>` : v < 0 ? `<polygon points="${ax - 9},${ay - 7} ${ax + 9},${ay - 7} ${ax},${ay + 9}" fill="#fff"/>` : `<rect x="${ax - 8}" y="${ay - 2}" width="16" height="4" fill="#fff"/>`;
      x += 74;
    }
  }
  { // mention « Sweep » en haut à droite, comme sur le site : bleu = bas de D-1 balayé, rouge = haut ; heure (tranche POH) dessous ; bas tout à droite
    const sw = sweepOf(S['1D'], S.h1); let x = W - 10;
    for (const [t, col] of [[sw && sw.lo, '#4aa3ff'], [sw && sw.hi, '#ef5350']]) {
      if (!t) continue;
      svg += `<text x="${x}" y="56" text-anchor="end" style="fill:${col};font:700 17px DejaVu Sans,Arial,sans-serif">Sweep</text><text x="${x}" y="73" text-anchor="end" style="fill:${col};font:600 13px DejaVu Sans,Arial,sans-serif;opacity:.85">${t}</text>`;
      x -= 84;
    }
  }
  svg += `<text x="${W - 8}" y="30" text-anchor="end" style="fill:#4a4d56;font:10px DejaVu Sans,Arial,sans-serif">Ariinui Marché · données IC · heures UTC-10</text></svg>`;
  try { return new Resvg(svg, { fitTo: { mode: 'zoom', value: 2 }, font: { loadSystemFonts: true, defaultFontFamily: 'DejaVu Sans' } }) /* image x2 (1920 x 1080) : plus lisible, demandé 2026-12-02 */.render().asPng(); } catch { return null; }
}

// paire dont les jeux montrent le plus de bougies jaunes, boules et étoiles en ce moment (pour l'image de test)
export function richestPair(pairs) {
  let best = null, bs = -1;
  for (const p of pairs) { let r = null; try { r = renderSetsPng(p, '', { scoreOnly: true }); } catch { r = null; } if (!r) continue; const sc = (r.yellow ? 1 : 0) * 100 + (r.marks ? 1 : 0) * 100 + r.kinds * 20 + r.yellow + r.marks; if (sc > bs) { bs = sc; best = { pair: p, ...r }; } }
  return best;
}

if (process.argv[1] && process.argv[1].endsWith('render-sets.mjs') && process.argv[2]) { // essai : node scripts/render-sets.mjs EURUSD fichier.png
  const png = renderSetsPng(process.argv[2], 'essai');
  if (!png) { console.log('image impossible'); process.exit(1); }
  (await import('node:fs')).writeFileSync(process.argv[3] || `${process.argv[2]}.png`, png);
  console.log('image écrite', png.length, 'octets');
}
