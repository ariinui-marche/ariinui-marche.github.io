// Filtre « Sweep + plan 1 min » : node scripts/build-plan-filter.mjs  ->  <OUT>/plan-filter.json
// Une paire est retenue quand, dans la journée UTC-10 en cours, une boule / étoile de sweep SORTIE de la bande de Bollinger (SMA 20, 2 écarts-types, sans RSI)
// ou une bougie jaune (1h, 4h, 1D) a eu un plan Arii CDX SW de 1 min formé PENDANT la bougie du sweep ou APRÈS, dans le sens du retournement
// (sweep d'un bas = plan d'achat, sweep d'un haut = plan de vente). Calcul sur GitHub (aucun appel Vercel) avec le même moteur que le site (cdx-engine.js / cdx-plans.js).
// Variables : OUT (dossier des bougies, défaut 'out'), OUTFILE (fichier écrit), PAIRS (liste de paires séparées par des espaces, pour les essais).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const load = (file, name) => { const m = { exports: {} }; new Function('module', readFileSync(new URL('../' + file, import.meta.url), 'utf8'))(m); if (!m.exports[name]) throw new Error(file + ' : ' + name + ' absent'); return m.exports; };
const { sweepMarks, compute } = load('cdx-plans.js', 'sweepMarks');
const CDX = load('cdx-engine.js', 'brokerKeys');
globalThis.window = globalThis; globalThis.CDX = CDX; // le moteur de plans lit CDX sur l'objet global, comme dans le navigateur
const { brokerKeys } = CDX;

const ALL = 'EURUSD GBPUSD USDJPY AUDUSD USDCAD USDCHF NZDUSD XAUUSD BTCUSD ETHUSD EURJPY GBPJPY EURGBP EURAUD EURCAD EURCHF EURNZD GBPAUD GBPCAD GBPCHF GBPNZD AUDJPY CADJPY CHFJPY NZDJPY AUDCAD AUDCHF AUDNZD CADCHF NZDCAD NZDCHF US30 USTEC US500 DE40 UK100 JP225 XAGUSD XTIUSD XBRUSD SOLUSD XRPUSD'.split(' ');
const PAIRS = process.env.PAIRS ? process.env.PAIRS.split(' ') : ALL;
const OUT = process.env.OUT || 'out', OUTFILE = process.env.OUTFILE || `${OUT}/plan-filter.json`; // OUTFILE : fichier écrit (le workflow le publie sur sa propre branche, jamais sur candle-data)
const SEC = { 60: 3600, 240: 14400, '1D': 86400 };
const now = Math.floor(Date.now() / 1000);
const dayStart = Math.floor((now - 36000) / 86400) * 86400 + 36000; // minuit UTC-10 : début de la journée en cours
const weekKey = (t) => Math.floor((Math.floor((t + 7200) / 86400) + 3) / 7);
const monthKey = (t) => { const d = new Date((t + 7200) * 1000); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };

function bbAt(bars, i) { // SMA 20, 2 écarts-types (population), comme candleBbAt de script.js
  if (i < 19) return null;
  let sum = 0, v = 0;
  for (let q = i - 19; q <= i; q++) sum += bars[q][4];
  const m = sum / 20;
  for (let q = i - 19; q <= i; q++) v += (bars[q][4] - m) ** 2;
  const dev = 2 * Math.sqrt(v / 20);
  return { u: m + dev, l: m - dev };
}
const barAt = (bars, t) => { let a = 0, b = bars.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (bars[m][0] <= t) a = m; else b = m - 1; } return a; };
const periodMarks = (bars, key) => { const k0 = key(bars[0][0]), f = bars.find((b) => key(b[0]) >= k0 + 2); return f ? sweepMarks(bars, 0, f[0], key, false) : []; };
const read = (file) => JSON.parse(readFileSync(file, 'utf8')).bars;
const yellow = (p, b) => { // même règle que candleYellowLevel (script.js) et f_checkSweep (DTFX.txt)
  if (p[4] > p[1] && b[4] > b[1] && b[3] < p[3] && b[4] > p[1]) return { hi: false };
  if (p[4] < p[1] && b[4] < b[1] && b[2] > p[2] && b[4] < p[1]) return { hi: true };
  return null;
};
// complète le fichier daily (mis à jour toutes les 4 h) avec les barres 1h, comme build-bb.mjs
function completeDaily(daily, h1) {
  const last = daily[daily.length - 1], day = brokerKeys.d1, lastK = day(last[0]), out = daily.slice();
  for (const b of h1) {
    const k = day(b[0]);
    if (b[0] < last[0] || k < lastK) continue;
    const g = out[out.length - 1];
    if (day(g[0]) === k) out[out.length - 1] = [g[0], g[1], Math.max(g[2], b[2]), Math.min(g[3], b[3]), b[4]];
    else out.push([b[0], b[1], b[2], b[3], b[4]]);
  }
  return out;
}

