// Filtre « Bollinger » : node scripts/build-bb.mjs  ->  <OUT>/bb.json
// Boules et étoiles de sweep de la journée en cours dont la mèche porteuse dépasse la bande de Bollinger (SMA 20, 2 écarts-types) en 1h / 4h / daily.
// ET dont le RSI 14 de la même bougie est aligné : sweep d'un bas = RSI sous 30 (zone rouge), sweep d'un haut = RSI au-dessus de 70 (zone verte).
// 1h et 4h : étoiles 4H + boules daily, weekly, monthly ; daily : boules daily, weekly, monthly. Aucun appel Vercel : lit les fichiers de bougies déjà produits.
// Mêmes règles que script.js (sweepMarks de cdx-plans.js, candlePeriodSweeps, candleDailySweeps, candleBbAt).
import { readFileSync, writeFileSync } from 'node:fs';

const load = (file, name) => { const m = { exports: {} }; new Function('module', readFileSync(new URL('../' + file, import.meta.url), 'utf8'))(m); if (!m.exports[name]) throw new Error(file + ' : ' + name + ' absent'); return m.exports; };
const { sweepMarks } = load('cdx-plans.js', 'sweepMarks');
const { brokerKeys } = load('cdx-engine.js', 'brokerKeys');

const PAIRS = 'EURUSD GBPUSD USDJPY AUDUSD USDCAD USDCHF NZDUSD XAUUSD BTCUSD ETHUSD EURJPY GBPJPY EURGBP EURAUD EURCAD EURCHF EURNZD GBPAUD GBPCAD GBPCHF GBPNZD AUDJPY CADJPY CHFJPY NZDJPY AUDCAD AUDCHF AUDNZD CADCHF NZDCAD NZDCHF US30 USTEC US500 DE40 UK100 JP225 XAGUSD XTIUSD XBRUSD SOLUSD XRPUSD'.split(' ');
const OUT = process.env.OUT || 'out';
const dayKey = (t) => Math.floor((t + 7200) / 86400); // journée de trading UTC+2, comme le reste du site
const weekKey = (t) => Math.floor((dayKey(t) + 3) / 7);
const monthKey = (t) => { const d = new Date((t + 7200) * 1000); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };

function bbAt(bars, i) {
  if (i < 19) return null;
  let sum = 0, v = 0;
  for (let q = i - 19; q <= i; q++) sum += bars[q][4];
  const m = sum / 20;
  for (let q = i - 19; q <= i; q++) v += (bars[q][4] - m) ** 2;
  const dev = 2 * Math.sqrt(v / 20);
  return { u: m + dev, l: m - dev };
}
// RSI 14 (même calcul que candleRsiCalc de script.js, comme ta.rsi) : NaN tant qu'il n'y a pas assez de barres
function rsiSeries(bars) {
  const L = 14, r = new Float64Array(bars.length).fill(NaN);
  let up = 0, dn = 0;
  for (let i = 1; i < bars.length; i++) {
    const d = bars[i][4] - bars[i - 1][4], g = Math.max(d, 0), p = Math.max(-d, 0);
    if (i <= L) { up += g / L; dn += p / L; if (i < L) continue; } else { up = (up * (L - 1) + g) / L; dn = (dn * (L - 1) + p) / L; }
    r[i] = dn === 0 ? 100 : up === 0 ? 0 : 100 - 100 / (1 + up / dn);
  }
  return r;
}
const barAt = (bars, t) => { let a = 0, b = bars.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (bars[m][0] <= t) a = m; else b = m - 1; } return a; };
// weekly / monthly : les 2 premières périodes du fichier sont écartées
const periodMarks = (bars, key) => { const k0 = key(bars[0][0]), f = bars.find((b) => key(b[0]) >= k0 + 2); return f ? sweepMarks(bars, 0, f[0], key, false) : []; };

// complète le fichier daily (mis à jour toutes les 4 h) avec les barres 1h : même principe que candleDtfxMerge
function completeDaily(daily, h1) {
  const last = daily[daily.length - 1], day = brokerKeys.d1, lastK = day(last[0]); // journée du courtier (UTC+2 / +3 l'été)
  const out = daily.slice();
  for (const b of h1) {
    const k = day(b[0]);
    if (b[0] < last[0] || k < lastK) continue;
    const g = out[out.length - 1];
    if (day(g[0]) === k) out[out.length - 1] = [g[0], g[1], Math.max(g[2], b[2]), Math.min(g[3], b[3]), b[4]];
    else out.push([b[0], b[1], b[2], b[3], b[4]]);
  }
  return out;
}

