// Capture du graphique 1 min du VRAI site (mêmes indicateurs), jointe aux alertes Telegram (demandé 2026-12-22).
// Navigateur sans écran (Chrome), format téléphone ; les appels vers vercel.app sont BLOQUÉS (aucune consommation Vercel).
const SITE = process.env.SITE_URL || 'https://ariinui-marche.github.io/';
let browser = null;
export async function shot1m(pair) { // PNG, ou null en cas de problème : l'alerte part alors sans le 1 min
  let ctx = null;
  try {
    const { chromium } = await import(process.env.PW_MODULE || 'playwright-core');
    browser = browser || await chromium.launch({ channel: 'chrome' });
    ctx = await browser.newContext({ viewport: { width: 393, height: 825 }, deviceScaleFactor: 2.75, isMobile: true, hasTouch: true, locale: 'fr-FR', timezoneId: 'Pacific/Tahiti', serviceWorkers: 'block' });
    await ctx.route(/vercel\.app/, (r) => r.abort());
    await ctx.addInitScript((id) => { localStorage.setItem('candleHistTf', '1'); localStorage.setItem('candleLastPair', id); }, pair);
    const page = await ctx.newPage();
    await page.goto(SITE, { waitUntil: 'load', timeout: 30000 });
    await page.evaluate(() => { focusMode = false; document.body.classList.remove('focus-on'); });
    await page.waitForTimeout(1500);
    await page.evaluate(() => { if (document.getElementById('candleBody').classList.contains('collapsed')) document.getElementById('candleToggle').click(); });
    await page.waitForTimeout(3000);
    await page.evaluate((id) => candleGoTo(id), pair);
    await page.waitForTimeout(Number(process.env.SHOT_WAIT || 8000)); // historique 1 min + fin en direct
    // cadrage comme sur le téléphone : le 1 min sur toute la largeur (les jeux sortent à droite), prix ajusté aux ~3 h affichées
    await page.evaluate((id) => {
      const h = candleHistBars(id), pax = [...document.querySelectorAll(`.cd-chart[data-pair="${id}"] .pc-pax`)];
      if (!h || !h.length || pax.length < 2) return;
      const { H } = candleDims(), { TOP, BOT } = CANDLE_G, plot = H - TOP - BOT;
      const pt = (e) => ({ v: +e.textContent, y: +e.getAttribute('y') - 4 }), a = pt(pax[0]), b = pt(pax[pax.length - 1]);
      const perPx = (b.v - a.v) / (a.y - b.y), rng = perPx * plot, lo = a.v - (TOP + plot - a.y) * perPx, cen = lo + rng / 2; // échelle de base
      const vis = h.slice(-185), hi = Math.max(...vis.map((x) => x[2])), low = Math.min(...vis.map((x) => x[3]));
      const want = (hi - low) / 0.68, mid = (hi + low) / 2 + want * 0.05; // marge en haut pour le titre et le BIAS
      candleViews.all = { yz: rng / want, yp: (mid - cen) / rng, xz: 1.56, xp: 0.21 }; // xp : dernière bougie au bord droit (1 - 1.56 / 2)
      candleRedraw(id, candleViewOf());
    }, pair);
    await page.waitForTimeout(600);
    // BIAS en grand sur fond sombre, sur la capture seulement (demandé 2026-12-29) ; le site n'est pas modifié
    await page.evaluate((id) => {
      for (const t of document.querySelectorAll(`.cd-chart[data-pair="${id}"] .pc-bias`)) {
        t.setAttribute('y', '96'); t.style.fontSize = '21px'; t.style.fontWeight = '800';
        const b = t.getBBox(), r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        for (const [k, v] of Object.entries({ x: b.x - 7, y: b.y - 5, width: b.width + 14, height: b.height + 10, rx: 6, fill: '#0b0b0b', stroke: '#d1d4dc' })) r.setAttribute(k, v);
        t.parentNode.insertBefore(r, t);
      }
    }, pair);
    return await page.screenshot({ type: 'png' });
  } catch (e) { console.log(pair, ': capture 1 min impossible', e.message.split('\n')[0]); return null; } finally { if (ctx) await ctx.close().catch(() => {}); }
}
export async function closeShot() { if (browser) await browser.close().catch(() => {}); browser = null; }
