// « Direct Deriv » : essai de bougies 1 min en direct, séparé de CHARTS.
// Le navigateur se connecte directement au flux public de Deriv : aucun appel Vercel, aucun serveur.
// Les prix restent en mémoire seulement (les conditions de l'API Deriv limitent leur stockage).
(() => {
  const URL_WS = 'wss://api.derivws.com/trading/v1/options/ws/public';
  const SYMS = { frxEURUSD: { label: 'EURUSD', dec: 5 }, frxXAUUSD: { label: 'XAUUSD', dec: 2 } };
  const GRAN = 60, HIST = 1000, MAX_BARS = 3000;
  const UP = '#00a3e0', DN = '#ffffff'; // mêmes couleurs que CHARTS
  const TZ = -10 * 3600; // UTC-10
  const AXIS_W = 62, TIME_H = 20;
  const STALE_MS = 15000, DEAD_MS = 45000;

  const $ = (id) => document.getElementById(id);
  const toggle = $('derivToggle'), body = $('derivBody'), cv = $('derivCanvas'), statusEl = $('derivStatus');
  if (!toggle || !body || !cv || !statusEl) return;

  let sym = 'frxEURUSD';
  let bars = [];                 // [{t,o,h,l,c}] triées, t = ouverture (secondes UTC)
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
    const history = (live) => sock.send(JSON.stringify(Object.assign(
      { ticks_history: asked, style: 'candles', granularity: GRAN, count: HIST, end: 'latest' }, live ? { subscribe: 1 } : {})));
    sock.onopen = () => { if (ws !== sock) return; sock.send(JSON.stringify({ time: 1 })); history(true); };
    sock.onmessage = (ev) => {
      if (ws !== sock) return;
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      lastMsg = Date.now();
      if (m.error) {
        if (/closed/i.test(m.error.code + ' ' + m.error.message)) { market = 'closed'; history(false); }
        else { market = 'error'; errText = m.error.message || 'Data error'; disconnect(); scheduleRetry(15000); }
      } else if (m.msg_type === 'time') {
        skew = m.time - Date.now() / 1000;
      } else if (m.msg_type === 'candles' && Array.isArray(m.candles)) {
        // l'historique reçu remplace tout : pas de trou après une coupure
        bars = m.candles.map((c) => ({ t: +c.epoch, o: +c.open, h: +c.high, l: +c.low, c: +c.close }));
        retry = 0;
      } else if (m.msg_type === 'ohlc' && m.ohlc) {
        const k = m.ohlc, b = { t: +k.open_time, o: +k.open, h: +k.high, l: +k.low, c: +k.close };
        if (!Number.isFinite(b.t) || !Number.isFinite(b.c)) return;
        const last = bars[bars.length - 1];
        if (last && b.t === last.t) bars[bars.length - 1] = b;
        else if (!last || b.t > last.t) {
          bars.push(b);
          if (view.off > 0) view.off += 1; // on regarde le passé : la vue ne bouge pas
          if (bars.length > MAX_BARS) bars.shift();
        }
        market = 'live';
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

  function render() {
    raf = 0;
    if (!isOpen()) return;
    const s = state();
    if (statusEl.textContent !== s.text) statusEl.textContent = s.text;
    statusEl.className = 'dv-status ' + s.cls;

    const W = cv.clientWidth, H = cv.clientHeight, dpr = window.devicePixelRatio || 1;
    if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.font = '10px -apple-system, Segoe UI, Roboto, sans-serif';
    g.textBaseline = 'middle';
    if (!bars.length) { g.fillStyle = '#8b93a3'; g.textAlign = 'center'; g.fillText(s.text, W / 2, H / 2); return; }

    const plotW = W - AXIS_W, plotH = H - TIME_H, step = plotW / view.span;
    const right = bars.length - view.off;       // index (exclusif) au bord droit
    const x = (i) => plotW - (right - i - 0.5) * step;
    const i0 = Math.max(0, Math.floor(right - view.span)), i1 = Math.min(bars.length - 1, Math.ceil(right));
    let lo = Infinity, hi = -Infinity;
    for (let i = i0; i <= i1; i++) { lo = Math.min(lo, bars[i].l); hi = Math.max(hi, bars[i].h); }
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
      g.fillStyle = '#8b93a3'; g.fillText(p.toFixed(dec), plotW + 5, yy);
    }
    const every = [1, 5, 10, 15, 30, 60, 120, 240, 480].find((m) => m * step >= 56) || 960;
    g.textAlign = 'center';
    for (let i = i0; i <= i1; i++) {
      if (Math.floor((bars[i].t + TZ) / 60) % every !== 0) continue;
      const xx = x(i);
      if (xx < 16 || xx > plotW - 16) continue;
      g.fillStyle = '#8b93a3'; g.fillText(hhmm(bars[i].t), xx, plotH + TIME_H / 2);
    }

    g.save();
    g.beginPath(); g.rect(0, 0, plotW, plotH); g.clip();
    const bw = Math.max(1, Math.floor(step * 0.7));
    for (let i = i0; i <= i1; i++) {
      const b = bars[i], xx = x(i), col = b.c >= b.o ? UP : DN;
      g.fillStyle = col;
      g.fillRect(Math.round(xx) - 0.5, y(b.h), 1, Math.max(1, y(b.l) - y(b.h)));
      g.fillRect(Math.round(xx - bw / 2), y(Math.max(b.o, b.c)), bw, Math.max(1, Math.abs(y(b.o) - y(b.c))));
    }
    g.restore();

    // dernier prix + compte à rebours (masqué si le direct est arrêté)
    const last = bars[bars.length - 1], col = last.c >= last.o ? UP : DN;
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
  }

  // ── gestes : glisser, pincer, molette, double toucher = recadrer ──
  const pts = new Map();
  let lastTap = 0;
  const clampView = () => {
    view.span = Math.max(20, Math.min(400, view.span));
    view.off = Math.max(-view.span * 0.6, Math.min(Math.max(0, bars.length - 10), view.off));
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
  body.querySelectorAll('[data-sym]').forEach((btn) => btn.addEventListener('click', () => {
    if (btn.dataset.sym === sym || !SYMS[btn.dataset.sym]) return;
    sym = btn.dataset.sym;
    body.querySelectorAll('[data-sym]').forEach((b) => b.classList.toggle('active', b === btn));
    bars = []; market = 'wait'; retry = 0; view.span = 90; view.off = -4;
    disconnect(); sync();
  }));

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
