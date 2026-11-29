// Sources officielles dédiées à une seule devise par nature
const SOURCE_CURRENCY = {
  'Bank of England': 'GBP',
  'Federal Reserve': 'USD',
  'European Central Bank': 'EUR',
  'Bank of Japan': 'JPY',
  'Reserve Bank of Australia': 'AUD',
  'Bank of Canada': 'CAD',
  'Swiss National Bank': 'CHF',
};

// ── Focus devise : la devise du prochain event High pilote la page ──
let focusMode = true; // toujours activé à l'ouverture ; l'interrupteur ne vaut que pour la session en cours
let focusCcys = [];
let lastCurrencyData;
let lastTrendData;
const focusActive = () => focusMode && focusCcys.length > 0;
const inFocus = (ccy) => !focusActive() || focusCcys.includes(ccy);

const CURRENCY_FLAGS = {
  USD: '🇺🇸', EUR: '🇪🇺', GBP: '🇬🇧', JPY: '🇯🇵',
  CHF: '🇨🇭', AUD: '🇦🇺', CAD: '🇨🇦', NZD: '🇳🇿',
};

const COUNTRY_FLAGS = {
  USD: '🇺🇸', EUR: '🇪🇺', GBP: '🇬🇧', JPY: '🇯🇵',
  AUD: '🇦🇺', NZD: '🇳🇿', CAD: '🇨🇦', CHF: '🇨🇭', CNY: '🇨🇳',
};

function scoreColor(score) {
  if (score >= 70) return 'var(--green)';
  if (score >= 45) return '#a3e635';
  if (score >= 30) return 'var(--orange)';
  return 'var(--red)';
}

async function loadJSON(path) {
  const res = await fetch(`${path}?t=${Date.now()}`);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

const CURRENCY_NAMES = {
  USD: 'US Dollar', EUR: 'Euro', GBP: 'British Pound', JPY: 'Japanese Yen',
  CHF: 'Swiss Franc', AUD: 'Australian Dollar', CAD: 'Canadian Dollar', NZD: 'New Zealand Dollar',
};

// Force Devise: live proxy déjà utilisé par TradeJournal Pro (BabyPips bloque les IPs
// cloud génériques type GitHub Actions, ce proxy Vercel est whitelisté — voir décision session)
const MARKET_DATA_URL = 'https://ariinui-api.vercel.app/api/market-data';

async function fetchMarketRaw() {
  try { const c = JSON.parse(localStorage.getItem('marketRawCache') || 'null'); if (c && Date.now() - c.t < 1800000 && c.d && Object.keys(c.d).length) return c.d; } catch (e) { /* pas de cache */ } // cache 30 min : économie du quota Vercel
  const res = await fetch(MARKET_DATA_URL);
  if (!res.ok) throw new Error(`market-data: HTTP ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(json.error);
  const d = json?.data || {};
  try { localStorage.setItem('marketRawCache', JSON.stringify({ t: Date.now(), d })); } catch (e) { /* quota */ }
  return d;
}

function computeCurrencyStrength(raw) {
  const rawCurrencies = raw?.currencies || [];

  const changes = rawCurrencies.map((c) => {
    const id = (c.id?.includes(':') ? c.id.split(':').pop() : c.id || '').toUpperCase();
    return { id, name: CURRENCY_NAMES[id] || c.name, changePct: (c.change?.indicator?.pct || 0) * 100 };
  }).filter((c) => CURRENCY_NAMES[c.id]); // garde les 8 devises forex, écarte XAU/BTC de cette section

  const pctValues = changes.map((c) => c.changePct);
  const min = Math.min(...pctValues);
  const max = Math.max(...pctValues);
  const range = max - min || 1;

  const currencies = changes
    .map((c) => ({
      id: c.id,
      name: c.name,
      score: Math.round(((c.changePct - min) / range) * 100),
      changePct: c.changePct,
      rank: 0,
    }))
    .sort((a, b) => b.score - a.score)
    .map((c, i) => ({ ...c, rank: i + 1 }));

  return { timestamp: new Date().toISOString(), currencies };
}

// ── Trend Momentum — per-currency score (0-100) + 4-tier label (Very
// Bearish/Bearish/Bullish/Very Bullish), same live/dynamic min-max scoring
// pattern as Currency Strength, but driven by price distance vs a fast SMA
// (50) and a slow SMA (200) instead of the 1D %change — using sma50/sma200
// pct already present in the same /api/market-data payload (same pairs
// array already fetched for Currency Strength — no extra proxy call).
function momentumLabel(score) {
  if (score >= 70) return 'Very Bullish';
  if (score >= 45) return 'Bullish';
  if (score >= 30) return 'Bearish';
  return 'Very Bearish';
}

function computeTrendMomentum(raw) {
  const pairs = raw?.pairs || [];
  const acc = {};
  Object.keys(CURRENCY_NAMES).forEach((code) => { acc[code] = { fast: [], slow: [] }; });

  pairs.forEach((p) => {
    const rawId = p.id || '';
    const id = (rawId.includes(':') ? rawId.split(':').pop() : rawId).toUpperCase();
    if (id.length !== 6) return; // écarte tout id qui n'est pas une paire base/quote à 3+3
    const base = id.slice(0, 3);
    const quote = id.slice(3, 6);
    const fast = p.sma50?.indicator?.pct;  // écart prix vs SMA rapide
    const slow = p.sma200?.indicator?.pct; // écart prix vs SMA lente
    // Base et quote héritent du même écart, mais en signe opposé pour la quote
    // (une paire haussière = base fort / quote faible).
    if (acc[base]) {
      if (typeof fast === 'number') acc[base].fast.push(fast);
      if (typeof slow === 'number') acc[base].slow.push(slow);
    }
    if (acc[quote]) {
      if (typeof fast === 'number') acc[quote].fast.push(-fast);
      if (typeof slow === 'number') acc[quote].slow.push(-slow);
    }
  });

  const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);

  const combined = Object.entries(acc)
    .map(([id, v]) => ({ id, name: CURRENCY_NAMES[id], fast: avg(v.fast), slow: avg(v.slow) }))
    // Fast (SMA50) pondéré plus fort que Slow (SMA200) — sinon le score bouge à peine
    // d'un rechargement à l'autre sur plusieurs jours (SMA200 quasi figée par nature).
    .map((c) => ({ ...c, raw: c.fast * 0.7 + c.slow * 0.3 }));

  const rawValues = combined.map((c) => c.raw);
  const min = Math.min(...rawValues);
  const max = Math.max(...rawValues);
  const range = max - min || 1;

  const currencies = combined
    .map((c) => ({ ...c, score: Math.round(((c.raw - min) / range) * 100), rank: 0 }))
    .sort((a, b) => b.score - a.score)
    .map((c, i) => ({ ...c, rank: i + 1 }));

  return { timestamp: new Date().toISOString(), currencies };
}

function renderTrendMomentum(data) {
  lastTrendData = data;
  const grid = document.getElementById('trendGrid');
  if (!grid) return;
  if (!data?.currencies?.length) {
    grid.innerHTML = '<div class="empty-state">Data unavailable</div>';
    return;
  }
  grid.innerHTML = data.currencies.map((c) => {
    const label = momentumLabel(c.score);
    return `
      <div class="trend-card">
        <div class="row1">
          <span><span class="flag">${CURRENCY_FLAGS[c.id] || ''}</span> <span class="id">${c.id}</span></span>
          <span class="rank">#${c.rank}</span>
        </div>
        <div class="bar-track">
          <div class="bar-fill" style="width:${c.score}%; background:${scoreColor(c.score)}"></div>
        </div>
        <div class="stats">
          <span>${c.score}/100</span>
          <span class="trend-badge" style="color:${scoreColor(c.score)}">${label}</span>
        </div>
      </div>`;
  }).join('');
  parseEmoji(grid);
}

function renderCurrencies(data) {
  lastCurrencyData = data;
  const grid = document.getElementById('currencyGrid');
  if (!data?.currencies?.length) {
    grid.innerHTML = '<div class="empty-state">Data unavailable</div>';
    return;
  }
  grid.innerHTML = data.currencies.map((c) => {
    const pctClass = c.changePct >= 0 ? 'pct-pos' : 'pct-neg';
    const pctSign = c.changePct >= 0 ? '+' : '';
    return `
      <div class="currency-card">
        <div class="row1">
          <span><span class="flag">${CURRENCY_FLAGS[c.id] || ''}</span> <span class="id">${c.id}</span></span>
          <span class="rank">#${c.rank}</span>
        </div>
        <div class="bar-track">
          <div class="bar-fill" style="width:${c.score}%; background:${scoreColor(c.score)}"></div>
        </div>
        <div class="stats">
          <span>${c.score}/100</span>
          <span class="${pctClass}">${pctSign}${c.changePct.toFixed(2)}%</span>
        </div>
      </div>`;
  }).join('');
  parseEmoji(grid);
}

function parseEmoji(el) {
  if (window.twemoji) twemoji.parse(el, { folder: 'svg', ext: '.svg' });
}

// ── Live Correlation — pick 2-3 pairs, see if they move together ────────
// Direct correlation checker: pick exactly the pairs you're considering
// trading (2 or 3) and a timeframe, see the correlation strength between
// them — avoids accidentally trading pairs that move in the same direction
// (double exposure) or missing an easy hedge.
// Data: Yahoo Finance (Pearson), fetched on demand — only when a pair or
// timeframe button is pressed, never polled — via TradeJournal Pro's
// api/live-correlation.ts (same Vercel proxy already used for Currency
// Strength above; Yahoo Finance blocks direct browser calls via CORS,
// confirmed by testing — a server proxy is required). Timeframe options
// mirror myfxbook's correlation tool (5min…1 month) — same method (Pearson
// on Yahoo Finance price data) but a different underlying feed than
// myfxbook's own broker ticks, so expect similar but not identical numbers.

const LIVE_CORR_URL = 'https://ariinui-api.vercel.app/api/live-correlation';

const CORR_TIMEFRAMES = [
  { id: '5m', label: '5 min' },
  { id: '15m', label: '15 min' },
  { id: '30m', label: '30 min' },
  { id: '1h', label: '1 hour' },
  { id: '4h', label: '4 hours' },
  { id: '1d', label: '1 day' },
  { id: '1w', label: '1 week' },
  { id: '1mo', label: '1 month' },
];

const CORR_ALL_PAIRS = [
  { id: 'EURUSD', label: 'EUR/USD', category: 'Major' },
  { id: 'GBPUSD', label: 'GBP/USD', category: 'Major' },
  { id: 'USDJPY', label: 'USD/JPY', category: 'Major' },
  { id: 'AUDUSD', label: 'AUD/USD', category: 'Major' },
  { id: 'USDCAD', label: 'USD/CAD', category: 'Major' },
  { id: 'USDCHF', label: 'USD/CHF', category: 'Major' },
  { id: 'NZDUSD', label: 'NZD/USD', category: 'Major' },
  { id: 'XAUUSD', label: 'XAU/USD', category: 'Metal' },
  { id: 'BTCUSD', label: 'BTC/USD', category: 'Crypto' },
  { id: 'ETHUSD', label: 'ETH/USD', category: 'Crypto' },
  { id: 'EURJPY', label: 'EUR/JPY', category: 'Cross' },
  { id: 'GBPJPY', label: 'GBP/JPY', category: 'Cross' },
  { id: 'EURGBP', label: 'EUR/GBP', category: 'Cross' },
  { id: 'EURAUD', label: 'EUR/AUD', category: 'Cross' },
  { id: 'EURCAD', label: 'EUR/CAD', category: 'Cross' },
  { id: 'EURCHF', label: 'EUR/CHF', category: 'Cross' },
  { id: 'EURNZD', label: 'EUR/NZD', category: 'Cross' },
  { id: 'GBPAUD', label: 'GBP/AUD', category: 'Cross' },
  { id: 'GBPCAD', label: 'GBP/CAD', category: 'Cross' },
  { id: 'GBPCHF', label: 'GBP/CHF', category: 'Cross' },
  { id: 'GBPNZD', label: 'GBP/NZD', category: 'Cross' },
  { id: 'AUDJPY', label: 'AUD/JPY', category: 'Cross' },
  { id: 'CADJPY', label: 'CAD/JPY', category: 'Cross' },
  { id: 'CHFJPY', label: 'CHF/JPY', category: 'Cross' },
  { id: 'NZDJPY', label: 'NZD/JPY', category: 'Cross' },
  { id: 'AUDCAD', label: 'AUD/CAD', category: 'Minor' },
  { id: 'AUDCHF', label: 'AUD/CHF', category: 'Minor' },
  { id: 'AUDNZD', label: 'AUD/NZD', category: 'Minor' },
  { id: 'CADCHF', label: 'CAD/CHF', category: 'Minor' },
  { id: 'NZDCAD', label: 'NZD/CAD', category: 'Minor' },
  { id: 'NZDCHF', label: 'NZD/CHF', category: 'Minor' },
];
// Symboles de CANDLE = les 31 paires + 6 indices, argent, 2 pétroles, SOL et XRP (les autres sections gardent les 31 paires)
const CANDLE_EXTRA = [['US30', 'US30', 'Index'], ['USTEC', 'US100', 'Index'], ['US500', 'US500', 'Index'], ['DE40', 'DAX 40', 'Index'], ['UK100', 'UK100', 'Index'], ['JP225', 'JP225', 'Index'],
  ['XAGUSD', 'XAG/USD', 'Metal'], ['XTIUSD', 'WTI', 'Energy'], ['XBRUSD', 'BRENT', 'Energy'], ['SOLUSD', 'SOL/USD', 'Crypto'], ['XRPUSD', 'XRP/USD', 'Crypto']].map(([id, label, category]) => ({ id, label, category }));
const CANDLE_PAIRS = CORR_ALL_PAIRS.concat(CANDLE_EXTRA);
const candleLbl = (id) => (CANDLE_PAIRS.find((p) => p.id === id) || { label: id }).label;
const CANDLE_IDX_CCY = { US30: 'USD', USTEC: 'USD', US500: 'USD', DE40: 'EUR', UK100: 'GBP', JP225: 'JPY' }; // devise des news affichées sur les indices
const candleDec = (v) => (v >= 1000 ? 2 : v >= 20 ? 3 : 5); // décimales affichées
const CORR_DEFAULT_COUNT = 10;
const CORR_MIN_SELECT = 2;
const CORR_MAX_SELECT = 3;

let corrSelected = new Set(); // empty by default — pick the exact pairs you're weighing
let corrShowAllPairs = false;
let corrTimeframe = '1d';
let corrLoading = false;
let corrError = null;
let corrCombos = null; // [{pairA,pairB,r}] from the last successful live fetch
let corrFetchSeq = 0; // guards against a stale response overwriting a newer one

function corrLevel(r) {
  if (r >= 0.7) return 'DANGER';
  if (r >= 0.4) return 'ATTENTION';
  if (r >= -0.4) return 'OK';
  if (r >= -0.7) return 'DIVERSIFIED';
  return 'HEDGE';
}

const CORR_LEVEL_COLOR = {
  DANGER: 'var(--red)', ATTENTION: 'var(--orange)', OK: '#a3e635',
  DIVERSIFIED: 'var(--green)', HEDGE: 'var(--green)',
};

// Plain-language reading of what the correlation means for trading both pairs
// at once — same phrasing logic as TradeJournal Pro's api/live-correlation.ts.
function corrAdvice(pairA, pairB, r, level) {
  const pct = Math.round(Math.abs(r) * 100);
  switch (level) {
    case 'DANGER':
      return `${pairA} and ${pairB} move in the same direction ${pct}% of the time. Opening both in the same direction doubles your real risk. Reduce size on one, or avoid holding both at once.`;
    case 'ATTENTION':
      return `Moderate correlation (${pct}%). ${pairA} and ${pairB} tend to follow each other partially. If you trade both, reduce your total exposure on the shared currency.`;
    case 'OK':
      return `${pairA} and ${pairB} move independently. You can trade both at the same time without significant double-exposure risk.`;
    case 'DIVERSIFIED':
      return `Good diversification. ${pairA} and ${pairB} tend to move in opposite directions (${pct}% opposition), which naturally reduces your overall risk.`;
    case 'HEDGE':
      return `${pairA} and ${pairB} move in opposite directions ${pct}% of the time — an excellent natural hedge. A position on each protects the other in a market shock.`;
  }
}

function corrGlobalVerdict(combos) {
  const dangers = combos.filter((c) => c.level === 'DANGER');
  const attentions = combos.filter((c) => c.level === 'ATTENTION');
  const hedges = combos.filter((c) => c.level === 'HEDGE' || c.level === 'DIVERSIFIED');
  if (dangers.length > 0) {
    const names = [...new Set(dangers.flatMap((c) => [c.a, c.b]))];
    return { text: `⚠️ Double-exposure risk on: ${names.join(', ')}. Check they don't share the same pivot currency before trading — reduce size or pick only one.`, color: 'var(--red)' };
  }
  if (attentions.length > 0) {
    return { text: 'Generally acceptable, but watch the combination(s) marked ATTENTION — adjust position size to avoid concentration.', color: 'var(--orange)' };
  }
  if (hedges.length >= Math.ceil(combos.length / 2)) {
    return { text: 'Strong natural diversification — these pairs offset each other, reducing overall drawdown in an adverse move.', color: 'var(--green)' };
  }
  return { text: 'Safe basket — all combinations are independent, you can trade them simultaneously without significant correlation risk.', color: 'var(--green)' };
}

// ── Rendering ─────────────────────────────────────────────────────────

function corrPickerHtml() {
  const visible = corrShowAllPairs ? CORR_ALL_PAIRS : CORR_ALL_PAIRS.slice(0, CORR_DEFAULT_COUNT);
  const chips = visible.map((p) => {
    const isSel = corrSelected.has(p.id);
    const isDisabled = !isSel && corrSelected.size >= CORR_MAX_SELECT;
    const cls = ['corr-chip', isSel ? 'corr-chip-selected' : '', isDisabled ? 'corr-chip-disabled' : ''].filter(Boolean).join(' ');
    return `<button type="button" class="${cls}" data-pair="${p.id}" ${isDisabled ? 'disabled' : ''}>
      <span class="corr-chip-label">${p.label}</span>
      <span class="corr-chip-cat">${p.category}</span>
    </button>`;
  }).join('');

  const selectedChips = [...corrSelected].map((id) => `<button type="button" class="corr-selected-chip" data-remove="${id}">${id} ×</button>`).join('');

  const timeframeChips = CORR_TIMEFRAMES.map((t) => `
    <button type="button" class="corr-tf-chip ${t.id === corrTimeframe ? 'corr-tf-selected' : ''}" data-tf="${t.id}">${t.label}</button>`).join('');

  return `
    <div class="corr-picker-grid">${chips}</div>
    <button type="button" id="corrShowMoreBtn" class="corr-showmore">
      ${corrShowAllPairs ? '▲ Hide extra pairs' : `▼ Show ${CORR_ALL_PAIRS.length - CORR_DEFAULT_COUNT} more pairs (crosses & minors)`}
    </button>
    <div class="corr-section-label">Timeframe</div>
    <div class="corr-tf-grid">${timeframeChips}</div>
    <div class="corr-selbar">
      <div class="corr-selbar-left">
        ${corrSelected.size === 0
          ? `<span class="corr-selbar-empty">Select ${CORR_MIN_SELECT}-${CORR_MAX_SELECT} pairs to check</span>`
          : `<span class="corr-selbar-count"><b>${corrSelected.size}</b> pair${corrSelected.size > 1 ? 's' : ''}</span><div class="corr-selected-chips">${selectedChips}</div><button type="button" id="corrClearBtn" class="corr-clear">Clear</button>`}
      </div>
    </div>`;
}

function corrResultHtml() {
  if (corrSelected.size < CORR_MIN_SELECT) return '';
  if (corrLoading) return '<div class="corr-loading">Checking correlation…</div>';
  if (corrError) return `<div class="empty-state">${corrError}</div>`;
  if (!corrCombos?.length) return '';

  const combos = corrCombos.map((c) => ({ a: c.pairA, b: c.pairB, r: c.r, rTrend: c.rTrend, level: corrLevel(c.r) }));

  const rows = combos.map((c) => `
    <div class="corr-combo-card">
      <div class="corr-r-row">
        <span class="corr-r-pairs">${c.a} × ${c.b}</span>
        <span class="corr-r-value" style="color:${CORR_LEVEL_COLOR[c.level]}">${c.r >= 0 ? '+' : ''}${c.r.toFixed(2)}</span>
        <span class="corr-r-badge" style="color:${CORR_LEVEL_COLOR[c.level]}">${c.level}</span>
      </div>
      <div class="corr-advice">${corrAdvice(c.a, c.b, c.r, c.level)}</div>
      ${typeof c.rTrend === 'number' ? `<div class="corr-trend">Trend correlation (price levels, myfxbook-style): <b>${c.rTrend >= 0 ? '+' : ''}${c.rTrend.toFixed(2)}</b> — often higher, inflated by a shared macro trend rather than real day-to-day co-movement.</div>` : ''}
    </div>`).join('');

  const verdict = combos.length > 1 ? corrGlobalVerdict(combos) : null;

  return `
    ${verdict ? `<div class="corr-verdict" style="border-color:${verdict.color};color:${verdict.color}">${verdict.text}</div>` : ''}
    ${rows}`;
}

function renderCorrelation() {
  try {
    corrRenderBody();
  } catch (err) {
    console.error('renderCorrelation failed, hiding panel', err);
    document.getElementById('corrBody').innerHTML = '<div class="empty-state">Data unavailable</div>';
  }
}

function corrRenderBody() {
  const body = document.getElementById('corrBody');
  body.innerHTML = `
    <div class="corr-intro">Pick 2 or 3 pairs and a timeframe to see how correlated they are, so you don't accidentally trade two or three pairs moving in the same direction at once. Two numbers are shown: the main one (returns-based, same method as TradingView/OANDA) is what matters for double-exposure risk; the trend one (price-level based, myfxbook-style) is shown alongside for reference — it reads higher during trending months, even between pairs that don't really move together day to day.</div>
    ${corrPickerHtml()}
    ${corrResultHtml()}
    <div class="corr-footer">Pearson correlation, Yahoo Finance, fetched live on selection · 31-pair catalog</div>`;

  corrBindPickerEvents();
}

async function corrFetchIfReady() {
  if (corrSelected.size < CORR_MIN_SELECT) {
    corrCombos = null;
    corrError = null;
    corrLoading = false;
    corrRenderBody();
    return;
  }
  const seq = ++corrFetchSeq;
  corrLoading = true;
  corrError = null;
  corrRenderBody();
  try {
    const url = `${LIVE_CORR_URL}?pairs=${[...corrSelected].join(',')}&timeframe=${corrTimeframe}`;
    const ck = 'corrCache|' + [...corrSelected].sort().join(',') + '|' + corrTimeframe; let cached = null;
    try { const c = JSON.parse(localStorage.getItem(ck) || 'null'); if (c && Date.now() - c.t < 43200000) cached = c.b; } catch (e) { /* pas de cache */ } // cache 12 h : économie du quota Vercel
    const res = cached ? { ok: true } : await fetch(url);
    const body = cached || await res.json().catch(() => ({}));
    if (!cached && res.ok) { try { localStorage.setItem(ck, JSON.stringify({ t: Date.now(), b: body })); } catch (e) { /* quota */ } }
    if (seq !== corrFetchSeq) return; // a newer selection/timeframe change superseded this request
    if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
    corrCombos = (body.combos || []).filter((c) => typeof c.r === 'number');
  } catch (err) {
    if (seq !== corrFetchSeq) return;
    console.error('Live correlation fetch failed', err);
    corrError = 'Live correlation unavailable right now — try again in a moment.';
    corrCombos = null;
  } finally {
    if (seq === corrFetchSeq) corrLoading = false;
    corrRenderBody();
  }
}

function corrBindPickerEvents() {
  const body = document.getElementById('corrBody');
  body.querySelectorAll('.corr-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.pair;
      if (corrSelected.has(id)) corrSelected.delete(id);
      else if (corrSelected.size < CORR_MAX_SELECT) corrSelected.add(id);
      corrFetchIfReady();
    });
  });
  body.querySelectorAll('[data-remove]').forEach((btn) => {
    btn.addEventListener('click', () => {
      corrSelected.delete(btn.dataset.remove);
      corrFetchIfReady();
    });
  });
  body.querySelectorAll('.corr-tf-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      corrTimeframe = btn.dataset.tf;
      corrFetchIfReady();
    });
  });
  document.getElementById('corrShowMoreBtn')?.addEventListener('click', () => {
    corrShowAllPairs = !corrShowAllPairs;
    corrRenderBody();
  });
  document.getElementById('corrClearBtn')?.addEventListener('click', () => {
    corrSelected.clear();
    corrFetchIfReady();
  });
}

document.getElementById('corrToggle')?.addEventListener('click', (e) => {
  const expanded = e.currentTarget.getAttribute('aria-expanded') === 'true';
  e.currentTarget.setAttribute('aria-expanded', String(!expanded));
  document.getElementById('corrBody').classList.toggle('collapsed', expanded);
});

// ── Charts — pick one pair, get its Daily/4H/1H TradingView charts stacked ──
// Same pair catalog as Live Correlation (CORR_ALL_PAIRS/CORR_DEFAULT_COUNT
// above). Each chart is TradingView's script-embed "Advanced Chart" widget
// (an iframe under the hood, not the TV.js container_id API that never
// worked in this project — see feedback_tradingview_charts). Charts are
// only ever created in response to a pair click, which can only happen
// once this panel is already open and visible, so there's no risk of the
// 0×0-on-hidden-container issue the lazy-loaded TradingView News widget has.

function tvSymbolFor(id) {
  if (id === 'XAUUSD') return 'OANDA:XAUUSD';
  if (id === 'BTCUSD') return 'COINBASE:BTCUSD';
  if (id === 'ETHUSD') return 'COINBASE:ETHUSD';
  return `FX:${id}`;
}

const CHART_TIMEFRAMES = [
  { interval: 'D', label: 'Daily' },
];

function chartBlockHtml(symbol, label) {
  const symbolPath = symbol.replace(':', '-');
  return `
    <div class="chart-block">
      <div class="chart-block-label">${label}</div>
      <div class="tv-chart-widget">
        <div class="tradingview-widget-container" style="height:100%;width:100%">
          <div class="tradingview-widget-container__widget" style="height:calc(100% - 32px);width:100%"></div>
          <div class="tradingview-widget-copyright"><a href="https://www.tradingview.com/symbols/${symbolPath}/" rel="noopener nofollow" target="_blank"><span class="blue-text">${symbol} chart</span></a><span class="trademark"> by TradingView</span></div>
        </div>
      </div>
    </div>`;
}

// Liste unique, une colonne : nom du symbole + bougies Daily dessinées en SVG
// (données data/daily-candles.json, mises à jour par GitHub Actions). Triées à
// l'ouverture du panneau : 2 dernières bougies clôturées (hier + avant-hier)
// haussières → baissières → autres. Un clic ouvre les graphiques TradingView.

let chartsSelectedPair = null;
let chartsCandles = null;
let chartsEco = []; // événements High + Medium du calendrier éco (lignes verticales + bulles)

// Clé de jour FX (identique à scripts/fetch-candles.mjs) : la journée bascule à 17h New York,
// la bougie est étiquetée par minuit UTC de sa date.
const CHARTS_NY = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit' });
function chartsDayKey(tsSec) {
  const p = Object.fromEntries(CHARTS_NY.formatToParts(new Date(tsSec * 1000)).map((x) => [x.type, x.value]));
  return Math.floor(Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour + 7) / 86400000) * 86400;
}

// Index des annonces High + Medium par « devise|jour FX » (lignes verticales + bulles drapeau).
const CHARTS_MAJORS = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'NZD', 'CAD', 'CHF'];
let chartsEcoIndex = new Map();
function chartsBuildEcoIndex() {
  chartsEcoIndex = new Map();
  for (const e of chartsEco) {
    const k = `${e.country}|${chartsDayKey(new Date(e.date).getTime() / 1000)}`;
    if (!chartsEcoIndex.has(k)) chartsEcoIndex.set(k, []);
    chartsEcoIndex.get(k).push(e);
  }
}
// Devises d'une paire qui comptent (XAU / BTC / ETH : seulement USD)
function chartsPairCcys(pairId) {
  if (CANDLE_IDX_CCY[pairId]) return [CANDLE_IDX_CCY[pairId]];
  return [pairId.slice(0, 3), pairId.slice(3, 6)].filter((c) => CHARTS_MAJORS.includes(c));
}
// Jours (clés de bougie) où une annonce High/Medium d'une des devises de la paire a eu lieu
function chartsEcoDays(pairId) {
  const days = new Set();
  for (const c of chartsPairCcys(pairId)) {
    for (const k of chartsEcoIndex.keys()) if (k.startsWith(c + '|')) days.add(+k.slice(4));
  }
  return days;
}

// Lignes verticales pointillées des jours d'annonces (derrière les bougies, jusqu'aux bulles).
// Un seul élément par jour ; sa position est calée sur un pixel entier (chartsSnapLines) pour un trait net.
function chartsLinesHtml(series, pairId) {
  const closed = chartsClosed(series).slice(-30);
  const days = chartsEcoDays(pairId);
  const W = 600, PAD = 8, step = (W - 2 * PAD) / closed.length;
  const spans = closed.map((c, i) => days.has(c[0])
    ? `<span class="cd-evline" data-pct="${((PAD + step * (i + 0.5)) / W * 100).toFixed(3)}"></span>` : '').join('');
  return `<div class="cd-lines">${spans}</div>`;
}
function chartsSnapLines() {
  document.querySelectorAll('.cd-lines').forEach((box) => {
    const w = box.clientWidth;
    box.querySelectorAll('.cd-evline').forEach((l) => { l.style.left = Math.round(+l.dataset.pct / 100 * w) + 'px'; });
  });
}
let chartsSnapTimer = null;
window.addEventListener('resize', () => { clearTimeout(chartsSnapTimer); chartsSnapTimer = setTimeout(chartsSnapLines, 120); });

// Bandeau de bulles drapeau sous le graphique (style TradingView) : une rangée par devise,
// bulle rouge = High, orange = Medium. Clic / toucher = infobulle avec les annonces du jour.
function chartsEvStrip(series, pairId) {
  const closed = chartsClosed(series).slice(-30);
  const ccys = chartsPairCcys(pairId);
  if (!closed.length || !ccys.length) return '';
  const W = 600, PAD = 8, step = (W - 2 * PAD) / closed.length;
  let bubbles = '';
  ccys.forEach((ccy, row) => {
    closed.forEach((c, i) => {
      const evs = chartsEcoIndex.get(`${ccy}|${c[0]}`);
      if (!evs) return;
      const high = evs.some((e) => e.impact === 'High');
      const left = ((PAD + step * (i + 0.5)) / W * 100).toFixed(2);
      bubbles += `<button type="button" class="cd-bub ${high ? 'cd-bub-high' : 'cd-bub-med'}" style="left:${left}%;--row:${row}" data-ccy="${ccy}" data-key="${c[0]}" aria-label="${ccy} announcements">${COUNTRY_FLAGS[ccy] || ''}</button>`;
    });
  });
  return `<div class="cd-evstrip" style="--rows:${ccys.length}">${bubbles}</div>`;
}

const chartsEsc = (t) => String(t).replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));

function chartsShowEvCard(bub) {
  const strip = bub.closest('.cd-evstrip');
  const had = strip.querySelector('.cd-evcard');
  strip.parentElement.parentElement.querySelectorAll('.cd-evcard').forEach((c) => c.remove());
  document.querySelectorAll('.cd-bub-on').forEach((b) => b.classList.remove('cd-bub-on'));
  if (had && had.dataset.for === bub.dataset.ccy + bub.dataset.key) return; // 2e clic = fermer
  const evs = (chartsEcoIndex.get(`${bub.dataset.ccy}|${bub.dataset.key}`) || []).slice()
    .sort((a, b) => (b.impact === 'High') - (a.impact === 'High') || new Date(a.date) - new Date(b.date));
  const day = new Date(+bub.dataset.key * 1000).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', timeZone: 'UTC' });
  const val = (l, v) => (v ? `<span>${l} <b>${chartsEsc(v)}</b></span>` : '');
  const rows = evs.slice(0, 8).map((e) => {
    const t = new Date(e.date).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const nums = val('A', e.actual) + val('F', e.forecast) + val('P', e.previous);
    return `<div class="cd-evrow"><span class="cd-evdot ${e.impact === 'High' ? 'cd-bub-high' : 'cd-bub-med'}"></span><span class="cd-evtime">${t}</span><span class="cd-evtitle">${chartsEsc(e.title)}</span>${nums ? `<div class="cd-evnums">${nums}</div>` : ''}</div>`;
  }).join('');
  const more = evs.length > 8 ? `<div class="cd-evmore">+${evs.length - 8} more</div>` : '';
  const card = document.createElement('div');
  card.className = 'cd-evcard';
  card.dataset.for = bub.dataset.ccy + bub.dataset.key;
  card.innerHTML = `<div class="cd-evhead">${COUNTRY_FLAGS[bub.dataset.ccy] || ''} ${bub.dataset.ccy} · ${day}</div>${rows}${more}`;
  strip.appendChild(card);
  if (window.twemoji) twemoji.parse(card, { folder: 'svg', ext: '.svg' });
  const w = strip.clientWidth, cw = Math.min(260, w - 16);
  card.style.width = cw + 'px';
  const center = bub.offsetLeft;
  card.style.left = Math.max(8, Math.min(center - cw / 2, w - cw - 8)) + 'px';
  bub.classList.add('cd-bub-on');
}

function chartsClosed(series) {
  // Bougie clôturée = son heure de fin réelle (c[5], 17h New York) est passée.
  // Anciennes données sans c[5] : repli sur « date UTC avant aujourd'hui ».
  const now = Date.now() / 1000;
  const todayStart = Math.floor(now / 86400) * 86400;
  return series.filter((c) => (c[5] ? c[5] <= now : c[0] < todayStart));
}

function chartsScore(id) {
  const closed = chartsClosed(chartsCandles[id] || []);
  if (closed.length < 2) return { group: 2, move: 0 };
  const a = closed[closed.length - 2];
  const b = closed[closed.length - 1];
  const bull = (c) => c[4] > c[1];
  const bear = (c) => c[4] < c[1];
  const group = bull(a) && bull(b) ? 0 : bear(a) && bear(b) ? 1 : 2;
  return { group, move: Math.abs((b[4] - a[1]) / a[1]) };
}

function chartsSvg(series, pairId) {
  const closed = chartsClosed(series).slice(-30);
  if (!closed.length) return '';
  const W = 600, H = 240, PAD = 8;
  const hi = Math.max(...closed.map((c) => c[2]));
  const lo = Math.min(...closed.map((c) => c[3]));
  const rng = hi - lo || 1;
  const y = (v) => (PAD + (1 - (v - lo) / rng) * (H - 2 * PAD)).toFixed(1);
  const step = (W - 2 * PAD) / closed.length;
  const bw = Math.max(2, step * 0.72);
  return `<svg class="cd-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">` +
    closed.map((c, i) => {
      const x = PAD + step * (i + 0.5);
      const up = c[4] >= c[1];
      const col = up ? '#26a69a' : '#ef5350';
      const top = y(Math.max(c[1], c[4]));
      const h = Math.max(1, Math.abs(y(c[1]) - y(c[4])));
      return `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${y(c[2])}" y2="${y(c[3])}" stroke="${col}" stroke-width="1.6"/>` +
        `<rect x="${(x - bw / 2).toFixed(1)}" y="${top}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" fill="${col}"/>`;
    }).join('') + '</svg>';
}

function chartsRenderList() {
  const list = document.getElementById('chartsList');
  if (!chartsCandles) {
    list.innerHTML = '<div class="charts-intro">Daily candles unavailable right now.</div>';
    return;
  }
  const rows = CORR_ALL_PAIRS
    .filter((p) => chartsCandles[p.id])
    .map((p) => ({ p, s: chartsScore(p.id) }))
    .sort((x, y) => x.s.group - y.s.group || y.s.move - x.s.move);
  const keep = candleIndex();
  list.innerHTML = rows.map(({ p, s }) => {
    const open = chartsSelectedPair === p.id;
    const cls = s.group === 0 ? 'cd-bull' : s.group === 1 ? 'cd-bear' : '';
    return `<div class="cd-row ${cls}">
      <button type="button" class="cd-head" data-pair="${p.id}" aria-expanded="${open}">
        <span class="cd-name">${p.label}</span>
      </button>
      <div class="cd-plot">
        ${chartsLinesHtml(chartsCandles[p.id], p.id)}
        <button type="button" class="cd-chart" data-pair="${p.id}" aria-label="${p.label} detail">${chartsSvg(chartsCandles[p.id], p.id)}</button>
        ${chartsEvStrip(chartsCandles[p.id], p.id)}
      </div>
      <div class="cd-detail" id="cd-detail-${p.id}"></div>
    </div>`;
  }).join('');
  if (window.twemoji) twemoji.parse(list, { folder: 'svg', ext: '.svg' });
  chartsSnapLines();
  if (chartsSelectedPair) chartsOpenDetail(chartsSelectedPair);
}

function chartsOpenDetail(id, interval = 'D', boxPrefix = 'cd-detail-') {
  const box = document.getElementById(`${boxPrefix}${id}`);
  if (!box) return;
  const symbol = tvSymbolFor(id);
  box.innerHTML = CHART_TIMEFRAMES.map((tf) => chartBlockHtml(symbol, tf.label)).join('');
  // <script> inséré via innerHTML ne s'exécute jamais : créer chaque script à la main.
  box.querySelectorAll('.tradingview-widget-container').forEach((container, i) => {
    const script = document.createElement('script');
    script.type = 'text/javascript';
    script.async = true;
    script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';
    script.text = JSON.stringify({
      allow_symbol_change: false, calendar: false, details: false, hide_side_toolbar: true,
      hide_top_toolbar: i === 0, hide_legend: i === 0, hide_volume: true, hotlist: false,
      // Daily : graphique nu (ni barre du haut, ni légende, ni volume), comme la miniature SVG
      disabled_features: ['volume_force_overlay', 'create_volume_indicator_by_default'],
      interval, locale: 'en', save_image: false, style: '1',
      symbol, theme: 'dark', timezone: 'Etc/UTC', backgroundColor: '#0F0F0F',
      gridColor: 'rgba(242, 242, 242, 0.2)', watchlist: [], withdateranges: false,
      compareSymbols: [], support_host: 'https://www.tradingview.com', studies: [], autosize: true,
    });
    container.appendChild(script);
  });
}

async function chartsLoad() {
  try {
    const res = await fetch('./data/daily-candles.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    chartsCandles = (await res.json()).pairs;
  } catch (e) {
    if (!chartsCandles) chartsCandles = null;
  }
  try {
    const r = await fetch('./data/eco-calendar.json', { cache: 'no-store' });
    const d = r.ok ? await r.json() : null;
    chartsEco = ((d && d.events) || []).filter((e) => (e.impact === 'High' || e.impact === 'Medium') && e.date);
    chartsBuildEcoIndex();
  } catch (e) { /* lignes éco facultatives */ }
  chartsRenderList();
}

document.getElementById('chartsList').addEventListener('click', (e) => {
  const bub = e.target.closest('.cd-bub');
  if (bub) { e.stopPropagation(); chartsShowEvCard(bub); return; }
  if (!e.target.closest('.cd-evcard')) {
    document.querySelectorAll('.cd-evcard').forEach((c) => c.remove());
    document.querySelectorAll('.cd-bub-on').forEach((b) => b.classList.remove('cd-bub-on'));
  }
  const btn = e.target.closest('[data-pair]');
  if (!btn) return;
  const id = btn.dataset.pair;
  const wasOpen = chartsSelectedPair === id;
  if (chartsSelectedPair) {
    const prev = document.getElementById(`cd-detail-${chartsSelectedPair}`);
    if (prev) prev.innerHTML = '';
  }
  chartsSelectedPair = wasOpen ? null : id;
  if (!wasOpen) chartsOpenDetail(id);
});

document.getElementById('chartsToggle')?.addEventListener('click', (e) => {
  const expanded = e.currentTarget.getAttribute('aria-expanded') === 'true';
  e.currentTarget.setAttribute('aria-expanded', String(!expanded));
  document.getElementById('chartsBody').classList.toggle('collapsed', expanded);
  if (!expanded) chartsLoad(); // à chaque ouverture : tri recalculé
});


let currentEvents = [];
const currentImpactFilters = new Set(); // vide = All

// ── Mini calendrier mensuel (Calendrier Économique) ─────────────────────────

function localDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const IMPACT_RANK = { High: 3, Medium: 2, Low: 1 };

const today = new Date();
let calViewYear = today.getFullYear();
let calViewMonth = today.getMonth();
let calSelectedDate = null;
let calShowAll = false;

function isThisWeek(date) {
  const day = today.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() + diffToMonday);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6, 23, 59, 59, 999);
  return date >= monday && date <= sunday;
}

// Couleur d'une case selon sa position dans le temps (semaines lundi→dimanche) :
// passé = gris clair, aujourd'hui = rouge, reste de la semaine = orange, semaine suivante = vert.
function calDayStatus(y, m, d, hasEvent) {
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diff = Math.round((new Date(y, m, d) - t0) / 86400000);
  if (diff < 0) return hasEvent ? 'cal-past' : 'cal-empty-past';
  if (diff === 0) return 'cal-today';
  if (!hasEvent) return 'cal-empty-future';
  const daysToSunday = (7 - today.getDay()) % 7; // dimanche = fin de semaine
  if (diff <= daysToSunday) return 'cal-week';
  if (diff <= daysToSunday + 7) return 'cal-nextweek';
  return '';
}

function renderEcoCalendar() {
  const el = document.getElementById('ecoCalendar');

  const visibleEvents = currentImpactFilters.size === 0
    ? currentEvents
    : currentEvents.filter((e) => e.impact === 'Holiday' || currentImpactFilters.has(e.impact));

  const dateMap = new Map();
  for (const e of visibleEvents.filter((ev) => inFocus(ev.country))) {
    const d = new Date(e.date);
    if (isNaN(d)) continue;
    const key = localDateStr(d);
    const info = dateMap.get(key) || { count: 0, impact: null };
    info.count++;
    if ((IMPACT_RANK[e.impact] || 0) > (IMPACT_RANK[info.impact] || 0)) info.impact = e.impact;
    dateMap.set(key, info);
  }

  const daysInMonth = new Date(calViewYear, calViewMonth + 1, 0).getDate();
  const firstDow = new Date(calViewYear, calViewMonth, 1).getDay();
  const startOffset = firstDow === 0 ? 6 : firstDow - 1;
  const monthLabelRaw = new Date(calViewYear, calViewMonth).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const monthLabel = monthLabelRaw.charAt(0).toUpperCase() + monthLabelRaw.slice(1);
  const todayStr = localDateStr(today);

  let cells = '';
  for (let i = 0; i < startOffset; i++) cells += '<div></div>';
  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${calViewYear}-${String(calViewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const info = dateMap.get(dateStr);
    const cls = ['cal-day'];
    cls.push(calDayStatus(calViewYear, calViewMonth, day, !!info));
    if (dateStr === todayStr) cls.push('today');
    if (dateStr === calSelectedDate) cls.push('selected');
    cells += `
      <button class="${cls.join(' ')}" data-date="${dateStr}" ${info ? `title="${info.count} event${info.count > 1 ? 's' : ''}"` : ''}>
        ${day}
      </button>`;
  }

  el.innerHTML = `
    <div class="cal-header">
      <button class="cal-nav" id="calPrev">‹</button>
      <span class="cal-month-label">${monthLabel}</span>
      <button class="cal-nav" id="calNext">›</button>
    </div>
    <div class="cal-weekdays">${['Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa', 'Di'].map((d) => `<div>${d}</div>`).join('')}</div>
    <div class="cal-grid">${cells}</div>
    <div class="cal-footer">
      ${calShowAll ? '<button class="cal-link" id="calThisWeek">8 jours</button>' : ''}
      ${(calSelectedDate || !calShowAll) ? '<button class="cal-link" id="calShowAll">Tout afficher</button>' : ''}
      ${calSelectedDate !== todayStr ? '<button class="cal-link" id="calToday">Aujourd&rsquo;hui</button>' : ''}
    </div>`;
}

document.getElementById('ecoCalendar').addEventListener('click', (e) => {
  if (e.target.closest('#calPrev')) {
    if (calViewMonth === 0) { calViewMonth = 11; calViewYear--; } else { calViewMonth--; }
  } else if (e.target.closest('#calNext')) {
    if (calViewMonth === 11) { calViewMonth = 0; calViewYear++; } else { calViewMonth++; }
  } else if (e.target.closest('#calShowAll')) {
    calSelectedDate = null;
    calShowAll = true;
  } else if (e.target.closest('#calThisWeek')) {
    calSelectedDate = null;
    calShowAll = false;
  } else if (e.target.closest('#calToday')) {
    calViewYear = today.getFullYear();
    calViewMonth = today.getMonth();
    calSelectedDate = localDateStr(today);
    calShowAll = false;
  } else {
    const dayBtn = e.target.closest('.cal-day');
    if (!dayBtn) return;
    const date = dayBtn.dataset.date;
    calSelectedDate = calSelectedDate === date ? null : date;
    calShowAll = false;
  }
  renderEcoCalendar();
  renderEvents();
});

// ── Compte à rebours vers le prochain event High (indépendant des filtres) ──

let nextHighEvent = null;

// Groupe "simultané" : le prochain High + tous les High qui sortent dans les 5 minutes qui suivent (toutes devises).
const GROUP_WINDOW_MS = 5 * 60 * 1000;
function inNextGroup(e) {
  if (!nextHighEvent || e.impact !== 'High') return false;
  const t = new Date(e.date).getTime();
  const t0 = new Date(nextHighEvent.date).getTime();
  return t >= t0 && t <= t0 + GROUP_WINDOW_MS;
}

// Après sa sortie, le groupe reste affiché (et le Focus dessus) HOLD_MS pour voir l'actual avant la bascule.
const HOLD_MS = 10 * 60 * 1000;
function findNextHighEvent() {
  const now = Date.now();
  nextHighEvent = currentEvents.find((e) => e.impact === 'High' && new Date(e.date).getTime() > now - HOLD_MS) || null;
  // Devises en focus = toutes celles qui ont un High exactement à cette heure-là
  focusCcys = nextHighEvent
    ? [...new Set(currentEvents.filter(inNextGroup).map((e) => e.country))]
    : [];
}

const FOCUS_BODIES = [['currencyToggle', 'currencyGrid'], ['trendToggle', 'trendGrid'], ['marketNewsToggle', 'marketNewsBody']];

function setFocusPanelsOpen(open) {
  for (const [toggleId, bodyId] of FOCUS_BODIES) {
    document.getElementById(toggleId)?.setAttribute('aria-expanded', String(open));
    document.getElementById(bodyId)?.classList.toggle('collapsed', !open);
  }
}

// Ré-applique le focus partout (changement de devise, interrupteur, chargement).
function renderFocusViews() {
  document.body.classList.toggle('focus-on', focusActive());
  renderCountdownStatic();
  const btn = document.getElementById('focusBtn');
  if (btn) {
    btn.classList.toggle('active', focusActive());
    btn.textContent = focusActive() ? `Focus · ${focusCcys.join('/')}` : (focusMode ? 'Focus' : 'Focus off');
    btn.setAttribute('aria-pressed', String(focusMode));
  }
  if (focusActive()) setFocusPanelsOpen(true);
  if (lastCurrencyData !== undefined) renderCurrencies(lastCurrencyData);
  if (lastTrendData !== undefined) renderTrendMomentum(lastTrendData);
  renderEcoCalendar();
  renderEvents();
  renderNews();
  renderFocusBar();
}

// Résumé d'une ligne sous le décompte : ce qui est filtré par le Focus.
function renderFocusBar() {
  const el = document.getElementById('focusBar');
  if (!el) return;
  if (!focusActive()) { el.innerHTML = ''; return; }
  const inWeek = (e) => { const d = new Date(e.date); return !isNaN(d) && isThisWeek(d); };
  const evCount = currentEvents.filter((e) => e.impact === 'High' && focusCcys.includes(e.country) && inWeek(e)).length;
  const newsCount = currentNews.filter((n) => n.currencies.some((c) => focusCcys.includes(c))).length;
  el.innerHTML = `<span class="fb-tag">Focus</span><span class="fb-ccy">${focusCcys.join(' / ')}</span>` +
    `<span class="fb-stat"><b>${evCount}</b> High cette semaine</span><span class="fb-stat"><b>${newsCount}</b> news</span>`;
}

// ── Tableau ECO (type terminal) : tous les événements des devises en Focus ──
function ecoTableHtml(rows) {
  const now = Date.now();
  const multi = !focusActive() || focusCcys.length > 1; // plusieurs devises affichées → étiquette devant le titre
  const cell = (v, cls = '') => `<span class="ct-v ${cls}">${v ? v : '–'}</span>`;
  let lastDay = null;
  const body = rows.map((e) => {
    const d = new Date(e.date);
    const dayKey = d.toDateString();
    let head = '';
    if (dayKey !== lastDay) {
      lastDay = dayKey;
      const label = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
      head = `<div class="ct-day ${calDayStatus(d.getFullYear(), d.getMonth(), d.getDate(), true)}">${label}</div>`;
    }
    const isNext = inNextGroup(e);
    const past = d.getTime() < now;
    const bm = actualVsForecast(e.actual, e.forecast);
    const impCls = ['High', 'Medium', 'Low'].includes(e.impact) ? e.impact : 'Other';
    const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    return `${head}
      <div class="ct-row${isNext ? ' ct-next' : ''}${past ? ' ct-past' : ''}${e.impact === 'Holiday' ? ' ct-holiday' : ''}">
        <span class="ct-time ${ecoTimeColorClass(d.getHours())}">${time}</span>
        <span class="ct-imp ct-imp-${impCls}" title="${e.impact}"></span>
        <span class="ct-title" title="${e.title}">${multi ? `<span class="ct-ccy">${e.country}</span>` : ''}${e.title}${isLiveWindow(e) ? `<button class="live-btn" data-date="${e.date}" data-title="${e.title.replace(/"/g, '&quot;')}">▶ Live</button>` : ''}</span>
        ${cell(e.actual, 'ct-act' + (bm !== 'neutral' ? ' ct-' + bm : ''))}
        ${cell(e.forecast)}
        ${cell(e.previous, 'ct-prev')}
      </div>`;
  }).join('');
  return `
    <div class="ct-wrap">
      <div class="ct-header"><span>Heure</span><span></span><span>Événement</span><span class="ct-r">Actual</span><span class="ct-r">Fcst</span><span class="ct-r">Prev</span></div>
      <div class="ct-body" id="ctBody">${body || '<div class="ct-empty">Aucun événement</div>'}</div>
    </div>`;
}

function renderCountdownStatic() {
  const el = document.getElementById('ecoCountdown');
  if (!nextHighEvent) {
    el.innerHTML = '';
    return;
  }
  // Tous les High qui sortent exactement à la même heure (toutes devises), pas seulement le premier
  const sims = currentEvents.filter(inNextGroup);
  const val = (label, v, cls = '') => `<span class="cd-v ${cls}"><em>${label}</em>${v ? v : '–'}</span>`;
  const fmtT = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const evLines = sims.map((e) => {
    const bm = actualVsForecast(e.actual, e.forecast);
    const offset = e.date !== nextHighEvent.date ? `<span class="cd-t">${fmtT(e.date)}</span>` : '';
    return `
      <div class="cd-ev">
        <div class="cd-ev-line">
          ${offset}
          <span class="countdown-flag">${COUNTRY_FLAGS[e.country] || '🏳️'}</span>
          <span class="countdown-ccy">${e.country}</span>
          <span class="countdown-title" title="${e.title}">${e.title}</span>
        </div>
        <div class="cd-ev-vals">
          ${val('Actual', e.actual, 'cd-act' + (bm !== 'neutral' ? ' ct-' + bm : ''))}
          ${val('Fcst', e.forecast)}
          ${val('Prev', e.previous, 'cd-prev')}
        </div>
      </div>`;
  }).join('');
  const d = new Date(nextHighEvent.date);
  const evTime = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const evDate = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  el.innerHTML = `
    <div class="cd-head">
      <span class="cd-date">${evDate}</span>
      <span class="cd-tag">Next High</span>
    </div>
    <div class="cd-body">
      <span class="countdown-at ${ecoTimeColorClass(d.getHours())}">${evTime}</span>
      <span class="cd-count">${sims.length > 1 ? sims.length + ' événements' : ''}</span>
      <span class="countdown-time" id="countdownTime">--:--:--</span>
    </div>
    <div class="cd-evlist">${evLines}</div>`;
  parseEmoji(el);
  tickCountdown();
}

let releaseHandledFor = null;
function tickCountdown() {
  if (!nextHighEvent) return;
  const diff = new Date(nextHighEvent.date).getTime() - Date.now();
  if (diff <= -HOLD_MS) {
    // Fin du maintien : bascule sur le High suivant
    findNextHighEvent();
    renderCountdownStatic();
    renderFocusViews();
    return;
  }
  const pad = (n) => String(n).padStart(2, '0');
  const timeEl = document.getElementById('countdownTime');
  if (diff <= 0) {
    // Sorti : on garde le groupe, chrono "sorti il y a" + actual en direct
    if (releaseHandledFor !== nextHighEvent.date) {
      releaseHandledFor = nextHighEvent.date;
      scheduleReleaseRefresh();
      pollLiveActuals();
      renderCountdownStatic();
      return;
    }
    const sec = Math.floor(-diff / 1000);
    if (timeEl) {
      timeEl.textContent = `SORTI +${pad(Math.floor(sec / 60))}:${pad(sec % 60)}`;
      timeEl.className = 'countdown-time cd-released';
    }
    return;
  }
  const totalSec = Math.floor(diff / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (timeEl) timeEl.textContent = `${pad(h)}:${pad(m)}:${pad(s)}`;
  if (timeEl) timeEl.className = 'countdown-time ' + (totalSec > 6 * 3600 ? 'cd-green' : totalSec > 3600 ? 'cd-orange' : 'cd-red');
}

setInterval(tickCountdown, 1000);

// ── Speaks en direct (YouTube) : lecteur sous le panneau Next High, seulement pendant la fenêtre du speak ──
const LIVE_BEFORE_MS = 10 * 60000, LIVE_AFTER_MS = 60 * 60000;
const SPEAK_RE = /\b(speaks|testifies|speech|press conference)\b/i;
// La chaîne financière est toujours en direct ; la banque centrale l'est seulement pendant ses conférences.
const LIVE_SOURCES = {
  yahoo: { label: 'Yahoo Finance', channel: 'UCEAZeUIeJs0IjQiqTCdVSIg' },
  reuters: { label: 'Reuters', channel: 'UChqUTb7kYRX8-EiaN3XFrSQ' },
  fed: { label: 'Fed', channel: 'UCAzhpt9DmG6PnHXjmJTvRGQ', ccy: 'USD' },
  boe: { label: 'BoE', channel: 'UCZ25rmSDSnjIWZxjd2-04Rg', ccy: 'GBP' },
  snb: { label: 'SNB', channel: 'UC4vQTVEqtj2orppzBkdGmyg', ccy: 'CHF' },
  ecb: { label: 'ECB', channel: 'UCXB8fM4VyQubRu3UVGhd3wA', ccy: 'EUR' },
  boj: { label: 'BoJ', channel: 'UC32Yu7NyStgmKYsXvYofPvQ', ccy: 'JPY' },
  rba: { label: 'RBA', channel: 'UCaLmgAMEglL-yGvuGzTx6ig', ccy: 'AUD' },
  boc: { label: 'BoC', channel: 'UCY4EvEbIox0M4JuEsu5OKnQ', ccy: 'CAD' },
  rbnz: { label: 'RBNZ', channel: 'UC1v0CeB83SX6Px9r5KT0NuQ', ccy: 'NZD' },
};
function isLiveWindow(e) {
  if (e.impact !== 'High' || !SPEAK_RE.test(e.title)) return false;
  const d = new Date(e.date).getTime() - Date.now();
  return d <= LIVE_BEFORE_MS && d >= -LIVE_AFTER_MS;
}
let liveKey = null, liveSrc = 'yahoo', liveDismissed = new Set(), liveRenderedKey = 'null|';
function updateLivePlayer() {
  const el = document.getElementById('livePlayer');
  if (!el) return;
  const ev = currentEvents.filter(isLiveWindow).find((e) => !liveDismissed.has(e.date + e.title)) || null;
  const key = ev ? ev.date + ev.title : null;
  const state = key + '|' + liveSrc;
  if (state === liveRenderedKey) return;
  const hadPlayer = liveRenderedKey.split('|')[0] !== 'null';
  const sameEvent = liveRenderedKey.split('|')[0] === String(key);
  liveRenderedKey = state;
  if (!ev) { liveKey = null; el.innerHTML = ''; el.classList.remove('open'); if (hadPlayer) renderEvents(); return; }
  liveKey = key;
  const srcs = Object.entries(LIVE_SOURCES).filter(([, v]) => !v.ccy || v.ccy === ev.country);
  if (!srcs.some(([id]) => id === liveSrc)) liveSrc = 'yahoo';
  const tabs = srcs.map(([id, v]) => `<button class="live-tab${id === liveSrc ? ' active' : ''}" data-src="${id}">${v.label}</button>`).join('');
  const t = new Date(ev.date).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  el.classList.add('open');
  el.innerHTML = `
    <div class="live-head"><span class="live-dot"></span><span class="live-title">LIVE · ${ev.country} ${ev.title} · ${t}</span><button class="live-close" aria-label="Fermer">✕</button></div>
    <div class="live-tabs">${tabs}</div>
    <div class="live-frame"><iframe src="https://www.youtube.com/embed/live_stream?channel=${LIVE_SOURCES[liveSrc].channel}&rel=0" title="Live" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen loading="lazy"></iframe></div>
    <div class="live-note">Si l'écran est noir, la chaîne n'est pas en direct : essaie un autre flux.</div>`;
  if (!sameEvent) renderEvents();
}
document.addEventListener('click', (e) => {
  const tab = e.target.closest('.live-tab');
  if (tab) { liveSrc = tab.dataset.src; updateLivePlayer(); return; }
  if (e.target.closest('.live-close')) { if (liveKey) liveDismissed.add(liveKey); updateLivePlayer(); return; }
  const btn = e.target.closest('.live-btn');
  if (btn) {
    liveDismissed.delete(btn.dataset.date + btn.dataset.title.replace(/&quot;/g, '"'));
    updateLivePlayer();
    document.getElementById('livePlayer')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
});
setInterval(updateLivePlayer, 5000);

function renderEvents() {
  const list = document.getElementById('ecoList');
  let filtered = currentImpactFilters.size === 0
    ? currentEvents
    : currentEvents.filter((e) => e.impact === 'Holiday' || currentImpactFilters.has(e.impact));
  if (focusActive()) filtered = filtered.filter((e) => focusCcys.includes(e.country));
  // Événements déjà passés : seuls les High restent affichés
  { const nowMs = Date.now(); const todayMs = new Date().setHours(0, 0, 0, 0); filtered = filtered.filter((e) => e.impact === 'High' || new Date(e.date).getTime() >= nowMs || (e.impact === 'Holiday' && new Date(e.date).getTime() >= todayMs)); }
  if (calSelectedDate) {
    filtered = filtered.filter((e) => {
      const d = new Date(e.date);
      return !isNaN(d) && localDateStr(d) === calSelectedDate;
    });
  } else if (!calShowAll) {
    // Par défaut : d'aujourd'hui (minuit) jusqu'à J+8
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const endMs = start.getTime() + 8 * 86400000;
    filtered = filtered.filter((e) => {
      const t = new Date(e.date).getTime();
      return !isNaN(t) && t >= start.getTime() && t < endMs;
    });
  }
  list.innerHTML = ecoTableHtml(filtered);
  parseEmoji(list);
  // Fait apparaître la ligne du prochain événement High dans la zone défilante
  const ctBody = document.getElementById('ctBody');
  const nextRow = ctBody && ctBody.querySelector('.ct-next');
  if (nextRow && !calSelectedDate) ctBody.scrollTop = Math.max(0, nextRow.offsetTop - 34); // ct-body est position:relative
}

function ecoTimeColorClass(hour) {
  if (hour >= 14 && hour < 17) return 'eco-time-blue';
  if (hour >= 22 || hour < 2) return 'eco-time-red';
  if (hour >= 2 && hour < 3) return 'eco-time-green';
  if (hour >= 3 && hour < 7) return 'eco-time-yellow';
  return 'eco-time-gray'; // 7-12, 12-14, 17-22
}

function valueColorClass(val) {
  if (!val) return '';
  const num = parseFloat(String(val).replace(/,/g, ''));
  if (isNaN(num)) return '';
  if (num > 0) return 'val-pos';
  if (num < 0) return 'val-neg';
  return 'val-zero';
}

// Triangle vert/rouge affiché à gauche d'Actual : actual bat le forecast (vert)
// ou le manque (rouge), comparaison numérique brute (pas d'interprétation par
// indicateur — même convention volontairement simpliste que valueColorClass).
function actualVsForecast(actual, forecast) {
  if (!actual || !forecast) return 'neutral';
  const a = parseFloat(String(actual).replace(/,/g, ''));
  const f = parseFloat(String(forecast).replace(/,/g, ''));
  if (isNaN(a) || isNaN(f)) return 'neutral';
  if (a > f) return 'pos';
  if (a < f) return 'neg';
  return 'neutral';
}

// ── News Marché (FXStreet + Investing.com) ──────────────────────────────────

const CCY_ALIASES = {
  EUR: ['EUR', 'Euro'],
  USD: ['USD', 'US Dollar', 'Greenback'],
  GBP: ['GBP', 'Pound', 'Sterling', 'Cable'],
  JPY: ['JPY', 'Yen'],
  CHF: ['CHF', 'Franc'],
  AUD: ['AUD', 'Aussie'],
  CAD: ['CAD', 'Loonie'],
  NZD: ['NZD', 'Kiwi'],
  XAU: ['XAU', 'Gold'],
  BTC: ['BTC', 'Bitcoin', 'Crypto', 'Cryptocurrency'],
  ETH: ['ETH', 'Ethereum'],
  OIL: ['Oil', 'Crude', 'WTI', 'Brent'],
};

function detectCurrencies(text) {
  const found = new Set();
  // Paires collées ou avec slash (AUDUSD / AUD/USD) — priorité, très fiable dans les titres forex
  for (const m of text.matchAll(/\b([A-Z]{3})\/?([A-Z]{3})\b/g)) {
    if (CCY_ALIASES[m[1]]) found.add(m[1]);
    if (CCY_ALIASES[m[2]]) found.add(m[2]);
  }
  // Alias mots (Gold, Bitcoin, Aussie, etc.) + codes isolés
  for (const [ccy, aliases] of Object.entries(CCY_ALIASES)) {
    for (const alias of aliases) {
      const re = new RegExp(`\\b${alias}\\b`, alias === alias.toUpperCase() ? '' : 'i');
      if (re.test(text)) { found.add(ccy); break; }
    }
  }
  return [...found];
}

// Heuristique par mots-clés — pas une vraie analyse sémantique. Compte les mots
// haussiers/baissiers dans le titre, prend le camp dominant. Ne distingue pas
// quel actif précis bénéficie/pâtit dans un titre mentionnant plusieurs actifs
// en sens opposés (ex. "Gold rallies on weaker dollar") — limite assumée.
const BULLISH_RE = /\b(rise|rises|rising|rose|rall(?:y|ies|ied|ying)|gain(?:s|ed|ing)?|strengthen(?:s|ed|ing)?|surge(?:s|d)?|climb(?:s|ed|ing)?|advance(?:s|d)?|jump(?:s|ed)?|rebound(?:s|ed)?|soar(?:s|ed|ing)?|higher|bulls?|bullish|outperform(?:s)?|boost(?:s|ed)?|extends? gains|hits? (?:a )?(?:new )?high|record high|strong|firmer)\b/i;
const BEARISH_RE = /\b(fall(?:s|ing)?|fell|drop(?:s|ped|ping)?|declin(?:es|ed|ing)?|weaken(?:s|ed|ing)?|slide(?:s|d)?|sliding|tumbl(?:es|ed|ing)|sink(?:s|ing)?|sank|retreat(?:s|ed|ing)?|soft(?:er)?|lower|bears?|bearish|underperform(?:s)?|slump(?:s|ed)?|plung(?:es|ed|ing)|extends? losses|hits? (?:a )?(?:new )?low|record low|weak)\b/i;

function detectSentiment(text) {
  const pos = (text.match(new RegExp(BULLISH_RE, 'gi')) || []).length;
  const neg = (text.match(new RegExp(BEARISH_RE, 'gi')) || []).length;
  if (pos > neg) return 'pos';
  if (neg > pos) return 'neg';
  return 'neutral';
}

// Tags des news — regex reprises telles quelles de KEYWORDS (trader-news/news.py) du repo MIT
// https://github.com/Jakeschincariol/day-trader-skill (commit 3d0f4ef, © Jake Schincariol).
// Seules les catégories utiles au forex / XAU / BTC sont gardées (earnings, analyst, deal,
// capital, halt = actions, écartées). Appliquées en insensible à la casse, comme dans le repo.
const NEWS_TAGS = [
  ['legal', /\blawsuit\b|\bsued\b|\bprobe\b|\binvestigation\b|\bSEC charges\b|\bantitrust\b|\bjudge\b|\bcourt\b/i],
  ['people', /\bCEO\b|\bCFO\b|\bresign|\bsteps down\b|\bappoint/i],
  ['risk', /\brecall\b|\bbankrupt|\bdefault\b|\bdelist|\bhack|\bbreach\b|\boutage\b/i],
  ['regulatory', /\bFDA\b|\bapproval\b|\bapproves\b|\bclinical\b|\bFTC\b|\bDOJ\b/i],
  ['macro', /\bFed\b|\bFOMC\b|\bCPI\b|\binflation\b|\bjobs report\b|\bpayrolls\b|\btariffs?\b|\bfutures\b/i],
];

// AJOUTS ARII (pas dans le repo) : vocabulaire forex / XAU / BTC, car les regex du repo
// ci-dessus sont écrites pour les actions et ne matchent presque aucune news forex.
// Fusionnés avec la regex du repo de la même catégorie (OU logique).
const NEWS_TAGS_FOREX = {
  macro: /\brates?\b|\brate (?:decision|hike|cut)s?\b|\bhike[sd]?\b|\bhawkish\b|\bdovish\b|\bcentral bank\b|\bBoE\b|\bBank of England\b|\bECB\b|\bBoJ\b|\bBank of Japan\b|\bRBA\b|\bRBNZ\b|\bBoC\b|\bBank of Canada\b|\bSNB\b|\bFederal Reserve\b|\bPowell\b|\bLagarde\b|\bBailey\b|\bUeda\b|\bGDP\b|\bPCE\b|\bPPI\b|\bNFP\b|\bunemployment\b|\bemployment\b|\bjobless\b|\bretail sales\b|\bPMI\b|\bmonetary policy\b|\bgilts?\b|\bTreasur(?:y|ies)\b|\bintervention\b/i,
  regulatory: /\bSEC\b|\bCFTC\b|\bETF\b|\bspot ETF\b|\bregulat(?:ion|ors?|ory)\b|\bMiCA\b|\bstablecoin\b|\bFCA\b|\bsanctions?\b|\bbill\b|\blegislation\b/i,
  risk: /\bwar\b|\bconflict\b|\bcrash\b|\bsell-?off\b|\bturmoil\b|\bcrisis\b|\bexploit\b|\bliquidation[s]?\b|\bshutdown\b|\bgeopolitical\b|\bsafe[- ]haven\b|\bvolatil(?:e|ity)\b/i,
  legal: /\bruling\b|\bsentenc(?:e|ed|ing)\b|\btrial\b|\bcharged\b|\bsettlement\b|\blegal\b|\bappeal\b/i,
  people: /\bgovernor\b|\bchair(?:man|woman)?\b|\bpresident\b|\bnominat(?:e|es|ed|ion)\b|\bsuccessor\b|\bdeputy\b|\bTrump\b|\bspeaks?\b|\bspeech\b/i,
};

function detectNewsTags(text) {
  return NEWS_TAGS.filter(([tag, re]) => re.test(text) || NEWS_TAGS_FOREX[tag].test(text)).map(([tag]) => tag);
}

let currentNews = [];
let currentNewsTag = 'all';

function loadStoredNewsFilter() {
  try {
    return localStorage.getItem('newsFilterCcy') || 'all';
  } catch {
    return 'all';
  }
}

function saveNewsFilter(ccy) {
  try {
    localStorage.setItem('newsFilterCcy', ccy);
  } catch {
    // localStorage unavailable (private browsing, storage blocked...) — not blocking
  }
}

let currentNewsFilter = loadStoredNewsFilter();

function renderNews() {
  const list = document.getElementById('newsList');
  const byCcy = focusActive()
    ? currentNews.filter((n) => n.currencies.some((c) => focusCcys.includes(c)))
    : currentNewsFilter === 'all'
      ? currentNews
      : currentNews.filter((n) => n.currencies.includes(currentNewsFilter));
  const filtered = currentNewsTag === 'all' ? byCcy : byCcy.filter((n) => n.tags.includes(currentNewsTag));

  if (!filtered.length) {
    list.innerHTML = '<div class="empty-state">Aucune news</div>';
    return;
  }

  list.innerHTML = filtered.map((n) => {
    const d = new Date(n.pubDate);
    const time = isNaN(d) ? '' : d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const dateLabel = isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' });
    const sentiment = detectSentiment(n.title);
    return `
      <a class="news-item" href="${n.link}" target="_blank" rel="noopener noreferrer">
        <div class="news-meta">
          <span class="news-source">${n.source}</span>
          <span class="news-time">${dateLabel} ${time}</span>
        </div>
        <div class="news-title news-title-${sentiment}">${n.title}</div>
        ${n.tags.length ? `<div class="news-tags">${n.tags.map((t) => `<span class="ntag-badge">${t}</span>`).join('')}</div>` : ''}
      </a>`;
  }).join('');
}

// Tous les discours (Speaks / Testifies / Speech) visant une devise précise passent en High,
// quel que soit le classement ForexFactory. Affichage seulement : les données brutes ne changent pas.
const SPEECH_RE = /\b(speaks|testifies|speech)\b/i;
function prepareEvents(events) {
  return (events || [])
    .map((e) => (SPEECH_RE.test(e.title) && COUNTRY_FLAGS[e.country] && e.impact !== 'High'
      ? { ...e, impact: 'High', impactOrig: e.impact }
      : e))
    .sort((a, b) => new Date(a.date) - new Date(b.date));
}

// Recharge seulement le calendrier (JSON statique, pas l'API BabyPips) puis ré-applique le Focus.
async function refreshEco() {
  const ecoData = await loadJSON('./data/eco-calendar.json').catch(() => null);
  if (!ecoData) return;
  currentEvents = prepareEvents(ecoData.events);
  await applyLiveActuals();
  findNextHighEvent();
  renderCountdownStatic();
  renderFocusViews();
}

// ── Actual quasi instantané : calendrier public TradingView via le proxy Vercel ──
// (le cron GitHub Actions est trop lent). Rapprochement par devise + heure ±10 min
// + forecast/previous numériquement égaux — les titres FF/TV diffèrent.
const TV_ACTUALS_URL = 'https://ariinui-api.vercel.app/api/tv-actuals';
function tvNum(s) {
  if (s == null || s === '') return null;
  const m = String(s).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  return m ? parseFloat(m[0]) : null;
}
function tvSame(ffText, tvVal) {
  const a = tvNum(ffText);
  if (a == null || tvVal == null) return null;
  return Math.abs(a - tvVal) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(tvVal));
}
function tvTokens(title) {
  const t = String(title).toLowerCase().replace(/m\/m/g, 'mom').replace(/y\/y/g, 'yoy').replace(/q\/q/g, 'qoq')
    .replace(/prices/g, 'price').split(/[^a-z0-9]+/).filter((w) => w && !['final', 'prelim', 'adv', 'flash', 'the', 'of', 'non', 'farm'].includes(w));
  return new Set(t);
}
function tvFormatLike(ev, v) {
  const ref = [ev.forecast, ev.previous].find((x) => x && tvNum(x) != null) || '';
  const m = String(ref).match(/-?\d+(?:\.(\d+))?\s*([A-Za-z%]*)/);
  return m ? `${v.toFixed(m[1] ? m[1].length : 0)}${m[2]}` : String(v);
}
// ── Actual Forex Smart Alert en direct : proxy Vercel (api/fsa-calendar), fonctionne sur mobile ──
// En cas d'échec (fetch silencieux) : TradingView prend le relais.
const FSA_RELAY_URL = 'https://ariinui-api.vercel.app/api/fsa-calendar';
let ecoFresh = false; // vrai seulement pendant les relectures programmées après une sortie de news
async function ecoFetch(url, opts) { // relais Vercel mis en cache 5 min (économie du quota) sauf relecture après une news
  const k = 'ecoC|' + url;
  if (!ecoFresh) { try { const c = JSON.parse(localStorage.getItem(k) || 'null'); if (c && Date.now() - c.t < 300000) return new Response(c.x, { status: 200 }); } catch (e) { /* pas de cache */ } }
  const r = await fetch(url, opts);
  if (r.ok) { try { localStorage.setItem(k, JSON.stringify({ t: Date.now(), x: await r.clone().text() })); } catch (e) { /* quota */ } }
  return r;
}
async function applyRelayActuals() {
  try {
    // Timeout court : sans relais (ou si Chrome attend l'autorisation réseau local), ne jamais bloquer l'affichage.
    const res = await ecoFetch(FSA_RELAY_URL, { cache: 'no-store', signal: AbortSignal.timeout(4000) });
    if (!res.ok) return false;
    const src = ((await res.json()).result || []).filter((t) => t.actual);
    let changed = false;
    for (const ev of currentEvents) {
      if (ev.actual) continue;
      const evT = new Date(ev.date).getTime();
      const evTok = tvTokens(ev.title);
      let best = null;
      for (const t of src) {
        if (t.currency !== ev.country || Math.abs(new Date(t.date).getTime() - evT) > 10 * 60000) continue;
        const f = tvSame(ev.forecast, tvNum(t.forecast)), p = tvSame(ev.previous, tvNum(t.previous));
        const tt = tvTokens(t.title);
        const score = (f ? 2 : 0) + (p ? 2 : 0) + [...evTok].filter((w) => tt.has(w)).length;
        if (score < 3) continue;
        if (!best || score > best.score) best = { t, score };
      }
      if (best) { ev.actual = best.t.actual; changed = true; }
    }
    return changed;
  } catch (e) { return false; }
}

// Renvoie true si au moins un actual a été ajouté.
async function applyLiveActuals() {
  const relayChanged = await applyRelayActuals();
  try {
    const res = await ecoFetch(`${TV_ACTUALS_URL}?hours=12`, { cache: 'no-store' });
    if (!res.ok) return relayChanged;
    const tv = ((await res.json()).result || []).filter((t) => t.actual != null);
    let changed = false;
    for (const ev of currentEvents) {
      if (ev.actual) continue;
      const evT = new Date(ev.date).getTime();
      let best = null;
      const evTok = tvTokens(ev.title);
      for (const t of tv) {
        if (t.currency !== ev.country || Math.abs(new Date(t.date).getTime() - evT) > 10 * 60000) continue;
        const f = tvSame(ev.forecast, t.forecast), p = tvSame(ev.previous, t.previous);
        const tt = tvTokens(t.title);
        const overlap = [...evTok].filter((w) => tt.has(w)).length;
        // Le précédent est souvent révisé, le titre diffère : on cumule valeurs égales + mots communs.
        const score = (f ? 2 : 0) + (p ? 2 : 0) + overlap;
        if (score < 3) continue;
        if (!best || score > best.score) best = { t, score };
      }
      if (best) { ev.actual = tvFormatLike(ev, best.t.actual); changed = true; }
    }
    return changed || relayChanged;
  } catch (e) { return relayChanged; }
}

// Pendant le maintien post-sortie : interroge le proxy toutes les 15 s tant qu'il manque un actual
// (fenêtre bornée à l'événement précis, pas un polling permanent).
let livePollTimer = null;
async function pollLiveActuals() {
  clearTimeout(livePollTimer);
  if (!nextHighEvent) return;
  const t0 = new Date(nextHighEvent.date).getTime();
  if (Date.now() > t0 + HOLD_MS) return;
  if (await applyLiveActuals()) { renderCountdownStatic(); renderEcoCalendar(); renderEvents(); }
  const missing = currentEvents.filter(inNextGroup).some((e) => !e.actual);
  if (missing) livePollTimer = setTimeout(pollLiveActuals, 15000);
}

// Pas de polling : rafraîchissements ponctuels déclenchés par un événement précis
// (sortie du High, retour sur l'app) pour voir l'actual dès qu'il est publié.
let lastEcoRefresh = Date.now();
function refreshEcoTracked() { lastEcoRefresh = Date.now(); return refreshEco(); }
function scheduleReleaseRefresh() { [60000, 300000, 600000].forEach((ms) => setTimeout(() => { ecoFresh = true; Promise.resolve(refreshEcoTracked()).finally(() => { ecoFresh = false; }); }, ms)); }
// plus de relecture du calendrier/actuals à chaque retour sur l'onglet (économie du quota Vercel)

async function loadAll() {
  try {
    const [marketRaw, ecoData, newsData] = await Promise.all([
      fetchMarketRaw().catch((err) => { console.error(err); return null; }),
      loadJSON('./data/eco-calendar.json').catch(() => null),
      loadJSON('./data/market-news.json').catch(() => null),
    ]);

    renderCurrencies(marketRaw ? computeCurrencyStrength(marketRaw) : null);
    renderTrendMomentum(marketRaw ? computeTrendMomentum(marketRaw) : null);
    renderCorrelation();

    currentEvents = prepareEvents(ecoData?.events);
    await applyLiveActuals();
    findNextHighEvent();
    renderCountdownStatic();
    renderEcoCalendar();
    renderEvents();
    updateLivePlayer();

    currentNews = (newsData?.items || [])
      .map((n) => {
        const currencies = detectCurrencies(n.title + ' ' + n.description);
        // Sources 100% dédiées à une devise par nature — tag forcé même sans
        // mot-clé explicite dans le titre (ex. un communiqué Fed technique
        // qui ne mentionne jamais littéralement "USD"/"dollar")
        const forcedCcy = SOURCE_CURRENCY[n.source];
        if (forcedCcy && !currencies.includes(forcedCcy)) currencies.push(forcedCcy);
        return { ...n, currencies, tags: detectNewsTags(n.title) };
      })
      .sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));
    renderNews();
    renderFocusViews();
  } catch (err) {
    console.error(err);
  }
}

document.getElementById('focusBtn')?.addEventListener('click', () => {
  focusMode = !focusMode;
  if (!focusMode) setFocusPanelsOpen(false);
  renderFocusViews();
});
document.getElementById('currencyToggle').addEventListener('click', (e) => {
  const expanded = e.currentTarget.getAttribute('aria-expanded') === 'true';
  e.currentTarget.setAttribute('aria-expanded', String(!expanded));
  document.getElementById('currencyGrid').classList.toggle('collapsed', expanded);
});
document.getElementById('trendToggle')?.addEventListener('click', (e) => {
  const expanded = e.currentTarget.getAttribute('aria-expanded') === 'true';
  e.currentTarget.setAttribute('aria-expanded', String(!expanded));
  document.getElementById('trendGrid').classList.toggle('collapsed', expanded);
});
document.getElementById('marketNewsToggle')?.addEventListener('click', (e) => {
  const expanded = e.currentTarget.getAttribute('aria-expanded') === 'true';
  e.currentTarget.setAttribute('aria-expanded', String(!expanded));
  document.getElementById('marketNewsBody').classList.toggle('collapsed', expanded);
});

// TradingView's embed script measures the container's rendered size once on
// load — injecting it while the panel sits under display:none (collapsed by
// default) would freeze the widget at 0×0 forever. Load it lazily, the first
// time the panel is actually opened.
let tvNewsLoaded = false;
function loadTvNewsWidget() {
  if (tvNewsLoaded) return;
  tvNewsLoaded = true;
  const container = document.getElementById('tvNewsWidget');
  container.innerHTML = `
    <div class="tradingview-widget-container">
      <div class="tradingview-widget-container__widget"></div>
      <div class="tradingview-widget-copyright"><a href="https://www.tradingview.com/news/top-providers/tradingview/" rel="noopener nofollow" target="_blank"><span class="blue-text">Top stories</span></a><span class="trademark"> by TradingView</span></div>
    </div>`;
  const script = document.createElement('script');
  script.type = 'text/javascript';
  script.async = true;
  script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-timeline.js';
  script.text = JSON.stringify({
    displayMode: 'regular',
    feedMode: 'all_symbols',
    colorTheme: 'dark',
    isTransparent: false,
    locale: 'en',
    width: '100%',
    height: '100%',
  });
  container.querySelector('.tradingview-widget-container').appendChild(script);
}
document.getElementById('tvNewsToggle')?.addEventListener('click', (e) => {
  const expanded = e.currentTarget.getAttribute('aria-expanded') === 'true';
  e.currentTarget.setAttribute('aria-expanded', String(!expanded));
  document.getElementById('tvNewsBody').classList.toggle('collapsed', expanded);
  if (expanded === false) loadTvNewsWidget();
});
document.getElementById('impactFilters').addEventListener('click', (e) => {
  const btn = e.target.closest('.filter-btn');
  if (!btn) return;
  const impact = btn.dataset.impact;
  if (impact === 'all') {
    currentImpactFilters.clear();
  } else if (currentImpactFilters.has(impact)) {
    currentImpactFilters.delete(impact);
  } else {
    currentImpactFilters.add(impact);
  }
  e.currentTarget.querySelectorAll('.filter-btn').forEach((b) => {
    const active = b.dataset.impact === 'all' ? currentImpactFilters.size === 0 : currentImpactFilters.has(b.dataset.impact);
    b.classList.toggle('active', active);
  });
  renderEcoCalendar();
  renderEvents();
});
document.getElementById('newsFilters').addEventListener('click', (e) => {
  const btn = e.target.closest('.filter-btn');
  if (!btn) return;
  e.currentTarget.querySelectorAll('.filter-btn').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  currentNewsFilter = btn.dataset.ccy;
  saveNewsFilter(currentNewsFilter);
  renderNews();
});

document.getElementById('newsTagFilters').addEventListener('click', (e) => {
  const btn = e.target.closest('.filter-btn');
  if (!btn) return;
  e.currentTarget.querySelectorAll('.filter-btn').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  currentNewsTag = btn.dataset.tag;
  renderNews();
});

// Restaure le filtre devise persisté (localStorage) sur l'état visuel des boutons
{
  const newsFiltersEl = document.getElementById('newsFilters');
  newsFiltersEl.querySelectorAll('.filter-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.ccy === currentNewsFilter);
  });
}

loadAll();

// Ebook Library — books are pre-split into per-chapter HTML fragments
// (ebooks/<id>/chapters/*.html + a chapters.json manifest) and injected
// straight into this page's own DOM (not an iframe), so reading flows
// vertically like a normal page — and so the browser's native page
// translate can actually reach the text, the way it does on ariinui.github.io.
let ebooksCache = [];
let currentBook = null;
let currentChapters = [];
let currentChapterIndex = null;
let ebookScrollSaveTimer = null;
let ebookLastScrollTop = 0;
const EBOOK_COVER_COLORS = ['#f5b642', '#22c55e', '#3b82f6', '#8b5cf6', '#ef4444', '#06b6d4'];

function ebookCoverColor(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  return EBOOK_COVER_COLORS[hash % EBOOK_COVER_COLORS.length];
}

function renderEbookShelf() {
  const container = document.getElementById('ebooksShelf');
  if (!ebooksCache.length) {
    container.innerHTML = '<div class="empty-state">No ebooks yet.</div>';
    return;
  }
  container.innerHTML = ebooksCache.map((b) => `
    <button class="ebook-card" data-id="${b.id}">
      ${b.cover
        ? `<img class="ebook-cover" src="${b.cover}" alt="">`
        : `<span class="ebook-cover" style="background:${ebookCoverColor(b.title)}">${b.title}</span>`}
      <span class="ebook-title">${b.title}</span>
      <span class="ebook-author">${b.author || ''}</span>
    </button>`).join('');
}

async function loadEbooks() {
  try {
    const data = await loadJSON('./data/ebooks.json');
    ebooksCache = data?.books || [];
  } catch (err) {
    console.error(err);
    ebooksCache = [];
  }
  renderEbookShelf();
}

function loadEbookProgress(bookId) {
  try {
    const all = JSON.parse(localStorage.getItem('ebookProgress') || '{}');
    return all[bookId] || null;
  } catch (err) {
    return null;
  }
}

function saveEbookProgress(bookId, chapterIdx, paragraphIndex) {
  try {
    const all = JSON.parse(localStorage.getItem('ebookProgress') || '{}');
    all[bookId] = { chapterIdx, paragraphIndex };
    localStorage.setItem('ebookProgress', JSON.stringify(all));
  } catch (err) {
    // localStorage unavailable (private browsing, storage blocked...) — not blocking
  }
}

function ebookBaseDir(book) {
  return book.chapters.replace(/\/chapters\.json$/, '');
}

function waitForEbookImages(container) {
  const imgs = [...container.querySelectorAll('img')];
  return Promise.all(imgs.map((img) => (img.complete ? Promise.resolve() : new Promise((resolve) => {
    img.addEventListener('load', resolve, { once: true });
    img.addEventListener('error', resolve, { once: true });
  }))));
}

// Resuming by raw scroll fraction drifts (image loading order/layout shifts
// change scrollHeight between save and restore) — anchor to the actual
// paragraph/image element at the top of the viewport instead, so "come back
// exactly where I stopped" means the same content, not just a similar %.
function ebookTopVisibleIndex(container) {
  const wrapper = container.firstElementChild;
  if (!wrapper) return 0;
  const children = wrapper.children;
  const containerTop = container.getBoundingClientRect().top;
  for (let i = 0; i < children.length; i++) {
    if (children[i].getBoundingClientRect().bottom > containerTop + 1) return i;
  }
  return Math.max(0, children.length - 1);
}

function ebookScrollToIndex(container, index) {
  const wrapper = container.firstElementChild;
  if (!wrapper || !wrapper.children.length) return;
  const target = wrapper.children[Math.min(Math.max(index, 0), wrapper.children.length - 1)];
  const containerRect = container.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  container.scrollTop += targetRect.top - containerRect.top;
}

function showChapterList() {
  currentChapterIndex = null;
  document.getElementById('ebookReaderToc').hidden = true;
  document.getElementById('ebookReaderTitle').textContent = currentBook.title;
  const body = document.getElementById('ebookReaderBody');
  body.innerHTML = `<ol class="ebook-chapter-list">${currentChapters.map((c, i) => `
    <li><button class="ebook-chapter-item" data-idx="${i}">${c.title}</button></li>`).join('')}</ol>`;
  body.scrollTop = 0;
}

async function openChapter(idx, paragraphIndex) {
  if (!currentBook || idx < 0 || idx >= currentChapters.length) return;
  currentChapterIndex = idx;
  const chapter = currentChapters[idx];
  const book = currentBook;
  const body = document.getElementById('ebookReaderBody');
  document.getElementById('ebookReaderToc').hidden = false;
  document.getElementById('ebookReaderTitle').textContent = `${book.title} — ${chapter.title}`;
  body.innerHTML = '<div class="ebook-reader-loading">Loading…</div>';
  document.querySelector('.ebook-reader-bar').classList.remove('ebook-reader-bar-hidden');
  ebookLastScrollTop = 0;

  const chapterUrl = new URL(`${ebookBaseDir(book)}/chapters/${chapter.id}.html`, location.href);

  try {
    const html = await fetch(chapterUrl).then((r) => r.text());
    // Chapter fragments use paths relative to their own chapters/ folder
    // (e.g. "../images/x.webp") — resolve them against the chapter's own
    // URL before injecting into this page.
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('img[src]').forEach((img) => {
      img.src = new URL(img.getAttribute('src'), chapterUrl).href;
    });
    // Source books (Calibre exports) mark their chapter title inconsistently
    // — sometimes a plain bold <p>, sometimes an <h2> — but it's always the
    // very first element inside the chapter's wrapping <div> (the exact split
    // point). Check that element directly instead of assuming a specific tag,
    // so every chapter's title gets centered/styled the same way instead of
    // only some of them.
    const firstEl = doc.body.firstElementChild?.firstElementChild;
    if (firstEl && /^chapter\s+\d+:/i.test(firstEl.textContent.trim())) {
      firstEl.classList.add('ebook-chapter-heading');
    }
    const nav = `
      <div class="ebook-chapter-nav">
        <button class="ebook-nav-prev"${idx === 0 ? ' disabled' : ''}>‹ Previous</button>
        <button class="ebook-nav-next"${idx === currentChapters.length - 1 ? ' disabled' : ''}>Next ›</button>
      </div>`;
    body.innerHTML = doc.body.innerHTML + nav;
  } catch (err) {
    console.error(err);
    body.innerHTML = '<div class="empty-state">Could not load this chapter.</div>';
    return;
  }

  body.scrollTop = 0;
  await waitForEbookImages(body);
  if (paragraphIndex) ebookScrollToIndex(body, paragraphIndex);
}

async function openEbookReader(book) {
  currentBook = book;
  currentChapters = [];
  currentChapterIndex = null;
  const reader = document.getElementById('ebookReader');
  const body = document.getElementById('ebookReaderBody');
  document.getElementById('ebookReaderTitle').textContent = book.title;
  document.getElementById('ebookReaderToc').hidden = true;
  body.innerHTML = '<div class="ebook-reader-loading">Loading…</div>';
  reader.classList.add('open');
  document.body.style.overflow = 'hidden';

  if (!book.chapters) {
    body.innerHTML = '<div class="empty-state">This ebook has no readable content yet.</div>';
    return;
  }

  try {
    const manifest = await loadJSON(book.chapters);
    currentChapters = manifest?.chapters || [];
  } catch (err) {
    console.error(err);
    body.innerHTML = '<div class="empty-state">Could not load this ebook.</div>';
    return;
  }

  const progress = loadEbookProgress(book.id);
  if (progress && currentChapters[progress.chapterIdx]) {
    openChapter(progress.chapterIdx, progress.paragraphIndex);
  } else if (currentChapters.length === 1) {
    // A single-chapter book has no real table of contents to show — open
    // straight into it instead of a list with one button.
    openChapter(0);
  } else {
    showChapterList();
  }
}

// A "gallery" book has no chapters/prose — just categorized screenshots.
// Reuses the same fullscreen reader shell (bar + close + image viewer) since
// the body's <img> click delegation already opens any tapped image, no new
// wiring needed beyond rendering the category sections themselves.
async function openGallery(book) {
  currentBook = book;
  currentChapters = [];
  currentChapterIndex = null;
  const reader = document.getElementById('ebookReader');
  const body = document.getElementById('ebookReaderBody');
  document.getElementById('ebookReaderTitle').textContent = book.title;
  document.getElementById('ebookReaderToc').hidden = true;
  body.innerHTML = '<div class="ebook-reader-loading">Loading…</div>';
  reader.classList.add('open');
  document.body.style.overflow = 'hidden';
  document.querySelector('.ebook-reader-bar').classList.remove('ebook-reader-bar-hidden');

  try {
    const galleryUrl = new URL(book.gallery, location.href);
    const data = await loadJSON(book.gallery);
    const categories = data?.categories || [];
    body.innerHTML = categories.map((cat) => `
      <section class="ebook-gallery-section">
        <h3 class="ebook-gallery-title">${cat.title}</h3>
        <div class="ebook-gallery-grid">
          ${cat.images.map((src) => `<img loading="lazy" src="${new URL(src, galleryUrl).href}" alt="">`).join('')}
        </div>
      </section>`).join('') || '<div class="empty-state">No photos yet.</div>';
  } catch (err) {
    console.error(err);
    body.innerHTML = '<div class="empty-state">Could not load this gallery.</div>';
    return;
  }
  body.scrollTop = 0;
}

function closeEbookReader() {
  saveEbookProgressNow();
  const reader = document.getElementById('ebookReader');
  reader.classList.remove('open');
  document.getElementById('ebookReaderBody').innerHTML = '';
  document.getElementById('ebookReaderToc').hidden = true;
  document.body.style.overflow = '';
  currentBook = null;
  currentChapters = [];
  currentChapterIndex = null;
}

// Individual chart screenshots are landscape-formatted — tapping one opens
// it in its own fullscreen viewer (separate from the reading view, which
// stays mounted underneath at its scroll position). Fullscreen + Screen
// Orientation Lock actually rotate the device on Android Chrome; browsers
// that refuse them (notably iOS Safari) silently fail here and fall back to
// the CSS `.force-landscape` rotate-the-box trick defined in styles.css.
function openEbookImage(src) {
  const viewer = document.getElementById('ebookImageViewer');
  document.getElementById('ebookImageViewerImg').src = src;
  viewer.classList.add('open');
  if (currentBook?.landscape && window.matchMedia('(max-width: 900px)').matches) {
    viewer.classList.add('force-landscape');
    viewer.requestFullscreen().then(() => screen.orientation.lock('landscape')).catch(() => {});
  }
}

function closeEbookImage() {
  const viewer = document.getElementById('ebookImageViewer');
  viewer.classList.remove('open', 'force-landscape');
  document.getElementById('ebookImageViewerImg').src = '';
  if (screen.orientation?.unlock) screen.orientation.unlock();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}

document.getElementById('ebooksShelf').addEventListener('click', (e) => {
  const card = e.target.closest('.ebook-card');
  if (!card) return;
  const book = ebooksCache.find((b) => b.id === card.dataset.id);
  if (!book) return;
  if (book.type === 'gallery') openGallery(book); else openEbookReader(book);
});
document.getElementById('ebookReaderClose').addEventListener('click', closeEbookReader);
document.getElementById('ebookReaderToc').addEventListener('click', showChapterList);
document.getElementById('ebookReaderBody').addEventListener('click', (e) => {
  const chapterBtn = e.target.closest('.ebook-chapter-item');
  if (chapterBtn) {
    openChapter(Number(chapterBtn.dataset.idx));
    return;
  }
  const prevBtn = e.target.closest('.ebook-nav-prev');
  if (prevBtn && !prevBtn.disabled) {
    openChapter(currentChapterIndex - 1);
    return;
  }
  const nextBtn = e.target.closest('.ebook-nav-next');
  if (nextBtn && !nextBtn.disabled) {
    openChapter(currentChapterIndex + 1);
    return;
  }
  const img = e.target.closest('img');
  if (img) openEbookImage(img.currentSrc || img.src);
});
document.getElementById('ebookReaderBody').addEventListener('scroll', (e) => {
  const body = e.currentTarget;

  // Hide the title bar while advancing through the text (content scrolling
  // up), bring it back when scrolling back up toward earlier content —
  // standard reader behavior (Kindle/Medium-style), frees screen space
  // while reading. Always shown near the very top so it's never hidden
  // right when a chapter opens.
  const bar = document.querySelector('.ebook-reader-bar');
  const delta = body.scrollTop - ebookLastScrollTop;
  if (body.scrollTop < 40) {
    bar.classList.remove('ebook-reader-bar-hidden');
  } else if (delta > 5) {
    bar.classList.add('ebook-reader-bar-hidden');
  } else if (delta < -5) {
    bar.classList.remove('ebook-reader-bar-hidden');
  }
  ebookLastScrollTop = body.scrollTop;

  if (!currentBook || currentChapterIndex == null) return;
  const bookId = currentBook.id;
  const idx = currentChapterIndex;
  clearTimeout(ebookScrollSaveTimer);
  ebookScrollSaveTimer = setTimeout(() => {
    saveEbookProgress(bookId, idx, ebookTopVisibleIndex(body));
  }, 300);
});

// Leaving the page/app (switching apps, closing the tab) can happen before
// the debounced scroll save above fires — save immediately in that case so
// resuming later always lands on the exact paragraph, not a slightly stale one.
function saveEbookProgressNow() {
  if (!currentBook || currentChapterIndex == null) return;
  clearTimeout(ebookScrollSaveTimer);
  saveEbookProgress(currentBook.id, currentChapterIndex, ebookTopVisibleIndex(document.getElementById('ebookReaderBody')));
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveEbookProgressNow();
});
window.addEventListener('pagehide', saveEbookProgressNow);

document.getElementById('ebookImageViewerClose').addEventListener('click', closeEbookImage);
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (document.getElementById('ebookImageViewer').classList.contains('open')) {
    closeEbookImage();
  } else {
    closeEbookReader();
  }
});
document.getElementById('ebooksToggle')?.addEventListener('click', (e) => {
  const expanded = e.currentTarget.getAttribute('aria-expanded') === 'true';
  e.currentTarget.setAttribute('aria-expanded', String(!expanded));
  document.getElementById('ebooksBody').classList.toggle('collapsed', expanded);
});

loadEbooks();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => console.error('SW registration failed', err));
  });
  // Nouvelle version déployée : le SW (skipWaiting + clients.claim) prend la main → proposer de recharger.
  if (navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (document.getElementById('updateToast')) return;
      const t = document.createElement('div');
      t.id = 'updateToast';
      t.className = 'update-toast';
      t.innerHTML = '<span>Nouvelle version disponible</span><button type="button">Recharger</button>';
      t.querySelector('button').addEventListener('click', () => location.reload());
      document.body.appendChild(t);
    });
  }
}

// ===== CANDLE : bougies POH (14h / 15h-17h / 22h / 02h, heure UTC-10) des symboles de Charts =====
let candlePoh = null;
let candleSelected = null;
const CANDLE_SLOTS = [['12', '12h'], ['14', '14h'], ['15', '15h'], ['17', '17h'], ['22', '22h'], ['23', '23h'], ['02', '02h'], ['03', '03h'], ['07', '07h']];
const CANDLE_SLOT_END = { '12': 2, '14': 3, '15': 5, '17': 10, '22': 11, '23': 14, '02': 15, '03': 19, '07': 24 }; // fin de chaque tranche POH, heure UTC+2 (14h UTC-10 = 02-03h UTC+2)
function candleSlotClosed(dayStr, k) { // tranche POH terminée (jamais pendant sa formation)
  const n = new Date(Date.now() + 7200 * 1000), today = n.toISOString().slice(0, 10);
  return dayStr < today || (dayStr === today && n.getUTCHours() >= CANDLE_SLOT_END[k]);
}
let candleDaily = null; // { PAIR: [[t,o,h,l,c], ...4 derniers jours D3..D0] }
// Historique 1 min / 5 min à gauche des POH (flèches ‹ › dans l'en-tête) : '0' = POH seuls (vue habituelle), '1' / '5' = bougies 1 min / 5 min
let candleHistTf = '0';
let candleMini = false; // vue « 4 candles » retirée des réglages : toujours désactivée (même si elle était enregistrée sur l'appareil)
let candleClean = false; // clic sur le nom du symbole : échelle de prix + rangée Fibo / Sweep / F+S masquées, jusqu'au prochain clic (enregistré)
try { candleClean = localStorage.getItem('candleClean') === '1'; } catch (e) { /* pas de stockage */ }
try { candleHistTf = localStorage.getItem('candleHistTf') || '0'; } catch (e) { /* pas de stockage */ }
const CANDLE_HIST_MODES = ['0', '1', '5', '60', '240', '1D', '1W'], CANDLE_HIST_LBL = { 0: '\u2014', 1: '1m', 5: '5m', 60: '1h', 240: '4h', '1D': '1D', '1W': '1W' };
const CANDLE_HIST_N = { 1: 50, 5: 50, 60: 24, 240: 12, '1D': 8, '1W': 8 }; // bougies récentes prises pour caler l'échelle de prix (1 jour environ)
if (!CANDLE_HIST_MODES.includes(candleHistTf)) candleHistTf = '0';
const candleHistData = {}; // 'PAIR|tf' -> { bars: [[t,o,h,l,c]...], at, busy }
// ===== Bougies jaunes : les « bougies blanches » de DTFX (sweep), en 1h / 4h / daily. Jaunes ici car les baissières du Marché sont déjà blanches. =====
// Même couleur que la bougie juste avant (doji exclu) ; verte : bas précédent balayé + clôture > ouverture précédente ; rouge : haut précédent balayé + clôture < ouverture précédente.
const CANDLE_YEL = '#ffe500', CANDLE_YEL_LINE = '#b22833';
function candleYellowLevel(prev, b) { // barres [t,o,h,l,c] ; renvoie le niveau balayé, sinon null
  if (!prev || !b) return null;
  if (prev[4] > prev[1] && b[4] > b[1] && b[3] < prev[3] && b[4] > prev[1]) return prev[3];
  if (prev[4] < prev[1] && b[4] < b[1] && b[2] > prev[2] && b[4] < prev[1]) return prev[2];
  return null;
}
// Liste et filtre : petit fichier calculé par GitHub (scripts/build-sweeps.mjs, aucun appel Vercel) = signaux de la dernière bougie clôturée de chaque paire
const CANDLE_YEL_URL = 'https://raw.githubusercontent.com/ariinui-marche/ariinui-marche.github.io/candle-data/sweeps.json';
const CANDLE_YEL_TF = { 60: ['1h', 3600], 240: ['4h', 14400], '1D': ['D', 86400] };
let candleYel = null, candleYelAt = 0;
function candleYellowOf(id) { // signaux encore actuels (la bougie suivante n'a pas encore clôturé, 15 min de marge pour la mise à jour du fichier)
  const now = Date.now() / 1000;
  return ((candleYel && candleYel.signals) || []).filter((x) => x.pair === id && CANDLE_YEL_TF[x.tf] && now < x.close + CANDLE_YEL_TF[x.tf][1] + 900);
}
function candleYellowBadge(id) {
  return candleYellowOf(id).map((x) => `<span class="cd-yel">${CANDLE_YEL_TF[x.tf][0]} ${x.bull ? '▲' : '▼'}</span>`).join('');
}
async function candleYellowLoad() {
  if (Date.now() - candleYelAt < 120000) return;
  candleYelAt = Date.now();
  try {
    const r = await fetch(CANDLE_YEL_URL, { signal: AbortSignal.timeout(12000) });
    if (!r.ok) return;
    const j = await r.json();
    if (!j || !Array.isArray(j.signals) || (candleYel && candleYel.updated === j.updated)) return;
    candleYel = j;
    if (candlePoh && document.getElementById('candleList') && !rp.on && !cg.pts.size) { candleRender(); candleNavUpdate(); }
  } catch (e) { /* fichier indisponible : ni repère ni filtre */ }
}
// ===== IFVG et BPR des graphiques 1h / 4h : règles et réglages par défaut d'Arii SNIPER (indépendant du moteur CDX SW des 1 min / 5 min) =====
// FVG source >= 0,2 ATR14 ; IFVG = clôture à travers le FVG dans les 30 barres avec corps >= 0,3 ATR ; BPR = recouvrement > 0,1 ATR avec un FVG opposé de 10 barres au plus ;
// 5 zones de chaque au maximum ; 7 derniers jours ; zone atteinte en clôture = grisée et réduite ; clôture au-delà du bord lointain = supprimée. Création sur bougie clôturée seulement.
function candleSniperZones(bars, tfSec, now) {
  const ifvgs = [], bprs = [], rawBull = [], rawBear = [];
  if (!bars || bars.length < 20) return { ifvgs, bprs };
  const from = bars[bars.length - 1][0] - 7 * 86400;
  let atr = 0, sum = 0;
  const push = (arr, z) => { arr.push(z); if (arr.length > 5) arr.shift(); };
  const update = (arr, c) => {
    for (let k = arr.length - 1; k >= 0; k--) {
      const z = arr[k];
      if (z.bull ? c <= z.bot : c >= z.top) { arr.splice(k, 1); continue; }
      if (c > z.top || c < z.bot) continue;
      z.mit = true;
      const nt = Math.min(c, z.top), nb = Math.max(c, z.bot);
      if (z.bull && nt > z.bot && nt < z.oTop) z.top = nt;
      if (!z.bull && nb < z.top && nb > z.oBot) z.bot = nb;
    }
  };
  for (let i = 0; i < bars.length; i++) {
    const [t, o, h, l, c] = bars[i];
    const tr = i ? Math.max(h - l, Math.abs(h - bars[i - 1][4]), Math.abs(l - bars[i - 1][4])) : h - l;
    if (i < 14) { sum += tr; if (i === 13) atr = sum / 14; } else atr = (atr * 13 + tr) / 14;
    if (i >= 2 && t + tfSec <= now) {
      const h2 = bars[i - 2][2], l2 = bars[i - 2][3], bullGap = l > h2, bearGap = h < l2, minGap = atr * 0.2;
      for (const [arr, det, top, bot] of [[rawBull, bullGap, l, h2], [rawBear, bearGap, l2, h]]) {
        if (t >= from && det && top - bot >= minGap) { arr.push({ top, bot, n: i, left: i - 2, inv: false, used: false }); if (arr.length > 50) arr.shift(); }
        for (let k = arr.length - 1; k >= 0; k--) if (i - arr[k].n > 35) arr.splice(k, 1);
      }
      for (const [arr, srcBull] of [[rawBull, true], [rawBear, false]]) {
        for (let k = arr.length - 1; k >= 0; k--) {
          const r = arr[k];
          if (r.inv || i - r.n > 30 || !(srcBull ? c < r.bot : c > r.top) || Math.abs(c - o) < atr * 0.3) continue;
          r.inv = true;
          push(ifvgs, { bull: !srcBull, ts: bars[r.left][0], top: r.top, bot: r.bot, oTop: r.top, oBot: r.bot, mit: false });
        }
      }
      for (const [det, arr, bull, top, bot] of [[bullGap, rawBear, true, l, h2], [bearGap, rawBull, false, l2, h]]) {
        if (!det || top - bot < minGap) continue;
        for (let k = arr.length - 1; k >= 0; k--) {
          const r = arr[k], ot = Math.min(top, r.top), ob = Math.max(bot, r.bot);
          if (r.used || i - r.n > 10 || ot - ob <= atr * 0.1) continue;
          r.used = true;
          push(bprs, { bull, ts: bars[Math.min(i - 2, r.left)][0], top: ot, bot: ob, oTop: ot, oBot: ob, mit: false });
          break;
        }
      }
    }
    update(ifvgs, c);
    update(bprs, c);
  }
  return { ifvgs, bprs };
}
// ===== Plans Arii CDX SW sur CANDLE (graphiques 1 min / 5 min) : moteur cdx-engine.js, identique au moteur Python de référence =====
let candlePlans = false, candleZones = true; // « Plans » retiré des réglages : toujours désactivé ; roue > « Zones » (enregistré)
try { candleZones = localStorage.getItem('candleZones') !== '0'; } catch (e) { /* pas de stockage */ }
// (candleSweepMarks et le calcul des plans / zones / sweeps sont dans cdx-plans.js, exécutés par cdx-worker.js hors du fil principal)
const candlePlanHits = {}; // paire -> [{ x0, x1, y0, y1, p }] zones cliquables des plans (infobulle au clic)
const candlePlanCache = {}; // 'PAIR|tf' -> { key, plans: [{ ts, te, lg, e, s, pic, vis, sid, kind }] }
const CANDLE_PLAN_SESS = { 0: '#787b86', 1: '#2962ff', 2: '#f23645', 3: '#089981', 4: '#f5b642' }; // hors session, Asia, London, NY AM, NY Lunch
const candlePlanWk = { w: null, dead: false, seq: 0, inflight: {}, pending: null }; // Web Worker du moteur de plans : calcul hors du fil principal (jamais de blocage de l'affichage ni des gestes)
function candlePack(a) { const f = new Float64Array(a.length * 5); for (let i = 0, k = 0; i < a.length; i++) { const b = a[i]; f[k++] = b[0]; f[k++] = b[1]; f[k++] = b[2]; f[k++] = b[3]; f[k++] = b[4]; } return f; }
function candlePlanWorker() {
  if (candlePlanWk.dead) return null;
  if (!candlePlanWk.w) {
    try {
      const w = new Worker('./cdx-worker.js');
      w.onmessage = (e) => candlePlanDone(e.data);
      w.onerror = () => { candlePlanWk.dead = true; candlePlanWk.w = null; candlePlanWk.inflight = {}; const id = typeof candleCurId === 'function' ? candleCurId() : null; if (id && !rp.on) candleRedraw(id, candleViewOf(id)); }; // pas de Worker : repli sur le fil principal
      candlePlanWk.w = w;
    } catch (err) { candlePlanWk.dead = true; return null; }
  }
  return candlePlanWk.w;
}
function candlePlanDone(m) {
  const inf = candlePlanWk.inflight[m.ck];
  if (!inf || inf.seq !== m.seq) return;
  delete candlePlanWk.inflight[m.ck];
  const plans = m.res.plans; plans.zones = m.res.zones;
  candlePlanCache[m.ck] = { key: m.key, plans };
  const [id, tf] = m.ck.split('|');
  if (rp.on || tf !== candleHistTf) return;
  if (cg.pts.size > 0) candlePlanWk.pending = id; // geste en cours : on redessine à la fin du geste (rien ne bouge pendant que le doigt est posé)
  else candleRedraw(id, candleViewOf(id));
}
function candlePlanFlush() { // fin d'un geste : redessin des plans arrivés entre-temps
  const id = candlePlanWk.pending; candlePlanWk.pending = null;
  if (id && !rp.on) candleRedraw(id, candleViewOf(id));
}
function candlePlansGet(id, tf, bars) { // plans du moteur sur les barres de la paire (en cache tant que la fenêtre récente ne change pas ; calculés dans un Worker, anciens plans affichés en attendant)
  if ((!candlePlans && !candleZones) || !window.CDX || (tf !== '1' && tf !== '5') || !bars || bars.length < 300) return null;
  const m1h = tf === '5' ? candleHistData[id + '|1'] : null, m1b = m1h && m1h.bars.length ? m1h.bars : null;
  if (tf === '5' && !m1b) return null; // le mode 5 min a besoin des barres 1 min (chargées en parallèle)
  const cap = tf === '1' ? 30000 : 15000, w0 = bars.length > cap ? bars.length - cap : 0, t0 = bars[w0][0], lb = bars[bars.length - 1];
  // clé = fenêtre réellement utilisée par le moteur (dernières barres) : des barres plus anciennes qui arrivent (historique profond) ne changent rien et ne relancent aucun calcul
  const key = (bars.length - w0) + '|' + t0 + '|' + lb[0] + '|' + lb[4] + (m1b ? '|' + Math.max(m1b[0][0], t0) + '|' + m1b[m1b.length - 1][0] + '|' + m1b[m1b.length - 1][4] : '');
  const ck = id + '|' + tf, c = candlePlanCache[ck];
  if (c && c.key === key) return c.plans;
  const win = () => {
    let m1 = null;
    if (m1b) { let a = 0, b = m1b.length; while (a < b) { const m = (a + b) >> 1; if (m1b[m][0] < t0) a = m + 1; else b = m; } m1 = m1b.slice(a); }
    return { bs: bars.slice(-cap), m1 };
  };
  const sync = () => { // repli (replay : plans exacts à chaque pas ; navigateur sans Worker)
    if (!window.CDXP) return c ? c.plans : null;
    const { bs, m1 } = win(), r = window.CDXP.compute(bs, m1, tf);
    r.plans.zones = r.zones;
    candlePlanCache[ck] = { key, plans: r.plans };
    return r.plans;
  };
  const wk = rp.on ? null : candlePlanWorker();
  if (!wk) return sync();
  if (!candlePlanWk.inflight[ck]) {
    const { bs, m1 } = win(), fb = candlePack(bs), fm = m1 ? candlePack(m1) : null, seq = ++candlePlanWk.seq;
    candlePlanWk.inflight[ck] = { seq, key };
    try { wk.postMessage({ ck, key, seq, tf, bs: fb, m1: fm }, fm ? [fb.buffer, fm.buffer] : [fb.buffer]); } catch (err) { delete candlePlanWk.inflight[ck]; candlePlanWk.dead = true; return sync(); }
  }
  return c ? c.plans : null; // calcul en cours : jamais de blocage, on garde les derniers plans connus
}
const CANDLE_FLAG = { USD: 'us', EUR: 'eu', GBP: 'gb', JPY: 'jp', AUD: 'au', NZD: 'nz', CAD: 'ca', CHF: 'ch' }; // drapeaux ronds des pastilles de news (comme TradingView)
const CANDLE_DAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'], CANDLE_DAYS_S = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
const CANDLE_DAYFR = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
const CANDLE_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
let candleEcoEv = []; // news à fort impact (calendrier éco) : { country, title, _t, actual, forecast, previous }
const candleEvHits = {}; // paire -> [{ x, y, r, list }] zones cliquables des pastilles (repère du graphique)
let candleFocusMark = null; // repère de l'événement ALERTE ouvert dans CANDLE : { id, t } (trait bleu vertical + flèche)
let candleF50 = {}; // { PAIR: { hi, lo, ... } } boîte 14H (niveaux Entry / 50 % / TP)
// REPLAY (façon TradingView) : on rejoue les bougies du graphique affiché. rp.t = heure d'ouverture de la dernière barre visible ; tout ce qui est après est masqué
const rp = { on: false, id: null, t: 0, pick: false, playing: false, timer: 0, spd: 0, qty: 1, slp: 0, tpp: 0, tw: true, wm: true, view: null, vkey: '', pos: null, done: [], msg: '' };
const RP_SPEEDS = [[100, '10x', '10 màj par sec'], [143, '7x', '7 MàJ par seconde'], [200, '5x', '5 MàJ par seconde'], [333, '3x', '3 màj par sec'], [1000, '1x', '1 màj par sec'], [2000, '0.5x', '1 màj par 2 sec'], [3333, '0.3x', '1 màj par 3 sec'], [5000, '0.2x', '1 MàJ par 5 secondes'], [10000, '0.1x', '1 màj par 10 sec']]; // délai entre 2 bougies (mêmes vitesses que TradingView)
try { const s = parseInt(localStorage.getItem('candleRpSpd3'), 10); if (s >= 0 && s < RP_SPEEDS.length) rp.spd = s; } catch (e) { /* pas de stockage */ }
let candleXh = null; // réticule (croix pointillée) façon TradingView : { id, x, y } en pixels du graphique ; le ⊕ de l'étiquette de prix crée une alerte
const XH_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], XH_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function candleXhTime(t) { // secondes UTC -> « Sat 07 Nov '26  16:39 » en UTC-10 (fuseau de l'utilisateur)
  const d = new Date((t - 36000) * 1000), p = (n) => String(n).padStart(2, '0');
  return `${XH_DAYS[d.getUTCDay()]} ${p(d.getUTCDate())} ${XH_MON[d.getUTCMonth()]} '${p(d.getUTCFullYear() % 100)}  ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}
let candleAl = [], candleAlAt = 0; // alertes de prix en attente (serveur) : { id, pair, price, dir, created }
const candleAlHits = {};
let candleAlDrag = null; // alerte en cours de déplacement : { aid, price, moved }
let candlePrev = null; // niveau en cours de création (fiche « Price alert » ouverte) : { id, price } — ligne bleue d'aperçu qui reste visible tant que la fiche est ouverte
function candleRpCount(full) { // nombre de barres dont l'ouverture <= rp.t (borne haute par dichotomie)
  let a = 0, b = full.length;
  while (a < b) { const m = (a + b) >> 1; if (full[m][0] <= rp.t) a = m + 1; else b = m; }
  return Math.max(1, a);
}
function candleRpBars(full, id) { // barres visibles pendant le replay (copie mise en cache : recalculée seulement si la position ou les données changent)
  if (rp.pick) return full;
  const n = candleRpCount(full), key = id + '|' + candleHistTf + '|' + full.length + '|' + full[full.length - 1][0] + '|' + n;
  if (rp.vkey !== key) { rp.view = full.slice(0, n); rp.vkey = key; }
  return rp.view;
}
const RP_SLOTS = { '12': [0, 2], '14': [2, 3], '15': [3, 5], '17': [5, 10], '22': [10, 11], '23': [11, 14], '02': [14, 15], '03': [15, 19], '07': [19, 24] }; // mêmes périodes POH que le proxy (heures UTC+2)
function candleRpPoh(id) { // replay : POH et bougies D3..D0 recalculés à partir des barres fines JUSQU'À la position du replay ; la journée POH commence toujours par la bougie 12h, le POH en cours se forme avec le prix (comme D0)
  if (!rp.on || rp.id !== id || rp.pick) return null;
  const tfSec = (candleHistTf === '1W' ? 10080 : candleHistTf === '1D' ? 1440 : +candleHistTf || 1) * 60, cut = rp.t + tfSec;
  let bars = null, used = '';
  for (const tf of ['1', '5', '60']) { // barres les plus fines qui couvrent la position du replay (4 jours d'avance pour D3), sinon les plus anciennes disponibles
    const h = candleHistData[id + '|' + tf];
    if (!h || !h.bars.length) continue;
    if (!bars || h.bars[0][0] < bars[0][0]) { bars = h.bars; used = tf; }
    if (h.bars[0][0] <= cut - 5 * 86400) { bars = h.bars; used = tf; break; }
  }
  if (!bars) return { day: { d: '', c: {} }, dly: [] };
  const key = id + '|' + used + '|' + cut + '|' + bars.length;
  if (rp.poh && rp.poh.key === key) return rp.poh;
  const bsec = +used * 60;
  let a = 0, b = bars.length; const from = cut - 6 * 86400;
  while (a < b) { const m = (a + b) >> 1; if (bars[m][0] < from) a = m + 1; else b = m; }
  const days = new Map(); let lastK = null;
  for (let i = a; i < bars.length && bars[i][0] + bsec <= cut; i++) { // seules les barres entièrement jouées (pas de futur)
    const [t, o, h, l, c] = bars[i], k = Math.floor((t + 7200) / 86400);
    const d = days.get(k);
    if (!d) days.set(k, { o, h, l, c }); else { if (h > d.h) d.h = h; if (l < d.l) d.l = l; d.c = c; }
    lastK = k;
  }
  const out = { key, day: { d: '', c: {} }, dly: [] };
  if (lastK === null) { rp.poh = out; return out; }
  const ks = [...days.keys()].sort((x, y) => x - y).slice(-4);
  out.dly = ks.map((k) => { const d = days.get(k); return [k * 86400 - 7200, d.o, d.h, d.l, d.c]; });
  out.day.d = new Date(lastK * 86400 * 1000).toISOString().slice(0, 10);
  for (let i = a; i < bars.length && bars[i][0] + bsec <= cut; i++) { // POH du jour de trading en cours (UTC+2) : de 12h jusqu'à la période en cours
    const [t, o, h, l, c] = bars[i];
    if (Math.floor((t + 7200) / 86400) !== lastK) continue;
    const hr = Math.floor(((t + 7200) % 86400) / 3600);
    for (const k of Object.keys(RP_SLOTS)) {
      if (hr < RP_SLOTS[k][0] || hr >= RP_SLOTS[k][1]) continue;
      const s0 = out.day.c[k];
      if (!s0) out.day.c[k] = [o, h, l, c]; else { if (h > s0[1]) s0[1] = h; if (l < s0[2]) s0[2] = l; s0[3] = c; }
    }
  }
  rp.poh = out;
  return out;
}
function candleHistBars(id) {
  if (candleHistTf === '0') return null;
  const h = candleHistData[id + '|' + candleHistTf];
  if (!h || !h.bars.length) return null;
  return rp.on && rp.id === id ? candleRpBars(h.bars, id) : h.bars;
}
const CANDLE_STATIC = new Set('EURUSD GBPUSD USDJPY AUDUSD USDCAD USDCHF NZDUSD XAUUSD BTCUSD ETHUSD EURJPY GBPJPY EURGBP EURAUD EURCAD EURCHF EURNZD GBPAUD GBPCAD GBPCHF GBPNZD AUDJPY CADJPY CHFJPY NZDJPY AUDCAD AUDCHF AUDNZD CADCHF NZDCAD NZDCHF US30 USTEC US500 DE40 UK100 JP225 XAGUSD XTIUSD XBRUSD SOLUSD XRPUSD'.split(' ').flatMap((p) => [p + '|1D', p + '|1W', p + '|60', p + '|240', p + '|5', p + '|1'])); // couples paire|timeframe servis par data/candles/<tf>/<paire>.json (workflow fetch-static-candles.yml)
function candleHistEnsure(id, tfx) { // charge (au plus toutes les 25 s) les bougies de la paire affichée, puis redessine EN PLACE
  if (!id || (candleHistTf === '0' && !tfx)) return;
  if (!tfx && (candlePlans || candleZones) && candleHistTf === '5') candleHistEnsure(id, '1'); // plans en 5 min : confirmation sur les barres 1 min
  if (!tfx && candleZones && candleHistTf === '60') candleHistEnsure(id, '5'); // boules de sweep en 1h
  const tf = tfx || candleHistTf, key = id + '|' + tf, h = candleHistData[key] || (candleHistData[key] = { bars: [], at: 0, busy: false });
  if (h.busy || Date.now() - h.at < (tf === '1' || tf === '5' ? 25000 : 300000)) return; // 1h / 4h / 1D : fichiers plus lourds, rechargés au plus toutes les 5 min
  h.busy = true;
  // 1 min / 5 min : après le 1er chargement complet (historique), on ne redemande que les bougies récentes (dernière = en formation)
  const since = (tf === '1' || tf === '5') && h.bars.length ? h.bars[h.bars.length - 1][0] : 0;
  // Fichier statique (GitHub, 0 requête Vercel). 1D / 1W : data/candles du site ; 1m / 5m / 1h / 4h : branche candle-data.
  // 1m / 5m : après le 1er chargement on ne relit que le petit fichier « .recent.json » (dernières barres) ; s'il ne remonte pas jusqu'à notre dernière barre, on relit le fichier complet.
  const stBase = tf === '1D' || tf === '1W' ? `./data/candles/${tf}/` : `https://raw.githubusercontent.com/ariinui-marche/ariinui-marche.github.io/candle-data/${tf}/`;
  const stGet = (suffix) => fetch(`${stBase}${id}${suffix}.json`, { cache: 'no-store', signal: AbortSignal.timeout(20000) }).then((r) => (r.ok ? r.json() : null)).then((j) => (j && j.bars && j.bars.length ? j : null)).catch(() => null);
  const staticFirst = !CANDLE_STATIC.has(key) ? Promise.resolve(null)
    : since ? stGet('.recent').then((j) => (j && j.bars[0][0] <= since ? Object.assign({}, j, { bars: j.bars.filter((b) => b[0] >= since) }) : stGet('').then((f) => f && Object.assign(f, { full: true }))))
      : stGet('');
  return staticFirst
    .then((sj) => sj) // plus de repli Vercel (économie du quota) : fichiers GitHub seulement
    .then((j) => {
      if (j && j.bars && j.bars.length) { h.bars = since && !j.full ? h.bars.filter((b) => b[0] < since).concat(j.bars) : j.bars; h.upd = Date.parse(j.updated) || 0; }
      if ((tf === candleHistTf || tf === '1D' || tf === '1W' || tf === '240' || tf === '60' || rp.on || (candleZones && tf === '5' && candleHistTf === '60') || ((candlePlans || candleZones) && tf === '1' && candleHistTf === '5')) && !(cg.mode)) candleRedraw(id, candleViewOf(id));
      if (!since && tf === '1' && (id === 'EURUSD' || id === 'XAUUSD') && h.bars.length && !h.deep) candleDeepLoad(id, h); // historique profond MT5 1 min : EURUSD 250 000, XAUUSD 500 000 barres
    })
    .catch(() => { /* on garde ce qui est affiché */ })
    .finally(() => { h.busy = false; h.at = Date.now(); });
}
// Historique profond MT5 1 min (EURUSD 250 000, XAUUSD 500 000 barres) : fichier statique compact `deep/<PAIRE>_1.cd.gz` de la branche candle-data (colonnes en deltas + gzip, sans perte),
// décompressé dans le navigateur ; ajouté à GAUCHE des barres déjà chargées. Si le fichier est indisponible : ancienne API (pages de 50 000 barres).
async function candleDeepLoad(id, h) {
  h.deep = true;
  try {
    const r = await fetch(`https://raw.githubusercontent.com/ariinui-marche/ariinui-marche.github.io/candle-data/deep/${id}_1.cd.gz`, { signal: AbortSignal.timeout(60000) });
    if (!r.ok || !r.body || typeof DecompressionStream === 'undefined') throw new Error('indisponible');
    const d = JSON.parse(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text());
    const P = d.p, first = h.bars.length ? h.bars[0][0] : Infinity, out = [];
    let pt = 0, pc = 0;
    for (let i = 0; i < d.n; i++) {
      const t = i ? pt + d.t[i] * 60 : d.t[0], o = pc + d.o[i], c = o + d.c[i], hi = Math.max(o, c) + d.h[i], lo = Math.min(o, c) - d.l[i];
      if (t < first) out.push([t, o / P, hi / P, lo / P, c / P]);
      pt = t; pc = c;
    }
    if (out.length && h.bars.length) {
      const f2 = h.bars[0][0];
      h.bars = (out[out.length - 1][0] < f2 ? out : out.filter((b) => b[0] < f2)).concat(h.bars);
      if (candleHistTf === '1' && !(cg.mode)) candleRedraw(id, candleViewOf(id));
    }
  } catch (e) { return candleDeepLoadApi(id, h); }
}
// Repli : historique profond par l'API Vercel (fichiers MT5 privés) : pages de 50 000 barres plus anciennes, ajoutées à GAUCHE des barres déjà chargées
async function candleDeepLoadApi(id, h) {
  h.deep = true; return; // désactivé (économie du quota Vercel)
  try {
    for (let k = 0; k < 10 && h.bars.length; k++) {
      const r = await fetch(`https://ariinui-api.vercel.app/api/poh-candles?pair=${id}&tf=1&older=${h.bars[0][0]}&n=50000`, { signal: AbortSignal.timeout(30000) });
      if (!r.ok) break;
      const j = await r.json();
      if (!j.bars || !j.bars.length) break;
      h.bars = j.bars.concat(h.bars);
      if (candleHistTf === '1' && !(cg.mode)) candleRedraw(id, candleViewOf(id));
      if (!j.more) break;
    }
  } catch (e) { h.deep = false; /* nouvel essai au prochain chargement */ }
}

// Dimensions réelles de la zone graphique (plein écran) : le SVG est dessiné à l'échelle 1:1, sans déformation
function candleDims() {
  const rpp = rp.on ? document.getElementById('rpBar') : null; // replay : barres du haut et du bas masquées, seule la barre d'icônes du replay occupe le bas
  const base = Math.max(300, Math.round(window.innerHeight) - (rpp && rpp.offsetHeight ? rpp.offsetHeight : rp.on ? 58 : 46)), P = candleRsiPaneH(base);
  return { W: Math.max(300, Math.round(window.innerWidth)), H: base - P, P }; // H = graphique des prix ; P = bande RSI en dessous (0 si masquée)
}
function candleNiceStep(rng, n) {
  const raw = rng / n, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
  return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
}
// Échelle de prix : calée sur les 9 POH (priorité d'affichage), journalières coupées sur les bords
function candleScale(dly, day, hist, withFib) {
  const dd = (dly || []).slice(-4), poh = Object.values((day && day.c) || {}); // POH : [o, h, l, c] ; daily : [t, o, h, l, c]
  const base = poh.length ? poh : dd.map((b) => b.slice(1, 5));
  if (!base.length && !(hist && hist.length)) return null; // replay : ni POH ni daily, seulement les barres visibles
  let hi = base.length ? Math.max(...base.map((c) => c[1])) : -Infinity, lo = base.length ? Math.min(...base.map((c) => c[2])) : Infinity;
  if (hist && hist.length) for (const b of hist.slice(-(CANDLE_HIST_N[candleHistTf] || 50))) { hi = Math.max(hi, b[2]); lo = Math.min(lo, b[3]); }
  if (withFib) { const fz = candleFibLevels(dly); if (fz) for (const f of fz) { hi = Math.max(hi, f.v); lo = Math.min(lo, f.v); } } // les Fibo de D1 sont toujours dans l'échelle, donc tracés pour tous les symboles toute la journée
  const d0 = dd.length ? dd[dd.length - 1] : null;
  const minSpan = d0 ? (d0[2] - d0[3]) * 0.35 : 0; // évite un zoom extrême quand il n'y a encore qu'une ou deux bougies POH
  if (hi - lo < minSpan) { const mid = (hi + lo) / 2; hi = mid + minSpan / 2; lo = mid - minSpan / 2; }
  const m = (hi - lo || hi * 0.001) * 0.08;
  return { hi: hi + m, lo: lo - m };
}
// Fibonacci 38/50/61 sur D1, pour tous les symboles : mesuré dans le sens de D1 (depuis le plus bas si D1 haussière ou doji, depuis le plus haut si baissière)
function candleFibLevels(dly) {
  const a = (dly || []).slice(-4);
  if (a.length < 2) return null;
  const d1 = a[a.length - 2], up = d1[4] >= d1[1], r = d1[2] - d1[3]; // [t, o, h, l, c]
  return [[0.382, '38'], [0.5, '50'], [0.618, '61']].map(([p, t]) => ({ t, v: up ? d1[3] + p * r : d1[2] - p * r }));
}
// Filtre « F+S » : D2 et D1 dans le même sens (règle inchangée)
function candleFibSame(dly) {
  const a = (dly || []).slice(-4);
  if (a.length < 3) return false;
  const d1 = a[a.length - 2], d2 = a[a.length - 3];
  return (d1[4] > d1[1] && d2[4] > d2[1]) || (d1[4] < d1[1] && d2[4] < d2[1]);
}
// PWH/PWL et PMH/PML : plus haut / plus bas de la semaine (lundi-dimanche) et du mois précédant celui de D0 (journées de trading UTC+2), depuis les bougies 1D [t, o, h, l, c]
function candlePeriodLevels(bars, d0t) {
  if (!bars || !bars.length || !d0t) return [];
  const date = (t) => new Date((t + 7200) * 1000), week = (t) => Math.floor((Math.floor((t + 7200) / 86400) + 3) / 7), month = (t) => date(t).getUTCFullYear() * 12 + date(t).getUTCMonth();
  const out = [];
  for (const [key, th, tl, c] of [[week, 'PWH', 'PWL', '#22c55e'], [month, 'PMH', 'PML', '#3b82f6']]) {
    const cur = key(d0t);
    let k = null, hi = -Infinity, lo = Infinity;
    for (let i = bars.length - 1; i >= 0; i--) {
      const b = bars[i], kb = key(b[0]);
      if (kb >= cur) continue;
      if (k === null) k = kb; else if (kb !== k) break;
      if (b[2] > hi) hi = b[2];
      if (b[3] < lo) lo = b[3];
    }
    if (k !== null) out.push([hi, th, c], [lo, tl, c]);
  }
  return out;
}
const CANDLE_UP = '#00a3e0', CANDLE_DN = '#ffffff'; // couleurs des bougies comme TradingView (haussière bleue, baissière blanche)
const CANDLE_AX = 42; // largeur de l'échelle de prix (minimum lisible en 10 px) : 7 caractères tiennent tels quels, au-delà le texte est resserré par candleAxFit
const candleAxFit = (t) => (String(t).length > 7 ? ` textLength="${CANDLE_AX - 4}" lengthAdjust="spacingAndGlyphs"` : '');
const CANDLE_G = { AX: CANDLE_AX, TOP: 44, BOT: 14, LEFT: 4 }; // géométrie du graphique (aussi utilisée par les gestes)
if (candleClean) CANDLE_G.AX = 0;
// Biais multi-timeframe (D1, H4, H1) : dernière clôture vs EMA 8 ET EMA 21 (▲ prix au-dessus des deux, ▼ en dessous des deux, 0 = mixte). 0 aussi = pas assez de bougies / pas encore chargées.
// load = true : les bougies manquantes sont chargées en fond (4 à la fois), puis graphique / filtre « Bias » remis à jour. Résultat mis en cache tant que les bougies ne changent pas.
const CANDLE_BIAS_TFS = [['d', '1D', [8, 21], true], ['h', '240', [8, 21], true], ['u', '60', [8, 21], true]];
const candleBiasQ = [], candleBiasQd = new Set(), candleBiasCache = {};
let candleBiasRun = 0, candleBiasTimer = 0;
function candleBiasLoad(id, tf) {
  const k = id + '|' + tf;
  if (candleBiasQd.has(k)) return;
  candleBiasQd.add(k); candleBiasQ.push([id, tf]); candleBiasPump();
}
function candleBiasPump() {
  while (candleBiasRun < 4 && candleBiasQ.length) {
    const [id, tf] = candleBiasQ.shift(); candleBiasRun++;
    Promise.resolve(candleHistEnsure(id, tf)).catch(() => {}).finally(() => { candleBiasRun--; candleBiasQd.delete(id + '|' + tf); candleBiasSync(); candleBiasPump(); });
  }
}
function candleBiasSync() { // des bougies sont arrivées : compteur « Bias » à jour, et si le filtre est actif, paires retirées / ajoutées (regroupé : au plus un redessin par seconde)
  clearTimeout(candleBiasTimer);
  candleBiasTimer = setTimeout(() => {
    if (!candlePoh) return;
    candleFilterUpdate();
    if (!candleF.bias || candleMini) return;
    const want = CANDLE_PAIRS.filter((p) => candlePoh[p.id] && candleInfo(p.id).bias).map((p) => p.id).sort().join(), have = [...candleSlides()].map((r) => r.dataset.id).sort().join();
    if (want !== have) { candleRender(); candleNavUpdate(); }
  }, 1000);
}
function candleBiasLoaded(id) { return CANDLE_BIAS_TFS.every(([, tf]) => { const h = candleHistData[id + '|' + tf]; return h && h.bars && h.bars.length; }); }
function candleBias(id, load = true) {
  const out = {};
  const sig = CANDLE_BIAS_TFS.map(([, tf]) => { const h = candleHistData[id + '|' + tf], b = h && h.bars; return b && b.length ? b.length + ':' + b[b.length - 1][4] : '0'; }).join('|');
  const ca = candleBiasCache[id];
  if (ca && ca.sig === sig && (!load || !sig.split('|').includes('0'))) return ca.out;
  for (const [k, tf, ns, ema] of CANDLE_BIAS_TFS) {
    const h = candleHistData[id + '|' + tf];
    if (!h || !h.bars || !h.bars.length) { if (load && (!h || (!h.busy && Date.now() - h.at > 300000))) candleBiasLoad(id, tf); out[k] = 0; continue; }
    const b = h.bars, L = b.length;
    if (L < 60) { out[k] = 0; continue; }
    const c = b[L - 1][4];
    let up = 0, dn = 0;
    for (const n of ns) {
      let m;
      if (ema) { const al = 2 / (n + 1), q0 = Math.max(0, L - 300); m = b[q0][4]; for (let q = q0 + 1; q < L; q++) m = b[q][4] * al + m * (1 - al); }
      else { m = 0; for (let q = L - n; q < L; q++) m += b[q][4]; m /= n; }
      if (c >= m) up++; else dn++;
    }
    out[k] = up === ns.length ? 1 : dn === ns.length ? -1 : 0;
  }
  candleBiasCache[id] = { sig, out };
  return out;
}
// ===== DTFX Algo Zones [SamuraiJack Mod] : copie fidèle du script Pine « DTFX Samurai.txt » (réglages par défaut), en D / 4h / 1h =====
// Structure 10, toutes les zones, Fibo 0,3 / 0,5 / 0,7, remplissage, nettoyage du chevauchement, invalidation sur clôture. Calcul dans le navigateur (aucun appel serveur).
// Comme dans le Pine, le point de structure reste affiché sur chaque bougie une fois le premier sommet / creux confirmé (variables « var » jamais vidées).
const CANDLE_DTFX_LEN = 10, CANDLE_DTFX_TF = { 60: 1, 240: 1, '1D': 1 }, candleDtfxCache = {};
let candleDtfx = true; // roue > « DTFX » (enregistré)
try { candleDtfx = localStorage.getItem('candleDtfx') !== '0'; } catch (e) { /* pas de stockage */ }
function candleDtfxCalc(bars) { // bars = [t,o,h,l,c] -> { zones (valides seulement), dots (par barre : 1 au-dessus, -1 en dessous, 0 rien) }
  const L = CANDLE_DTFX_LEN, n = bars.length, dots = new Int8Array(n);
  let dir = 0, tp = NaN, tb = 0, bp = NaN, bb = 0, upChk = false, dnChk = false, tDir = 0, sc = 0, live = null, prev = null, alive = [];
  for (let i = 0; i < n; i++) {
    const high = bars[i][2], low = bars[i][3], close = bars[i][4], tp1 = tp, bp1 = bp, c1 = i ? bars[i - 1][4] : NaN;
    let upper = NaN, lower = NaN;
    if (i >= L - 1) { upper = -Infinity; lower = Infinity; for (let q = i - L + 1; q <= i; q++) { if (bars[q][2] > upper) upper = bars[q][2]; if (bars[q][3] < lower) lower = bars[q][3]; } }
    if (i >= L) {
      if (dir >= 0 && bars[i - L][2] > upper) { dir = -1; tp = bars[i - L][2]; tb = i - L; }
      if (dir <= 0 && bars[i - L][3] < lower) { dir = 1; bp = bars[i - L][3]; bb = i - L; }
    }
    if (!Number.isNaN(tp)) { upChk = true; sc = 1; }
    if (!Number.isNaN(bp)) { dnChk = true; sc = -1; }
    if (i >= L) dots[i - L] = sc;
    const crossUp = close > tp && c1 <= tp1, crossDn = close < bp && c1 >= bp1;
    const chochUp = crossUp && high === upper && tDir <= 0;
    const chochDn = crossDn && low === lower && tDir >= 0;
    if (chochUp) tDir = 1;
    if (chochDn) tDir = -1;
    const mssUp = chochUp || (crossUp && upChk && tDir >= 0);
    const mssDn = chochDn || (crossDn && dnChk && tDir <= 0);
    const make = (bull, left, top, bot) => { prev = live; live = { bull, left, right: i, x1: left, top, bot, dead: false }; alive.push(live); };
    if (mssUp) { upChk = false; make(true, tb, tp, dir === -1 ? lower : dir === 1 ? bp : 0); }
    if (mssDn) { dnChk = false; make(false, bb, dir === 1 ? upper : dir === -1 ? tp : 0, bp); }
    if (prev) live.x1 = Math.max(live.dead ? 0 : live.left, prev.dead ? 0 : prev.right); // Clean-Up Level Overlap
    let broke = false;
    for (const z of alive) { // invalidation (Close) : sous le plus bas des Fibo actifs (hausse), au-dessus du plus haut (baisse)
      const r = z.top - z.bot, a = z.bull ? z.bot + r * 0.3 : z.top - r * 0.3, b = z.bull ? z.bot + r * 0.7 : z.top - r * 0.7;
      if (z.bull ? close < Math.min(a, b) : close > Math.max(a, b)) { z.dead = true; broke = true; }
    }
    if (broke) alive = alive.filter((z) => !z.dead);
  }
  return { zones: alive.slice(-100), dots }; // limite Pine : 500 lignes = 100 zones de 5 lignes
}
// Bougie en cours de DTFX : la série 1h / 4h / D du fichier est complétée avec les 5 min récentes (fichiers GitHub uniquement : AUCUN appel Vercel).
// Seule la série du CALCUL est complétée, les bougies affichées à gauche ne changent pas. S'il manque des 5 min entre les deux fichiers, rien n'est ajouté (jamais de trou).
const candleDtfxLiveCache = {};
function candleDtfxLive(id, tf, hist) {
  const m = candleDay5[id], h = candleHistData[id + '|' + tf];
  if (!m || !m.bars.length || !hist.length) return hist;
  const key = id + '|' + tf, hu = (h && h.upd) || 0, mu = m.upd || 0, c = candleDtfxLiveCache[key];
  if (c && c.hist === hist && c.m5 === m.bars && c.hu === hu && c.mu === mu) return c.v;
  const v = candleDtfxMerge(hist, m.bars, tf, mu >= hu);
  candleDtfxLiveCache[key] = { hist, m5: m.bars, hu, mu, v };
  return v;
}
function candleDtfxMerge(hist, m5, tf, fresh5) { // fresh5 : le fichier 5 min est au moins aussi récent que le fichier 1h / 4h / D (sinon la clôture du fichier est gardée)
  const sec = tf === '1D' ? 86400 : tf * 60, last = hist[hist.length - 1], lastT = last[0];
  const day = (t) => Math.floor((t + 7200) / 86400); // journée de trading UTC+2, comme le jeu D
  const dayStart = (k) => k * 86400 - 7200;
  if (m5[0][0] > (tf === '1D' ? dayStart(day(lastT) + 1) : lastT + sec)) return hist; // trou entre les deux fichiers
  const part = m5.filter((b) => b[0] >= lastT);
  if (!part.length) return hist;
  const groups = new Map();
  for (const b of part) {
    const k = tf === '1D' ? day(b[0]) : Math.floor((b[0] - lastT) / sec); // 1h / 4h : rang après la dernière bougie du fichier (même calage)
    const g = groups.get(k);
    if (!g) groups.set(k, [b[0], b[1], b[2], b[3], b[4]]);
    else { g[2] = Math.max(g[2], b[2]); g[3] = Math.min(g[3], b[3]); g[4] = b[4]; }
  }
  const out = hist.slice(), lastK = tf === '1D' ? day(lastT) : 0;
  for (const [k, g] of groups) {
    if (k === lastK) { out[out.length - 1] = [lastT, last[1], Math.max(last[2], g[2]), Math.min(last[3], g[3]), fresh5 ? g[4] : last[4]]; continue; }
    const start = tf === '1D' ? dayStart(k) : lastT + k * sec;
    if (tf === '1D' ? m5[0][0] > start : g[0] - start > 360) break; // début de la bougie manquant : on s'arrête là
    out.push([tf === '1D' ? g[0] : start, g[1], g[2], g[3], g[4]]);
  }
  return out;
}
// Boules de sweep en 1h : calculées sur les barres 5 min, même règle qu'en 1 min / 5 min (cdx-plans.js, sweepMarks) — petite boule = sweep d'une période POH, grosse = sweep daily. candleSweepBalls = repli (jour précédent + en cours)
function candleSweepBalls(bars) {
  if (!window.CDXP || !window.CDX || !bars || bars.length < 3) return null;
  const n = bars.length - 1, prevU = Math.floor((bars[n][0] - 36000 - 43200) / 86400) * 86400 + 36000 + 43200 - 86400;
  let j0 = n; while (j0 > 0 && bars[j0][0] >= prevU - 2 * 86400) j0--;
  return { poh: window.CDXP.sweepMarks(bars, j0, prevU, window.CDX.pohIx, true), d: window.CDXP.sweepMarks(bars, j0, prevU, window.CDX.brokerKeys.d1, false), h4: window.CDXP.sweepMarks(bars, j0, prevU, window.CDX.brokerKeys.h4, false) };
}
const candleBallsCache = {}; // paire -> résultat sur tout l'historique 5 min (recalculé seulement quand les barres changent, jamais pendant un déplacement du graphique)
function candleSweepBallsAll(id, bars) { // tout le fichier 5 min ; les 2 premiers jours servent à amorcer la règle (période précédente incomplète : pas de boules)
  if (!window.CDXP || !window.CDX || !bars || bars.length < 3) return null;
  const lb = bars[bars.length - 1], c = candleBallsCache[id];
  if (c && c.bars === bars && c.n === bars.length && c.k === lb[0] + '|' + lb[2] + '|' + lb[3] + '|' + lb[4]) return c.v;
  const from = bars[0][0] + 2 * 86400;
  const v = { poh: window.CDXP.sweepMarks(bars, 0, from, window.CDX.pohIx, true), d: window.CDXP.sweepMarks(bars, 0, from, window.CDX.brokerKeys.d1, false), h4: window.CDXP.sweepMarks(bars, 0, from, window.CDX.brokerKeys.h4, false) };
  candleBallsCache[id] = { bars, n: bars.length, k: lb[0] + '|' + lb[2] + '|' + lb[3] + '|' + lb[4], v };
  return v;
}
function candleDtfxGet(key, bars) {
  const a = bars[0], z = bars[bars.length - 1], p = bars[bars.length - 2] || z, k = bars.length + '|' + a[0] + '|' + p[2] + '|' + p[3] + '|' + p[4] + '|' + z[0] + '|' + z[2] + '|' + z[3] + '|' + z[4], c = candleDtfxCache[key];
  return c && c.k === k ? c.v : (candleDtfxCache[key] = { k, v: candleDtfxCalc(bars) }).v;
}
// ===== Bandes de Bollinger (copie de « Bollinger.txt », réglages par défaut) : SMA 20 de la clôture, 2 écarts-types, en 1h / 4h / D. Calcul dans le navigateur (aucun appel serveur). =====
const CANDLE_BB_LEN = 20, CANDLE_BB_MULT = 2, CANDLE_BB_TF = { 60: 1, 240: 1, '1D': 1 };
let candleBb = true; // roue > « BB » (enregistré)
try { candleBb = localStorage.getItem('candleBb') !== '0'; } catch (e) { /* pas de stockage */ }
function candleBbAt(bars, i) { // { m, u, l } à la barre i, ou null tant qu'il n'y a pas 20 barres ; écart-type de population, comme ta.stdev
  const n = CANDLE_BB_LEN;
  if (i < n - 1 || i >= bars.length) return null;
  let sum = 0;
  for (let q = i - n + 1; q <= i; q++) sum += bars[q][4];
  const m = sum / n;
  let v = 0;
  for (let q = i - n + 1; q <= i; q++) { const d = bars[q][4] - m; v += d * d; }
  const dev = CANDLE_BB_MULT * Math.sqrt(v / n);
  return { m, u: m + dev, l: m - dev };
}
// ===== RSI (copie de « RSI.txt », réglages par défaut) : RSI 14 de la clôture, moyenne SMA 14, niveaux 30 / 50 / 70, divergences régulières (pivots 5 / 5, écart 5 à 60), en 1h / 4h / D. Calcul dans le navigateur (aucun appel serveur). =====
const CANDLE_RSI_LEN = 14, CANDLE_RSI_MA = 14, CANDLE_RSI_LB = 5, CANDLE_RSI_MIN = 5, CANDLE_RSI_MAX = 60, CANDLE_RSI_TF = { 60: 1, 240: 1, '1D': 1 };
let candleRsi = true; // roue > « RSI » (enregistré)
try { candleRsi = localStorage.getItem('candleRsi') !== '0'; } catch (e) { /* pas de stockage */ }
function candleRsiCalc(bars) { // bars : [t, o, h, l, c] ; r / ma : NaN tant qu'il n'y a pas assez de barres
  const n = bars.length, L = CANDLE_RSI_LEN, M = CANDLE_RSI_MA, K = CANDLE_RSI_LB;
  const r = new Float64Array(n).fill(NaN), ma = new Float64Array(n).fill(NaN), bull = [], bear = [];
  let up = 0, dn = 0;
  for (let i = 1; i < n; i++) { // ta.rma : démarre sur la moyenne simple des 14 premières variations
    const d = bars[i][4] - bars[i - 1][4], g = Math.max(d, 0), p = Math.max(-d, 0);
    if (i <= L) { up += g / L; dn += p / L; if (i < L) continue; } else { up = (up * (L - 1) + g) / L; dn = (dn * (L - 1) + p) / L; }
    r[i] = dn === 0 ? 100 : up === 0 ? 0 : 100 - 100 / (1 + up / dn);
  }
  for (let i = L + M - 1; i < n; i++) { let s = 0; for (let q = i - M + 1; q <= i; q++) s += r[q]; ma[i] = s / M; }
  // divergences : le pivot (barre p) n'est connu que 5 barres plus tard (barre i = p + 5), comme dans le script.
  // Particularité Pine v6 reproduite exprès (parité avec TradingView) : « A and _inRange(plFound[1]) » n'exécute le ta.barssince de _inRange que si A est vraie ;
  // l'écart « 5 à 60 » se compte donc en barres où A est vraie, depuis la dernière d'entre elles qui suivait la confirmation d'un pivot (75 / 75 identiques à TradingView).
  for (const [isLow, list] of [[true, bull], [false, bear]]) {
    let p0 = -1, p1 = -1, count = -1, justFound = false; // p0 / p1 : dernier et avant-dernier pivots confirmés
    for (let i = L + 2 * K; i < n; i++) {
      const p = i - K;
      let found = true;
      for (let q = p - K; q <= p + K; q++) if (q !== p && !(isLow ? r[q] > r[p] : r[q] < r[p])) { found = false; break; }
      if (found) { p1 = p0; p0 = p; }
      if (p1 >= 0 && (isLow ? r[p] > r[p1] : r[p] < r[p1])) {
        if (justFound) count = 0; else if (count >= 0) count++;
        if (found && count >= CANDLE_RSI_MIN && count <= CANDLE_RSI_MAX && (isLow ? bars[p][3] < bars[p1][3] : bars[p][2] > bars[p1][2])) list.push({ i: p, from: p1 });
      }
      justFound = found;
    }
  }
  return { r, ma, bull, bear };
}
const candleRsiCache = {};
function candleRsiGet(key, bars) {
  const a = bars[0], z = bars[bars.length - 1], k = bars.length + '|' + a[0] + '|' + z[0] + '|' + z[2] + '|' + z[3] + '|' + z[4], c = candleRsiCache[key];
  return c && c.k === k ? c.v : (candleRsiCache[key] = { k, v: candleRsiCalc(bars) }).v;
}
// hauteur de la bande RSI sous le graphique (0 = pas de bande)
const candleRsiPaneH = (base) => (candleRsi && CANDLE_RSI_TF[candleHistTf] && !rp.on && !candleMini ? Math.round(Math.min(190, Math.max(110, base * 0.2))) : 0);
// couleurs des extrêmes RENFORCÉES à la demande (le script TradingView part de transparent à 70 / 30) : visibles dès le dépassement, presque pleines à 85 / 15
// bande RSI : placée sous le graphique des prix (y de H à H + P), mêmes abscisses que les bougies de l'historique
function candleRsiSvg(id, hist, g) {
  const { W, H, P, AX, edge, hs, sg, jMin, jMax } = g, xr = W - AX, uid = 'rsi-' + id, v = candleRsiGet(id + '|' + candleHistTf, hist), last = hist.length - 1;
  let vlo = 28, vhi = 72;
  for (let j = jMin; j <= jMax; j++) { const i = last - j * sg; if (i < 0 || i > last) continue; for (const s of [v.r[i], v.ma[i]]) { if (s < vlo) vlo = s; if (s > vhi) vhi = s; } }
  vlo -= 4; vhi += 4;
  const y = (s) => H + 4 + (1 - (s - vlo) / (vhi - vlo)) * (P - 8), f = (s) => s.toFixed(1);
  const xOf = (k) => edge - (Math.floor((last - k) / sg) + 0.5) * hs;
  const line = [], maPts = [];
  for (let j = jMax; j >= jMin; j--) {
    const i = last - j * sg;
    if (i < 0 || i > last) continue;
    const x = f(edge - (j + 0.5) * hs);
    if (!Number.isNaN(v.r[i])) line.push([x, f(y(v.r[i]))]);
    if (!Number.isNaN(v.ma[i])) maPts.push(x + ',' + f(y(v.ma[i])));
  }
  const grad = (name, a, b, col, oa, ob) => `<linearGradient id="${uid}-${name}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${f(y(a))}" y2="${f(y(b))}"><stop offset="0" stop-color="${col}" stop-opacity="${oa}"/><stop offset="1" stop-color="${col}" stop-opacity="${ob}"/></linearGradient>`;
  const clip = (name, top, bot) => `<clipPath id="${uid}-${name}"><rect x="0" y="${f(top)}" width="${xr}" height="${f(Math.max(0, bot - top))}"/></clipPath>`;
  let s = `<defs>${clip('all', H, H + P)}${clip('ob', H, y(70))}${clip('os', y(30), H + P)}${grad('gu', 85, 70, '#4CAF50', 0.95, 0.45)}${grad('gd', 30, 15, '#F23645', 0.45, 0.95)}</defs>`;
  s += `<line x1="0" x2="${W}" y1="${H + 0.5}" y2="${H + 0.5}" stroke="#2a2e39" stroke-width="1"/><g class="pc-rsi" clip-path="url(#${uid}-all)">`;
  s += `<rect x="0" y="${f(y(70))}" width="${xr}" height="${f(y(30) - y(70))}" fill="#7E57C2" fill-opacity="0.1"/>`;
  for (const [lv, op] of [[70, 1], [50, 0.5], [30, 1]]) s += `<line x1="0" x2="${xr}" y1="${f(y(lv))}" y2="${f(y(lv))}" stroke="#787B86" stroke-opacity="${op}" stroke-width="0.8" stroke-dasharray="4 4"/>`;
  if (line.length > 1) {
    const poly = line[0][0] + ',' + f(y(50)) + ' ' + line.map((p) => p.join(',')).join(' ') + ' ' + line[line.length - 1][0] + ',' + f(y(50));
    s += `<polygon points="${poly}" fill="url(#${uid}-gu)" clip-path="url(#${uid}-ob)"/><polygon points="${poly}" fill="url(#${uid}-gd)" clip-path="url(#${uid}-os)"/>`;
    if (maPts.length > 1) s += `<polyline class="pc-rsi-ma" points="${maPts.join(' ')}" fill="none" stroke="#FFEB3B" stroke-width="0.9" stroke-linejoin="round"/>`;
    s += `<polyline class="pc-rsi-line" points="${line.map((p) => p.join(',')).join(' ')}" fill="none" stroke="#7E57C2" stroke-width="1.2" stroke-linejoin="round"/>`;
  }
  for (const [list, col, isBull] of [[v.bull, '#4CAF50', true], [v.bear, '#F23645', false]]) {
    for (const d of list) {
      const xa = xOf(d.from), xb = xOf(d.i), yb = y(v.r[d.i]);
      if (xb < -20 || xa > xr + 20) continue;
      const m = isBull ? 1 : -1, ly = Math.min(H + P - 13, Math.max(H + 1, isBull ? yb + 6 : yb - 18)); // étiquette sous le creux / au-dessus du sommet, gardée dans la bande
      s += `<line class="pc-rsi-div" x1="${f(xa)}" y1="${f(y(v.r[d.from]))}" x2="${f(xb)}" y2="${f(yb)}" stroke="${col}" stroke-width="2"/>` +
        `<path d="M${f(xb)} ${f(yb + m)}l-4 ${m * 6}h8z" fill="${col}"/><rect class="pc-rsi-lbl" x="${f(xb - 13)}" y="${f(ly)}" width="26" height="12" rx="2" fill="${col}"/>` +
        `<text x="${f(xb)}" y="${f(ly + 9)}" text-anchor="middle" style="fill:#fff;font-size:8.5px;font-weight:700;pointer-events:none">${isBull ? 'Bull' : 'Bear'}</text>`;
    }
  }
  s += '</g>';
  const lr = v.r[last], lm = v.ma[last];
  s += `<text class="pc-rsi-name" x="6" y="${H + 12}" style="font-size:10px;fill:#d1d4dc;pointer-events:none">RSI 14<tspan fill="#9575CD" dx="6">${Number.isNaN(lr) ? '' : lr.toFixed(2)}</tspan><tspan fill="#FFEB3B" dx="6">${Number.isNaN(lm) ? '' : lm.toFixed(2)}</tspan></text>`;
  if (AX) {
    const tags = [[lr, '#7E57C2', '#fff'], [lm, '#FFEB3B', '#0b0b0b']].filter((t) => !Number.isNaN(t[0])).map(([val, bg, fg]) => ({ y: Math.min(H + P - 7, Math.max(H + 7, y(val))), val, bg, fg }));
    if (tags.length === 2 && Math.abs(tags[0].y - tags[1].y) < 13) { const dir = tags[1].y >= tags[0].y ? 1 : -1; tags[1].y = tags[0].y + 13 * dir; if (tags[1].y > H + P - 7 || tags[1].y < H + 7) tags[1].y = tags[0].y - 13 * dir; }
    for (const lv of [70, 50, 30]) if (!tags.some((t) => Math.abs(t.y - y(lv)) < 11)) s += `<text x="${xr + 3}" y="${f(y(lv) + 3.5)}" class="pc-ax pc-pax">${lv}</text>`;
    for (const t of tags) s += `<rect x="${xr + 1}" y="${f(t.y - 6.5)}" width="${AX - 2}" height="13" rx="2" fill="${t.bg}"/><text x="${f(xr + AX / 2)}" y="${f(t.y + 3.5)}" text-anchor="middle" style="fill:${t.fg};font-size:10px;font-weight:700;pointer-events:none">${t.val.toFixed(1)}</text>`;
  }
  return s;
}
// ===== Partie droite du graphique : jeux de bougies placés comme dans DTFX — 30m, 1h, 4h, journalier (de gauche à droite), les plus récentes à droite de chaque jeu, avec les bougies jaunes =====
// Nombre de bougies réglable par jeu (roue ⚙, 1 à 20, 5 par défaut, mémorisé sur l'appareil). Données : fichiers GitHub UNIQUEMENT (aucun appel Vercel).
const CANDLE_SETS = [['30', '30m', 1800], ['60', '1h', 3600], ['240', '4h', 14400], ['1D', 'D', 86400]];
const CANDLE_SET_GAP = 2, CANDLE_SET_MAX = 20, CANDLE_SET_LS = 'candleSetCountV1';
const candleSetN = { 30: 5, 60: 5, 240: 5, '1D': 5 };
try { const j = JSON.parse(localStorage.getItem(CANDLE_SET_LS) || '{}'); for (const [k] of CANDLE_SETS) if (j[k] >= 1 && j[k] <= CANDLE_SET_MAX) candleSetN[k] = Math.round(j[k]); } catch (e) { /* pas de stockage : 5 par jeu */ }
// Jeux masqués (icône œil dans la roue ⚙), mémorisés sur l'appareil
const CANDLE_SET_OFF_LS = 'candleSetHiddenV1', candleSetOff = new Set();
try { for (const k of JSON.parse(localStorage.getItem(CANDLE_SET_OFF_LS) || '[]')) if (CANDLE_SETS.some((x) => x[0] === k)) candleSetOff.add(k); } catch (e) { /* pas de stockage : tout affiché */ }
const candleSetsOn = () => CANDLE_SETS.filter(([k]) => !candleSetOff.has(k));
const CANDLE_UNITS_MIN = 12; // plancher : la largeur des bougies de l'historique dépend de ce total, elle ne doit pas exploser quand on masque des jeux
const candleRightUnits = () => { const on = candleSetsOn(); return Math.max(CANDLE_UNITS_MIN, on.reduce((a, [k]) => a + candleSetN[k], 0) + CANDLE_SET_GAP * Math.max(0, on.length - 1) + 2); };
const candleDay5 = {}; // paire -> { bars, at, busy } : 5 min récentes, pour les bougies en formation et le jeu 30m
function candleDayEnsure(id) { // charge les 1h, 4h, 1D et les 5 min récentes de la paire
  if (!id) return;
  candleHistEnsure(id, '60');
  candleHistEnsure(id, '240');
  candleHistEnsure(id, '1D'); // jeu journalier + PWH/PWL et PMH/PML (au plus toutes les 5 min)
  if (candleZones && candleHistTf === '60') candleHistEnsure(id, '5'); // boules de sweep en 1h : calculées sur les 5 min (fichier GitHub)
  const m = candleDay5[id] || (candleDay5[id] = { bars: [], at: 0, busy: false });
  if (m.busy || Date.now() - m.at < 55000) return;
  m.busy = true;
  m.at = Date.now(); // délai compté depuis le début de la lecture : la minute suivante relit bien
  fetch(`https://raw.githubusercontent.com/ariinui-marche/ariinui-marche.github.io/candle-data/5/${id}.recent.json`, { cache: 'no-store', signal: AbortSignal.timeout(15000) })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => { if (j && j.bars && j.bars.length) { m.bars = j.bars; m.upd = Date.parse(j.updated) || 0; if (!cg.mode && !cg.pts.size && !rp.on) candleRedraw(id, candleViewOf(id)); } })
    .catch(() => { /* on garde les bougies déjà chargées */ })
    .finally(() => { m.busy = false; });
}
function candleAgg(bars, sec, off) { // barres fines -> barres de "sec" secondes, calées sur la phase "off" ; first = heure de la 1re barre fine du groupe
  const agg = new Map();
  for (const b of bars) {
    const k = Math.floor((b[0] - off) / sec) * sec + off, g = agg.get(k);
    if (!g) agg.set(k, { first: b[0], bar: [k, b[1], b[2], b[3], b[4]] });
    else { g.bar[2] = Math.max(g.bar[2], b[2]); g.bar[3] = Math.min(g.bar[3], b[3]); g.bar[4] = b[4]; }
  }
  return agg;
}
function candleTfBars(id, tf, sec, dly, rpCut) { // série [t,o,h,l,c] d'un jeu ; replay : seules les barres closes avant la position (jamais le futur)
  const H = (k) => { const h = candleHistData[id + '|' + k]; return h && h.bars.length ? h.bars : null; };
  const m = candleDay5[id], m5 = !rpCut && m && m.bars.length ? m.bars : null;
  let bars;
  if (tf === '30') {
    const src = rpCut ? H('5') || (m && m.bars) || [] : m5 || [], h1 = H('60'), off = h1 ? h1[h1.length - 1][0] % 1800 : 60;
    let part = src;
    if (rpCut) { let a = 0, b = src.length; while (a < b) { const x = (a + b) >> 1; if (src[x][0] < rpCut) a = x + 1; else b = x; } part = src.slice(Math.max(0, a - (CANDLE_SET_MAX + 2) * 6), a); }
    const all = [...candleAgg(part, sec, off).values()];
    if (all.length && all[0].first - all[0].bar[0] > 360) all.shift(); // 1er groupe tronqué
    bars = all.map((g) => g.bar);
  } else if (tf === '1D') {
    const key = (t) => Math.floor((t + 7200) / 86400), map = new Map();
    for (const b of H('1D') || []) map.set(key(b[0]), b);
    for (const b of dly || []) map.set(key(b[0]), b); // D récentes : mêmes bougies que Fibo et PDH / PDL
    bars = [...map.values()].sort((a, b) => a[0] - b[0]);
    if (m5 && bars.length) { // journée en formation : haut, bas et clôture suivent les 5 min
      const last = bars[bars.length - 1], k = key(last[0]), today = m5.filter((b) => key(b[0]) === k);
      if (today.length) bars[bars.length - 1] = [last[0], last[1], Math.max(last[2], ...today.map((b) => b[2])), Math.min(last[3], ...today.map((b) => b[3])), today[today.length - 1][4]];
    }
  } else {
    bars = H(tf) || [];
    if (!rpCut) bars = bars.slice(-80);
    if (m5 && bars.length) { // remplace ou ajoute la dernière bougie du fichier et les suivantes avec les 5 min
      const lastT = bars[bars.length - 1][0], map = new Map(bars.map((b) => [b[0], b]));
      for (const [k, g] of candleAgg(m5, sec, lastT % sec)) if (k >= lastT && g.first - k <= 360) map.set(k, g.bar);
      bars = [...map.values()].sort((a, b) => a[0] - b[0]);
    }
  }
  if (!rpCut) return bars;
  if (tf === '1D') { // replay : D du fichier jusqu'à la D en formation calculée à la position (dly du replay)
    const d0 = dly && dly.length ? dly[dly.length - 1] : null;
    return bars.filter((b) => (d0 ? b[0] <= d0[0] : b[0] + sec <= rpCut));
  }
  return bars.filter((b) => b[0] + sec <= rpCut);
}
function candleSetsOf(id, dly, rpCut) { // [{ tf, name, items: [null | { t, c: [o,h,l,c], yl: niveau balayé ou null }] }]
  const now = Date.now() / 1000;
  return candleSetsOn().map(([tf, name, sec]) => {
    const n = candleSetN[tf], bars = id ? candleTfBars(id, tf, sec, dly, rpCut) : [], items = [];
    for (let j = 0; j < n; j++) {
      const i = bars.length - n + j, b = i >= 0 ? bars[i] : null;
      items.push(b ? { t: b[0], c: [b[1], b[2], b[3], b[4]], yl: rpCut || b[0] + sec <= now ? candleYellowLevel(bars[i - 1], b) : null } : null);
    }
    return { tf, name, items };
  });
}
function candleSetsCandles(sets) { // positions (en unités) : un espace entre les bougies, un plus grand entre les jeux
  let cur = 1;
  const out = [];
  sets.forEach((st, g) => {
    st.items.forEach((x, j) => {
      let dn = '';
      if (x && st.tf === '1D') dn = CANDLE_DAYFR[new Date((x.t + 7200) * 1000).getUTCDay()];
      if (x && st.tf === '60') { const hr = new Date((x.t - 36000) * 1000).getUTCHours(); if ([12, 14, 17, 22, 2, 7].includes(hr)) dn = String(hr).padStart(2, '0') + 'h'; } // heures UTC-10 des anciens POH
      out.push({ set: g, first: j === 0, dn, pos: cur + 0.5, wd: 1, c: x && x.c, yl: x ? x.yl : null, tf: st.tf });
      cur += 1;
    });
    cur += CANDLE_SET_GAP;
  });
  return out;
}
const candleScaleDay = (day, cs) => Object.assign({}, day, { c: Object.assign({}, day && day.c, Object.fromEntries(cs.map((x, k) => ['s' + k, x.c]).filter((e) => e[1]))) }); // l'échelle de prix contient toutes les bougies affichées
function candleSvg(day, dly, view, id) {
  const rpx = candleRpPoh(id); // replay : POH / daily calculés à la position du replay
  if (rpx) { day = rpx.day; dly = rpx.dly; }
  const sets = candleSetsOf(id, dly, rpx ? rp.t + (+candleHistTf || 1) * 60 : 0);
  const cs = candleSetsCandles(sets);
  const units = candleRightUnits();
  const vals = cs.filter((x) => x.c);
  if (!vals.length && sets.length && !(id && rp.on && rp.id === id)) return ''; // sets vide = tous les jeux masqués : le graphique reste (lignes, historique)
  const { W, H, P } = candleDims();
  const { AX, TOP, BOT, LEFT } = CANDLE_G;
  const hist = id ? candleHistBars(id) : null;
  const RP = !!(id && rp.on && rp.id === id); // replay : POH, Fibo et PDH/PDL masqués (ils montreraient le futur)
  if (RP && !hist) return '';
  const sc = candleScale(dly, candleScaleDay(day, cs), hist, !RP), vw = view || CANDLE_DEF;
  const baseRng = sc.hi - sc.lo, cenV = (sc.hi + sc.lo) / 2 + vw.yp * baseRng, rng = baseRng / vw.yz;
  const lo = cenV - rng / 2, hi = cenV + rng / 2; // fenêtre de prix affichée (zoom vertical + décalage)
  const y = (v) => TOP + (1 - (v - lo) / rng) * (H - TOP - BOT);
  const dec = candleDec(hi);
  const fmt = (v) => v.toFixed(dec);
  const stepP = candleNiceStep(rng, 8);
  let grid = '';
  for (let v = Math.ceil(lo / stepP) * stepP; v <= hi; v += stepP) {
    grid += `<text x="${W - AX + 3}" y="${(y(v) + 4).toFixed(1)}" class="pc-ax pc-pax"${candleAxFit(fmt(v))}>${fmt(v)}</text>`; // seuls les chiffres de l'échelle : plus de lignes grises horizontales
  }
  // avec l'historique : les POH occupent la moitié droite, l'historique la moitié gauche ; zoom/déplacement s'appliquent à l'ensemble
  const split = hist ? 0.5 : 0, plotW0 = W - AX - LEFT, stepB = plotW0 * (1 - split) / units;
  const step = stepB * vw.xz, xOff = vw.xp * (W - AX) + split * plotW0 * vw.xz; // zoom horizontal + décalage
  const hl = RP ? hist[hist.length - 1] : null;
  // dernier prix : indépendant des jeux affichés (5 min récentes, sinon dernière journalière)
  const m5l = !RP && candleDay5[id] && candleDay5[id].bars.length ? candleDay5[id].bars[candleDay5[id].bars.length - 1] : null, d0l = (dly || [])[(dly || []).length - 1];
  const live = m5l && (!d0l || m5l[0] >= d0l[0]) ? m5l : d0l;
  const last = RP ? { c: [hl[1], hl[2], hl[3], hl[4]] } : [...cs].reverse().find((x) => x.c) || (live ? { c: live.slice(1, 5) } : null);
  if (!last) return '';
  const lastC = last.c[3], lastCol = last.c[3] >= last.c[0] ? '#089981' : '#f23645'; // ligne du dernier prix : verte si haussière, rouge si baissière
  const body = cs.map((x, i) => {
    const cx = LEFT + xOff + step * x.pos, bw = Math.min(step * x.wd * 0.74, 120);
    if (!x.c) return '';
    const [o, h, l, c] = x.c;
    let col = c >= o ? CANDLE_UP : CANDLE_DN;
    const yel = x.yl !== null && x.yl !== undefined;
    if (yel) col = CANDLE_YEL;
    const top = y(Math.max(o, c)), ht = Math.max(1, Math.abs(y(o) - y(c)));
    const vis = h >= lo && l <= hi; // la bougie touche la zone affichée
    const lf = Math.min(44, 11 * step / stepB, 0.95 * step * (x.tf === '60' ? 2 : 1) / (0.62 * Math.max(2, String(x.dn).length))); // libellé jamais plus large que sa place
    return (vis && lf >= 3.5 && x.dn ? `<text x="${cx.toFixed(1)}" y="${Math.min(H - 6 * lf / 11, Math.max(1.3 * lf, y(h) - 0.55 * lf)).toFixed(1)}" text-anchor="middle" class="pc-lbl" style="fill:${col};font-size:${lf.toFixed(1)}px">${x.dn}</text>` : '') +
      `<line x1="${cx.toFixed(1)}" x2="${cx.toFixed(1)}" y1="${y(h).toFixed(1)}" y2="${y(l).toFixed(1)}" stroke="${col}" stroke-width="0.9"/>` +
      (yel && !x.first ? `<line class="pc-yline" x1="${(cx - step).toFixed(1)}" x2="${(cx + bw / 2).toFixed(1)}" y1="${y(x.yl).toFixed(1)}" y2="${y(x.yl).toFixed(1)}" stroke="${CANDLE_YEL_LINE}" stroke-width="1.4"/>` : '') +
      `<rect class="pc-set pc-s${x.tf}${yel ? ' pc-yel' : ''}" x="${(cx - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${ht.toFixed(1)}" fill="${c >= o && !yel ? '#0b0b0b' : col}" stroke="${col}" stroke-width="0.9"/>`;
  }).join('') + sets.map((st, g) => { // nom de chaque jeu au-dessus de sa bougie la plus haute
    const own = cs.filter((x) => x.set === g), v = own.filter((x) => x.c);
    if (!v.length || step * own.length < 14) return '';
    const cx = LEFT + xOff + step * (own[0].pos + own[own.length - 1].pos) / 2, top = y(Math.max(...v.map((x) => x.c[1])));
    return `<text class="pc-setname" x="${cx.toFixed(1)}" y="${Math.max(28, Math.min(H - BOT - 40, top - 18)).toFixed(1)}" text-anchor="middle" style="fill:#d1d4dc;font-size:10px;font-weight:700;pointer-events:none">${st.name}</text>`;
  }).join('');
  const axT = []; // étiquettes des lignes : affichées DANS l'échelle de prix à droite (nom de la ligne à la place du prix), centrées sur la ligne
  let fib = '';
  const fibT = []; // étiquettes Fibo : toujours au centre exact de leur ligne (jamais décalées), taille ajustée au zoom
  const daily = cs.filter((x) => x.tf === '1D'), x0d = daily[daily.length - 1], d1x = daily[daily.length - 2] || x0d || { pos: 1.5 }; // jeu journalier masqué : les lignes partent du début de la partie droite
  const fl = RP ? null : candleFibLevels(dly);
  if (fl && d1x) {
    const x0 = LEFT + xOff + step * d1x.pos;
    fib = fl.filter((f) => f.v >= lo && f.v <= hi).map((f) => { fibT.push({ y: y(f.v), t: f.t + '%' }); return `<line x1="${x0.toFixed(1)}" x2="${W - AX}" y1="${y(f.v).toFixed(1)}" y2="${y(f.v).toFixed(1)}" stroke="#f5b642" stroke-opacity="0.5" stroke-width="0.7" stroke-dasharray="1 4" stroke-linecap="round"/>`; }).join('');
  }
  let hb = '', evb = '', sepSvg = '', xhT = '', zoneSvg = '', rsiSvg = '';
  if (hist) {
    const hs0 = stepB / 3 * vw.xz, edge = LEFT + xOff - stepB * 0.5 * vw.xz; // hs0 = largeur d'une barre
    const sg = Math.max(1, Math.floor(1.2 / hs0)); // très dézoomé : bougies regroupées (comme TradingView), le graphique reste fluide quel que soit le zoom
    const hs = hs0 * sg, hw = Math.max(1, hs * 0.7);
    if (candleXh && candleXh.id === id) { const j = Math.floor((edge - candleXh.x) / hs), i = hist.length - 1 - j * sg; if (candleXh.x <= edge && j >= 0 && i >= 0) xhT = candleXhTime(hist[i][0]); } // les barres vont vers la gauche depuis `edge` (dernière barre) ; pas d'heure au-dessus des POH ni du futur
    const jMin = Math.max(0, Math.floor((edge - (W - AX)) / hs) - 1), jMax = Math.min(Math.ceil(hist.length / sg) - 1, Math.ceil((edge + hs) / hs));
    const is1D = candleHistTf === '1D' || candleHistTf === '1W', tfMin = candleHistTf === '1W' ? 10080 : is1D ? 1440 : +candleHistTf, tfSec = tfMin * 60, kLbl = Math.max(1, Math.round(80 / hs));
    if (candleFocusMark && candleFocusMark.id === id && !is1D) { // repère de l'événement ALERTE : dernière barre dont l'heure d'ouverture <= heure de l'événement
      let a = 0, b = hist.length - 1;
      while (a < b) { const m = (a + b + 1) >> 1; if (hist[m][0] <= candleFocusMark.t) a = m; else b = m - 1; }
      const fx = edge - (Math.floor((hist.length - 1 - a) / sg) + 0.5) * hs;
      if (fx >= 0 && fx <= W - AX) evb += `<line x1="${fx.toFixed(1)}" x2="${fx.toFixed(1)}" y1="0" y2="${H - BOT - 30}" stroke="#5cc8ff" stroke-width="1" stroke-dasharray="4 4" stroke-opacity=".8"/>` +
        `<path d="M${(fx - 7).toFixed(1)} ${H - BOT - 2} L${(fx + 7).toFixed(1)} ${H - BOT - 2} L${fx.toFixed(1)} ${H - BOT - 14} Z" fill="#5cc8ff"/>`;
    }
    const tLast = hist[hist.length - 1][0], noClose = /^(BTC|ETH|SOL|XRP)/.test(id), xMax = W - AX, R = 12;
    const futStart = LEFT + xOff + step * units; // le futur commence à droite du bloc de la journée et se prolonge à l'infini
    const phase = (t) => ((t % 604800) + 604800) % 604800;
    const closedAt = (t) => !noClose && phase(t) >= 165600 && phase(t) < 338400; // marché fermé du vendredi 22:00 UTC au dimanche 22:00 UTC (pas de barres le week-end ; crypto : jamais)
    const openSecs = (a, b) => { // secondes de marché ouvert entre a et b
      let tot = b - a;
      if (!noClose) for (let w = Math.floor((a - 338400) / 604800); w * 604800 + 165600 < b; w++) tot -= Math.max(0, Math.min(b, w * 604800 + 338400) - Math.max(a, w * 604800 + 165600));
      return tot;
    };
    const fxBar = (k) => futStart + (k - 0.5) * hs0; // centre de la k-ième barre future (k >= 1)
    const barShift = tfMin >= 60 ? 60 : 0; // les barres 1h / 4h sont datées hh:01 (comme TradingView), les barres 1 et 5 min hh:mm
    const hourStep = is1D ? 0 : ([60, 300, 900, 1800, 3600, 7200, 10800, 14400, 21600, 43200].find((s) => s >= tfSec && s / tfSec * hs0 >= 80) || 0); // pas des étiquettes d'heure ; 0 = jours seulement
    const ticks = [], wdays = [];
    candleEvHits[id] = [];
    if (candleEcoEv.length && id) { // news à fort impact (aussi sur 1D / 1W : une pastille par devise et par bougie ; pas de futur sur 1D) (passé ET futur) : pastille drapeau rond à anneau rouge sur l'axe du temps, sur UNE seule rangée comme TradingView, + trait vertical gris très discret
      const ccys = chartsPairCcys(id), groups = new Map(), cy = H - BOT - R - 4;
      for (const e of candleEcoEv) {
        if (ccys.indexOf(e.country) < 0 || e._t < hist[0][0] || (RP && e._t >= tLast + tfSec) || (is1D && e._t >= tLast + tfSec)) continue; // replay : pas de news futures (leur résultat serait connu)
        let key, x;
        if (e._t < tLast + tfSec) { // la pastille est posée sur la barre qui contient l'heure de la news (dernière barre dont l'heure d'ouverture <= heure de la news)
          let lo2 = 0, hi2 = hist.length - 1;
          while (lo2 < hi2) { const m = (lo2 + hi2 + 1) >> 1; if (hist[m][0] <= e._t) lo2 = m; else hi2 = m - 1; }
          const jg = Math.floor((hist.length - 1 - lo2) / sg);
          x = edge - (jg + 0.5) * hs; key = e.country + '|p|' + jg;
        } else {
          const k = Math.floor(openSecs(tLast, e._t) / tfSec);
          x = fxBar(k); key = e.country + '|f|' + k;
        }
        if (!groups.has(key)) groups.set(key, { x, ccy: e.country, list: [] });
        groups.get(key).list.push(e);
      }
      const seen = {};
      [...groups.values()].sort((a, b) => a.x - b.x).forEach((g) => {
        const kx = Math.round(g.x), n = seen[kx] || 0; seen[kx] = n + 1;
        const x = g.x + n * R * 1.1; // deux devises sur la même barre : pastilles côte à côte
        if (x < -R || x > xMax + R) return;
        g.list.sort((a, b) => a._t - b._t);
        sepSvg += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="0" y2="${(cy - R).toFixed(1)}" stroke="#232323" stroke-width="1" stroke-dasharray="5 6"/>`;
        evb += `<circle cx="${x.toFixed(1)}" cy="${cy}" r="${R - 1}" fill="#000" stroke="#ef5350" stroke-width="2"/>` +
          `<image href="https://hatscripts.github.io/circle-flags/flags/${CANDLE_FLAG[g.ccy] || 'un'}.svg" x="${(x - R + 4).toFixed(1)}" y="${cy - R + 4}" width="${2 * R - 8}" height="${2 * R - 8}"/>`;
        candleEvHits[id].push({ x, y: cy, r: R, list: g.list });
      });
    }
    let sepX = -1e9, ylSvg = '';
    for (let j = jMin; j <= jMax; j++) { // j = rang du groupe (1 bougie par groupe quand le zoom est normal)
      const i0 = hist.length - 1 - j * sg, iLo = Math.max(0, i0 - sg + 1);
      let b = hist[i0];
      if (sg > 1) { let gh = -Infinity, gl = Infinity; for (let q = iLo; q <= i0; q++) { if (hist[q][2] > gh) gh = hist[q][2]; if (hist[q][3] < gl) gl = hist[q][3]; } b = [hist[i0][0], hist[iLo][1], gh, gl, hist[i0][4]]; }
      const yl = sg === 1 && CANDLE_YEL_TF[candleHistTf] && (RP ? j > 0 : b[0] + CANDLE_YEL_TF[candleHistTf][1] <= Date.now() / 1000 || j > 0) ? candleYellowLevel(hist[i0 - 1], b) : null;
      const x = edge - (j + 0.5) * hs, col = yl !== null ? CANDLE_YEL : b[4] >= b[1] ? CANDLE_UP : CANDLE_DN;
      if (yl !== null) ylSvg += `<line class="pc-yline" x1="${(x - hs).toFixed(1)}" x2="${x.toFixed(1)}" y1="${y(yl).toFixed(1)}" y2="${y(yl).toFixed(1)}" stroke="${CANDLE_YEL_LINE}" stroke-width="1.4"/>`;
      hb += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${y(b[2]).toFixed(1)}" y2="${y(b[3]).toFixed(1)}" stroke="${col}" stroke-width="0.7"/>` +
        `<rect${yl !== null ? ' class="pc-yel"' : ''} x="${(x - hw / 2).toFixed(1)}" y="${y(Math.max(b[1], b[4])).toFixed(1)}" width="${hw.toFixed(1)}" height="${Math.max(1, Math.abs(y(b[1]) - y(b[4]))).toFixed(1)}" fill="${col}"/>`;
      const older = hist[iLo - 1]; // barre précédente
      if (is1D) {
        if (j % kLbl === 0) hb += `<text x="${x.toFixed(1)}" y="${H - 3}" text-anchor="middle" class="pc-ax" style="font-size:9px">${new Date((b[0] - 36000) * 1000).toISOString().slice(2, 10)}</text>`;
        continue;
      }
      if (!older) continue;
      const dB = Math.floor((b[0] - 36000) / 86400), dO = Math.floor((older[0] - 36000) / 86400);
      const sess = Math.floor((b[0] - 79200) / 86400) !== Math.floor((older[0] - 79200) / 86400); // 1re barre de la séance (12:01 UTC-10) : trait pointillé pile sur cette barre
      if (sess && Math.abs(x - sepX) >= 20) { sepSvg += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="0" y2="${H}" stroke="#4a4a4a" stroke-width="1" stroke-dasharray="1 2.75"/>`; sepX = x; }
      if (dB !== dO) { // minuit UTC-10 : numéro du jour (gras), ou nom du mois au changement de mois ; le nom du jour est posé au même endroit
        const dt = new Date((b[0] - 36000) * 1000), mo = new Date((older[0] - 36000) * 1000).getUTCMonth() !== dt.getUTCMonth();
        ticks.push({ x, w: mo ? 4 : 3, t: mo ? CANDLE_MON[dt.getUTCMonth()] : dt.getUTCDate() });
        if ((b[0] - 36000) % 86400 <= 60) wdays.push({ x, d: dt.getUTCDay() });
      } else if (hourStep) {
        if (sess) ticks.push({ x, w: 2, t: alerteTime(b[0]) }); // « 12:01 » : début de séance
        else { const r = (b[0] - 36000) % hourStep; if (r === 0 || (r === 60 && !((older[0] - 36000) % hourStep === 0))) ticks.push({ x, w: 1, t: alerteTime(b[0]) }); }
      }
    }
    hb += ylSvg; // traits des niveaux balayés, par-dessus les bougies
    if (is1D || ['240', '60', '5', '1'].includes(candleHistTf)) { // moyennes mobiles : EMA 8 / 21 en 1D, 4h, 1h, 5 min et 1 min ; calculées sur toutes les bougies chargées, tracées sur la fenêtre visible
      for (const [n, colM] of [[21, '#E040FB'], [8, '#FF9800']]) {
        const ev = new Float64Array(hist.length), al = 2 / (n + 1); ev[0] = hist[0][4]; for (let q = 1; q < hist.length; q++) ev[q] = hist[q][4] * al + ev[q - 1] * (1 - al);
        let pts = '';
        for (let j = jMax; j >= jMin; j--) { const i0 = hist.length - 1 - j * sg; if (i0 < n - 1 || i0 >= hist.length) continue; pts += `${(edge - (j + 0.5) * hs).toFixed(1)},${y(ev[i0]).toFixed(1)} `; }
        if (pts) hb += `<polyline points="${pts.trim()}" fill="none" stroke="${colM}" stroke-width="0.9" stroke-linejoin="round" stroke-opacity=".95"/>`;
      }
    }
    if (!is1D && futStart < xMax + 60) { // axe du temps du FUTUR (à droite des POH) : mêmes règles que l'historique, jours ouvrés seulement
      const nBar = (t) => Math.round(openSecs(tLast, t + barShift) / tfSec);
      for (let d = 0, tt = (Math.floor((tLast - 36000) / 86400) + 1) * 86400 + 36000; d < 400; d++, tt += 86400) { // minuits UTC-10 suivants
        const ts = tt + 43200; // début de séance (12:00 UTC-10 = 22:00 UTC)
        if (!closedAt(ts)) {
          const ks = nBar(ts), xs = fxBar(ks);
          if (xs <= xMax && xs >= 0 && ks >= 1) { sepSvg += `<line x1="${xs.toFixed(1)}" x2="${xs.toFixed(1)}" y1="0" y2="${H}" stroke="#4a4a4a" stroke-width="1" stroke-dasharray="1 2.75"/>`; if (hourStep) ticks.push({ x: xs, w: 2, t: alerteTime(ts + barShift) }); }
        }
        let to = tt;
        if (closedAt(to)) to += 338400 - phase(to); // week-end : le numéro du jour va sur la réouverture du dimanche
        if (to >= tt + 86400) continue;
        const k = nBar(to), x = fxBar(k);
        if (k < 1) continue;
        if (x > xMax) break;
        if (x < 0) continue;
        const dt = new Date((tt - 36000) * 1000);
        ticks.push({ x, w: dt.getUTCDate() === 1 ? 4 : 3, t: dt.getUTCDate() === 1 ? CANDLE_MON[dt.getUTCMonth()] : dt.getUTCDate() });
        if (to === tt) wdays.push({ x, d: dt.getUTCDay() });
      }
      if (hourStep) {
        for (let k = 0, t = (Math.floor((tLast - 36000) / hourStep) + 1) * hourStep + 36000; k < 4000; k++, t += hourStep) {
          const r = (t - 36000) % 86400;
          if (closedAt(t) || r === 0 || r === 43200) continue; // minuit et début de séance : déjà posés ci-dessus
          const n = nBar(t), x = fxBar(n);
          if (n < 1) continue;
          if (x > xMax) break;
          if (x >= 0) ticks.push({ x, w: 1, t: alerteTime(t + barShift) });
        }
      }
    }
    if (P && !RP) rsiSvg = candleRsiSvg(id, hist, { W, H, P, AX, edge, hs, sg, jMin, jMax });
    candlePlanHits[id] = [];
    if (!RP && candleZones && (candleHistTf === '60' || candleHistTf === '240')) { // IFVG / BPR 1h et 4h (Arii SNIPER) : bouton « Zones » de la roue
      const sz = candleSniperZones(hist, tfSec, Date.now() / 1000);
      const idxOf = (t) => { let a = 0, b = hist.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (hist[m][0] <= t) a = m; else b = m - 1; } return a; };
      const xOf = (k) => edge - (Math.floor((hist.length - 1 - k) / sg) + 0.5) * hs;
      for (const [list, isBpr] of [[sz.ifvgs, false], [sz.bprs, true]]) {
        for (const z of list) {
          const xa = xOf(idxOf(z.ts)) - hs / 2, xb = xOf(hist.length - 1) + hs / 2;
          if (xb < 0 || xa > xMax) continue;
          const yt = y(z.top), yb = y(z.bot), x0 = Math.max(-2, xa), w = Math.max(1, Math.min(xb, xMax + 2) - x0);
          if (yb < TOP - 40 || yt > H) continue;
          const col = z.mit ? '#808080' : isBpr ? (z.bull ? '#00E676' : '#FF1744') : (z.bull ? '#00C853' : '#FF1744');
          zoneSvg += `<rect class="pc-sz ${isBpr ? 'pc-sz-bpr' : 'pc-sz-ifvg'}" x="${x0.toFixed(1)}" y="${yt.toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(1, yb - yt).toFixed(1)}" fill="${col}" fill-opacity="${z.mit ? 0.12 : isBpr ? 0.18 : 0.14}" stroke="${col}" stroke-opacity="${z.mit ? 0.32 : isBpr ? 0.38 : 0.34}" stroke-width="${isBpr ? 2 : 1}"${isBpr ? '' : ' stroke-dasharray="2 2"'}/>`;
        }
      }
    }
    if (!RP && candleDtfx && CANDLE_DTFX_TF[candleHistTf]) { // DTFX Samurai : zones, Fibo 0,3 / 0,5 / 0,7 prolongés jusqu'à la dernière barre, points de structure
      const dx = candleDtfxGet(id + '|' + candleHistTf, candleDtfxLive(id, candleHistTf, hist)), xOf = (k) => edge - (Math.floor((hist.length - 1 - Math.min(k, hist.length - 1)) / sg) + 0.5) * hs, xEnd = xOf(hist.length - 1); // bougie ajoutée par les 5 min : dessinée sur la dernière barre affichée
      const zBox = (xa, xb, top, bot, col) => {
        if (xb < 0 || xa > xMax) return;
        const x0 = Math.max(-2, xa), yt = y(Math.max(top, bot)), yb = y(Math.min(top, bot));
        zoneSvg += `<rect class="pc-dtfx" x="${x0.toFixed(1)}" y="${yt.toFixed(1)}" width="${Math.max(1, Math.min(xb, xMax + 2) - x0).toFixed(1)}" height="${Math.max(0.5, yb - yt).toFixed(1)}" fill="${col}" fill-opacity="0.2"/>`;
      };
      for (const z of dx.zones) {
        const col = z.bull ? '#00FF00' : '#800080', r = z.top - z.bot, lv = (f) => (z.bull ? z.bot + r * f : z.top - r * f), xs = xOf(Math.min(z.x1, hist.length - 2));
        zBox(xOf(z.left), xOf(z.right), z.top, z.bot, col);
        zBox(xOf(z.left), xEnd, lv(0.3), lv(0.7), col);
        if (xEnd < 0 || xs > xMax) continue;
        for (const [f, c, dash] of [[0.3, '#FFFF00', '5 4'], [0.5, '#FFFFFF', ''], [0.7, '#FFFF00', '5 4']]) zoneSvg += `<line class="pc-dtfx-fib" x1="${Math.max(-2, xs).toFixed(1)}" x2="${Math.min(xEnd, xMax + 2).toFixed(1)}" y1="${y(lv(f)).toFixed(1)}" y2="${y(lv(f)).toFixed(1)}" stroke="${c}" stroke-width="0.9"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
      }
      if (sg === 1) { // points de structure comme le Pine (masqués seulement quand les bougies sont regroupées, très dézoomé)
        const rad = Math.max(0.8, Math.min(2.2, hs0 * 0.36)).toFixed(1);
        let d = '';
        for (let j = jMin; j <= jMax; j++) { const i = hist.length - 1 - j, m = i >= 0 ? dx.dots[i] : 0; if (m) d += `<circle class="pc-dtfx-dot" cx="${(edge - (j + 0.5) * hs).toFixed(1)}" cy="${(m > 0 ? y(hist[i][2]) - 5 : y(hist[i][3]) + 5).toFixed(1)}" r="${rad}" fill="#808080"/>`; }
        hb += d;
      }
    }
    if (!RP && candleZones && candleHistTf === '60') { // boules et étoiles de sweep en 1h (bouton « Zones ») ; bougie en cours complétée par les 5 min GitHub
      const h5 = candleHistData[id + '|5'], sb = h5 && h5.bars.length > 600 ? candleSweepBallsAll(id, h5.bars) : candleSweepBalls(candleDtfxLive(id, '60', hist)); // tout l'historique 5 min ; en attendant son arrivée : 2 derniers jours sur la 1h
      if (sb) {
        const xOfT = (t) => { let a = 0, b = hist.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (hist[m][0] <= t) a = m; else b = m - 1; } return edge - (Math.floor((hist.length - 1 - a) / sg) + 0.5) * hs; };
        for (const [list, rad, cHi, cLo, op] of [[sb.poh, 4, '#F23645', '#089981', 0.85], [sb.d, 6, '#FF8A80', '#00E676', 0.9]]) {
          for (const m of list) {
            const x = xOfT(m.t), yy = y(m.p);
            if (x < -10 || x > xMax + 10 || yy < TOP - 20 || yy > H) continue;
            hb += `<circle class="pc-ball" cx="${x.toFixed(1)}" cy="${yy.toFixed(1)}" r="${rad}" fill="${m.hi ? cHi : cLo}" fill-opacity="${op}"/>`;
          }
        }
        for (const m of sb.h4) { // étoiles = sweeps 4H, par-dessus les boules (même dessin qu'en 1 min / 5 min)
          const x = xOfT(m.t), yy = y(m.p);
          if (x < -10 || x > xMax + 10 || yy < TOP - 20 || yy > H) continue;
          hb += `<text class="pc-star" x="${x.toFixed(1)}" y="${(yy + 5).toFixed(1)}" text-anchor="middle" style="fill:${m.hi ? '#FF8A80' : '#00E676'};font-size:15px;pointer-events:none">&#9733;</text>`;
        }
      }
    }
    if (!RP && candleBb && CANDLE_BB_TF[candleHistTf]) { // Bollinger sur les bougies affichées : centre bleu, bande haute rouge, bande basse verte, fond bleu à 5 %
      const up = [], mid = [], low = [];
      for (let j = jMax; j >= jMin; j--) {
        const b = candleBbAt(hist, hist.length - 1 - j * sg);
        if (!b) continue;
        const x = (edge - (j + 0.5) * hs).toFixed(1);
        up.push(x + ',' + y(b.u).toFixed(1)); mid.push(x + ',' + y(b.m).toFixed(1)); low.push(x + ',' + y(b.l).toFixed(1));
      }
      if (up.length > 1) {
        zoneSvg += `<polygon class="pc-bbfill" points="${up.concat(low.slice().reverse()).join(' ')}" fill="#2196F3" fill-opacity="0.05"/>`;
        for (const [pts, col] of [[mid, '#2962FF'], [up, '#F23645'], [low, '#089981']]) hb += `<polyline class="pc-bb" points="${pts.join(' ')}" fill="none" stroke="${col}" stroke-width="0.9" stroke-linejoin="round"/>`;
      }
    }
    if (!RP && !is1D && (candleHistTf === '1' || candleHistTf === '5')) { // plans Arii CDX SW : boîte de risque (entrée -> stop) + boîte de gain jusqu'au pic en R, couleur de la session
      const pls = candlePlansGet(id, candleHistTf, hist);
      const idxOf = (t) => { let a = 0, b = hist.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (hist[m][0] <= t) a = m; else b = m - 1; } return a; };
      const xOf = (k) => edge - (Math.floor((hist.length - 1 - k) / sg) + 0.5) * hs;
      if (candleZones && pls && pls.zones) { // zones : FVG de session (couleur de session), IFVG (jaune / orange, rouge si « chaud »), BPR (vert / rouge) ; libellé IFVG dans la zone, BPR juste après
        const zr = (ts, te, v1, v2, col, op, lab, out) => {
          const xa = xOf(idxOf(ts)) - hs / 2, xb = (te === null ? xOf(hist.length - 1) : xOf(idxOf(te))) + hs / 2;
          if (xb < 0 || xa > xMax) return;
          const yt = y(Math.max(v1, v2)), yb = y(Math.min(v1, v2)), x0 = Math.max(-2, xa), w = Math.max(1, Math.min(xb, xMax + 2) - x0), ht = Math.max(1, yb - yt);
          if (yb < TOP - 40 || yt > H) return;
          zoneSvg += `<rect x="${x0.toFixed(1)}" y="${yt.toFixed(1)}" width="${w.toFixed(1)}" height="${ht.toFixed(1)}" fill="${col}" fill-opacity="${op}"/>`;
          const fs = Math.min(11, 0.3 * ht);
          if (lab && fs >= 5) zoneSvg += `<text x="${(out ? x0 + w + 3 : x0 + w - 3).toFixed(1)}" y="${(yt + ht / 2 + fs * 0.35).toFixed(1)}" text-anchor="${out ? 'start' : 'end'}" style="fill:${col};font-size:${fs.toFixed(1)}px;font-weight:700;pointer-events:none">${lab}</text>`;
        };
        for (const f of pls.zones.fvg) zr(f.ts, null, f.top, f.bot, CANDLE_PLAN_SESS[f.sid] || CANDLE_PLAN_SESS[0], 0.35, '', false);
        for (const g of pls.zones.ifv) zr(g.ts, null, g.ot, g.obt, g.hot ? '#f23645' : g.ib ? '#F9A825' : '#E65100', g.hot ? 0.4 : 0.14, 'IFVG', false);
        for (const g of pls.zones.bprs) zr(g.ts, g.te, g.ot, g.obt, g.bull ? '#00E676' : '#FF1744', 0.18, 'BPR', true);
        if (pls.zones.sw) { // marqueurs de sweep (boules POH / daily, étoiles 4H) posés sur l'extrême balayé
          let mk = '';
          const put = (m, kind) => {
            const x = xOf(idxOf(m.t)), yy = y(m.p);
            if (x < -10 || x > xMax + 10 || yy < TOP - 20 || yy > H) return;
            if (kind === 'p') mk += `<circle cx="${x.toFixed(1)}" cy="${yy.toFixed(1)}" r="4" fill="${m.hi ? '#F23645' : '#089981'}" fill-opacity=".85"/>`;
            else if (kind === 'd') mk += `<circle cx="${x.toFixed(1)}" cy="${yy.toFixed(1)}" r="6" fill="${m.hi ? '#FF8A80' : '#00E676'}" fill-opacity=".9"/>`;
            else mk += `<text x="${x.toFixed(1)}" y="${(yy + 5).toFixed(1)}" text-anchor="middle" style="fill:${m.hi ? '#FF8A80' : '#00E676'};font-size:15px;pointer-events:none">&#9733;</text>`;
          };
          for (const m of pls.zones.sw.poh) put(m, 'p');
          for (const m of pls.zones.sw.d) put(m, 'd');
          for (const m of pls.zones.sw.h4) put(m, 'h');
          hb += mk;
        }
      }
      if (candlePlans && pls && pls.length) {
        let ps = '';
        for (const p of pls) {
          const xs = xOf(idxOf(p.ts)) - hs / 2, xe = (p.te === null ? xOf(hist.length - 1) : xOf(idxOf(p.te))) + hs / 2;
          if (xe < 0 || xs > xMax) continue;
          const x0 = Math.max(-2, xs), w = Math.max(2, Math.min(xe, xMax + 2) - x0), R = Math.abs(p.e - p.s), yE = y(p.e), yS = y(p.s);
          const tgt = p.vis ? p.e + (p.lg ? 1 : -1) * R * Math.min(p.pic, 4) : p.e, yT = y(tgt);
          if (Math.max(yE, yS, yT) < TOP - 40 || Math.min(yE, yS, yT) > H) continue;
          const sc = CANDLE_PLAN_SESS[p.sid] || CANDLE_PLAN_SESS[0];
          candlePlanHits[id].push({ x0, x1: x0 + w, y0: Math.min(yE, yS, yT), y1: Math.max(yE, yS, yT), p });
          ps += `<rect x="${x0.toFixed(1)}" y="${Math.min(yE, yS).toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(1, Math.abs(yS - yE)).toFixed(1)}" fill="${sc}" fill-opacity=".14"/>` +
            (p.vis ? `<rect x="${x0.toFixed(1)}" y="${Math.min(yE, yT).toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(1, Math.abs(yT - yE)).toFixed(1)}" fill="${sc}" fill-opacity=".42"/>` : '') +
            `<line x1="${x0.toFixed(1)}" x2="${(x0 + w).toFixed(1)}" y1="${yE.toFixed(1)}" y2="${yE.toFixed(1)}" stroke="#d1d4dc" stroke-width="1"/>` +
            `<line x1="${x0.toFixed(1)}" x2="${(x0 + w).toFixed(1)}" y1="${yS.toFixed(1)}" y2="${yS.toFixed(1)}" stroke="${sc}" stroke-width="1" stroke-dasharray="3 3"/>` +
            (w >= 46 ? `<text x="${(x0 + 4).toFixed(1)}" y="${(Math.min(yE, yS, yT) - 3).toFixed(1)}" style="fill:${sc === '#2962ff' ? '#6c8cff' : sc};font-size:10px;font-weight:700;pointer-events:none">${p.lg ? 'BUY' : 'SELL'}${p.vis ? ' ' + Math.min(p.pic, 99).toFixed(1) + 'R' : ''}</text>` : '');
        }
        hb += ps;
      }
    }
    if (ticks.length) { // étiquettes de l'axe : par priorité (mois > jour > début de séance > heure), sans jamais se chevaucher
      const placed = [];
      for (const tk of ticks.sort((a, b) => b.w - a.w || b.x - a.x)) {
        if (placed.some((p) => Math.abs(p.x - tk.x) < (p.w >= 3 && tk.w >= 3 ? 24 : 40))) continue;
        placed.push(tk);
        hb += tk.w >= 3 ? `<text x="${tk.x.toFixed(1)}" y="${H - 3}" text-anchor="middle" class="pc-ax" style="font-size:10px;font-weight:700;fill:#d1d4dc">${tk.t}</text>`
          : `<text x="${tk.x.toFixed(1)}" y="${H - 3}" text-anchor="middle" class="pc-ax" style="font-size:9px">${tk.t}</text>`;
      }
    }
    const dayPx = hs0 * 1440 / (tfMin || 1440), names = dayPx >= 70 ? CANDLE_DAYS : dayPx >= 34 ? CANDLE_DAYS_S : null; // noms des jours : discrets, au-dessus des pastilles, abrégés puis masqués quand on dézoome
    if (names && !is1D) for (const w of wdays) hb += `<text x="${w.x.toFixed(1)}" y="${H - BOT - 2 * R - 26}" text-anchor="middle" style="fill:#4a4a4a;font-size:11px;letter-spacing:1px;pointer-events:none">${names[w.d]}</text>`;
  }
  const yl = Math.min(H - BOT, Math.max(TOP - 20, y(lastC))); // l'étiquette du dernier prix reste visible sur le bord
  // PDH / PDL : plus haut / plus bas de D1, comme Arii SNIPER (jaune #F5B700 opacité 0,85, pointillé 1 px, étiquette à droite), depuis le début de D0
  let pd = '';
  const dr = (dly || []).slice(-2), pdD1 = dr.length === 2 ? { c: dr[0].slice(1, 5), pos: d1x.pos } : null, pdD0 = daily.length > 1 ? x0d : null;
  if (pdD1 && !RP) {
    const xs = LEFT + xOff + step * (pdD0 ? pdD0.pos - 1 : pdD1.pos - 0.5);
    for (const [v, t] of [[pdD1.c[1], 'PDH'], [pdD1.c[2], 'PDL']]) {
      if (v < lo || v > hi) continue;
      axT.push({ y: y(v), t, c: '#F5B700' });
      pd += `<line x1="${xs.toFixed(1)}" x2="${W - AX}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="#F5B700" stroke-opacity="0.85" stroke-width="0.7" stroke-dasharray="1 3"/>`;
    }
  }
  if (pdD1 && !RP) { // PWH/PWL (vert) et PMH/PML (bleu) : même style et même départ que PDH/PDL, seulement s'ils sont dans l'échelle
    const xs = LEFT + xOff + step * (pdD0 ? pdD0.pos - 1 : pdD1.pos - 0.5), h1d = id ? candleHistData[id + '|1D'] : null, d0b = (dly || [])[(dly || []).length - 1];
    for (const [v, t, c] of candlePeriodLevels(h1d && h1d.bars, d0b && d0b[0])) {
      if (v < lo || v > hi) continue;
      axT.push({ y: y(v), t, c });
      pd += `<line x1="${xs.toFixed(1)}" x2="${W - AX}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${c}" stroke-opacity="0.85" stroke-width="0.7" stroke-dasharray="1 3"/>`;
    }
  }
  // taille des étiquettes Fibo : 16 px au maximum, réduite selon l'écart réel entre deux lignes. Écart trop petit pour les empiler (< 8 px) : 3 colonnes côte à côte, chacune toujours sur sa ligne.
  const fibGap = fibT.length > 1 ? Math.min(...fibT.map((a) => a.y).sort((a, b) => a - b).map((v, i, l) => (i ? v - l[i - 1] : Infinity))) : Infinity;
  const fibCol = fibGap < 8, fibH = fibCol ? 9 : Math.min(16, fibGap), fibFs = fibCol ? 6.5 : Math.max(6.5, fibH * 0.625);
  { // étiquettes de lignes : jamais l'une sur l'autre, ni sur l'étiquette du dernier prix ou le groupe Fibo (obstacles fixes), restent dans la zone du graphique
    const obs = [{ y: yl, p: true, h: 20 }];
    if (fibT.length) { const ys = fibT.map((a) => a.y), y0 = Math.min(...ys) - fibH / 2, y1 = Math.max(...ys) + fibH / 2; obs.push({ y: (y0 + y1) / 2, p: true, h: y1 - y0 }); }
    const it = axT.concat(obs).sort((a, b) => a.y - b.y), gap = (a, b) => ((a.h || 16) + (b.h || 16)) / 2 + 1, top = TOP + 8, bot = H - BOT - 8;
    for (let k = 0; k < 6; k++) {
      for (let n = 1; n < it.length; n++) if (!it[n].p && it[n].y < it[n - 1].y + gap(it[n - 1], it[n])) it[n].y = it[n - 1].y + gap(it[n - 1], it[n]);
      for (let n = it.length - 2; n >= 0; n--) if (!it[n].p && it[n].y > it[n + 1].y - gap(it[n], it[n + 1])) it[n].y = it[n + 1].y - gap(it[n], it[n + 1]);
      for (const a of it) if (!a.p) a.y = Math.max(top, Math.min(bot, a.y));
    }
  }
  const axl = axT.map((a) => `<rect x="${W - AX + 1}" y="${(a.y - 8).toFixed(1)}" width="${AX - 2}" height="16" rx="3" fill="${a.c}" fill-opacity=".92"/><text x="${(W - AX / 2).toFixed(1)}" y="${(a.y + 3.5).toFixed(1)}" text-anchor="middle" style="fill:#0b0b0b;font-size:10px;font-weight:700;pointer-events:none">${a.t}</text>`).join('');
  const fibL = fibT.map((a, i) => {
    const onTag = Math.abs(a.y - yl) < (fibH + 20) / 2, w = fibCol ? (AX - 2) / fibT.length : AX - 2;
    const x = onTag ? W - AX - (fibCol ? (fibT.length - i) * w : w) - 2 : W - AX + 1 + (fibCol ? i * w : 0);
    return `<rect class="pc-fib" x="${x.toFixed(1)}" y="${(a.y - fibH / 2).toFixed(2)}" width="${(fibCol ? w - 0.6 : w).toFixed(1)}" height="${fibH.toFixed(2)}" rx="${Math.min(3, fibH / 4).toFixed(1)}" fill="#f5b642" fill-opacity=".92"/><text x="${(x + w / 2).toFixed(1)}" y="${(a.y + fibFs * 0.35).toFixed(2)}" text-anchor="middle" style="fill:#0b0b0b;font-size:${fibFs.toFixed(1)}px;font-weight:700;pointer-events:none">${a.t}</text>`;
  }).join('');
  const tag = `<line x1="0" x2="${W - AX}" y1="${yl.toFixed(1)}" y2="${yl.toFixed(1)}" stroke="${lastCol}" stroke-width="0.7" stroke-dasharray="2 3"/>` +
    `<rect x="${W - AX + 1}" y="${(yl - 10).toFixed(1)}" width="${AX - 2}" height="20" fill="${lastCol}"/>` +
    `<text x="${W - AX + 3}" y="${(yl + 4).toFixed(1)}" class="pc-ax pc-pax" style="fill:#fff"${candleAxFit(fmt(lastC))}>${fmt(lastC)}</text>`;
  return `<svg class="pc-svg" viewBox="0 0 ${W} ${H + P}" width="${W}" height="${H + P}" aria-hidden="true"><defs><clipPath id="pcClip"><rect x="0" y="0" width="${W - AX}" height="${H}"/></clipPath></defs>${RP ? '' : grid}<g clip-path="url(#pcClip)">${sepSvg}${zoneSvg}${hb}${fib}${pd}${body}${evb}${RP ? candleRpOverlay(y, W - AX, fmt, lo, hi, lastC) : candleAlSvg(id, y, W - AX, lo, hi, fmt)}</g>${RP || !id ? '' : (() => { const bi = candleBias(id), c = (v) => (v > 0 ? '#089981' : v < 0 ? '#f23645' : '#787b86'), g = (v) => (v > 0 ? '▲' : v < 0 ? '▼' : '—'); return `<text class="pc-ax pc-bias" x="12" y="46" style="font-size:10px"><tspan fill="#d1d4dc">BIAS</tspan><tspan fill="${c(bi.d)}" dx="6">D1 ${g(bi.d)}</tspan><tspan fill="${c(bi.h)}" dx="6">H4 ${g(bi.h)}</tspan><tspan fill="${c(bi.u)}" dx="6">H1 ${g(bi.u)}</tspan></text>`; })()}${RP ? '' : axl}${RP ? '' : tag}${RP ? '' : fibL}${rsiSvg}${!RP && candleXh && candleXh.id === id ? candleXhSvg(candleXh, W, H, AX, TOP, BOT, lo, rng, fmt, xhT) : ''}</svg>`;
}

// Sweep de la bougie daily précédente (même règle qu'Arii SNIPER) : D0 dépasse le haut de D1 et clôture dessous, ou casse son bas et clôture dessus
function candleSweep(dly, day) {
  const a = (dly || []).slice(-4);
  if (a.length < 2) return '';
  const d1 = a[a.length - 2]; // [t, o, h, l, c]
  // Sur la journée entière, bougies POH dans l'ordre (plusieurs sweeps possibles dans la journée) : un Sweep High naît quand une bougie dépasse le haut de D1 et clôture dessous ;
  // il reste valide tant que le prix reste revenu sous ce haut — une clôture au-dessus du haut l'annule (le prix a accepté la cassure), un nouveau sweep peut ensuite le recréer. Sweep Low : inverse avec le bas de D1.
  let hi = false, lo = false;
  for (const [k] of CANDLE_SLOTS) {
    const c = day && day.c && day.c[k]; if (!c) continue; // [o, h, l, c]
    if (c[1] > d1[2] && c[3] < d1[2]) hi = true; else if (c[3] > d1[2]) hi = false;
    if (c[2] < d1[3] && c[3] > d1[3]) lo = true; else if (c[3] < d1[3]) lo = false;
  }
  // bas = bleu, haut = rouge (les deux si D0 a pris les deux côtés)
  return (lo ? '<span class="cd-sweep cd-sweep-lo">Sweep</span>' : '') + (hi ? '<span class="cd-sweep cd-sweep-hi">Sweep</span>' : '');
}
// Boutons Fibo / Sweep : affichent immédiatement les paires concernées (les deux actifs = les deux conditions)
const candleF = { fibo: false, sweep: false, both: false, alert: false, bias: false, yellow: false }; // bias = paires dont le biais D1, H4 et H1 est aligné (5e bouton)
// // both = Fibo ET Sweep (3e bouton « F+S ») ; alert = paires avec ligne bleue ou plan du tableau ALERTE (4e bouton)
function candleHasAlert(id) { // ligne d'alerte de prix (bleue) OU plan (PTP/OCO) dans le tableau ALERTE
  if (candleAl.some((a) => a.pair === id)) return true;
  const f = alerteData && alerteData[id], q = f && f.pt;
  return !!(q && (q.up || q.dn));
}
function candleInfo(id) {
  const dly = (candleDaily || {})[id], a = (dly || []).slice(-4);
  const days = ((candlePoh || {})[id] || []).filter((d) => Object.keys(d.c).length), day = days[days.length - 1];
  // Fibo = détection de début de journée : D2 et D1 de même couleur (même sens). Plus de condition sur la zone de prix des POH du jour (le prix peut avoir déjà quitté les niveaux).
  const fibo = candleFibSame(dly);
  const sweep = !!(day && candleSweep(dly, day));
  const bi = candleBias(id, false);
  return { fibo, sweep, both: fibo && sweep, alert: candleHasAlert(id), bias: bi.d !== 0 && bi.d === bi.h && bi.h === bi.u, yellow: candleYellowOf(id).length > 0 };
}
function candleFilterUpdate() {
  const ids = CANDLE_PAIRS.filter((p) => candlePoh && candlePoh[p.id]).map((p) => p.id);
  const n = { fibo: 0, sweep: 0, both: 0, alert: 0, bias: 0, yellow: 0 };
  for (const id of ids) { const i = candleInfo(id); if (i.fibo) n.fibo++; if (i.sweep) n.sweep++; if (i.both) n.both++; if (i.alert) n.alert++; if (i.bias) n.bias++; if (i.yellow) n.yellow++; }
  const biasAll = ids.length && ids.every(candleBiasLoaded); // compteur « Bias » affiché seulement quand toutes les bougies sont chargées (sinon il serait faux)
  document.querySelectorAll('#candleStrip [data-f]').forEach((b) => {
    b.classList.toggle('on', candleF[b.dataset.f]);
    b.textContent = b.dataset.f === 'bias' && !biasAll ? 'Bias' : `${{ fibo: 'Fibo', sweep: 'Sweep', both: 'F+S', alert: 'Alerts', bias: 'Bias', yellow: 'Yellow' }[b.dataset.f]} (${n[b.dataset.f]})`;
  });
}
// ===== Zoom / déplacement façon TradingView (pincer à deux doigts, glisser), enregistré par paire =====
const CANDLE_DEF = { yz: 1, yp: 0, xz: 1, xp: 0 }; // zoom prix, décalage prix (fraction de l'échelle de base), zoom bougies, décalage horizontal (fraction de la largeur)
try { localStorage.removeItem('candleAlertsV1'); } catch (e) { /* nettoyage des anciennes alertes (fonction retirée) */ }
const CANDLE_VIEW_LS = 'candleViewV2'; // UNE seule vue (zoom / centrage) partagée par tous les symboles, enregistrée dans le téléphone
let candleViews = {};
try { candleViews = JSON.parse(localStorage.getItem(CANDLE_VIEW_LS) || '{}') || {}; } catch (e) { candleViews = {}; }
const candleDays = {};
function candleViewOf() { return Object.assign({}, CANDLE_DEF, candleViews.all || {}); } // même vue pour toutes les paires
function candleViewIsDef(v) { return Math.abs(v.yz - 1) < 1e-3 && Math.abs(v.yp) < 1e-3 && Math.abs(v.xz - 1) < 1e-3 && Math.abs(v.xp) < 1e-3; }
function candleViewSave(id, v) {
  if (candleViewIsDef(v)) delete candleViews.all; else candleViews.all = v;
  try { localStorage.setItem(CANDLE_VIEW_LS, JSON.stringify(candleViews)); } catch (e) { /* quota */ }
  const cur = typeof candleCurId === 'function' ? candleCurId() : null;
  for (const k of Object.keys(candleDays)) if (k !== cur && !(typeof rp !== 'undefined' && rp.on && rp.id === k)) { try { candleRedraw(k, candleViewOf()); } catch (e) { /* paire pas encore dessinée */ } } // les autres symboles prennent aussitôt la même vue
  candleResetUpdate();
}
// Bouton « recentrer » (barre du bas, à droite) : visible seulement quand la vue de la paire affichée n'est plus la vue d'origine
function candleResetUpdate() {
  const b = document.getElementById('candleViewReset'), id = typeof candleCurId === 'function' ? candleCurId() : null;
  if (b) b.hidden = !id || candleViewIsDef(candleViewOf(id));
}
function candleRedraw(id, v) {
  const ch = document.querySelector(`.cd-chart[data-pair="${id}"]`);
  if (ch && candleDays[id]) ch.innerHTML = candleSvg(candleDays[id], (candleDaily || {})[id], v, id);
}
const cg = { pts: new Map(), id: null, mode: null, v0: null, start: null, cur: null, dx: 0, swallow: 0, moved: false, rect: null };
function candleGeo(id) {
  const { W, H } = candleDims(), { AX, TOP, BOT } = CANDLE_G;
  const rpx = candleRpPoh(id), dl = rpx ? rpx.dly : (candleDaily || {})[id], gd = rpx ? rpx.day : candleDays[id];
  const sc = candleScale(dl, candleScaleDay(gd, candleSetsCandles(candleSetsOf(id, dl, rpx ? rp.t + (+candleHistTf || 1) * 60 : 0))), candleHistBars(id)) || { hi: 1, lo: 0 };
  return { plotW: W - AX, plotH: H - TOP - BOT, baseRng: sc.hi - sc.lo, cenB: (sc.hi + sc.lo) / 2 };
}
function candleBeginGesture(rect) {
  cg.v0 = candleViewOf(cg.id);
  cg.cur = Object.assign({}, cg.v0);
  cg.start = [...cg.pts.values()].map((p) => ({ x: p.x, y: p.y }));
  cg.rect = rect;
}
const candleClamp = (v, a, b) => Math.min(b, Math.max(a, v));
const CANDLE_XZ = [0.002, 400], CANDLE_YZ = [0.02, 500]; // bornes de zoom (bougies / prix) : pratiquement illimité, de tout l'historique à une seule bougie
function candleOnMove() {
  const g = candleGeo(cg.id), r = cg.rect, T = CANDLE_G.TOP, pts = [...cg.pts.values()];
  const priceAt = (v, yPx) => {
    const rngV = g.baseRng / v.yz, lo = g.cenB + v.yp * g.baseRng - rngV / 2;
    return lo + (1 - (yPx - T) / g.plotH) * rngV;
  };
  const pinching = pts.length >= 2 && cg.start.length >= 2 && Math.hypot(cg.start[0].x - cg.start[1].x, cg.start[0].y - cg.start[1].y) >= 60; // 2 doigts réellement écartés (un contact parasite tout près du doigt n'est pas un pincement)
  if (pinching) { // pincement : horizontal = bougies, vertical = prix, le centre suit les doigts
    cg.mode = 'pinch';
    const [a, b] = pts, [a0, b0] = cg.start;
    const cx0 = (a0.x + b0.x) / 2 - r.left, cy0 = (a0.y + b0.y) / 2 - r.top, cx = (a.x + b.x) / 2 - r.left, cy = (a.y + b.y) / 2 - r.top;
    const sx = Math.max(Math.abs(a.x - b.x), 40) / Math.max(Math.abs(a0.x - b0.x), 40);
    const sy = Math.max(Math.abs(a.y - b.y), 40) / Math.max(Math.abs(a0.y - b0.y), 40);
    const v = cg.cur, v0 = cg.v0;
    v.xz = candleClamp(v0.xz * sx, CANDLE_XZ[0], CANDLE_XZ[1]);
    v.xp = (cx - (cx0 - v0.xp * g.plotW) * (v.xz / v0.xz)) / g.plotW;
    v.yz = candleClamp(v0.yz * sy, CANDLE_YZ[0], CANDLE_YZ[1]);
    const rng2 = g.baseRng / v.yz, lo2 = priceAt(v0, cy0) - (1 - (cy - T) / g.plotH) * rng2;
    v.yp = (lo2 + rng2 / 2 - g.cenB) / g.baseRng;
    cg.moved = true;
  } else if (pts.length >= 1 && cg.start.length >= 1 && !(pts.length >= 2 && pinching) && cg.mode !== 'done') {
    const dx = pts[0].x - cg.start[0].x, dy = pts[0].y - cg.start[0].y;
    if (!cg.mode) {
      if (Math.hypot(dx, dy) < 8) return;
      cg.mode = !(rp.on && rp.id === cg.id) && candleViewIsDef(cg.v0) && Math.abs(dx) > Math.abs(dy) * 1.2 ? 'swipe' : 'pan'; // vue standard : glisser à l'horizontale = changer de paire
      cg.moved = true;
    }
    cg.dx = dx;
    if (cg.mode === 'pan') {
      const v = cg.cur, v0 = cg.v0, rngV = g.baseRng / v0.yz;
      v.xp = v0.xp + dx / g.plotW;
      v.yp = v0.yp + dy * (rngV / g.plotH) / g.baseRng;
    }
  }
  if (cg.mode === 'pan' || cg.mode === 'pinch') candleRedraw(cg.id, cg.cur);
}
(function candleGestures() {
  const list = document.getElementById('candleList');
  list.addEventListener('pointerdown', (e) => {
    const ch = e.target.closest('.cd-chart');
    if (!ch || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (cg.id !== ch.dataset.pair || (e.pointerType !== 'mouse' && cg.pts.size && Date.now() - (cg.lastEv || 0) > 1500)) { cg.pts.clear(); cg.mode = null; } // changement de paire ou doigt fantôme : on repart propre
    cg.id = ch.dataset.pair; cg.lastEv = Date.now();
    cg.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { ch.setPointerCapture(e.pointerId); } catch (err) { /* ignoré */ }
    if (cg.pts.size === 1) { cg.mode = null; cg.moved = false; cg.dx = 0; }
    candleBeginGesture(ch.getBoundingClientRect()); // repart de la vue actuelle à chaque doigt ajouté
  });
  list.addEventListener('pointermove', (e) => {
    if (!cg.pts.has(e.pointerId) || !cg.id) return;
    cg.pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); cg.lastEv = Date.now();
    candleOnMove();
  });
  const end = (e) => {
    if (!cg.pts.has(e.pointerId)) return;
    const wasMode = cg.mode, wasSingle = cg.pts.size === 1;
    cg.pts.delete(e.pointerId);
    if (cg.pts.size > 0) { cg.mode = 'done'; return; } // un doigt levé pendant un pincement : on attend la fin du geste
    if ((wasMode === 'pan' || wasMode === 'pinch' || wasMode === 'done') && cg.cur) candleViewSave(cg.id, cg.cur);
    if (wasMode === 'swipe' && wasSingle && e.type === 'pointerup' && Math.abs(cg.dx) > 50) candleGo(candleIndex() + (cg.dx < 0 ? 1 : -1));
    if (cg.moved) cg.swallow = Date.now() + 350; // un geste n'ouvre pas le graphique TradingView
    cg.mode = null;
    candlePlanFlush();
  };
  list.addEventListener('pointerup', end);
  list.addEventListener('pointercancel', end);
  // Filets anti-blocage : si le relâchement n'arrive pas sur la liste (doigt levé hors graphique, graphique redessiné, appel entrant, geste système…),
  // le doigt « fantôme » restait en mémoire et bloquait ensuite tout déplacement / zoom / changement de paire.
  window.addEventListener('pointerup', end, true);
  window.addEventListener('pointercancel', end, true);
  window.addEventListener('lostpointercapture', (e) => { if (e.pointerType !== 'mouse') setTimeout(() => { if (cg.pts.has(e.pointerId)) end(e); }, 80); }, true);
  const unstick = () => { // plus aucun doigt à l'écran : on remet le geste à zéro
    if (!cg.pts.size && !cg.mode) return;
    if ((cg.mode === 'pan' || cg.mode === 'pinch' || cg.mode === 'done') && cg.cur && cg.id) candleViewSave(cg.id, cg.cur);
    cg.pts.clear(); cg.mode = null;
  };
  const noTouch = (e) => { if (!e.touches || e.touches.length === 0) setTimeout(unstick, 120); };
  window.addEventListener('touchend', noTouch, true);
  window.addEventListener('touchcancel', noTouch, true);
  window.addEventListener('blur', unstick);
  document.addEventListener('visibilitychange', () => { if (document.hidden) unstick(); });
  list.addEventListener('wheel', (e) => { // souris : molette = zoom des bougies autour du curseur (comme TradingView) ; Maj + molette = zoom du prix
    const ch = e.target.closest('.cd-chart');
    if (!ch) return;
    e.preventDefault();
    const id = ch.dataset.pair, g = candleGeo(id), v = candleViewOf(id), T = CANDLE_G.TOP, rc = ch.getBoundingClientRect(), yPx = e.clientY - rc.top, xPx = e.clientX - rc.left;
    const dl = e.deltaY || e.deltaX, f = dl < 0 ? 1.15 : 1 / 1.15; // (Maj + molette : certains navigateurs renvoient deltaX)
    if (e.shiftKey) {
      const rngV = g.baseRng / v.yz, lo = g.cenB + v.yp * g.baseRng - rngV / 2, p0 = lo + (1 - (yPx - T) / g.plotH) * rngV;
      v.yz = candleClamp(v.yz * f, CANDLE_YZ[0], CANDLE_YZ[1]);
      const rng2 = g.baseRng / v.yz, lo2 = p0 - (1 - (yPx - T) / g.plotH) * rng2;
      v.yp = (lo2 + rng2 / 2 - g.cenB) / g.baseRng;
    } else {
      const z0 = v.xz;
      v.xz = candleClamp(z0 * f, CANDLE_XZ[0], CANDLE_XZ[1]);
      v.xp = (xPx - (xPx - v.xp * g.plotW) * (v.xz / z0)) / g.plotW;
    }
    candleRedraw(id, v); candleViewSave(id, v);
  }, { passive: false });
})();

const CANDLE_LAST_LS = 'candleLastPair'; // dernier symbole affiché : retrouvé à la réouverture (même après fermeture de l'appli)
function candleLastId() { try { return localStorage.getItem(CANDLE_LAST_LS) || null; } catch (e) { return null; } }
function candleMiniSvg(day, W) { // 4 bougies d'origine : 14h, 15-17h, 22h, 02h (UTC-10), même couleurs et même style que les POH
  const H = 150, TOP = 22, cs = [['14', '14h'], ['15', '15-17h'], ['22', '22h'], ['02', '02h']].map(([k, l]) => ({ l, c: day.c[k], ok: candleSlotClosed(day.d, k) })), BOT = 8;
  const vals = cs.filter((x) => x.c);
  if (!vals.length) return '';
  let hi = Math.max(...vals.map((x) => x.c[1])), lo = Math.min(...vals.map((x) => x.c[2]));
  const m = (hi - lo || hi * 0.001) * 0.08;
  hi += m; lo -= m;
  const y = (v) => TOP + (1 - (v - lo) / (hi - lo)) * (H - TOP - BOT), step = (W - 8) / 4, bw = Math.min(step * 0.5, 46);
  return `<svg class="pc-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">` + cs.map((x, i) => {
    if (!x.c) return '';
    const [o, h, l, c] = x.c, col = c >= o ? CANDLE_UP : CANDLE_DN, cx = 4 + step * (i + 0.5), top = y(Math.max(o, c)), ht = Math.max(1, Math.abs(y(o) - y(c)));
    return `<text x="${cx.toFixed(1)}" y="${Math.max(14, y(h) - 6).toFixed(1)}" text-anchor="middle" class="pc-lbl" style="fill:${col}">${x.l}</text>` +
      `<line x1="${cx.toFixed(1)}" x2="${cx.toFixed(1)}" y1="${y(h).toFixed(1)}" y2="${y(l).toFixed(1)}" stroke="${col}" stroke-width="0.9"/>` +
      `<rect x="${(cx - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${ht.toFixed(1)}" fill="${c >= o ? '#0b0b0b' : col}" stroke="${col}" stroke-width="0.9"/>`;
  }).join('') + '</svg>';
}
function candleRender() {
  const list = document.getElementById('candleList');
  candleYellowLoad(); // relu au plus toutes les 2 min
  if (!candlePoh) { list.innerHTML = '<div class="charts-intro">POH candles unavailable right now.</div>'; return; }
  const rows = CANDLE_PAIRS.filter((p) => candlePoh[p.id] && (!candleF.fibo || candleInfo(p.id).fibo) && (!candleF.sweep || candleInfo(p.id).sweep) && (!candleF.both || candleInfo(p.id).both) && (!candleF.alert || candleInfo(p.id).alert) && (!candleF.bias || candleInfo(p.id).bias) && (!candleF.yellow || candleInfo(p.id).yellow))
    .map((p) => ({ p, s: chartsCandles ? chartsScore(p.id) : { group: 2, move: 0 } }))
    .sort((x, y) => x.s.group - y.s.group || y.s.move - x.s.move);
  let date = '';
  const wasMini = !!list.querySelector(':scope > .cd-mini'); // la liste affichée est encore celle des 4 bougies : sa position ne dit rien sur la paire
  const keep = candleMini || wasMini ? 0 : candleIndex(), keepId = candleMini ? null : (!wasMini && list.clientWidth ? candleCurId() : null) || candleLastId(), keepTop = candleMini ? list.scrollTop : 0, Wm = Math.max(300, Math.round(window.innerWidth));
  list.innerHTML = rows.map(({ p, s }) => {
    const days = candlePoh[p.id].filter((d) => Object.keys(d.c).length);
    const day = days[days.length - 1];
    if (!day) return '';
    date = day.d;
    candleDays[p.id] = day;
    const cls = s.group === 0 ? 'cd-bull' : s.group === 1 ? 'cd-bear' : '';
    if (candleMini) return `<div class="cd-row cd-mini ${cls}" data-id="${p.id}"><div class="cd-mhead"><span class="cd-name">${p.label}</span>${candleYellowBadge(p.id)}${candleSweep((candleDaily || {})[p.id], day)}</div><div class="cd-mchart">${candleMiniSvg(day, Wm)}</div></div>`;
    return `<div class="cd-row ${cls}" data-id="${p.id}"><button type="button" class="cd-head"><span class="cd-name">${p.label}</span>${candleYellowBadge(p.id)}${candleSweep((candleDaily || {})[p.id], day)}</button><button type="button" class="cd-chart" data-pair="${p.id}" aria-label="${p.label} 1h chart">${candleSvg(day, (candleDaily || {})[p.id], candleViewOf(p.id), p.id)}</button></div>`;
  }).join('');
  const ki = keepId ? [...candleSlides()].findIndex((r) => r.dataset.id === keepId) : -1;
  list.scrollLeft = (ki >= 0 ? ki : keep) * list.clientWidth;
  if (candleMini) list.scrollTop = keepTop;
  if (!rows.length) list.innerHTML = '<div class="charts-intro">No pair matches.</div>';
  candleFilterUpdate();
  candleNavUpdate();
}

// Carrousel : une paire par diapo (défilement par glissement), flèches + compteur
function candleSlides() { return document.querySelectorAll('#candleList > .cd-row'); }
function candleIndex() {
  const l = document.getElementById('candleList');
  return l.clientWidth ? Math.round(l.scrollLeft / l.clientWidth) : 0;
}
function candleGo(i) {
  const l = document.getElementById('candleList');
  const n = candleSlides().length;
  if (!n) return;
  l.scrollTo({ left: Math.max(0, Math.min(n - 1, i)) * l.clientWidth, behavior: 'smooth' });
}
function candleCurId() { return candleSlides()[candleIndex()]?.dataset.id || null; }
// Filtre « Alerts » actif : la paire affichée s'ouvre sur le 1 min, centrée sur le repère bleu vertical de son plan (dernier 50 % du tableau ALERTE) ; sans plan, sur le prix de sa ligne bleue
let candleAlFocusKey = '', candleAlFocusTimer = 0;
function candleAlertFocusSoon() {
  clearTimeout(candleAlFocusTimer);
  candleAlFocusTimer = setTimeout(() => {
    if (!candleF.alert || candleMini || rp.on) return;
    if (alerteFocusBusy) { candleAlertFocusSoon(); return; }
    const id = candleCurId(); if (!id) return;
    const q = alerteData && alerteData[id] && alerteData[id].pt, t = q ? Math.max(q.up || 0, q.dn || 0) : 0, ln = candleAl.find((a) => a.pair === id), px = ln ? +ln.price : 0, key = id + '|' + t + '|' + px;
    if (key === candleAlFocusKey || (!t && !(px > 0))) return;
    candleAlFocusKey = key;
    alerteFocus(id, t || 0, true, px);
  }, 350);
}
function candleNavUpdate() {
  if (candleMini) { const c0 = document.getElementById('candleCount'); if (c0) c0.textContent = ''; return; } // liste défilante : ni compteur ni historique
  const lid = candleCurId();
  if (lid && document.getElementById('candleList').clientWidth) { try { localStorage.setItem(CANDLE_LAST_LS, lid); } catch (e) { /* pas de stockage */ } } // mémorise le symbole à l'écran
  candleHistEnsure(candleCurId());
  { const sl = [...candleSlides()], ci = candleIndex(); for (const k of [ci, ci - 1, ci + 1]) if (sl[k]) candleDayEnsure(sl[k].dataset.id); }
  candleResetUpdate();
  const n = candleSlides().length, i = Math.min(candleIndex(), Math.max(0, n - 1));
  const c = document.getElementById('candleCount');
  if (c) c.textContent = n ? `${i + 1} / ${n}` : '';
  candleRpSync();
  if (candleF.alert) candleAlertFocusSoon();
}
// Petit bouton ▾ de Fibo / Sweep : liste des noms des paires concernées ; un clic sur un nom la ferme et amène le carrousel à cette paire
let candleNamesOpen = null; // 'fibo' | 'sweep' | 'both' | null
function candleNamesRender() {
  const box = document.getElementById('candleNames');
  if (!box) return;
  document.querySelectorAll('#candleStrip [data-d]').forEach((b) => b.setAttribute('aria-expanded', String(candleNamesOpen === b.dataset.d)));
  if (!candleNamesOpen) { box.hidden = true; return; }
  const curId = candleCurId();
  const ids = candleNamesOpen === 'all' ? [...candleSlides()].map((r) => CANDLE_PAIRS.find((p) => p.id === r.dataset.id)).filter(Boolean) : CANDLE_PAIRS.filter((p) => candlePoh && candlePoh[p.id])
    .map((p) => ({ p, s: chartsCandles ? chartsScore(p.id) : { group: 2, move: 0 } }))
    .sort((x, y) => x.s.group - y.s.group || y.s.move - x.s.move)
    .map((x) => x.p).filter((p) => candleInfo(p.id)[candleNamesOpen]);
  box.innerHTML = ids.length ? ids.map((p) => {
    let cls = '';
    if (candleNamesOpen === 'sweep' || candleNamesOpen === 'both') { const h = candleSweep((candleDaily || {})[p.id], ((candlePoh[p.id] || []).filter((d) => Object.keys(d.c).length).slice(-1)[0])); cls = (h.includes('cd-sweep-lo') ? ' lo' : '') + (h.includes('cd-sweep-hi') ? ' hi' : ''); }
    if (candleNamesOpen === 'all' && p.id === curId) cls += ' cur';
    return `<button type="button" class="cc-name${cls}" data-go="${p.id}">${p.label}</button>`;
  }).join('') : '<span class="cc-none">No pair</span>';
  box.hidden = false;
}
function candleGoTo(id) {
  if (candleMini) { const r = [...candleSlides()].find((x) => x.dataset.id === id); if (r) r.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
  let i = [...candleSlides()].findIndex((r) => r.dataset.id === id);
  if (i < 0) { candleF.fibo = false; candleF.sweep = false; candleF.both = false; candleF.alert = false; candleF.bias = false; candleF.yellow = false; candleSelected = null; candleRender(); i = [...candleSlides()].findIndex((r) => r.dataset.id === id); } // la paire est masquée par un filtre : on l'enlève
  const l = document.getElementById('candleList');
  if (i >= 0) l.scrollTo({ left: i * l.clientWidth, behavior: 'smooth' });
}
document.getElementById('candleStrip')?.addEventListener('click', (e) => {
  const d = e.target.closest('[data-d]');
  if (!d) return;
  e.stopPropagation();
  document.getElementById('candleSetMenu').hidden = true; document.getElementById('candleSet')?.setAttribute('aria-expanded', 'false');
  candleNamesOpen = candleNamesOpen === d.dataset.d ? null : d.dataset.d;
  candleNamesRender();
});
document.getElementById('candleCount')?.addEventListener('click', (e) => { // clic sur « 1 / 31 » : toutes les paires du carrousel, un clic sur un nom y mène
  if (candleMini) return;
  e.stopPropagation();
  document.getElementById('candleSetMenu').hidden = true; document.getElementById('candleSet')?.setAttribute('aria-expanded', 'false');
  candleNamesOpen = candleNamesOpen === 'all' ? null : 'all';
  candleNamesRender();
});
document.getElementById('candleNames')?.addEventListener('click', (e) => {
  const g = e.target.closest('[data-go]');
  if (!g) return;
  candleNamesOpen = null;
  candleNamesRender();
  candleGoTo(g.dataset.go);
});
document.addEventListener('click', (e) => { // un clic ailleurs referme la liste
  if (candleNamesOpen && !e.target.closest('#candleNames') && !e.target.closest('#candleStrip [data-d]') && !e.target.closest('#candleCount')) { candleNamesOpen = null; candleNamesRender(); }
});
document.getElementById('candleStrip')?.addEventListener('click', (e) => {
  const b = e.target.closest('[data-f]');
  if (!b) return;
  document.getElementById('candleSetMenu').hidden = true; document.getElementById('candleSet')?.setAttribute('aria-expanded', 'false'); // le menu se referme après le choix
  candleAlFocusKey = '';
  const was = candleF[b.dataset.f];
  candleF[b.dataset.f] = !was;
  if (b.dataset.f === 'yellow') { candleF.fibo = candleF.sweep = candleF.both = candleF.alert = candleF.bias = false; } else candleF.yellow = false; // « Yellow » est seul
  if (b.dataset.f === 'yellow') { /* déjà traité */ } else if (b.dataset.f === 'bias') { candleF.fibo = candleF.sweep = candleF.both = candleF.alert = false; if (candleF.bias) candlePoh && CANDLE_PAIRS.forEach((p) => { if (candlePoh[p.id]) candleBias(p.id, true); }); } else if (b.dataset.f === 'alert') { candleF.fibo = candleF.sweep = candleF.both = candleF.bias = false; } else { candleF.alert = false; candleF.bias = false; if (b.dataset.f === 'both') { candleF.fibo = false; candleF.sweep = false; } else candleF.both = false; } // « Alerts » est seul ; Fibo / Sweep / F+S l'annulent (et inversement) // « F+S » remplace Fibo+Sweep ; Fibo ou Sweep seul annule « F+S »
  candleSelected = null;
  if (candlePoh) candleRender();
  document.getElementById('candleList').scrollLeft = 0;
  candleNavUpdate();
  if (b.dataset.f === 'alert' && candleF.alert && !alerteData) { // plans du tableau ALERTE pas encore chargés : on les charge puis on réaffiche
    Promise.all([alerteLoad(), candleAlFetch()]).then(() => { if (candleF.alert && candlePoh) { candleRender(); document.getElementById('candleList').scrollLeft = 0; candleNavUpdate(); } });
  }
});
document.getElementById('candleClose')?.addEventListener('click', () => { const m = document.getElementById('candleSetMenu'); if (m) m.hidden = true; document.getElementById('candleSet')?.setAttribute('aria-expanded', 'false'); document.getElementById('candleToggle').click(); }); // bouton dans la roue ⚙
function candleCleanApply() { // mode épuré : échelle de prix + rangée Fibo / Sweep / F+S masquées
  const b = document.getElementById('candleBody');
  if (b) b.classList.toggle('cc-clean', candleClean);
  CANDLE_G.AX = rp.on || candleClean ? 0 : CANDLE_AX;
}
candleCleanApply();
document.getElementById('candleList').addEventListener('click', (e) => { // clic sur le nom du symbole : bascule le mode épuré (enregistré)
  const n = e.target.closest('.cd-name');
  if (!n || candleMini || document.getElementById('candleBody').classList.contains('collapsed')) return;
  e.stopPropagation(); e.preventDefault();
  candleClean = !candleClean;
  try { localStorage.setItem('candleClean', candleClean ? '1' : '0'); } catch (err) { /* pas de stockage */ }
  candleCleanApply();
  if (candlePoh) candleRender();
}, true);
// Roue (remplace le bouton viseur) : menu déroulant « Aim » (recentrer) + « 4 candles » (liste défilante des 4 bougies de tous les symboles)
// Aim : recentre sur les 4 jeux de bougies (30m, 1h, 4h, journalier) : l'historique sort à gauche, prix cadré sur ces bougies seules
function candleAim(id) {
  const day = candleDays[id], dly = (candleDaily || {})[id];
  const vals = day ? candleSetsCandles(candleSetsOf(id, dly, 0)).filter((x) => x.c).map((x) => x.c) : [];
  if (!vals.length || (rp.on && rp.id === id)) { candleRedraw(id, CANDLE_DEF); candleViewSave(id, Object.assign({}, CANDLE_DEF)); return; }
  const { W } = candleDims(), { AX, LEFT } = CANDLE_G, plotW0 = W - AX - LEFT, split = candleHistBars(id) ? 0.5 : 0;
  const n = candleRightUnits();
  const stepB = plotW0 * (1 - split) / n, xz = candleClamp(0.97 * plotW0 / (n * stepB), CANDLE_XZ[0], CANDLE_XZ[1]);
  const xOff = plotW0 * 0.015, xp = (xOff - split * plotW0 * xz) / (W - AX);
  let hi = -Infinity, lo = Infinity;
  for (const c of vals) { hi = Math.max(hi, c[1]); lo = Math.min(lo, c[2]); }
  const g = candleGeo(id), span = Math.max(hi - lo, g.baseRng * 0.01) * 1.15;
  const v = { xz, xp, yz: candleClamp(g.baseRng / span, CANDLE_YZ[0], CANDLE_YZ[1]), yp: ((hi + lo) / 2 - g.cenB) / g.baseRng };
  candleViewSave(id, v);
  candleRedraw(id, v);
}
// ===== PANNEAU « ALERTS » (dans la roue ⚙) : comme TradingView — onglets Alerts / Log, « + », recherche, tri, modifier / supprimer, non-lus en surbrillance =====
// Alerts = alertes de prix en attente (serveur) ; Log = alertes de prix déclenchées (serveur, 200 dernières) + signaux ALERTE (journal). Toucher une ligne ouvre le graphique de la paire au niveau de l'alerte.
const AL_SEEN_LS = 'alertLogSeenV1', AL_CLR_LS = 'alertLogClearedV1', AL_SORTS = [['new', 'Newest first'], ['old', 'Oldest first'], ['pair', 'Symbol A–Z']];
const alP = { tab: 'alerts', sort: 'new', q: '', log: [], loaded: false };
const alLsGet = (k) => { try { return +localStorage.getItem(k) || 0; } catch (e) { return 0; } };
const alLsSet = (k, v) => { try { localStorage.setItem(k, String(v)); } catch (e) { /* pas de stockage */ } };
const alPairLbl = (id) => candleLbl(id);
const alDec = (v) => (v >= 1000 ? 2 : v >= 100 ? 3 : 5);
async function alLogFetch() {
  try { const r = await fetch(`${ALERTE_API}/alerte?alog=1`, { cache: 'no-store', signal: AbortSignal.timeout(10000) }); if (r.ok) alP.log = (await r.json()).log || []; } catch (e) { /* on garde le dernier journal */ }
  if (!alerteJournal) { try { const r = await fetch(`${ALERTE_API}/alerte?journal=1`, { cache: 'no-store', signal: AbortSignal.timeout(10000) }); if (r.ok) alerteJournal = (await r.json()).journal || {}; } catch (e) { /* signaux indisponibles */ } }
  alP.loaded = true;
  alBadgeUpdate();
}
function alLogItems() {
  const cleared = alLsGet(AL_CLR_LS), items = [];
  for (const x of alP.log) items.push({ t: x.t, pair: x.pair, price: x.price, title: `${alPairLbl(x.pair)} ${x.dir === 'above' ? 'Crossing up' : 'Crossing down'} ${(+x.price).toFixed(alDec(x.price))}`, sub: 'Price alert' });
  for (const x of Object.values(alerteJournal || {})) if (x.t) items.push({ t: x.t, pair: x.pair, title: `${alPairLbl(x.pair)} · 50% ${x.sens} · ${x.side}`, sub: x.res === 1 ? 'TP reached' : x.res === 2 ? 'Stop hit' : 'Open' });
  return items.filter((i) => i.t > cleared).sort((a, b) => b.t - a.t).slice(0, 150);
}
const alUnread = () => { const seen = alLsGet(AL_SEEN_LS); return alLogItems().filter((i) => i.t > seen).length; };
function alBadgeUpdate() {
  const el = document.getElementById('candleAlertsSub');
  if (el) { const u = alUnread(), n = candleAl.length; el.textContent = `${n} active${u ? ` · ${u} new in log` : ''}`; }
}
function alExpiryTxt(a) {
  if (!a.expires) return 'No expiry';
  const d = a.expires - Math.floor(Date.now() / 1000);
  return d <= 0 ? 'Expiring' : d < 3600 ? `Expires in ${Math.ceil(d / 60)} min` : d < 172800 ? `Expires in ${Math.round(d / 3600)} h` : `Expires in ${Math.round(d / 86400)} d`;
}
function alPanelRender() {
  const box = document.getElementById('alPanel');
  if (!box) return;
  const q = alP.q.trim().toLowerCase();
  const unread = alUnread(), act = alP.tab === 'alerts';
  let list = '';
  if (act) {
    let rows = candleAl.filter((a) => !q || (alPairLbl(a.pair) + ' ' + a.pair + ' ' + a.price).toLowerCase().includes(q));
    rows = rows.slice().sort((a, b) => alP.sort === 'old' ? a.created - b.created : alP.sort === 'pair' ? a.pair.localeCompare(b.pair) : b.created - a.created);
    list = rows.length ? rows.map((a) => `<div class="alp-it" data-go="${a.pair}" data-px="${a.price}"><div class="alp-m"><div class="alp-t">${alPairLbl(a.pair)} ${a.dir === 'above' ? 'Crossing up' : 'Crossing down'} ${(+a.price).toFixed(alDec(a.price))}</div><div class="alp-s"><b>${a.pair}</b> · <span class="alp-on">Active</span> · ${alExpiryTxt(a)}</div></div><button type="button" class="alp-b" data-ed="${a.id}" aria-label="Edit">✎</button><button type="button" class="alp-b" data-del="${a.id}" aria-label="Delete">🗑</button></div>`).join('')
      : `<div class="alp-empty">${candleAl.length ? 'No alert matches your search.' : 'No active alerts.<br>Long-press a chart, then tap ⊕ on the price axis, or use + above.'}</div>`;
  } else {
    const seen = alLsGet(AL_SEEN_LS), items = alLogItems().filter((i) => !q || i.title.toLowerCase().includes(q));
    let day = '';
    list = items.length ? items.map((i) => {
      const d = new Date((i.t - 36000) * 1000), ds = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }).toUpperCase();
      const head = ds !== day ? `<div class="alp-day">${ds}</div>` : ''; day = ds;
      return head + `<div class="alp-it ${i.t > seen ? 'new' : ''}" data-go="${i.pair}" data-px="${i.price || ''}"><div class="alp-m"><div class="alp-t">${alEsc(i.title)}</div><div class="alp-s"><b>${i.pair}</b> · ${alEsc(i.sub)} · ${alerteTime(i.t)}:${String(d.getUTCSeconds()).padStart(2, '0')}</div></div></div>`;
    }).join('') : '<div class="alp-empty">The log is empty.</div>';
  }
  box.innerHTML = `<div class="alp-top"><div class="alp-tabs"><button type="button" data-tab="alerts" class="${act ? 'on' : ''}">Alerts ${candleAl.length ? `<i>${candleAl.length}</i>` : ''}</button><button type="button" data-tab="log" class="${act ? '' : 'on'}">Log ${unread ? `<i class="hot">${unread > 99 ? '99+' : unread}</i>` : ''}</button></div><button type="button" class="alp-x" data-close aria-label="Close">✕</button></div>` +
    `<div class="alp-bar">${act ? `<button type="button" class="alp-b" data-add aria-label="New alert">＋</button>` : `<button type="button" class="alp-b" data-clear aria-label="Clear log" title="Clear log">🧹</button><button type="button" class="alp-b" data-read aria-label="Mark all as read" title="Mark all as read">✓✓</button>`}<input class="alp-q" type="search" placeholder="Search" value="${alEsc(alP.q)}" aria-label="Search">${act ? `<button type="button" class="alp-b alp-sort" data-sort title="Sort">⇅ <small>${AL_SORTS.find((s) => s[0] === alP.sort)[1]}</small></button>` : ''}</div>` +
    `<div class="alp-list">${list}</div>`;
  const qi = box.querySelector('.alp-q');
  qi.addEventListener('input', () => { alP.q = qi.value; const pos = qi.selectionStart; alPanelRender(); const n = document.querySelector('#alPanel .alp-q'); n.focus(); n.setSelectionRange(pos, pos); });
}
async function alPanelOpen() {
  const body = document.getElementById('candleBody');
  if (!body || document.getElementById('alPanel')) return;
  const box = document.createElement('div');
  box.id = 'alPanel';
  body.appendChild(box);
  alP.tab = 'alerts'; alP.q = '';
  alPanelRender();
  box.addEventListener('click', (e) => {
    const t = e.target;
    const tab = t.closest('[data-tab]'), ed = t.closest('[data-ed]'), del = t.closest('[data-del]');
    if (t.closest('[data-close]')) { box.remove(); alBadgeUpdate(); return; }
    if (tab) { alP.tab = tab.dataset.tab; alP.q = ''; alPanelRender(); return; }
    if (t.closest('[data-add]')) {
      const id = candleCurId(); if (!id) return;
      candleLiveLast(id).then((last) => { box.remove(); candleAlCreate(id, last == null ? candleLastPx(id) : last); });
      return;
    }
    if (t.closest('[data-sort]')) { const i = AL_SORTS.findIndex((s) => s[0] === alP.sort); alP.sort = AL_SORTS[(i + 1) % AL_SORTS.length][0]; alPanelRender(); return; }
    if (t.closest('[data-clear]')) { alLsSet(AL_CLR_LS, Math.floor(Date.now() / 1000)); alPanelRender(); return; }
    if (t.closest('[data-read]')) { alLsSet(AL_SEEN_LS, Math.floor(Date.now() / 1000)); alPanelRender(); return; }
    if (ed) {
      const a = candleAl.find((x) => x.id === ed.dataset.ed); if (!a) return;
      candleAlSheet(`Edit alert · ${alPairLbl(a.pair)}`, 'Change the price level.', a.price, 'Save', async (px) => {
        if (!(px > 0)) throw new Error('Enter a valid price');
        const last = await candleLiveLast(a.pair);
        await candleAlPost({ lineMove: { id: a.id, price: px, dir: last === null || px >= last ? 'above' : 'below' } });
        alPanelRender();
      });
      return;
    }
    if (del) {
      const a = candleAl.find((x) => x.id === del.dataset.del); if (!a) return;
      candleAlSheet(`Delete alert · ${alPairLbl(a.pair)}`, `${a.dir === 'above' ? 'Rises to' : 'Falls to'} ${(+a.price).toFixed(alDec(a.price))}`, null, 'Delete alert', async () => { await candleAlPost({ lineDelete: a.id }); alPanelRender(); });
      return;
    }
    const it = t.closest('[data-go]');
    if (it) { // ouvre le graphique de la paire, prix de l'alerte visible
      const id = it.dataset.go, px = parseFloat(it.dataset.px);
      box.remove(); alBadgeUpdate();
      if (candleMini) { candleMini = false; try { localStorage.setItem('candleMini', '0'); } catch (err) { /* pas de stockage */ } candleMiniApply(); }
      candleGoTo(id);
      if (px > 0) setTimeout(() => candleShowPrice(id, px), 450);
    }
  });
  await Promise.all([candleAlFetch(), alLogFetch()]);
  if (document.getElementById('alPanel')) alPanelRender();
}
function candleShowPrice(id, price) { // rend visibles le dernier prix ET le niveau d'une alerte (zoom vertical seulement)
  if (!candleDays[id]) return;
  const g = candleGeo(id), v = candleViewOf(id), last = candleLastPx(id), hi = Math.max(price, last == null ? price : last), lo = Math.min(price, last == null ? price : last);
  const span = Math.max(hi - lo, g.baseRng * 0.02) * 1.4, nv = Object.assign({}, v, { yz: candleClamp(g.baseRng / span, CANDLE_YZ[0], CANDLE_YZ[1]), yp: ((hi + lo) / 2 - g.cenB) / g.baseRng });
  candleViewSave(id, nv);
  candleRedraw(id, nv);
}
function candleSetMenuUpdate() {
  const m = document.getElementById('candleSetMenu');
  if (!m) return;
  const mi = m.querySelector('[data-a="mini"]'), ai = m.querySelector('[data-a="aim"]');
  if (mi) mi.setAttribute('aria-checked', String(candleMini));
  const pl = m.querySelector('[data-a="plans"]'), zn = m.querySelector('[data-a="zones"]');
  if (pl) pl.setAttribute('aria-checked', String(candlePlans));
  if (zn) zn.setAttribute('aria-checked', String(candleZones));
  const dtb = m.querySelector('[data-a="dtfx"]');
  if (dtb) dtb.setAttribute('aria-checked', String(candleDtfx));
  const bbb = m.querySelector('[data-a="bb"]');
  if (bbb) bbb.setAttribute('aria-checked', String(candleBb));
  const rsb = m.querySelector('[data-a="rsi"]');
  if (rsb) rsb.setAttribute('aria-checked', String(candleRsi));
  if (ai) ai.disabled = candleMini;
}
let candleMiniBack = null; // { id, top } : paire ouverte depuis la liste « 4 candles » et position de défilement, pour y revenir exactement
function candleMiniApply() {
  const b = document.getElementById('candleBody');
  if (b) b.classList.toggle('cc-mini', candleMini);
  if (candleMini && rp.on) candleRpExit();
  candleSetMenuUpdate();
  if (candlePoh) candleRender();
  if (candleMini && candleMiniBack) { // retour dans « 4 candles » : même position, même paire
    const l = document.getElementById('candleList'), mb = candleMiniBack; candleMiniBack = null;
    l.scrollTop = mb.top;
    const r = [...l.querySelectorAll('.cd-mini')].find((x) => x.dataset.id === mb.id);
    if (r) { const lr = l.getBoundingClientRect(), rr = r.getBoundingClientRect(); if (rr.top < lr.top || rr.bottom > lr.bottom) r.scrollIntoView({ block: 'start' }); }
  }
}
if (candleMini) document.getElementById('candleBody')?.classList.add('cc-mini');
candleSetMenuUpdate();
document.getElementById('candleSet')?.addEventListener('click', (e) => {
  e.stopPropagation();
  const m = document.getElementById('candleSetMenu'), open = m.hidden;
  if (open) { alBadgeUpdate(); if (!alP.loaded) alLogFetch(); }
  m.hidden = !open;
  e.currentTarget.setAttribute('aria-expanded', String(open));
});
const CANDLE_EYE = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/></svg>';
const CANDLE_EYE_OFF = CANDLE_EYE.replace('</svg>', '<path d="M4 20 20 4"/></svg>');
function candleCountsRender() {
  const box = document.getElementById('candleCounts');
  if (box) box.innerHTML = '<div class="cc-counts-t">Candles per set</div>' + CANDLE_SETS.map(([k, name]) => {
    const off = candleSetOff.has(k), lbl = name === 'D' ? 'Daily' : name;
    return `<div class="cc-count-row${off ? ' off' : ''}"><button type="button" class="cc-eye" data-eye="${k}" aria-pressed="${!off}" aria-label="${off ? 'Show' : 'Hide'} ${lbl} candles" title="${off ? 'Show' : 'Hide'}">${off ? CANDLE_EYE_OFF : CANDLE_EYE}</button><span>${lbl}</span><button type="button" data-set="${k}" data-d="-1" aria-label="Fewer ${name} candles"${off || candleSetN[k] <= 1 ? ' disabled' : ''}>&minus;</button><b>${candleSetN[k]}</b><button type="button" data-set="${k}" data-d="1" aria-label="More ${name} candles"${off || candleSetN[k] >= CANDLE_SET_MAX ? ' disabled' : ''}>+</button></div>`;
  }).join('');
}
candleCountsRender();
document.getElementById('candleCounts')?.addEventListener('click', (e) => { // le menu reste ouvert pendant le réglage
  e.stopPropagation();
  const eye = e.target.closest('[data-eye]');
  if (eye) {
    const k = eye.dataset.eye;
    if (!candleSetOff.delete(k)) candleSetOff.add(k);
    try { localStorage.setItem(CANDLE_SET_OFF_LS, JSON.stringify([...candleSetOff])); } catch (err) { /* pas de stockage */ }
    candleCountsRender();
    if (candlePoh && !rp.on) candleRefreshInPlace();
    return;
  }
  const b = e.target.closest('[data-set]');
  if (!b || b.disabled) return;
  const k = b.dataset.set;
  candleSetN[k] = candleClamp(candleSetN[k] + +b.dataset.d, 1, CANDLE_SET_MAX);
  try { localStorage.setItem(CANDLE_SET_LS, JSON.stringify(candleSetN)); } catch (err) { /* pas de stockage */ }
  candleCountsRender();
  if (candlePoh && !rp.on) candleRefreshInPlace();
});
document.getElementById('candleSetMenu')?.addEventListener('click', (e) => {
  const a = e.target.closest('[data-a]');
  if (!a || a.disabled) return;
  e.stopPropagation();
  if (a.dataset.a === 'aim') {
    const id = candleCurId();
    if (id) candleAim(id);
  } else if (a.dataset.a === 'alerts') {
    alPanelOpen();
  } else if (a.dataset.a === 'plans' || a.dataset.a === 'zones') {
    if (a.dataset.a === 'plans') candlePlans = !candlePlans; else candleZones = !candleZones;
    try { localStorage.setItem('candlePlans', candlePlans ? '1' : '0'); localStorage.setItem('candleZones', candleZones ? '1' : '0'); } catch (err) { /* pas de stockage */ }
    candleSetMenuUpdate();
    const id = candleCurId();
    if (id) { candleHistEnsure(id); candleRedraw(id, candleViewOf(id)); }
  } else if (a.dataset.a === 'bb') {
    candleBb = !candleBb;
    try { localStorage.setItem('candleBb', candleBb ? '1' : '0'); } catch (err) { /* pas de stockage */ }
    candleSetMenuUpdate();
    const id = candleCurId();
    if (id) candleRedraw(id, candleViewOf(id));
  } else if (a.dataset.a === 'rsi') {
    candleRsi = !candleRsi;
    try { localStorage.setItem('candleRsi', candleRsi ? '1' : '0'); } catch (err) { /* pas de stockage */ }
    candleSetMenuUpdate();
    if (candlePoh) candleRender(); // la hauteur de tous les graphiques change
  } else if (a.dataset.a === 'dtfx') {
    candleDtfx = !candleDtfx;
    try { localStorage.setItem('candleDtfx', candleDtfx ? '1' : '0'); } catch (err) { /* pas de stockage */ }
    candleSetMenuUpdate();
    const id = candleCurId();
    if (id) candleRedraw(id, candleViewOf(id));
  } else if (a.dataset.a === 'mini') {
    candleMini = !candleMini;
    try { localStorage.setItem('candleMini', candleMini ? '1' : '0'); } catch (err) { /* pas de stockage */ }
    candleMiniApply();
  }
  document.getElementById('candleSetMenu').hidden = true;
  document.getElementById('candleSet')?.setAttribute('aria-expanded', 'false');
});
document.getElementById('candleList').addEventListener('click', (e) => { // liste « 4 candles » : un clic sur un symbole ouvre aussitôt son graphique sur les POH
  if (!candleMini) return;
  const r = e.target.closest('.cd-mini');
  if (!r || !r.dataset.id) return;
  e.stopPropagation(); e.preventDefault();
  candleMiniBack = { id: r.dataset.id, top: document.getElementById('candleList').scrollTop }; // mémorisé pour le retour
  try { localStorage.setItem(CANDLE_LAST_LS, r.dataset.id); localStorage.setItem('candleMini', '0'); } catch (err) { /* pas de stockage */ }
  candleMini = false;
  candleMiniApply(); // carrousel sur cette paire (position instantanée)
  for (let k = 0; k < 8 && candleHistTf !== '0'; k++) document.getElementById('candleHistPrev').click(); // vue POH seuls
}, true);
document.addEventListener('click', (e) => { // un clic ailleurs referme le menu
  const m = document.getElementById('candleSetMenu');
  if (m && !m.hidden && !e.target.closest('#candleSetMenu')) { m.hidden = true; document.getElementById('candleSet')?.setAttribute('aria-expanded', 'false'); }
});
let candleRz = 0;
window.addEventListener('resize', () => { clearTimeout(candleRz); candleRz = setTimeout(() => { if (candlePoh && !document.getElementById('candleBody').classList.contains('collapsed')) candleRender(); }, 200); });
document.getElementById('candlePrev')?.addEventListener('click', () => candleGo(candleIndex() - 1));
document.getElementById('candleNext')?.addEventListener('click', () => candleGo(candleIndex() + 1));
document.getElementById('candleList')?.addEventListener('scroll', () => candleNavUpdate(), { passive: true });

const CANDLE_LS = 'candlePohCache2';
let candleStaticAt = 0;
async function candleFetchStatic() { // repli quand Vercel est coupé : fichiers GitHub (POH + 4 derniers jours D1), relus au plus toutes les 55 s
  if (Date.now() - candleStaticAt < 55000) throw new Error('static-throttle');
  const [r1, r2] = await Promise.all([fetch('./data/poh-candles.json', { cache: 'no-store' }), fetch('./data/daily-tv.json', { cache: 'no-store' }).catch(() => null)]);
  const j = r1.ok ? await r1.json() : null;
  if (!j || !j.pairs || !Object.keys(j.pairs).length) throw new Error('static');
  try { const dj = r2 && r2.ok ? (await r2.json()).pairs : null; if (dj) { j.daily = {}; for (const id of Object.keys(dj)) j.daily[id] = dj[id].slice(-4); } } catch (e) { /* D1 facultatif */ } // D1 : mêmes bougies TradingView que le graphique 1D (data/daily-tv.json)
  candleStaticAt = Date.now();
  return j;
}
async function candleFetchProxy() { // POH + D1 : fichiers GitHub (0 requête Vercel) ; Vercel seulement en secours si les fichiers sont introuvables
  let j = null;
  try { j = await candleFetchStatic(); } catch (e) { if (e.message === 'static-throttle') throw e; }
  if (!j && false) { // secours Vercel désactivé (économie du quota)
    try {
      const res = await fetch('https://ariinui-api.vercel.app/api/poh-candles', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
      const v = res.ok ? await res.json() : null;
      if (v && v.pairs && Object.keys(v.pairs).length) j = v;
    } catch (e) { /* secours indisponible */ }
  }
  if (!j) throw new Error('poh');
  return j;
}
function candleMerge(j) { // par paire : on garde l'ancienne série si la nouvelle manque (jamais de bougie qui disparaît)
  candlePoh = Object.assign({}, candlePoh || {}, j.pairs);
  candleDaily = Object.assign({}, candleDaily || {}, j.daily || {});
  candleF50 = Object.assign({}, candleF50 || {}, j.f50 || {});
  candleDailyAlign();
}
// D0 = journée de trading de la dernière journée POH. Si la bougie daily du jour n'est pas encore dans les fichiers (début de journée, jusqu'au prochain passage du job 1D), la dernière bougie daily connue serait prise à tort pour D0 : D1 et D2 (donc les Fibo) seraient décalés d'un jour.
// On ajoute alors une bougie D0 provisoire (marquée 'syn') construite avec les POH du jour ; elle est remplacée dès que la vraie bougie arrive.
function candleDailyAlign() {
  for (const id of Object.keys(candleDaily || {})) {
    const arr = (candleDaily[id] || []).filter((b) => b[5] !== 'syn');
    const days = ((candlePoh || {})[id] || []).filter((d) => Object.keys(d.c || {}).length), day = days[days.length - 1];
    if (day && arr.length) {
      const lastDate = new Date((arr[arr.length - 1][0] + 7200) * 1000).toISOString().slice(0, 10);
      if (lastDate < day.d) {
        const ps = CANDLE_SLOTS.map(([k]) => day.c[k]).filter(Boolean);
        if (ps.length) arr.push([Date.parse(day.d + 'T00:00:00Z') / 1000 - 7200 + 3720, ps[0][0], Math.max(...ps.map((p) => p[1])), Math.min(...ps.map((p) => p[2])), ps[ps.length - 1][3], 'syn']);
      }
    }
    candleDaily[id] = arr;
  }
}
async function candleLoad() {
  if (!candlePoh) { // affichage instantané : dernière série connue (localStorage), puis rafraîchie en direct
    try {
      const c = JSON.parse(localStorage.getItem(CANDLE_LS) || 'null');
      if (c && c.pairs) { candleMerge(c); candleRender(); }
    } catch (e) { /* pas de cache */ }
  }
  let j = null;
  for (let t = 0; t < 2 && !j; t++) { try { j = await candleFetchProxy(); } catch (e) { /* 2e essai */ } }
  if (j) {
    candleMerge(j);
    try { localStorage.setItem(CANDLE_LS, JSON.stringify({ pairs: candlePoh, daily: candleDaily })); } catch (e) { /* quota */ }
  } else if (!candlePoh) {
    try {
      const res = await fetch('./data/poh-candles.json', { cache: 'no-store' });
      if (!res.ok) throw new Error(res.status);
      candlePoh = (await res.json()).pairs;
    } catch (e2) { candlePoh = null; }
  }
  if (!candleEcoEv.length) { // news à fort impact : calendrier TradingView (historique depuis 2023 + futur) complété par celui du site (NZD, CHF, discours)
    let tv = [], ff = [];
    try { const r = await fetch('./data/tv-events.json', { cache: 'no-store' }); if (r.ok) tv = ((await r.json()).events || []).map((a) => ({ country: a[1], title: a[2], _t: a[0], actual: a[3], forecast: a[4], previous: a[5] })); } catch (e) { /* facultatif */ }
    try { const r = await fetch('./data/eco-calendar.json', { cache: 'no-store' }); if (r.ok) ff = ((await r.json()).events || []).filter((e) => (e.impact === 'High' || SPEECH_RE.test(e.title)) && e.date).map((e) => Object.assign({}, e, { _t: Date.parse(e.date) / 1000 })).filter((e) => e._t > 0); } catch (e) { /* facultatif */ }
    const isSpeech = (t) => /speak|speech|press conf|testif|hearing|minutes/i.test(t || '');
    const byCcy = {};
    for (const e of tv) (byCcy[e.country] = byCcy[e.country] || []).push(e._t);
    const extra = ff.filter((e) => isSpeech(e.title) || !(byCcy[e.country] || []).some((t) => Math.abs(t - e._t) <= 600)); // une news déjà dans TradingView (même devise, ±10 min) n'est pas doublée
    candleEcoEv = tv.concat(extra);
  }
  if (!chartsCandles) {
    try {
      const r = await fetch('./data/daily-candles.json', { cache: 'no-store' });
      if (r.ok) chartsCandles = (await r.json()).pairs;
    } catch (e) { /* tri facultatif */ }
  }
  if ((!candleDaily || !Object.keys(candleDaily).length) && chartsCandles) { // repli : Daily du cron (D0 peut être en retard)
    candleDaily = {};
    for (const id of Object.keys(chartsCandles)) candleDaily[id] = chartsCandles[id].slice(-4);
  }
  candleRender();
}

// Actualisation automatique (toutes les 20 s tant que CANDLE est ouvert) : met à jour bougies, sweep et compteurs EN PLACE,
// sans toucher au carrousel, au zoom, au graphique TradingView ouvert ni à un geste en cours
let candleAutoBusy = false;
function candleRefreshInPlace() {
  document.querySelectorAll('#candleList > .cd-row').forEach((r) => {
    const id = r.dataset.id;
    if (cg.pts.size && cg.id === id) return; // geste en cours sur ce graphique
    const days = ((candlePoh || {})[id] || []).filter((d) => Object.keys(d.c).length), day = days[days.length - 1];
    if (!day) return;
    candleDays[id] = day;
    const ch = r.querySelector('.cd-chart'), mc = r.querySelector('.cd-mchart');
    if (ch) ch.innerHTML = candleSvg(day, (candleDaily || {})[id], candleViewOf(id), id);
    if (mc) mc.innerHTML = candleMiniSvg(day, Math.max(300, Math.round(window.innerWidth)));
    const hd = r.querySelector('.cd-head, .cd-mhead');
    if (hd) { hd.querySelectorAll('.cd-sweep').forEach((x) => x.remove()); hd.insertAdjacentHTML('beforeend', candleSweep((candleDaily || {})[id], day)); }
  });
  candleFilterUpdate();
  if (candleNamesOpen) candleNamesRender();
}
async function candleAutoRefresh() {
  const body = document.getElementById('candleBody');
  if (candleAutoBusy || !candlePoh || document.hidden || !body || body.classList.contains('collapsed')) return;
  candleAutoBusy = true;
  try {
    const j = await candleFetchProxy();
    candleMerge(j);
    try { localStorage.setItem(CANDLE_LS, JSON.stringify({ pairs: candlePoh, daily: candleDaily })); } catch (e) { /* quota */ }
    candleRefreshInPlace();
    if (!rp.on && candleHistTf !== '0') { const cid = candleCurId(); if (cid) candleHistEnsure(cid); } // bougies 1 min / 5 min de la paire affichée rechargées (limite 25 s) : bougies, plans, zones et sweeps restent à jour
  } catch (e) { /* on réessaiera au prochain tour */ }
  candleAutoBusy = false;
}
// Jeux de bougies (partie droite) : relecture automatique chaque minute du symbole affiché et au retour sur le site. GitHub UNIQUEMENT (candleDayEnsure) : aucun appel Vercel.
function candleSetsTick() {
  const body = document.getElementById('candleBody');
  if (document.hidden || !candlePoh || !body || body.classList.contains('collapsed') || !document.getElementById('candleList').clientWidth || rp.on || cg.mode || cg.pts.size) return;
  candleDayEnsure(candleCurId());
}
setInterval(candleSetsTick, 15000); // la lecture elle-même reste limitée à une par minute (candleDayEnsure)
document.addEventListener('visibilitychange', candleSetsTick);
// Le reste (POH, historique à gauche) : rafraîchissement MANUEL (bouton ↻)
document.getElementById('candleRefresh')?.addEventListener('click', async (e) => { const b = e.currentTarget; b.disabled = true; candleStaticAt = 0; try { await candleAutoRefresh(); } finally { b.disabled = false; } });

document.getElementById('candleToggle')?.addEventListener('click', (e) => {
  const expanded = e.currentTarget.getAttribute('aria-expanded') === 'true';
  document.body.classList.toggle('cc-lock', !expanded);
  e.currentTarget.setAttribute('aria-expanded', String(!expanded));
  document.getElementById('candleBody').classList.toggle('collapsed', expanded);
  if (!expanded) { candleLoad(); candleAlFetch(); if (!alerteData) alerteLoad().then(candleAlFilterSync); } // plans ALERTE chargés aussi : le compteur « Alerts » est juste dès l'ouverture
});

// Clic sur une notification : ouvre CANDLE sur la paire concernée (?pair=EURUSD au démarrage, ou message du service worker si l'appli est déjà ouverte)
function candleOpenPair(id, tries = 0, yellow = false) {
  id = String(id || '').toUpperCase();
  if (id && !/^[A-Z0-9]{3,12}$/.test(id)) return;
  if (focusMode) { focusMode = false; setFocusPanelsOpen(false); renderFocusViews(); } // le mode Focus masque la section CANDLE
  const tg = document.getElementById('candleToggle');
  if (tg && tg.getAttribute('aria-expanded') !== 'true') tg.click();
  if (!candlePoh || !candleSlides().length) { if (tries < 60) setTimeout(() => candleOpenPair(id, tries + 1, yellow), 500); return; } // données pas encore chargées
  if (rp.on) candleRpExit();
  if (yellow) { // notification de plusieurs bougies jaunes : filtre « Yellow » actif, dès que sweeps.json est lu
    candleYellowAt = 0;
    candleYellowLoad().then(() => { candleF.fibo = candleF.sweep = candleF.both = candleF.alert = candleF.bias = false; candleF.yellow = true; candleSelected = null; candleRender(); document.getElementById('candleList').scrollLeft = 0; candleNavUpdate(); });
    return;
  }
  candleGoTo(id);
}
if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.type === 'open-pair') candleOpenPair(e.data.pair, 0, !!e.data.yellow); });
try { const sp = new URLSearchParams(location.search), q = sp.get('pair') || '', yl = sp.get('yellow') === '1'; if (q || yl) { history.replaceState(null, '', location.pathname); setTimeout(() => candleOpenPair(q, 0, yl), 0); } } catch (e) {}

document.getElementById('candleViewReset')?.addEventListener('click', () => {
  const id = candleCurId();
  if (id) { candleRedraw(id, CANDLE_DEF); candleViewSave(id, Object.assign({}, CANDLE_DEF)); }
});
document.getElementById('candleList').addEventListener('click', (e) => {
  if (Date.now() < cg.swallow) return; // clic issu d'un geste de zoom / déplacement
  const ch = e.target.closest('.cd-chart');
  if (!ch || candleHistTf === '0') return;
  const rc = ch.getBoundingClientRect(), px = e.clientX - rc.left, py = e.clientY - rc.top;
  const hit = (candleEvHits[ch.dataset.pair] || []).slice().reverse().find((h) => Math.hypot(h.x - px, h.y - py) <= h.r + 6); // la pastille du dessus d'abord
  if (hit) { candleEvOpen(hit.list); return; }
  if (candleHistTf === '1D' || candleHistTf === '1W') return; // pas de plans CDX SW sur le daily / weekly : seulement les pastilles de news
  const ph = (candlePlanHits[ch.dataset.pair] || []).slice().reverse().find((h) => px >= h.x0 - 3 && px <= h.x1 + 3 && py >= h.y0 - 3 && py <= h.y1 + 3); // plan Arii CDX SW sous le doigt
  if (ph) candlePlanOpen(ph.p);
});
function candlePlanOpen(p) { // infobulle d'un plan : prix, résultat, sweep, niveaux et confluences (même panneau du bas que les news)
  candleEvClose();
  const body = document.getElementById('candleBody');
  if (!body || !p) return;
  const esc = (t) => String(t).replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m])), pad = (n) => String(n).padStart(2, '0');
  const dt = (t) => { const d = new Date((t - 36000) * 1000); return `${pad(d.getUTCDate())} ${CANDLE_MON[d.getUTCMonth()]} '${String(d.getUTCFullYear()).slice(2)} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
  const row = (k, v, cls) => `<div class="ce-r"><span>${k}</span><b${cls ? ` class="${cls}"` : ''}>${v}</b></div>`;
  const SESSN = { 0: 'Off session', 1: 'Asia', 2: 'London', 3: 'NY AM', 4: 'NY Lunch' }, KIND = { fvg: 'Yellow FVG on a level', rouge: 'Red IFVG', pz: 'Sweep + IFVG / BPR' };
  const inf = p.info || {}, tfm = +p.tf || 1, f = (v) => v.toFixed(p.dec);
  const res = p.end === null ? 'Active' : p.end === 'stop' ? 'Stopped ' + alerteTime(p.te) : p.end === '07h' ? 'Closed at 07h' : 'Opposite plan ' + alerteTime(p.te);
  const swTxt = inf.sw ? `${esc(inf.sw)}${inf.swAge !== null && inf.swAge !== undefined ? ' · ' + inf.swAge * tfm + ' min before' : ''}` : '—';
  const rows = row('Entry', f(p.e)) + row('Stop', `${f(p.s)} <small>(${p.pips.toFixed(1)} pips)</small>`, 'ce-neg') +
    row('Peak', p.vis ? Math.min(p.pic, 99).toFixed(1) + 'R' : '< 0.5R', p.vis ? 'ce-pos' : 'ce-neu') + row('Result', res) + row('Sweep', swTxt) +
    (inf.levels && inf.levels.length ? row('Level', inf.levels.map(esc).join(' · ')) : '') +
    row('Confluence', inf.conf && inf.conf.length ? inf.conf.map(esc).join(' · ') : '—') + row('Chart', tfm + 'm');
  const wrap = document.createElement('div');
  wrap.id = 'candleEvSheet';
  wrap.innerHTML = `<div class="ce-scrim"></div><div class="ce-sheet" role="dialog"><div class="ce-ev"><div class="ce-t">${p.lg ? 'BUY' : 'SELL'} · ${KIND[p.kind] || esc(p.kind)}</div><div class="ce-d">${dt(p.ts)} · ${SESSN[p.sid] || ''}</div>${rows}</div></div>`;
  body.appendChild(wrap);
  const sheet = wrap.querySelector('.ce-sheet');
  wrap.querySelector('.ce-scrim').addEventListener('click', candleEvClose);
  let y0 = null, dy = 0; // glisser vers le bas = fermer
  sheet.addEventListener('touchstart', (ev) => { y0 = sheet.scrollTop <= 0 ? ev.touches[0].clientY : null; dy = 0; }, { passive: true });
  sheet.addEventListener('touchmove', (ev) => { if (y0 === null) return; dy = ev.touches[0].clientY - y0; if (dy > 0) sheet.style.transform = `translateY(${dy}px)`; }, { passive: true });
  sheet.addEventListener('touchend', () => { if (dy > 70) candleEvClose(); else sheet.style.transform = ''; y0 = null; });
}
// Panneau du bas façon TradingView : toutes les news de la pastille (nom, date/heure UTC-10, Actual / Forecast / Previous)
function candleEvOpen(list) {
  candleEvClose();
  const body = document.getElementById('candleBody');
  if (!body || !list || !list.length) return;
  const pad = (n) => String(n).padStart(2, '0'), esc = (t) => String(t).replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  const live = (e) => { try { return (currentEvents || []).find((x) => x && x.title === e.title && x.country === e.country && x.date === e.date) || e; } catch (err) { return e; } };
  const rows = list.map((e0) => {
    const e = live(e0), d = new Date((e0._t - 36000) * 1000), v = (x) => (x === undefined || x === null || String(x).trim() === '' ? '—' : esc(x));
    return `<div class="ce-ev"><div class="ce-t">${esc(e0.title)}</div><div class="ce-d">${pad(d.getUTCDate())} ${CANDLE_MON[d.getUTCMonth()]} '${String(d.getUTCFullYear()).slice(2)} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}</div>` +
      `<div class="ce-r"><span>Actual</span><b class="${candleActCls(e.actual || e0.actual, e.forecast || e0.forecast)}">${v(e.actual || e0.actual)}</b></div><div class="ce-r"><span>Forecast</span><b>${v(e.forecast || e0.forecast)}</b></div><div class="ce-r"><span>Previous</span><b>${v(e.previous || e0.previous)}</b></div></div>`;
  }).join('');
  const wrap = document.createElement('div');
  wrap.id = 'candleEvSheet';
  wrap.innerHTML = `<div class="ce-scrim"></div><div class="ce-sheet" role="dialog">${rows}</div>`;
  body.appendChild(wrap);
  const sheet = wrap.querySelector('.ce-sheet');
  wrap.querySelector('.ce-scrim').addEventListener('click', candleEvClose);
  let y0 = null, dy = 0; // glisser vers le bas = fermer
  sheet.addEventListener('touchstart', (ev) => { y0 = sheet.scrollTop <= 0 ? ev.touches[0].clientY : null; dy = 0; }, { passive: true });
  sheet.addEventListener('touchmove', (ev) => { if (y0 === null) return; dy = ev.touches[0].clientY - y0; if (dy > 0) sheet.style.transform = `translateY(${dy}px)`; }, { passive: true });
  sheet.addEventListener('touchend', () => { if (dy > 70) candleEvClose(); else sheet.style.transform = ''; y0 = null; });
}
// Couleur du résultat (Actual) : exactement la règle du calendrier éco du site (actualVsForecast) : plus haut que la prévision = vert, plus bas = rouge, égal ou sans prévision = blanc neutre.
function candleNum(v) { // « A$3.047B », « 10.632M », « 3.6% » -> nombre comparable
  const m = String(v == null ? '' : v).replace(/,/g, '').match(/-?\d+(?:\.\d+)?\s*([KMBT])?/i);
  if (!m) return null;
  return parseFloat(m[0]) * ({ K: 1e3, M: 1e6, B: 1e9, T: 1e12 }[(m[1] || '').toUpperCase()] || 1);
}
function candleActCls(actual, forecast) {
  const a = candleNum(actual), f = candleNum(forecast);
  const r = a === null || f === null ? 'neutral' : actualVsForecast(String(a), String(f));
  return r === 'pos' ? 'ce-pos' : r === 'neg' ? 'ce-neg' : 'ce-neu';
}
function candleEvClose() { document.getElementById('candleEvSheet')?.remove(); }

// ===== ALERTE : tableau Symbol | 50 % | Sens | Type | Result | Rpot, règle PAPER TRADING (FVG 1 min sur le 50 %) =====
// 50 % = milieu entre l'entrée (bord de la boîte 14H) et le TP1 (bord ± R) : haut + R/2 ou bas - R/2. L'heure affichée (UTC-10) est celle de la 1re touche.
const ALERTE_LS = 'alerteCacheV1';
let alerteData = null; // { PAIR: { d, hi, lo, up, dn } }
function alerteTime(t) { return new Date((t - 36000) * 1000).toISOString().slice(11, 16); }
// Clic sur un symbole du tableau : ouvre CANDLE sur cette paire, en 1 min, centré sur la barre de l'événement (3e barre du FVG) avec un repère bleu
let alerteFocusBusy = false;
async function alerteFocus(id, t, keep, px) { // keep = on garde le filtre « Alerts » ; px = prix de la ligne bleue quand la paire n'a pas de plan (pas de repère vertical)
  if (alerteFocusBusy || !id || (!t && !(px > 0))) return;
  alerteFocusBusy = true;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    if (rp.on) candleRpExit();
    const tg = document.getElementById('candleToggle');
    if (tg && tg.getAttribute('aria-expanded') !== 'true') tg.click();
    if (candleMini) { candleMini = false; try { localStorage.setItem('candleMini', '0'); } catch (e) { /* pas de stockage */ } candleMiniApply(); }
    const was1 = candleHistTf === '1';
    candleHistTf = '1';
    try { localStorage.setItem('candleHistTf', '1'); } catch (e) { /* pas de stockage */ }
    if (window.candleHistSync) window.candleHistSync();
    for (let k = 0; k < 40 && !(candlePoh && candleDays[id]); k++) await wait(250); // attente du chargement des POH
    if (!keep) { candleF.fibo = candleF.sweep = candleF.both = candleF.alert = candleF.bias = candleF.yellow = false; candleSelected = null; }
    candleFocusMark = t ? { id, t } : null;
    if (!keep || !was1) {
      candleRender();
      const l = document.getElementById('candleList'), i = [...candleSlides()].findIndex((r) => r.dataset.id === id);
      if (i >= 0) l.scrollLeft = i * l.clientWidth;
      candleNavUpdate();
    }
    const key = id + '|1';
    for (let k = 0; k < 80; k++) { // attente des barres 1 min (historique complet au 1er chargement)
      candleHistEnsure(id);
      const h = candleHistData[key];
      if (h && h.bars.length && (!t || h.bars[0][0] <= t)) break;
      await wait(250);
    }
    const h = candleHistData[key], bars = h && h.bars;
    if (!bars || !bars.length) return;
    if (!t) { candleShowPrice(id, px); return; } // ligne bleue horizontale seule : on cadre son prix sur le 1 min
    let a = 0, b = bars.length - 1; // dernière barre dont l'ouverture <= t
    while (a < b) { const m = (a + b + 1) >> 1; if (bars[m][0] <= t) a = m; else b = m - 1; }
    // vue : la barre de l'événement au centre de la zone des prix, ~8 px par barre ; prix centré sur les barres autour de l'événement
    const { W } = candleDims(), { AX, LEFT } = CANDLE_G, plotW0 = W - AX - LEFT, nCs = candleRightUnits();
    const stepB = plotW0 * 0.5 / nCs, xz = candleClamp(24 / stepB, CANDLE_XZ[0], CANDLE_XZ[1]), hs0 = stepB / 3 * xz, j = bars.length - 1 - a;
    const xp = ((W - AX) / 2 + (j + 0.5) * hs0 - LEFT - 0.5 * plotW0 * xz + 0.5 * stepB * xz) / (W - AX);
    const near = bars.slice(Math.max(0, a - 40), a + 40);
    let hi = -Infinity, lo = Infinity;
    for (const x of near) { hi = Math.max(hi, x[2]); lo = Math.min(lo, x[3]); }
    const g = candleGeo(id), span = Math.max(hi - lo, g.baseRng * 0.002) * 1.25;
    const v = { xz, xp, yz: candleClamp(g.baseRng / span, CANDLE_YZ[0], CANDLE_YZ[1]), yp: ((hi + lo) / 2 - g.cenB) / g.baseRng };
    candleViewSave(id, v);
    candleRedraw(id, v);
  } finally { alerteFocusBusy = false; }
}
let alerteJournal = null, alerteJournalAt = 0; // journal des signaux du serveur : sert seulement aux entrées « 50% » du journal du panneau Alerts
const alEsc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
async function alerteLoad() { // plans 50 % (filtre « Alert » et lignes de CANDLE) : cache local d'abord, puis le proxy
  if (!alerteData) {
    try { const c = JSON.parse(localStorage.getItem(ALERTE_LS) || 'null'); if (c && c.f50) alerteData = c.f50; } catch (e) { /* pas de cache */ }
  }
  try {
    const j = await candleFetchProxy();
    alerteData = j.f50 || {};
    try { localStorage.setItem(ALERTE_LS, JSON.stringify({ f50: alerteData })); } catch (e) { /* quota */ }
  } catch (e) { /* on garde la dernière version */ }
}
document.getElementById('alerteToggle')?.addEventListener('click', (e) => {
  const expanded = e.currentTarget.getAttribute('aria-expanded') === 'true';
  e.currentTarget.setAttribute('aria-expanded', String(!expanded));
  document.getElementById('alerteBody').classList.toggle('collapsed', expanded);
});

// Notifications téléphone éteint : abonnement Web Push, envoyé au serveur qui envoie les notifications des bougies jaunes
const ALERTE_API = 'https://ariinui-api.vercel.app/api';
function alerteKey(b64) {
  const p = '='.repeat((4 - (b64.length % 4)) % 4), raw = atob((b64 + p).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
// Abonnement automatique : dès que les notifications sont autorisées, le téléphone s'abonne (ou se réabonne) tout seul. Rien ne désabonne.
async function alerteSubscribe(reg) {
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const kr = await fetch(`${ALERTE_API}/alerte?vapid=1`); // la clé publique est créée et servie par le serveur
    const kj = kr.ok ? await kr.json() : null;
    if (!kj || !kj.publicKey) throw new Error('vapid');
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: alerteKey(kj.publicKey) });
  }
  const res = await fetch(`${ALERTE_API}/alerte`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription: sub }) });
  if (!res.ok) throw new Error('server');
}
async function alerteNotifState() {
  const btn = document.getElementById('alerteNotif');
  if (!btn) return;
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { btn.hidden = true; return; }
  btn.hidden = false;
  btn.classList.remove('on');
  try {
    if (Notification.permission === 'granted') {
      await alerteSubscribe(await navigator.serviceWorker.ready); // déjà autorisé : abonnement silencieux, sans clic
      btn.classList.add('on');
      btn.textContent = '\ud83d\udd14 Notifications on';
      btn.disabled = true;
      return;
    }
  } catch (e) { /* on retombe sur l'état affiché ci-dessous */ }
  btn.disabled = false;
  btn.textContent = Notification.permission === 'denied'
    ? '\ud83d\udd15 Notifications blocked \u2014 allow them in Chrome > Settings > Site settings > Notifications'
    : '\ud83d\udd14 Enable notifications';
}
document.getElementById('alerteNotif')?.addEventListener('click', async () => { // sert seulement à AUTORISER ; jamais à désabonner
  if (Notification.permission === 'denied') return;
  try { if (Notification.permission !== 'granted') await Notification.requestPermission(); } catch (e) { /* refus */ }
  alerteNotifState();
});
alerteNotifState();
// Interrupteurs « Yellow » : réglages serveur (settings.json) — actifs par défaut ; mis à jour tout de suite, annulés si le serveur refuse
function alerteSwitch(id, key, label) {
  const btn = document.getElementById(id);
  if (!btn) return;
  const show = (on) => { try { localStorage.setItem('alSet|' + key, String(!!on)); } catch (e) { /* pas de cache */ } btn.classList.toggle('on', !!on); btn.setAttribute('aria-pressed', String(!!on)); btn.textContent = `${label}: ${on ? 'on' : 'off'}`; };
  const load = async () => {
    try { const c = localStorage.getItem('alSet|' + key); if (c !== null) { show(c === 'true'); return; } } catch (e) { /* pas de cache */ } // réglage mémorisé : aucun appel serveur (quota Vercel)
    try { const r = await fetch(`${ALERTE_API}/alerte?settings=1`, { cache: 'no-store', signal: AbortSignal.timeout(10000) }); if (r.ok) { show((await r.json())[key] !== false); return; } } catch (e) { /* hors ligne */ }
    btn.textContent = `${label}: unavailable (tap to retry)`;
  };
  btn.addEventListener('click', async () => {
    if (btn.disabled) return;
    if (!/: (on|off)$/.test(btn.textContent)) { load(); return; } // état inconnu : on relit d'abord
    const was = btn.classList.contains('on'), now = !was;
    show(now); btn.disabled = true;
    try {
      const r = await fetch(`${ALERTE_API}/alerte`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ setting: { [key]: now } }), signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error('refus');
      show((await r.json())[key] !== false);
    } catch (e) { show(was); }
    btn.disabled = false;
  });
  load();
}
alerteSwitch('alerteY60', 'y60', 'Yellow 1h');
alerteSwitch('alerteY240', 'y240', 'Yellow 4h');
alerteSwitch('alerteYD', 'yD', 'Yellow daily');

// Flèches ‹ › : POH seuls (—) / historique 1 min (1m) / historique 5 min (5m), sans molette
(function candleHistCtl() {
  const modes = CANDLE_HIST_MODES, lbl = document.getElementById('candleHistLbl'), prev = document.getElementById('candleHistPrev'), next = document.getElementById('candleHistNext');
  if (!lbl || !prev || !next) return;
  const sync = () => {
    const i = modes.indexOf(candleHistTf);
    lbl.textContent = CANDLE_HIST_LBL[candleHistTf];
    prev.disabled = i <= 0; next.disabled = i >= modes.length - 1;
  };
  const go = (d) => {
    const i = Math.min(modes.length - 1, Math.max(0, modes.indexOf(candleHistTf) + d));
    candleHistTf = modes[i];
    if (candleHistTf === '0') candleRpExit();
    try { localStorage.setItem('candleHistTf', candleHistTf); } catch (e) { /* pas de stockage */ }
    sync();
    candleRender();
    candleHistEnsure(candleCurId());
  };
  prev.addEventListener('click', () => go(-1));
  next.addEventListener('click', () => go(1));
  sync();
  window.candleHistSync = sync;
})();

// ===== REPLAY (façon TradingView) : barre de départ, lecture / pause, pas à pas, vitesse, changement de période, trading papier =====
const rpPip = (id) => (/JPY$/.test(id) ? 0.01 : /^XAU/.test(id) ? 0.1 : /^(BTC|ETH)/.test(id) ? 1 : CANDLE_IDX_CCY[id] ? 1 : /^SOL/.test(id) ? 0.01 : /^(XTI|XBR|XAG)/.test(id) ? 0.01 : 0.0001);
const rpEl = (i) => document.getElementById(i);
function rpFull(id) { const h = candleHistData[(id || rp.id) + '|' + candleHistTf]; return h && h.bars.length ? h.bars : null; }
function rpDec() { const b = rpFull(); const v = b ? b[b.length - 1][4] : 1; return v >= 1000 ? 2 : v >= 100 ? 3 : 5; }
function candleRpOverlay(y, xr, fmt, lo, hi, px) { // position papier : entrée, SL, TP (lignes sur le graphique)
  const p = rp.pos;
  if (!p) return '';
  const pn = (px - p.px) * p.side / rpPip(rp.id), col = p.side > 0 ? '#2ebd85' : '#f6465d';
  const L = (v, c, t, dash) => (v >= lo && v <= hi ? `<line x1="0" x2="${xr}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${c}" stroke-width="1"${dash ? ' stroke-dasharray="4 3"' : ''}/><text x="6" y="${(y(v) - 4).toFixed(1)}" style="fill:${c};font-size:11px;font-weight:700">${t}</text>` : '');
  return L(p.px, col, `${p.side > 0 ? 'BUY' : 'SELL'} ${fmt(p.px)}  ${pn >= 0 ? '+' : ''}${pn.toFixed(1)}p`, true) + (p.sl ? L(p.sl, '#f6465d', 'SL ' + fmt(p.sl)) : '') + (p.tp ? L(p.tp, '#2ebd85', 'TP ' + fmt(p.tp)) : '');
}
function candleRpRedraw() { if (rp.on) candleRedraw(rp.id, candleViewOf(rp.id)); }
function candleRpUi() { // texte d'état + boutons
  const p = rpEl('candleRp');
  if (!p) return;
  const full = rpFull(), n = full ? candleRpCount(full) : 0, last = full && n ? full[Math.min(n, full.length) - 1] : null;
  const w = rp.done.filter((t) => t.pips > 0).length, tot = rp.done.reduce((a, t) => a + t.pips, 0);
  let m = rp.msg;
  if (!m) {
    if (rp.pick) m = full ? `Tap a candle to start · data ${new Date((full[0][0] - 36000) * 1000).toISOString().slice(0, 10)} → ${new Date((full[full.length - 1][0] - 36000) * 1000).toISOString().slice(0, 10)}` : 'Loading history…';
    else if (last) {
      m = new Date((last[0] - 36000) * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' · ' + last[4].toFixed(rpDec());
      if (rp.pos) { const pn = (last[4] - rp.pos.px) * rp.pos.side / rpPip(rp.id) * (rp.pos.qty || 1); m += ` · ${rp.pos.side > 0 ? 'BUY' : 'SELL'} ${pn >= 0 ? '+' : ''}${pn.toFixed(1)}p`; }
      if (rp.done.length) m += ` · ${rp.done.length} trades ${w}W ${tot >= 0 ? '+' : ''}${tot.toFixed(1)}p`;
    }
  }
  rpEl('rpMsg').textContent = m;
  rpEl('rpPlay').title = rp.playing ? 'Pause' : 'Play';
  rpEl('rpPlay').innerHTML = rp.playing ? '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 5v14M16 5v14"/></svg>' : '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4.5v15l12-7.5z"/></svg>';
  rpEl('rpSpd').textContent = RP_SPEEDS[rp.spd][1];
  rpEl('rpTf').textContent = CANDLE_HIST_LBL[candleHistTf];
  rpEl('rpQty').textContent = rp.qty;
  rpEl('rpClose').disabled = !rp.pos;
  rpEl('rpTw').hidden = !rp.tw;
  rpEl('rpDice').classList.toggle('on', rp.pick);
}
function candleRpMode(on) { // replay plein écran façon TradingView : plus de barre du haut (Fibo/Sweep/F+S), ni de barre du bas (périodes), ni d'échelle de prix à droite
  const body = document.getElementById('candleBody');
  if (body) body.classList.toggle('rp-mode', !!on);
  CANDLE_G.AX = on || candleClean ? 0 : CANDLE_AX;
}
function candleRpSync() { // le panneau n'apparaît que sur la paire en replay ; en changeant de paire, la lecture se met en pause
  const p = rpEl('candleRp');
  if (!p) return;
  const here = rp.on && candleCurId() === rp.id;
  if (rp.on && !here) candleRpPlay(false);
  p.hidden = !here;
  candleRpMode(here);
  const b = rpEl('candleRpBtn');
  if (b) b.classList.toggle('on', rp.on);
  if (here) candleRpUi();
}
function candleRpExit() {
  const id = rp.id;
  candleRpPlay(false);
  rp.on = false; rp.pick = false; rp.pos = null; rp.done = []; rp.msg = ''; rp.view = null; rp.vkey = '';
  const p = rpEl('candleRp');
  if (p) p.hidden = true;
  candleRpMode(false);
  const b = rpEl('candleRpBtn');
  if (b) b.classList.remove('on');
  if (id) candleRedraw(id, candleViewOf(id));
}
function candleRpEnter() {
  const id = candleCurId();
  if (!id) return;
  if (rp.on) { candleRpExit(); return; } // 2e appui sur le bouton : on quitte
  if (candleHistTf === '0') rpEl('candleHistNext').click(); // le replay a besoin des bougies : 1m par défaut
  Object.assign(rp, { on: true, id, pick: true, playing: false, pos: null, done: [], msg: '', view: null, vkey: '' });
  candleHistEnsure(id);
  if (candleHistTf !== '60') candleHistEnsure(id, '60'); // barres 1h : historique long pour D3..D0 et POH quand le replay démarre loin dans le passé
  candleRpSync();
  const tw = rpEl('rpTw'); // widget Sell / Buy : recentré en bas à chaque nouveau replay
  if (tw) { tw.style.top = 'auto'; tw.style.bottom = ''; tw.style.left = Math.max(0, (innerWidth - tw.offsetWidth) / 2) + 'px'; }
  candleRpRedraw();
}
function candleRpSet(idx) { // place le curseur du replay sur la barre idx (les barres suivantes sont masquées)
  const full = rpFull();
  if (!full) return;
  rp.t = full[Math.max(0, Math.min(full.length - 1, idx))][0];
  rp.pick = false; rp.msg = ''; rp.pos = null;
  candleRpUi(); candleRpRedraw();
}
function candleRpIdxAt(id, px) { // abscisse -> index de barre (même géométrie que candleSvg)
  const full = rpFull(id);
  if (!full) return -1;
  const { W } = candleDims(), { AX, LEFT } = CANDLE_G, vw = candleViewOf(id);
  const nCs = candleRightUnits();
  const plotW0 = W - AX - LEFT, stepB = plotW0 * 0.5 / nCs, xOff = vw.xp * (W - AX) + 0.5 * plotW0 * vw.xz, edge = LEFT + xOff - stepB * 0.5 * vw.xz;
  const hs0 = stepB / 3 * vw.xz, sg = Math.max(1, Math.floor(1.2 / hs0)), hs = hs0 * sg, j = Math.round((edge - px) / hs - 0.5);
  return j < 0 ? -1 : Math.max(0, full.length - 1 - j * sg);
}
function candleRpCheck(b) { // SL / TP touchés par la nouvelle barre (si les deux : SL d'abord, prudent)
  const p = rp.pos;
  if (!p) return;
  let ex = null, why = '';
  if (p.side > 0) { if (p.sl && b[3] <= p.sl) { ex = p.sl; why = 'SL'; } else if (p.tp && b[2] >= p.tp) { ex = p.tp; why = 'TP'; } }
  else if (p.sl && b[2] >= p.sl) { ex = p.sl; why = 'SL'; } else if (p.tp && b[3] <= p.tp) { ex = p.tp; why = 'TP'; }
  if (ex !== null) candleRpClosePos(ex, why);
}
function candleRpClosePos(px, why) {
  const p = rp.pos;
  if (!p) return;
  const pips = (px - p.px) * p.side / rpPip(rp.id) * (p.qty || 1);
  rp.done.push({ side: p.side, px: p.px, exit: px, pips, why });
  rp.pos = null;
  rp.msg = `${why} · ${pips >= 0 ? '+' : ''}${pips.toFixed(1)}p`;
  setTimeout(() => { rp.msg = ''; candleRpUi(); }, 2500);
}
function candleRpStep(d) {
  const full = rpFull();
  if (!full || rp.pick) return false;
  const n = candleRpCount(full), nn = n + d;
  if (nn > full.length) { rp.msg = 'End of data'; candleRpUi(); setTimeout(() => { rp.msg = ''; candleRpUi(); }, 2000); return false; }
  if (nn < 1) return false;
  rp.t = full[nn - 1][0];
  if (d > 0) candleRpCheck(full[nn - 1]);
  candleRpUi(); candleRpRedraw();
  return true;
}
function candleRpPlay(on) {
  clearTimeout(rp.timer);
  rp.playing = !!on && rp.on && !rp.pick;
  if (rp.playing) {
    const loop = () => {
      if (!rp.playing) return;
      if (!candleRpStep(1)) { rp.playing = false; candleRpUi(); return; }
      rp.timer = setTimeout(loop, RP_SPEEDS[rp.spd][0]);
    };
    loop();
  }
  if (rpEl('rpPlay')) candleRpUi();
}
function candleRpOpen(side) { // achat / vente au prix de la dernière barre
  const full = rpFull();
  if (!full || rp.pick) return;
  const px = full[candleRpCount(full) - 1][4];
  if (rp.pos) { const same = rp.pos.side === side; candleRpClosePos(px, 'Closed'); if (same) { candleRpUi(); candleRpRedraw(); return; } } // sens opposé : ferme (comme TradingView, position nette)
  const pip = rpPip(rp.id), sl = rp.slp, tp = rp.tpp;
  rp.pos = { side, qty: rp.qty, px, sl: sl > 0 ? px - side * sl * pip : 0, tp: tp > 0 ? px + side * tp * pip : 0 };
  candleRpUi(); candleRpRedraw();
}
function rpMenuClose() { const m = rpEl('rpMenu'); if (m) { m.hidden = true; m.innerHTML = ''; } }
function rpMenu(title, rows) { // petit menu au-dessus de la barre : rows = [{ t, on, fn }]
  const m = rpEl('rpMenu');
  m.innerHTML = title ? `<div class="rp-mt">${title}</div>` : '';
  for (const r of rows) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'rp-mi' + (r.on ? ' on' : ''); b.textContent = r.t;
    if (r.d) { const sp = document.createElement('span'); sp.className = 'rp-d'; sp.textContent = r.d; b.appendChild(sp); }
    b.addEventListener('click', () => { rpMenuClose(); r.fn(); });
    m.appendChild(b);
  }
  m.hidden = false;
  return m;
}
function rpMenuRow(m, label, input) { const d = document.createElement('div'); d.className = 'rp-mr'; const l = document.createElement('span'); l.textContent = label; d.append(l, input); m.appendChild(d); }
function rpSetTf(tf) { // période du replay : mêmes boutons cachés ‹ › que le graphique (la position du replay est conservée)
  const modes = CANDLE_HIST_MODES, i = modes.indexOf(candleHistTf), j = modes.indexOf(tf);
  if (j < 1 || j === i) return;
  for (let k = 0; k < Math.abs(j - i); k++) rpEl(j > i ? 'candleHistNext' : 'candleHistPrev').click();
  candleRpUi();
}
(function candleRpInit() {
  const panel = rpEl('candleRp'), list = rpEl('candleList');
  if (!panel || !list) return;
  const flash = (t) => { rp.msg = t; candleRpUi(); setTimeout(() => { rp.msg = ''; candleRpUi(); }, 2000); };
  rpEl('candleRpBtn')?.addEventListener('click', candleRpEnter); // replay retiré (2026-11-27) : plus de bouton, rien ne peut le lancer
  rpEl('rpExit').addEventListener('click', candleRpExit);
  rpEl('rpPlay').addEventListener('click', () => { rpMenuClose(); if (!rp.pick) candleRpPlay(!rp.playing); });
  rpEl('rpFwd').addEventListener('click', () => { rpMenuClose(); candleRpPlay(false); candleRpStep(1); });
  rpEl('rpEnd').addEventListener('click', () => { rpMenuClose(); const full = rpFull(); if (!full) return; candleRpPlay(false); candleRpSet(full.length - 1); });
  const dt = rpEl('rpDate');
  rpEl('rpDice').addEventListener('click', () => rpMenu('Sélectionnez le point de départ', [
    { t: 'Barre', fn: () => { candleRpPlay(false); rp.pick = true; rp.msg = ''; rp.pos = null; candleRpUi(); candleRpRedraw(); } },
    { t: 'Date…', fn: () => { try { dt.showPicker(); } catch (e) { dt.click(); } } },
    { t: 'Première date disponible', fn: () => { candleRpPlay(false); candleRpSet(0); } },
    { t: 'Barre aléatoire', fn: () => { const full = rpFull(); if (!full) return; candleRpPlay(false); candleRpSet(full.length > 400 ? 100 + Math.floor(Math.random() * (full.length - 300)) : Math.floor(full.length / 2)); } },
  ]));
  rpEl('rpSpd').addEventListener('click', () => rpMenu('Vitesse du replay', RP_SPEEDS.map(([, l, d], i) => ({ t: l, d, on: i === rp.spd, fn: () => { rp.spd = i; try { localStorage.setItem('candleRpSpd3', String(i)); } catch (e) { /* pas de stockage */ } candleRpUi(); } }))));
  rpEl('rpTf').addEventListener('click', () => rpMenu("Mettre à jour l'intervalle", CANDLE_HIST_MODES.filter((m) => m !== '0').map((m) => ({ t: ({ 1: '1 minute', 5: '5 minutes', 60: '1 heure', 240: '4 heures', '1D': '1 jour', '1W': '1 semaine' })[m], on: m === candleHistTf, fn: () => rpSetTf(m) }))));
  rpEl('rpQty').addEventListener('click', () => rpMenu('Quantity (lots)', [0.1, 0.5, 1, 2, 5, 10].map((q) => ({ t: String(q), on: q === rp.qty, fn: () => { rp.qty = q; candleRpUi(); } }))));
  rpEl('rpSet').addEventListener('click', () => {
    const m = rpMenu('Replay settings', [
      { t: 'Trading widget', on: rp.tw, fn: () => { rp.tw = !rp.tw; candleRpUi(); } },
    ]);
    for (const [lbl, key] of [['Stop loss (pips)', 'slp'], ['Take profit (pips)', 'tpp']]) {
      const i = document.createElement('input'); i.type = 'number'; i.min = '0'; i.inputMode = 'decimal'; i.placeholder = 'none'; i.value = rp[key] || '';
      i.addEventListener('input', () => { rp[key] = Math.max(0, parseFloat(i.value) || 0); });
      rpMenuRow(m, lbl, i);
    }
  });
  document.addEventListener('pointerdown', (e) => { const m = rpEl('rpMenu'); if (m && !m.hidden && !m.contains(e.target) && !e.target.closest('.rp-bar, .rp-tw')) rpMenuClose(); }, true);
  dt.addEventListener('change', () => {
    const full = rpFull(), m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dt.value);
    if (!full || !m) return;
    const t0 = Date.UTC(+m[1], +m[2] - 1, +m[3]) / 1000 + 36000; // minuit UTC-10
    let a = 0, b = full.length;
    while (a < b) { const mid = (a + b) >> 1; if (full[mid][0] < t0) a = mid + 1; else b = mid; }
    candleRpPlay(false);
    if (a >= full.length) { flash('No data after that date'); return; }
    candleRpSet(a);
  });
  rpEl('rpBuy').addEventListener('click', () => candleRpOpen(1));
  rpEl('rpSell').addEventListener('click', () => candleRpOpen(-1));
  rpEl('rpClose').addEventListener('click', () => { const full = rpFull(); if (full && rp.pos) { candleRpClosePos(full[candleRpCount(full) - 1][4], 'Closed'); candleRpUi(); candleRpRedraw(); } });
  // widget Sell / quantité / Buy : déplaçable par la poignée
  const tw = rpEl('rpTw'), grip = rpEl('rpGrip');
  try { const q = JSON.parse(localStorage.getItem('candleRpTw') || 'null'); if (q) { tw.style.left = q.x + 'px'; tw.style.top = q.y + 'px'; tw.style.bottom = 'auto'; } } catch (e) { /* pas de stockage */ }
  let gd = null;
  grip.addEventListener('pointerdown', (e) => { const r = tw.getBoundingClientRect(); gd = { dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, h: r.height }; try { grip.setPointerCapture(e.pointerId); } catch (err) { /* ignoré */ } e.preventDefault(); });
  grip.addEventListener('pointermove', (e) => { if (!gd) return; const x = Math.min(innerWidth - gd.w, Math.max(0, e.clientX - gd.dx)), y = Math.min(innerHeight - gd.h - 60, Math.max(40, e.clientY - gd.dy)); tw.style.left = x + 'px'; tw.style.top = y + 'px'; tw.style.bottom = 'auto'; });
  const gEnd = () => { if (!gd) return; gd = null; try { localStorage.setItem('candleRpTw', JSON.stringify({ x: parseFloat(tw.style.left), y: parseFloat(tw.style.top) })); } catch (e) { /* pas de stockage */ } };
  grip.addEventListener('pointerup', gEnd); grip.addEventListener('pointercancel', gEnd);
  list.addEventListener('click', (e) => { // choix de la barre de départ (capture : avant le clic des pastilles de news)
    if (!rp.on || !rp.pick || Date.now() < cg.swallow) return;
    const ch = e.target.closest('.cd-chart');
    if (!ch || ch.dataset.pair !== rp.id) return;
    e.stopPropagation();
    const i = candleRpIdxAt(rp.id, e.clientX - ch.getBoundingClientRect().left);
    if (i >= 0) candleRpSet(i);
  }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) candleRpPlay(false); });
  ['candleClose', 'candleToggle'].forEach((i) => rpEl(i)?.addEventListener('click', () => { if (rp.on) candleRpExit(); }));
})();

// ===== LIGNES D'ALERTE DE PRIX sur CANDLE : appui long sur le graphique = créer, toucher l'étiquette bleue = supprimer ; surveillées par le serveur (api/alerte), notification téléphone =====
function candleXhSvg(c, W, H, AX, TOP, BOT, lo, rng, fmt, tm) { // croix en pointillé blanc + étiquette de prix avec ⊕ (axe de droite) + date/heure (axe du bas)
  const xr = W - AX, x = Math.min(xr, Math.max(0, c.x)), yy = Math.min(H - BOT, Math.max(TOP, c.y)), px = lo + (1 - (yy - TOP) / (H - TOP - BOT)) * rng, ln = 'stroke="#d1d4dc" stroke-opacity=".75" stroke-width="1" stroke-dasharray="4 4"';
  let o = `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="0" y2="${H - BOT}" ${ln}/><line x1="0" x2="${xr}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" ${ln}/>` +
    `<rect x="${xr - 28}" y="${(yy - 11).toFixed(1)}" width="${AX + 27}" height="22" rx="3" fill="#2a2e39"/>` +
    `<circle cx="${xr - 15}" cy="${yy.toFixed(1)}" r="9.5" fill="none" stroke="#fff" stroke-width="1.4"/><path d="M${xr - 20} ${yy.toFixed(1)}h10M${xr - 15} ${(yy - 5).toFixed(1)}v10" stroke="#fff" stroke-width="1.4"/>` +
    `<text x="${xr + 3}" y="${(yy + 4).toFixed(1)}" class="pc-ax pc-pax" style="fill:#fff"${candleAxFit(fmt(px))}>${fmt(px)}</text>`;
  if (tm) { const w = tm.length * 6.4 + 14, tx = Math.min(xr - w, Math.max(0, x - w / 2)); o += `<rect x="${tx.toFixed(1)}" y="${H - 21}" width="${w.toFixed(1)}" height="19" rx="3" fill="#2a2e39"/><text x="${(tx + w / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" style="fill:#fff;font-size:11px;pointer-events:none">${tm}</text>`; }
  return o;
}
function candleAlSvg(id, y, xr, lo, hi, fmt) { // lignes bleues pointillées + étiquette (sens et prix) ; zones cliquables gardées pour la suppression
  candleAlHits[id] = [];
  if (!id) return '';
  let s = '';
  for (const a of candleAl) {
    const price = candleAlDrag && candleAlDrag.aid === a.id ? candleAlDrag.price : a.price;
    if (a.pair !== id || price < lo || price > hi) continue;
    const yy = y(price), w = 118, x0 = xr - w - 6;
    s += `<line x1="0" x2="${xr}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" stroke="#2f7bff" stroke-width="1" stroke-dasharray="6 4"/>` +
      `<rect x="${x0}" y="${(yy - 10).toFixed(1)}" width="${w}" height="20" rx="4" fill="#2f7bff"/>` +
      `<rect x="${x0 + w - 26}" y="${(yy - 10).toFixed(1)}" width="26" height="20" rx="4" fill="#1b4cc4"/>` +
      `<text x="${x0 + 8}" y="${(yy + 4).toFixed(1)}" style="fill:#fff;font-size:11px;font-weight:700">${(candleAlDrag && candleAlDrag.aid === a.id ? candleAlDrag.price >= (candleLastPx(id) ?? 0) : a.dir === 'above') ? '▲' : '▼'} ${fmt(price)}</text>` +
      `<text x="${x0 + w - 13}" y="${(yy + 4).toFixed(1)}" text-anchor="middle" style="fill:#fff;font-size:12px;font-weight:700">✕</text>`;
    candleAlHits[id].push({ x: x0, y: yy - 10, w, h: 20, yc: yy, xr, aid: a.id });
  }
  if (candlePrev && candlePrev.id === id && candlePrev.price >= lo && candlePrev.price <= hi) { // aperçu du niveau en cours de création
    const yy = y(candlePrev.price), w = 96, x0 = xr - w - 6;
    s += `<line x1="0" x2="${xr}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" stroke="#2f7bff" stroke-width="1" stroke-dasharray="3 4" stroke-opacity=".9"/>` +
      `<rect x="${x0}" y="${(yy - 10).toFixed(1)}" width="${w}" height="20" rx="4" fill="#2f7bff" fill-opacity=".85"/>` +
      `<text x="${x0 + 8}" y="${(yy + 4).toFixed(1)}" style="fill:#fff;font-size:11px;font-weight:700">+ ${fmt(candlePrev.price)}</text>`;
  }
  return s;
}
function candlePriceAt(id, yPx) { // ordonnée (pixels du graphique) -> prix
  const g = candleGeo(id), v = candleViewOf(id), rngV = g.baseRng / v.yz, lo = g.cenB + v.yp * g.baseRng - rngV / 2;
  return lo + (1 - (yPx - CANDLE_G.TOP) / g.plotH) * rngV;
}
function candleLastPx(id) { // dernier prix connu de la paire
  const h = candleHistData[id + '|' + candleHistTf];
  if (h && h.bars.length) return h.bars[h.bars.length - 1][4];
  const day = candleDays[id];
  if (!day) return null;
  for (let i = CANDLE_SLOTS.length - 1; i >= 0; i--) { const c = day.c[CANDLE_SLOTS[i][0]]; if (c) return c[3]; }
  return null;
}
async function candleAlFetch() {
  return; // alertes de prix désactivées côté serveur (économie du quota Vercel)
  candleAlAt = Date.now();
  try {
    const r = await fetch(`${ALERTE_API}/alerte?lines=1`, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    const j = r.ok ? await r.json() : null;
    if (j && Array.isArray(j.lines)) { candleAl = j.lines; candleAlRedraw(); candleAlFilterSync(); }
  } catch (e) { /* on garde la liste actuelle */ }
}
function candleAlFilterSync() { // la liste des lignes a changé : compteur « Alerts » à jour, et si le filtre est actif, paires retirées/ajoutées
  if (!candlePoh) return;
  candleFilterUpdate();
  if (!candleF.alert || candleMini) return;
  const want = CANDLE_PAIRS.filter((p) => candlePoh[p.id] && candleHasAlert(p.id)).map((p) => p.id).sort().join(), have = [...candleSlides()].map((r) => r.dataset.id).sort().join();
  if (want !== have) candleRender();
}
function candleAlRedraw() { const id = candleCurId(); if (id && !(rp.on && rp.id === id)) candleRedraw(id, candleViewOf(id)); }
async function candleAlPost(body) {
  const r = await fetch(`${ALERTE_API}/alerte`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Server error');
  if (Array.isArray(j.lines)) candleAl = j.lines;
  candleAlAt = Date.now();
  candleAlRedraw();
  candleAlFilterSync();
}
function candleAlClose() { document.getElementById('candleAlSheet')?.remove(); if (candlePrev) { candlePrev = null; candleAlRedraw(); } }
function candleAlSheet(title, sub, price, okLabel, onOk, withExpiry) { // petite fiche en bas : prix modifiable + Annuler / OK
  candleAlClose();
  const body = document.getElementById('candleBody');
  if (!body) return;
  const wrap = document.createElement('div');
  wrap.id = 'candleAlSheet';
  wrap.innerHTML = `<div class="ce-scrim"></div><div class="ca-sheet" role="dialog"><div class="ca-t"></div><div class="ca-d"></div>${price === null ? '' : '<input class="ca-px" type="number" step="any" inputmode="decimal">'}${withExpiry ? '<select class="ca-exp" aria-label="Expiration"><option value="0">Never expires</option><option value="86400">Expires in 1 day</option><option value="604800">Expires in 1 week</option><option value="2592000">Expires in 1 month</option></select>' : ''}<div class="ca-err" hidden></div><div class="ca-b"><button type="button" class="no">Cancel</button><button type="button" class="ok"></button></div></div>`;
  wrap.querySelector('.ca-t').textContent = title;
  wrap.querySelector('.ca-d').textContent = sub;
  const inp = wrap.querySelector('.ca-px'), ok = wrap.querySelector('.ok'), err = wrap.querySelector('.ca-err');
  if (inp) inp.value = price;
  ok.textContent = okLabel;
  body.appendChild(wrap);
  const born = Date.now(); // au toucher, le « clic » qui suit le relâchement (⊕ ou ✕ sous le doigt) tombe sur la fiche toute neuve : on ignore les clics des 700 premières ms (sinon elle se refermait aussitôt)
  wrap.querySelector('.ce-scrim').addEventListener('click', () => { if (Date.now() - born > 700) candleAlClose(); });
  wrap.querySelector('.no').addEventListener('click', () => { if (Date.now() - born > 700) candleAlClose(); });
  ok.addEventListener('click', async () => {
    if (Date.now() - born < 700) return;
    ok.disabled = true;
    try { await onOk(inp ? parseFloat(inp.value) : null, wrap.querySelector('.ca-exp')?.value); candleAlClose(); } catch (e) { err.textContent = e.message || 'Error'; err.hidden = false; ok.disabled = false; }
  });
}
async function candleLiveLast(id) { return candleLastPx(id); // plus d'appel serveur (économie du quota Vercel) ; ancien : dernier prix 1 min en direct (le dernier prix « POH » peut dater de plusieurs heures) ; repli : dernier prix connu
  try {
    const r = await fetch(`https://ariinui-api.vercel.app/api/poh-candles?pair=${id}&tf=1&since=${Math.floor(Date.now() / 1000) - 900}`, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
    const j = r.ok ? await r.json() : null;
    if (j && j.bars && j.bars.length) return j.bars[j.bars.length - 1][4];
  } catch (e) { /* repli */ }
  return candleLastPx(id);
}
function candleAlCreate(id, price) {
  const label = (CANDLE_PAIRS.find((p) => p.id === id) || { label: id }).label, dec = candleDec(price);
  candleAlSheet(`Price alert · ${label}`, 'You will be notified (sound) when the price touches this level.', +price.toFixed(dec), 'Create alert', async (px, exp) => {
    if (!(px > 0)) throw new Error('Enter a valid price');
    const last = await candleLiveLast(id);
    await candleAlPost({ line: { pair: id, price: px, dir: last === null || px >= last ? 'above' : 'below', ttl: Number(exp) || 0 } });
  }, true);
  candlePrev = { id, price: +price }; // la ligne reste visible pendant que la fiche est ouverte, et suit le prix saisi
  candleAlRedraw();
  document.querySelector('#candleAlSheet input')?.addEventListener('input', (e) => { const v = parseFloat(e.target.value); if (v > 0 && candlePrev) { candlePrev.price = v; candleAlRedraw(); } });
}
(function candleAlInit() {
  const list = document.getElementById('candleList');
  if (!list) return;
  let lp = null, xhDown = null; // xhDown : doigt posé alors que le réticule est affiché
  const cancel = () => { if (lp) { clearTimeout(lp.timer); lp = null; } };
  list.addEventListener('pointerdown', (e) => {
    cancel();
    const ch = e.target.closest('.cd-chart');
    if (!ch || (rp.on && rp.id === ch.dataset.pair) || (e.pointerType === 'mouse' && e.button !== 0) || cg.pts.size > 1) return;
    const rc = ch.getBoundingClientRect(), id = ch.dataset.pair, x0 = e.clientX, y0 = e.clientY;
    if (y0 - rc.top > candleDims().H) return; // bande RSI : pas de réticule ni d'alerte de prix
    lp = { x: x0, y: y0, timer: setTimeout(() => { // appui long immobile : création d'une alerte au prix touché
      lp = null;
      if (cg.pts.size !== 1 || Math.hypot(cg.pts.values().next().value.x - x0, cg.pts.values().next().value.y - y0) > 10) return;
      cg.swallow = Date.now() + 900;
      if (navigator.vibrate) { try { navigator.vibrate(20); } catch (err) { /* ignoré */ } }
      candleXh = { id, x: x0 - rc.left, y: y0 - rc.top };
      xhDown = { pid: cg.pts.keys().next().value, moved: true, x: x0, y: y0, rc, id };
      cg.mode = 'cross';
      candleRedraw(id, candleViewOf(id));
    }, 520) };
  });
  const near = (id, px, py) => (candleAlHits[id] || []).find((h) => py >= h.yc - 14 && py <= h.yc + 14 && px >= 0 && px <= h.xr && !(px >= h.x + h.w - 26 - 6 && py >= h.y - 4 && py <= h.y + h.h + 4)); // ligne ou étiquette (hors bouton ✕)
  list.addEventListener('pointerdown', (e) => { // toucher une ligne d'alerte : on la déplace au doigt (le graphique ne bouge pas)
    const ch = e.target.closest('.cd-chart');
    if (!ch || (rp.on && rp.id === ch.dataset.pair) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (cg.pts.size > 1) { candleAlDrag = null; return; }
    const rc = ch.getBoundingClientRect(), hit = near(ch.dataset.pair, e.clientX - rc.left, e.clientY - rc.top), a = hit && candleAl.find((x) => x.id === hit.aid);
    if (!a) return;
    cancel();
    cg.mode = 'alert';
    candleAlDrag = { aid: a.id, price: a.price, moved: false, y0: e.clientY, id: ch.dataset.pair, rc };
  });
  list.addEventListener('pointerdown', (e) => { // réticule déjà affiché : toucher le ⊕ = créer l'alerte ; glisser = déplacer le réticule ; simple tap ailleurs = le masquer
    const ch = e.target.closest('.cd-chart');
    if (!candleXh || !ch || candleAlDrag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (cg.pts.size > 1 || candleXh.id !== ch.dataset.pair) { candleXh = null; xhDown = null; candleRedraw(ch.dataset.pair, candleViewOf(ch.dataset.pair)); return; } // 2 doigts (zoom) ou autre paire : réticule retiré
    cancel();
    const rc = ch.getBoundingClientRect();
    cg.mode = 'cross';
    cg.swallow = Date.now() + 700;
    xhDown = { pid: e.pointerId, moved: false, x: e.clientX, y: e.clientY, rc, id: ch.dataset.pair };
  });
  list.addEventListener('pointermove', (e) => {
    if (xhDown && candleXh && e.pointerId === xhDown.pid && !candleAlDrag) {
      if (!xhDown.moved && Math.hypot(e.clientX - xhDown.x, e.clientY - xhDown.y) < 8) return;
      xhDown.moved = true;
      candleXh.x = e.clientX - xhDown.rc.left; candleXh.y = Math.min(candleDims().H - CANDLE_G.BOT, e.clientY - xhDown.rc.top);
      candleRedraw(xhDown.id, candleViewOf(xhDown.id));
      return;
    }
    if (candleAlDrag) {
      const d = candleAlDrag;
      if (!d.moved && Math.abs(e.clientY - d.y0) < 4) return;
      d.moved = true;
      d.price = candlePriceAt(d.id, e.clientY - d.rc.top);
      candleRedraw(d.id, candleViewOf(d.id));
      return;
    }
    if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 10) cancel();
  });
  const dragEnd = async (e) => {
    cancel();
    const d = candleAlDrag;
    if (!d) return;
    candleAlDrag = null;
    if (e.type === 'pointercancel' || !d.moved) { candleRedraw(d.id, candleViewOf(d.id)); return; }
    cg.swallow = Date.now() + 600;
    const last = await candleLiveLast(d.id), dec = candleDec(d.price), price = +d.price.toFixed(dec);
    try { await candleAlPost({ lineMove: { id: d.aid, price, dir: last === null || price >= last ? 'above' : 'below' } }); } catch (err) { candleRedraw(d.id, candleViewOf(d.id)); candleAlFetch(); }
  };
  const xhEnd = (e) => {
    const d = xhDown;
    if (!d || e.pointerId !== d.pid) return;
    xhDown = null;
    if (e.type === 'pointercancel' || !candleXh || d.moved) return; // glissé : le réticule reste où il est
    const xr = candleDims().W - CANDLE_G.AX, rx = d.x - d.rc.left, ry = d.y - d.rc.top;
    if (rx >= xr - 32 && Math.abs(ry - candleXh.y) <= 16) { // ⊕ : alerte au prix du réticule
      const id = d.id, price = candlePriceAt(id, candleXh.y);
      candleXh = null; candleRedraw(id, candleViewOf(id));
      candleAlCreate(id, price);
    } else { candleXh = null; candleRedraw(d.id, candleViewOf(d.id)); }
  };
  list.addEventListener('pointerup', xhEnd);
  list.addEventListener('pointercancel', xhEnd);
  list.addEventListener('pointerup', dragEnd);
  list.addEventListener('pointercancel', dragEnd);
  window.addEventListener('pointerup', dragEnd); // filet : si le graphique est redessiné pendant le geste, le relâchement est quand même pris en compte
  window.addEventListener('pointercancel', dragEnd);
  list.addEventListener('click', (e) => { // toucher l'étiquette bleue = supprimer l'alerte
    if (Date.now() < cg.swallow) return;
    const ch = e.target.closest('.cd-chart');
    if (!ch || (rp.on && rp.id === ch.dataset.pair)) return;
    const rc = ch.getBoundingClientRect(), px = e.clientX - rc.left, py = e.clientY - rc.top;
    const hit = (candleAlHits[ch.dataset.pair] || []).find((h) => px >= h.x + h.w - 26 - 6 && px <= h.x + h.w + 6 && py >= h.y - 6 && py <= h.y + h.h + 6); // seulement le bouton ✕
    const a = hit && candleAl.find((x) => x.id === hit.aid);
    if (a) candleAlSheet(`Alert · ${candleLbl(a.pair)}`, `${a.dir === 'above' ? 'Rises to' : 'Falls to'} ${a.price}`, null, 'Delete alert', () => candleAlPost({ lineDelete: a.id }));
  });
})();