const signals = [], fails = [];
let withPlans = 0;
for (const pair of PAIRS) {
  try {
    const h1 = read(`${OUT}/60/${pair}.json`), h4 = read(`${OUT}/240/${pair}.json`), m5 = read(`${OUT}/5/${pair}.json`), m1 = read(`${OUT}/1/${pair}.json`);
    const dFile = `data/candles/1D/${pair}.json`;
    const daily = existsSync(dFile) ? completeDaily(read(dFile), h1) : null;
    // plans 1 min : mêmes barres et même fenêtre que le site (30 000 dernières barres)
    const plans = compute(m1.slice(-30000), null, '1').plans || [];
    if (plans.length) withPlans++;
    // sweeps : boules daily, étoiles 4H, weekly, monthly (mêmes règles que le graphique), puis bougies jaunes
    const stars = (b, f) => [...sweepMarks(b, 0, f, brokerKeys.h4, false).map((m) => ({ ...m, k: '4H' })), ...sweepMarks(b, 0, f, brokerKeys.d1, false).map((m) => ({ ...m, k: 'D' }))];
    const from = h1[0][0] + 2 * 86400;
    const periods = [...periodMarks(h1, weekKey).map((m) => ({ ...m, k: 'W' })), ...periodMarks(h1, monthKey).map((m) => ({ ...m, k: 'M' }))];
    const sets = [['60', h1, [...stars(m5, m5[0][0] + 2 * 86400), ...periods]], ['240', h4, [...stars(h1, from), ...periods]]];
    if (daily) sets.push(['1D', daily, [...sweepMarks(daily, 0, daily[2][0], (t) => t, false).map((m) => ({ ...m, k: 'D' })), ...periodMarks(daily, (t) => weekKey(t + 7200)).map((m) => ({ ...m, k: 'W' })), ...periodMarks(daily, (t) => monthKey(t + 7200)).map((m) => ({ ...m, k: 'M' }))]]);
    const found = new Set();
    const push = (tf, kind, hi, t, price) => { // premier plan formé à partir de la bougie du sweep, dans le sens du retournement
      const p = plans.filter((x) => x.t0 >= t && x.t0 >= dayStart && x.lg === !hi).sort((a, b) => a.t0 - b.t0)[0];
      if (!p) return;
      const key = `${tf}|${kind}|${hi}|${t}`;
      if (found.has(key)) return;
      found.add(key);
      signals.push({ pair, tf, kind, hi, t, price, plan: { t0: p.t0, ts: p.ts, lg: p.lg, e: p.e, s: p.s, kind: p.kind } });
    };
    for (const [tf, bars, marks] of sets) {
      const sec = SEC[tf];
      for (const m of marks) {
        const i = barAt(bars, m.t);
        if (bars[i][0] + sec <= dayStart || bars[i][0] > now || m.t >= bars[i][0] + sec) continue; // la bougie doit chevaucher la journée en cours
        const bb = bbAt(bars, i);
        if (bb && (m.hi ? m.p > bb.u : m.p < bb.l)) push(tf, m.k, m.hi, bars[i][0], m.p);
      }
      for (let i = 1; i < bars.length; i++) { // bougies jaunes clôturées dans la journée en cours
        const b = bars[i];
        if (b[0] + sec > now || b[0] + sec <= dayStart) continue;
        const y = yellow(bars[i - 1], b);
        if (y) push(tf, 'Y', y.hi, b[0], y.hi ? b[2] : b[3]);
      }
    }
  } catch (e) { fails.push(`${pair} : ${e.message}`); }
}
if (fails.length) console.error('ECHECS', fails.join(' | '));
console.log(`paires ${PAIRS.length} | avec plans ${withPlans} | signaux ${signals.length}`, signals.map((s) => `${s.pair} ${s.tf} ${s.kind} ${s.hi ? 'haut' : 'bas'}`).join(', '));
if (fails.length === PAIRS.length) process.exitCode = 1;
else writeFileSync(OUTFILE, JSON.stringify({ updated: new Date().toISOString(), dayStart, signals }));