const read = (file) => JSON.parse(readFileSync(file, 'utf8')).bars;
const signals = [], band = [], fails = [];
const SECS = { '60': 3600, '240': 14400, '1D': 86400 }, nowS = Math.floor(Date.now() / 1000), dayStart = Math.floor((nowS - 36000) / 86400) * 86400 + 36000; // dayStart = minuit UTC-10 (journée en cours), pour la liste « band » (hors bande SANS RSI)
for (const pair of PAIRS) {
  try {
    const h1 = read(`${OUT}/60/${pair}.json`), h4 = read(`${OUT}/240/${pair}.json`), daily = completeDaily(read(`data/candles/1D/${pair}.json`), h1);
    const today = dayKey(h1[h1.length - 1][0]); // journée de la dernière barre reçue (le week-end : le vendredi)
    const from = h1[0][0] + 2 * 86400;
    // comme le graphique : en 1h, étoiles 4H et boules daily calculées sur les 5 min ; en 4h, sur les 1h ; weekly / monthly toujours sur les 1h
    const stars = (b, f) => [...sweepMarks(b, 0, f, brokerKeys.h4, false).map((m) => ({ ...m, k: '4H' })), ...sweepMarks(b, 0, f, brokerKeys.d1, false).map((m) => ({ ...m, k: 'D' }))];
    const periods = [...periodMarks(h1, weekKey).map((m) => ({ ...m, k: 'W' })), ...periodMarks(h1, monthKey).map((m) => ({ ...m, k: 'M' }))];
    const m5 = read(`${OUT}/5/${pair}.json`);
    const intra1 = [...stars(m5, m5[0][0] + 2 * 86400), ...periods], intra4 = [...stars(h1, from), ...periods];
    const onDaily = [
      ...sweepMarks(daily, 0, daily[2][0], (t) => t, false).map((m) => ({ ...m, k: 'D' })),
      ...periodMarks(daily, (t) => weekKey(t + 7200)).map((m) => ({ ...m, k: 'W' })),
      ...periodMarks(daily, (t) => monthKey(t + 7200)).map((m) => ({ ...m, k: 'M' })),
    ];
    // « at » = heure à laquelle le haut / bas balayé a été atteint (5 min, sinon 1h) : sert à l'affichage et au tri ; indispensable en daily, où t n'est que l'ouverture de la bougie
    const reached = (m, span) => { const f = (b) => b[0] >= m.t && b[0] < m.t + span && (m.hi ? b[2] >= m.p - m.p * 1e-9 : b[3] <= m.p + m.p * 1e-9), x = m5.find(f), y = h1.find(f); return y && (!x || x[0] >= y[0] + 3600) ? y[0] : x ? x[0] : m.t; };
    for (const [tf, bars, marks] of [['60', h1, intra1], ['240', h4, intra4], ['1D', daily, onDaily]]) {
      const rsi = rsiSeries(bars);
      for (const m of marks) {
        { // liste « band » : boule / étoile dont la mèche sort de la bande, sans condition de RSI, sur une bougie de la journée UTC-10 en cours
          const j = barAt(bars, m.t), sec = SECS[tf];
          if (m.k !== 'W' && m.k !== 'M' && bars[j][0] <= nowS && m.t < bars[j][0] + sec) { const b2 = bbAt(bars, j), at = reached(m, tf === '1D' ? 86400 : 3600); if (at >= dayStart && b2 && (m.hi ? m.p > b2.u : m.p < b2.l)) band.push({ pair, tf, kind: m.k, t: bars[j][0], at, hi: m.hi, price: m.p }); } // « at » = heure où le haut / bas balayé a été atteint : le sweep doit dater de la journée en cours
        }
        if ((tf === '1D' ? Math.floor((m.t + 14400) / 86400) : dayKey(m.t)) !== today) continue;
        const i = barAt(bars, m.t), bb = bbAt(bars, i), v = rsi[i]; // bande et RSI lus sur la bougie qui porte la boule / l'étoile
        if (bb && (m.hi ? m.p > bb.u && v > 70 : m.p < bb.l && v < 30)) signals.push({ rsi: Math.round(v * 100) / 100, pair, tf, kind: m.k, t: m.t, at: reached(m, tf === '1D' ? 86400 : 3600), hi: m.hi, price: m.p, band: m.hi ? bb.u : bb.l, day: today });
      }
    }
  } catch (e) { fails.push(`${pair} : ${e.message}`); }
}
if (fails.length) console.error('ECHECS', fails.join(' | '));
console.log(`signaux Bollinger : ${signals.length}`, signals.map((s) => `${s.pair} ${s.tf} ${s.kind} ${s.hi ? 'haut' : 'bas'}`).join(', '));
if (fails.length === PAIRS.length) process.exitCode = 1;
else writeFileSync(`${OUT}/bb.json`, JSON.stringify({ updated: new Date().toISOString(), signals, band }));
