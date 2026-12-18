/* SL d'une bougie jaune (2026-12-18), partagé par le site et l'image Telegram.
   Haussière : dernier creux 1 min formé DANS la bougie (2 bougies de chaque côté), puis premier FVG haussier 1 min plus bas que ce creux : SL = bas de ce FVG.
   Baissière : l'inverse (dernier sommet, FVG baissier au-dessus, SL = haut du FVG). Pas de creux / sommet ou pas de FVG : null (« wait »). */
(function (root) {
  const LOOKBACK = 240; // le FVG peut s'être formé avant la bougie jaune : 240 bougies 1 min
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
    for (let k = Math.max(2, a - LOOKBACK); k < z; k++) {
      const x = m[k], y = m[k - 2];
      open = open.filter((g) => !beyond(x[4], g[1]));
      if (bull && x[3] > y[2]) open.push([x[3], y[2]]);
      if (!bull && x[2] < y[3]) open.push([x[2], y[3]]);
    }
    let best = null;
    for (const g of open) if (!beyond(p, g[0]) && (!best || beyond(best[0], g[0]))) best = g; // entièrement au-delà du creux / sommet, le plus proche
    return best ? best[1] : null;
  }
  root.YSL = { find, covers };
})(typeof window !== 'undefined' ? window : globalThis);
