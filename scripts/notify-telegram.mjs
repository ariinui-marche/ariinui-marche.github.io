// Alertes Telegram : node scripts/notify-telegram.mjs   (étape du workflow horaire, après build-sweeps)
// Envoie UN message par paire pour chaque NOUVELLE bougie « Yellow » (sweeps.json / day), seulement sur le forex (28 paires), BTCUSD et XAUUSD (filtres BB et BB+RSI retirés le 2026-12-15 : mesurés non rentables).
// Dédoublonnage : out/alerts-state.json (clé -> première détection), publié avec les autres fichiers de la branche candle-data.
// Premier passage (aucun état) : mémorise tout SANS rien envoyer (sinon une trentaine de messages d'un coup).
// Sans effet de bord sur le site : n'écrit que alerts-state.json et now.json (module NOW), ne bloque jamais la publication (étape non bloquante), aucun appel Vercel.
// Variables : OUT (défaut 'out'), TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID (secrets du dépôt), DRY=1 (affiche sans envoyer ni écrire l'état « envoyé »).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
// image des jeux de bougies (30m / 1h / 4h / D) jointe à chaque alerte (2026-12-02) ; si le module ou l'image manque : texte seul, comme avant
const renderSetsPng = await import('./render-sets.mjs').then((m) => m.renderSetsPng).catch((e) => { console.log('images désactivées :', e.message); return null; });

// SL des bougies jaunes de l'image (règle yellow-sl.js, 1 min Deriv) ; en cas de panne : image sans SL
await import('../yellow-sl.js');
const { m1Deriv } = await import('./m1-deriv.mjs');
// 2e image : le graphique 1 min du vrai site (demandé 2026-12-22) ; en cas de panne : l'alerte part avec la seule image des jeux
const { shot1m, closeShot } = await import('./shot-1m.mjs');
async function photo1m(pair, png1m) { // 2e photo, séparée (pas d'album) : les deux images s'affichent l'une sous l'autre, en pleine largeur ; sans second son
  try {
    const fd = new FormData();
    fd.append('chat_id', CHAT);
    fd.append('caption', pair + ' 1m');
    fd.append('disable_notification', 'true');
    fd.append('photo', new Blob([png1m], { type: 'image/png' }), '1min.png');
    let r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendPhoto`, { method: 'POST', body: fd, signal: AbortSignal.timeout(30000) });
    if (r.status === 429) { const j = await r.json().catch(() => ({})); await new Promise((ok) => setTimeout(ok, Math.min(30, (j.parameters && j.parameters.retry_after) || 5) * 1000)); r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendPhoto`, { method: 'POST', body: fd, signal: AbortSignal.timeout(30000) }); }
    if (!r.ok) console.log(pair, ': image 1 min refusée, statut', r.status);
  } catch (e) { console.log(pair, ': image 1 min non envoyée', e.name); }
}
async function shot(pair, title, opts) {
  const sl = {}, en = {}; // en : entrée (clôture de la jaune), sens et valeur d'un lot (or, BTC, forex), pour le lot
  try {
    for (const y of renderSetsPng(pair, '', { ...opts, listYellows: true }) || []) {
      let m1 = await m1Deriv(pair, y.t - 14400, y.t + y.sec);
      if (!globalThis.YSL.covers(m1, y.t, y.sec)) { // Deriv muet (fermé avant IC, panne) : 1 min IC de la branche candle-data
        try { m1 = JSON.parse(readFileSync(`${OUT}/1/${pair}.json`, 'utf8')).bars; } catch { /* pas de fichier : pas de SL */ }
      }
      if (ALERT_OK(pair)) en[y.tf + '|' + y.t] = { c: y.close, bull: y.bull, per: lotValue(pair, y.close), dec: /JPY$/.test(pair) ? 3 : /^(XAU|BTC)/.test(pair) ? 2 : 5 };
      if (globalThis.YSL.covers(m1, y.t, y.sec)) sl[y.tf + '|' + y.t] = globalThis.YSL.pad(globalThis.YSL.find(m1, y.t, y.sec, y.bull), pair, y.bull);
    }
  } catch (e) { console.log(pair, ': SL impossible', e.message); }
  const png = renderSetsPng(pair, title, { ...opts, sl });
  return { png, sl, en };
}
// prix du SL écrit aussi dans le message (demandé 2026-12-18) : seulement pour la dernière bougie jaune du jeu ; « wait » = pas de creux / sommet ou pas de FVG
const slLine = (sl, i, en) => { const v = sl[i.tf + '|' + i.t]; return v === undefined ? '' : '\nSL ' + TF[i.tf] + ' : ' + (v === null ? 'wait' + (en && en[i.tf + '|' + i.t] ? ' · ' + (en[i.tf + '|' + i.t].bull ? 'BUY' : 'SELL') : '') : v.toFixed(v >= 1000 ? 2 : v >= 10 ? 3 : 5)) + lotLine(v, en && en[i.tf + '|' + i.t]); }; // placé tout en haut, sous le nom de la paire

