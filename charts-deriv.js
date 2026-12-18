// Source en direct pour CHARTS : Deriv (forex, métaux, BTC, ETH), croisées calculées depuis Deriv (CADJPY CHFJPY CADCHF NZDCAD NZDCHF), Binance (SOL, XRP).
// Tous les tf (1m / 5m compris, v301) : historique IC (fichiers GitHub, affichés tout de suite) + dernières bougies refaites en direct (IC seul si le direct s'arrête).
// Le direct ne télécharge plus que la dernière page 1 min (5000 barres Deriv, 2000 Binance) : plus de 22 jours d'historique Deriv.
// Les indices restent sur IC : le flux API de Deriv ne les cote qu'une partie de la journée (la bougie 14h locale manque).
// CHARTS garde son propre dessin : ce module lui fournit seulement les données (bougies de gauche, jeux de droite, journées pour Fibo et PD/PW/PM),
// le compte à rebours et les repères Arii CDX SW. Aucun appel Vercel ; les prix restent en mémoire.
// Utilise les fonctions et réglages de script.js (chargé avant).
(() => {
  const URL_WS = 'wss://api.derivws.com/trading/v1/options/ws/public';
  // digits = précision du symbole sur TradingView DERIV (taille du pip du Pine) ; session = découpage des journées et des blocs 4h
  const SYMS = {};
  const add = (ids, prefix, session, digits) => ids.split(' ').forEach((id) => { SYMS[id] = { d: prefix + id, session, digits, src: 'Deriv' }; });
  add('EURUSD GBPUSD AUDUSD NZDUSD USDCAD USDCHF EURGBP EURAUD EURCAD EURCHF EURNZD GBPAUD GBPCAD GBPCHF GBPNZD AUDCAD AUDCHF AUDNZD', 'frx', 'fx', 5);
  add('USDJPY EURJPY GBPJPY AUDJPY NZDJPY', 'frx', 'fx', 3);
  add('XAUUSD', 'frx', 'metal', 2);
  add('XAGUSD', 'frx', 'metal', 3);
  add('BTCUSD', 'cry', 'crypto', 3);
  add('ETHUSD', 'cry', 'crypto', 5);
  // croisées absentes de Deriv : calculées en direct à partir de deux paires Deriv (a ÷ b ou a × b)
  const cross = (id, a, b, op, digits) => { SYMS[id] = { legs: ['frx' + a, 'frx' + b], op, session: 'fx', digits, src: 'Deriv calc' }; };
  cross('CADJPY', 'USDJPY', 'USDCAD', 'div', 3);
  cross('CHFJPY', 'USDJPY', 'USDCHF', 'div', 3);
  cross('CADCHF', 'USDCHF', 'USDCAD', 'div', 5);
  cross('NZDCAD', 'NZDUSD', 'USDCAD', 'mul', 5);
  cross('NZDCHF', 'NZDUSD', 'USDCHF', 'mul', 5);
  // cryptos absentes de Deriv : flux public gratuit Binance (paires USDT, sans clé)
  SYMS.SOLUSD = { bn: 'SOLUSDT', session: 'crypto', digits: 2, src: 'Binance' };
  SYMS.XRPUSD = { bn: 'XRPUSDT', session: 'crypto', digits: 4, src: 'Binance' };
  const BN_REST = 'https://data-api.binance.vision/api/v3/klines', BN_WS = 'wss://data-stream.binance.vision/ws/';
  // valeur d'un mouvement de 1.00 pour 1 lot (règle f_lot du Pine)
  const perLotOf = (id, move, price) => (id === 'XAUUSD' ? move * 100 : id === 'BTCUSD' || SYMS[id].bn ? move : id.endsWith('USD') ? move * 100000 : id.startsWith('USD') ? move * 100000 / price : move * 10 ** SYMS[id].digits);
  const HIST = 5000, HIST_DAYS = 22, MAX_PAGES = 60, MAX_EMPTY = 10, MAX_BARS = 45000, KEEP = 3, DWELL_MS = 800, IC_WAIT_MS = 8000; // 3 symboles gardés en mémoire ; connexion après 0,8 s sur le symbole (balayage rapide = aucune demande) ; IC en secours après 8 s
  const BB_MULT = 2, WIN_DAYS = 4, RISK_USD = 10;
  const SESS_COL = { 0: '#787b86', 1: '#2962ff', 2: '#ff5252', 3: '#089981', 4: '#ffeb3b' };
  const RISK_COL = '#ff4d6d';
  if (!window.CDX || typeof candleRedraw !== 'function') return;

  const store = {};   // id -> { m1: [[t,o,h,l,c]], h1: [[..]], done, ver, cache: {}, cdx: {} }
  const dataOf = (id) => {
    const s = store[id] || (store[id] = { m1: [], h1: [], done: false, ver: 0, cache: {}, cdx: {} });
    s.used = Date.now();
    Object.keys(store).sort((a, b) => store[b].used - store[a].used).slice(KEEP).forEach((k) => { delete store[k]; });
    return s;
  };
  let ws = null, wsId = null, lastMsg = 0, openedAt = 0, retry = 0, retryAt = 0, skew = 0;
  let live = false, closed = false, dirty = false, lastDraw = 0;
  let worker = null, seq = 0, pending = null;

  const now = () => Date.now() / 1000 + skew;
  const tfNow = () => (candleHistTf === '1' || candleHistTf === '5' ? +candleHistTf : 0);
  const tfOk = () => tfNow() || candleHistTf === '60' || candleHistTf === '240' || candleHistTf === '1D' || candleHistTf === '1W'; // 1h / 4h / 1D / 1W : historique IC + dernières bougies en direct
  const active = () => false; // v301 : le 1 / 5 min suit le chemin IC (bougies, plans CDX SW, Fibo, jeux) ; le direct refait seulement les dernières bougies (tail)
  const touch = (s) => { s.ver += 1; s.cache = {}; dirty = true; };
  const conv = (c) => [+c.epoch, +c.open, +c.high, +c.low, +c.close];

  // ── connexion ──
  function disconnect() {
    const old = ws; ws = null; wsId = null; live = false;
    if (old) { try { old.close(); } catch (e) { /* déjà fermée */ } }
  }
  const connect = (id) => (SYMS[id].bn ? connectBinance(id) : connectDeriv(id));
  const onClose = (sock) => () => {
    if (ws !== sock) return;
    ws = null; wsId = null; live = false; retry += 1;
    retryAt = Date.now() + (closed ? 60000 : Math.min(1000 * 2 ** (retry - 1), 15000));
    dirty = true;
  };

  // séries du symbole à partir de ses jambes Deriv (1 jambe = la paire elle-même ; 2 jambes = croisée calculée, refaite dans tick)
  function merge(id) {
    const s = store[id];
    if (!s || !s.legs) return;
    if (s.legs.length === 1) { const L = s.legs[0]; s.m1 = L.m1; s.h1 = L.h1; s.done = L.done; touch(s); } else { s.stale = true; dirty = true; }
  }
  // croisée : ouverture / clôture exactes ; mèches estimées avec le milieu de la bougie de l'autre jambe (approximation)
  function combine(a, b, op) {
    const out = [];
    let i = 0, j = 0, pa = null, pb = null;
    while (i < a.length || j < b.length) {
      const ta = i < a.length ? a[i][0] : Infinity, tb = j < b.length ? b[j][0] : Infinity, t = Math.min(ta, tb);
      if (ta === t) pa = a[i++]; else if (pa) pa = [t, pa[4], pa[4], pa[4], pa[4]];
      if (tb === t) pb = b[j++]; else if (pb) pb = [t, pb[4], pb[4], pb[4], pb[4]];
      if (!pa || !pb) continue;
      const x = pa, y = pb, xm = (x[1] + x[4]) / 2, ym = (y[1] + y[4]) / 2;
      if (op === 'div') {
        const o = x[1] / y[1], c = x[4] / y[4];
        out.push([t, o, Math.max(o, c, x[2] / ym, xm / y[3]), Math.min(o, c, x[3] / ym, xm / y[2]), c]);
      } else {
        const o = x[1] * y[1], c = x[4] * y[4];
        out.push([t, o, Math.max(o, c, x[2] * ym, xm * y[2]), Math.min(o, c, x[3] * ym, xm * y[3]), c]);
      }
    }
    return out;
  }
  function rebuild(id) {
    const s = store[id], [A, B] = s.legs, op = SYMS[id].op;
    const p = 10 ** SYMS[id].digits, rd = (list) => list.map((b) => [b[0], Math.round(b[1] * p) / p, Math.round(b[2] * p) / p, Math.round(b[3] * p) / p, Math.round(b[4] * p) / p]);
    s.m1 = rd(combine(A.m1, B.m1, op)); s.h1 = rd(combine(A.h1, B.h1, op)); s.done = A.done && B.done; s.stale = false; touch(s);
  }

  // connexion ouverte dès le chargement de la page (poignée de main seulement, aucune donnée) : CHARTS l'utilise à l'ouverture, sinon fermée après 60 s
  let pre = null;
  try { pre = new WebSocket(URL_WS); setTimeout(() => { if (pre) { try { pre.close(); } catch (e) { /* déjà fermée */ } pre = null; } }, 60000); } catch (e) { pre = null; }
  function connectDeriv(id) {
    disconnect();
    let sock;
    if (pre && pre.readyState <= 1) { sock = pre; pre = null; } else { if (pre) { try { pre.close(); } catch (e) { /* déjà fermée */ } pre = null; } try { sock = new WebSocket(URL_WS); } catch (e) { retryAt = Date.now() + 5000; return; } }
    ws = sock; wsId = id; lastMsg = openedAt = Date.now(); closed = false;
    const s = dataOf(id), syms = SYMS[id].legs || [SYMS[id].d];
    if (!s.legs) s.legs = syms.map((sym) => ({ sym, m1: [], h1: [], done: false }));
    const B = 100000; // req_id = n° de jambe × B + n° de demande
    const st = s.legs.map(() => ({ reqId: 10, oldReq: 0, pages: 0, empties: 0, cursor: 0 }));
    const send = (o) => sock.send(JSON.stringify(o));
    const latest = (li, subscribe) => send(Object.assign({ ticks_history: s.legs[li].sym, style: 'candles', granularity: 60, count: HIST, end: 'latest', req_id: li * B + 1 }, subscribe ? { subscribe: 1 } : {}));
    const more = (li) => { // pages 1 min plus anciennes, une à la fois
      const L = s.legs[li], q = st[li];
      if (!L.m1.length) return;
      if (false && !L.done && q.pages < MAX_PAGES && q.empties < MAX_EMPTY && L.m1[0][0] > now() - HIST_DAYS * 86400) {
        q.reqId += 1; q.oldReq = li * B + q.reqId; q.pages += 1;
        send({ ticks_history: L.sym, style: 'candles', granularity: 60, count: HIST, end: String(q.cursor), req_id: q.oldReq });
      } else L.done = true;
    };
    sock.onopen = () => {
      if (ws !== sock) return;
      send({ time: 1 });
      s.legs.forEach((L, li) => {
        latest(li, true);
      });
    };
    sock.onmessage = (ev) => {
      if (ws !== sock) return;
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      lastMsg = Date.now();
      const rid = +m.req_id || 0, li = Math.floor(rid / B), r = rid % B, L = s.legs[li], q = st[li];
      if (m.error) {
        if (!L || r === 3) return; // complément 1h indisponible
        const why = m.error.code + ' ' + m.error.message;
        if (r > 10 && /rate/i.test(why)) { setTimeout(() => { if (ws === sock) more(li); }, 10000); return; } // trop de demandes : même page dans 10 s
        if (r > 10) { L.done = true; merge(id); } // plus d'historique ancien
        else if (/closed/i.test(why)) { closed = true; latest(li, false); }
        else { disconnect(); retryAt = Date.now() + 15000; }
        return;
      }
      if (m.msg_type === 'time') skew = m.time - Date.now() / 1000;
      else if (m.msg_type === 'candles' && Array.isArray(m.candles) && L) {
        const got = m.candles.map(conv);
        if (r === 2) {
          L.h1 = got;
          // en fin de mois (surtout cryptos, 24h/24) : une page de plus pour couvrir tout le mois précédent
          if (got.length && got[0][0] > now() - 70 * 86400) send({ ticks_history: L.sym, style: 'candles', granularity: 3600, count: HIST, end: String(got[0][0] - 1), req_id: li * B + 3 });
        } else if (r === 3) { const old = got.filter((b) => !L.h1.length || b[0] < L.h1[0][0]); L.h1 = old.concat(L.h1); }
        else if (r > 10) {
          if (rid !== q.oldReq) return;
          const add = L.m1.length ? got.filter((b) => b[0] < L.m1[0][0]) : got;
          // Deriv ne renvoie rien quand « end » tombe marché fermé : on recule d'une demi-journée
          if (add.length) { L.m1 = add.concat(L.m1); q.cursor = L.m1[0][0] - 1; q.empties = 0; } else { q.cursor -= 43200; q.empties += 1; }
          more(li);
        } else if (got.length) { // dernières bougies : raccordées à la mémoire si elles se chevauchent (aucun trou)
          if (L.m1.length && got[0][0] <= L.m1[L.m1.length - 1][0] && got[0][0] >= L.m1[0][0]) L.m1 = L.m1.filter((b) => b[0] < got[0][0]).concat(got);
          else { L.m1 = got; L.done = false; }
          retry = 0; q.pages = 0; q.empties = 0; q.cursor = L.m1[0][0] - 1; more(li);
        }
        merge(id);
      } else if (m.msg_type === 'ohlc' && m.ohlc) {
        const k = m.ohlc, Lo = s.legs.find((x) => x.sym === k.symbol) || (s.legs.length === 1 ? s.legs[0] : null), b = [+k.open_time, +k.open, +k.high, +k.low, +k.close];
        if (!Lo || !Number.isFinite(b[0]) || !Number.isFinite(b[4])) return;
        const last = Lo.m1[Lo.m1.length - 1];
        if (last && b[0] === last[0]) Lo.m1[Lo.m1.length - 1] = b;
        else if (!last || b[0] > last[0]) { Lo.m1.push(b); if (Lo.m1.length > MAX_BARS) Lo.m1.shift(); }
        live = true;
        merge(id);
      }
    };
    sock.onclose = onClose(sock);
    if (sock.readyState === 1) sock.onopen();
  }

  // Binance : historique par l'API publique (pages de 1000 bougies), direct par le flux kline 1 min
  const bnConv = (k) => [k[0] / 1000, +k[1], +k[2], +k[3], +k[4]];
  const bnGet = (sym, interval, endMs) => fetch(`${BN_REST}?symbol=${sym}&interval=${interval}&limit=1000${endMs ? '&endTime=' + endMs : ''}`, { signal: AbortSignal.timeout(15000) })
    .then((r) => { if (!r.ok) throw new Error('binance ' + r.status); return r.json(); }).then((j) => j.map(bnConv));
  const union = (a, b) => { // barres triées ; b gagne à heure égale
    const out = []; let i = 0, j = 0;
    while (i < a.length || j < b.length) {
      if (j >= b.length || (i < a.length && a[i][0] < b[j][0])) out.push(a[i++]);
      else { if (i < a.length && a[i][0] === b[j][0]) i += 1; out.push(b[j++]); }
    }
    return out;
  };
  function connectBinance(id) {
    disconnect();
    const sym = SYMS[id].bn;
    let sock;
    try { sock = new WebSocket(BN_WS + sym.toLowerCase() + '@kline_1m'); } catch (e) { retryAt = Date.now() + 5000; return; }
    ws = sock; wsId = id; lastMsg = openedAt = Date.now(); closed = false;
    const s = dataOf(id), mine = () => ws === sock;
    if (s.m1.length && now() - s.m1[s.m1.length - 1][0] > 900) { s.m1 = []; s.done = false; } // mémoire trop ancienne : rechargée
    sock.onmessage = (ev) => {
      if (!mine()) return;
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      const k = m && m.k;
      if (!k) return;
      lastMsg = Date.now();
      if (m.E) skew = m.E / 1000 - Date.now() / 1000;
      const b = [k.t / 1000, +k.o, +k.h, +k.l, +k.c], last = s.m1[s.m1.length - 1];
      if (last && b[0] === last[0]) s.m1[s.m1.length - 1] = b;
      else if (!last || b[0] > last[0]) { s.m1.push(b); if (s.m1.length > MAX_BARS) s.m1.shift(); }
      live = true;
      touch(s);
    };
    sock.onopen = async () => {
      if (!mine()) return;
      try {
        let h1 = [], end = 0;
        if (!mine()) return;
        s.h1 = h1;
        s.m1 = union(await bnGet(sym, '1m', 0), s.m1);
        if (!mine()) return;
        touch(s);
        retry = 0;
        for (let p = 0; p < 1 && mine() && s.m1.length && s.m1[0][0] > now() - HIST_DAYS * 86400; p++) { // pages 1 min plus anciennes
          const g = await bnGet(sym, '1m', s.m1[0][0] * 1000 - 1);
          if (!g.length || !mine()) break;
          s.m1 = g.filter((b) => b[0] < s.m1[0][0]).concat(s.m1); touch(s);
          await new Promise((res) => setTimeout(res, 150));
        }
        if (mine()) { s.done = true; touch(s); }
      } catch (e) { if (mine()) { disconnect(); retryAt = Date.now() + 15000; } }
    };
    sock.onclose = onClose(sock);
  }

  // ── séries dérivées des bougies 1 min ──
  const keysOf = (id) => (SYMS[id].session === 'fx' ? CDX.derivFxKeys : SYMS[id].session === 'crypto' ? CDX.derivCryptoKeys : CDX.derivKeys);

  function group(bars, keyOf, timeOf) {
    const out = [];
    let key = null;
    for (const b of bars) {
      const k = keyOf(b[0]);
      if (k !== key) { key = k; out.push([timeOf ? timeOf(k, b[0]) : b[0], b[1], b[2], b[3], b[4]]); }
      else { const g = out[out.length - 1]; g[2] = Math.max(g[2], b[2]); g[3] = Math.min(g[3], b[3]); g[4] = b[4]; }
    }
    return out;
  }
  const grid = (bars, sec) => group(bars, (t) => Math.floor(t / sec), (k) => k * sec);

  function cached(id, name, make) {
    const c = store[id].cache;
    return c[name] || (c[name] = make());
  }

  // bougies d'un jeu de droite : 30 min et 1h calées sur l'heure, 4h et journée sur la séance du symbole (comme TradingView DERIV)
  function tfBars(id, tf) {
    const s = store[id];
    if (tf === '1D') return daily(id);
    return cached(id, 'set' + tf, () => {
      if (tf === '30') return grid(s.m1, 1800);
      if (tf === '60') return grid(s.m1, 3600);
      return group(s.m1, keysOf(id).h4);
    });
  }

  // journées de séance : exactes (1 min) sur la période chargée, complétées avant par les bougies 1h.
  // Heure donnée à chaque journée : date de séance à 01:00 UTC+2, pour les règles semaine / mois de CHARTS.
  function daily(id) {
    const s = store[id];
    return cached(id, 'day', () => {
      const K = keysOf(id), at = (d) => d * 86400 - 3600, key = (t) => K.d1(t);
      const fine = group(s.m1, key, at), coarse = group(s.h1, key, at);
      const exactFrom = fine.length > 1 ? fine[1][0] : Infinity; // la 1re journée 1 min est incomplète
      return coarse.filter((b) => b[0] < exactFrom).concat(fine.filter((b) => b[0] >= exactFrom));
    });
  }

  // 1h / 4h / 1D / 1W : historique IC, dernières bougies refaites avec le 1 min en direct (découpage du courtier IC, comme les fichiers).
  // Direct arrêté (marché fermé, coupure) : bougies IC telles quelles (IC prend la relève).
  const TAIL_KEY = { 1: (t) => Math.floor(t / 60), 5: (t) => Math.floor(t / 300), 60: (t) => Math.floor(t / 3600), 240: (t) => CDX.brokerKeys.h4(t), '1D': (t) => CDX.brokerKeys.d1(t), '1W': (t) => CDX.brokerKeys.w1(t) };
  const TAIL_SEC = { 1: 60, 5: 300, 60: 3600, 240: 14400, '1D': 86400, '1W': 604800 };
  const liveFor = (id) => !!(SYMS[id] && !rp.on && store[id] && store[id].m1.length && isLive(id));
  function tail(id, tf, ic) {
    const kf = String(tf) === '5' && ic && ic.length ? ((o) => (t) => Math.floor((t - o) / 300))(ic[ic.length - 1][0] % 300) : TAIL_KEY[tf]; // 5 min IC décalées d'une minute (hh:01, hh:06…) : même découpage
    if (!kf || !liveFor(id)) return ic;
    // historique = IC Markets ; Deriv = seulement ce qu'IC n'a pas encore publié et la bougie actuelle (2026-12-18). La dernière bougie IC n'est gardée que si le fichier a été écrit après sa clôture.
    const h = [candleHistData[id + '|' + tf], String(tf) === '5' ? candleDay5[id] : null].find((x) => x && x.bars === ic);
    const done = !!(h && h.upd && ic && ic.length && h.upd / 1000 >= ic[ic.length - 1][0] + TAIL_SEC[tf]);
    const tag = 'tail' + tf + '|' + (ic && ic.length ? ic.length + ':' + ic[ic.length - 1][0] + ':' + ic[ic.length - 1][4] : 0) + (done ? 'c' : '');
    return cached(id, tag, () => {
      const m1 = store[id].m1, lv = group(m1, kf); // heure = 1re minute de la bougie, comme les fichiers IC
      if (!ic || !ic.length) return lv.slice(1); // 1re bougie incomplète
      const cut = kf(ic[ic.length - 1][0]), full = kf(m1[0][0]) < cut; // le 1 min couvre toute la dernière bougie IC ?
      const redo = full && !done; // dernière bougie IC écrite avant sa clôture : refaite avec le 1 min
      return ic.filter((b) => (redo ? kf(b[0]) < cut : true)).concat(lv.filter((b) => (redo ? kf(b[0]) >= cut : kf(b[0]) > cut)));
    });
  }
  const m5Live = (id) => (liveFor(id) ? tail(id, '5', candleDay5[id] && candleDay5[id].bars.length ? candleDay5[id].bars : null) : null); // 5 min : IC + fin Deriv

  function bars(id) {
    return tfNow() === 5 ? cached(id, 'm5', () => grid(store[id].m1, 300)) : store[id].m1;
  }

  // ── Arii CDX SW (bougies clôturées seulement) ──
  // v301 : calculé sur les bougies affichées (historique IC + fin en direct), découpage IC ; mêmes réglages (BB 2.0, 4 jours)
  const cdxStore = {}; // id -> { 1 | 5 : { key, plans, zones } }
  function runCdx(id) {
    const tf = tfNow(), list = tf && !rp.on ? candleHistBars(id) : null;
    const hh = candleHistData[id + '|' + tf];
    if (!list || !hh || hh.part || hh.pre) return; // historique complet seulement (pas les 600 barres affichées d'abord)
    const s = { cdx: cdxStore[id] || (cdxStore[id] = {}) };
    let end = list.length;
    if (end && list[end - 1][0] + tf * 60 > now()) end -= 1;
    if (end < 300 || pending) return;
    const h1x = tf === 5 ? candleHistData[id + '|1'] : null, m1src = tf === 5 ? tail(id, '1', h1x && h1x.bars.length ? h1x.bars : null) : null;
    if (tf === 5 && (!m1src || !m1src.length)) return; // le 5 min a besoin du 1 min
    const key = list[end - 1][0] + '|' + list[0][0] + '|' + list[end - 1][4] + (m1src ? '|' + m1src[m1src.length - 1][0] : '');
    const cur = s.cdx[tf];
    if (cur && cur.key === key) return;
    if (!worker) {
      try {
        worker = new Worker('./cdx-worker.js');
        worker.onmessage = (e) => {
          const p = pending;
          if (!p || e.data.seq !== p.seq) return;
          pending = null;
          (cdxStore[p.id] || (cdxStore[p.id] = {}))[p.tf] = { key: p.key, plans: e.data.res.plans || [], zones: e.data.res.zones };
          dirty = true;
        };
        worker.onerror = () => { pending = null; worker = null; };
      } catch (e) { return; }
    }
    const bs = candlePack(list.slice(Math.max(0, end - 30000), end));
    let m1 = null;
    if (tf === 5) { const stop = list[end - 1][0] + 300, t0 = list[Math.max(0, end - 30000)][0]; let n = m1src.length; while (n > 0 && m1src[n - 1][0] >= stop) n -= 1; let a = 0; while (a < n && m1src[a][0] < t0) a += 1; m1 = candlePack(m1src.slice(a, n)); }
    seq += 1; pending = { id, tf, key, seq };
    worker.postMessage({ ck: id + '|' + tf, key, seq, bs, m1, tf: String(tf), opts: { digits: SYMS[id].digits, bbMult: BB_MULT, winDays: WIN_DAYS } }, m1 ? [bs.buffer, m1.buffer] : [bs.buffer]);
  }

  // repères dessinés dans le repère de CHARTS : { zones (derrière les bougies), marks (devant), hits (plans cliquables) }
  // plans 1 min XAUUSD anciens (avant les 4 jours du direct) : fichier statique `plans/XAUUSD_1.json` de la branche candle-data (scripts/build-plans.mjs), relu au plus toutes les 30 min
  let oldPlans = [], oldG2s = [], oldAt = 0;
  let g2sKey = '', g2sLive = []; // plans « G2S » (g2s.js) sur les barres récentes, recalculés à chaque nouvelle bougie close
  function g2sNow(hist) {
    let end = hist.length;
    if (end && hist[end - 1][0] + 60 > now()) end -= 1;
    if (end < 300 || !window.G2S) return [];
    const key = hist[end - 1][0] + '|' + end;
    if (key !== g2sKey) { g2sKey = key; try { g2sLive = window.G2S.compute(hist.slice(Math.max(0, end - 30000), end)); } catch (e) { g2sLive = []; } }
    return g2sLive;
  }
  function oldPlansLoad() {
    if (Date.now() - oldAt < 1800000) return;
    oldAt = Date.now();
    fetch('https://raw.githubusercontent.com/ariinui-marche/ariinui-marche.github.io/candle-data/plans/XAUUSD_1.json', { signal: AbortSignal.timeout(30000) })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (j && j.plans) { oldPlans = j.plans; oldG2s = j.g2s || []; dirty = true; } })
      .catch(() => { oldAt = Date.now() - 1740000; }); // nouvel essai dans 1 min
  }

  function overlay(id, k) {
    const { y, hist, edge, hs, sg, xMax, H, TOP } = k, res = (cdxStore[id] || {})[tfNow()];
    const out = { zones: '', marks: '', hits: [] };
    if (!res || !res.zones || !hist.length) return out;
    const f = (v) => v.toFixed(1);
    const idxOf = (t) => { let a = 0, b = hist.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (hist[m][0] <= t) a = m; else b = m - 1; } return a; };
    const xAt = (i) => edge - (Math.floor((hist.length - 1 - i) / sg) + 0.5) * hs;
    const first = hist[0][0], xLast = xAt(hist.length - 1), xNowEnd = Math.min(xMax, xLast + hs / 2); // comme CHARTS : tout s'arrête à la bougie courante, jamais sur les jeux de droite
    const rect = (x0, y0, w, h, col, fill, line) => `<rect x="${f(x0)}" y="${f(y0)}" width="${f(w)}" height="${f(Math.max(1, h))}" fill="${col}" fill-opacity="${fill}"${line ? ` stroke="${col}" stroke-opacity="${line}" stroke-width="1"` : ''}/>`;
    const text = (x, yy, s, col, anchor) => `<text x="${f(x)}" y="${f(yy)}" text-anchor="${anchor || 'start'}" style="fill:${col};font-size:10px;pointer-events:none">${s}</text>`;

    for (const z of res.zones.fvg) {
      if (z.ts < first) continue;
      const xa = xAt(idxOf(z.ts)) - hs / 2, yt = y(z.top), yb = y(z.bot);
      if (xa > xMax || yb < TOP - 40 || yt > H || xNowEnd <= 0) continue;
      const x0 = Math.max(-2, xa);
      out.zones += rect(x0, yt, Math.max(1, xNowEnd - x0), yb - yt, SESS_COL[z.sid] || SESS_COL[0], z.hit ? 0.45 : 0.35, 0);
    }

    let all = res.plans;
    if (id === 'XAUUSD' && tfNow() === 1) {
      const cut = hist[hist.length - 1][0] - WIN_DAYS * 86400; // à partir d'ici : plans du direct uniquement
      let g2s = g2sNow(hist).filter((p) => p.t0 >= cut);
      if (candleHistOn) {
        oldPlansLoad();
        all = oldPlans.filter((p) => p.t0 < cut && p.te !== null).concat(res.plans.filter((p) => p.t0 >= cut));
        g2s = oldG2s.filter((p) => p.t0 < cut).concat(g2s);
      }
      if (!candleG2sOn) g2s = []; // plans et box IFVG masqués ensemble
      g2s = g2s.filter((p) => candleSessOn[p.sid || 0]); // session éteinte : plan, box, CISD et boule masqués
      all = all.concat(g2s);
      for (const p of g2s) { // repère CISD : pointillé blanc sur les bougies, du début de la série jusqu'à la clôture qui le franchit
        const q = p.cisd;
        if (!q || q.t1 < first) continue;
        const xa = xAt(idxOf(q.t1)) - hs / 2, xb = q.t2 ? xAt(idxOf(q.t2)) + hs / 2 : xAt(idxOf(Math.min(q.t1 + 7200, hist[hist.length - 1][0]))) + hs / 2;
        if (xb < 0 || xa > xMax) continue;
        out.marks += `<line x1="${f(Math.max(-2, xa))}" x2="${f(Math.min(xb, xMax))}" y1="${f(y(q.v))}" y2="${f(y(q.v))}" stroke="#ffffff" stroke-width="1.2" stroke-dasharray="4 3" class="pc-cisd"/>`;
      }
      for (const p of g2s) { // liquidité du livre prise : Londres / PM / niveaux égaux (heures UTC-10)
        const q = p.liq;
        if (!q || q.t1 < first) continue;
        const xa = xAt(idxOf(q.t1)), xb = xAt(Math.max(0, idxOf(p.t0) - p.info.swAge)), yy = y(q.v);
        if (xb < 0 || xa > xMax || yy < TOP - 20 || yy > H) continue;
        out.marks += `<line class="pc-liq" x1="${f(Math.max(-2, xa))}" x2="${f(Math.min(xb, xMax))}" y1="${f(yy)}" y2="${f(yy)}" stroke="#35c6ff" stroke-width="1" stroke-dasharray="2 3"/>` + text(Math.max(2, xa), yy + (p.lg ? 11 : -3), q.nm, '#35c6ff', 'start');
      }
      for (const p of g2s) { // petite boule du balayage 15 min (les autres niveaux ont déjà leurs boules / étoiles) : sur l'extrême qui a déclenché le plan
        if (!p.info || p.info.sw !== '15m') continue;
        const i = Math.max(0, idxOf(p.t0) - p.info.swAge), x = xAt(i), yy = y(p.x) + (p.lg ? 3 : -3);
        if (hist[i][0] < first + 60 || x < -10 || x > xMax + 10 || yy < TOP - 20 || yy > H) continue;
        out.marks += `<circle class="pc-ball15" cx="${f(x)}" cy="${f(yy)}" r="2.5" fill="${p.lg ? '#089981' : '#f23645'}"/>`;
      }
      for (const p of g2s) { // petite box limitée à l'IFVG (de sa bougie à la bougie inverse, sans extension à droite)
        const z = p.ifvg;
        if (z.t1 < first) continue;
        const xa = xAt(idxOf(z.t1)) - hs / 2, xb = xAt(idxOf(z.t2)) + hs * 1.5; // s'arrête une bougie à droite de la bougie inverse
        if (xb < 0 || xa > xMax) continue;
        out.zones += rect(Math.max(-2, xa), y(z.top), Math.max(2, Math.min(xb, xMax) - Math.max(-2, xa)), y(z.bot) - y(z.top), p.lg ? '#00e676' : '#ff1744', 0.3, 1);
      }
    }
    const shown = all.filter((p) => p.vis && p.t0 >= first && (p.g2s || candleLotOn) && candleSessOn[p.sid || 0]); // comme le Pine : un plan apparaît après 0,5R
    const own = shown.filter((p) => p.te === null).sort((a, b) => b.t0 - a.t0)[0];
    for (const p of shown) {
      const i0 = idxOf(p.t0), xs = xAt(i0) - hs / 2;
      const xe = (p.te === null ? xLast : xAt(idxOf(p.te))) + hs / 2;
      if (xe < 0 || xs > xMax) continue;
      const R = Math.abs(p.e - p.s), x0 = Math.max(-2, xs), w = Math.max(2, Math.min(xe, xMax + 2) - x0);
      const yE = y(p.e), yS = y(p.s), yT = y(p.e + (p.lg ? 1 : -1) * R * p.pic);
      out.zones += rect(x0, Math.min(yE, yS), w, Math.abs(yS - yE), RISK_COL, 0.15, 0.45) + rect(x0, Math.min(yE, yT), w, Math.abs(yT - yE), SESS_COL[p.sid] || SESS_COL[0], 0.15, 0.45);
      const perLot = perLotOf(id, R, hist[hist.length - 1][4]), zap = p.dx || /daily|weekly/.test((p.info && p.info.sw) || '');
      const lot = (zap && !p.g2s ? '⚡ ' : '') + (p.g2s ? (p.ap ? 'G2S A+ ' : 'G2S ') : 'LOT ') + (perLot > 0 ? Math.round(RISK_USD / perLot * 100) / 100 : '-') + (p.fib && p.fib.length ? ' · F' + p.fib.join('/') : '');
      if (Math.abs(yS - yE) >= 11 && w >= lot.length * 6) out.marks += text(x0 + w / 2, (yE + yS) / 2 + 3.5, lot, 'rgba(255,255,255,0.75)', 'middle');
      out.marks += text(Math.min(x0 + w, xMax) - 2, yT - 3, '+' + p.pic.toFixed(2) + 'R', '#35c6ff', 'end');
      out.hits.push({ x0, x1: x0 + w, y0: Math.min(yE, yS, yT), y1: Math.max(yE, yS, yT), p });
      if (p !== own) continue;
      for (const tp of p.tps || []) { // objectifs du plan en cours
        const yy = y(tp.v);
        if (yy < TOP - 20 || yy > H) continue;
        out.marks += `<line class="pc-tp" x1="${f(x0)}" x2="${f(x0 + w)}" y1="${f(yy)}" y2="${f(yy)}" stroke="#ffd54f" stroke-width="1" stroke-dasharray="5 3"/>` + text(x0 + 2, yy - 3, 'TP' + tp.n, '#ffd54f', 'start');
      }
      for (let n = 0; n <= 5; n++) { // repères SL / ENTRY / 1R à 4R du plan en cours
        const v = n === 0 ? p.s : n === 1 ? p.e : p.e + (p.lg ? 1 : -1) * (n - 1) * R, yy = y(v);
        const col = n === 0 ? RISK_COL : n === 1 ? '#ffffff' : '#00d68f';
        out.marks += `<line x1="${f(x0)}" x2="${f(x0 + w)}" y1="${f(yy)}" y2="${f(yy)}" stroke="${col}" stroke-width="1"/>` + text(Math.min(x0 + w, xMax) - 2, yy + (n === 0 ? 11 : -3), n === 0 ? (zap ? '⚡ SL' : 'SL') : n === 1 ? 'ENTRY' : (n - 1) + 'R', col, 'end');
      }
    }

    const sw = res.zones.sw;
    const put = (list, hiCol, loCol, shape, r, op) => {
      for (const m of list || []) {
        if (m.t < first) continue;
        const x = xAt(idxOf(m.t));
        if (x < -10 || x > xMax + 10) continue;
        const yy = y(m.p) + (m.hi ? -r : r), col = m.hi ? hiCol : loCol;
        if (yy < TOP - 20 || yy > H) continue;
        if (shape === 'star') out.marks += `<text class="pc-star" x="${f(x)}" y="${f(yy + 5)}" text-anchor="middle" style="fill:${col};font-size:15px;pointer-events:none">&#9733;</text>`;
        else if (shape === 'dia') out.marks += `<path d="M${f(x)} ${f(yy - r)}L${f(x + r)} ${f(yy)}L${f(x)} ${f(yy + r)}L${f(x - r)} ${f(yy)}Z" fill="${col}"/>`;
        else out.marks += `<circle class="pc-ball" cx="${f(x)}" cy="${f(yy)}" r="${r}" fill="${col}" fill-opacity="${op}"/>`;
      }
    };
    put(sw.h1, '#f23645', '#089981', 'dot', 3, 0.75);
    put(sw.d, '#FF8A80', '#00E676', 'dot', 4.5, 1);
    put(sw.h4, '#FF8A80', '#00E676', 'star', 7, 1);
    put(sw.w, '#FF9800', '#2979FF', 'dot', 6, 1);
    put(sw.mn, '#FF9800', '#2979FF', 'dia', 8, 1);
    return out;
  }

  // compte à rebours de la bougie en cours, masqué si le direct est arrêté
  function countdown(id) {
    if (!SYMS[id] || !store[id] || !tfNow() || !isLive(id)) return ''; // v301 : appelé pour toutes les paires
    const list = bars(id), last = list[list.length - 1], tf = tfNow();
    if (!last || !isLive(id)) return '';
    let left = Math.ceil(last[0] + tf * 60 - now());
    if (left < 0 && left >= -2) left = 0; else if (left > tf * 60 && left <= tf * 60 + 2) left = tf * 60; // horloge à ~1 s près : le chrono ne disparaît pas au changement de bougie
    if (left < 0 || left > tf * 60) return '';
    return String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0');
  }
  const isLive = (id) => !!ws && wsId === id && live && Date.now() - lastMsg < 15000;

  // source affichée sous le nom du symbole
  function badge(id) {
    if (!SYMS[id] || !tfOk() || rp.on) return null;
    const src = SYMS[id].src;
    return liveFor(id) ? { text: 'IC + ' + src + ' ● Live', color: '#22c55e' } : { text: closed ? 'IC · ' + src + ' market closed' : 'IC · waiting ' + src + '…', color: '#8b93a3' };
  }

  // ── pilotage : connexion seulement quand le graphique 1 / 5 min d'un symbole couvert est à l'écran ──
  function wantedId() {
    const body = document.getElementById('candleBody');
    if (!body || body.classList.contains('collapsed') || document.hidden || document.body.classList.contains('focus-on') || rp.on || !tfOk()) return null;
    const id = candleCurId();
    return SYMS[id] ? id : null;
  }

  let wasId = null, lastBadge = '', seenId = null, seenAt = 0;
  const holdIC = () => false; // v301 : fichiers IC toujours lus (affichage immédiat), le direct complète la fin
  function tick() {
    for (const k in store) if (store[k].stale) rebuild(k);
    const id = wantedId();
    if (!id) {
      if (ws) disconnect();
      if (wasId) { const left = wasId; wasId = null; if (SYMS[left] && !cg.mode && !cg.pts.size) candleRedraw(left, candleViewOf(left)); }
      return;
    }
    if (id !== seenId) { seenId = id; seenAt = Date.now(); retryAt = 0; if (ws && wsId !== id) disconnect(); }
    if (wsId !== id) { if ((!wasId || Date.now() - seenAt >= DWELL_MS) && Date.now() >= retryAt) connect(id); } // 1er symbole à l'ouverture : tout de suite ; balayage rapide : après 0,8 s
    else if (!closed && Date.now() - Math.max(lastMsg, openedAt) > 45000) connect(id);
    else if (closed && Date.now() - openedAt > 60000) connect(id);
    wasId = id;
    candleHistEnsure(id); candleDayEnsure(id); // lectures limitées par ces fonctions
    runCdx(id); // plans CDX SW du 1 / 5 min (Worker, relancé seulement si les bougies changent) // 1h / 4h / 1D / 1W : historique IC tout de suite (lecture limitée par ces fonctions) // secours IC (lecture limitée par ces fonctions)
    // redessin : au plus une fois par seconde, jamais pendant un geste (rien ne bouge sous le doigt)
    const b = badge(id), label = b ? b.text : '';
    if ((dirty || label !== lastBadge || liveFor(id)) && Date.now() - lastDraw >= 950 && !cg.mode && !cg.pts.size) {
      dirty = false; lastBadge = label; lastDraw = Date.now();
      candleRedraw(id, candleViewOf(id));
    }
  }
  setInterval(tick, 250);
  document.addEventListener('visibilitychange', () => { retryAt = 0; tick(); });
  window.addEventListener('online', () => { retryAt = 0; disconnect(); });

  window.CDV = { covers: (id) => !!SYMS[id], holdIC, active, bars, tfBars, daily, overlay, countdown, badge, keys: keysOf, tail, m5: m5Live, cdx: (id) => cdxStore[id] };
})();
