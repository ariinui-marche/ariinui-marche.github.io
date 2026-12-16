// Plans Arii CDX SW 1 min XAUUSD sur tout l'historique (archive MT5 + bougies récentes), même moteur que le site. 0 Vercel.
// Usage : DATA=<dossier de la branche candle-data> OUT=<dossier de sortie> node scripts/build-plans.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import vm from 'node:vm';

const DATA = process.env.DATA || 'data-branch', OUT = process.env.OUT || 'out';
const ctx = { console }; ctx.self = ctx.window = ctx; vm.createContext(ctx);
for (const f of ['cdx-engine.js', 'cdx-plans.js', 'g2s.js']) vm.runInContext(readFileSync(new URL('../' + f, import.meta.url), 'utf8'), ctx, { filename: f });

const d = JSON.parse(gunzipSync(readFileSync(`${DATA}/deep/XAUUSD_1.cd.gz`)));
const recent = JSON.parse(readFileSync(`${DATA}/1/XAUUSD.json`, 'utf8')).bars;
const deep = [];
for (let i = 0, pt = 0, pc = 0; i < d.n; i++) { // même décodage que candleDeepLoad (script.js), décalage d'une minute compris
  const t = i ? pt + d.t[i] * 60 : d.t[0], o = pc + d.o[i], c = o + d.c[i], hi = Math.max(o, c) + d.h[i], lo = Math.min(o, c) - d.l[i];
  if (t - 60 < recent[0][0]) deep.push([t - 60, o / d.p, hi / d.p, lo / d.p, c / d.p]);
  pt = t; pc = c;
}
const bars = deep.concat(recent);
const res = ctx.CDXP.compute(bars, null, '1', { digits: 2, bbMult: 2 }); // options du direct (charts-deriv.js), sans la fenêtre de 4 jours
const last = bars[bars.length - 1][0];
const plans = res.plans.filter((p) => p.vis);
if (plans.length < 100) throw new Error('trop peu de plans : ' + plans.length);
let alt = null; try { alt = JSON.parse(readFileSync(`${DATA}/1D/XAGUSD.json`, 'utf8')).bars; } catch (e) { /* argent absent : SMT neutre */ }
const g2s = ctx.G2S.compute(bars, alt);
console.log(`G2S : ${g2s.length} plans`);
mkdirSync(`${OUT}/plans`, { recursive: true });
writeFileSync(`${OUT}/plans/XAUUSD_1.json`, JSON.stringify({ pair: 'XAUUSD', tf: 1, until: last, plans, g2s }));
console.log(`${bars.length} barres -> ${plans.length} plans (${new Date(plans[0].t0 * 1000).toISOString()} -> ${new Date(plans[plans.length - 1].t0 * 1000).toISOString()})`);
