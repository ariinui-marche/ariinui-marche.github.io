
// ── Focus devise : la devise du prochain event High pilote la page ──
let focusMode = true; // toujours activé à l'ouverture ; l'interrupteur ne vaut que pour la session en cours
let focusCcys = [];
const focusActive = () => focusMode && focusCcys.length > 0;
const inFocus = (ccy) => !focusActive() || focusCcys.includes(ccy);

const COUNTRY_FLAGS = {
  USD: '🇺🇸', EUR: '🇪🇺', GBP: '🇬🇧', JPY: '🇯🇵',
  AUD: '🇦🇺', NZD: '🇳🇿', CAD: '🇨🇦', CHF: '🇨🇭', CNY: '🇨🇳',
};

async function loadJSON(path) {
  const res = await fetch(`${path}?t=${Date.now()}`);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

function parseEmoji(el) {
  if (window.twemoji) twemoji.parse(el, { folder: 'svg', ext: '.svg' });
}

// Liste des symboles (CANDLE)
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
const candleAlpha = (a, b) => a.label.localeCompare(b.label, 'en'); // ordre alphabétique fixe des symboles
// couleur par devise dans la liste des symboles : EUR vert, USD jaune, GBP rouge, JPY bleu ; une paire = 2 couleurs (une par devise)
const CANDLE_CCY_COL = { EUR: '#4caf50', USD: '#ffd600', GBP: '#f44336', JPY: '#2196f3', AUD: '#ff9800', NZD: '#26c6da', CAD: '#ab47bc', CHF: '#f48fb1', XAU: '#d4af37', XAG: '#b0bec5', BTC: '#ff7043', ETH: '#9fa8da', SOL: '#00bfa5', XRP: '#90a4ae' };
const CANDLE_ONE_COL = { WTI: '#8d6e63', BRENT: '#8d6e63', 'DAX 40': 'EUR', UK100: 'GBP', JP225: 'JPY', US30: 'USD', US100: 'USD', US500: 'USD' }; // symboles sans 2 devises : une seule couleur (indices = devise du marché)
function candleLblHtml(p) {
  const m = /^([A-Z]{3})\/([A-Z]{3})$/.exec(p.label);
  if (m) return `<span style="color:${CANDLE_CCY_COL[m[1]] || 'inherit'}">${m[1]}</span><span style="color:${CANDLE_CCY_COL[m[2]] || 'inherit'}">/${m[2]}</span>`;
  const c = CANDLE_ONE_COL[p.label]; return c ? `<span style="color:${CANDLE_CCY_COL[c] || c}">${p.label}</span>` : p.label;
}
const candleLbl = (id) => (CANDLE_PAIRS.find((p) => p.id === id) || { label: id }).label;
const CANDLE_IDX_CCY = { US30: 'USD', USTEC: 'USD', US500: 'USD', DE40: 'EUR', UK100: 'GBP', JP225: 'JPY' }; // devise des news affichées sur les indices
const candleDec = (v) => (v >= 1000 ? 2 : v >= 20 ? 3 : 5); // décimales affichées
// ── Utilitaires repris de l'ancienne section Charts (supprimée) : devises des news de CANDLE et tri des symboles ──
let chartsCandles = null; // bougies journalières (data/daily-candles.json)
const CHARTS_MAJORS = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'NZD', 'CAD', 'CHF'];

// Devises d'une paire qui comptent (XAU / BTC / ETH : seulement USD)
function chartsPairCcys(pairId) {
  if (CANDLE_IDX_CCY[pairId]) return [CANDLE_IDX_CCY[pairId]];
  return [pairId.slice(0, 3), pairId.slice(3, 6)].filter((c) => CHARTS_MAJORS.includes(c));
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
  renderEcoCalendar();
  renderEvents();
  renderFocusBar();
}

// Résumé d'une ligne sous le décompte : ce qui est filtré par le Focus.
function renderFocusBar() {
  const el = document.getElementById('focusBar');
  if (!el) return;
  if (!focusActive()) { el.innerHTML = ''; return; }
  const inWeek = (e) => { const d = new Date(e.date); return !isNaN(d) && isThisWeek(d); };
  const evCount = currentEvents.filter((e) => e.impact === 'High' && focusCcys.includes(e.country) && inWeek(e)).length;
  el.innerHTML = `<span class="fb-tag">Focus</span><span class="fb-ccy">${focusCcys.join(' / ')}</span>` +
    `<span class="fb-stat"><b>${evCount}</b> High cette semaine</span>`;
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
  const f = ecoFails[k];
  if (f && Date.now() < f.until) return new Response('', { status: 503 }); // service en erreur : on n'insiste pas (quota Vercel)
  const failed = () => { const n = (f ? f.n : 0) + 1; ecoFails[k] = { n, until: Date.now() + Math.min(60000 * 2 ** (n - 1), 600000) }; }; // 1, 2, 4, 8 puis 10 min
  let r;
  try { r = await fetch(url, opts); } catch (e) { failed(); throw e; }
  if (r.ok) { delete ecoFails[k]; try { localStorage.setItem(k, JSON.stringify({ t: Date.now(), x: await r.clone().text() })); } catch (e) { /* quota */ } } else failed();
  return r;
}
const ecoFails = {}; // adresse -> { n : échecs de suite, until : pas de nouvelle demande avant }
// Discours, communiqués, conférences de presse : ni prévision ni valeur précédente, donc aucun résultat chiffré à attendre
const ecoWantsActual = (e) => !!(e.forecast || e.previous);
const ecoGroupWaits = () => currentEvents.filter(inNextGroup).some((e) => ecoWantsActual(e) && !e.actual);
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
  if (Date.now() > t0 + HOLD_MS || !ecoGroupWaits()) return;
  if (await applyLiveActuals()) { renderCountdownStatic(); renderEcoCalendar(); renderEvents(); }
  if (ecoGroupWaits()) livePollTimer = setTimeout(pollLiveActuals, 15000);
}

// Pas de polling : rafraîchissements ponctuels déclenchés par un événement précis
// (sortie du High, retour sur l'app) pour voir l'actual dès qu'il est publié.
let lastEcoRefresh = Date.now();
function refreshEcoTracked() { lastEcoRefresh = Date.now(); return refreshEco(); }
function scheduleReleaseRefresh() { if (!currentEvents.filter(inNextGroup).some(ecoWantsActual)) return; [60000, 300000, 600000].forEach((ms) => setTimeout(() => { ecoFresh = true; Promise.resolve(refreshEcoTracked()).finally(() => { ecoFresh = false; }); }, ms)); }
// plus de relecture du calendrier/actuals à chaque retour sur l'onglet (économie du quota Vercel)

async function loadAll() {
  try {
    const ecoData = await loadJSON('./data/eco-calendar.json').catch(() => null);

    currentEvents = prepareEvents(ecoData?.events);
    await applyLiveActuals();
    findNextHighEvent();
    renderCountdownStatic();
    renderEcoCalendar();
    renderEvents();
    updateLivePlayer();

    renderFocusViews();
  } catch (err) {
    console.error(err);
  }
}

