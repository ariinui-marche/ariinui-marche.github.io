// « Direct Deriv » : essai de bougies 1 et 5 min en direct avec Arii CDX SW, séparé de CHARTS.
// Le navigateur se connecte directement au flux public de Deriv : aucun appel Vercel, aucun serveur.
// Les prix restent en mémoire seulement (les conditions de l'API Deriv limitent leur stockage).
(() => {
  const URL_WS = 'wss://api.derivws.com/trading/v1/options/ws/public';
  const SYMS = { frxEURUSD: { label: 'EURUSD', dec: 5 }, frxXAUUSD: { label: 'XAUUSD', dec: 2 } };
  const HIST = 5000, MAX_BARS = 45000, HIST_DAYS = 21, MAX_PAGES = 60, MAX_EMPTY = 10; // seul le flux 1 min est lu ; le 5 min en est déduit
  const UP = '#00a3e0', DN = '#ffffff'; // mêmes couleurs que CHARTS
  const SESS_COL = { 0: '#787b86', 1: '#2962ff', 2: '#f23645', 3: '#089981', 4: '#f5b642' }; // comme CHARTS : hors session, Asia, London, NY AM, NY Lunch
  const TZ = -10 * 3600; // UTC-10
  const AXIS_W = 62, TIME_H = 20;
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
  let raf = 0;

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
    worker.postMessage({ ck: cdxId(), key, seq: cdxSeq, bs, m1, tf: String(tf), opts: { bbMult } }, m1 ? [bs.buffer, m1.buffer] : [bs.buffer]);
  }

  function cdxReset() { cdx = null; cdxKey = ''; cdxWant = ''; cdxSeq += 1; cdxErr = false; }

  function cdxText() {
    if (!cdxOn) return 'CDX SW off';
    if (cdxErr) return 'CDX SW unavailable';
    const days = bars.length ? Math.round((now() - bars[0].t) / 86400) : 0;
    if (!histDone) return 'CDX SW: loading history (' + days + ' d)';
    if (!cdx) return 'CDX SW: calculating';
    return 'CDX SW: ' + cdx.plans.length + ' plans · ' + days + ' d of Deriv history';
  }

  // zones : mêmes couleurs que CHARTS (FVG de session, IFVG, BPR)
  function drawZones(g, z, k) {
    const zone = (ts, te, v1, v2, col, op, label) => {
      const xa = k.x(k.idxOf(ts)) - k.step / 2, xb = (te === null ? k.lastX : k.x(k.idxOf(te))) + k.step / 2;
      if (xb < 0 || xa > k.plotW) return;
      const yt = k.y(Math.max(v1, v2)), ht = Math.max(1, k.y(Math.min(v1, v2)) - yt), x0 = Math.max(0, xa), w = Math.max(1, Math.min(xb, k.plotW) - x0);
      g.globalAlpha = op; g.fillStyle = col; g.fillRect(x0, yt, w, ht); g.globalAlpha = 1;
      if (label && ht >= 14 && w >= 28) { g.fillStyle = col; g.textAlign = 'right'; g.fillText(label, x0 + w - 3, yt + ht / 2); }
    };
    for (const f of z.fvg) zone(f.ts, null, f.top, f.bot, SESS_COL[f.sid] || SESS_COL[0], 0.35, '');
    for (const o of z.ifv) zone(o.ts, null, o.ot, o.obt, o.hot ? '#f23645' : o.ib ? '#F9A825' : '#E65100', o.hot ? 0.4 : 0.14, 'IFVG');
    for (const o of z.bprs) zone(o.ts, o.te, o.ot, o.obt, o.bull ? '#00E676' : '#FF1744', 0.18, 'BPR');
  }

  function drawPlans(g, plans, k) {
    for (const p of plans) {
      const xs = k.x(k.idxOf(p.ts)) - k.step / 2, xe = (p.te === null ? k.lastX : k.x(k.idxOf(p.te))) + k.step / 2;
      if (xe < 0 || xs > k.plotW) continue;
      const x0 = Math.max(0, xs), w = Math.max(2, Math.min(xe, k.plotW) - x0), R = Math.abs(p.e - p.s);
      const yE = k.y(p.e), yS = k.y(p.s), yT = k.y(p.vis ? p.e + (p.lg ? 1 : -1) * R * Math.min(p.pic, 4) : p.e);
      const col = SESS_COL[p.sid] || SESS_COL[0];
      g.fillStyle = col;
      g.globalAlpha = 0.14; g.fillRect(x0, Math.min(yE, yS), w, Math.max(1, Math.abs(yS - yE)));
      if (p.vis) { g.globalAlpha = 0.42; g.fillRect(x0, Math.min(yE, yT), w, Math.max(1, Math.abs(yT - yE))); }
      g.globalAlpha = 1;
      g.fillStyle = '#d1d4dc'; g.fillRect(x0, yE - 0.5, w, 1);
      g.strokeStyle = col; g.lineWidth = 1; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x0, yS); g.lineTo(x0 + w, yS); g.stroke(); g.setLineDash([]);
      if (w >= 46) {
        g.fillStyle = p.sid === 1 ? '#6c8cff' : col; g.textAlign = 'left';
        g.fillText((p.lg ? 'BUY' : 'SELL') + (p.vis ? ' ' + Math.min(p.pic, 99).toFixed(1) + 'R' : ''), x0 + 4, Math.min(yE, yS, yT) - 7);
      }
    }
  }

  // boules daily et étoiles 4H (petites boules POH retirées, comme CHARTS)
  function drawSweeps(g, sw, k) {
    const mark = (m, star) => {
      const xx = k.x(k.idxOf(m.t)), yy = k.y(m.p);
      if (m.t < k.first || xx < -10 || xx > k.plotW + 10) return;
      g.fillStyle = m.hi ? '#FF8A80' : '#00E676';
      if (star) { g.save(); g.font = '15px sans-serif'; g.textAlign = 'center'; g.fillText('★', xx, yy); g.restore(); }
      else { g.beginPath(); g.arc(xx, yy, 6, 0, Math.PI * 2); g.fill(); }
    };
    for (const m of sw.d) mark(m, false);
    for (const m of sw.h4) mark(m, true);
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
    const plotW = W - AXIS_W, plotH = H - TIME_H, step = plotW / view.span;
    const right = data.length - view.off;       // index (exclusif) au bord droit
    const x = (i) => plotW - (right - i - 0.5) * step;
    const i0 = Math.max(0, Math.floor(right - view.span)), i1 = Math.min(data.length - 1, Math.ceil(right));
    let lo = Infinity, hi = -Infinity;
    for (let i = i0; i <= i1; i++) { lo = Math.min(lo, data[i].l); hi = Math.max(hi, data[i].h); }
    if (!(hi >= lo)) return;
    const dec = SYMS[sym].dec;
    const mar = Math.max((hi - lo) * 0.08, 5 * 10 ** -dec);
    lo -= mar; hi += mar;
    const y = (p) => (hi - p) / (hi - lo) * plotH;

    g.textAlign = 'left';
    g.strokeStyle = '#1f2531'; g.lineWidth = 1;
    const ps = niceStep((hi - lo) / Math.max(2, plotH / 48));
    for (let p = Math.ceil(lo / ps) * ps; p < hi; p += ps) {
      const yy = Math.round(y(p)) + 0.5;
      g.beginPath(); g.moveTo(0, yy); g.lineTo(plotW, yy); g.stroke();
      if (yy >= 6) { g.fillStyle = '#8b93a3'; g.fillText(p.toFixed(dec), plotW + 5, yy); } // jamais à moitié coupé en haut
    }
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
    if (overlay) { drawZones(g, overlay.zones, kit); drawPlans(g, overlay.plans, kit); }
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
    g.fillStyle = col; g.fillRect(plotW + 1, top, AXIS_W - 1, boxH);
    g.fillStyle = col === DN ? '#0b0e14' : '#ffffff'; g.textAlign = 'left';
    g.fillText(last.c.toFixed(dec), plotW + 5, top + 8);
    if (showCd) g.fillText(pad(Math.floor(left / 60)) + ':' + pad(left % 60), plotW + 5, top + 22);
    // entrée et stop des plans encore actifs, sur l'échelle
    if (overlay) for (const p of overlay.plans) {
      if (p.end !== null) continue;
      for (const [v, tag, bg] of [[p.e, 'E ', '#d1d4dc'], [p.s, 'SL ', SESS_COL[p.sid] || SESS_COL[0]]]) {
        const yy = y(v);
        if (yy < 8 || yy > plotH - 8 || (yy > top - 8 && yy < top + boxH + 8)) continue;
        g.fillStyle = bg; g.fillRect(plotW + 1, yy - 8, AXIS_W - 1, 16);
        g.fillStyle = bg === '#d1d4dc' || bg === '#f5b642' ? '#0b0e14' : '#ffffff'; g.fillText(tag + v.toFixed(dec), plotW + 3, yy);
      }
    }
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
    pts.set(e.pointerId, { x: e.clientX });
    if (pts.size === 1) {
      if (e.timeStamp - lastTap < 300) { view.span = 90; view.off = -4; draw(); }
      lastTap = e.timeStamp;
    }
  });
  cv.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    if (pts.size === 1) { view.off += (e.clientX - p.x) / ((cv.clientWidth - AXIS_W) / view.span); p.x = e.clientX; }
    else { const before = spread(); p.x = e.clientX; view.span *= before / spread(); }
    clampView(); draw();
  });
  const release = (e) => pts.delete(e.pointerId);
  cv.addEventListener('pointerup', release);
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
