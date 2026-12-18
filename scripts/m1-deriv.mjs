// Bougies 1 min Deriv pour le SL des bougies jaunes sur l'image Telegram (2026-12-18). Aucun appel Vercel, rien n'est stocké.
const URL_WS = 'wss://api.derivws.com/trading/v1/options/ws/public';
const CROSS = { CADJPY: ['USDJPY', 'USDCAD', 'div'], CHFJPY: ['USDJPY', 'USDCHF', 'div'], CADCHF: ['USDCHF', 'USDCAD', 'div'], NZDCAD: ['NZDUSD', 'USDCAD', 'mul'], NZDCHF: ['NZDUSD', 'USDCHF', 'mul'] }; // comme charts-deriv.js

async function one(sym, from, to) {
  const WS = globalThis.WebSocket || (await import('ws')).default; // Node 20 (GitHub) : paquet ws
  return new Promise((resolve) => {
    let done = false;
    const sock = new WS(URL_WS), end = (v) => { if (done) return; done = true; clearTimeout(timer); try { sock.close(); } catch { /* fermée */ } resolve(v); };
    const timer = setTimeout(() => end([]), 15000);
    sock.onopen = () => sock.send(JSON.stringify({ ticks_history: sym, style: 'candles', granularity: 60, count: Math.min(5000, Math.ceil((to - from) / 60)), end: String(to - 1) }));
    sock.onmessage = (d) => { try { const m = JSON.parse(d.data); end((m.candles || []).map((c) => [+c.epoch, +c.open, +c.high, +c.low, +c.close])); } catch { end([]); } };
    sock.onerror = () => end([]);
  });
}

export async function m1Deriv(pair, from, to) {
  const name = (p) => (p === 'BTCUSD' || p === 'ETHUSD' ? 'cry' : 'frx') + p;
  try {
    if (!CROSS[pair]) return await one(name(pair), from, to);
    const [a, b, op] = CROSS[pair], [A, B] = [await one(name(a), from, to), await one(name(b), from, to)];
    const other = new Map(B.map((x) => [x[0], x])), f = (u, v) => (op === 'div' ? u / v : u * v), out = [];
    for (const x of A) { // croisée : ouverture / clôture exactes, mèches approchées
      const y = other.get(x[0]); if (!y) continue;
      const xm = (x[1] + x[4]) / 2, ym = (y[1] + y[4]) / 2, o = f(x[1], y[1]), c = f(x[4], y[4]);
      out.push([x[0], o, Math.max(o, c, f(x[2], ym), f(xm, op === 'div' ? y[3] : y[2])), Math.min(o, c, f(x[3], ym), f(xm, op === 'div' ? y[2] : y[3])), c]);
    }
    return out;
  } catch (e) { console.log(pair, ': 1 min indisponible', e.message); return []; }
}
