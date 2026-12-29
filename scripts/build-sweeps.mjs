// Bougies jaunes (sweeps de DTFX) : node scripts/build-sweeps.mjs  ->  <OUT>/sweeps.json
// Pour les 42 symboles et les unités 1h, 4h, daily : la dernière bougie CLÔTURÉE du flux IC est comparée à celle juste avant.
// Même règle que candleYellowLevel (script.js) et que f_checkSweep (DTFX.txt).
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import WebSocket from 'ws';

const PAIRS = 'EURUSD GBPUSD USDJPY AUDUSD USDCAD USDCHF NZDUSD XAUUSD BTCUSD ETHUSD EURJPY GBPJPY EURGBP EURAUD EURCAD EURCHF EURNZD GBPAUD GBPCAD GBPCHF GBPNZD AUDJPY CADJPY CHFJPY NZDJPY AUDCAD AUDCHF AUDNZD CADCHF NZDCAD NZDCHF US30 USTEC US500 DE40 UK100 JP225 XAGUSD XTIUSD XBRUSD SOLUSD XRPUSD'.split(' ');
const ALLP = PAIRS;
const FAST = process.env.FAST === '1'; // passage rapide (toutes les 5 min, workflow 1m/5m) : seulement XAUUSD 15m / 30m, fusionné dans sweeps.json existant (2026-12-17)
const FASTTF = (process.env.FASTTF || '15,30').split(','); // passage rapide : '15' (aux :16 / :46) ou '15,30' (aux :01 / :31)
const TFS = FAST ? Object.fromEntries(Object.entries({ 15: 900, 30: 1800 }).filter(([k]) => FASTTF.includes(k))) : { 15: 900, 30: 1800, 60: 3600, 240: 14400, '1D': 86400 }; // 5m supprimé (demande 2026-12-17)
const FINE = ['XAUUSD']; // jeux 15m / 30m : XAUUSD seulement (décidé 2026-12-15, 5m retiré 2026-12-17)
const NBARS = { 15: 100, 30: 55, 60: 40, 240: 16, '1D': 8 }; // assez de barres pour couvrir la journée UTC-10 en cours (+ la barre d'avant)

function fetchAll(tf, nb, PAIRS = ALLP) { // une seule connexion pour les 31 paires
  return new Promise((resolve) => {
    const ws = new WebSocket('wss://data.tradingview.com/socket.io/websocket', { headers: { Origin: 'https://www.tradingview.com' } });
    const send = (m, p) => { const j = JSON.stringify({ m, p }); ws.send(`~m~${j.length}~m~${j}`); };
    const out = {};
    const done = () => { clearTimeout(timer); ws.close(); resolve(out); };
    const timer = setTimeout(done, 25000);
    ws.on('error', done);
    ws.on('open', () => {
      send('set_auth_token', ['unauthorized_user_token']);
      PAIRS.forEach((p, i) => {
        send('chart_create_session', [`cs_${i}`, '']);
        send('resolve_symbol', [`cs_${i}`, `sym_${i}`, `={"symbol":"IC:${p}","adjustment":"splits"}`]);
        send('create_series', [`cs_${i}`, `sds_${i}`, `s${i}`, `sym_${i}`, tf, nb, '']);
      });
    });
    ws.on('message', (d) => {
      const raw = d.toString();
      if (/^~m~\d+~m~~h~\d+$/.test(raw)) { ws.send(raw); return; }
      for (const part of raw.split(/~m~\d+~m~/)) {
        if (!part.startsWith('{')) continue;
        let msg;
        try { msg = JSON.parse(part); } catch { continue; }
        if (msg.m !== 'timescale_update') continue;
        for (const [k, v] of Object.entries(msg.p?.[1] || {})) {
          const i = Number(k.replace('sds_', ''));
          if (PAIRS[i] && v?.s?.length) out[PAIRS[i]] = v.s.map((b) => b.v.slice(0, 5));
        }
        if (Object.keys(out).length === PAIRS.length) done();
      }
    });
  });
}

function sweepLevel(prev, b, prev2) { // la bougie d'avant peut être de sens contraire si celle encore avant (prev2) est aussi balayée (même règle que candleYellowLevel du site)
  // longue mèche exigée du côté balayé (demandé 2026-12-29) : au moins aussi longue que le corps ET au moins 1/3 de la bougie
  const meche = b && (b[4] > b[1] ? b[1] - b[3] : b[2] - b[1]);
  if (b && (meche < Math.abs(b[4] - b[1]) || meche * 3 < b[2] - b[3])) return null;
  if (b[4] > b[1] && b[3] < prev[3] && b[4] > prev[1] && (prev[4] > prev[1] || (prev2 && b[3] < prev2[3]))) return prev[3];
  if (b[4] < b[1] && b[2] > prev[2] && b[4] < prev[1] && (prev[4] < prev[1] || (prev2 && b[2] > prev2[2]))) return prev[2];
  return null;
}

const now = Math.floor(Date.now() / 1000), signals = [], day = [], read = {};
const dayStart = Math.floor((now - 36000) / 86400) * 86400 + 36000; // minuit UTC-10 : début de la journée en cours
for (const [tf, sec] of Object.entries(TFS)) {
  const L = sec < 3600 ? FINE : ALLP;
  let all = await fetchAll(tf, NBARS[tf], L);
  if (Object.keys(all).length < L.length) all = { ...(await fetchAll(tf, NBARS[tf], L)), ...all }; // 1 nouvel essai
  read[tf] = Object.keys(all).length;
  for (const pair of L) {
    const closed = (all[pair] || []).filter((b) => b.every((v) => v != null) && b[0] + sec <= now);
    if (closed.length < 2) continue;
    const prev = closed[closed.length - 2], b = closed[closed.length - 1], level = sweepLevel(prev, b, closed[closed.length - 3]);
    if (level !== null) signals.push({ pair, tf, t: b[0], close: b[0] + sec, bull: b[4] > b[1], level });
    for (let i = 1; i < closed.length; i++) { // toutes les bougies jaunes CLÔTURÉES depuis le début de la journée UTC-10 (filtre « Yellow »)
      const q = closed[i], lv = sweepLevel(closed[i - 1], q, closed[i - 2]);
      if (lv !== null && q[0] + sec > dayStart) day.push({ pair, tf, t: q[0], close: q[0] + sec, bull: q[4] > q[1], level: lv });
    }
  }
}
console.log('paires lues :', JSON.stringify(read), '| signaux :', signals.map((s) => `${s.pair} ${s.tf} ${s.bull ? 'haussier' : 'baissier'}`).join(', ') || 'aucun');
if (!Object.values(read).some((n) => n)) { process.exitCode = 1; } else {
  const OUT = process.env.OUT || 'data';
  mkdirSync(OUT, { recursive: true });
  let res = { read, signals, day };
  if (FAST) { // fusion : on garde tout ce que le passage horaire a écrit, sauf les entrées 15m / 30m remplacées par les nouvelles
    let old = {}; try { old = JSON.parse(readFileSync(`${OUT}/sweeps.json`, 'utf8')); } catch {}
    const fine = (x) => FASTTF.includes(String(x.tf));
    res = { read: { ...(old.read || {}), ...read }, signals: (old.signals || []).filter((x) => !fine(x)).concat(signals), day: (old.day || []).filter((x) => !fine(x)).concat(day) };
  }
  writeFileSync(`${OUT}/sweeps.json`, JSON.stringify({ updated: new Date().toISOString(), ...res }));
}
