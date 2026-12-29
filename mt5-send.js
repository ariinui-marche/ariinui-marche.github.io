/* Envoi du plan « bougie jaune » vers MT5 (2026-12-28) : tous les symboles du site.
   Le plan est écrit dans order.json d'un dépôt GitHub PRIVÉ, lu par l'EA « Arii G2S Ordres » (compte démo seulement).
   Aucun appel Vercel. Le jeton GitHub reste dans ce navigateur (localStorage), jamais dans le code. */
(function (root) {
  const REPO = 'Ariinui/ariinui-orders', KEY = 'mt5Token';
  let busy = false;
  const api = (path, opt) => fetch(`https://api.github.com/repos/${REPO}/contents/${path}`, Object.assign({ cache: 'no-store' }, opt, {
    headers: { Authorization: `Bearer ${localStorage.getItem(KEY)}`, Accept: 'application/vnd.github+json' }
  }));
  const read = async (path) => {
    const r = await api(path);
    if (r.status === 401 || r.status === 403 || r.status === 404) { localStorage.removeItem(KEY); throw new Error('jeton GitHub refusé, recommence pour le ressaisir'); }
    if (!r.ok) throw new Error('GitHub ' + r.status);
    const j = await r.json();
    return { sha: j.sha, data: JSON.parse(atob(j.content.replace(/\s/g, '')) || '{}') };
  };
  const box = () => {
    document.getElementById('mt5Box')?.remove();
    const d = document.createElement('div');
    d.id = 'mt5Box';
    d.style.cssText = 'position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:10000;width:min(92vw,340px);padding:14px;border-radius:10px;background:#14161a;border:1px solid #fff;color:#fff;font:600 14px sans-serif;text-align:center';
    document.body.appendChild(d);
    return d;
  };
  const button = (d, text, color, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.style.cssText = `margin:10px 6px 0;min-width:120px;height:44px;border-radius:8px;border:0;color:#fff;font:700 14px sans-serif;background:${color}`;
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
    d.appendChild(b);
  };
  const say = (text, close) => {
    const d = box();
    d.textContent = text;
    if (close !== false) { d.appendChild(document.createElement('br')); button(d, 'OK', '#444a55', () => d.remove()); }
  };
  async function post(o) {
    if (busy) return;
    busy = true;
    try {
      say('Envoi…', false);
      const cur = await read('order.json');
      o.id = Date.now();
      o.ts = Math.floor(o.id / 1000);
      const r = await api('order.json', { method: 'PUT', body: JSON.stringify({ message: 'ordre', sha: cur.sha, content: btoa(JSON.stringify(o)) }) });
      if (!r.ok) throw new Error(r.status === 403 ? 'le jeton n’a pas le droit d’écriture' : 'GitHub ' + r.status);
      say('Ordre déposé, attente de MT5…', false);
      for (let i = 0; i < 20; i++) {
        await new Promise((ok) => setTimeout(ok, 1500));
        const res = (await read('result.json')).data;
        if (res.id === o.id) { say((res.ok ? '✅ ' : '❌ ') + res.msg); return; }
      }
      say('MT5 n’a pas répondu en 30 s. Vérifie MT5 avant de renvoyer : PC allumé, EA actif, Algo Trading.');
    } catch (e) { say('❌ Envoi impossible : ' + e.message); }
    finally { busy = false; }
  }
  // plan = { bull, entry, sl, tp, ref (dernier prix du site), risk, exp }
  function ask(type, plan) {
    if (!(plan.risk > 0)) { say('Mets d’abord ton « Risk $ ».'); return; }
    if (!localStorage.getItem(KEY)) {
      const t = (prompt('Jeton GitHub (dépôt ariinui-orders). Il reste sur cet appareil.') || '').trim();
      if (!t) return;
      localStorage.setItem(KEY, t);
    }
    const side = plan.bull ? 'BUY' : 'SELL', market = type === 'market';
    const d = box();
    d.textContent = `${side} ${plan.sym} ${market ? 'au marché' : 'en attente à ' + plan.entry.toFixed(plan.dec)} · SL ${plan.sl.toFixed(plan.dec)} · TP ${plan.tp.toFixed(plan.dec)} · risque $${plan.risk} (MT5 démo)`;
    // R réel : au marché l'achat / la vente part au prix actuel, pas à l'entrée du plan
    const from = market ? plan.ref : plan.entry, r = Math.abs(plan.tp - from) / Math.abs(from - plan.sl);
    const ok = plan.bull ? plan.sl < from && from < plan.tp : plan.tp < from && from < plan.sl;
    const line = document.createElement('div');
    line.style.cssText = `margin-top:8px;font:700 16px sans-serif;color:${ok && r >= 1 ? '#26a69a' : '#ffb300'}`;
    line.textContent = !ok ? 'Le prix a déjà dépassé le SL ou le TP : MT5 refusera.' : `R réel : ${r.toFixed(1)}R` + (market ? ` (prix actuel ${from.toFixed(plan.dec)})` : '') + (r < 1 ? ' · gain visé plus petit que le risque' : '');
    d.appendChild(line);
    d.appendChild(document.createElement('br'));
    button(d, 'Confirmer', plan.bull ? '#00796b' : '#c62828', () => post({ sym: plan.sym, side, type, entry: plan.entry, sl: plan.sl, tp: plan.tp, ref: plan.ref, risk: plan.risk, exp: plan.exp }));
    button(d, 'Annuler', '#444a55', () => d.remove());
  }
  root.MT5SEND = { ask };
})(window);
