// « Direct Deriv » : essai de bougies 1 et 5 min en direct avec Arii CDX SW, séparé de CHARTS.
// Le navigateur se connecte directement au flux public de Deriv : aucun appel Vercel, aucun serveur.
// Les prix restent en mémoire seulement (les conditions de l'API Deriv limitent leur stockage).
(() => {
  const URL_WS = 'wss://api.derivws.com/trading/v1/options/ws/public';
  const SYMS = { frxEURUSD: { label: 'EURUSD', dec: 5, session: 'fx' }, frxXAUUSD: { label: 'XAUUSD', dec: 2, session: 'metal' } };
  const HIST = 5000, MAX_BARS = 45000, HIST_DAYS = 21, MAX_PAGES = 60, MAX_EMPTY = 10; // seul le flux 1 min est lu ; le 5 min en est déduit
  const UP = '#00a3e0', DN = '#ffffff'; // mêmes couleurs que CHARTS
  const SESS_COL = { 0: '#787b86', 1: '#2962ff', 2: '#ff5252', 3: '#089981', 4: '#ffeb3b' }; // comme le Pine : hors session, Asia, London, NY AM, NY Lunch
  const RISK_COL = '#ff4d6d', RISK_USD = 10; // réglage TradingView : montant fixe 10 $
  const DAY_NAMES = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  const TZ = -10 * 3600; // UTC-10
  const TIME_H = 20, AXIS_FONT = '9px -apple-system, Segoe UI, Roboto, sans-serif'; // échelle des prix : largeur au plus juste
  let axisW = 36;
  const STALE_MS = 15000, DEAD_MS = 45000;

  const $ = (id) => document.getElementById(id);
  const toggle = $('derivToggle'), body = $('derivBody'), cv = $('derivCanvas'), statusEl = $('derivStatus');
  if (!toggle || !body || !cv || !statusEl) return;

  let sym = 'frxXAUUSD', tf = 1;
  let bars = [];                 // bougies 1 min [{t,o,h,l,c}] triées, t = ouverture (secondes UTC)
  const store = {};              // par symbole, en mémoire seulement : { bars, done }
  let histDone = false, pages = 0, oldReq = 0, reqId = 10;
  let cursor = 0, empties = 0;   // fin de la prochaine page ancienne ; réponses vides de suite (week-end, jour férié)
  let bbMult = 2, cdxOn = true;  // filtre Bollinger du Pine : 2.0 par défaut, 2.5, ou 0 = désactivé
  let cdx = null, cdxKey = '', cdxWant = '', cdxSeq = 0, worker = null, cdxErr = false;
  let m5Cache = [], m5Key = '';
  let ws = null, lastMsg = 0, openedAt = 0, retry = 0, retryTimer = 0;
  let skew = 0;                  // heure serveur - heure appareil (secondes)
  let market = 'wait';           // wait | live | closed | error
  let errText = '';
  const view = { span: 90, off: -4 }; // off = bougies cachées à droite (négatif = marge vide)
  let raf = 0, hits = [], down = null;

  const isOpen = () => !body.classList.contains('collapsed');
  const wanted = () => isOpen() && !document.hidden && !document.body.classList.contains('focus-on');
  const now = () => Date.now() / 1000 + skew;

  function draw() { if (!raf) raf = requestAnimationFrame(render); }

  function disconnect() {
    clearTimeout(retryTimer); retryTimer = 0;
    const old = ws; ws = null;
    if (old) { try { old.close(); } catch (e) { /* déjà fermée */ } }
  }

  function scheduleRetry(ms) {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => { retryTimer = 0; if (wanted()) connect(); }, ms);
  }

  function connect() {
    disconnect();
    if (!wanted()) return;
    let sock;
    try { sock = new WebSocket(URL_WS); } catch (e) { market = 'error'; errText = 'Connection failed'; scheduleRetry(5000); draw(); return; }
    ws = sock; lastMsg = openedAt = Date.now();
    const asked = sym;
    const keep = () => { store[asked] = { bars, done: histDone }; };
    const history = (live) => sock.send(JSON.stringify(Object.assign(
      { ticks_history: asked, style: 'candles', granularity: 60, count: HIST, end: 'latest', req_id: 1 }, live ? { subscribe: 1 } : {})));
    const more = () => { // pages plus anciennes, une à la fois, jusqu'à HIST_DAYS jours
      if (!bars.length) return;
      if (!histDone && pages < MAX_PAGES && empties < MAX_EMPTY && bars[0].t > now() - HIST_DAYS * 86400) {
        oldReq = ++reqId; pages += 1;
        sock.send(JSON.stringify({ ticks_history: asked, style: 'candles', granularity: 60, count: HIST, end: String(cursor), req_id: oldReq }));
      } else histDone = true;
      keep();
    };
    sock.onopen = () => { if (ws !== sock) return; sock.send(JSON.stringify({ time: 1 })); history(true); };
    sock.onmessage = (ev) => {
      if (ws !== sock) return;
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      lastMsg = Date.now();
      if (m.error) {
        if (m.req_id > 10) { histDone = true; keep(); } // plus d'historique ancien : on garde ce qu'on a
        else if (/closed/i.test(m.error.code + ' ' + m.error.message)) { market = 'closed'; history(false); }
        else { market = 'error'; errText = m.error.message || 'Data error'; disconnect(); scheduleRetry(15000); }
      } else if (m.msg_type === 'time') {
        skew = m.time - Date.now() / 1000;
      } else if (m.msg_type === 'candles' && Array.isArray(m.candles)) {
        const got = m.candles.map((c) => ({ t: +c.epoch, o: +c.open, h: +c.high, l: +c.low, c: +c.close }));
        if (m.req_id > 10) { // page plus ancienne : ajoutée devant
          if (m.req_id !== oldReq) return;
          const add = bars.length ? got.filter((b) => b.t < bars[0].t) : got;
          // Deriv ne renvoie rien quand « end » tombe marché fermé : on recule d'une demi-journée et on redemande
          if (add.length) { bars = add.concat(bars); cursor = bars[0].t - 1; empties = 0; } else { cursor -= 43200; empties += 1; }
          more();
        } else if (got.length) { // dernières bougies : raccordées à la mémoire si elles se chevauchent, sinon tout est rechargé (aucun trou)
          if (bars.length && got[0].t <= bars[bars.length - 1].t && got[0].t >= bars[0].t) bars = bars.filter((b) => b.t < got[0].t).concat(got);
          else { bars = got; histDone = false; }
          retry = 0; pages = 0; empties = 0; cursor = bars[0].t - 1; more();
        }
        m5Key = '';
      } else if (m.msg_type === 'ohlc' && m.ohlc) {
        const k = m.ohlc, b = { t: +k.open_time, o: +k.open, h: +k.high, l: +k.low, c: +k.close };
        if (!Number.isFinite(b.t) || !Number.isFinite(b.c)) return;
        const last = bars[bars.length - 1];
        if (last && b.t === last.t) bars[bars.length - 1] = b;
        else if (!last || b.t > last.t) {
          bars.push(b);
          if (view.off > 0 && (tf === 1 || b.t % 300 === 0)) view.off += 1; // on regarde le passé : la vue ne bouge pas
          if (bars.length > MAX_BARS) bars.shift();
          keep();
        }
        market = 'live';
        m5Key = '';
      }
      draw();
    };
    sock.onclose = () => {
      if (ws !== sock) return;
      ws = null;
      if (market !== 'closed') market = 'wait';
      retry += 1;
      scheduleRetry(market === 'closed' ? 60000 : Math.min(1000 * 2 ** (retry - 1), 15000));
      draw();
    };
  }

  function sync() {
    if (wanted()) { if (!ws && !retryTimer) connect(); }
    else if (ws || retryTimer) disconnect();
    draw();
  }

  function state() {
    if (market === 'error') return { cls: 'bad', text: errText };
    if (market === 'closed') return { cls: 'idle', text: 'Market closed' };
    if (!ws || market !== 'live') return { cls: 'idle', text: navigator.onLine === false ? 'Offline' : 'Connecting…' };
    const age = Date.now() - lastMsg;
    if (age > STALE_MS) return { cls: 'bad', text: 'No update for ' + Math.round(age / 1000) + ' s' };
    return { cls: 'ok', text: 'Live' };
  }

  const pad = (n) => String(n).padStart(2, '0');
  const hhmm = (t) => { const d = new Date((t + TZ) * 1000); return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()); };

  function niceStep(raw) {
    const p = 10 ** Math.floor(Math.log10(raw));
    return [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw);
  }

  // 5 min : bougies construites à partir des bougies 1 min
  function shown() {
    if (tf === 1) return bars;
    const last = bars[bars.length - 1];
    if (!last) return bars;
    const key = [sym, bars.length, bars[0].t, last.t, last.c, last.h, last.l].join('|');
    if (key === m5Key) return m5Cache;
    const out = [];
    for (const b of bars) {
      const t = b.t - (b.t % 300), cur = out[out.length - 1];
      if (cur && cur.t === t) { cur.h = Math.max(cur.h, b.h); cur.l = Math.min(cur.l, b.l); cur.c = b.c; }
      else out.push({ t, o: b.o, h: b.h, l: b.l, c: b.c });
    }
    m5Cache = out; m5Key = key;
    return out;
  }

  // Arii CDX SW : même moteur que le site, calculé hors du fil principal, sur les bougies CLÔTURÉES seulement (comme barstate.isconfirmed)
  const cdxId = () => sym + '|' + tf + '|' + bbMult;

  function cdxResult(msg) {
    if (msg.seq !== cdxSeq) return;
    cdxKey = msg.key; cdxWant = '';
    const zones = msg.res.zones;
    cdxErr = !zones;
    cdx = zones ? { plans: msg.res.plans || [], zones, id: msg.ck } : null;
    draw();
  }

  function cdxRun() {
    if (!cdxOn || !histDone || !bars.length || cdxWant) return;
    const data = shown();
    let end = data.length;
    if (end && data[end - 1].t + tf * 60 > now()) end -= 1; // bougie en formation exclue
    if (end < 300) return;
    const key = cdxId() + '|' + data[end - 1].t + '|' + data[0].t;
    if (key === cdxKey) return;
    if (!worker) {
      try {
        worker = new Worker('./cdx-worker.js');
        worker.onmessage = (e) => cdxResult(e.data);
        worker.onerror = () => { cdxErr = true; cdxWant = ''; worker = null; draw(); };
      } catch (e) { cdxErr = true; return; }
    }
    const pack = (a, from, to) => {
      const f = new Float64Array((to - from) * 5);
      for (let i = from, k = 0; i < to; i++) { const b = a[i]; f[k++] = b.t; f[k++] = b.o; f[k++] = b.h; f[k++] = b.l; f[k++] = b.c; }
      return f;
    };
    const bs = pack(data, Math.max(0, end - 30000), end);
    let m1 = null;
    if (tf === 5) { // confirmations 1 min : jusqu'à la fin de la dernière bougie 5 min clôturée
      const stop = data[end - 1].t + 300;
      let n = bars.length;
      while (n > 0 && bars[n - 1].t >= stop) n -= 1;
      m1 = pack(bars, 0, n);
    }
    cdxWant = key; cdxSeq += 1;
    worker.postMessage({ ck: cdxId(), key, seq: cdxSeq, bs, m1, tf: String(tf), opts: { feed: 'deriv', session: SYMS[sym].session, bbMult, winDays: 4 } }, m1 ? [bs.buffer, m1.buffer] : [bs.buffer]);
  }

  function cdxReset() { const tip = $('derivTip'); if (tip) tip.hidden = true; cdx = null; cdxKey = ''; cdxWant = ''; cdxSeq += 1; cdxErr = false; }

  function cdxText() {
    if (!cdxOn) return 'CDX SW off';
    if (cdxErr) return 'CDX SW unavailable';
    const days = bars.length ? Math.round((now() - bars[0].t) / 86400) : 0;
    if (!histDone) return 'CDX SW: loading history (' + days + ' d)';
    if (!cdx) return 'CDX SW: calculating';
    return 'CDX SW: ' + cdx.plans.filter((p) => p.vis).length + ' plans on the last 4 days (as on TradingView) · ' + days + ' d loaded';
  }

  // Dessins repris de l'indicateur Pine : FVG de session, plans (boîte de risque + gain), sweeps, journées.
  const rgba = (hex, a) => 'rgba(' + parseInt(hex.slice(1, 3), 16) + ',' + parseInt(hex.slice(3, 5), 16) + ',' + parseInt(hex.slice(5, 7), 16) + ',' + a + ')';
  const frame = (g, x0, y0, w, h, col, fill, line) => {
    g.fillStyle = rgba(col, fill); g.fillRect(x0, y0, w, h);
    if (line) { g.strokeStyle = rgba(col, line); g.lineWidth = 1; g.strokeRect(x0 + 0.5, y0 + 0.5, Math.max(0, w - 1), Math.max(0, h - 1)); }
  };
  const lotText = (p) => {
    const perLot = Math.abs(p.e - p.s) * (sym === 'frxXAUUSD' ? 100 : 100000); // f_lot du Pine
    return perLot > 0 ? String(Math.round(RISK_USD / perLot * 100) / 100) : '-';
  };
  const isZap = (p) => p.dx || /daily|weekly/.test((p.info && p.info.sw) || '');

  function drawDays(g, days, k) { // séparateurs de journée et noms des jours
    g.lineWidth = 1;
    for (let n = 0; n < days.length; n++) {
      const a = k.x(k.idxOf(days[n].t)) - k.step / 2, b = n + 1 < days.length ? k.x(k.idxOf(days[n + 1].t)) - k.step / 2 : k.lastX + k.step / 2;
      if (days[n].t < k.first || b < 0 || a > k.plotW) continue;
      g.strokeStyle = '#4a4a4a'; g.setLineDash([1, 3]); g.beginPath(); g.moveTo(Math.round(a) + 0.5, 0); g.lineTo(Math.round(a) + 0.5, k.plotH); g.stroke(); g.setLineDash([]);
      const left = Math.max(0, a), right = Math.min(k.plotW, b);
      if (right - left > 60) { g.fillStyle = '#6b6b6b'; g.textAlign = 'center'; g.fillText(DAY_NAMES[days[n].wd], (left + right) / 2, k.plotH - 8); }
    }
  }

  function drawZones(g, z, k) {
    for (const f of z.fvg) {
      if (f.ts < k.first) continue;
      const xa = k.x(k.idxOf(f.ts)) - k.step / 2;
      if (xa > k.plotW) continue;
      const yt = k.y(f.top), x0 = Math.max(0, xa);
      frame(g, x0, yt, k.plotW - x0, Math.max(1, k.y(f.bot) - yt), SESS_COL[f.sid] || SESS_COL[0], f.hit ? 0.45 : 0.35, 0);
    }
  }

  function planSpan(p, k) { // de la bougie du milieu à la fin du plan ; plan en cours : jusqu'à la bougie courante (10 bougies au moins)
    const i0 = k.idxOf(p.t0), x0 = k.x(i0) - k.step / 2;
    const x1 = p.te === null ? Math.max(k.lastX, k.x(i0 + 10)) : k.x(k.idxOf(p.te));
    return [x0, x1 + k.step / 2];
  }

  function drawPlans(g, plans, k) {
    const shownPlans = plans.filter((p) => p.vis && p.t0 >= k.first); // comme le Pine : un plan n'apparaît qu'après 0,5R
    const own = shownPlans.filter((p) => p.te === null).sort((a, b) => b.t0 - a.t0)[0];
    for (const p of shownPlans) {
      const [xs, xe] = planSpan(p, k);
      if (xe < 0 || xs > k.plotW) continue;
      const R = Math.abs(p.e - p.s), x0 = Math.max(-2, xs), w = Math.max(2, Math.min(xe, k.plotW + 2) - x0);
      const yE = k.y(p.e), yS = k.y(p.s), yT = k.y(p.e + (p.lg ? 1 : -1) * R * p.pic);
      frame(g, x0, Math.min(yE, yS), w, Math.max(1, Math.abs(yS - yE)), RISK_COL, 0.15, 0.45);
      frame(g, x0, Math.min(yE, yT), w, Math.max(1, Math.abs(yT - yE)), SESS_COL[p.sid] || SESS_COL[0], 0.15, 0.45);
      const txt = (isZap(p) ? '⚡ ' : '') + 'LOT ' + lotText(p);
      if (Math.abs(yS - yE) >= 11 && w >= g.measureText(txt).width + 6) { g.fillStyle = 'rgba(255,255,255,0.75)'; g.textAlign = 'center'; g.fillText(txt, x0 + w / 2, (yE + yS) / 2); }
      const lab = '+' + p.pic.toFixed(2) + 'R';
      g.fillStyle = '#35c6ff'; g.textAlign = 'left';
      g.fillText(lab, Math.min(x0 + w + 3, k.plotW - g.measureText(lab).width - 2), yT);
      hits.push({ x0, x1: x0 + w, y0: Math.min(yE, yS, yT), y1: Math.max(yE, yS, yT), p });
      if (p !== own) continue;
      for (let n = 0; n <= 5; n++) { // repères SL / ENTRY / 1R à 4R du plan en cours
        const v = n === 0 ? p.s : n === 1 ? p.e : p.e + (p.lg ? 1 : -1) * (n - 1) * R, yy = Math.round(k.y(v)) + 0.5;
        const col = n === 0 ? RISK_COL : n === 1 ? '#ffffff' : '#00d68f';
        g.strokeStyle = col; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, yy); g.lineTo(x0 + w, yy); g.stroke();
        const t = n === 0 ? (isZap(p) ? '⚡' : 'SL') : n === 1 ? 'ENTRY' : (n - 1) + 'R';
        g.fillStyle = col; g.textAlign = 'left'; g.fillText(t, Math.min(x0 + w + 3, k.plotW - g.measureText(t).width - 2), yy - (n === 1 ? 6 : 0));
      }
    }
  }

  // sweeps : POH (petites boules), daily, 4H (étoiles), weekly (grosses boules), monthly (losanges)
  function drawSweeps(g, sw, k) {
    const put = (list, hiCol, loCol, shape, r) => {
      for (const m of list || []) {
        if (m.t < k.first) continue;
        const xx = k.x(k.idxOf(m.t));
        if (xx < -10 || xx > k.plotW + 10) continue;
        const yy = k.y(m.p) + (m.hi ? -r : r);
        g.fillStyle = m.hi ? hiCol : loCol;
        if (shape === 'star') { g.save(); g.font = '15px sans-serif'; g.textAlign = 'center'; g.fillText('★', xx, yy); g.restore(); continue; }
        g.beginPath();
        if (shape === 'dia') { g.moveTo(xx, yy - r); g.lineTo(xx + r, yy); g.lineTo(xx, yy + r); g.lineTo(xx - r, yy); g.closePath(); }
        else g.arc(xx, yy, r, 0, Math.PI * 2);
        g.fill();
      }
    };
    put(sw.poh, 'rgba(242,54,69,0.75)', 'rgba(8,153,129,0.75)', 'dot', 3);
    put(sw.d, '#FF8A80', '#00E676', 'dot', 4.5);
    put(sw.h4, '#FF8A80', '#00E676', 'star', 7);
    put(sw.w, '#FF9800', '#2979FF', 'dot', 6);
    put(sw.mn, '#FF9800', '#2979FF', 'dia', 8);
  }

  // détail d'un plan au toucher (équivalent de l'infobulle du Pine)
  function showTip(px, py) {
    const tip = $('derivTip');
    if (!tip) return;
    const hit = hits.slice().reverse().find((h) => px >= h.x0 && px <= h.x1 && py >= h.y0 - 6 && py <= h.y1 + 6);
    if (!hit || !tip.hidden) { tip.hidden = true; return; }
    const p = hit.p, dec = SYMS[sym].dec, i = p.info || {};
    const how = p.end === 'stop' ? '🛑 stop touché' : p.end === '07h' ? '🟢 arrêté à 07h' : p.end === 'contraire' ? '🟢 arrêté (plan contraire)' : '🟢 en cours';
    const conf = (i.conf || []).join(' · ');
    const src = p.kind === 'rouge' ? 'IFVG rouge 1m (direct)' : p.kind === 'pz' ? 'Sweep + ' + conf : 'FVG jaune' + (conf ? ' · ' + conf : '');
    tip.textContent = [
      (p.lg ? '📈 LONG' : '📉 SHORT') + '  ·  ' + SYMS[sym].label + '  ·  ' + how,
      'ENTRÉE  ' + p.e.toFixed(dec),
      '🟥 STOP  ' + p.s.toFixed(dec) + '  ·  ' + p.pips.toFixed(1) + ' pips',
      'LOT  ' + lotText(p) + '  ·  risque $' + RISK_USD.toFixed(2),
      '🔝 PIC  ' + p.pic.toFixed(2) + 'R',
      (i.levels || []).length ? '📍 LIGNE  ' + i.levels.join(' · ') : '',
      '🧩 SOURCE  ' + src + (i.sw ? ' · dernier sweep : ' + i.swSide + ' ' + i.sw + ' (il y a ' + i.swAge + ' bougies)' : ''),
    ].filter(Boolean).join('\n');
    tip.hidden = false;
  }

  function render() {
    raf = 0;
    if (!isOpen()) return;
    const s = state();
    if (statusEl.textContent !== s.text) statusEl.textContent = s.text;
    statusEl.className = 'dv-status ' + s.cls;
    cdxRun();
    const info = $('derivCdxInfo');
    if (info) { const txt = cdxText(); if (info.textContent !== txt) info.textContent = txt; }

    const W = cv.clientWidth, H = cv.clientHeight, dpr = window.devicePixelRatio || 1;
    if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.font = '10px -apple-system, Segoe UI, Roboto, sans-serif';
    g.textBaseline = 'middle';
    if (!bars.length) { g.fillStyle = '#8b93a3'; g.textAlign = 'center'; g.fillText(s.text, W / 2, H / 2); return; }

    const data = shown(), GRAN = tf * 60;
    const dec = SYMS[sym].dec;
    g.font = AXIS_FONT;
    axisW = Math.ceil(g.measureText(data[data.length - 1].c.toFixed(dec)).width) + 3; // 1 px de chaque côté + le trait
    g.font = '10px -apple-system, Segoe UI, Roboto, sans-serif';
    const plotW = W - axisW, plotH = H - TIME_H, step = plotW / view.span;
    const right = data.length - view.off;       // index (exclusif) au bord droit
    const x = (i) => plotW - (right - i - 0.5) * step;
    const i0 = Math.max(0, Math.floor(right - view.span)), i1 = Math.min(data.length - 1, Math.ceil(right));
    let lo = Infinity, hi = -Infinity;
    for (let i = i0; i <= i1; i++) { lo = Math.min(lo, data[i].l); hi = Math.max(hi, data[i].h); }
    if (!(hi >= lo)) return;
    const mar = Math.max((hi - lo) * 0.08, 5 * 10 ** -dec);
    lo -= mar; hi += mar;
    const y = (p) => (hi - p) / (hi - lo) * plotH;

    g.textAlign = 'left';
    g.strokeStyle = '#1f2531'; g.lineWidth = 1;
    const ps = niceStep((hi - lo) / Math.max(2, plotH / 48));
    for (let p = Math.ceil(lo / ps) * ps; p < hi; p += ps) {
      const yy = Math.round(y(p)) + 0.5;
      g.beginPath(); g.moveTo(0, yy); g.lineTo(plotW, yy); g.stroke();
      if (yy >= 6) { g.font = AXIS_FONT; g.fillStyle = '#8b93a3'; g.fillText(p.toFixed(dec), plotW + 2, yy); } // jamais à moitié coupé en haut
    }
    g.font = '10px -apple-system, Segoe UI, Roboto, sans-serif';
    const every = [1, 5, 10, 15, 30, 60, 120, 240, 480].find((m) => m >= tf && (m / tf) * step >= 56) || 960;
    g.textAlign = 'center';
    for (let i = i0; i <= i1; i++) {
      if (Math.floor((data[i].t + TZ) / 60) % every !== 0) continue;
      const xx = x(i);
      if (xx < 16 || xx > plotW - 16) continue;
      g.fillStyle = '#8b93a3'; g.fillText(hhmm(data[i].t), xx, plotH + TIME_H / 2);
    }

    const overlay = cdxOn && cdx && cdx.id === cdxId() ? cdx : null;
    const idxOf = (t) => { let a = 0, b = data.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (data[m].t <= t) a = m; else b = m - 1; } return a; };
    const kit = { x, y, idxOf, step, plotW, lastX: x(data.length - 1), first: data[0].t };

    g.save();
    g.beginPath(); g.rect(0, 0, plotW, plotH); g.clip();
    kit.plotH = plotH; hits = [];
    if (overlay) { drawDays(g, overlay.zones.days || [], kit); drawZones(g, overlay.zones, kit); drawPlans(g, overlay.plans, kit); }
    const bw = Math.max(1, Math.floor(step * 0.7));
    for (let i = i0; i <= i1; i++) {
      const b = data[i], xx = x(i), col = b.c >= b.o ? UP : DN;
      g.fillStyle = col;
      g.fillRect(Math.round(xx) - 0.5, y(b.h), 1, Math.max(1, y(b.l) - y(b.h)));
      g.fillRect(Math.round(xx - bw / 2), y(Math.max(b.o, b.c)), bw, Math.max(1, Math.abs(y(b.o) - y(b.c))));
    }
    if (overlay && overlay.zones.sw) drawSweeps(g, overlay.zones.sw, kit);
    g.restore();

    // dernier prix + compte à rebours (masqué si le direct est arrêté)
    const last = data[data.length - 1], col = last.c >= last.o ? UP : DN;
    const yl = y(last.c), inside = yl >= 0 && yl <= plotH;
    if (inside) {
      g.strokeStyle = col; g.setLineDash([2, 3]);
      g.beginPath(); g.moveTo(0, Math.round(yl) + 0.5); g.lineTo(plotW, Math.round(yl) + 0.5); g.stroke();
      g.setLineDash([]);
    }
    const left = Math.ceil(last.t + GRAN - now());
    const showCd = s.cls === 'ok' && left >= 0 && left <= GRAN;
    const boxH = showCd ? 30 : 16;
    const top = Math.max(0, Math.min(plotH - boxH, yl - 8));
    g.font = AXIS_FONT;
    g.fillStyle = col; g.fillRect(plotW + 1, top, axisW - 1, boxH);
    g.fillStyle = col === DN ? '#0b0e14' : '#ffffff'; g.textAlign = 'left';
    g.fillText(last.c.toFixed(dec), plotW + 2, top + 8);
    if (showCd) g.fillText(pad(Math.floor(left / 60)) + ':' + pad(left % 60), plotW + 2, top + 22);
  }

  // ── gestes : glisser, pincer, molette, double toucher = recadrer ──
  const pts = new Map();
  let lastTap = 0;
  const clampView = () => {
    view.span = Math.max(20, Math.min(400, view.span));
    view.off = Math.max(-view.span * 0.6, Math.min(Math.max(0, shown().length - 10), view.off));
  };
  const spread = () => { const [a, b] = [...pts.values()]; return Math.abs(a.x - b.x) || 1; };
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    down = pts.size ? null : { x: e.clientX, y: e.clientY };
    pts.set(e.pointerId, { x: e.clientX });
    if (pts.size === 1) {
      if (e.timeStamp - lastTap < 300) { view.span = 90; view.off = -4; draw(); }
      lastTap = e.timeStamp;
    }
  });
  cv.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { down = null; const tip = $('derivTip'); if (tip) tip.hidden = true; }
    if (pts.size === 1) { view.off += (e.clientX - p.x) / ((cv.clientWidth - axisW) / view.span); p.x = e.clientX; }
    else { const before = spread(); p.x = e.clientX; view.span *= before / spread(); }
    clampView(); draw();
  });
  const release = (e) => pts.delete(e.pointerId);
  cv.addEventListener('pointerup', (e) => { if (down) { const b = cv.getBoundingClientRect(); showTip(e.clientX - b.left, e.clientY - b.top); down = null; } release(e); });
  cv.addEventListener('pointercancel', release);
  cv.addEventListener('wheel', (e) => { e.preventDefault(); view.span *= e.deltaY > 0 ? 1.15 : 1 / 1.15; clampView(); draw(); }, { passive: false });

  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') === 'true';
    toggle.setAttribute('aria-expanded', String(!open));
    body.classList.toggle('collapsed', open);
    sync();
  });
  const select = (attr, btn) => body.querySelectorAll('[' + attr + ']').forEach((b) => b.classList.toggle('active', b === btn));
  body.querySelectorAll('[data-sym]').forEach((btn) => btn.addEventListener('click', () => {
    if (btn.dataset.sym === sym || !SYMS[btn.dataset.sym]) return;
    sym = btn.dataset.sym;
    select('data-sym', btn);
    const kept = store[sym];
    bars = kept ? kept.bars : []; histDone = !!(kept && kept.done); m5Key = '';
    market = 'wait'; retry = 0; view.span = 90; view.off = -4;
    cdxReset(); disconnect(); sync();
  }));
  body.querySelectorAll('[data-tf]').forEach((btn) => btn.addEventListener('click', () => {
    if (+btn.dataset.tf === tf) return;
    tf = +btn.dataset.tf;
    select('data-tf', btn);
    view.span = 90; view.off = -4; m5Key = '';
    cdxReset(); draw();
  }));
  $('derivCdx')?.addEventListener('click', (e) => { cdxOn = !cdxOn; e.currentTarget.classList.toggle('active', cdxOn); cdxReset(); draw(); });
  $('derivBb')?.addEventListener('click', (e) => { // 2.0 -> 2.5 -> sans filtre
    bbMult = bbMult === 2 ? 2.5 : bbMult === 2.5 ? 0 : 2;
    e.currentTarget.textContent = bbMult ? 'BB ' + bbMult.toFixed(1) : 'BB off';
    e.currentTarget.classList.toggle('active', bbMult > 0);
    cdxReset(); draw();
  });

  document.addEventListener('visibilitychange', sync);
  window.addEventListener('online', () => { disconnect(); sync(); });
  window.addEventListener('resize', draw);
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] }); // mode Focus

  // une fois par seconde : compte à rebours, état, et reconnexion si le flux est muet
  setInterval(() => {
    if (!wanted()) return;
    if (ws && market !== 'closed' && Date.now() - Math.max(lastMsg, openedAt) > DEAD_MS) { market = 'wait'; connect(); }
    else if (market === 'closed' && Date.now() - openedAt > 60000) connect();
    draw();
  }, 1000);
})();
