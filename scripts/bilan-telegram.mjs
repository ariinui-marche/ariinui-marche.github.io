// Bilan des alertes Telegram (2026-12-29) : node scripts/bilan-telegram.mjs [--now]
// Chaque jour à 12:00 à Tahiti (22:00 UTC) : journée écoulée de 12:00 à 12:00 ; --now : journée en cours.
// Entrée = clôture de la bougie jaune, 1R = distance entrée -> SL, vérifié sur les bougies 1 min (Deriv). SL et 1R dans la même minute : SL. Spread non compté.
// Lit et complète out/bilan.json (écrit par notify-telegram.mjs). Aucun appel Vercel.
// Variables : OUT (défaut 'out'), TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, DRY=1 (affiche sans envoyer ni écrire).
import { readFileSync, writeFileSync } from 'node:fs';
await import('../yellow-sl.js');
const { m1Deriv } = await import('./m1-deriv.mjs');
const renderSetsPng = await import('./render-sets.mjs').then((m) => m.renderSetsPng).catch(() => null);

const OUT = process.env.OUT || 'out', TOKEN = process.env.TELEGRAM_BOT_TOKEN, CHAT = process.env.TELEGRAM_CHAT_ID, DRY = process.env.DRY === '1';
const now = Math.floor(Date.now() / 1000), DAY = 86400;
const rd = (f) => { try { return JSON.parse(readFileSync(`${OUT}/${f}`, 'utf8')); } catch { return null; } };
const last = now - ((((now - 22 * 3600) % DAY) + DAY) % DAY); // dernier 22:00 UTC = 12:00 à Tahiti
const [from, to] = process.argv.includes('--now') ? [last, now] : [last - DAY, last];
let week = from; while (new Date(week * 1000).getUTCDay() !== 0) week -= DAY; // semaine : depuis dimanche 12:00 à Tahiti (ouverture de lundi)
const TF = { 15: '15m', 30: '30m', 60: '1h', 240: '4h', '1D': 'D' };
const tahiti = (t) => new Date((t - 36000) * 1000).toISOString();
const dm = (t) => tahiti(t).slice(8, 10) + '/' + tahiti(t).slice(5, 7);

const old = rd('bilan.json'), rows = old && Array.isArray(old.rows) ? old.rows : [];

async function bars(pair, a, b) { // 1 min de a à b, par tranches de 5000 ; secours : fichier 1 min IC
  const out = [];
  for (let s = a; s < b; s += 5000 * 60) {
    const e = Math.min(b, s + 5000 * 60);
    for (const x of await m1Deriv(pair, s, e)) if (x[0] >= s && x[0] < e) out.push(x);
  }
  if (out.length) return out;
  const f = rd(`1/${pair}.json`);
  return f && f.bars ? f.bars.filter((x) => x[0] >= a && x[0] < b) : [];
}

// alertes parties avant la mise en place du journal : SL recalculé avec la même règle
async function rattrapage() {
  const st = rd('alerts-state.json');
  if (!renderSetsPng || !st || !st.sent) return;
  for (const [k, sent] of Object.entries(st.sent)) {
    const [kind, pair, tf, t] = k.split('|');
    if (kind !== 'Y' || sent < week || rows.some((r) => r.k === k)) continue;
    try {
      const y = (renderSetsPng(pair, '', { tfs: [tf], listYellows: true }) || []).find((v) => String(v.tf) === tf && String(v.t) === t);
      if (!y) continue;
      const m = await m1Deriv(pair, y.t - 14400, y.t + y.sec);
      if (!globalThis.YSL.covers(m, y.t, y.sec)) continue;
      rows.push({ k, pair, tf, t0: y.t + y.sec, sent, bull: y.bull, e: y.close, sl: globalThis.YSL.pad(globalThis.YSL.find(m, y.t, y.sec, y.bull), pair, y.bull), redo: true });
    } catch (e) { console.log(pair, ': rattrapage impossible', e.message); }
  }
}

async function note(r) { // met à jour max (en R) et stop (SL touché)
  if (r.sl === null || r.stop) return;
  const risk = r.bull ? r.e - r.sl : r.sl - r.e;
  if (!(risk > 0)) { r.sl = null; return; }
  const m = await bars(r.pair, r.t0, now);
  if (!m.length) return;
  r.seen = true;
  let max = r.max || 0;
  for (const x of m) {
    if (r.bull ? x[3] <= r.sl : x[2] >= r.sl) { r.stop = x[0]; break; }
    max = Math.max(max, (r.bull ? x[2] - r.e : r.e - x[3]) / risk);
  }
  r.max = max;
}

const R = (v) => (Math.floor(v * 10 + 1e-7) / 10).toFixed(1) + 'R';
const etat = (r) => (r.max >= 1 ? `✅ 1R (max ${R(r.max)}${r.stop ? ', puis SL' : ''})` : r.stop ? `❌ SL (max ${R(r.max || 0)})` : r.seen ? `⏳ en cours (max ${R(r.max || 0)})` : '❔ prix indisponibles');
function total(list) {
  const v = list.filter((r) => r.sl !== null), w = v.filter((r) => r.max >= 1).length, l = v.filter((r) => !(r.max >= 1) && r.stop).length;
  return `✅ 1R : ${w} · ❌ SL : ${l} · ⏳ autres : ${v.length - w - l}` + (w + l ? ` · réussite ${Math.round((100 * w) / (w + l))} %` : '')
    + `\n2R : ${v.filter((r) => r.max >= 2).length} · 3R : ${v.filter((r) => r.max >= 3).length} · sans SL (wait) : ${list.length - v.length}`;
}

await rattrapage();
const inWeek = rows.filter((r) => r.sent >= week && r.sent < to).sort((a, b) => a.sent - b.sent);
for (const r of inWeek) await note(r);
const day = inWeek.filter((r) => r.sent >= from);
const lines = day.filter((r) => r.sl !== null).map((r) => `${tahiti(r.sent).slice(11, 16)} ${r.pair} ${TF[r.tf] || r.tf} ${r.bull ? 'BUY' : 'SELL'} · ${etat(r)}${r.redo ? ' *' : ''}`);
const text = [
  `📊 Bilan ${process.argv.includes('--now') ? 'en cours' : 'du jour'} · ${dm(from)} 12:00 → ${dm(to)} ${tahiti(to).slice(11, 16)}`,
  '',
  ...(lines.length ? lines : ['Aucune alerte avec SL.']),
  '',
  'Jour', total(day),
  '',
  `Semaine (depuis le ${dm(week)})`, total(inWeek),
  ...(day.some((r) => r.redo) ? ['', '* SL recalculé après coup'] : []),
].join('\n');

if (DRY) { console.log(text); process.exit(0); }
if (!TOKEN || !CHAT) { console.log('secrets Telegram absents'); process.exit(1); }
const parts = [''];
for (const line of text.split('\n')) { if (parts[parts.length - 1].length + line.length > 3900) parts.push(''); parts[parts.length - 1] += line + '\n'; }
for (const p of parts) {
  const res = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: CHAT, text: p.trim() }), signal: AbortSignal.timeout(15000) });
  if (!res.ok) { console.log('Telegram a refusé le bilan, statut', res.status); process.exit(1); }
}
writeFileSync(`${OUT}/bilan.json`, JSON.stringify({ rows }));
console.log(`bilan envoyé : ${day.length} alerte(s) sur la journée, ${inWeek.length} sur la semaine`);
process.exit(0);