const OUT = process.env.OUT || 'out', TOKEN = process.env.TELEGRAM_BOT_TOKEN, CHAT = process.env.TELEGRAM_CHAT_ID, DRY = process.env.DRY === '1';
const MAX_MSG = 12, KEEP = 3 * 86400, now = Math.floor(Date.now() / 1000);
const rd = (f) => { try { return JSON.parse(readFileSync(`${OUT}/${f}`, 'utf8')); } catch { return null; } };
const cfg = rd('alerts-config.json'), FINE_ON = !!(cfg && cfg.fine === true); // bouton « Telegram alerts 15m / 30m » du site (éteint par défaut)
const RISK = Math.max(0, +(cfg && cfg.risk) || 0); // « Risk $ » de la roue ⚙, envoyé par le site
// lot sous le SL (demandé 2026-12-18) : même calcul que le site (1 lot = 100 onces d'or, 1 BTC ou 100 000 unités ; arrondi à 0,01 vers le bas, spread non compté)
const lastClose = (p) => { try { const b = JSON.parse(readFileSync(`${OUT}/60/${p}.json`, 'utf8')).bars; return b[b.length - 1][4]; } catch { return 0; } };
function lotValue(pair, entry) { // dollars par lot pour 1 unité de prix ; 0 = taux de conversion introuvable
  if (pair === 'XAUUSD') return 100;
  if (pair === 'BTCUSD') return 1;
  const q = pair.slice(3);
  if (q === 'USD') return 100000;
  if (pair.slice(0, 3) === 'USD') return 100000 / entry;
  if (/^(EUR|GBP|AUD|NZD)$/.test(q)) return 100000 * lastClose(q + 'USD');
  const c = lastClose('USD' + q);
  return c ? 100000 / c : 0;
}
const lotLine = (sl, e) => {
  if (!e || !e.per || sl === null || !(RISK > 0) || sl === e.c) return '';
  const lot = Math.floor((RISK / (Math.abs(e.c - sl) * e.per)) * 100 + 1e-7) / 100;
  return '\nLot : ' + (lot >= 0.01 ? lot.toFixed(2) : '< 0.01') + ' · ' + (e.bull ? 'BUY' : 'SELL') + ' · entrée ' + e.c.toFixed(e.dec) + ' · risque ' + RISK + ' $';
};
const sw = rd('sweeps.json'), stateFile = `${OUT}/alerts-state.json`;
// Module « NOW » du site (2026-12-02) : out/now.json = paire -> heure de sa dernière alerte envoyée + types (BB / BB+RSI / Yellow). Le site l'affiche jusqu'à ce que l'utilisateur l'enlève (effacement gardé sur l'appareil).
const nowFile = `${OUT}/now.json`, KIND = { Y: 'Yellow' }, alerted = new Map();
const noteNow = (pair, items) => alerted.set(pair, [...new Set(items.map((i) => KIND[i.k[0]]).filter(Boolean))]);
const ALERT_OK = (p) => p === 'BTCUSD' || p === 'XAUUSD' || /^(AUD|CAD|CHF|EUR|GBP|JPY|NZD|USD){2}$/.test(p); // forex + BTCUSD + XAUUSD seulement
const TF_OK = (p, tf) => p === 'XAUUSD' || p === 'BTCUSD' || !(String(tf) === '240' || tf === '1D'); // forex : pas d'alerte 4h ni D (2026-12-22)
const TF = { 15: '15m', 30: '30m', 60: '1h', 240: '4h', '1D': 'D' };
const hhmm = (t) => new Date((t - 36000) * 1000).toISOString().slice(11, 16); // heure UTC-10, comme le site
const SEC = { 5: 300, 15: 900, 30: 1800, 60: 3600, 240: 14400, '1D': 86400 };
const dm = (t) => new Date((t - 36000) * 1000).toISOString().slice(8, 10) + '/' + new Date((t - 36000) * 1000).toISOString().slice(5, 7);
// toutes les marques actuelles : clé de dédoublonnage -> { pair, text, ts }
const cur = new Map();
const add = (key, pair, ts, tf, t) => { if (!cur.has(key)) cur.set(key, { pair, ts, tf, t }); };
// message = paire, timeframe, SL et lot : aucun texte de confluence (retiré à la demande, 2026-12-22)
if (sw && Array.isArray(sw.day)) for (const x of sw.day) if (TF[x.tf] && ALERT_OK(x.pair) && TF_OK(x.pair, x.tf) && (FINE_ON || +x.tf >= 60 || x.tf === '1D')) add(`Y|${x.pair}|${x.tf}|${x.t}`, x.pair, x.close, x.tf, x.t);