document.getElementById('focusBtn')?.addEventListener('click', () => {
  focusMode = !focusMode;
  renderFocusViews();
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

loadAll();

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
// Alertes Telegram 15m / 30m (XAUUSD ; 5m retiré 2026-12-17) : réglage « alerts-config.json » de la branche candle-data, lu par scripts/notify-telegram.mjs (GitHub Actions). 0 Vercel.
// Le bouton écrit ce fichier avec l'API GitHub ; il faut un jeton GitHub (fine-grained, dépôt ariinui-marche.github.io, Contents : lecture et écriture) collé une seule fois, gardé sur cet appareil.
const TG_REPO = 'ariinui-marche/ariinui-marche.github.io', TG_CFG = 'alerts-config.json', TG_BR = 'candle-data';
let candleTgFine = false;
try { candleTgFine = localStorage.getItem('candleTgFine') === '1'; } catch (e) { /* pas de stockage */ }
async function candleTgCfgSet(patch) { // modifie alerts-config.json ({ fine, risk }) sur GitHub ; renvoie '' si réussi, sinon le message d'erreur
  let tok = ''; try { tok = localStorage.getItem('candleGhTok') || ''; } catch (e) { /* ignoré */ }
  if (!tok) { tok = (window.prompt('Jeton GitHub (fine-grained, dépôt ' + TG_REPO + ', Contents : Read and write), collé une seule fois :') || '').trim(); if (!tok) return 'annulé'; }
  const url = `https://api.github.com/repos/${TG_REPO}/contents/${TG_CFG}`, H = { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json' };
  try {
    // 409 = la branche candle-data a bougé pendant l'envoi (les workflows la réécrivent toutes les 5 min) : on relit le fichier et on réessaie (jusqu'à 4 fois)
    for (let n = 0; n < 4; n++) {
      let sha, cur = {}; const g = await fetch(url + '?ref=' + TG_BR + '&t=' + Date.now(), { headers: H, cache: 'no-store', signal: AbortSignal.timeout(15000) });
      if (g.ok) { const j = await g.json(); sha = j.sha; try { cur = JSON.parse(atob(j.content.replace(/\s/g, ''))); } catch (e) { /* fichier illisible : réécrit */ } } else if (g.status !== 404) { if (g.status === 401 || g.status === 403) try { localStorage.removeItem('candleGhTok'); } catch (e) { /* ignoré */ } return 'GitHub a refusé le jeton (' + g.status + ')'; }
      try { localStorage.setItem('candleGhTok', tok); } catch (e) { /* ignoré */ } // le jeton est accepté en lecture : on le garde
      const r = await fetch(url, { method: 'PUT', headers: { ...H, 'content-type': 'application/json' }, body: JSON.stringify({ message: 'Réglage des alertes Telegram', branch: TG_BR, sha, content: btoa(JSON.stringify({ ...cur, ...patch })) }), signal: AbortSignal.timeout(15000) });
      if (r.ok) return '';
      if ((r.status === 409 || r.status === 422) && n < 3) { await new Promise((ok) => setTimeout(ok, 1500)); continue; }
      if (r.status === 401 || r.status === 403 || r.status === 404) try { localStorage.removeItem('candleGhTok'); } catch (e) { /* ignoré */ }
      return r.status === 409 || r.status === 422 ? 'GitHub occupé (' + r.status + '), réessaie dans quelques secondes' : 'écriture refusée (' + r.status + ') : jeton sans droit Contents en écriture sur le dépôt ?';
    }
    return 'GitHub occupé, réessaie dans quelques secondes';
  } catch (e) { return 'GitHub injoignable'; }
}
fetch(`https://raw.githubusercontent.com/${TG_REPO}/${TG_BR}/${TG_CFG}`, { cache: 'no-store', signal: AbortSignal.timeout(10000) }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && typeof j.fine === 'boolean') { candleTgFine = j.fine; try { localStorage.setItem('candleTgFine', j.fine ? '1' : '0'); } catch (e) { /* ignoré */ } if (typeof candleSetMenuUpdate === 'function') candleSetMenuUpdate(); } }).catch(() => {}); // état réel, lu sur GitHub
let candleLotOn = false; // bouton « Plans LOT » de la roue : affiche les plans CDX SW (éteint par défaut)
try { candleLotOn = localStorage.getItem('candleLotOn') === '1'; } catch (e) { /* pas de stockage */ }
let candleG2sOn = true; // bouton « Plans G2S » : plans G2S et box IFVG (allumé par défaut)
try { candleG2sOn = localStorage.getItem('candleG2sOn') !== '0'; } catch (e) { /* pas de stockage */ }
let candlePivOn = true; // bouton « Pivots sessions » : haut / bas de chaque session en 1 / 5 min (allumé par défaut)
try { candlePivOn = localStorage.getItem('candlePivOn') !== '0'; } catch (e) { /* pas de stockage */ }
let candlePivDays = 7; // nombre de jours de trading affichés par les pivots (réglage de la roue)
try { const v = +localStorage.getItem('candlePivDays'); if (v >= 1 && v <= 15) candlePivDays = v; } catch (e) { /* pas de stockage */ }
const candleSessOn = [true, true, true, true, true]; // boutons de session de la roue (0 = hors session, 1 Asia, 2 London, 3 NY AM, 4 NY Lunch) : masquent les plans G2S et LOT
try { for (const k of (localStorage.getItem('candleSessOff') || '').split(',')) if (k !== '') candleSessOn[+k] = false; } catch (e) { /* pas de stockage */ }
let candleHistOn = false; // bouton « Historique » de la roue : archive 500 000 bougies + anciens plans (XAUUSD 1 min), éteint par défaut (fluidité)
try { candleHistOn = localStorage.getItem('candleHistOn') === '1'; } catch (e) { /* pas de stockage */ }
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
function candleYellowLevel(prev, b, prev2) { // barres [t,o,h,l,c] ; renvoie le niveau balayé, sinon null. La bougie d'avant peut être de sens contraire si celle encore avant (prev2) est aussi balayée (sweep de plus d'une bougie)
  // longue mèche exigée du côté balayé (demandé 2026-12-29) : au moins aussi longue que le corps ET au moins 1/3 de la bougie
  const meche = b && (b[4] > b[1] ? b[1] - b[3] : b[2] - b[1]);
  if (b && (meche < Math.abs(b[4] - b[1]) || meche * 3 < b[2] - b[3])) return null;
  if (!prev || !b) return null;
  if (b[4] > b[1] && b[3] < prev[3] && b[4] > prev[1] && (prev[4] > prev[1] || (prev2 && b[3] < prev2[3]))) return prev[3];
  if (b[4] < b[1] && b[2] > prev[2] && b[4] < prev[1] && (prev[4] < prev[1] || (prev2 && b[2] > prev2[2]))) return prev[2];
  return null;
}
// Liste et filtre : petit fichier calculé par GitHub (scripts/build-sweeps.mjs, aucun appel Vercel) = signaux de la dernière bougie clôturée de chaque paire
const CANDLE_YEL_URL = 'https://raw.githubusercontent.com/ariinui-marche/ariinui-marche.github.io/candle-data/sweeps.json';
const CANDLE_YEL_TF = { 60: ['1h', 3600], 240: ['4h', 14400], '1D': ['D', 86400] };
let candleYel = null, candleYelAt = 0;
function candleYellowOf(id) { // signaux encore actuels (la bougie suivante n'a pas encore clôturé, 15 min de marge pour la mise à jour du fichier)
  const now = Date.now() / 1000;
  if (candleYel && Array.isArray(candleYel.day)) { // toutes les bougies jaunes clôturées dans la journée UTC-10 en cours (le fichier peut dater d'avant minuit : on recoupe avec la journée actuelle)
    const ds = Math.floor((now - 36000) / 86400) * 86400 + 36000;
    return candleYel.day.filter((x) => x.pair === id && CANDLE_YEL_TF[x.tf] && x.close > ds);
  }
  return ((candleYel && candleYel.signals) || []).filter((x) => x.pair === id && CANDLE_YEL_TF[x.tf] && now < x.close + CANDLE_YEL_TF[x.tf][1] + 900);
}
function candleYellowBadge(id) {
  const seen = new Set(); // une pastille par unité de temps et par sens, même s'il y a plusieurs bougies jaunes dans la journée
  return candleYellowOf(id).slice().sort((a, b) => CANDLE_YEL_TF[a.tf][1] - CANDLE_YEL_TF[b.tf][1] || a.t - b.t).filter((x) => { const k = x.tf + (x.bull ? 'u' : 'd'); if (seen.has(k)) return false; seen.add(k); return true; }).map((x) => `<span class="cd-yel">${CANDLE_YEL_TF[x.tf][0]} ${x.bull ? '▲' : '▼'}</span>`).join('');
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
let candleF50 = {}; // { PAIR: { hi, lo, ... } } boîte 14H (niveaux Entry / 50 % / TP)
// REPLAY (façon TradingView) : on rejoue les bougies du graphique affiché. rp.t = heure d'ouverture de la dernière barre visible ; tout ce qui est après est masqué
const rp = { on: false, id: null, t: 0, pick: false, playing: false, timer: 0, spd: 0, qty: 1, slp: 0, tpp: 0, tw: true, wm: true, view: null, vkey: '', pos: null, done: [], msg: '' };
const RP_SPEEDS = [[100, '10x', '10 màj par sec'], [143, '7x', '7 MàJ par seconde'], [200, '5x', '5 MàJ par seconde'], [333, '3x', '3 màj par sec'], [1000, '1x', '1 màj par sec'], [2000, '0.5x', '1 màj par 2 sec'], [3333, '0.3x', '1 màj par 3 sec'], [5000, '0.2x', '1 MàJ par 5 secondes'], [10000, '0.1x', '1 màj par 10 sec']]; // délai entre 2 bougies (mêmes vitesses que TradingView)
try { const s = parseInt(localStorage.getItem('candleRpSpd3'), 10); if (s >= 0 && s < RP_SPEEDS.length) rp.spd = s; } catch (e) { /* pas de stockage */ }
let candleXh = null; // réticule (croix pointillée) façon TradingView : { id, x, y } en pixels du graphique
const XH_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], XH_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function candleXhTime(t) { // secondes UTC -> « Sat 07 Nov '26  16:39 » en UTC-10 (fuseau de l'utilisateur)
  const d = new Date((t - 36000) * 1000), p = (n) => String(n).padStart(2, '0');
  return `${XH_DAYS[d.getUTCDay()]} ${p(d.getUTCDate())} ${XH_MON[d.getUTCMonth()]} '${p(d.getUTCFullYear() % 100)}  ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}
function candleBarOpen(t, tf) { const d = new Date((t - 36000) * 1000), m = d.getUTCMinutes(); return t - (tf === '60' || tf === '240' ? m : m % +tf) * 60 - d.getUTCSeconds(); } // heure d'ouverture de la bougie (les données sont décalées de quelques minutes)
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
// « Deriv » en direct (charts-deriv.js) : en 1 / 5 min sur les symboles couverts, CHARTS lit ses données chez Deriv ; son dessin ne change pas
const candleDv = (id) => !!(window.CDV && window.CDV.active(id));
function candleHistBars(id) {
  if (candleHistTf === '0') return null;
  if (candleDv(id)) return window.CDV.bars(id);
  const h = candleHistData[id + '|' + candleHistTf];
  if (!rp.on && window.CDV && window.CDV.tail) { const t = window.CDV.tail(id, candleHistTf, h && h.bars.length ? h.bars : null); if (t && t.length) return t; } // 1h / 4h / 1D / 1W : dernières bougies en direct
  if (!h || !h.bars.length) return null;
  return rp.on && rp.id === id ? candleRpBars(h.bars, id) : h.bars;
}
const CANDLE_STATIC = new Set('EURUSD GBPUSD USDJPY AUDUSD USDCAD USDCHF NZDUSD XAUUSD BTCUSD ETHUSD EURJPY GBPJPY EURGBP EURAUD EURCAD EURCHF EURNZD GBPAUD GBPCAD GBPCHF GBPNZD AUDJPY CADJPY CHFJPY NZDJPY AUDCAD AUDCHF AUDNZD CADCHF NZDCAD NZDCHF US30 USTEC US500 DE40 UK100 JP225 XAGUSD XTIUSD XBRUSD SOLUSD XRPUSD'.split(' ').flatMap((p) => [p + '|1D', p + '|1W', p + '|60', p + '|240', p + '|5', p + '|1'])); // couples paire|timeframe servis par data/candles/<tf>/<paire>.json (workflow fetch-static-candles.yml)
// v304 : paires voisines en 1 / 5 min : seulement les 600 dernières barres (« .recent », < 10 Ko) pour un affichage immédiat au changement de paire ; l'historique complet se charge quand la paire est affichée
const candleHistPre = {};
function candleHistPreload(id) {
  const tf = candleHistTf, key = id + '|' + tf;
  if ((tf !== '1' && tf !== '5') || rp.on || !CANDLE_STATIC.has(key) || (candleHistData[key] && candleHistData[key].bars.length) || Date.now() - (candleHistPre[key] || 0) < 60000) return;
  candleHistPre[key] = Date.now();
  fetch(`https://raw.githubusercontent.com/ariinui-marche/ariinui-marche.github.io/candle-data/${tf}/${id}.recent.json`, { cache: 'no-store', signal: AbortSignal.timeout(15000) })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => { const h = candleHistData[key]; if (j && j.bars && j.bars.length && !(h && h.bars.length)) candleHistData[key] = { bars: j.bars, at: 0, busy: false, pre: true, upd: Date.parse(j.updated) || 0 }; })
    .catch(() => { /* chargé normalement à l'affichage */ });
}
function candleHistEnsure(id, tfx) { // charge (au plus toutes les 25 s) les bougies de la paire affichée, puis redessine EN PLACE
  if (!id || (candleHistTf === '0' && !tfx)) return;
  if (!tfx && window.CDV && window.CDV.holdIC(id)) return; // 1 / 5 min en direct Deriv : fichiers IC inutiles (repris en secours si Deriv ne répond pas)
  if (!tfx && (candlePlans || candleZones) && candleHistTf === '5') candleHistEnsure(id, '1'); // plans en 5 min : confirmation sur les barres 1 min
  if (!tfx && candleZones && candleHistTf === '60') candleHistEnsure(id, '5'); // boules de sweep en 1h
  const tf = tfx || candleHistTf, key = id + '|' + tf, h = candleHistData[key] || (candleHistData[key] = { bars: [], at: 0, busy: false });
  // v301 : 1h / 4h / 1D des AUTRES paires (BIAS, voisines) = fichier léger « .recent » (400 barres) ; la paire affichée (et le replay) = fichier complet
  const lightOk = (tf === '60' || tf === '240' || tf === '1D') && !rp.on && id !== candleCurId();
  if (h.light && !lightOk && !h.busy) h.at = 0; // la paire devient celle affichée : fichier complet tout de suite
  if (h.busy || Date.now() - h.at < (tf === '1' || tf === '5' ? 25000 : 300000)) return; // 1h / 4h / 1D : fichiers plus lourds, rechargés au plus toutes les 5 min
  h.busy = true;
  // 1 min / 5 min : après le 1er chargement complet (historique), on ne redemande que les bougies récentes (dernière = en formation)
  const since = (tf === '1' || tf === '5') && h.bars.length && !h.pre ? h.bars[h.bars.length - 1][0] : 0; // pre = barres gardées sur l'appareil : 1re lecture complète
  // Fichier statique (GitHub, 0 requête Vercel). 1D / 1W : data/candles du site ; 1m / 5m / 1h / 4h : branche candle-data.
  // 1m / 5m : après le 1er chargement on ne relit que le petit fichier « .recent.json » (dernières barres) ; s'il ne remonte pas jusqu'à notre dernière barre, on relit le fichier complet.
  const stBase = tf === '1D' || tf === '1W' ? `./data/candles/${tf}/` : `https://raw.githubusercontent.com/ariinui-marche/ariinui-marche.github.io/candle-data/${tf}/`;
  const stGet = (suffix) => fetch(`${stBase}${id}${suffix}.json`, { cache: 'no-store', signal: AbortSignal.timeout(20000) }).then((r) => (r.ok ? r.json() : null)).then((j) => (j && j.bars && j.bars.length ? j : null)).catch(() => null);
  const staticFirst = !CANDLE_STATIC.has(key) ? Promise.resolve(null)
    : since ? stGet('.recent').then((j) => (j && j.bars[0][0] <= since ? Object.assign({}, j, { bars: j.bars.filter((b) => b[0] >= since) }) : stGet('').then((f) => f && Object.assign(f, { full: true }))))
      : lightOk ? stGet('.recent').then((r) => (r ? Object.assign(r, { light: true }) : stGet('')))
        : (tf === '1' || tf === '5') ? stGet('.recent').then((r) => { // 1 / 5 min : les 600 dernières barres s'affichent tout de suite, l'historique complet (jusqu'à 1,2 Mo) suit
          if (r && (!h.bars.length || h.pre)) { h.bars = r.bars; h.pre = false; h.part = true; h.upd = Date.parse(r.updated) || 0; if (tf === candleHistTf && id === candleCurId() && !cg.mode) candleRedraw(id, candleViewOf(id)); }
          return stGet('').then((f) => f || r);
        })
          : stGet('');
  return staticFirst
    .then((sj) => sj) // plus de repli Vercel (économie du quota) : fichiers GitHub seulement
    .then((j) => {
      if (j && j.bars && j.bars.length) { h.bars = since && !j.full ? h.bars.filter((b) => b[0] < since).concat(j.bars) : (h.deep ? h.bars.filter((b) => b[0] < j.bars[0][0]) : []).concat(j.bars); h.upd = Date.parse(j.updated) || 0; h.light = !!j.light; h.pre = false; h.part = false; if (id === candleCurId()) candleFastSave(id); }
      if ((tf === candleHistTf || tf === '1D' || tf === '1W' || tf === '240' || tf === '60' || rp.on || (candleZones && tf === '5' && candleHistTf === '60') || ((candlePlans || candleZones) && tf === '1' && candleHistTf === '5')) && !(cg.mode)) candleRedraw(id, candleViewOf(id));
      if (!since && tf === '1' && id === 'XAUUSD' && candleHistOn && h.bars.length && !h.deep) candleDeepLoad(id, h); // historique profond MT5 1 min : XAUUSD 500 000 barres, à gauche des bougies récentes (direct Deriv inchangé)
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
    if (!candleHistOn) return; // éteint pendant le téléchargement
    const P = d.p, first = h.bars.length ? h.bars[0][0] : Infinity, out = [];
    let pt = 0, pc = 0;
    for (let i = 0; i < d.n; i++) {
      const t = i ? pt + d.t[i] * 60 : d.t[0], tc = t - 60, o = pc + d.o[i], c = o + d.c[i], hi = Math.max(o, c) + d.h[i], lo = Math.min(o, c) - d.l[i];
      if (tc < first) out.push([tc, o / P, hi / P, lo / P, c / P]);
      pt = t; pc = c;
    }
    if (out.length && h.bars.length) {
      const f2 = h.bars[0][0];
      h.cut = f2; // début des bougies récentes : on y revient quand « Historique » est éteint
      h.bars = (out[out.length - 1][0] < f2 ? out : out.filter((b) => b[0] < f2)).concat(h.bars);
      if (candleHistTf === '1' && !(cg.mode)) candleRedraw(id, candleViewOf(id));
    }
  } catch (e) { /* fichier indisponible : on garde les barres déjà chargées */ }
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
// Bandes Fibo colorées (zones 38-50 et 50-61) : état de chaque zone calculé sur les barres de la journée D0, bougie par bougie (calcul dans le navigateur, aucun appel serveur).
// Prix venu du haut, touche la zone puis ressort par le haut = bleu ; venu du bas, ressort par le bas = rouge ; zone traversée de part en part = gris. Couleur gardée jusqu'à la fin de la journée Fibo.
function candleFibBands(fl, dly, hist) {
  if (!fl || fl.length < 3 || !dly || !dly.length || !hist || !hist.length) return [];
  const t0 = dly[dly.length - 1][0], bars = hist.filter((b) => b[0] >= t0);
  if (!bars.length) return [];
  const out = [];
  for (const [va, vb] of [[fl[0].v, fl[1].v], [fl[1].v, fl[2].v]]) {
    const zl = Math.min(va, vb), zh = Math.max(va, vb);
    let origin = bars[0][1] > zh ? 'a' : bars[0][1] < zl ? 'b' : null, touched = false, col = null;
    for (const b of bars) {
      const h = b[2], l = b[3], c = b[4];
      if (origin === 'a') {
        if (l <= zh) touched = true;
        if (touched && c > zh) { col = 'up'; touched = false; } // revenu au-dessus : rebond haussier
        else if (c < zl) { col = 'x'; origin = 'b'; touched = false; } // sorti par le bas : zone traversée
      } else if (origin === 'b') {
        if (h >= zl) touched = true;
        if (touched && c < zl) { col = 'dn'; touched = false; } // revenu en dessous : rebond baissier
        else if (c > zh) { col = 'x'; origin = 'a'; touched = false; } // sorti par le haut : zone traversée
      } else { origin = c > zh ? 'a' : c < zl ? 'b' : null; } // la journée a commencé dans la zone : l'origine est le côté d'où le prix sort
    }
    if (col) out.push({ zl, zh, col });
  }
  return out;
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
let candleBiasT0 = 0;
function candleBiasPump() {
  // v301 : la paire affichée d'abord ; les fichiers BIAS des autres paires attendent qu'elle soit chargée (4 s au plus)
  const cur = candleCurId();
  if (!candleBiasT0) candleBiasT0 = Date.now();
  if (cur && Date.now() - candleBiasT0 < 4000 && [candleHistTf, '60', '240', '1D'].some((tf) => { if (tf === '0') return false; const h = candleHistData[cur + '|' + tf]; return !h || !h.bars.length; })) { clearTimeout(candleBiasPump.t); candleBiasPump.t = setTimeout(candleBiasPump, 300); return; }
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
  let dir = 0, tp = NaN, tb = 0, bp = NaN, bb = 0, upChk = false, dnChk = false, tDir = 0, sc = 0, live = null, prev = null, alive = [], all = [];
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
    const make = (bull, left, top, bot) => { prev = live; live = { bull, left, right: i, x1: left, top, bot, dead: false, born: i }; alive.push(live); all.push(live); };
    if (mssUp) { upChk = false; make(true, tb, tp, dir === -1 ? lower : dir === 1 ? bp : 0); }
    if (mssDn) { dnChk = false; make(false, bb, dir === 1 ? upper : dir === -1 ? tp : 0, bp); }
    if (prev) live.x1 = Math.max(live.dead ? 0 : live.left, prev.dead ? 0 : prev.right); // Clean-Up Level Overlap
    let broke = false;
    for (const z of alive) { // invalidation (Close) : sous le plus bas des Fibo actifs (hausse), au-dessus du plus haut (baisse)
      const r = z.top - z.bot, a = z.bull ? z.bot + r * 0.3 : z.top - r * 0.3, b = z.bull ? z.bot + r * 0.7 : z.top - r * 0.7;
      if (z.bull ? close < Math.min(a, b) : close > Math.max(a, b)) { z.dead = true; z.died = i; broke = true; }
    }
    if (broke) alive = alive.filter((z) => !z.dead);
  }
  return { zones: alive.slice(-100), dots, all: all.slice(-300) }; // all = toutes les zones (born / died = barre de création / d'invalidation), pour le tri des sweeps ; limite Pine : 500 lignes = 100 zones de 5 lignes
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
// Sweeps weekly / monthly : même règle que le daily (sweepMarks), semaines lundi-dimanche et mois en journées UTC+2 comme PWH/PWL et PMH/PML. Calcul sur tout l'historique 1h (aucun appel serveur).
// La période en cours est provisoire. Les 2 premières périodes du fichier sont écartées (la 1re est incomplète).
const candleWeekKey = (t) => Math.floor((Math.floor((t + 7200) / 86400) + 3) / 7), candleMonthKey = (t) => { const d = new Date((t + 7200) * 1000); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
const candlePerSweepCache = {};
function candlePeriodSweeps(id, bars) {
  if (!window.CDXP || !bars || bars.length < 100) return null;
  const lb = bars[bars.length - 1], k = bars.length + '|' + lb[0] + '|' + lb[2] + '|' + lb[3] + '|' + lb[4], c = candlePerSweepCache[id];
  if (c && c.bars === bars && c.k === k) return c.v;
  const run = (key) => { const k0 = key(bars[0][0]), f = bars.find((b) => key(b[0]) >= k0 + 2); return f ? window.CDXP.sweepMarks(bars, 0, f[0], key, false) : []; };
  const v = { w: run(candleWeekKey), m: run(candleMonthKey) };
  candlePerSweepCache[id] = { bars, k, v };
  return v;
}
// Boules du graphique daily : calculées sur les bougies daily elles-mêmes (grosse boule = le haut / bas de la veille est balayé ; W / M comme ailleurs). La barre daily ouvre vers 21h-23h UTC : +2 h de plus pour tomber sur sa journée.
const candleDailySweepCache = {};
function candleDailySweeps(id, bars) {
  if (!window.CDXP || !bars || bars.length < 60) return null;
  const lb = bars[bars.length - 1], k = bars.length + '|' + lb[0] + '|' + lb[2] + '|' + lb[3] + '|' + lb[4], c = candleDailySweepCache[id];
  if (c && c.bars === bars && c.k === k) return c.v;
  const run = (key) => { const k0 = key(bars[0][0]), f = bars.find((b) => key(b[0]) >= k0 + 2); return f ? window.CDXP.sweepMarks(bars, 0, f[0], key, false) : []; };
  const v = { d: window.CDXP.sweepMarks(bars, 0, bars[2][0], (t) => t, false), w: run((t) => candleWeekKey(t + 7200)), m: run((t) => candleMonthKey(t + 7200)) };
  candleDailySweepCache[id] = { bars, k, v };
  return v;
}
function candleDtfxGet(key, bars) {
  const a = bars[0], z = bars[bars.length - 1], p = bars[bars.length - 2] || z, k = bars.length + '|' + a[0] + '|' + p[2] + '|' + p[3] + '|' + p[4] + '|' + z[0] + '|' + z[2] + '|' + z[3] + '|' + z[4], c = candleDtfxCache[key];
  return c && c.k === k ? c.v : (candleDtfxCache[key] = { k, v: candleDtfxCalc(bars) }).v;
}
// ===== Bandes de Bollinger (copie de « Bollinger.txt », réglages par défaut) : SMA 20 de la clôture, 2 écarts-types, en 1h / 4h / D. Calcul dans le navigateur (aucun appel serveur). =====
const CANDLE_BB_LEN = 20, CANDLE_BB_MULT = 2, CANDLE_BB_TF = { 60: 1, 240: 1, '1D': 1 };
const candleBb = false; // bandes de Bollinger sur le graphique : bouton retiré de la roue le 2026-12-15 (dessin désactivé)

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
  if (candleXh && candleXh.id === id && candleXh.y > H) { // croix dans la bande RSI : ligne horizontale + valeur du RSI à cette hauteur
    const yy = Math.min(H + P - 4, Math.max(H + 4, candleXh.y)), val = (vlo + (1 - (yy - H - 4) / (P - 8)) * (vhi - vlo)).toFixed(2);
    s += `<line class="pc-xh-rsi" x1="0" x2="${xr}" y1="${f(yy)}" y2="${f(yy)}" stroke="#d1d4dc" stroke-opacity=".75" stroke-width="1" stroke-dasharray="4 4"/>`;
    if (AX) s += `<rect x="${xr + 1}" y="${f(yy - 8)}" width="${AX - 2}" height="16" rx="3" fill="#2a2e39"/><text class="pc-xh-rsival" x="${f(xr + AX / 2)}" y="${f(yy + 3.5)}" text-anchor="middle" style="fill:#fff;font-size:10px;font-weight:700;pointer-events:none">${val}</text>`;
  }
  return s;
}
// ===== Partie droite du graphique : jeux de bougies placés comme dans DTFX — 15m, 30m, 1h, 4h, journalier (de gauche à droite), les plus récentes à droite de chaque jeu, avec les bougies jaunes =====
// Nombre de bougies réglable par jeu (roue ⚙, 1 à 100 (pas de 5 au-delà de 20), 5 par défaut, mémorisé sur l'appareil). Données : fichiers GitHub UNIQUEMENT (aucun appel Vercel).
const CANDLE_SETS = [['5', '5m', 300], ['15', '15m', 900], ['30', '30m', 1800], ['60', '1h', 3600], ['240', '4h', 14400], ['1D', 'D', 86400]];
const CANDLE_SET_GAP = 2, CANDLE_SET_MAX = 100, CANDLE_SET_LS = 'candleSetCountV1';
const candleSetN = { 5: 5, 15: 5, 30: 5, 60: 5, 240: 5, '1D': 5 };
try { const j = JSON.parse(localStorage.getItem(CANDLE_SET_LS) || '{}'); for (const [k] of CANDLE_SETS) if (j[k] >= 1 && j[k] <= CANDLE_SET_MAX) candleSetN[k] = Math.round(j[k]); } catch (e) { /* pas de stockage : 5 par jeu */ }
// Jeux masqués (icône œil dans la roue ⚙), mémorisés sur l'appareil
const CANDLE_SET_OFF_LS = 'candleSetHiddenV1', candleSetOff = new Set();
try { for (const k of JSON.parse(localStorage.getItem(CANDLE_SET_OFF_LS) || '[]')) if (CANDLE_SETS.some((x) => x[0] === k)) candleSetOff.add(k); } catch (e) { /* pas de stockage : tout affiché */ }
const candleSetsOn = () => CANDLE_SETS.filter(([k]) => !candleSetOff.has(k));
const CANDLE_UNITS_MIN = 12; // plancher : la largeur des bougies de l'historique dépend de ce total, elle ne doit pas exploser quand on masque des jeux
const candleRightUnits = () => { const on = candleSetsOn(); return Math.max(CANDLE_UNITS_MIN, on.reduce((a, [k]) => a + candleSetN[k], 0) + CANDLE_SET_GAP * Math.max(0, on.length - 1) + 2); };
const candleDay5 = {}; // paire -> { bars, at, busy } : 5 min récentes, pour les bougies en formation et le jeu 30m
// v301 : affichage instantané : les dernières bougies de la paire affichée gardées sur l'appareil (500 par tf), remises au prochain chargement puis remplacées par les fichiers frais
const CANDLE_FAST_LS = 'candleFastV1';
function candleFastSave(id) {
  clearTimeout(candleFastSave.t);
  candleFastSave.t = setTimeout(() => {
    if (!id || rp.on) return;
    const d = {};
    for (const tf of new Set([candleHistTf, '60', '240', '1D'])) { const h = candleHistData[id + '|' + tf]; if (tf !== '0' && h && h.bars.length) d[tf] = h.bars.slice(-500); }
    const m = candleDay5[id];
    try { localStorage.setItem(CANDLE_FAST_LS, JSON.stringify({ id, at: Date.now(), d, m5: m && m.bars.length ? m.bars.slice(-300) : null })); } catch (e) { /* quota : sans cache */ }
  }, 3000);
}
try {
  const j = JSON.parse(localStorage.getItem(CANDLE_FAST_LS) || 'null');
  if (j && j.id && Date.now() - j.at < 3 * 86400000) {
    for (const tf of Object.keys(j.d || {})) if (!candleHistData[j.id + '|' + tf] && j.d[tf].length) candleHistData[j.id + '|' + tf] = { bars: j.d[tf], at: 0, busy: false, pre: true, light: tf === '60' || tf === '240' || tf === '1D' };
    if (j.m5 && j.m5.length) candleDay5[j.id] = { bars: j.m5, at: 0, busy: false };
  }
} catch (e) { /* pas de cache */ }
function candleDayEnsure(id) { // charge les 1h, 4h, 1D et les 5 min récentes de la paire
  if (!id) return;
  if (CANDLE_SMT_PAIR[id]) candleDayEnsure(CANDLE_SMT_PAIR[id]); // SMT
  candleHistEnsure(id, '60');
  candleHistEnsure(id, '240');
  candleHistEnsure(id, '1D'); // jeu journalier + PWH/PWL et PMH/PML (au plus toutes les 5 min)
  if (candleZones && candleHistTf === '60') candleHistEnsure(id, '5'); // boules de sweep en 1h : calculées sur les 5 min (fichier GitHub)
  if ((candleSetN['30'] > 90 && !candleSetOff.has('30')) || ['5', '15', '30'].some((k) => !candleSetOff.has(k))) candleHistEnsure(id, '5'); // jeu 30m long : les 600 bougies 5 min récentes ne suffisent pas ; marques des jeux 5m / 15m / 30m : série 5 min stable (candleSetBase5)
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
function candleTfBars(id, tf, sec, dly, rpCut, keep, noLive) { // noLive : fichiers seuls (argent pour le SMT : ne pas toucher au direct) // série [t,o,h,l,c] d'un jeu ; replay : seules les barres closes avant la position (jamais le futur)
  // jeux identiques sur tous les tf (1m / 5m compris) : historique IC + dernières bougies en direct, découpage IC
  const H =(k) => { const h = candleHistData[id + '|' + k], b = h && h.bars.length ? h.bars : null, t = !rpCut && !noLive && window.CDV && window.CDV.tail ? window.CDV.tail(id, k, b) : b; return t && t.length ? t : null; }; // dernières bougies en direct si possible
  const m = candleDay5[id], m5 = rpCut ? null : (!noLive && window.CDV && window.CDV.m5 && window.CDV.m5(id)) || (m && m.bars.length ? m.bars : null);
  let bars;
  if (tf === '5' || tf === '15' || tf === '30') {
    let src = rpCut ? H('5') || (m && m.bars) || [] : m5 || [], h1 = H('60'), off = h1 ? h1[h1.length - 1][0] % sec : 60;
    const f5 = !rpCut && tf === '30' && candleSetN[tf] > 90 ? candleHistData[id + '|5'] : null; // fichier complet avant les 5 min récentes
    if (f5 && f5.bars.length && src.length) { const t0 = src[0][0]; src = f5.bars.filter((b) => b[0] < t0).concat(src); }
    let part = src;
    if (rpCut) { let a = 0, b = src.length; while (a < b) { const x = (a + b) >> 1; if (src[x][0] < rpCut) a = x + 1; else b = x; } part = src.slice(Math.max(0, a - (Math.max(20, candleSetN[tf]) + 2) * (sec / 300)), a); }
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
    if (!rpCut) bars = bars.slice(-(keep || (candleSetN[tf] > 20 ? candleSetN[tf] + 60 : 80)));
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
// ===== Tri des boules / étoiles de sweep (2026-12-04, TEST sur XAUUSD seulement : CANDLE_SWF_IDS). Calcul dans le navigateur, aucun appel serveur. =====
// BASE pour toutes : l'extrême sort de la bande de Bollinger et la bougie, close, clôture DANS la bande. Puis la marque reste si, sur l'unité de temps de la bougie :
//  T (tendance, v311) : BIAS EMA 8/21 du timeframe au-dessus (30m->1h, 1h->H4, 4h->D1, D->W1) sur sa dernière bougie close ; ancien texte (v308) : sur la bougie d'avant
//     EMA 8 > EMA 21 + milieu de bande (SMA 20) qui monte sur 5 bougies -> seuls les bas balayés ; l'inverse -> seuls les hauts balayés ;
//  R (BB+RSI) : l'extrême sort de la bande et RSI 14 > 70 (haut) / < 30 (bas), même contre la tendance ;
//  M (v314) : même tendance que T, mèche qui passe de l'autre côté du milieu de bande (SMA 20 du même tf) et clôture revenue du côté de la tendance.
//  S (Samurai, v312) : l'extrême balayé est DANS une zone DTFX Samurai encore valide (n'importe quel sens) : affichée sans aucune autre condition.
const CANDLE_SWF_IDS = new Set(['XAUUSD']), CANDLE_SWF_SLOPE = 5, candleSwfCache = {}, candleSwfListCache = new WeakMap();
const candleSwfOn = (id) => CANDLE_SWF_IDS.has(id) || id === 'BTCUSD' || /^(AUD|CAD|CHF|EUR|GBP|JPY|NZD|USD){2}$/.test(id); // tri des boules / étoiles (lettres T/R/S/M, session, ⚠) : XAUUSD, BTCUSD et les 28 paires forex (2026-12-15) ; jaunes / rouges / flèche : XAUUSD seulement (candleXauOn)
const candleXauOn = (id) => CANDLE_SWF_IDS.has(id);
function candleEma(bars, len) { // ta.ema : amorcée sur la moyenne simple des « len » premières clôtures
  const n = bars.length, e = new Float64Array(n).fill(NaN), k = 2 / (len + 1);
  if (n < len) return e;
  let s = 0; for (let i = 0; i < len; i++) s += bars[i][4];
  e[len - 1] = s / len;
  for (let i = len; i < n; i++) e[i] = bars[i][4] * k + e[i - 1] * (1 - k);
  return e;
}
const candleSwfKey = (S) => { const a = S[0], z = S[S.length - 1]; return S.length + '|' + a[0] + '|' + z[0] + '|' + z[2] + '|' + z[3] + '|' + z[4]; };
function candleSwfInd(key, S) {
  const k = candleSwfKey(S), c = candleSwfCache[key];
  if (c && c.k === k) return c.v;
  const v = { e8: candleEma(S, 8), e21: candleEma(S, 21), rsi: candleRsiCalc(S).r, zones: candleDtfxCalc(S).zones }; // v313 : seulement les zones dessinées par le site (encore valides aujourd'hui, 100 dernières)
  candleSwfCache[key] = { k, v };
  return v;
}
function candleSwfSeries(id, tf, bars) { // série de calcul : fichier complet du tf + bougie en cours (5 min) ; 30 min : les barres du jeu
  if (tf === '60' || tf === '240' || tf === '1D') { const h = candleHistData[id + '|' + tf]; if (h && h.bars && h.bars.length >= 60) return candleDtfxLive(id, tf, h.bars); }
  return bars;
}
// v320 (XAUUSD, test) : bougies jaunes gardées seulement en 4h et D, et seulement dans le sens de la tendance (EMA 8/21 du même tf sur la bougie d'avant) ; mesure : 4h +0,16R, D +0,12R, le reste nul ou perdant
const candleYelEmaCache = new WeakMap();
// Calcul du lot (XAUUSD, BTCUSD, 28 paires forex) : somme risquée et objectif en R réglés dans la roue ⚙ ; entrée = clôture de la jaune, SL = celui de yellow-sl.js ; 1 lot = 100 onces d'or, 1 BTC ou 100 000 unités en forex ; lot arrondi à 0,01 vers le bas ; spread et commission non comptés
let candleRiskUsd = 0, candleTpR = 2;
try { candleRiskUsd = Math.max(0, +localStorage.getItem('candleRiskUsd') || 0); candleTpR = Math.min(10, Math.max(1, +localStorage.getItem('candleTpR') || 2)); } catch (e) { /* pas de stockage */ }
const candleLotDec = (id) => (/JPY$/.test(id) ? 3 : /^(XAU|BTC|ETH|SOL|XTI|XBR)/.test(id) || CANDLE_IDX_CCY[id] ? 2 : /^XAG/.test(id) ? 3 : 5);
const candleRates = {}; // cours de conversion vers le dollar (fichiers 1h de la branche candle-data, relus au plus une fois par heure)
function candleRate(pair) {
  const r = candleRates[pair] || (candleRates[pair] = { c: 0, at: 0 });
  if (Date.now() - r.at > 3600000) {
    r.at = Date.now();
    fetch(`https://raw.githubusercontent.com/ariinui-marche/ariinui-marche.github.io/candle-data/60/${pair}.recent.json`, { signal: AbortSignal.timeout(15000) })
      .then((x) => (x.ok ? x.json() : Promise.reject(new Error('HTTP ' + x.status))))
      .then((j) => { r.c = j.bars[j.bars.length - 1][4]; candleValRedraw(); })
      .catch(() => { r.at = Date.now() - 3570000; }); // nouvel essai dans 30 s
  }
  return r.c;
}
function candleLotValue(id, entry) { // dollars gagnés par lot pour 1 unité de prix ; 0 = taux pas encore chargé
  if (id === 'XAUUSD') return 100;
  if (id === 'BTCUSD') return 1;
  const q = id.slice(3);
  if (q === 'USD') return 100000;
  if (id.slice(0, 3) === 'USD') return 100000 / entry;
  if (/^(EUR|GBP|AUD|NZD)$/.test(q)) return 100000 * candleRate(q + 'USD');
  const c = candleRate('USD' + q);
  return c ? 100000 / c : 0;
}
function candleLotCalc(id, entry, sl) {
  const per = candleLotValue(id, entry), dist = Math.abs(entry - sl);
  if (!per) return null;
  const lot = Math.floor((candleRiskUsd / (dist * per)) * 100 + 1e-7) / 100;
  return { lot, per, loss: lot * per * dist };
}
// XAUUSD, BTCUSD et forex : aucun SL / lot / TP automatique. On touche une bougie jaune close d'un jeu (15m à D), bouton « Valider », et son plan se pose sur le 1 min
// (entrée = sa clôture, SL automatique, TP déplaçable) ; « × » pour le retirer ; effacé tout seul à la nouvelle journée (12h UTC-10).
const CANDLE_LIVE_TF = { 900: '15m', 1800: '30m', 3600: '1h', 14400: '4h', 86400: 'D' };
const candleValDay = () => Math.floor((Date.now() / 1000 - 79200) / 86400);
let candleTpHands = {}, candleTpGeo = null, candleVals = {}; // TP déplacés (paire|durée|heure -> prix) ; géométrie du dernier dessin ; une bougie validée par paire { t, sec, o, c, day, sl }
try {
  candleTpHands = JSON.parse(localStorage.getItem('candleTpHands') || '{}'); candleVals = JSON.parse(localStorage.getItem('candleVals') || '{}');
  const old = JSON.parse(localStorage.getItem('candleVal') || 'null'), tp = JSON.parse(localStorage.getItem('candleTpHand') || 'null'); // reprise du plan or d'avant v398
  if (old) candleVals.XAUUSD = old;
  if (tp) candleTpHands['XAUUSD|' + tp.key] = tp.price;
  localStorage.removeItem('candleVal'); localStorage.removeItem('candleTpHand');
  localStorage.setItem('candleVals', JSON.stringify(candleVals)); localStorage.setItem('candleTpHands', JSON.stringify(candleTpHands));
} catch (e) { /* pas de stockage */ }
function candleValSave(id, v) {
  if (v) candleVals[id] = v; else delete candleVals[id];
  try { localStorage.setItem('candleVals', JSON.stringify(candleVals)); } catch (e) { /* pas de stockage */ }
}
function candleValExpire() { // nouvelle journée : plans et TP effacés
  let changed = false;
  Object.keys(candleVals).forEach((id) => { if (candleVals[id].day !== candleValDay()) { candleValSave(id, null); changed = true; } });
  if (changed) { candleTpHands = {}; try { localStorage.removeItem('candleTpHands'); } catch (e) { /* pas de stockage */ } }
  return changed;
}
const candleValRedraw = () => { const id = candleCurId(); if (id && !cg.mode && !cg.pts.size) candleRedraw(id, candleViewOf(id)); };
function candleValSl(id, t, sec, bull, ready) { // SL de yellow-sl.js ; Deriv muet : 1 min IC déjà chargé
  const sl = window.YSL.get(id, t, sec, bull, ready), h = (candleHistData[id + '|1'] || {}).bars;
  return sl === undefined && h && window.YSL.covers(h, t, sec) ? window.YSL.pad(window.YSL.find(h, t, sec, bull), id, bull) : sl;
}
function candleYelHitSvg(id, cs, sets, xOf, step, y) { // zones à toucher sur les jaunes closes des jeux (dessinées par-dessus tout)
  return cs.map((x) => {
    if (!x.c || x.yl === null || x.yl === undefined) return '';
    const sec = sets[x.set].sec;
    if (!CANDLE_LIVE_TF[sec] || x.t + sec > Date.now() / 1000) return '';
    const w = Math.max(24, step * x.wd), h = Math.max(32, y(x.c[2]) - y(x.c[1]));
    return `<rect class="pc-yhit" data-id="${id}" data-t="${x.t}" data-sec="${sec}" data-o="${x.c[0]}" data-h="${x.c[1]}" data-l="${x.c[2]}" data-c="${x.c[3]}" x="${(xOf(x) - w / 2).toFixed(1)}" y="${((y(x.c[1]) + y(x.c[2]) - h) / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="#000" fill-opacity="0" pointer-events="all"/>`;
  }).join('');
}
// aller sur le graphique 1 min en cours, cadré sur le plan et les dernières heures
function candleGoPlan(id) {
  if (candleHistTf !== '1') {
    candleHistTf = '1';
    try { localStorage.setItem('candleHistTf', '1'); } catch (e) { /* pas de stockage */ }
    if (window.candleHistSync) window.candleHistSync();
    candleRender();
    candleHistEnsure(id);
  }
  let tries = 0;
  const frame = () => {
    candleViewSave(id, Object.assign({}, CANDLE_DEF)); // échelle de base, pour la mesurer
    candleRedraw(id, candleViewOf());
    const h = candleHistBars(id), g = candleTpGeo, pax = [...document.querySelectorAll(`.cd-chart[data-pair="${id}"] .pc-pax`)];
    if (!h || !h.length || !g || g.id !== id || pax.length < 2) { if (++tries < 25) setTimeout(frame, 400); return; } // 1 min ou SL pas encore là
    const { H } = candleDims(), { TOP, BOT } = CANDLE_G, plot = H - TOP - BOT;
    const pt = (e) => ({ v: +e.textContent, y: +e.getAttribute('y') - 4 }), a = pt(pax[0]), b = pt(pax[pax.length - 1]);
    const rng = ((b.v - a.v) / (a.y - b.y)) * plot, lo = a.v - (TOP + plot - a.y) * (rng / plot), cen = lo + rng / 2;
    const vis = h.slice(-185), hi = Math.max(g.entry, g.sl, g.tp, ...vis.map((x) => x[2])), low = Math.min(g.entry, g.sl, g.tp, ...vis.map((x) => x[3]));
    const want = (hi - low) / 0.68, mid = (hi + low) / 2;
    candleViewSave(id, { yz: rng / want, yp: (mid - cen) / rng, xz: 1.56, xp: 0.21 }); // dernière bougie au bord droit
    candleRedraw(id, candleViewOf());
  };
  setTimeout(frame, 50);
}
function candleLiveLotSvg(id, hist, xOfBar, x1, y, yMin, yMax) {
  candleTpGeo = null;
  const v = candleVals[id];
  if (!v || v.day !== candleValDay()) return '';
  const bull = v.c > v.o, name = CANDLE_LIVE_TF[v.sec], side = `<tspan font-weight="700" fill="${bull ? '#26a69a' : '#ef5350'}">${bull ? 'BUY' : 'SELL'}</tspan> · ${name}`;
  let sl = v.sl;
  if (sl === undefined) {
    sl = candleValSl(id, v.t, v.sec, bull, () => setTimeout(candleValRedraw, 300));
    if (sl !== undefined) candleValSave(id, Object.assign(v, { sl })); // figé : le plan ne bouge plus
  }
  const end = v.t + v.sec;
  let a = 0, b = hist.length; while (a < b) { const k = (a + b) >> 1; if (hist[k][0] < end) a = k + 1; else b = k; }
  const x0 = Math.max(0, Math.min(xOfBar(a - 1), x1 - 60)), clampY = (q) => Math.max(yMin, Math.min(yMax, q));
  const line = (p, col, dash) => `<line class="pc-live" x1="${x0.toFixed(1)}" x2="${x1.toFixed(1)}" y1="${y(p).toFixed(1)}" y2="${y(p).toFixed(1)}" stroke="${col}" stroke-width="1.1"${dash ? ' stroke-dasharray="4 3"' : ''}/>`;
  const txt = (yy, col, t) => `<text class="pc-live" x="${(x1 - 20).toFixed(1)}" y="${clampY(yy).toFixed(1)}" text-anchor="end" fill="${col}" stroke="#000" stroke-width="3" paint-order="stroke" style="font-size:10px">${t}</text>`;
  const entry = v.e !== undefined ? v.e : v.c, fmt = (q) => q.toFixed(candleLotDec(id)), cx = Math.max(12, x0), cyx = clampY(y(entry));
  const close = `<g class="pc-valx" style="cursor:pointer"><circle cx="${cx.toFixed(1)}" cy="${cyx.toFixed(1)}" r="16" fill="#000" fill-opacity="0" pointer-events="all"/><circle cx="${cx.toFixed(1)}" cy="${cyx.toFixed(1)}" r="8" fill="#14161a" stroke="#fff" stroke-width="1"/><text x="${cx.toFixed(1)}" y="${(cyx + 4).toFixed(1)}" text-anchor="middle" fill="#fff" style="font-size:12px">×</text></g>`;
  if (sl === null && v.slh === undefined && v.h !== undefined) candleValSave(id, Object.assign(v, { slh: window.YSL.pad(bull ? v.l : v.h, id, bull) }));
  if (v.slh !== undefined) sl = v.slh;
  if (sl === undefined || sl === null || sl === entry) return line(entry, '#ffffff', true) + txt(y(entry) - 4, '#b0b7c3', `${side} · ${sl === undefined ? 'SL…' : 'SL wait'}`) + close;
  const risk = entry - sl, key = id + '|' + v.sec + '|' + v.t;
  const tp = candleTpHands[key] !== undefined ? candleTpHands[key] : entry + risk * candleTpR;
  const r = (tp - entry) / risk, p = candleRiskUsd > 0 ? candleLotCalc(id, entry, sl) : null;
  const lotTxt = !(candleRiskUsd > 0) ? 'set Risk $' : !p ? 'lot…' : p.lot >= 0.01 ? `Lot ${p.lot.toFixed(2)} · -$${p.loss.toFixed(0)}` : 'lot &lt; 0.01';
  const gain = p && p.lot >= 0.01 ? ` · +$${(p.lot * p.per * Math.abs(tp - entry)).toFixed(0)}` : '';
  const up = risk > 0;
  candleTpGeo = { id, key, entry, sl, tp, bull, ye: y(entry), ys: y(sl), yt: y(tp), ref: hist.length ? hist[hist.length - 1][4] : 0, at: hist.length ? hist[hist.length - 1][0] : 0 };
  const knob = (yy, col) => `<g class="pc-tph" style="cursor:ns-resize;touch-action:none"><circle cx="${(x1 - 9).toFixed(1)}" cy="${clampY(yy).toFixed(1)}" r="18" fill="#000" fill-opacity="0" pointer-events="all"/><circle cx="${(x1 - 9).toFixed(1)}" cy="${clampY(yy).toFixed(1)}" r="7" fill="${col}" stroke="#fff" stroke-width="1.5"/></g>`;
  // envoi vers MT5 (mt5-send.js), en bas à gauche du graphique
  const send = (xx, type, label) => `<g class="pc-send" data-type="${type}" style="cursor:pointer"><rect x="${xx}" y="${(yMax - 34).toFixed(1)}" width="86" height="28" rx="6" fill="${bull ? '#00796b' : '#c62828'}" stroke="#fff"/><text x="${xx + 43}" y="${(yMax - 16).toFixed(1)}" text-anchor="middle" fill="#fff" style="font:700 11px sans-serif">${label}</text></g>`;
  const sendSvg = window.MT5SEND ? send(8, 'market', 'MT5 Marché') + send(100, 'pending', 'MT5 Attente') : '';
  return line(entry, '#ffffff') + line(sl, '#ff5252', true) + line(tp, '#26a69a', true) +
    txt(y(entry) - 4, '#ffffff', `${side} · ${lotTxt}`) + txt(y(sl) + (up ? 12 : -4), '#ff5252', `SL ${fmt(sl)}`) + txt(y(tp) + (up ? -4 : 12), '#26a69a', `TP ${fmt(tp)} · ${r.toFixed(1)}R${gain}`) +
    knob(y(entry), '#9e9e9e') + knob(y(sl), '#ff5252') + knob(y(tp), '#26a69a') + sendSvg + close;
}
{ // toucher une jaune (bouton « Valider ») ou le « × » ; un glissement ou un appui long restent des gestes du graphique
  let tap = null;
  function show(d) { // le plan est posé au toucher (2026-12-28) ; la même jaune retouchée garde les niveaux déjà ajustés
    const id = d.id, bull = d.c > d.o, old = candleVals[id];
    if (!old || old.t !== d.t || old.sec !== d.sec || old.day !== candleValDay()) {
      const sl = candleValSl(id, d.t, d.sec, bull, () => {});
      candleValSave(id, { t: d.t, sec: d.sec, o: d.o, h: d.h, l: d.l, c: d.c, day: candleValDay(), sl });
    }
    candleGoPlan(id);
  }
  document.addEventListener('pointerdown', (e) => {
    const t = e.target.closest ? e.target : null;
    if (!t) return;
    if (t.closest('.pc-valx')) { e.preventDefault(); e.stopPropagation(); candleValSave(candleCurId(), null); candleValRedraw(); return; }
    const snd = t.closest('.pc-send'), g = candleTpGeo;
    if (snd && g) {
      e.preventDefault(); e.stopPropagation();
      if (Date.now() / 1000 - g.at > 180) { alert('Prix du site trop ancien (marché fermé ou hors ligne) : envoi bloqué.'); return; }
      window.MT5SEND.ask(snd.dataset.type, { sym: g.id, dec: candleLotDec(g.id), bull: g.bull, entry: g.entry, sl: g.sl, tp: g.tp, ref: g.ref, risk: candleRiskUsd, exp: (candleValDay() + 1) * 86400 + 79200 });
      return;
    }
    const h = t.closest('.pc-yhit');
    tap = h ? { pid: e.pointerId, x: e.clientX, y: e.clientY, at: Date.now(), d: { id: h.dataset.id, t: +h.dataset.t, sec: +h.dataset.sec, o: +h.dataset.o, h: +h.dataset.h, l: +h.dataset.l, c: +h.dataset.c } } : null;
  }, true);
  document.addEventListener('pointerup', (e) => {
    const k = tap; tap = null;
    if (!k || e.pointerId !== k.pid || Math.hypot(e.clientX - k.x, e.clientY - k.y) > 10 || Date.now() - k.at > 500) return;
    setTimeout(() => show(k.d), 0); // après les gestes du graphique
  }, true);
  document.addEventListener('pointercancel', () => { tap = null; }, true);
}
setInterval(() => { if (candleValExpire()) candleValRedraw(); }, 60000);
candleValExpire();
{ // glisser l'entrée, le SL ou le TP : capté avant les gestes du graphique (déplacement, zoom, changement de paire)
  let drag = null;
  const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
  document.addEventListener('pointerdown', (e) => {
    const h = e.target.closest && e.target.closest('.pc-tph'), g = candleTpGeo;
    if (!h || !g) return;
    stop(e);
    const svg = h.ownerSVGElement, rect = svg.getBoundingClientRect(), k = svg.viewBox.baseVal.height / rect.height, py = (e.clientY - rect.top) * k;
    // poignées proches : on prend le niveau le plus près du doigt
    const level = [['tp', g.yt], ['sl', g.ys], ['e', g.ye]].sort((a, b) => Math.abs(a[1] - py) - Math.abs(b[1] - py))[0][0];
    candleTpHands[g.key] = g.tp; // le TP reste où il est quand on bouge l'entrée ou le SL
    drag = { pid: e.pointerId, g, level, top: rect.top, k };
  }, true);
  document.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    stop(e);
    const g = drag.g, v = candleVals[g.id], py = (e.clientY - drag.top) * drag.k;
    if (!v) return;
    const raw = g.entry + ((py - g.ye) / (g.ys - g.ye)) * (g.sl - g.entry), dec = candleLotDec(g.id);
    const gap = Math.abs(g.entry - g.sl) * 0.05 || Math.pow(10, -dec), up = g.bull ? 1 : -1;
    const above = (x, lim) => (up > 0 ? Math.max(x, lim) : Math.min(x, lim)); // au-delà de lim, côté gain
    const below = (x, lim) => (up > 0 ? Math.min(x, lim) : Math.max(x, lim));
    const cur = { e: v.e !== undefined ? v.e : v.c, sl: v.slh !== undefined ? v.slh : v.sl, tp: candleTpHands[g.key] };
    if (drag.level === 'tp') candleTpHands[g.key] = +above(raw, cur.e + up * gap).toFixed(dec);
    else if (drag.level === 'sl') v.slh = +below(raw, cur.e - up * gap).toFixed(dec);
    else v.e = +below(above(raw, cur.sl + up * gap), cur.tp - up * gap).toFixed(dec);
    candleRedraw(g.id, candleViewOf(g.id));
  }, true);
  const end = (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    stop(e);
    if (candleVals[drag.g.id]) candleValSave(drag.g.id, candleVals[drag.g.id]);
    drag = null;
    try { localStorage.setItem('candleTpHands', JSON.stringify(candleTpHands)); } catch (err) { /* pas de stockage */ }
  };
  document.addEventListener('pointerup', end, true);
  document.addEventListener('pointercancel', end, true);
  document.addEventListener('touchstart', (e) => { if (e.target.closest && e.target.closest('.pc-tph, .pc-send')) stop(e); }, { capture: true, passive: false });
}
// SL d'une bougie jaune (règle et lecture du 1 min dans yellow-sl.js) ; « wait » = pas de creux / sommet ou pas de FVG, ou paire sans 1 min
let candleYslTimer = 0;
function candleYelSlSvg(id, b, sec, x, hs, y) {
  const bull = b[4] > b[1];
  const sl = window.YSL.get(id, b[0], sec, bull, () => { if (candleYslTimer) return; candleYslTimer = setTimeout(() => { candleYslTimer = 0; if (id === candleCurId() && !cg.mode && !cg.pts.size) candleRedraw(id, candleViewOf(id)); }, 500); });
  if (sl === undefined) return '';
  if (sl === null) return `<text class="pc-ysl" x="${x.toFixed(1)}" y="${(bull ? y(b[3]) + 12 : y(b[2]) - 5).toFixed(1)}" text-anchor="middle" fill="#b0b7c3" style="font-size:9px">wait</text>`;
  const yy = y(sl).toFixed(1), x2 = x + Math.max(3 * hs, 14);
  return `<line class="pc-ysl" x1="${(x - hs / 2).toFixed(1)}" x2="${x2.toFixed(1)}" y1="${yy}" y2="${yy}" stroke="#ff5252" stroke-width="1.2" stroke-dasharray="3 2"/>` +
    `<text x="${x2.toFixed(1)}" y="${(y(sl) + (bull ? 10 : -3)).toFixed(1)}" text-anchor="middle" fill="#ff5252" style="font-size:9px">SL ${sl.toFixed(sl >= 1000 ? 2 : sl >= 10 ? 3 : 5)}</text>`;
}
function candleYelKeep(id, tf, series, i, lvl) {
  if (lvl === null || lvl === undefined || !candleXauOn(id)) return lvl;
  if (tf !== '240' && tf !== '1D') return null; // graphiques 30m / 1h : pas de jaunes (les jeux de bougies, eux, gardent toutes leurs jaunes)
  if (!series || i < 22 || i >= series.length) return null;
  let em = candleYelEmaCache.get(series);
  if (!em) { em = { e8: candleEma(series, 8), e21: candleEma(series, 21) }; candleYelEmaCache.set(series, em); }
  const c = series[i - 1][4], e8 = em.e8[i - 1], e21 = em.e21[i - 1];
  const bias = c >= e8 && c >= e21 ? 1 : c < e8 && c < e21 ? -1 : 0, dir = series[i][4] > series[i][1] ? 1 : -1;
  if (bias !== dir) return null;
  // v321 : sweep minimal : la mèche doit dépasser le niveau balayé d'au moins 0,05 ATR 14 (mesure 4 ans : les sweeps plus petits = 24 % de 2R, -0,29R par trade)
  let atr = 0; for (let q = i - 14; q < i; q++) atr += Math.max(series[q][2], series[q - 1][4]) - Math.min(series[q][3], series[q - 1][4]);
  atr /= 14;
  const depth = dir > 0 ? series[i - 1][3] - series[i][3] : series[i][2] - series[i - 1][2];
  if (!(atr > 0 && depth >= 0.05 * atr)) return null;
  // v323 : 4h : retirée si la tendance D (EMA 8/21 du dernier jour clôturé) est contraire (mesure 2023-2026 : ces jaunes = 25 % de 2R, -0,25R ; mieux chaque année sans elles)
  if (tf === '240' && candleSwfHtfBias(id, '240', series[i][0]) === -dir) return null;
  return lvl;
}
// v322 (XAUUSD 4h) : bougie ROUGE = celle qui touche le stop d'une bougie jaune gardée ET clôture au-delà (cassure façon BOS) -> idée de trade inverse à sa clôture
// (mesure 4 ans : 58 cas, 1R 67 %, 2R 47 %, +0,40R par trade ; l'ordre placé au prix du stop, lui, est perdant)
const CANDLE_REV = '#ff1744', candleRevCache = new WeakMap();
// v328 (4h ; XAUUSD seulement jusqu'à v331, tous les symboles dès v332) : bougie CRT (Candle Range Theory) VERTE = la bougie d'avant (C1) fixe le range ; cette bougie, close, balaie UN SEUL extrême de C1 (l'autre reste intact)
// et clôture de retour DANS le CORPS de C1, avec une couleur opposée à C1 (v329, schéma de l'utilisateur ; v328 = range seul). La jaune (règle validée) garde la priorité d'affichage ; la rouge aussi.
const CANDLE_CRT = '#00e676';
function candleCrtIs(id, tf, series, i, sec) { // sec = durée de la bougie (14400 en 4h) ; v333 : aussi utilisé par les jeux de bougies 30m/1h/4h/D
  if (i < 1 || !series[i]) return false; // v332 : tous les symboles (XAUUSD seulement en v328-v331)
  const c1 = series[i - 1], b = series[i];
  if (b[0] + (sec || 14400) > Date.now() / 1000) return false; // bougie encore en cours
  const up = b[2] > c1[2], dn = b[3] < c1[3];
  if (up === dn) return false; // aucun côté balayé, ou les deux
  if ((c1[4] > c1[1]) === (b[4] > b[1])) return false; // v329 (schéma de l'utilisateur) : C2 de couleur OPPOSÉE à C1
  const lo = Math.min(c1[1], c1[4]), hi = Math.max(c1[1], c1[4]);
  return b[4] >= lo && b[4] <= hi; // v329 : clôture dans le CORPS de C1 (donc aussi dans son range)
}
function candleRevSet(id, tf, series) {
  const out = new Map(); // v325 : heure de la bougie rouge -> { ty: heure de la jaune, S: son SL (bout de mèche) }
  if (tf !== '240' || !candleXauOn(id) || !series || series.length < 30) return out;
  const sig = series.length + ':' + series[series.length - 1][4] + ':' + candleSwfHtfSig(id, tf), c0 = candleRevCache.get(series);
  if (c0 && c0.sig === sig) return c0.set;
  const now = Date.now() / 1000;
  for (let i = 23; i < series.length - 1; i++) {
    const b = series[i];
    if (b[0] + 14400 > now) break;
    const lvl = candleYelKeep(id, tf, series, i, candleYellowLevel(series[i - 1], b, series[i - 2]));
    if (lvl === null || lvl === undefined) continue;
    const d = b[4] > b[1] ? 1 : -1, E = b[4], S = d > 0 ? b[3] : b[2], R = Math.abs(E - S);
    if (!(R > 0)) continue;
    for (let j = i + 1; j < Math.min(series.length, i + 101); j++) {
      const x = series[j];
      if (d > 0 ? x[3] <= S : x[2] >= S) { if (x[0] + 14400 <= now && (d > 0 ? x[4] < S : x[4] > S)) out.set(x[0], { ty: b[0], S }); break; }
      if ((d > 0 ? x[2] - E : E - x[3]) >= 2 * R) break; // objectif 2R atteint avant : pas de stop
    }
  }
  candleRevCache.set(series, { sig, set: out });
  return out;
}
const CANDLE_SWF_HTF = { '5': '60', '15': '60', '30': '60', '60': '240', '240': '1D', '1D': '1W' }, CANDLE_SWF_SEC = { '60': 3600, '240': 14400, '1D': 86400, '1W': 604800 }, candleSwfHtfCache = {};
const candleSwfHtfSig = (id, tf) => { const h = candleHistData[id + '|' + CANDLE_SWF_HTF[tf]]; return h && h.bars && h.bars.length ? h.bars.length + ':' + h.bars[h.bars.length - 1][4] : '0'; };
function candleSwfHtfBias(id, tf, tEnd) { // BIAS du site (clôture >= EMA 8 ET EMA 21 -> 1 ; sous les deux -> -1 ; sinon 0) sur la dernière bougie du tf au-dessus close à tEnd
  const htf = CANDLE_SWF_HTF[tf], h = htf && candleHistData[id + '|' + htf];
  if (!h || !h.bars || h.bars.length < 60) { if (htf) candleHistEnsure(id, htf); return 0; }
  const H = h.bars, hs = CANDLE_SWF_SEC[htf], k = id + '|' + htf, c = candleSwfHtfCache[k], key = candleSwfKey(H);
  const e = c && c.k === key ? c.e : (candleSwfHtfCache[k] = { k: key, e: { e8: candleEma(H, 8), e21: candleEma(H, 21) } }).e;
  let i = 0, q = H.length - 1; while (i < q) { const x = (i + q + 1) >> 1; if (H[x][0] + hs <= tEnd) i = x; else q = x - 1; }
  if (H[i][0] + hs > tEnd || i < 30) return 0;
  const cl = H[i][4];
  return cl >= e.e8[i] && cl >= e.e21[i] ? 1 : cl < e.e8[i] && cl < e.e21[i] ? -1 : 0;
}
// v315 : avertissement ⚠ sur T et M quand une annonce qui retourne souvent la tendance 4h (mesure 2023-2026, effet x1,5 à x3,5) tombe à moins de 8 h de la clôture de la bougie (avant ou après)
const CANDLE_SWF_RISK = { USD: /Interest Rate|Federal Funds Rate|FOMC (Statement|Press Conference|Economic Projections)|Fed Chair|Non Farm Payrolls|Non-Farm Employment Change|Unemployment Rate|Core PCE|Personal (Income|Spending)|Inflation Rate|CPI|PPI|ISM Manufacturing/i, JPY: /Interest Rate|BOJ Policy Rate/i };
function candleSwfRisk(id, tClose) {
  const ccys = chartsPairCcys(id);
  for (const e of candleEcoEv) { const re = CANDLE_SWF_RISK[e.country]; if (re && ccys.includes(e.country) && Math.abs(e._t - tClose) <= 8 * 3600 && re.test(e.title) && !/minutes/i.test(e.title)) return e.title; }
  return '';
}
// v317 : session de l'heure du sweep (UTC : Asie 22-07, Londres 07-12, Londres + New York 12-16, New York après-midi 16-22) ; aucune sur le D (heure du sweep inconnue)
const candleSwfSes = (t) => { const h = new Date(t * 1000).getUTCHours(); return h >= 22 || h < 7 ? 'AS' : h < 12 ? 'LDN' : h < 16 ? 'L/NY' : 'NY'; };
function candleSwfSesD(id, m) { // v318 : marque calculée sur le D : heure du sweep retrouvée sur les bougies 1h (1re heure de la journée qui atteint le haut / bas balayé)
  const h = candleHistData[id + '|60'], H = h && h.bars;
  if (!H || !H.length) return '';
  let a = 0, q = H.length; while (a < q) { const x = (a + q) >> 1; if (H[x][0] < m.t) a = x + 1; else q = x; } // 1re bougie 1h de la journée
  for (let i = a; i < H.length && H[i][0] < m.t + 86400; i++) if (H[i][0] >= m.t && (m.hi ? H[i][2] >= m.p : H[i][3] <= m.p)) return candleSwfSes(H[i][0]);
  return '';
}
function candleSwfNewsIn(id, t0, sec) { // v316 : annonce à fort impact (devises de la paire) pendant la bougie du sweep ou celle d'avant (mesure : sweeps plus fréquents mais moins fiables)
  const ccys = chartsPairCcys(id);
  for (const e of candleEcoEv) if (ccys.includes(e.country) && e._t >= t0 - sec && e._t < t0 + sec) return e.title;
  return '';
}
function candleSwfCheck(id, tf, sec, S, m) { // -> null (marque cachée) ou { why: 'T' | 'R' | 'S', sam: { lv, f } | null }
  if (!S || S.length < 30) return null;
  const v = candleSwfInd(id + '|' + tf, S);
  let a = 0, q = S.length - 1; while (a < q) { const x = (a + q + 1) >> 1; if (S[x][0] <= m.t) a = x; else q = x - 1; }
  if (S[a][0] > m.t || m.t >= S[a][0] + sec) return null; // trou dans la série
  const b = S[a];
  // v312 (demande utilisateur) : boule / étoile DANS une zone Samurai (entre son haut et son bas) = toujours affichée, sans autre condition ;
  // zone née avant la bougie et pas cassée avant ni par elle ; sens de la zone indifférent. Ligne 0,3 / 0,5 / 0,7 touchée par la mèche : dessinée sur le jeu.
  let inZone = false, sam = null;
  for (const z of v.zones) {
    if (!CANDLE_DTFX_TF[tf] || z.born >= a || (z.died !== undefined && z.died <= a)) continue;
    const r = z.top - z.bot, l3 = z.bull ? z.bot + r * 0.3 : z.top - r * 0.3, l7 = z.bull ? z.bot + r * 0.7 : z.top - r * 0.7;
    if (m.p > Math.max(l3, l7) || m.p < Math.min(l3, l7)) continue; // v313 : seulement la bande 0,3-0,7 (partie colorée de la zone)
    inZone = true;
    for (const f of [0.3, 0.5, 0.7]) {
      const lv = z.bull ? z.bot + r * f : z.top - r * f;
      if (b[3] <= lv && Math.max(b[2], m.hi ? m.p : -Infinity) >= lv && (m.hi ? m.p >= lv : m.p <= lv) && (!sam || (m.hi ? lv > sam.lv : lv < sam.lv))) sam = { lv, f };
    }
  }
  if (inZone) return { why: 'S', sam, risk: candleSwfNewsIn(id, b[0], sec) };
  const bb = candleBbAt(S, a);
  if (!bb) return null;
  const out = m.hi ? m.p > bb.u : m.p < bb.l;
  if (out && (m.hi ? v.rsi[a] > 70 : v.rsi[a] < 30)) return { why: 'R', sam: null, risk: candleSwfNewsIn(id, b[0], sec) }; // BB+RSI : comme le filtre validé le 2026-12-02 (hors bande + RSI), clôture libre
  if (b[0] + sec > Date.now() / 1000) return null; // T et M : bougie close seulement
  const hb = candleSwfHtfBias(id, tf, b[0] + sec), withTrend = m.hi ? hb === -1 : hb === 1; // v311 : tendance = EMA 8/21 du timeframe au-dessus (BIAS du site)
  if (!withTrend) return null;
  if (out && b[4] <= bb.u && b[4] >= bb.l) return { why: 'T', sam: null, risk: candleSwfRisk(id, b[0] + sec) || candleSwfNewsIn(id, b[0], sec) }; // BASE : mèche hors bande + clôture DANS la bande
  if (m.hi ? m.p > bb.m && b[4] < bb.m : m.p < bb.m && b[4] > bb.m) return { why: 'M', sam: null, risk: candleSwfRisk(id, b[0] + sec) || candleSwfNewsIn(id, b[0], sec) }; // v314 (demande utilisateur) : rejet du milieu de bande (SMA 20 du même tf) : mèche de l'autre côté, clôture revenue du côté de la tendance
  return null;
}
function candleSwfFilter(id, tf, sec, S, list) { // graphique de gauche : liste filtrée (mémorisée par liste et par série)
  if (!candleSwfOn(id) || !list) return list;
  if (!S || S.length < 30) return [];
  const k = id + '|' + tf + '|' + candleSwfKey(S) + '|' + candleSwfHtfSig(id, tf) + '|' + candleEcoEv.length + '|' + ((candleHistData[id + '|60'] || {}).bars || []).length, c = candleSwfListCache.get(list);
  if (c && c.k === k) return c.out;
  const out = []; for (const m of list) { const r = candleSwfCheck(id, tf, sec, S, m); if (r) out.push(Object.assign({}, m, { why: r.why, risk: r.risk || '', ses: tf === '1D' ? candleSwfSesD(id, m) : candleSwfSes(m.t) })); } // why : lettre T / R / S affichée à côté
  candleSwfListCache.set(list, { k, out });
  return out;
}
const CANDLE_SWF_TAG = { T: 'T', R: 'R', S: 'S', M: 'M' };
function candleSwfTag(m, x, yy) { // lettre de la raison (T tendance, R BB+RSI, S Samurai) à droite de la boule / étoile
  return m && m.why ? `<text class="pc-swtag" x="${(x + 8).toFixed(1)}" y="${(yy + 3.5).toFixed(1)}" style="fill:${m.hi ? '#FF8A80' : '#00E676'};font-size:9px;font-weight:700;pointer-events:none">${CANDLE_SWF_TAG[m.why]}${m.ses ? '<tspan style="fill:#9aa4b2;font-weight:600"> ' + m.ses + '</tspan>' : ''}${m.risk ? '<tspan style="fill:#FFB300"> ⚠</tspan>' : ''}</text>` : '';
}
function candleSwfLines(x, cs, x0, step, bw, cx, y) { // jeux : ligne Samurai touchée, du début du jeu à la bougie, libellé « S 0.5 »
  if (!x.sw || rp.on || !x.sw.some((m) => m.sam)) return '';
  const f0 = cs.find((q) => q.set === x.set), xa = x0 + step * f0.pos - step * 0.5;
  let s = '';
  for (const m of x.sw) if (m.sam) {
    const yy = y(m.sam.lv), col = m.sam.f === 0.5 ? '#FFFFFF' : '#FFFF00';
    s += `<line class="pc-sam" x1="${xa.toFixed(1)}" x2="${(cx + bw / 2).toFixed(1)}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" stroke="${col}" stroke-width="1" stroke-dasharray="4 3"/><text x="${(xa + 2).toFixed(1)}" y="${(yy + 10).toFixed(1)}" style="fill:${col};font-size:9px;font-weight:700;pointer-events:none">S ${m.sam.f}</text>`;
  }
  return s;
}
// Boules / étoiles de sweep des jeux de bougies : seules celles dont l'extrême balayé sort de la bande de Bollinger (SMA 20, 2 écarts-types) de la bougie du jeu qui le porte (sans condition de RSI). Calcul dans le navigateur, aucun appel serveur.
// Série 5 min STABLE pour les boules / étoiles des jeux 5m / 15m / 30m : la fenêtre glissante des 600 dernières bougies 5 min (≈ 2 jours) ne convient pas, car la règle de sweep
// exige 2 jours d'amorçage depuis la 1re barre : les marques ne duraient que ~2 h puis disparaissaient. Ici : fichier 5 min GitHub + 5 min récentes, début ancré sur une journée du courtier (6 jours), donc stable toute la journée.
function candleSetBase5(id) {
  const f = candleHistData[id + '|5'], fb = f && f.bars;
  if (!fb || fb.length < 2000 || !window.CDX) return null;
  const m = (window.CDV && window.CDV.m5 && window.CDV.m5(id)) || (candleDay5[id] && candleDay5[id].bars) || [], lastF = fb[fb.length - 1][0], d1 = window.CDX.brokerKeys.d1;
  let q = m.length; while (q > 0 && m[q - 1][0] >= lastF) q--; // 5 min récentes à partir de la dernière du fichier (elle a pu être écrite avant sa clôture)
  const all = fb.slice(-3000).filter((b) => q >= m.length || b[0] < m[q][0]).concat(m.slice(q)), dk = d1(all[all.length - 1][0]) - 6;
  let i0 = all.length - 1; while (i0 > 0 && d1(all[i0 - 1][0]) >= dk) i0--;
  return all.slice(i0);
}
const candleSetSwCache = {};
function candleSetSweeps(id, tf, sec, bars, dly, rpCut) {
  if (rpCut || !window.CDXP || !window.CDX || !bars || bars.length < 22) return null;
  const swf = candleSwfOn(id), S = swf ? candleSwfSeries(id, tf, bars) : null; // test : tri tendance / BB+RSI / Samurai
  const base = tf === '5' || tf === '15' || tf === '30' ? candleSetBase5(id) : null, bk = base ? base.length + ':' + base[0][0] + ':' + base[base.length - 1][0] + ':' + base[base.length - 1][4] : '';
  const lb = bars[bars.length - 1], k = bk + '|' + bars.length + '|' + candleSetN[tf] + '|' + lb[0] + '|' + lb[2] + '|' + lb[3] + '|' + lb[4] + (S ? '|' + candleSwfKey(S) + '|' + candleSwfHtfSig(id, tf) + '|' + candleEcoEv.length + '|' + ((candleHistData[id + '|60'] || {}).bars || []).length : ''), ck = id + '|' + tf, c = candleSetSwCache[ck];
  if (c && c.k === k) return c.by;
  const K = window.CDX.brokerKeys; // même découpage sur tous les tf
  const SM = window.CDXP.sweepMarks, sm = (b, key) => SM(b, 0, b[0][0] + 2 * 86400, key, false);
  const per = (b, key) => { const k0 = key(b[0][0]), f = b.find((x) => key(x[0]) >= k0 + 2); return f ? SM(b, 0, f[0], key, false) : []; };
  const src = base || (tf === '240' ? candleTfBars(id, '60', 3600, dly, 0, candleSetN['240'] > 20 ? candleSetN['240'] * 4 + 60 : 80) || bars : bars), marks = [];
  const add = (list, kind) => { for (const m of list || []) marks.push({ t: m.t, p: m.p, hi: m.hi, kind }); };
  try {
    if (tf === '1D') { add(SM(bars, 0, bars[2][0], (t) => t, false), 'D'); add(per(bars, (t) => candleWeekKey(t + 7200)), 'W'); add(per(bars, (t) => candleMonthKey(t + 7200)), 'M'); }
    else { add(sm(src, K.d1), 'D'); add(sm(src, K.h4), '4H'); if (tf === '60' || tf === '240') { add(per(src, candleWeekKey), 'W'); add(per(src, candleMonthKey), 'M'); } }
  } catch (e) { return null; }
  const by = {}, wT = bars[Math.max(0, bars.length - (candleSetN[tf] || 5))][0]; // seules les bougies affichées du jeu portent des marques : les marques plus anciennes ne sont ni vérifiées ni gardées (même résultat, calcul bien plus court)
  for (const m of marks) {
    if (m.t < wT) continue;
    let a = 0, b = bars.length - 1; while (a < b) { const q = (a + b + 1) >> 1; if (bars[q][0] <= m.t) a = q; else b = q - 1; }
    if (m.t >= bars[a][0] + sec) continue; // trou dans les barres du jeu
    if (tf === '5' || tf === '15' || tf === '30') { (by[bars[a][0]] || (by[bars[a][0]] = [])).push(m); continue; } // jeux 5m / 15m / 30m : les mêmes boules (D) et étoiles (4H) que le graphique 1m / 5m, sans filtre de bande ni tri (demande 2026-12-15)
    if (swf) { const r = candleSwfCheck(id, tf, sec, S, m); if (r) (by[bars[a][0]] || (by[bars[a][0]] = [])).push(Object.assign({}, m, { sam: r.sam, why: r.why, risk: r.risk || '', ses: tf === '1D' ? candleSwfSesD(id, m) : candleSwfSes(m.t) })); continue; }
    const bb = candleBbAt(bars, a);
    if (bb && (m.hi ? m.p > bb.u : m.p < bb.l)) (by[bars[a][0]] || (by[bars[a][0]] = [])).push(m);
  }
  candleSetSwCache[ck] = { k, by };
  return by;
}
// FVG des jeux (bouton Zones) : 3 bougies du jeu, la 3e close. Rectangle dès la formation ; mitigé (une mèche suivante entre dans la zone) = ligne 50 % pointillée en plus ;
// cassé (une bougie suivante close au-delà de toute la zone) = effacé. Couleur = session (hors session gris), 30 %. i = 1re des 3 bougies.
// session du FVG = heure de la bougie du milieu ; 4h et D (h1 fourni) : heure de la bougie 1h de cette période qui a le plus traversé la zone.
function candleFvgSess(t, sec, lo, hi, h1) {
  if (sec >= 14400) {
    const from = sec >= 86400 ? Math.floor((t + 7200) / 86400) * 86400 - 7200 : t;
    let a = 0, b = h1 ? h1.length : 0, best = 0;
    while (a < b) { const m = (a + b) >> 1; if (h1[m][0] < from) a = m + 1; else b = m; }
    t = null;
    for (let i = a; h1 && i < h1.length && h1[i][0] < from + sec; i++) { const o = Math.min(h1[i][2], hi) - Math.max(h1[i][3], lo); if (o > best) { best = o; t = h1[i][0]; } }
    if (t === null) return 0; // pas de bougies 1h pour cette période
  }
  const hr = Math.floor((((t - 36000) % 86400) + 86400) % 86400 / 3600), ses = CANDLE_PIV.find(([, x, z]) => (x < z ? hr >= x && hr < z : hr >= x || hr < z));
  return ses ? ses[0] : 0;
}
function candleSetFvg(items, sec, rpCut, h1) {
  const now = Date.now() / 1000, done = (x) => !!rpCut || x.t + sec <= now, out = [];
  for (let k = 2; k < items.length; k++) {
    const a = items[k - 2], b = items[k];
    if (!a || !b || !done(b)) continue;
    const up = b.c[2] > a.c[1];
    if (!up && !(b.c[1] < a.c[2])) continue;
    const lo = up ? a.c[1] : b.c[1], hi = up ? b.c[2] : a.c[2];
    let mit = false, dead = false;
    for (let j = k + 1; j < items.length && !dead; j++) {
      const x = items[j];
      if (up ? x.c[2] < hi : x.c[1] > lo) mit = true;
      if (done(x) && (up ? x.c[3] < lo : x.c[3] > hi)) dead = true;
    }
    if (!dead) out.push({ i: k - 2, up, lo, hi, mit, sid: candleFvgSess(items[k - 1].t, sec, lo, hi, h1) });
  }
  return out;
}
// SMT or / argent (jeux de XAUUSD) : la bougie jaune de l'or a pris le haut (ou le bas) de la précédente, la bougie XAGUSD de la même heure n'a PAS pris le sien.
// Seulement sur les bougies closes et couvertes par les données argent (fichiers GitHub, 0 Vercel) ; pas en replay.
const CANDLE_SMT_PAIR = { XAUUSD: 'XAGUSD' };
function candleSmtOf(tf, sec, dly, rpCut, other) {
  if (!other || rpCut) return null;
  const bars = candleTfBars(other, tf, sec, (candleDaily || {})[other], 0, 0, true), m = candleDay5[other];
  if (!bars || bars.length < 2 || !m || !m.bars.length) return null;
  const until = m.bars[m.bars.length - 1][0] + 300, key = tf === '1D' ? (t) => Math.floor((t + 7200) / 86400) : (t) => Math.floor((t + sec / 2) / sec);
  const at = new Map(bars.map((b, i) => [key(b[0]), i]));
  return (b, bear) => { // bear : l'or a balayé le haut
    const i = at.get(key(b[0]));
    if (i === undefined || i < 1 || b[0] + sec > until) return false;
    return bear ? !(bars[i][2] > bars[i - 1][2]) : !(bars[i][3] < bars[i - 1][3]);
  };
}
function candleSetsOf(id, dly, rpCut) { // [{ tf, name, items: [null | { t, c: [o,h,l,c], yl: niveau balayé ou null }] }]
  const now = Date.now() / 1000;
  // v321 : jeux de bougies = toutes les jaunes (règle d'origine) ; le filtre XAUUSD (tendance + sweep minimal) ne vaut que pour les graphiques 4h / D
  const pivAll = candleSetsOn().some(([tf]) => tf === '5' || tf === '15' || tf === '30') ? candleSetPivots(id, dly, rpCut) : null;
  return candleSetsOn().map(([tf, name, sec]) => {
    const n = candleSetN[tf], bars = id ? candleTfBars(id, tf, sec, dly, rpCut) : [], items = [], swBy = id && candleZones ? candleSetSweeps(id, tf, sec, bars, dly, rpCut) : null;
    const smt = candleSmtOf(tf, sec, dly, rpCut, CANDLE_SMT_PAIR[id]);
    const rvSet = id && tf === '240' && !rpCut ? candleRevSet(id, tf, candleSwfSeries(id, tf, bars)) : null;
    for (let j = 0; j < n; j++) {
      const i = bars.length - n + j, b = i >= 0 ? bars[i] : null;
      const yl = b && (rpCut || b[0] + sec <= now) ? candleYellowLevel(bars[i - 1], b, bars[i - 2]) : null;
      items.push(b ? { t: b[0], c: [b[1], b[2], b[3], b[4]], yl, smt: !!(smt && yl !== null && smt(b, b[4] < b[1])), sw: swBy && swBy[b[0]] || null, rv: !!(rvSet && rvSet.has(b[0])), crt: i >= 1 && (rpCut || b[0] + sec <= now) && candleCrtIs(id, tf, bars, i, sec) } : null);
    }
    return { tf, name, items, sec, piv: pivAll && (tf === '5' || tf === '15' || tf === '30') ? pivAll : null, fvg: candleZones ? candleSetFvg(items, sec, rpCut, id && sec >= 14400 ? candleTfBars(id, '60', 3600, dly, rpCut, 4000) : null) : [] };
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
      let dnUp = 0;
      if (x && st.tf !== '1D' && ((x.sw && x.sw.length) || (x.yl !== null && x.yl !== undefined))) { // bougie de sweep (jaune) ou portant une boule / étoile : son heure (UTC-10) en libellé : 22h30 en 30 min, 03h en 1h, 04h en 4h
        const d = new Date((x.t - 36000) * 1000), hh = String(d.getUTCHours()).padStart(2, '0');
        const step = st.tf === '5' ? 5 : st.tf === '15' ? 15 : st.tf === '30' ? 30 : 0;
        dn = step ? hh + 'h' + String(Math.floor(d.getUTCMinutes() / step) * step).padStart(2, '0') : hh + 'h';
        if (x.sw && x.sw.length) dnUp = x.sw.some((m) => m.hi) ? (x.sw.some((m) => m.hi && (m.kind === 'W' || m.kind === 'M')) ? 24 : 11) : 0; // au-dessus de la boule / étoile posée sur le haut
      }
      out.push({ set: g, first: j === 0, dn, dnUp, pos: cur + 0.5, wd: 1, c: x && x.c, yl: x ? x.yl : null, sw: x ? x.sw : null, rv: !!(x && x.rv), crt: !!(x && x.crt), smt: !!(x && x.smt), t: x ? x.t : null, tf: st.tf });
      cur += 1;
    });
    cur += CANDLE_SET_GAP;
  });
  return out;
}
const candleScaleDay = (day, cs) => Object.assign({}, day, { c: Object.assign({}, day && day.c, Object.fromEntries(cs.map((x, k) => ['s' + k, x.c]).filter((e) => e[1]))) }); // l'échelle de prix contient toutes les bougies affichées
// v305 : pas de saut de cadrage : une paire n'est dessinée qu'une fois ses données de cadrage là (bougies de gauche + jeux 30m / 1h / 4h / D), 1,5 s d'attente au plus
const candleFrameWait = {};
function candleFrameReady(id) {
  if (!id || rp.on) return true;
  const has = (k) => { const h = candleHistData[id + '|' + k]; return !!(h && h.bars.length); };
  const on = new Set(candleSetsOn().map(([k]) => k));
  const ok = (candleHistTf === '0' || !!candleHistBars(id)) && (!on.has('60') || has('60')) && (!on.has('240') || has('240')) && (!on.has('1D') || has('1D'))
    && (!(on.has('5') || on.has('15') || on.has('30')) || !!((candleDay5[id] && candleDay5[id].bars.length) || (window.CDV && window.CDV.m5 && window.CDV.m5(id))));
  const k = id + '|' + candleHistTf;
  if (ok) { delete candleFrameWait[k]; return true; }
  if (id !== candleCurId()) { delete candleFrameWait[k]; return false; } // paire pas à l'écran : dessinée quand elle le devient (attente comptée à partir de là)
  const t = candleFrameWait[k] || (candleFrameWait[k] = Date.now());
  if (Date.now() - t >= 1500) return true; // données en retard : on dessine quand même
  clearTimeout(candleFrameReady['t' + id]);
  candleFrameReady['t' + id] = setTimeout(() => { if (!cg.mode && !cg.pts.size) candleRedraw(id, candleViewOf(id)); }, 200);
  return false;
}
// Pivots de session (repris de « ICT Killzone Pivots » d'Arii SNIPER) : haut et bas de chaque session (heures UTC-10), prolongés jusqu'à la première bougie qui les dépasse ;
// nombre de jours de trading réglable (jour = depuis 12 h UTC-10, seuls comptent les jours qui ont une session). Calcul sur les bougies affichées, aucun appel serveur.
const CANDLE_PIV = [[1, 14, 17, '#2962ff'], [2, 22, 2, '#f23645'], [3, 2, 3, '#089981'], [4, 3, 7, '#ffeb3b']]; // Asia, London, NY AM, NY Lunch
function candlePivots(hist, nd = candlePivDays) { // nd = nombre de jours de trading (jeux de bougies : 2 = veille + jour en cours)
  const n = hist.length;
  if (!n) return [];
  const cut = hist[n - 1][0] - (nd * 2 + 4) * 86400; // fenêtre large : week-ends et jours fériés compris
  let a = 0, b = n;
  while (a < b) { const m = (a + b) >> 1; if (hist[m][0] < cut) a = m + 1; else b = m; }
  const out = [];
  let open = [], cur = null, prevSid = 0, prevT = 0;
  for (let i = a; i < n; i++) {
    const [t, , h, l] = hist[i], hr = Math.floor((((t - 36000) % 86400) + 86400) % 86400 / 3600);
    const ses = CANDLE_PIV.find(([, x, z]) => (x < z ? hr >= x && hr < z : hr >= x || hr < z)), sid = ses ? ses[0] : 0;
    for (const p of open) if (p.end === null && (p.hi ? h > p.p : l < p.p)) p.end = i;
    open = open.filter((p) => p.end === null);
    if (sid && (sid !== prevSid || t - prevT > 14400)) {
      if (cur) open.push(...cur);
      const d = Math.floor((t - 36000 - 43200) / 86400); // journée de trading de la session
      cur = [{ hi: true, p: h, i, d, col: ses[3], end: null }, { hi: false, p: l, i, d, col: ses[3], end: null }];
      out.push(...cur);
    } else if (sid) { // session en cours : les niveaux suivent le plus haut / le plus bas
      if (h > cur[0].p) { cur[0].p = h; cur[0].i = i; }
      if (l < cur[1].p) { cur[1].p = l; cur[1].i = i; }
    } else if (cur) { // première bougie après la session : ses niveaux peuvent déjà être dépassés
      for (const p of cur) if (p.hi ? h > p.p : l < p.p) p.end = i;
      open.push(...cur.filter((p) => p.end === null));
      cur = null;
    }
    prevSid = sid; prevT = t;
  }
  const first = [...new Set(out.map((p) => p.d))].slice(-nd)[0];
  return out.filter((p) => p.d >= first).map((p) => Object.assign(p, { t: hist[p.i][0], te: p.end === null ? null : hist[p.end][0] })); // t / te = heures (formation / dépassement) pour les jeux de bougies
}
// Lignes de session des jeux 5m / 15m / 30m (2026-12-17) : mêmes hauts / bas de session que le graphique (candlePivots), limités à la veille + au jour en cours, calculés sur la série 5 min stable.
function candleSetPivots(id, dly, rpCut) {
  if (!candlePivOn || rpCut || !id) return null;
  const b5 = candleSetBase5(id) || candleTfBars(id, '5', 300, dly, rpCut);
  return b5 && b5.length > 50 ? candlePivots(b5, 2) : null;
}
let candleMaskN = 0;
function candleSvg(day, dly, view, id) {
  const rpx = candleRpPoh(id); // replay : POH / daily calculés à la position du replay
  if (!rpx && !candleFrameReady(id)) return '';
  if (rpx) { day = rpx.day; dly = rpx.dly; }
  const dv = !rpx && candleDv(id);
  const dvx = !rpx && !!(window.CDV && window.CDV.covers(id)) && (candleHistTf === '1' || candleHistTf === '5'); // v301 : symboles du direct en 1 / 5 min = plans CDX SW du module direct (sur bougies IC + direct)
  if (dv) { day = Object.assign({}, day, { c: {} }); dly = window.CDV.daily(id).slice(-4); }
  const sets = candleSetsOf(id, dv ? (candleDaily || {})[id] : dly, rpx ? rp.t + (+candleHistTf || 1) * 60 : 0);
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
  const m5l = !RP && !dv && candleDay5[id] && candleDay5[id].bars.length ? candleDay5[id].bars[candleDay5[id].bars.length - 1] : null, d0l = (dly || [])[(dly || []).length - 1];
  const live = m5l && (!d0l || m5l[0] >= d0l[0]) ? m5l : d0l;
  const last = RP ? { c: [hl[1], hl[2], hl[3], hl[4]] } : [...cs].reverse().find((x) => x.c) || (live ? { c: live.slice(1, 5) } : null);
  if (!last) return '';
  const lastC = last.c[3], lastCol = last.c[3] >= last.c[0] ? '#089981' : '#f23645'; // ligne du dernier prix : verte si haussière, rouge si baissière
  const fvgBox = []; // rectangles des FVG des jeux : la couleur du FVG prime sur les bandes Fibo (2026-12-15)
  const fvgSvg = sets.map((st, g) => { // derrière les bougies, limité au jeu
    const own = cs.filter((x) => x.set === g);
    return (st.fvg || []).map((z) => {
      const x1 = LEFT + xOff + step * own[z.i].pos, x2 = LEFT + xOff + step * (own[own.length - 1].pos + 0.37), col = CANDLE_PLAN_SESS[z.sid], yy = y((z.lo + z.hi) / 2).toFixed(1);
      fvgBox.push(`<rect x="${x1.toFixed(1)}" y="${y(z.hi).toFixed(1)}" width="${(x2 - x1).toFixed(1)}" height="${Math.max(1, y(z.lo) - y(z.hi)).toFixed(1)}" fill="#000"/>`);
      return `<rect class="pc-setfvg" x="${x1.toFixed(1)}" y="${y(z.hi).toFixed(1)}" width="${(x2 - x1).toFixed(1)}" height="${Math.max(1, y(z.lo) - y(z.hi)).toFixed(1)}" fill="${col}" fill-opacity="0.3"/>` +
        (z.mit ? `<line class="pc-setfvg50" x1="${x1.toFixed(1)}" x2="${x2.toFixed(1)}" y1="${yy}" y2="${yy}" stroke="#ffffff" stroke-opacity="1" stroke-width="1" stroke-dasharray="3 3"/>` : '');
    }).join('') + (st.piv ? st.piv.map((q) => { // lignes de session : de la bougie du jeu qui contient la formation (ou 1re bougie) jusqu'à celle qui contient le dépassement (ou dernière)
      const t0 = own.findIndex((x) => x.t !== undefined && x.t !== null && q.t < x.t + st.sec), valid = own.filter((x) => x.c);
      if (!valid.length) return '';
      const f = Math.max(0, t0 < 0 ? own.length : t0);
      if (f >= own.length) return '';
      const e = q.te === null ? own.length - 1 : own.findIndex((x) => x.t !== undefined && x.t !== null && q.te < x.t + st.sec);
      if (q.te !== null && (e < 0 || e < f)) return '';
      const yy = y(q.p);
      if (yy < TOP || yy > H) return '';
      const xa = LEFT + xOff + step * (own[f].pos - 0.37), xb = LEFT + xOff + step * (own[e < 0 ? own.length - 1 : e].pos + 0.37);
      return `<line class="pc-setpiv" x1="${xa.toFixed(1)}" x2="${xb.toFixed(1)}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" stroke="${q.col}" stroke-width="1"/>`;
    }).join('') : '');
  }).join('');
  const slLast = new Map(); // SL des jeux : seulement la dernière bougie jaune de chaque jeu (2026-12-18)
  cs.forEach((x, i) => { if (x.c && x.yl !== null && x.yl !== undefined) slLast.set(x.set, i); });
  let slSets = '';
  if (id && !RP && window.YSL && !candleSwfOn(id)) slLast.forEach((i) => { const x = cs[i]; slSets += candleYelSlSvg(id, [x.t, x.c[0], x.c[1], x.c[2], x.c[3]], sets[x.set].sec, LEFT + xOff + step * x.pos, Math.min(step * x.wd * 0.74, 120), y); });
  const body = fvgSvg + cs.map((x, i) => {
    const cx = LEFT + xOff + step * x.pos, bw = Math.min(step * x.wd * 0.74, 120);
    if (!x.c) return '';
    const [o, h, l, c] = x.c;
    let col = c >= o ? CANDLE_UP : CANDLE_DN;
    const yel = x.yl !== null && x.yl !== undefined;
    if (yel) col = CANDLE_YEL;
    const crtS = x.crt && !yel && !x.rv; // v333 : CRT vert dans les jeux (la jaune et la rouge gardent la priorité)
    if (crtS) col = CANDLE_CRT;
    if (x.rv) col = CANDLE_REV;
    const top = y(Math.max(o, c)), ht = Math.max(1, Math.abs(y(o) - y(c)));
    const vis = h >= lo && l <= hi; // la bougie touche la zone affichée
    const nbLbl = [cs[i - 1], cs[i + 1]].some((n) => n && n.dn && n.c && Math.abs(n.pos - x.pos) < 1.5); // voisine immédiate aussi étiquetée : chaque libellé tient dans UNE case (sinon « 16h » et « 17h » se chevauchent)
    const lf = Math.min(44, 11 * step / stepB, 0.95 * step * (x.tf !== '1D' && !nbLbl ? 2 : 1) / (0.62 * Math.max(2, String(x.dn).length))); // libellé jamais plus large que sa place
    return (vis && lf >= 3.5 && x.dn ? `<text x="${cx.toFixed(1)}" y="${Math.min(H - 6 * lf / 11, Math.max(1.3 * lf, y(h) - 0.55 * lf - (x.dnUp || 0))).toFixed(1)}" text-anchor="middle" class="pc-lbl" style="fill:${col};font-size:${lf.toFixed(1)}px">${x.dn}</text>` : '') +
      `<line x1="${cx.toFixed(1)}" x2="${cx.toFixed(1)}" y1="${y(h).toFixed(1)}" y2="${y(l).toFixed(1)}" stroke="${col}" stroke-width="0.9"/>` +
      (yel && x.smt && vis ? `<text class="pc-smt" x="${cx.toFixed(1)}" y="${Math.min(H - 4, y(l) + (x.sw && x.sw.some((m) => !m.hi) ? 24 : 11)).toFixed(1)}" text-anchor="middle" style="fill:#ffffff;font-size:${Math.max(5, Math.min(9, step * 0.55)).toFixed(1)}px;font-weight:700;pointer-events:none">SMT</text>` : '') +
      (yel && !x.first ? `<line class="pc-yline" x1="${(cx - step).toFixed(1)}" x2="${(cx + bw / 2).toFixed(1)}" y1="${y(x.yl).toFixed(1)}" y2="${y(x.yl).toFixed(1)}" stroke="${CANDLE_YEL_LINE}" stroke-width="1.4"/>` : '') +
      candleSwfLines(x, cs, LEFT + xOff, step, bw, cx, y) + (x.sw && !RP ? x.sw.map((m, q) => { const yy = y(m.p) + (m.kind === 'W' || m.kind === 'M' ? (m.hi ? -1 : 1) * (12 + q * 4) : 0), cc = m.hi ? '#FF8A80' : '#00E676'; return candleSwfTag(m, cx, yy) + (m.kind === '4H' ? `<text class="pc-star" x="${cx.toFixed(1)}" y="${(yy + 5).toFixed(1)}" text-anchor="middle" style="fill:${cc};font-size:15px;pointer-events:none">&#9733;</text>` : m.kind === 'D' ? `<circle class="pc-ball" cx="${cx.toFixed(1)}" cy="${yy.toFixed(1)}" r="6" fill="${cc}" fill-opacity="0.9"/>` : `<circle class="pc-pball" cx="${cx.toFixed(1)}" cy="${yy.toFixed(1)}" r="7" fill="${m.kind === 'W' ? '#22c55e' : '#3b82f6'}" fill-opacity=".95"/><text x="${cx.toFixed(1)}" y="${(yy + 3).toFixed(1)}" text-anchor="middle" style="fill:#0b0b0b;font-size:9px;font-weight:700;pointer-events:none">${m.kind}</text>`); }).join('') : '') +
      `<rect class="pc-set pc-s${x.tf}${yel ? ' pc-yel' : crtS ? ' pc-crt' : ''}" x="${(cx - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${ht.toFixed(1)}" fill="${c >= o && !yel && !crtS ? '#0b0b0b' : col}" stroke="${col}" stroke-width="0.9"/>`;
  }).join('') + slSets + sets.map((st, g) => { // nom de chaque jeu au-dessus de sa bougie la plus haute
    const own = cs.filter((x) => x.set === g), v = own.filter((x) => x.c);
    if (!v.length || step * own.length < 14) return '';
    const cx = LEFT + xOff + step * (own[0].pos + own[own.length - 1].pos) / 2, top = y(Math.max(...v.map((x) => x.c[1])));
    return `<text class="pc-setname" x="${cx.toFixed(1)}" y="${Math.max(28, Math.min(H - BOT - 40, top - 18)).toFixed(1)}" text-anchor="middle" style="fill:#d1d4dc;font-size:10px;font-weight:700;pointer-events:none">${st.name}</text>`;
  }).join('');
  const axT = []; // étiquettes des lignes : affichées DANS l'échelle de prix à droite (nom de la ligne à la place du prix), centrées sur la ligne
  let liveSvg = '', xDay = Infinity, hb = '', evb = '', sepSvg = '', xhT = '', xhSnap = null, zoneSvg = '', rsiSvg = '', xNow = Infinity; // xNow = centre de la bougie courante (dernière barre de l'historique)
  if (hist) {
    const hs0 = stepB / 3 * vw.xz, edge = LEFT + xOff - stepB * 0.5 * vw.xz; // hs0 = largeur d'une barre
    const sg = Math.max(1, Math.floor(1.2 / hs0)); // très dézoomé : bougies regroupées (comme TradingView), le graphique reste fluide quel que soit le zoom
    const hs = hs0 * sg, hw = Math.max(1, hs * 0.7);
    xNow = edge - 0.5 * hs;
    if (candleHistTf === '1' && id && !RP && window.YSL && candleSwfOn(id)) liveSvg = candleLiveLotSvg(id, hist, (i) => edge - (hist.length - 1 - i + 0.5) * hs, Math.min(W - AX - 2, edge + 30), y, TOP + 12, H - BOT - 8);
    if (candleXh && candleXh.id === id) { const j = Math.floor((edge - candleXh.x) / hs), i = hist.length - 1 - j * sg; if (candleXh.x <= edge && j >= 0 && i >= 0) { xhT = candleXhTime(hist[i][0]); xhSnap = edge - (j + 0.5) * hs; } } // les barres vont vers la gauche depuis `edge` (dernière barre) ; pas d'heure au-dessus des POH ni du futur
    const jMin = Math.max(0, Math.floor((edge - (W - AX)) / hs) - 1), jMax = Math.min(Math.ceil(hist.length / sg) - 1, Math.ceil((edge + hs) / hs));
    const is1D = candleHistTf === '1D' || candleHistTf === '1W', tfMin = candleHistTf === '1W' ? 10080 : is1D ? 1440 : +candleHistTf, tfSec = tfMin * 60, kLbl = Math.max(1, Math.round(80 / hs));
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
        const sd = Math.sign(g.list.reduce((t, e) => t + (/Michigan|Unemployment Rate/i.test(e.title) ? 0 : candleSurpXau(id, e)), 0)); // sans les annonces sans effet mesuré (le chômage sort avec le NFP) // v319 : flèche du sens attendu de l'or au-dessus de la pastille
        if (sd) evb += `<text x="${x.toFixed(1)}" y="${(cy - R - 4).toFixed(1)}" text-anchor="middle" font-size="${Math.round(R * 1.1)}" font-weight="700" fill="${sd > 0 ? '#26a69a' : '#ef5350'}">${sd > 0 ? '▲' : '▼'}</text>`;
        candleEvHits[id].push({ x, y: cy, r: R, list: g.list });
      });
    }
    let sepX = -1e9, ylSvg = '';
    { // début du jour en cours (séance 12h UTC-10, comme le trait pointillé) : départ des lignes Fibo
      const day = (t) => Math.floor((t - 79200) / 86400); let i = hist.length - 1; while (i > 0 && day(hist[i - 1][0]) === day(hist[hist.length - 1][0])) i--;
      xDay = edge - (Math.floor((hist.length - 1 - i) / sg) + 1) * hs;
    }
    const revSet = candleRevSet(id, candleHistTf, hist);
    let slAt = -1; // SL : seulement sur la DERNIÈRE bougie jaune clôturée (demandé 2026-12-18), même si elle est hors de l'écran
    if (!RP && window.YSL && !candleSwfOn(id) && CANDLE_YEL_TF[candleHistTf]) for (let i = hist.length - 1; i > 1; i--) {
      if (i === hist.length - 1 && hist[i][0] + CANDLE_YEL_TF[candleHistTf][1] > Date.now() / 1000) continue; // bougie en formation
      const l = candleYelKeep(id, candleHistTf, hist, i, candleYellowLevel(hist[i - 1], hist[i], hist[i - 2]));
      if (l !== null && l !== undefined) { slAt = i; break; }
    }
    for (let j = jMin; j <= jMax; j++) { // j = rang du groupe (1 bougie par groupe quand le zoom est normal)
      const i0 = hist.length - 1 - j * sg, iLo = Math.max(0, i0 - sg + 1);
      let b = hist[i0];
      if (sg > 1) { let gh = -Infinity, gl = Infinity; for (let q = iLo; q <= i0; q++) { if (hist[q][2] > gh) gh = hist[q][2]; if (hist[q][3] < gl) gl = hist[q][3]; } b = [hist[i0][0], hist[iLo][1], gh, gl, hist[i0][4]]; }
      const yl = sg === 1 && CANDLE_YEL_TF[candleHistTf] && (RP ? j > 0 : b[0] + CANDLE_YEL_TF[candleHistTf][1] <= Date.now() / 1000 || j > 0) ? candleYelKeep(id, candleHistTf, hist, i0, candleYellowLevel(hist[i0 - 1], b, hist[i0 - 2])) : null;
      const rv = sg === 1 && revSet.has(b[0]), crt = !rv && yl === null && sg === 1 && candleHistTf === '240' && candleCrtIs(id, candleHistTf, hist, i0, 14400), x = edge - (j + 0.5) * hs, col = rv ? CANDLE_REV : yl !== null ? CANDLE_YEL : crt ? CANDLE_CRT : b[4] >= b[1] ? CANDLE_UP : CANDLE_DN;
      if (rv) { // v325 : pointillé du SL de la bougie jaune (bout de mèche) jusqu'à la bougie rouge qui l'a cassé
        const r = revSet.get(b[0]); let a = i0; while (a > 0 && hist[a][0] > r.ty) a--;
        const xa = edge - (hist.length - 1 - a + 0.5) * hs;
        ylSvg += `<line class="pc-revline" x1="${xa.toFixed(1)}" x2="${x.toFixed(1)}" y1="${y(r.S).toFixed(1)}" y2="${y(r.S).toFixed(1)}" stroke="${CANDLE_REV}" stroke-width="1.3" stroke-dasharray="4 3"/>`;
      }
      if (yl !== null) ylSvg += `<line class="pc-yline" x1="${(x - hs).toFixed(1)}" x2="${x.toFixed(1)}" y1="${y(yl).toFixed(1)}" y2="${y(yl).toFixed(1)}" stroke="${CANDLE_YEL_LINE}" stroke-width="1.4"/>`;
      if (yl !== null && i0 === slAt) ylSvg += candleYelSlSvg(id, b, CANDLE_YEL_TF[candleHistTf][1], x, hs, y);
      hb += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${y(b[2]).toFixed(1)}" y2="${y(b[3]).toFixed(1)}" stroke="${col}" stroke-width="0.7"/>` +
        `<rect${rv ? ' class="pc-rev"' : yl !== null ? ' class="pc-yel"' : crt ? ' class="pc-crt"' : ''} x="${(x - hw / 2).toFixed(1)}" y="${y(Math.max(b[1], b[4])).toFixed(1)}" width="${hw.toFixed(1)}" height="${Math.max(1, Math.abs(y(b[1]) - y(b[4]))).toFixed(1)}" fill="${col}"/>`;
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
    if (!RP && candleDtfx && CANDLE_DTFX_TF[candleHistTf]) { // DTFX Samurai : zones, Fibo 0,3 / 0,5 / 0,7 prolongés jusqu'à la dernière barre (points de structure gris retirés à la demande)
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
    }
    const dsw = !RP && candleZones && candleHistTf === '1D' ? candleDailySweeps(id, hist) : null;
    if (dsw) { // grosses boules daily sur le graphique daily (bouton « Zones »)
      for (const m of candleSwfFilter(id, '1D', 86400, candleDtfxLive(id, '1D', hist), dsw.d)) {
        let a = 0, b = hist.length - 1; while (a < b) { const mid = (a + b + 1) >> 1; if (hist[mid][0] <= m.t) a = mid; else b = mid - 1; }
        const x = edge - (Math.floor((hist.length - 1 - a) / sg) + 0.5) * hs, yy = y(m.p);
        if (x < -10 || x > xMax + 10 || yy < TOP - 20 || yy > H) continue;
        hb += `<circle class="pc-ball" cx="${x.toFixed(1)}" cy="${yy.toFixed(1)}" r="6" fill="${m.hi ? '#FF8A80' : '#00E676'}" fill-opacity="0.9"/>` + candleSwfTag(m, x, yy);
      }
    }
    if (!RP && candleZones && (candleHistTf === '60' || candleHistTf === '240')) { // boules et étoiles de sweep en 1h et 4h (bouton « Zones ») ; bougie en cours complétée par les 5 min GitHub ; petites boules POH retirées sur tous les timeframes
      const is4 = candleHistTf === '240', h5 = candleHistData[id + (is4 ? '|60' : '|5')]; // 4h : calculé sur tout l'historique 1h (bien plus long que le fichier 5 min)
      const sb = is4 ? (h5 && h5.bars.length > 100 ? candleSweepBallsAll(id + '|4h', candleDtfxLive(id, '60', h5.bars)) : null)
        : h5 && h5.bars.length > 600 ? candleSweepBallsAll(id, h5.bars) : candleSweepBalls(candleDtfxLive(id, '60', hist)); // 1h : tout l'historique 5 min ; en attendant son arrivée : 2 derniers jours sur la 1h
      if (sb) {
        const xOfT = (t) => { let a = 0, b = hist.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (hist[m][0] <= t) a = m; else b = m - 1; } return edge - (Math.floor((hist.length - 1 - a) / sg) + 0.5) * hs; };
        const swS = candleSwfOn(id) ? candleDtfxLive(id, candleHistTf, hist) : null, swSec = is4 ? 14400 : 3600;
        for (const [list, rad, cHi, cLo, op] of [[candleSwfFilter(id, candleHistTf, swSec, swS, sb.d), 6, '#FF8A80', '#00E676', 0.9]]) {
          for (const m of list) {
            const x = xOfT(m.t), yy = y(m.p);
            if (x < -10 || x > xMax + 10 || yy < TOP - 20 || yy > H) continue;
            hb += `<circle class="pc-ball" cx="${x.toFixed(1)}" cy="${yy.toFixed(1)}" r="${rad}" fill="${m.hi ? cHi : cLo}" fill-opacity="${op}"/>` + candleSwfTag(m, x, yy);
          }
        }
        for (const m of candleSwfFilter(id, candleHistTf, swSec, swS, sb.h4)) { // étoiles = sweeps 4H, par-dessus les boules (même dessin qu'en 1 min / 5 min)
          const x = xOfT(m.t), yy = y(m.p);
          if (x < -10 || x > xMax + 10 || yy < TOP - 20 || yy > H) continue;
          hb += `<text class="pc-star" x="${x.toFixed(1)}" y="${(yy + 5).toFixed(1)}" text-anchor="middle" style="fill:${m.hi ? '#FF8A80' : '#00E676'};font-size:15px;pointer-events:none">&#9733;</text>` + candleSwfTag(m, x, yy);
        }
      }
    }
    if (!RP && !dv && candleZones && ['1', '5', '60', '240', '1D'].includes(candleHistTf)) { // boules de sweep weekly (verte, « W ») et monthly (bleue, « M »), bouton « Zones » ; écartées de la mèche pour laisser voir les boules daily
      const h1 = candleHistData[id + '|60'], ps = candleHistTf === '1D' ? dsw : h1 && h1.bars.length ? candlePeriodSweeps(id, candleDtfxLive(id, '60', h1.bars)) : null;
      if (ps) {
        const idxAt = (t) => { let a = 0, b = hist.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (hist[m][0] <= t) a = m; else b = m - 1; } return a; };
        const used = {};
        const wmF = (l) => (['60', '240', '1D'].includes(candleHistTf) ? candleSwfFilter(id, candleHistTf, is1D ? 86400 : candleHistTf * 60, candleSwfOn(id) ? candleDtfxLive(id, candleHistTf, hist) : null, l) : l);
        for (const [list, col, lab] of [[wmF(ps.w), '#22c55e', 'W'], [wmF(ps.m), '#3b82f6', 'M']]) {
          for (const m of list) {
            if (m.t + (is1D ? 1 : 3600) <= hist[0][0]) continue; // plus ancien que les bougies affichées
            let q = idxAt(m.t);
            if (tfMin < 60) { // 1 min / 5 min : la bougie de l'extrême dans l'heure du sweep
              for (let i = q; i < hist.length && hist[i][0] < m.t + 3600; i++) if (hist[i][0] >= m.t - 60 && (hist[q][0] < m.t - 60 || (m.hi ? hist[i][2] > hist[q][2] : hist[i][3] < hist[q][3]))) q = i;
              if (hist[q][0] < m.t - 60) continue; // trou dans les barres affichées
            }
            const slot = Math.floor((hist.length - 1 - q) / sg), x = edge - (slot + 0.5) * hs, uk = slot + (m.hi ? 'H' : 'L'), n = used[uk] || 0;
            used[uk] = n + 1;
            const yy = y(m.p) + (m.hi ? -1 : 1) * (16 + n * 17);
            if (x < -10 || x > xMax + 10 || yy < TOP - 20 || yy > H) continue;
            hb += `<circle class="pc-pball pc-pball-${lab}" cx="${x.toFixed(1)}" cy="${yy.toFixed(1)}" r="8" fill="${col}" fill-opacity=".95"/><text x="${x.toFixed(1)}" y="${(yy + 3.2).toFixed(1)}" text-anchor="middle" style="fill:#0b0b0b;font-size:9px;font-weight:700;pointer-events:none">${lab}</text>` + candleSwfTag(m, x + 1, yy);
          }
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
    if (candlePivOn && (candleHistTf === '1' || candleHistTf === '5')) { // pivots de session, derrière les bougies
      const n = hist.length, xOfK = (k) => edge - (Math.floor((n - 1 - k) / sg) + 0.5) * hs;
      for (const p of candlePivots(hist)) {
        const x1 = Math.max(-2, xOfK(p.i)), x2 = Math.min(p.end === null ? edge : xOfK(p.end), W - AX), yy = y(p.p);
        if (x2 <= x1 || yy < TOP || yy > H) continue;
        zoneSvg += `<line class="pc-kzp" x1="${x1.toFixed(1)}" x2="${x2.toFixed(1)}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" stroke="${p.col}" stroke-width="1"/>`;
      }
    }
    if (dvx && candleZones) { // Arii CDX SW calculé sur les bougies Deriv, dessiné comme sur TradingView (bouton « Zones »)
      const ov = window.CDV.overlay(id, { y, hist, edge, hs, sg, xMax: W - AX, H, TOP });
      zoneSvg += ov.zones; hb += ov.marks; candlePlanHits[id] = ov.hits;
    }
    if (!dvx && !RP && !is1D && (candleHistTf === '1' || candleHistTf === '5')) { // plans Arii CDX SW : boîte de risque (entrée -> stop) + boîte de gain jusqu'au pic en R, couleur de la session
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
        if (pls.zones.sw) { // marqueurs de sweep (boules daily, étoiles 4H ; petites boules POH retirées) posés sur l'extrême balayé
          let mk = '';
          const put = (m, kind) => {
            const x = xOf(idxOf(m.t)), yy = y(m.p);
            if (x < -10 || x > xMax + 10 || yy < TOP - 20 || yy > H) return;
            if (kind === 'd') mk += `<circle cx="${x.toFixed(1)}" cy="${yy.toFixed(1)}" r="6" fill="${m.hi ? '#FF8A80' : '#00E676'}" fill-opacity=".9"/>`;
            else mk += `<text x="${x.toFixed(1)}" y="${(yy + 5).toFixed(1)}" text-anchor="middle" style="fill:${m.hi ? '#FF8A80' : '#00E676'};font-size:15px;pointer-events:none">&#9733;</text>`;
          };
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
  if (!hist) xNow = LEFT + xOff + step * (Math.min(...cs.map((x) => x.pos)) - 0.5); // sans historique : les lignes partent juste avant le premier jeu et traversent tous les jeux
  let fib = '';
  const fibT = []; // étiquettes Fibo : toujours au centre exact de leur ligne (jamais décalées), taille ajustée au zoom
  const daily = cs.filter((x) => x.tf === '1D'), x0d = daily[daily.length - 1], d1x = daily[daily.length - 2] || x0d || { pos: 1.5 }; // jeu journalier masqué : les lignes partent du début de la partie droite
  const fl = RP ? null : candleFibLevels(dly);
  if (fl && d1x) {
    const x0 = Math.min(xDay, xNow, LEFT + xOff + step * d1x.pos); // du début du jour en cours jusqu'à droite, à travers tous les jeux (2026-12-18)
    const FB = { up: '#4da6ff', dn: '#ff5252', x: '#b0b7c3' }; // bleu / rouge / gris plus clairs, opacité 20 % (50 %, 30 %, 15 %, 8 % puis 20 % le 2026-12-15 : 8 % invisible sur fond noir)
    fib = candleFibBands(fl, dly, hist).map((z) => `<rect x="${x0.toFixed(1)}" y="${y(z.zh).toFixed(1)}" width="${Math.max(0, W - AX - x0).toFixed(1)}" height="${Math.max(0, y(z.zl) - y(z.zh)).toFixed(1)}" fill="${FB[z.col]}" fill-opacity="0.2" pointer-events="none"/>`).join('');
    const zoneBox = [...zoneSvg.matchAll(/<rect\b[^>]*?\bx="(-?[\d.]+)"[^>]*?\by="(-?[\d.]+)"[^>]*?\bwidth="([\d.]+)"[^>]*?\bheight="([\d.]+)"/g)].map((m) => `<rect x="${m[1]}" y="${m[2]}" width="${m[3]}" height="${m[4]}" fill="#000"/>`); // zones du graphique de gauche (FVG, IFVG, BPR, plans) : leur couleur prime aussi
    const maskBox = fvgBox.concat(zoneBox);
    if (fib && maskBox.length) { const mid = 'pcFvgMk' + (candleMaskN = (candleMaskN + 1) % 1e9); fib = `<mask id="${mid}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H + P}"><rect x="0" y="0" width="${W}" height="${H + P}" fill="#fff"/>${maskBox.join('')}</mask><g mask="url(#${mid})">${fib}</g>`; } // la couleur du FVG prime : bande Fibo non dessinée sous un FVG
    fib += fl.filter((f) => f.v >= lo && f.v <= hi).map((f) => { fibT.push({ y: y(f.v), t: f.t + '%' }); return `<line x1="${x0.toFixed(1)}" x2="${W - AX}" y1="${y(f.v).toFixed(1)}" y2="${y(f.v).toFixed(1)}" class="pc-fibline" stroke="${CANDLE_FIB_COL}" stroke-opacity="0.85" stroke-width="0.7" stroke-dasharray="1 4" stroke-linecap="round"/>`; }).join('');
  }
  // PDH / PDL : plus haut / plus bas de D1, comme Arii SNIPER (jaune #F5B700 opacité 0,85, pointillé 1 px, étiquette à droite), sur toute la largeur (2026-12-18)
  let pd = '';
  const dr = (dly || []).slice(-2), pdD1 = dr.length === 2 ? { c: dr[0].slice(1, 5), pos: d1x.pos } : null, pdD0 = daily.length > 1 ? x0d : null;
  if (pdD1 && !RP) {
    for (const [v, t] of [[pdD1.c[1], 'PDH'], [pdD1.c[2], 'PDL']]) {
      if (v < lo || v > hi) continue;
      axT.push({ y: y(v), t, c: '#F5B700' });
      pd += `<line x1="0" x2="${W - AX}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="#F5B700" stroke-opacity="0.85" stroke-width="0.7" stroke-dasharray="1 3"/>`;
    }
  }
  if (pdD1 && !RP) { // PWH/PWL (vert) et PMH/PML (bleu) : même style que PDH/PDL, sur toute la largeur (2026-12-18), seulement s'ils sont dans l'échelle
    const h1d = dv ? { bars: window.CDV.daily(id) } : id ? candleHistData[id + '|1D'] : null, d0b = (dly || [])[(dly || []).length - 1];
    for (const [v, t, c] of candlePeriodLevels(h1d && h1d.bars, d0b && d0b[0])) {
      if (v < lo || v > hi) continue;
      axT.push({ y: y(v), t, c });
      pd += `<line x1="0" x2="${W - AX}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${c}" stroke-opacity="0.85" stroke-width="0.7" stroke-dasharray="1 3"/>`;
    }
  }
  // taille des étiquettes Fibo : 16 px au maximum, réduite selon l'écart réel entre deux lignes. Jamais décalées sur le graphique : écart trop petit (< 8 px, fort dézoom) ou chevauchement avec le dernier prix -> étiquette masquée (la ligne reste).
  const fibGap = fibT.length > 1 ? Math.min(...fibT.map((a) => a.y).sort((a, b) => a - b).map((v, i, l) => (i ? v - l[i - 1] : Infinity))) : Infinity;
  const fibH = Math.min(16, fibGap), fibFs = Math.max(6.5, fibH * 0.625);
  const fibShow = fibGap < 8 ? [] : fibT.filter((a) => Math.abs(a.y - yl) >= (fibH + 20) / 2);
  { // étiquettes de lignes : jamais l'une sur l'autre, ni sur l'étiquette du dernier prix ou le groupe Fibo (obstacles fixes), restent dans la zone du graphique
    const obs = [{ y: yl, p: true, h: 20 }];
    if (fibShow.length) { const ys = fibShow.map((a) => a.y), y0 = Math.min(...ys) - fibH / 2, y1 = Math.max(...ys) + fibH / 2; obs.push({ y: (y0 + y1) / 2, p: true, h: y1 - y0 }); }
    const it = axT.concat(obs).sort((a, b) => a.y - b.y), gap = (a, b) => ((a.h || 16) + (b.h || 16)) / 2 + 1, top = TOP + 8, bot = H - BOT - 8;
    for (let k = 0; k < 6; k++) {
      for (let n = 1; n < it.length; n++) if (!it[n].p && it[n].y < it[n - 1].y + gap(it[n - 1], it[n])) it[n].y = it[n - 1].y + gap(it[n - 1], it[n]);
      for (let n = it.length - 2; n >= 0; n--) if (!it[n].p && it[n].y > it[n + 1].y - gap(it[n], it[n + 1])) it[n].y = it[n + 1].y - gap(it[n], it[n + 1]);
      for (const a of it) if (!a.p) a.y = Math.max(top, Math.min(bot, a.y));
    }
  }
  // Axe du temps sous chaque jeu (2026-12-17), comme TradingView : repères choisis par importance (année > mois > jour > 12 h > 6 h > 3 h > 1 h > 30 > 15 min), sans chevauchement ;
  // libellé = année, mois, numéro du jour (en gras au changement) ou heure « HH:MM » (UTC-10). Le zoom en ajoute ou en retire.
  const tax = sets.map((st, g) => {
    const own = cs.filter((x) => x.set === g && x.t !== null && x.t !== undefined);
    if (!own.length) return '';
    const loc = (t) => new Date((t - (st.tf === '1D' ? -7200 : 36000)) * 1000), two = (v) => String(v).padStart(2, '0');
    const sec = st.sec || 86400, flo = (t) => (st.tf === '1D' ? t : candleBarOpen(t, st.tf)), cand = own.map((x, k) => {
      const d = loc(flo(x.t)), q = loc(flo(k ? own[k - 1].t : x.t - sec)), m = d.getUTCHours() * 60 + d.getUTCMinutes();
      const w = d.getUTCFullYear() !== q.getUTCFullYear() ? 70 : d.getUTCMonth() !== q.getUTCMonth() ? 60 : d.getUTCDate() !== q.getUTCDate() || st.tf === '1D' ? 50 : m % 720 === 0 ? 33 : m % 360 === 0 ? 32 : m % 180 === 0 ? 31 : m % 60 === 0 ? 30 : m % 30 === 0 ? 22 : m % 15 === 0 ? 21 : 10;
      const lab = w >= 70 ? String(d.getUTCFullYear()) : w >= 60 ? XH_MON[d.getUTCMonth()] : w >= 50 ? String(d.getUTCDate()) : two(d.getUTCHours()) + ':' + two(d.getUTCMinutes());
      return { k, w, lab, cx: LEFT + xOff + step * x.pos };
    }).filter((c) => c.cx >= 0 && c.cx <= W - AX).sort((a, b) => b.w - a.w || b.k - a.k), kept = [];
    for (const c of cand) if (kept.every((o) => Math.abs(o.cx - c.cx) >= 40)) kept.push(c);
    return kept.map((c) => `<text class="pc-settime" x="${Math.min(W - AX - 13, Math.max(13, c.cx)).toFixed(1)}" y="${(H - 3).toFixed(1)}" text-anchor="middle" style="fill:#b2b5be;font-size:10px;font-weight:${c.w >= 50 ? 700 : 400};pointer-events:none">${c.lab}</text>`).join('');
  }).join('');
  if (candleXh && candleXh.id === id && !xhT) { // croix sur un jeu : elle se cale sur la bougie et affiche sa date / heure, comme TradingView
    let best = null, bd = Math.max(step * 0.7, 3);
    for (const x of cs) { if (!x.c || x.t === null || x.t === undefined) continue; const cx = LEFT + xOff + step * x.pos, dd = Math.abs(cx - candleXh.x); if (dd <= bd) { bd = dd; best = { x, cx }; } }
    if (best) { xhSnap = best.cx; const t = best.x.t; xhT = best.x.tf === '1D' ? candleXhTime(t + 43200).split('  ')[0] : candleXhTime(candleBarOpen(t, best.x.tf)); }
  }
  const axl = axT.map((a) => `<rect x="${W - AX + 1}" y="${(a.y - 8).toFixed(1)}" width="${AX - 2}" height="16" rx="3" fill="${a.c}" fill-opacity=".92"/><text x="${(W - AX / 2).toFixed(1)}" y="${(a.y + 3.5).toFixed(1)}" text-anchor="middle" style="fill:#0b0b0b;font-size:10px;font-weight:700;pointer-events:none">${a.t}</text>`).join('');
  const fibL = fibShow.map((a) => `<rect class="pc-fib" x="${(W - AX + 1).toFixed(1)}" y="${(a.y - fibH / 2).toFixed(2)}" width="${(AX - 2).toFixed(1)}" height="${fibH.toFixed(2)}" rx="${Math.min(3, fibH / 4).toFixed(1)}" fill="${CANDLE_FIB_COL}" fill-opacity=".92"/><text x="${(W - AX / 2).toFixed(1)}" y="${(a.y + fibFs * 0.35).toFixed(2)}" text-anchor="middle" style="fill:#0b0b0b;font-size:${fibFs.toFixed(1)}px;font-weight:700;pointer-events:none">${a.t}</text>`).join('');
  const cdTxt = !RP && id && window.CDV ? window.CDV.countdown(id) : ''; // vide hors direct 1 / 5 min
  const cdTag = cdTxt ? `<rect class="pc-cd" x="${W - AX + 1}" y="${(yl + 10).toFixed(1)}" width="${AX - 2}" height="14" fill="${lastCol}"/><text class="pc-cdt" x="${W - AX + 3}" y="${(yl + 20).toFixed(1)}" style="fill:#fff;font-size:10px">${cdTxt}</text>` : '';
  const src = !RP && id && window.CDV ? window.CDV.badge(id) : null;
  const srcTag = src ? `<text class="pc-src" x="12" y="61" style="fill:${src.color};font-size:10px;font-weight:700;pointer-events:none">${src.text}</text>` : '';
  const tag = `<line x1="0" x2="${W - AX}" y1="${yl.toFixed(1)}" y2="${yl.toFixed(1)}" stroke="${lastCol}" stroke-width="0.7" stroke-dasharray="2 3"/>` +
    `<rect x="${W - AX + 1}" y="${(yl - 10).toFixed(1)}" width="${AX - 2}" height="20" fill="${lastCol}"/>` +
    `<text x="${W - AX + 3}" y="${(yl + 4).toFixed(1)}" class="pc-ax pc-pax" style="fill:#fff"${candleAxFit(fmt(lastC))}>${fmt(lastC)}</text>`;
  return `<svg class="pc-svg" viewBox="0 0 ${W} ${H + P}" width="${W}" height="${H + P}" aria-hidden="true"><defs><clipPath id="pcClip"><rect x="0" y="0" width="${W - AX}" height="${H}"/></clipPath></defs>${RP ? '' : grid}<g clip-path="url(#pcClip)">${sepSvg}${zoneSvg}${hb}${fib}${pd}${body}${liveSvg}${id && !RP && window.YSL && candleSwfOn(id) ? candleYelHitSvg(id, cs, sets, (x) => LEFT + xOff + step * x.pos, step, y) : ''}${tax}${evb}${RP ? candleRpOverlay(y, W - AX, fmt, lo, hi, lastC) : ''}</g>${RP || !id ? '' : (() => { const bi = candleBias(id), c = (v) => (v > 0 ? '#089981' : v < 0 ? '#f23645' : '#787b86'), g = (v) => (v > 0 ? '▲' : v < 0 ? '▼' : '—'); return `<text class="pc-ax pc-bias" x="12" y="46" style="font-size:10px"><tspan fill="#d1d4dc">BIAS</tspan><tspan fill="${c(bi.d)}" dx="6">D1 ${g(bi.d)}</tspan><tspan fill="${c(bi.h)}" dx="6">H4 ${g(bi.h)}</tspan><tspan fill="${c(bi.u)}" dx="6">H1 ${g(bi.u)}</tspan></text>`; })()}${RP ? '' : axl}${RP ? '' : tag}${RP ? '' : cdTag}${RP ? '' : fibL}${srcTag}${rsiSvg}${!RP && candleXh && candleXh.id === id ? candleXhSvg(xhSnap === null ? candleXh : Object.assign({}, candleXh, { x: xhSnap }), W, H, AX, TOP, BOT, lo, rng, fmt, xhT, P) : ''}</svg>`;
}

// Sweep de la bougie daily précédente (même règle qu'Arii SNIPER) : D0 dépasse le haut de D1 et clôture dessous, ou casse son bas et clôture dessus
function candleSweep(dly, day) {
  const a = (dly || []).slice(-4);
  if (a.length < 2) return '';
  const d1 = a[a.length - 2]; // [t, o, h, l, c]
  // Sur la journée entière, bougies POH dans l'ordre (plusieurs sweeps possibles dans la journée) : un Sweep High naît quand une bougie dépasse le haut de D1 et clôture dessous ;
  // il reste valide tant que le prix reste revenu sous ce haut — une clôture au-dessus du haut l'annule (le prix a accepté la cassure), un nouveau sweep peut ensuite le recréer. Sweep Low : inverse avec le bas de D1.
  let hi = false, lo = false, hiT = '', loT = ''; // hiT / loT = heure (UTC-10) de la tranche POH où le sweep s'est produit
  for (const [k, kl] of CANDLE_SLOTS) {
    const c = day && day.c && day.c[k]; if (!c) continue; // [o, h, l, c]
    if (c[1] > d1[2] && c[3] < d1[2]) { hi = true; hiT = kl; } else if (c[3] > d1[2]) hi = false;
    if (c[2] < d1[3] && c[3] > d1[3]) { lo = true; loT = kl; } else if (c[3] < d1[3]) lo = false;
  }
  // bas = bleu, haut = rouge (les deux si D0 a pris les deux côtés)
  return (lo ? `<span class="cd-sweep cd-sweep-lo">Sweep<span class="cd-sweep-t">${loT}</span></span>` : '') + (hi ? `<span class="cd-sweep cd-sweep-hi">Sweep<span class="cd-sweep-t">${hiT}</span></span>` : '');
}
// Boutons Fibo / Sweep : affichent immédiatement les paires concernées (les deux actifs = les deux conditions)
const candleF = { fibo: false, sweep: false, both: false, bias: false, yellow: false }; // bias = paires dont le biais D1, H4 et H1 est aligné (5e bouton)
// // both = Fibo ET Sweep (3e bouton « F+S »)
function candleInfo(id) {
  const dly = (candleDaily || {})[id], a = (dly || []).slice(-4);
  const days = ((candlePoh || {})[id] || []).filter((d) => Object.keys(d.c).length), day = days[days.length - 1];
  // Fibo = détection de début de journée : D2 et D1 de même couleur (même sens). Plus de condition sur la zone de prix des POH du jour (le prix peut avoir déjà quitté les niveaux).
  const fibo = candleFibSame(dly);
  const sweep = !!(day && candleSweep(dly, day));
  const bi = candleBias(id, false);
  return { fibo, sweep, both: fibo && sweep, bias: bi.d !== 0 && bi.d === bi.h && bi.h === bi.u, yellow: candleYellowOf(id).length > 0 };
}
function candleFilterUpdate() {
  const ids = CANDLE_PAIRS.filter((p) => candlePoh && candlePoh[p.id]).map((p) => p.id);
  const n = { fibo: 0, sweep: 0, both: 0, bias: 0, yellow: 0 };
  for (const id of ids) { const i = candleInfo(id); if (i.fibo) n.fibo++; if (i.sweep) n.sweep++; if (i.both) n.both++; if (i.bias) n.bias++; if (i.yellow) n.yellow++; }
  const biasAll = ids.length && ids.every(candleBiasLoaded); // compteur « Bias » affiché seulement quand toutes les bougies sont chargées (sinon il serait faux)
  document.querySelectorAll('#candleStrip [data-f]').forEach((b) => {
    b.classList.toggle('on', candleF[b.dataset.f]);
    b.textContent = b.dataset.f === 'bias' && !biasAll ? 'Bias' : `${{ fibo: 'Fibo', sweep: 'Sweep', both: 'F+S', bias: 'Bias', yellow: 'Yellow' }[b.dataset.f]} (${n[b.dataset.f]})`;
  });
}
// ===== Zoom / déplacement façon TradingView (pincer à deux doigts, glisser), enregistré par paire =====
const CANDLE_FIB_COL = '#ff7a00'; // orange des lignes et étiquettes Fibo
const CANDLE_DEF = { yz: 1, yp: 0, xz: 1, xp: 0 }; // zoom prix, décalage prix (fraction de l'échelle de base), zoom bougies, décalage horizontal (fraction de la largeur)
try { for (const k of ['candleAlertsV1', 'alerteCacheV1', 'alertLogSeenV1', 'alertLogClearedV1', 'marketRawCache']) localStorage.removeItem(k); } catch (e) { /* nettoyage des fonctions retirées */ }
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
  if (id === 'XAGUSD') candleRedraw('XAUUSD', candleViewOf('XAUUSD')); // le SMT des jeux de l'or dépend des bougies argent
  const ch = document.querySelector(`.cd-chart[data-pair="${id}"]`);
  if (ch && candleDays[id]) ch.innerHTML = candleSvg(candleDays[id], (candleDaily || {})[id], v, id);
}
const cg = { pts: new Map(), id: null, mode: null, v0: null, start: null, cur: null, dx: 0, swallow: 0, moved: false, rect: null };
function candleGeo(id) {
  const { W, H } = candleDims(), { AX, TOP, BOT } = CANDLE_G;
  const rpx = candleRpPoh(id), dvg = !rpx && candleDv(id);
  const dl = rpx ? rpx.dly : dvg ? window.CDV.daily(id).slice(-4) : (candleDaily || {})[id], gd = rpx ? rpx.day : dvg ? Object.assign({}, candleDays[id], { c: {} }) : candleDays[id];
  const sc = candleScale(dl, candleScaleDay(gd, candleSetsCandles(candleSetsOf(id, dvg ? (candleDaily || {})[id] : dl, rpx ? rp.t + (+candleHistTf || 1) * 60 : 0))), candleHistBars(id)) || { hi: 1, lo: 0 };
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
  const rows = CANDLE_PAIRS.filter((p) => candlePoh[p.id] && (!candleF.fibo || candleInfo(p.id).fibo) && (!candleF.sweep || candleInfo(p.id).sweep) && (!candleF.both || candleInfo(p.id).both) && (!candleF.bias || candleInfo(p.id).bias) && (!candleF.yellow || candleInfo(p.id).yellow))
    .map((p) => ({ p, s: chartsCandles ? chartsScore(p.id) : { group: 2, move: 0 } }))
    .sort((x, y) => candleAlpha(x.p, y.p)); // ordre FIXE : alphabétique (demande 2026-12-15), plus de tri par bougies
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
    if (candleMini) return `<div class="cd-row cd-mini ${cls}" data-id="${p.id}"><div class="cd-mhead"><span class="cd-name">${p.label}</span>${candleSweep((candleDaily || {})[p.id], day)}</div><div class="cd-mchart">${candleMiniSvg(day, Wm)}</div></div>`;
    return `<div class="cd-row ${cls}" data-id="${p.id}"><button type="button" class="cd-head"><span class="cd-name">${p.label}</span>${candleSweep((candleDaily || {})[p.id], day)}</button><button type="button" class="cd-chart" data-pair="${p.id}" aria-label="${p.label} 1h chart">${candleSvg(day, (candleDaily || {})[p.id], candleViewOf(p.id), p.id)}</button></div>`;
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
function candleNavUpdate() {
  if (candleMini) { const c0 = document.getElementById('candleCount'); if (c0) c0.textContent = ''; return; } // liste défilante : ni compteur ni historique
  const lid = candleCurId();
  if (lid && document.getElementById('candleList').clientWidth) { try { localStorage.setItem(CANDLE_LAST_LS, lid); } catch (e) { /* pas de stockage */ } } // mémorise le symbole à l'écran
  candleHistEnsure(candleCurId());
  { const ch = lid && document.querySelector(`.cd-chart[data-pair="${lid}"]`); if (ch && !ch.querySelector('svg') && !cg.mode && !cg.pts.size) candleRedraw(lid, candleViewOf(lid)); } // v305 : paire restée vide (données en attente) : dessinée dès qu'elle est à l'écran
  { const sl = [...candleSlides()], ci = candleIndex(); for (const k of [ci, ci - 1, ci + 1]) if (sl[k]) candleDayEnsure(sl[k].dataset.id); for (const k of [ci - 1, ci + 1]) if (sl[k]) candleHistPreload(sl[k].dataset.id); }
  candleResetUpdate();
  const n = candleSlides().length, i = Math.min(candleIndex(), Math.max(0, n - 1));
  const c = document.getElementById('candleCount');
  if (c) c.textContent = n ? `${i + 1} / ${n}` : '';
  candleRpSync();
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
    .sort((x, y) => candleAlpha(x.p, y.p))
    .map((x) => x.p).filter((p) => candleInfo(p.id)[candleNamesOpen]);
  box.innerHTML = ids.length ? ids.map((p) => {
    let cls = '';
    if (candleNamesOpen === 'sweep' || candleNamesOpen === 'both') { const h = candleSweep((candleDaily || {})[p.id], ((candlePoh[p.id] || []).filter((d) => Object.keys(d.c).length).slice(-1)[0])); cls = (h.includes('cd-sweep-lo') ? ' lo' : '') + (h.includes('cd-sweep-hi') ? ' hi' : ''); }
    if (candleNamesOpen === 'all' && p.id === curId) cls += ' cur';
    if (candleWatch.includes(p.id)) cls += ' w';
    return `<button type="button" class="cc-name${cls}" data-go="${p.id}">${candleLblHtml(p)}</button>`;
  }).join('') : '<span class="cc-none">No pair</span>';
  box.hidden = false;
}
// ===== Surveillance : symboles choisis par appui long (2 s) dans la liste des symboles ; affichés dans la roue ⚙ > Surveillance ; mémorisés sur l'appareil (localStorage), aucun appel Vercel =====
let candleWatch = (() => { try { const a = JSON.parse(localStorage.getItem('candleWatch')); return Array.isArray(a) ? a : []; } catch { return []; } })();
function candleWatchRender() {
  const box = document.getElementById('candleWatch');
  if (!box) return;
  const items = candleWatch.map((id) => CANDLE_PAIRS.find((p) => p.id === id)).filter(Boolean);
  box.innerHTML = '<div class="cc-counts-t">Surveillance</div>' + (items.length
    ? '<div class="cc-watchlist">' + items.map((p) => `<span class="cc-wchip">${p.label}<button type="button" data-uw="${p.id}" aria-label="Remove ${p.label}">&times;</button></span>`).join('') + '</div>'
    : '<div class="cc-none">Hold a symbol for 2 s in the symbol list to add it</div>');
}
function candleWatchToggle(id) {
  candleWatch = candleWatch.includes(id) ? candleWatch.filter((x) => x !== id) : [...candleWatch, id];
  try { localStorage.setItem('candleWatch', JSON.stringify(candleWatch)); } catch { /* stockage indisponible : la liste reste valable jusqu'au rechargement */ }
  candleWatchRender();
}
let candleWatchTimer = 0, candleWatchFired = false, candleWatchXY = null;
(() => {
  const box = document.getElementById('candleNames');
  if (!box) return;
  const stop = () => { clearTimeout(candleWatchTimer); candleWatchTimer = 0; };
  box.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.cc-name[data-go]');
    candleWatchFired = false;
    if (!b) return;
    candleWatchXY = [e.clientX, e.clientY];
    stop();
    candleWatchTimer = setTimeout(() => {
      candleWatchTimer = 0; candleWatchFired = true;
      candleWatchToggle(b.dataset.go);
      candleNamesRender();
      try { navigator.vibrate && navigator.vibrate(40); } catch { /* sans vibration */ }
    }, 2000);
  });
  box.addEventListener('pointermove', (e) => { if (candleWatchTimer && candleWatchXY && Math.hypot(e.clientX - candleWatchXY[0], e.clientY - candleWatchXY[1]) > 10) stop(); });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) box.addEventListener(t, stop);
  box.addEventListener('contextmenu', (e) => e.preventDefault()); // pas de menu système pendant l'appui long
  box.addEventListener('click', (e) => { if (candleWatchFired) { candleWatchFired = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true); // l'appui long ne doit pas ouvrir le graphique
  document.getElementById('candleWatch')?.addEventListener('click', (e) => {
    const x = e.target.closest('[data-uw]');
    if (!x) return;
    e.stopPropagation();
    candleWatchToggle(x.dataset.uw);
    candleNamesRender();
  });
  candleWatchRender();
})();
function candleGoTo(id) {
  if (candleMini) { const r = [...candleSlides()].find((x) => x.dataset.id === id); if (r) r.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
  let i = [...candleSlides()].findIndex((r) => r.dataset.id === id);
  if (i < 0) { candleF.fibo = false; candleF.sweep = false; candleF.both = false; candleF.bias = false; candleF.yellow = false; candleSelected = null; candleRender(); i = [...candleSlides()].findIndex((r) => r.dataset.id === id); } // la paire est masquée par un filtre : on l'enlève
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
  const was = candleF[b.dataset.f];
  candleF[b.dataset.f] = !was;
  const solo = b.dataset.f === 'yellow';
  if (solo) { candleF.fibo = candleF.sweep = candleF.both = candleF.bias = false; } else candleF.yellow = false; // « Yellow » et « Bollinger » s'utilisent seuls
  if (b.dataset.f === 'bias') { candleF.fibo = candleF.sweep = candleF.both = false; if (candleF.bias) candlePoh && CANDLE_PAIRS.forEach((p) => { if (candlePoh[p.id]) candleBias(p.id, true); }); } else if (!solo) { candleF.bias = false; if (b.dataset.f === 'both') { candleF.fibo = false; candleF.sweep = false; } else candleF.both = false; } // « Bias » est seul ; « F+S » remplace Fibo+Sweep ; Fibo ou Sweep seul annule « F+S »
  candleSelected = null;
  if (candlePoh) candleRender();
  document.getElementById('candleList').scrollLeft = 0;
  candleNavUpdate();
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


  const rsb = m.querySelector('[data-a="rsi"]');
  if (rsb) rsb.setAttribute('aria-checked', String(candleRsi));
  const tgb = m.querySelector('[data-a="tgfine"]');
  if (tgb) tgb.setAttribute('aria-checked', String(candleTgFine));
  const ltb = m.querySelector('[data-a="lot"]');
  if (ltb) ltb.setAttribute('aria-checked', String(candleLotOn));
  const pvb = m.querySelector('[data-a="pivots"]');
  if (pvb) pvb.setAttribute('aria-checked', String(candlePivOn));
  const pdn = m.querySelector('#candlePivN');
  if (pdn) pdn.textContent = candlePivDays;
  const g2b = m.querySelector('[data-a="g2s"]');
  if (g2b) g2b.setAttribute('aria-checked', String(candleG2sOn));
  m.querySelectorAll('[data-sess]').forEach((b) => b.setAttribute('aria-checked', String(candleSessOn[+b.dataset.sess])));
  const hsb = m.querySelector('[data-a="hist"]');
  if (hsb) hsb.setAttribute('aria-checked', String(candleHistOn));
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
  const n0 = candleSetN[k], up = +b.dataset.d > 0, step = (up ? n0 >= 20 : n0 > 20) ? 5 : 1; // au-delà de 20 : pas de 5
  candleSetN[k] = candleClamp(n0 + (up ? step : -step), 1, CANDLE_SET_MAX);
  candleDayEnsure(candleCurId());
  try { localStorage.setItem(CANDLE_SET_LS, JSON.stringify(candleSetN)); } catch (err) { /* pas de stockage */ }
  candleCountsRender();
  if (candlePoh && !rp.on) candleRefreshInPlace();
});
document.getElementById('candlePivRow')?.addEventListener('click', (e) => { // nombre de jours des pivots ; le menu reste ouvert
  e.stopPropagation();
  const b = e.target.closest('[data-pd]');
  if (!b) return;
  candlePivDays = candleClamp(candlePivDays + +b.dataset.pd, 1, 15);
  try { localStorage.setItem('candlePivDays', String(candlePivDays)); } catch (err) { /* pas de stockage */ }
  candleSetMenuUpdate();
  const id = candleCurId();
  if (id) candleRedraw(id, candleViewOf(id));
});
{ // somme risquée et objectif (calcul du lot) ; le menu reste ouvert
  const inp = document.getElementById('candleRiskUsd'), row = document.getElementById('candleLotRows'), out = document.getElementById('candleTpN');
  const redraw = () => { const id = candleCurId(); if (id) candleRedraw(id, candleViewOf(id)); };
  if (inp && row && out) {
    inp.value = candleRiskUsd || '';
    out.textContent = candleTpR + 'R';
    row.addEventListener('click', (e) => {
      e.stopPropagation();
      const b = e.target.closest('[data-tp]');
      if (!b) return;
      candleTpR = candleClamp(candleTpR + +b.dataset.tp, 1, 10);
      try { localStorage.setItem('candleTpR', String(candleTpR)); } catch (err) { /* pas de stockage */ }
      out.textContent = candleTpR + 'R';
      redraw();
    });
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') inp.blur(); });
    inp.addEventListener('input', () => {
      candleRiskUsd = Math.max(0, parseFloat(String(inp.value).replace(',', '.')) || 0);
      try { localStorage.setItem('candleRiskUsd', String(candleRiskUsd)); } catch (err) { /* pas de stockage */ }
      redraw();
    });
    // la somme est aussi envoyée à GitHub (quand on quitte le champ) pour le lot écrit dans les alertes Telegram ; visible dans le dépôt public
    const lbl = row.querySelector('span'), base = lbl.textContent;
    let sending = false;
    const mark = () => { let s = null; try { s = localStorage.getItem('candleRiskSent'); } catch (e) { /* pas de stockage */ } lbl.textContent = base + (candleRiskUsd > 0 && s === String(candleRiskUsd) ? ' ✓ Telegram' : ''); };
    inp.addEventListener('input', mark);
    inp.addEventListener('blur', () => {
      const v = candleRiskUsd;
      let s = null; try { s = localStorage.getItem('candleRiskSent'); } catch (e) { /* pas de stockage */ }
      if (sending || s === String(v) || (s === null && !(v > 0))) return;
      sending = true;
      candleTgCfgSet({ risk: v }).then((err) => {
        sending = false;
        if (err) { if (err !== 'annulé') window.alert('Somme non envoyée à Telegram : ' + err); return; }
        try { localStorage.setItem('candleRiskSent', String(v)); } catch (e) { /* ignoré */ }
        mark();
      });
    });
    mark();
  }
}
document.getElementById('candleSetMenu')?.addEventListener('click', (e) => {
  const a = e.target.closest('[data-a]');
  if (!a || a.disabled) return;
  e.stopPropagation();
  if (a.dataset.a === 'aim') {
    const id = candleCurId();
    if (id) candleAim(id);
  } else if (a.dataset.a === 'plans' || a.dataset.a === 'zones') {
    if (a.dataset.a === 'plans') candlePlans = !candlePlans; else candleZones = !candleZones;
    try { localStorage.setItem('candlePlans', candlePlans ? '1' : '0'); localStorage.setItem('candleZones', candleZones ? '1' : '0'); } catch (err) { /* pas de stockage */ }
    candleSetMenuUpdate();
    const id = candleCurId();
    if (id) { candleHistEnsure(id); candleRedraw(id, candleViewOf(id)); }
  } else if (a.dataset.a === 'rsi') {
    candleRsi = !candleRsi;
    try { localStorage.setItem('candleRsi', candleRsi ? '1' : '0'); } catch (err) { /* pas de stockage */ }
    candleSetMenuUpdate();
    if (candlePoh) candleRender(); // la hauteur de tous les graphiques change
  } else if (a.dataset.a === 'tgfine') {
    const want = !candleTgFine;
    a.disabled = true;
    candleTgCfgSet({ fine: want }).then((err) => {
      a.disabled = false;
      if (err) { if (err !== 'annulé') window.alert('Alertes 15/30m non modifiées : ' + err); return; }
      candleTgFine = want;
      try { localStorage.setItem('candleTgFine', want ? '1' : '0'); } catch (e) { /* ignoré */ }
      candleSetMenuUpdate();
    });
  } else if (a.dataset.a === 'lot') {
    candleLotOn = !candleLotOn;
    try { localStorage.setItem('candleLotOn', candleLotOn ? '1' : '0'); } catch (err) { /* pas de stockage */ }
    candleSetMenuUpdate();
    const id = candleCurId();
    if (id) candleRedraw(id, candleViewOf(id));
  } else if (a.dataset.a === 'pivots') {
    candlePivOn = !candlePivOn;
    try { localStorage.setItem('candlePivOn', candlePivOn ? '1' : '0'); } catch (err) { /* pas de stockage */ }
    candleSetMenuUpdate();
    const id = candleCurId();
    if (id) candleRedraw(id, candleViewOf(id));
  } else if (a.dataset.a === 'g2s') {
    candleG2sOn = !candleG2sOn;
    try { localStorage.setItem('candleG2sOn', candleG2sOn ? '1' : '0'); } catch (err) { /* pas de stockage */ }
    candleSetMenuUpdate();
    const id = candleCurId();
    if (id) candleRedraw(id, candleViewOf(id));
  } else if (a.dataset.a === 'sess') {
    const k = +a.dataset.sess;
    candleSessOn[k] = !candleSessOn[k];
    try { localStorage.setItem('candleSessOff', candleSessOn.map((v, i) => (v ? '' : i)).filter((v) => v !== '').join(',')); } catch (err) { /* pas de stockage */ }
    candleSetMenuUpdate();
    const id = candleCurId();
    if (id) candleRedraw(id, candleViewOf(id));
    return; // le menu reste ouvert : plusieurs sessions se règlent d'affilée
  } else if (a.dataset.a === 'hist') {
    candleHistOn = !candleHistOn;
    try { localStorage.setItem('candleHistOn', candleHistOn ? '1' : '0'); } catch (err) { /* pas de stockage */ }
    candleSetMenuUpdate();
    const h = candleHistData['XAUUSD|1'], id = candleCurId();
    if (h) {
      if (candleHistOn) { if (h.bars.length && !h.deep) candleDeepLoad('XAUUSD', h); }
      else { if (h.cut) h.bars = h.bars.filter((b) => b[0] >= h.cut); h.cut = 0; h.deep = false; }
    }
    if (id) {
      if (!candleHistOn && id === 'XAUUSD' && candleHistTf === '1') candleViewSave(id, Object.assign(candleViewOf(id), { xp: 0, yp: 0 })); // retour sur le présent (sinon écran vide)
      candleRedraw(id, candleViewOf(id));
    }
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
async function candleFetchProxy() { // POH + D1 : fichiers GitHub
  let j = null;
  try { j = await candleFetchStatic(); } catch (e) { if (e.message === 'static-throttle') throw e; }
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
    try { const r = await fetch('./data/eco-calendar.json', { cache: 'no-store' }); if (r.ok) ff = ((await r.json()).events || []).filter((e) => e.src !== 'tv' && (e.impact === 'High' || SPEECH_RE.test(e.title)) && e.date).map((e) => Object.assign({}, e, { _t: Date.parse(e.date) / 1000 })).filter((e) => e._t > 0); } catch (e) { /* facultatif */ }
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
  if (!expanded) candleLoad();
});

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
  const SESSN = { 0: 'Off session', 1: 'Asia', 2: 'London', 3: 'NY AM', 4: 'NY Lunch' }, KIND = { fvg: 'Yellow FVG on a level', rouge: 'Red IFVG', pz: 'Sweep + IFVG / BPR', g2s: 'G2S' };
  const inf = p.info || {}, tfm = +p.tf || 1, f = (v) => v.toFixed(p.dec);
  const res = p.end === null ? 'Active' : p.end === 'stop' ? 'Stopped ' + alerteTime(p.te) : p.end === '07h' ? 'Closed at 07h' : p.end === 'time' ? 'Closed after 24h' : 'Opposite plan ' + alerteTime(p.te);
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
// v319 (XAUUSD, test) : sens attendu de l'or d'après la surprise d'une annonce USD (publié vs prévu ; chômage / inscriptions : inversé). Mesure 2023-2026 : le prix suit la surprise ~6 fois sur 10 la 1re heure.
const CANDLE_SURP_REL = [[/Core Inflation Rate|Core CPI/i, '81% 1h · 69% 24h'], [/Inflation Rate|CPI/i, '96% 1h · 69% 24h'], [/ISM Manufacturing/i, '69% 1h · 58% 24h'], [/Non Farm Payrolls|Non-Farm Employment/i, '70% 1h · fades after 8h'], [/Retail Sales/i, '75% 4h · reverses after'], [/PPI/i, '65% 1h · short effect'], [/Michigan|Unemployment Rate/i, 'no measured effect']];
function candleSurpNum(x) { const m = /^\s*(-?[\d.]+)\s*([KMBT%]?)/.exec(String(x || '').replace(/,/g, '')); return m ? parseFloat(m[1]) * ({ K: 1e3, M: 1e6, B: 1e9, T: 1e12 }[m[2]] || 1) : null; }
function candleSurpXau(id, e) { // +1 = or attendu en hausse, -1 = en baisse, 0 = rien (pas XAUUSD, pas USD, pas de chiffre, publié = prévu)
  if (!candleSwfOn(id) || id !== 'XAUUSD' || e.country !== 'USD') return 0;
  const a = candleSurpNum(e.actual), f = candleSurpNum(e.forecast);
  if (a === null || f === null || a === f) return 0;
  const usd = (a > f ? 1 : -1) * (/Unemployment Rate|Jobless|Claimant|Continuing Claims/i.test(e.title) ? -1 : 1);
  return -usd;
}
function candleEvOpen(list) {
  candleEvClose();
  const body = document.getElementById('candleBody');
  if (!body || !list || !list.length) return;
  const pad = (n) => String(n).padStart(2, '0'), esc = (t) => String(t).replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  const live = (e) => { try { return (currentEvents || []).find((x) => x && x.title === e.title && x.country === e.country && x.date === e.date) || e; } catch (err) { return e; } };
  const rows = list.map((e0) => {
    const e = live(e0), d = new Date((e0._t - 36000) * 1000), v = (x) => (x === undefined || x === null || String(x).trim() === '' ? '—' : esc(x));
    return `<div class="ce-ev"><div class="ce-t">${esc(e0.title)}</div><div class="ce-d">${pad(d.getUTCDate())} ${CANDLE_MON[d.getUTCMonth()]} '${String(d.getUTCFullYear()).slice(2)} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}</div>` +
      `<div class="ce-r"><span>Actual</span><b class="${candleActCls(e.actual || e0.actual, e.forecast || e0.forecast)}">${v(e.actual || e0.actual)}</b></div><div class="ce-r"><span>Forecast</span><b>${v(e.forecast || e0.forecast)}</b></div><div class="ce-r"><span>Previous</span><b>${v(e.previous || e0.previous)}</b></div>${(() => { const id = typeof candleCurId === 'function' ? candleCurId() : '', d = candleSurpXau(id, { country: e0.country, title: e0.title, actual: e.actual || e0.actual, forecast: e.forecast || e0.forecast }); if (!d) return ''; const rl = (CANDLE_SURP_REL.find(([re]) => re.test(e0.title)) || [0, ''])[1]; return `<div class="ce-r"><span>XAUUSD expected</span><b class="${d > 0 ? 'ce-pos' : 'ce-neg'}">${d > 0 ? '▲ Up' : '▼ Down'}${rl ? ' <small>(' + rl + ')</small>' : ''}</b></div>`; })()}</div>`;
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

function alerteTime(t) { return new Date((t - 36000) * 1000).toISOString().slice(11, 16); } // heure UTC-10 (axe du temps, infobulles)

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
function candleXhSvg(c, W, H, AX, TOP, BOT, lo, rng, fmt, tm, P) { // croix en pointillé blanc + étiquette de prix (axe de droite) + date/heure (axe du bas)
  const xr = W - AX, x = Math.min(xr, Math.max(0, c.x)), yy = Math.min(H - BOT, Math.max(TOP, c.y)), px = lo + (1 - (yy - TOP) / (H - TOP - BOT)) * rng, ln = 'stroke="#d1d4dc" stroke-opacity=".75" stroke-width="1" stroke-dasharray="4 4"';
  const inRsi = P > 0 && c.y > H; // croix dans la bande RSI : la ligne horizontale et la valeur sont dessinées par candleRsiSvg
  let o = `<line class="pc-xh-v" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="0" y2="${P > 0 ? H + P : H - BOT}" ${ln}/>` + (inRsi ? '' : `<line class="pc-xh-h" x1="0" x2="${xr}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" ${ln}/>` +
    `<rect x="${xr + 1}" y="${(yy - 11).toFixed(1)}" width="${AX - 2}" height="22" rx="3" fill="#2a2e39"/>` +
    `<text x="${xr + 3}" y="${(yy + 4).toFixed(1)}" class="pc-ax pc-pax" style="fill:#fff"${candleAxFit(fmt(px))}>${fmt(px)}</text>`);
  if (tm) { const w = tm.length * 6.4 + 14, tx = Math.min(xr - w, Math.max(0, x - w / 2)); o += `<rect x="${tx.toFixed(1)}" y="${H - 21}" width="${w.toFixed(1)}" height="19" rx="3" fill="#2a2e39"/><text x="${(tx + w / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" style="fill:#fff;font-size:11px;pointer-events:none">${tm}</text>`; }
  return o;
}
(function candleXhInit() { // réticule : appui long = l'afficher, glisser de n'importe où = le déplacer (prix et bande RSI), tap = le masquer
  const list = document.getElementById('candleList');
  if (!list) return;
  let lp = null, xhDown = null; // xhDown : doigt posé alors que le réticule est affiché
  const cancel = () => { if (lp) { clearTimeout(lp.timer); lp = null; } };
  list.addEventListener('pointerdown', (e) => {
    cancel();
    const ch = e.target.closest('.cd-chart');
    if (!ch || (rp.on && rp.id === ch.dataset.pair) || e.pointerType === 'mouse' || cg.pts.size > 1) return; // souris : la croix suit le survol (voir plus bas)
    const rc = ch.getBoundingClientRect(), id = ch.dataset.pair, x0 = e.clientX, y0 = e.clientY;
    lp = { x: x0, y: y0, timer: setTimeout(() => { // appui long immobile
      lp = null;
      if (cg.pts.size !== 1 || Math.hypot(cg.pts.values().next().value.x - x0, cg.pts.values().next().value.y - y0) > 10) return;
      cg.swallow = Date.now() + 900;
      if (navigator.vibrate) { try { navigator.vibrate(20); } catch (err) { /* ignoré */ } }
      candleXh = { id, x: x0 - rc.left, y: y0 - rc.top };
      xhDown = { pid: cg.pts.keys().next().value, moved: true, x: x0, y: y0, cx: candleXh.x, cy: candleXh.y, id };
      cg.mode = 'cross';
      candleRedraw(id, candleViewOf(id));
    }, 520) };
  });
  list.addEventListener('pointerdown', (e) => { // réticule déjà affiché : glisser = le déplacer ; simple tap = le masquer
    const ch = e.target.closest('.cd-chart');
    if (!candleXh || !ch || e.pointerType === 'mouse') return; // souris : un clic glissé déplace le graphique, comme TradingView
    if (cg.pts.size > 1 || candleXh.id !== ch.dataset.pair) { candleXh = null; xhDown = null; candleRedraw(ch.dataset.pair, candleViewOf(ch.dataset.pair)); return; } // 2 doigts (zoom) ou autre paire : réticule retiré
    cancel();
    cg.mode = 'cross';
    cg.swallow = Date.now() + 700;
    const d = candleDims(), cx = Math.min(d.W - CANDLE_G.AX, Math.max(0, candleXh.x)), cy = Math.min(d.H + d.P - 4, Math.max(CANDLE_G.TOP, candleXh.y));
    xhDown = { pid: e.pointerId, moved: false, x: e.clientX, y: e.clientY, cx, cy, id: ch.dataset.pair };
  });
  list.addEventListener('pointermove', (e) => {
    if (xhDown && candleXh && e.pointerId === xhDown.pid) {
      if (!xhDown.moved && Math.hypot(e.clientX - xhDown.x, e.clientY - xhDown.y) < 8) return;
      xhDown.moved = true;
      const d = candleDims();
      candleXh.x = Math.min(d.W - CANDLE_G.AX, Math.max(0, xhDown.cx + e.clientX - xhDown.x));
      candleXh.y = Math.min(d.P ? d.H + d.P - 4 : d.H - CANDLE_G.BOT, Math.max(CANDLE_G.TOP, xhDown.cy + e.clientY - xhDown.y));
      candleRedraw(xhDown.id, candleViewOf(xhDown.id));
      return;
    }
    if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 10) cancel();
  });
  // PC (2026-12-17) : réticule de TradingView = il suit la souris au survol et disparaît quand elle quitte le graphique ; le clic-glissé continue de déplacer le graphique
  let hovRaf = 0, hovId = null;
  const hovDraw = (id) => { hovId = id; if (hovRaf) return; hovRaf = requestAnimationFrame(() => { hovRaf = 0; if (!cg.mode) candleRedraw(hovId, candleViewOf(hovId)); }); }; // pendant un glissé, c'est le geste qui redessine
  const hovClear = () => { if (!candleXh || !candleXh.hover) return; const id = candleXh.id; candleXh = null; hovDraw(id); };
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const ch = e.target.closest && e.target.closest('#candleList .cd-chart');
    if (!ch || (rp.on && rp.id === ch.dataset.pair)) { if (!cg.pts.size) hovClear(); return; }
    const rc = ch.getBoundingClientRect(), id = ch.dataset.pair;
    if (candleXh && candleXh.hover && candleXh.id !== id) hovClear();
    candleXh = { id, x: e.clientX - rc.left, y: e.clientY - rc.top, hover: true };
    hovDraw(id);
  });
  document.documentElement.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hovClear(); });
  const xhEnd = (e) => {
    cancel();
    const d = xhDown;
    if (!d || e.pointerId !== d.pid) return;
    xhDown = null;
    if (e.type === 'pointercancel' || !candleXh || d.moved) return; // glissé : le réticule reste où il est
    candleXh = null; candleRedraw(d.id, candleViewOf(d.id));
  };
  list.addEventListener('pointerup', xhEnd);
  list.addEventListener('pointercancel', xhEnd);
})();
