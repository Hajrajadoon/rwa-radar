// RWA Radar landing page: live stats, live hero radar and preview tables.
(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const COLORS = { stock: '#3861fb', etf: '#8b5cf6', commodity: '#f5c542', government_security: '#22d39a', currency: '#38bdf8', real_estate: '#fb923c', other: '#94a3b8' };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const usd = (v) => {
    if (v == null || !Number.isFinite(v)) return '–';
    if (Math.abs(v) >= 1e3) return '$' + Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 }).format(v);
    return '$' + v.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: v < 10 ? 3 : 2 });
  };
  const num = (v) => (v == null ? '–' : Number(v).toLocaleString('en'));
  const pct = (v) => (v == null || !Number.isFinite(v) ? '–' : v.toFixed(2) + '%');

  // reveal on scroll
  const io = 'IntersectionObserver' in window
    ? new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && (e.target.classList.add('in'), io.unobserve(e.target))), { threshold: 0.08 })
    : null;
  document.querySelectorAll('.reveal').forEach((el) => (io ? io.observe(el) : el.classList.add('in')));

  function countUp(el, target, fmt) {
    if (!el) return;
    if (!Number.isFinite(target) || reduce) { el.textContent = fmt(target); return; }
    const t0 = performance.now(), dur = 1100;
    const step = (t) => {
      const p = Math.min(1, (t - t0) / dur), e = 1 - (1 - p) ** 3;
      el.textContent = fmt(target * e);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ---------- hero radar ----------
  function drawRadar(assets) {
    const svg = $('#heroRadar');
    const C = 220, R = 190;
    let h = `<defs>
      <radialGradient id="hg"><stop offset="0" stop-color="rgba(245,197,66,.14)"/><stop offset="1" stop-color="rgba(245,197,66,0)"/></radialGradient>
      <linearGradient id="hs" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="rgba(245,197,66,0)"/><stop offset="1" stop-color="rgba(245,197,66,.32)"/></linearGradient></defs>
      <circle cx="${C}" cy="${C}" r="${R}" fill="url(#hg)"/>`;
    [0.25, 0.5, 0.75, 1].forEach((f) => (h += `<circle class="ring" cx="${C}" cy="${C}" r="${R * f}"/>`));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      h += `<line class="spoke" x1="${C}" y1="${C}" x2="${C + Math.cos(a) * R}" y2="${C + Math.sin(a) * R}"/>`;
    }
    h += `<path class="sweep" d="M${C} ${C} L${C} ${C - R} A${R} ${R} 0 0 1 ${C + R * Math.sin(Math.PI / 4)} ${C - R * Math.cos(Math.PI / 4)} Z" fill="url(#hs)"/>`;

    let pts = [];
    if (assets && assets.length) {
      const top = [...assets].sort((a, b) => (b.marketCap || 0) - (a.marketCap || 0)).slice(0, 36);
      const maxS = Math.max(1, ...top.map((a) => a.spreadPct || 0));
      const maxC = Math.max(1, ...top.map((a) => a.marketCap || 0));
      top.forEach((a, i) => {
        const ang = i * 2.39996 - Math.PI / 2; // golden angle: even, natural scatter
        const r = a.spreadPct == null ? 26 + (i % 3) * 8 : 40 + Math.sqrt(a.spreadPct / maxS) * (R - 50);
        pts.push({ x: C + Math.cos(ang) * r, y: C + Math.sin(ang) * r, s: 3 + Math.sqrt((a.marketCap || 0) / maxC) * 13, col: COLORS[a.type] || COLORS.other, sym: a.symbol, i });
      });
    } else {
      for (let i = 0; i < 28; i++) {
        const ang = i * 2.39996, r = 40 + ((i * 37) % 140);
        pts.push({ x: C + Math.cos(ang) * r, y: C + Math.sin(ang) * r, s: 3 + (i % 5) * 2, col: Object.values(COLORS)[i % 4], sym: '', i });
      }
    }
    pts.sort((p, q) => q.s - p.s).forEach((p) => {
      h += `<g class="blip" style="animation-delay:${(p.i * 0.04).toFixed(2)}s">
        <circle class="halo" cx="${p.x}" cy="${p.y}" r="${p.s}" fill="${p.col}" style="animation-delay:${((p.i * 0.41) % 2.8).toFixed(2)}s"/>
        <circle cx="${p.x}" cy="${p.y}" r="${p.s}" fill="${p.col}" fill-opacity=".92"/></g>`;
    });
    const labelled = [...pts].sort((p, q) => q.s - p.s).slice(0, 6).filter((p) => p.sym);
    labelled.forEach((p) => (h += `<text x="${p.x + p.s + 4}" y="${p.y + 3}">${esc(p.sym)}</text>`));
    h += `<circle cx="${C}" cy="${C}" r="4" fill="#f5c542"/>`;
    svg.innerHTML = h;
  }

  // ---------- live data ----------
  async function load() {
    drawRadar(null);
    let o;
    try {
      const r = await fetch('/api/overview');
      if (!r.ok) throw new Error('HTTP ' + r.status);
      o = await r.json();
    } catch (e) {
      $('#liveEyebrow span').textContent = 'Live data unavailable right now';
      ['#pvSpreads', '#pvAnoms'].forEach((id) => ($(id + ' tbody').innerHTML = `<tr><td colspan="4" class="muted">Couldn't reach the API. Try the dashboard in a moment.</td></tr>`));
      return;
    }
    const live = o.mode === 'live';
    const eb = $('#liveEyebrow');
    eb.classList.add(live ? 'live' : 'demo');
    eb.querySelector('span').textContent = live ? 'LIVE · Powered by the CoinMarketCap RWA API' : 'DEMO DATA · add a CMC key for live data';

    const d = o.data, k = d.kpis;
    countUp($('#sMcap'), k.totalMarketCap, usd);
    countUp($('#sAssets'), k.trackedAssets, (v) => num(Math.round(v)));
    countUp($('#sTokens'), k.tokenCount, (v) => num(Math.round(v)));
    countUp($('#sIssuers'), k.issuerCount, (v) => num(Math.round(v)));
    countUp($('#sAnom'), k.anomalyCount || 0, (v) => num(Math.round(v)));

    drawRadar(d.assets);
    $('#radarCaption').textContent = `${num(Math.min(36, d.assets.length))} largest of ${num(d.assets.length)} live assets · distance = spread`;

    const sp = d.spreads.slice(0, 6);
    $('#pvSpreads tbody').innerHTML = sp.length
      ? sp.map((s) => `<tr>
          <td><span class="tk">${esc(s.symbol)}</span><div class="is">${esc(s.name)}</div></td>
          <td><span class="tk buy">${esc(s.buy.symbol)}</span><div class="is">${esc(s.buy.issuer)} · ${usd(s.buy.price)}</div></td>
          <td><span class="tk sell">${esc(s.sell.symbol)}</span><div class="is">${esc(s.sell.issuer)} · ${usd(s.sell.price)}</div></td>
          <td class="r sp">${pct(s.spreadPct)}</td></tr>`).join('')
      : `<tr><td colspan="4" class="muted">No multi-issuer spreads right now.</td></tr>`;

    const an = (d.anomalies || []).slice(0, 6);
    const ratio = (r) => (r >= 1 ? `${r.toFixed(r >= 10 ? 1 : 2)}×` : `1/${(1 / r).toFixed(1 / r >= 10 ? 1 : 2)}×`);
    $('#pvAnoms tbody').innerHTML = an.length
      ? an.map((x) => `<tr>
          <td><span class="tk">${esc(x.token)}</span><div class="is">${esc(x.assetName)} · ${esc(x.issuer)}</div></td>
          <td class="r tk" style="color:#ffb35c">${ratio(x.ratio)}</td>
          <td class="cause">${esc(x.reason)}</td></tr>`).join('')
      : `<tr><td colspan="3" class="muted">No bad quotes right now. Every token agrees with its siblings.</td></tr>`;
  }

  load();
})();
