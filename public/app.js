// RWA Radar frontend: vanilla JS, no build step, no dependencies.
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const TYPE_LABEL = { stock: 'Stocks', etf: 'ETFs', commodity: 'Commodities', government_security: 'Treasuries', currency: 'Currencies', real_estate: 'Real estate', other: 'Other' };
  const typeColor = (t) => getComputedStyle(document.documentElement).getPropertyValue(`--t-${t}`).trim() || '#94a3b8';
  const typeLabel = (t) => TYPE_LABEL[t] || String(t || 'other').replace(/_/g, ' ');

  const fmtUsd = (v, { compact = true } = {}) => {
    if (v == null || !Number.isFinite(v)) return '–';
    if (compact && Math.abs(v) >= 1e3) return '$' + Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 }).format(v);
    const d = Math.abs(v) < 1 ? 4 : Math.abs(v) < 100 ? 3 : 2;
    return '$' + v.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: d });
  };
  const fmtPct = (v, d = 2) => (v == null || !Number.isFinite(v) ? '–' : `${v.toFixed(d)}%`);
  const fmtNum = (v) => (v == null ? '–' : v.toLocaleString('en'));

  const state = { overview: null, type: 'all', q: '', sort: { k: 'marketCap', dir: -1 }, minVol: 1000 };

  async function api(path) {
    const r = await fetch(path);
    const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    return j;
  }

  // ---------- load ----------
  async function load() {
    const btn = $('#refreshBtn');
    btn.disabled = true;
    btn.textContent = 'Scanning…';
    try {
      const o = await api(`/api/overview?minVolume=${state.minVol}`);
      state.overview = o;
      renderAll();
    } catch (e) {
      showWarnings([`Could not load data: ${e.message}`]);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Refresh';
      refreshStatus();
    }
  }

  async function refreshStatus() {
    try {
      const s = await api('/api/status');
      $('#credits').textContent = fmtNum(s.stats.creditsUsed);
      renderCallLog(s);
    } catch { /* non-fatal */ }
  }

  function showWarnings(list) {
    const el = $('#warnings');
    el.hidden = !list.length;
    el.innerHTML = list.map((w) => `⚠ ${esc(w)}`).join('<br>');
  }

  function renderAll() {
    const o = state.overview;
    const badge = $('#modeBadge');
    badge.className = `badge ${o.mode}`;
    badge.textContent = o.mode === 'live' ? 'LIVE · CMC API' : 'DEMO DATA';
    badge.title = o.mode === 'live' ? 'Live data from CoinMarketCap Pro API' : 'Illustrative sample data. Set CMC_API_KEY for live data.';
    $('#updated').textContent = new Date(o.generatedAt).toLocaleTimeString();
    showWarnings(o.warnings || []);
    renderKpis(o.data.kpis);
    renderRadar(o.data.assets);
    renderTypeBars(o.data.byType);
    renderHHI(o.data.kpis.issuerHHI);
    renderSpreads(o.data.spreads);
    renderAnomalies(o.data.anomalies || []);
    renderChips(o.data.assets);
    renderAssets();
    renderIssuers(o.data.issuers);
  }

  // ---------- KPIs ----------
  function renderKpis(k) {
    const items = [
      { l: 'Tokenized market cap', v: k.totalMarketCap, f: fmtUsd, s: `${fmtNum(k.trackedAssets)} assets tracked`, hero: true },
      { l: '24h tokenized volume', v: k.totalVolume24h, f: fmtUsd, s: k.totalMarketCap ? `${fmtPct((k.totalVolume24h / k.totalMarketCap) * 100)} turnover` : '' },
      { l: 'Tokens on-chain', v: k.tokenCount, f: fmtNum, s: `${fmtNum(k.multiIssuerAssets)} assets with 2+ issuers` },
      { l: 'Issuers', v: k.issuerCount, f: fmtNum, s: `HHI ${fmtNum(k.issuerHHI)}` },
      { l: 'Widest clean spread', v: k.widestSpread?.spreadPct ?? null, f: (v) => fmtPct(v), s: k.widestSpread ? `${k.widestSpread.symbol} · ${fmtNum(k.anomalyCount || 0)} bad quotes filtered` : 'No multi-issuer assets', hero: true },
    ];
    $('#kpis').innerHTML = items
      .map((it, i) => `<div class="kpi ${it.hero ? 'hero' : ''}"><div class="l">${esc(it.l)}</div><div class="v" data-i="${i}">${esc(it.f(it.v))}</div><div class="s">${esc(it.s)}</div></div>`)
      .join('');
    items.forEach((it, i) => countUp($(`.kpi .v[data-i="${i}"]`), it.v, it.f));
  }
  function countUp(el, target, f) {
    if (!Number.isFinite(target) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t0 = performance.now(), dur = 900;
    const step = (t) => {
      const p = Math.min(1, (t - t0) / dur), e = 1 - (1 - p) ** 3;
      el.textContent = f(target * e);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ---------- Radar ----------
  function renderRadar(assets) {
    const svg = $('#radar');
    const C = 260, R = 220;
    const types = [...new Set(assets.map((a) => a.type))];
    const maxSpread = Math.max(1, ...assets.map((a) => a.spreadPct || 0));
    const caps = assets.map((a) => a.marketCap || 0);
    const maxCap = Math.max(1, ...caps);
    const rOf = (s) => (s == null ? 18 : 30 + Math.sqrt(s / maxSpread) * (R - 30));
    const size = (c) => (assets.length > 40 ? 2.5 : 4) + Math.sqrt((c || 0) / maxCap) * 15;
    const byType = Object.fromEntries(types.map((t) => [t, assets.filter((a) => a.type === t)]));
    // Sector width grows with sqrt(count) so 67 stocks don't share a sliver with 1 commodity.
    const weight = Object.fromEntries(types.map((t) => [t, Math.max(0.7, Math.sqrt(byType[t].length))]));
    const totalW = types.reduce((s, t) => s + weight[t], 0) || 1;
    const secStart = {};
    let acc = -Math.PI / 2;
    types.forEach((t) => { secStart[t] = acc; acc += (2 * Math.PI * weight[t]) / totalW; });
    const secW = (t) => (2 * Math.PI * weight[t]) / totalW;
    let h = `<defs><radialGradient id="rg"><stop offset="0" stop-color="rgba(245,197,66,.10)"/><stop offset="1" stop-color="rgba(245,197,66,0)"/></radialGradient>
      <linearGradient id="sw" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="rgba(245,197,66,0)"/><stop offset="1" stop-color="rgba(245,197,66,.28)"/></linearGradient></defs>
      <circle cx="${C}" cy="${C}" r="${R}" fill="url(#rg)"/>`;
    [0.25, 0.5, 0.75, 1].forEach((f) => {
      const rr = 30 + Math.sqrt(f) * (R - 30);
      h += `<circle class="ring" cx="${C}" cy="${C}" r="${rr}"/><text class="ringlbl" x="${C + 4}" y="${C - rr + 12}">${fmtPct(maxSpread * f, 1)}</text>`;
    });
    h += `<circle class="ring" cx="${C}" cy="${C}" r="18" stroke-dasharray="2 3"/>`;
    types.forEach((t) => {
      const a0 = secStart[t], sec = secW(t);
      h += `<line class="spoke" x1="${C}" y1="${C}" x2="${C + Math.cos(a0) * R}" y2="${C + Math.sin(a0) * R}"/>`;
      const am = a0 + sec / 2, lx = C + Math.cos(am) * (R + 22), ly = C + Math.sin(am) * (R + 22);
      h += `<text class="seclbl" x="${lx}" y="${ly}" text-anchor="middle" dominant-baseline="middle" fill="${typeColor(t)}">${esc(typeLabel(t))}</text>`;
    });
    h += `<path class="sweep" d="M${C} ${C} L${C} ${C - R} A${R} ${R} 0 0 1 ${C + R * Math.sin(Math.PI / 5)} ${C - R * Math.cos(Math.PI / 5)} Z" fill="url(#sw)"/>`;

    // 1) positions: stable pseudo-random order within each sector gives a natural radar scatter.
    const hash = (v) => { let x = 2166136261; for (const ch of String(v)) x = Math.imul(x ^ ch.charCodeAt(0), 16777619); return x >>> 0; };
    const pts = [];
    types.forEach((t) => {
      const a0 = secStart[t], sec = secW(t);
      const withSpread = byType[t].filter((a) => a.spreadPct != null).sort((x, y) => hash(x.rwaId) - hash(y.rwaId));
      const noSpread = byType[t].filter((a) => a.spreadPct == null);
      const place = (list, rFn) => list.forEach((a, j) => {
        const ang = a0 + sec * (0.08 + 0.84 * ((j + 0.5) / list.length));
        const r = rFn(a, j);
        pts.push({ a, t, x: C + Math.cos(ang) * r, y: C + Math.sin(ang) * r, s: size(a.marketCap), hollow: a.spreadPct == null, j });
      });
      place(withSpread, (a) => rOf(a.spreadPct));
      place(noSpread, (a, j) => 12 + (j % 3) * 5);
    });
    // 2) blips: biggest first so small ones stay clickable on top.
    pts.sort((p, q) => q.s - p.s).forEach(({ a, t, x, y, s, hollow, j }) => {
      const col = typeColor(t);
      h += `<g class="blip" data-id="${esc(a.rwaId)}" data-tip="${esc(JSON.stringify([a.name, a.symbol, a.spreadPct, a.marketCap, a.tokens.length]))}">
        ${hollow ? '' : `<circle class="halo" cx="${x}" cy="${y}" r="${s}" fill="${col}" style="animation-delay:${(j * 0.37) % 2.6}s"/>`}
        <circle class="core" cx="${x}" cy="${y}" r="${s}" fill="${hollow ? 'transparent' : col}" stroke="${col}" ${hollow ? 'stroke-width="1.2"' : ''} fill-opacity=".9"/>
      </g>`;
    });
    // 3) labels: biggest assets + widest spreads, skipping any that would overlap.
    const byCap = [...pts].sort((p, q) => (q.a.marketCap || 0) - (p.a.marketCap || 0)).slice(0, 10);
    const bySpread = pts.filter((p) => p.a.spreadPct != null).sort((p, q) => q.a.spreadPct - p.a.spreadPct).slice(0, 4);
    const boxes = [];
    const hit = (b) => boxes.some((o) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y);
    for (const p of [...new Set([...byCap, ...bySpread])]) {
      const w = String(p.a.symbol).length * 6.3 + 2, hh = 11;
      const right = { x: p.x + p.s + 3, y: p.y - 7, w, h: hh };
      const left = { x: p.x - p.s - 3 - w, y: p.y - 7, w, h: hh };
      const b = !hit(right) ? right : !hit(left) ? left : null;
      if (!b) continue;
      boxes.push(b);
      h += `<text class="rlbl" x="${b.x}" y="${b.y + 9}">${esc(p.a.symbol)}</text>`;
    }
    h += `<circle cx="${C}" cy="${C}" r="3" fill="var(--gold)"/>`;
    svg.innerHTML = h;
    svg.querySelectorAll('.blip').forEach((g) => {
      g.addEventListener('click', () => openAsset(g.dataset.id));
      g.addEventListener('mousemove', (e) => {
        const [n, sy, sp, mc, tk] = JSON.parse(g.dataset.tip);
        tip(e, `<b>${esc(n)} · ${esc(sy)}</b><span>spread ${sp == null ? 'n/a (single token)' : fmtPct(sp)} · mcap ${fmtUsd(mc)} · ${tk} tokens</span>`);
      });
      g.addEventListener('mouseleave', hideTip);
    });
    $('#radarLegend').innerHTML =
      types.map((t) => `<span><i style="background:${typeColor(t)}"></i>${esc(typeLabel(t))}</span>`).join('') +
      `<span><i style="border:1.5px solid var(--muted);background:transparent"></i>single issuer (no spread)</span>`;
  }

  const tipEl = $('#tooltip');
  function tip(e, html) {
    tipEl.innerHTML = html;
    tipEl.hidden = false;
    tipEl.style.left = Math.min(e.clientX + 14, innerWidth - 270) + 'px';
    tipEl.style.top = e.clientY + 14 + 'px';
  }
  function hideTip() { tipEl.hidden = true; }

  // ---------- type bars / HHI ----------
  function renderTypeBars(byType) {
    const max = Math.max(1, ...byType.map((t) => t.marketCap));
    $('#typeBars').innerHTML = byType
      .map((t) => `<div class="tb"><span><span style="color:${typeColor(t.type)}">●</span> ${esc(typeLabel(t.type))} <small style="color:var(--dim)">(${t.count})</small></span>
        <div class="track"><div class="fill" data-w="${(t.marketCap / max) * 100}" style="background:${typeColor(t.type)}"></div></div><span class="num">${fmtUsd(t.marketCap)}</span></div>`)
      .join('') || '<div class="empty">No data</div>';
    requestAnimationFrame(() => document.querySelectorAll('#typeBars .fill').forEach((f) => (f.style.width = f.dataset.w + '%')));
  }
  function renderHHI(v) {
    const pct = Math.min(100, (v / 10000) * 100);
    const label = v < 1500 ? 'Competitive. No single issuer dominates.' : v < 2500 ? 'Moderately concentrated.' : 'Highly concentrated. A few issuers hold most of the supply.';
    $('#hhiGauge').innerHTML = `<div class="read"><b>${fmtNum(v)}</b>${esc(label)}</div>
      <div class="bar"><div class="needle" style="left:0%"></div></div>
      <div class="scale"><span>0 · competitive</span><span>1500</span><span>2500</span><span>10000 · monopoly</span></div>`;
    requestAnimationFrame(() => ($('#hhiGauge .needle').style.left = `calc(${pct}% - 1.5px)`));
  }

  // ---------- spread scanner ----------
  function renderSpreads(spreads) {
    const max = Math.max(0.5, ...spreads.map((s) => s.spreadPct));
    $('#minVolLbl').textContent = state.minVol.toLocaleString('en');
    const leg = (t, cls) => (t ? `<div class="leg ${cls}"><div class="tk">${esc(t.symbol)} <span class="mono" style="color:var(--muted);font-weight:400">@ ${fmtUsd(t.price, { compact: false })}</span></div><div class="is">${esc(t.issuer)}</div></div>` : '–');
    $('#spreadTable tbody').innerHTML = spreads.length
      ? spreads.map((s) => `<tr data-id="${esc(s.rwaId)}">
          <td>${assetCell(s)}</td><td>${typeTag(s.type)}</td><td class="r mono">${fmtUsd(s.refPrice, { compact: false })}</td>
          <td><div class="spreadbar"><div class="t"><div class="f" style="width:${(s.spreadPct / max) * 100}%"></div></div><b>${fmtPct(s.spreadPct)}</b></div></td>
          <td>${leg(s.buy, 'buy')}</td><td>${leg(s.sell, 'sell')}</td>
          <td class="r mono">${fmtUsd(s.capacity24h)}</td><td class="r mono">${s.score.toFixed(1)}</td></tr>`).join('')
      : `<tr><td colspan="8" class="empty">No asset has two or more tokens above this liquidity threshold. Try lowering “Min 24h vol”.</td></tr>`;
    bindRows('#spreadTable');
  }

  function renderAnomalies(list) {
    $('#anomPill').textContent = `${list.length} flagged`;
    const ratioTxt = (r) => (r >= 1 ? `${r.toFixed(r >= 10 ? 1 : 2)}×` : `1/${(1 / r).toFixed(1 / r >= 10 ? 1 : 2)}×`);
    $('#anomTable tbody').innerHTML = list.length
      ? list.slice(0, 25).map((x) => `<tr data-id="${esc(x.rwaId)}">
          <td>${assetCell({ symbol: x.assetSymbol, name: x.assetName, type: x.type })}</td>
          <td><div class="leg"><div class="tk">${esc(x.token)}</div><div class="is">${esc(x.issuer)}</div></div></td>
          <td class="r mono">${fmtUsd(x.price, { compact: false })}</td>
          <td class="r mono">${fmtUsd(x.medianPrice, { compact: false })}</td>
          <td class="r mono" style="color:#ffb35c">${ratioTxt(x.ratio)}</td>
          <td style="white-space:normal;color:var(--muted);font-size:12.5px">${esc(x.reason)}</td></tr>`).join('')
      : `<tr><td colspan="6" class="empty">No pricing anomalies. Every token agrees with its siblings. 🎉</td></tr>`;
    bindRows('#anomTable');
  }

  const assetCell = (a) => `<div class="asset-cell"><span class="av" style="background:${typeColor(a.type)}">${esc(String(a.symbol).slice(0, 4))}</span><div><div class="nm">${esc(a.name)}</div><div class="sy">${esc(a.symbol)}</div></div></div>`;
  const typeTag = (t) => `<span class="typetag" style="color:${typeColor(t)}">${esc(typeLabel(t))}</span>`;
  function bindRows(sel) {
    document.querySelectorAll(`${sel} tbody tr[data-id]`).forEach((tr) => tr.addEventListener('click', () => openAsset(tr.dataset.id)));
  }

  // ---------- assets table ----------
  function renderChips(assets) {
    const types = ['all', ...new Set(assets.map((a) => a.type))];
    $('#typeChips').innerHTML = types.map((t) => `<button data-t="${esc(t)}" class="${state.type === t ? 'on' : ''}">${t === 'all' ? `All (${assets.length})` : esc(typeLabel(t))}</button>`).join('');
    $('#typeChips').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { state.type = b.dataset.t; renderChips(assets); renderAssets(); }));
  }
  function renderAssets() {
    const q = state.q.toLowerCase();
    let rows = state.overview.data.assets
      .map((a) => ({ ...a, tokenCountN: a.tokens.length }))
      .filter((a) => state.type === 'all' || a.type === state.type)
      .filter((a) => !q || [a.name, a.symbol, ...a.tokens.map((t) => t.symbol), ...a.tokens.map((t) => t.issuer)].some((s) => String(s || '').toLowerCase().includes(q)));
    const { k, dir } = state.sort;
    rows.sort((x, y) => {
      const a = x[k], b = y[k];
      if (a == null && b == null) return 0;
      if (a == null) return 1;
      if (b == null) return -1;
      return (typeof a === 'string' ? a.localeCompare(b) : a - b) * dir;
    });
    document.querySelectorAll('#assetTable th[data-k]').forEach((th) => {
      th.classList.toggle('sorted', th.dataset.k === k);
      th.classList.toggle('asc', th.dataset.k === k && dir === 1);
    });
    $('#assetTable tbody').innerHTML = rows.length
      ? rows.map((a) => `<tr data-id="${esc(a.rwaId)}">
        <td class="r mono" style="color:var(--dim)">${a.mcapRank ?? '–'}</td><td>${assetCell(a)}</td><td>${typeTag(a.type)}</td>
        <td class="r mono">${fmtUsd(a.price, { compact: false })}</td><td class="r mono">${fmtUsd(a.marketCap)}</td><td class="r mono">${fmtUsd(a.volume24h)}</td>
        <td class="r mono">${a.tokens.length}</td><td class="r mono">${a.issuerCount}</td>
        <td class="r mono" style="color:${a.spreadPct == null ? 'var(--dim)' : a.spreadPct > 1 ? 'var(--red)' : 'var(--gold)'}">${a.spreadPct == null ? '–' : fmtPct(a.spreadPct)}</td></tr>`).join('')
      : `<tr><td colspan="9" class="empty">No assets match “${esc(state.q)}”.</td></tr>`;
    bindRows('#assetTable');
  }

  // ---------- issuers ----------
  function renderIssuers(issuers) {
    const max = Math.max(1, ...issuers.map((i) => i.marketCap));
    $('#issuers').innerHTML = issuers.slice(0, 12).map((i, n) => `<div class="iss"><span class="rk">${n + 1}</span>
      <div><div class="nm">${i.logo ? `<img src="${esc(i.logo)}" alt="" loading="lazy">` : ''}${i.website ? `<a href="${esc(i.website)}" target="_blank" rel="noopener">${esc(i.name)}</a>` : esc(i.name)}</div>
      <div class="meta">${i.tokens} token${i.tokens === 1 ? '' : 's'} · ${esc(i.types.map(typeLabel).join(', '))}</div>
      <div class="track"><div class="fill" style="width:${(i.marketCap / max) * 100}%"></div></div></div>
      <div class="val">${fmtUsd(i.marketCap)}<small>${fmtPct(i.share, 1)} share</small></div></div>`).join('') || '<div class="empty">No issuer data</div>';
  }

  // ---------- call log ----------
  function renderCallLog(s) {
    const el = $('#callLog');
    if (s.mode === 'demo') {
      el.innerHTML = `<div class="note">Running in <b style="color:var(--gold)">demo mode</b>, so no API key is configured and no calls are made. Add <code>CMC_API_KEY</code> to <code>.env</code> and restart. Every request to <code>pro-api.coinmarketcap.com</code> then shows up here with its credit cost and latency.</div>`;
      return;
    }
    const st = s.stats;
    el.innerHTML = `<div class="totals"><span>calls <b>${st.calls}</b></span><span>cache hits <b>${st.cacheHits}</b></span><span>credits <b>${st.creditsUsed}</b></span><span>errors <b>${st.errors}</b></span></div>` +
      (s.recentCalls.length
        ? s.recentCalls.map((c) => `<div class="cl"><span class="${c.http === 200 && !Number(c.error_code) ? 'ok' : 'bad'}">${c.http}${Number(c.error_code) ? '·' + esc(c.error_code) : ''}</span>
          <span class="ep" title="${esc(c.endpoint + c.query)}">GET ${esc(c.endpoint)} <small>${esc(decodeURIComponent(c.query).slice(0, 60))}</small></span>
          <span class="cr">${esc(c.credit_count)} cr</span><span class="ms">${esc(c.elapsed_ms)} ms</span></div>`).join('')
        : '<div class="note">No calls yet.</div>');
  }

  // ---------- drawer ----------
  const drawer = $('#drawer');
  function closeDrawer() { drawer.classList.remove('open'); drawer.setAttribute('aria-hidden', 'true'); }
  $('#drawerClose').addEventListener('click', closeDrawer);
  drawer.addEventListener('click', (e) => { if (e.target === drawer) closeDrawer(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeDrawer();
    if (e.key === '/' && document.activeElement !== $('#search')) { e.preventDefault(); $('#search').focus(); }
  });

  async function openAsset(id) {
    drawer.classList.add('open');
    drawer.setAttribute('aria-hidden', 'false');
    const body = $('#drawerBody');
    body.innerHTML = '<div class="kpi skeleton" style="height:120px"></div><div class="kpi skeleton" style="height:220px;margin-top:14px"></div>';
    const [aRes, hRes] = await Promise.allSettled([api(`/api/asset?rwa_id=${encodeURIComponent(id)}`), api(`/api/history?rwa_id=${encodeURIComponent(id)}&days=30`)]);
    refreshStatus();
    if (aRes.status !== 'fulfilled') { body.innerHTML = `<div class="warnings">Could not load asset: ${esc(aRes.reason.message)}</div>`; return; }
    const a = aRes.value.data;
    const h = hRes.status === 'fulfilled' ? hRes.value.data : null;
    const sp = a.spread;
    const chg = h?.changePct;
    const devs = (sp?.deviations || []).slice().sort((x, y) => (x.price || 0) - (y.price || 0));
    const maxDev = Math.max(0.25, ...devs.filter((d) => !d.anomaly).map((d) => Math.abs(d.deviationPct || 0)));

    body.innerHTML = `
      <div class="d-head">${a.info?.logo ? `<img src="${esc(a.info.logo)}" alt="">` : `<span class="asset-cell"><span class="av" style="width:44px;height:44px;background:${typeColor(a.type)}">${esc(String(a.symbol).slice(0, 4))}</span></span>`}
        <div><h3 id="dTitle">${esc(a.name)}</h3><div class="sy mono" style="color:var(--muted)">${esc(a.symbol)} · ${typeTag(a.type)}</div></div></div>
      <div class="d-price"><span class="p">${fmtUsd(a.price, { compact: false })}</span>${chg != null ? `<span class="chg ${chg >= 0 ? 'up' : 'dn'} mono">${chg >= 0 ? '▲' : '▼'} ${fmtPct(Math.abs(chg))} 30d</span>` : ''}<span style="color:var(--muted);font-size:12px">average tokenized price</span></div>
      <div class="d-stats">
        <div><div class="l">Tokenized mcap</div><div class="v">${fmtUsd(a.marketCap)}</div></div>
        <div><div class="l">24h volume</div><div class="v">${fmtUsd(a.volume24h)}</div></div>
        <div><div class="l">Spread</div><div class="v" style="color:var(--gold)">${sp?.eligible ? fmtPct(sp.spreadPct) : 'n/a'}</div></div>
      </div>
      ${sp?.eligible ? `<div class="callout"><b>Spread opportunity:</b> buy <b>${esc(sp.cheapest.symbol)}</b> (${esc(sp.cheapest.issuer)}) at ${fmtUsd(sp.cheapest.price, { compact: false })} and sell <b>${esc(sp.richest.symbol)}</b> (${esc(sp.richest.issuer)}) at ${fmtUsd(sp.richest.price, { compact: false })}, a gap of <b>${fmtPct(sp.spreadPct)}</b>. The thinner leg trades ${fmtUsd(sp.capacity24h)} per day.</div>` : ''}
      <div class="d-sec"><h4>30-day average tokenized price</h4>${h && h.points.length > 1 ? lineChart(h.points) : `<div class="empty">${hRes.status === 'rejected' ? esc(hRes.reason.message) : 'Not enough history yet.'}</div>`}</div>
      <div class="d-sec"><h4>Every token, vs. the sibling median price</h4>
        ${devs.length ? devs.map((t) => {
          const d = t.deviationPct || 0, w = Math.min(50, (Math.abs(d) / maxDev) * 50);
          return `<div class="dev ${t.anomaly ? 'anom' : ''}"><div><div class="tk">${esc(t.symbol)}${t.anomaly ? '<span class="warn">⚠ anomaly, excluded</span>' : ''}</div><div class="is">${esc(t.issuer)} · vol ${fmtUsd(t.volume24h)} · mcap ${fmtUsd(t.marketCap)}</div></div>
            <div class="axis"><i style="${d >= 0 ? `left:50%;width:${w}%;background:var(--red)` : `right:50%;width:${w}%;background:var(--green)`}"></i></div>
            <div class="pv">${fmtUsd(t.price, { compact: false })}<br><span style="color:${d >= 0 ? 'var(--red)' : 'var(--green)'}">${d >= 0 ? '+' : ''}${d.toFixed(2)}%</span></div></div>`;
        }).join('') : '<div class="empty">No token breakdown returned for this asset.</div>'}
      </div>
      ${a.tradfi?.length ? `<div class="d-sec"><h4>Traditional markets</h4>${a.tradfi.map((m) => `<div class="dev" style="grid-template-columns:1fr auto"><span>${esc(m.exchange)}</span><span class="mono">${m.url ? `<a href="${esc(m.url)}" target="_blank" rel="noopener">${esc(m.ticker || 'view')}</a>` : esc(m.ticker || '')}</span></div>`).join('')}</div>` : ''}
      ${a.info?.description ? `<div class="d-sec"><h4>About</h4><p class="desc">${esc(a.info.description).slice(0, 900)}</p>${a.info.website ? `<a href="${esc(a.info.website)}" target="_blank" rel="noopener">${esc(a.info.website)}</a>` : ''}</div>` : ''}
      <p class="foot" style="text-align:left">Source: /v5/real-world-assets/quotes/latest, /info, /quotes/historical</p>`;
  }

  function lineChart(points) {
    const W = 580, H = 200, P = { l: 8, r: 58, t: 10, b: 22 };
    const xs = points.map((p) => new Date(p.t).getTime()), ys = points.map((p) => p.price);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const pad = (y1 - y0) * 0.1 || y1 * 0.01 || 1;
    const X = (x) => P.l + ((x - x0) / (x1 - x0 || 1)) * (W - P.l - P.r);
    const Y = (y) => P.t + (1 - (y - (y0 - pad)) / (y1 - y0 + 2 * pad)) * (H - P.t - P.b);
    const d = points.map((p, i) => `${i ? 'L' : 'M'}${X(xs[i]).toFixed(1)} ${Y(p.price).toFixed(1)}`).join(' ');
    const area = `${d} L${X(x1)} ${H - P.b} L${X(x0)} ${H - P.b} Z`;
    let grid = '';
    for (let i = 0; i <= 3; i++) {
      const v = y0 - pad + ((y1 - y0 + 2 * pad) * i) / 3;
      grid += `<line class="gl" x1="${P.l}" x2="${W - P.r}" y1="${Y(v)}" y2="${Y(v)}"/><text class="ax" x="${W - P.r + 6}" y="${Y(v) + 3}">${fmtUsd(v)}</text>`;
    }
    const lbl = (t) => new Date(t).toLocaleDateString('en', { month: 'short', day: 'numeric' });
    const up = ys.at(-1) >= ys[0];
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${up ? '#22d39a' : '#ff5d73'}" stop-opacity=".35"/><stop offset="1" stop-color="${up ? '#22d39a' : '#ff5d73'}" stop-opacity="0"/></linearGradient></defs>
      ${grid}<path class="area" d="${area}"/><path class="line" d="${d}" style="stroke:${up ? 'var(--green)' : 'var(--red)'}"/>
      <circle cx="${X(x1)}" cy="${Y(ys.at(-1))}" r="3.5" fill="${up ? 'var(--green)' : 'var(--red)'}"/>
      <text class="ax" x="${P.l}" y="${H - 6}">${lbl(points[0].t)}</text><text class="ax" x="${W - P.r}" y="${H - 6}" text-anchor="end">${lbl(points.at(-1).t)}</text></svg>`;
  }

  // ---------- events ----------
  $('#refreshBtn').addEventListener('click', load);
  $('#search').addEventListener('input', (e) => { state.q = e.target.value; renderAssets(); });
  $('#minVol').addEventListener('change', (e) => { state.minVol = Number(e.target.value); load(); });
  document.querySelectorAll('#assetTable th[data-k]').forEach((th) => th.addEventListener('click', () => {
    const k = th.dataset.k;
    state.sort = { k, dir: state.sort.k === k ? -state.sort.dir : (k === 'name' || k === 'type' || k === 'mcapRank' ? 1 : -1) };
    renderAssets();
  }));

  load();
  setInterval(load, 120_000); // 2 min: fresh, but gentle on credits (server also caches 60s)
})();