if (process.argv.includes('--test')) { // essai : UN message de test, sans toucher à l'état des alertes
  if (!TOKEN || !CHAT) { console.log('secrets Telegram absents'); process.exit(1); }
  // exemple d'image : la paire dont les jeux montrent en ce moment le plus de bougies jaunes, boules et étoiles (vraies données), sinon EURUSD
  const ALLP = 'EURUSD GBPUSD USDJPY AUDUSD USDCAD USDCHF NZDUSD XAUUSD BTCUSD ETHUSD EURJPY GBPJPY EURGBP EURAUD EURCAD EURCHF EURNZD GBPAUD GBPCAD GBPCHF GBPNZD AUDJPY CADJPY CHFJPY NZDJPY AUDCAD AUDCHF AUDNZD CADCHF NZDCAD NZDCHF US30 USTEC US500 DE40 UK100 JP225 XAGUSD XTIUSD XBRUSD SOLUSD XRPUSD'.split(' ');
  const rich = !process.env.TEST_PAIR ? await import('./render-sets.mjs').then((m) => m.richestPair(ALLP)).catch(() => null) : null;
  if (rich) console.log(`paire de test : ${rich.pair} (${rich.yellow} jaune(s), ${rich.marks} boule(s) / étoile(s))`);
  const tp = process.env.TEST_PAIR || (rich && rich.pair) || 'EURUSD';
  let png = null;
  const lastY = sw && Array.isArray(sw.day) ? sw.day.filter((x) => x.pair === tp && TF[x.tf]).sort((u, v) => v.close - u.close)[0] : null; // le test montre UN seul jeu : celui de la dernière bougie jaune de la paire (comme une vraie alerte)
  let slTxt = '';
  try {
    if (renderSetsPng) {
      const r = await shot(tp, rich ? `Exemple : ${rich.yellow} bougie(s) jaune(s), ${rich.marks} boule(s) / étoile(s)` : "Exemple d'image jointe aux alertes", { tfs: [lastY ? String(lastY.tf) : '60'] });
      png = r.png;
      const k = Object.keys(r.sl)[0];
      if (k) slTxt = slLine(r.sl, { tf: k.split('|')[0], t: k.split('|')[1] }, r.en);
    }
  } catch { png = null; }
  console.log(png ? `image de test ${tp} : ${png.length} octets` : 'image de test impossible : message texte seul');
  const sendOk = async (p) => { // même envoi que les vraies alertes
    const text = '✅ Test : les alertes Yellow (forex, BTCUSD, XAUUSD) sont actives (ceci est un message de test).' + slTxt + (p ? `
Image : seul le jeu concerné de ${tp} (${lastY ? TF[lastY.tf] : '1h'}), comme dans une vraie alerte.` : '');
    try {
      if (p) { const fd = new FormData(); fd.append('chat_id', CHAT); fd.append('caption', text); fd.append('photo', new Blob([p], { type: 'image/png' }), 'jeux.png'); return await fetch(`https://api.telegram.org/bot${TOKEN}/sendPhoto`, { method: 'POST', body: fd, signal: AbortSignal.timeout(30000) }); }
      return await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: CHAT, text }), signal: AbortSignal.timeout(15000) });
    } catch { return null; }
  };
  const png1m = png ? await shot1m(tp) : null;
  console.log(png1m ? `capture 1 min : ${png1m.length} octets` : 'capture 1 min impossible');
  let r = await sendOk(png);
  if (!(r && r.ok) && png) { console.log('image refusée (statut ' + (r ? r.status : 'injoignable') + ') : essai en texte seul'); r = await sendOk(null); }
  if (r && r.ok && png1m) await photo1m(tp, png1m);
  await closeShot();
  console.log(r && r.ok ? 'TEST ENVOYE : Telegram a accepté le message' : 'TEST ECHEC : statut ' + (r ? r.status : 'injoignable'));
  process.exit(r && r.ok ? 0 : 1);
}
if (!sw) { console.log('aucun fichier de signaux : rien à faire'); process.exit(0); }
const prev = existsSync(stateFile) ? (() => { try { return JSON.parse(readFileSync(stateFile, 'utf8')); } catch { return null; } })() : null;
const sent = prev && prev.sent ? { ...prev.sent } : {};

