/* SL d'une bougie jaune (2026-12-18), partagé par le site et l'image Telegram.
   Haussière : dernier creux 1 min formé DANS la bougie (2 bougies de chaque côté), puis premier FVG haussier 1 min de la bougie plus bas que ce creux : SL = bas de ce FVG.
   Baissière : l'inverse (dernier sommet, FVG baissier au-dessus, SL = haut du FVG). Pas de creux / sommet ou pas de FVG : null (« wait »). */
(function (root) {
  const LOOKBACK = 240; // historique 1 min demandé avant la bougie jaune
  const from = (m, t) => { let a = 0, b = m.length; while (a < b) { const k = (a + b) >> 1; if (m[k][0] < t) a = k + 1; else b = k; } return a; };
  const covers = (m, t0, sec) => !!(m && m.length && m[0][0] <= t0 && from(m, t0) < from(m, t0 + sec)); // le 1 min en mémoire va-t-il jusqu'à cette bougie ?
  function find(m, t0, sec, bull) { // m = barres 1 min [t,o,h,l,c]
    const a = from(m, t0), z = from(m, t0 + sec), c = bull ? 3 : 2, beyond = (x, y) => (bull ? x < y : x > y);
    let p = null;
    for (let i = z - 3; i >= a && i >= 2; i--) {
      const v = m[i][c];
      if (beyond(v, m[i - 1][c]) && beyond(v, m[i - 2][c]) && !beyond(m[i + 1][c], v) && !beyond(m[i + 2][c], v)) { p = v; break; }
    }
    if (p === null) return null;
    let open = []; // FVG encore valables à la clôture de la bougie jaune : [bord proche, bord lointain (= SL)]
    for (let k = Math.max(2, a + 2); k < z; k++) { // FVG formé DANS la bougie jaune seulement (ses 3 bougies 1 min), demandé 2026-12-18 : le SL ne dépasse plus la mèche (hors le pip de marge)
      const x = m[k], y = m[k - 2];
      open = open.filter((g) => !beyond(x[4], g[1]));
      if (bull && x[3] > y[2]) open.push([x[3], y[2]]);
      if (!bull && x[2] < y[3]) open.push([x[2], y[3]]);
    }
    let best = null;
    for (const g of open) if (!beyond(p, g[0]) && (!best || beyond(best[0], g[0]))) best = g; // entièrement au-delà du creux / sommet, le plus proche
    return best ? best[1] : null;
  }

  // Site : 1 min de chaque bougie jaune lu à la demande dans l'historique (Deriv, Binance pour SOL / XRP), sans abonnement : répond aussi marché fermé.
  const CUR = /^(AUD|CAD|CHF|EUR|GBP|JPY|NZD|USD){2}$/, BN = { SOLUSD: 'SOLUSDT', XRPUSD: 'XRPUSDT' };
  const CROSS = { CADJPY: ['USDJPY', 'USDCAD', 'div'], CHFJPY: ['USDJPY', 'USDCHF', 'div'], CADCHF: ['USDCHF', 'USDCAD', 'div'], NZDCAD: ['NZDUSD', 'USDCAD', 'mul'], NZDCHF: ['NZDUSD', 'USDCHF', 'mul'] }; // comme charts-deriv.js
  const has = (p) => CUR.test(p) || !!BN[p] || /^(XAUUSD|XAGUSD|BTCUSD|ETHUSD)$/.test(p);
  const cache = new Map(), wait = new Map(); // clé -> SL (null = « wait », undefined = pas de 1 min pour cette bougie)
  let sock = null, seq = 0, chain = Promise.resolve();
  const ask = (sym, from, to) => new Promise((resolve, reject) => {
    const id = ++seq;
    const send = () => sock.send(JSON.stringify({ ticks_history: sym, style: 'candles', granularity: 60, count: Math.ceil((to - from) / 60), end: String(to - 1), req_id: id }));
    const done = (f, v) => { clearTimeout(timer); if (sock) sock.removeEventListener('message', on); f(v); };
    const on = (e) => { const m = JSON.parse(e.data); if (m.req_id !== id) return; if (m.error) done(reject, new Error(m.error.code)); else done(resolve, (m.candles || []).map((c) => [+c.epoch, +c.open, +c.high, +c.low, +c.close])); };
    const timer = setTimeout(() => { const s = sock; done(reject, new Error('délai')); sock = null; try { s.close(); } catch (e) { /* fermée */ } }, 12000);
    if (!sock || sock.readyState > 1) sock = new WebSocket('wss://api.derivws.com/trading/v1/options/ws/public');
    sock.addEventListener('message', on);
    if (sock.readyState === 1) send(); else sock.addEventListener('open', send, { once: true });
  });
  async function binance(sym, from, to) {
    let out = [], end = to - 1;
    while (end > from) {
      const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=1m&limit=1000&endTime=${end * 1000}`);
      const k = await r.json();
      if (!r.ok || !k.length) break;
      out = k.map((x) => [x[0] / 1000, +x[1], +x[2], +x[3], +x[4]]).concat(out);
      end = k[0][0] / 1000 - 1;
    }
    return out;
  }
  async function m1(pair, from, to) {
    if (BN[pair]) return binance(BN[pair], from, to);
    const name = (p) => (p === 'BTCUSD' || p === 'ETHUSD' ? 'cry' : 'frx') + p;
    if (!CROSS[pair]) return ask(name(pair), from, to);
    const [a, b, op] = CROSS[pair], A = await ask(name(a), from, to), other = new Map((await ask(name(b), from, to)).map((x) => [x[0], x])), f = (u, v) => (op === 'div' ? u / v : u * v), out = [];
    for (const x of A) { // croisée : ouverture / clôture exactes, mèches approchées
      const y = other.get(x[0]); if (!y) continue;
      const xm = (x[1] + x[4]) / 2, ym = (y[1] + y[4]) / 2, o = f(x[1], y[1]), c = f(x[4], y[4]);
      out.push([x[0], o, Math.max(o, c, f(x[2], ym), f(xm, op === 'div' ? y[3] : y[2])), Math.min(o, c, f(x[3], ym), f(xm, op === 'div' ? y[2] : y[3])), c]);
    }
    return out;
  }
  function get(pair, t0, sec, bull, ready) { // SL connu, sinon demandé (undefined pour l'instant) puis ready() ; paire sans 1 min : null (« wait »)
    if (!has(pair)) return null;
    const key = pair + '|' + t0 + '|' + sec + '|' + bull;
    if (cache.has(key)) return cache.get(key);
    if (!wait.has(key)) {
      wait.set(key, true);
      chain = chain.then(async () => {
        try {
          const m = await m1(pair, t0 - LOOKBACK * 60, t0 + sec);
          cache.set(key, covers(m, t0, sec) ? pad(find(m, t0, sec, bull), pair, bull) : undefined);
          wait.delete(key); ready();
        } catch (e) { setTimeout(() => wait.delete(key), 30000); } // panne : nouvel essai plus tard
      });
    }
    return undefined;
  }
  // marge de 1 pip au-delà du FVG (demandé 2026-12-18) ; taille du pip = celle du replay du site (or 0,1 ; JPY 0,01 ; BTC / ETH 1)
  const pipOf = (p) => (/JPY$/.test(p) ? 0.01 : /^XAU/.test(p) ? 0.1 : /^(BTC|ETH)/.test(p) ? 1 : /^(SOL|XAG)/.test(p) ? 0.01 : 0.0001);
  const pad = (sl, pair, bull) => (sl === null || sl === undefined ? sl : sl + (bull ? -1 : 1) * pipOf(pair));
  root.YSL = { find, covers, get, pad };
})(typeof window !== 'undefined' ? window : globalThis);
