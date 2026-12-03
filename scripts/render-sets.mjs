// Image des jeux de bougies (30m, 1h, 4h, D) d'une paire, pour les alertes Telegram : renderSetsPng(pair) -> Buffer PNG, ou null.
// Dessin refait d'après le site (candleSetsOf / candleSetSweeps / candleSvg de script.js) : 5 bougies par jeu, mêmes couleurs, bougies jaunes,
// boules D / étoiles 4H / W / M seulement si l'extrême balayé sort de la bande de Bollinger (SMA 20, 2 sd) de la bougie du jeu, heure UTC-10 des bougies de sweep.
// Données : fichiers IC du workflow (OUT/5, OUT/60, OUT/240, data/candles/1D), comme les alertes. Aucun appel Vercel.
// Approché : le site affiche le direct Deriv / Binance quand il est disponible, l'image utilise IC.
import { readFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const load = (file, name) => { const m = { exports: {} }; new Function('module', readFileSync(new URL('../' + file, import.meta.url), 'utf8'))(m); if (!m.exports[name]) throw new Error(file + ' : ' + name + ' absent'); return m.exports; };
const { sweepMarks: SM } = load('cdx-plans.js', 'sweepMarks');
const { brokerKeys: K } = load('cdx-engine.js', 'brokerKeys');

const OUT = process.env.OUT || 'out', N = 5, GAP = 2;
const SETS = [['30', '30m', 1800], ['60', '1h', 3600], ['240', '4h', 14400], ['1D', 'D', 86400]];
const UP = '#00a3e0', DN = '#ffffff', YEL = '#ffe500', YEL_LINE = '#b22833';
const DAYFR = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
const weekKey = (t) => Math.floor((Math.floor((t + 7200) / 86400) + 3) / 7);
const monthKey = (t) => { const d = new Date((t + 7200) * 1000); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
const read = (f) => JSON.parse(readFileSync(f, 'utf8')).bars;

function yellowLevel(prev, b, prev2) { // = candleYellowLevel (script.js)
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
function setSweeps(tf, sec, bars, h1) { // = candleSetSweeps
  if (!bars || bars.length < 22) return {};
  const sm = (b, key) => SM(b, 0, b[0][0] + 2 * 86400, key, false);
  const per = (b, key) => { const k0 = key(b[0][0]), f = b.find((x) => key(x[0]) >= k0 + 2); return f ? SM(b, 0, f[0], key, false) : []; };
  const src = tf === '240' ? h1 : bars, marks = [];
  const add = (list, kind) => { for (const m of list || []) marks.push({ t: m.t, p: m.p, hi: m.hi, kind }); };
  try {
    if (tf === '1D') { add(SM(bars, 0, bars[2][0], (t) => t, false), 'D'); add(per(bars, (t) => weekKey(t + 7200)), 'W'); add(per(bars, (t) => monthKey(t + 7200)), 'M'); }
    else { add(sm(src, K.d1), 'D'); add(sm(src, K.h4), '4H'); if (tf === '60' || tf === '240') { add(per(src, weekKey), 'W'); add(per(src, monthKey), 'M'); } }
  } catch { return {}; }
  const by = {};
  for (const m of marks) {
    let a = 0, b = bars.length - 1; while (a < b) { const q = (a + b + 1) >> 1; if (bars[q][0] <= m.t) a = q; else b = q - 1; }
    if (m.t >= bars[a][0] + sec) continue;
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
  const off = h1[h1.length - 1][0] % 1800, a30 = agg(m5.slice(-(N + 25) * 6 - 6), 1800, off);
  if (a30.length && a30[0].first - a30[0].bar[0] > 360) a30.shift(); // 1er groupe tronqué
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
  return { '30': a30.map((g) => g.bar), '60': withM5(h1.slice(-80), 3600), '240': withM5(h4.slice(-80), 14400), '1D': d1, h1, bias, fib, levels };
}
const star = (cx, cy, r) => Array.from({ length: 10 }, (_, k) => { const a = -Math.PI / 2 + k * Math.PI / 5, q = k % 2 ? r * 0.42 : r; return (cx + q * Math.cos(a)).toFixed(1) + ',' + (cy + q * Math.sin(a)).toFixed(1); }).join(' ');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const hh = (t) => String(new Date((t - 36000) * 1000).getUTCHours()).padStart(2, '0');

export function renderSetsPng(pair, title = '', opts = {}) {
  let S;
  try { S = seriesOf(pair); } catch { return null; }
  if (opts.biasOnly) return S.bias; // essai : BIAS seul (comparaison avec le site)
  const now = Date.now() / 1000, cs = [];
  let pos = 1;
  SETS.forEach(([tf, name, sec], g) => {
    const bars = S[tf] || [], sw = setSweeps(tf, sec, bars, S.h1);
    for (let j = 0; j < N; j++) {
      const i = bars.length - N + j, b = i >= 0 ? bars[i] : null;
      const yl = b && b[0] + sec <= now ? yellowLevel(bars[i - 1], b, bars[i - 2]) : null, marks = b ? sw[b[0]] || null : null;
      let dn = '';
      if (b && tf === '1D') dn = DAYFR[new Date((b[0] + 7200) * 1000).getUTCDay()];
      if (b && tf === '60' && [12, 14, 17, 22, 2, 7].includes(+hh(b[0]))) dn = hh(b[0]) + 'h';
      if (b && tf !== '1D' && (marks || yl !== null)) dn = tf === '30' ? hh(b[0]) + 'h' + String(Math.floor(new Date((b[0] - 36000) * 1000).getUTCMinutes() / 30) * 30).padStart(2, '0') : hh(b[0]) + 'h';
      cs.push({ g, name, tf, pos: pos + 0.5, first: j === 0, c: b ? b.slice(1, 5) : null, yl, sw: marks, dn });
      pos += 1;
    }
    pos += GAP;
  });
  const vals = cs.filter((x) => x.c);
  if (!vals.length) return null;
  if (opts.scoreOnly) return { yellow: cs.filter((x) => x.yl !== null).length, marks: cs.reduce((a, x) => a + (x.sw ? x.sw.length : 0), 0), kinds: new Set(cs.flatMap((x) => (x.sw || []).map((m) => m.kind))).size }; // essai : ce que l'image montrerait
  const W = 540, H = 960, TOP = 90, BOT = 40, LEFT = 8, AX = 58, /* format 9:16 debout (demandé 2026-12-02), exporté x2 = 1080 x 1920 */ units = pos - GAP + 1;
  let hi = Math.max(...vals.map((x) => x.c[1])), lo = Math.min(...vals.map((x) => x.c[2]));
  const pad = (hi - lo) * 0.08 || hi * 0.001; hi += pad; lo -= pad;
  const y = (v) => TOP + (1 - (v - lo) / (hi - lo)) * (H - TOP - BOT), step = (W - AX - LEFT) / units, bw = step * 0.74;
  const dec = hi >= 1000 ? 2 : hi >= 10 ? 3 : 5;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#0b0b0b"/>`;
  svg += `<text x="14" y="30" style="fill:#d1d4dc;font:700 20px DejaVu Sans,Arial,sans-serif">${esc(pair)}</text>`;
  if (title) svg += `<text x="14" y="52" style="fill:#9598a1;font:13px DejaVu Sans,Arial,sans-serif">${esc(title.length > 70 ? title.slice(0, 68) + '…' : title)}</text>`;
  const raw = (hi - lo) / 6, p10 = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 2.5, 5, 10].map((k) => k * p10).find((k) => k >= raw) || raw;
  const grid = []; // prix de l'échelle : écrits à la fin, sauf s'ils touchent une étiquette Fibo / PDH... (2026-12-02)
  for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) { svg += `<line x1="${LEFT}" x2="${W - AX}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="#1c1f26"/>`; grid.push(v); }
  const tags = []; // étiquettes de l'échelle de prix (Fibo, PDH/PDL, PWH/PWL, PMH/PML) : dessinées à la fin, écartées si elles se chevauchent (la ligne reste à sa place)
  if (S.fib) { // Fibo sur toute la largeur des 4 jeux, sous les bougies ; niveau ou zone hors de l'échelle : non affiché (échelle inchangée, comme le site)
    const FB = { up: '#3b82f6', dn: '#ef4444', x: '#9ca3af' }, yT = TOP, yB = H - BOT, X0 = LEFT, X1 = W - AX;
    for (const z of S.fib.bands) {
      const a = Math.max(yT, y(z.zh)), b = Math.min(yB, y(z.zl));
      if (b > a) svg += `<rect x="${X0}" y="${a.toFixed(1)}" width="${X1 - X0}" height="${(b - a).toFixed(1)}" fill="${FB[z.col]}" fill-opacity="0.5"/>`;
    }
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
  }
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
  { // BIAS en haut à gauche, comme sur le site (+ W1) ; flèches dessinées (ne dépendent d'aucune police)
    const col = (v) => (v > 0 ? '#089981' : v < 0 ? '#f23645' : '#787b86'), Y = 76;
    let x = 14;
    svg += `<text x="${x}" y="${Y}" style="fill:#d1d4dc;font:700 15px DejaVu Sans,Arial,sans-serif">BIAS</text>`; x += 52;
    for (const [lab, k] of [['W1', 'w'], ['D1', 'd'], ['H4', 'h'], ['H1', 'u']]) {
      const v = S.bias ? S.bias[k] : 0, c = col(v);
      svg += `<text x="${x}" y="${Y}" style="fill:${c};font:700 15px DejaVu Sans,Arial,sans-serif">${lab}</text>`;
      const ax = x + 31, ay = Y - 5;
      svg += v > 0 ? `<polygon points="${ax - 6},${ay + 5} ${ax + 6},${ay + 5} ${ax},${ay - 6}" fill="${c}"/>` : v < 0 ? `<polygon points="${ax - 6},${ay - 5} ${ax + 6},${ay - 5} ${ax},${ay + 6}" fill="${c}"/>` : `<rect x="${ax - 6}" y="${ay - 1}" width="12" height="2.5" fill="${c}"/>`;
      x += 54;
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