if (!prev) { // premier passage : on mémorise l'existant sans rien envoyer
  for (const k of cur.keys()) sent[k] = now;
  if (!DRY) writeFileSync(stateFile, JSON.stringify({ updated: new Date().toISOString(), seeded: true, sent }));
  console.log(`premier passage : ${cur.size} marques mémorisées, aucun message envoyé`);
  process.exit(0);
}

const fresh = [...cur.entries()].filter(([k]) => !(k in sent));
const byPair = new Map();
for (const [k, v] of fresh) { if (!byPair.has(v.pair)) byPair.set(v.pair, []); byPair.get(v.pair).push({ k, ...v }); }
console.log(`marques actuelles ${cur.size} | nouvelles ${fresh.length} | paires concernées ${byPair.size}`);

const canSend = !DRY && TOKEN && CHAT;
if (!DRY && !canSend) console.log('secrets Telegram absents : alertes non envoyées (rien n\'est marqué comme envoyé)');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function send(text, png) { // true si Telegram a accepté le message ; jamais de jeton ni d'adresse dans les journaux. png : image jointe (légende = texte, 1024 caractères max)
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      let r;
      if (png) {
        const fd = new FormData();
        fd.append('chat_id', CHAT);
        fd.append('caption', text.length <= 1024 ? text : text.slice(0, 1000) + '\n…');
        fd.append('photo', new Blob([png], { type: 'image/png' }), 'jeux.png');
        r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendPhoto`, { method: 'POST', body: fd, signal: AbortSignal.timeout(30000) });
      } else r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: CHAT, text, disable_web_page_preview: true }), signal: AbortSignal.timeout(15000) });
      if (r.ok) return true;
      if (r.status === 429) { const j = await r.json().catch(() => ({})); await sleep(Math.min(20, (j.parameters && j.parameters.retry_after) || 5) * 1000); continue; }
      console.log('Telegram a refusé le message, statut', r.status);
      return false;
    } catch (e) { console.log('Telegram injoignable :', e.name); return false; }
  }
  return false;
}

if (process.argv.includes('--test-alert')) { // essai « copie conforme » (2026-12-17) : renvoie la dernière vraie alerte XAUUSD 15m / 30m, même légende, même image, sans toucher à l'état « envoyé »
  const cand = [...cur.values()].filter((v) => v.pair === 'XAUUSD' && (process.argv.includes('--4h') ? ['240'] : ['15', '30']).includes(String(v.tf))).sort((a, b) => b.ts - a.ts)[0];
  if (!cand || !canSend) { console.log(!cand ? 'aucune bougie jaune XAUUSD récente pour ce timeframe' : 'secrets Telegram absents'); process.exit(1); }
  const tfs = TF[cand.tf].toUpperCase();
  let png = null, sl = {}, en = {}; try { if (renderSetsPng) ({ png, sl, en } = await shot('XAUUSD', '', { tfs: [String(cand.tf)] })); } catch { png = null; }
  const text = `XAUUSD ${tfs}${slLine(sl, cand, en)}`;
  console.log('ligne SL du message :', slLine(sl, cand, en).trim() || 'AUCUNE');
  const png1m = png ? await shot1m('XAUUSD') : null; let done = await send(text, png); if (!done && png) done = await send(text); if (done && png1m) await photo1m('XAUUSD', png1m);
  console.log(done ? 'TEST COPIE CONFORME ENVOYE (' + tfs + ', image ' + (png ? 'oui' : 'non') + ')' : 'TEST ECHEC');
  await closeShot();
  process.exit(done ? 0 : 1);
}
// journal du bilan quotidien (2026-12-29) : out/bilan.json = une ligne par alerte partie (sens, entrée, SL), lu par bilan-telegram.mjs
const journal = [], noteBilan = (pair, items, sl, en) => { for (const i of items) { const e = en[i.tf + '|' + i.t], v = sl[i.tf + '|' + i.t]; if (e && v !== undefined) journal.push({ k: i.k, pair, tf: String(i.tf), t0: i.ts, sent: now, bull: e.bull, e: e.c, sl: v }); } };
let n = 0, ok = 0;
const overflow = [];
for (const [pair, items] of byPair) {
  const tfs = [...new Set(items.map((i) => String(i.tf)).filter((t) => TF[t]))].sort((u, v) => SEC[u] - SEC[v]).map((t) => TF[t].toUpperCase()).join(' · '); // timeframe(s) à droite du symbole, comme le titre de l'image (2026-12-17)
  items.sort((a, b) => a.ts - b.ts);
  let png = null, sl = {}, en = {};
  try { if (renderSetsPng) ({ png, sl, en } = await shot(pair, '', { tfs: [...new Set(items.map((i) => String(i.tf)).filter((t) => t && t !== 'undefined'))] })); /* seuls les jeux concernés par l'alerte */ } catch { png = null; }
  const text = `${pair}${tfs ? ' ' + tfs : ''}${items.map((i) => slLine(sl, i, en)).join('')}`;
  if (n >= MAX_MSG) { overflow.push(pair); if (canSend) { for (const i of items) sent[i.k] = now; noteNow(pair, items); noteBilan(pair, items, sl, en); } continue; } // au-delà du plafond : un seul message de synthèse
  n++;
  if (DRY) { console.log('--- message (essai, non envoyé) ---\n' + text); continue; }
  if (!canSend) continue;
  if (!png && renderSetsPng) console.log(pair, ': image impossible, texte seul');
  let done = await send(text, png);
  if (!done && png) done = await send(text); // image refusée : l'alerte part quand même en texte
  // graphique 1 min capturé APRÈS l'envoi du message : l'alerte n'attend plus la capture (2026-12-29)
  const png1m = done && png ? await shot1m(pair) : null;
  if (png1m) await photo1m(pair, png1m);
  if (done) { ok++; for (const i of items) sent[i.k] = now; noteNow(pair, items); noteBilan(pair, items, sl, en); }
  await sleep(png1m ? 3000 : 1100); // limite de Telegram : environ 1 message par seconde et par conversation
}
if (overflow.length && canSend) await send(`+ ${overflow.length} autres paires : ${overflow.join(', ')}`);
else if (overflow.length) console.log(`+ ${overflow.length} autres paires : ${overflow.join(', ')}`);

await closeShot();
for (const k of Object.keys(sent)) if (sent[k] < now - KEEP && !cur.has(k)) delete sent[k]; // l'état ne grossit pas
if (!DRY) writeFileSync(stateFile, JSON.stringify({ updated: new Date().toISOString(), seeded: true, sent }));
if (!DRY && journal.length) { // gardé 15 jours
  const old = rd('bilan.json'), rows = old && Array.isArray(old.rows) ? old.rows.filter((r) => r.sent > now - 15 * 86400 && !journal.some((j) => j.k === r.k)) : [];
  try { writeFileSync(`${OUT}/bilan.json`, JSON.stringify({ rows: [...rows, ...journal] })); } catch (e) { console.log('bilan.json non écrit :', e.message); }
}
if (!DRY && alerted.size) { // NOW : on garde toutes les paires déjà alertées (au plus une entrée par paire), la nouvelle alerte remplace l'ancienne
  const old = rd('now.json'), items = old && old.items && typeof old.items === 'object' ? { ...old.items } : {};
  for (const [pair, k] of alerted) items[pair] = { t: now, k };
  try { writeFileSync(nowFile, JSON.stringify({ updated: new Date().toISOString(), items })); } catch (e) { console.log('now.json non écrit :', e.message); }
}
console.log(`envoyés ${ok} message(s)${overflow.length ? ` + synthèse de ${overflow.length} paires` : ''}`);
