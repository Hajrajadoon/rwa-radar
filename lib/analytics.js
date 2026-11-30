// Pure analytics over CMC RWA responses. No I/O — fully unit-tested.
//
// Core idea: one real-world asset (e.g. Tesla stock, gold, US T-bills) is
// often tokenized by SEVERAL issuers on several chains. Each token trades at
// its own price. The gap between the cheapest and the most expensive token
// for the same underlying is the "tokenization spread", a signal for
// arbitrage, peg health and issuer quality that no single chart shows.

const num = (v) => {
  const n = typeof v === 'string' ? Number(v) : v;
  return Number.isFinite(n) ? n : null;
};

/** Pick the USD (or first) quote object and merge with top-level fields. */
function pickQuote(asset, convert = 'USD') {
  const quotes = Array.isArray(asset?.quotes) ? asset.quotes : [];
  const q =
    quotes.find((x) => (x.symbol || x.convert_symbol) === convert) || quotes[0] || {};
  return {
    price: num(asset.average_tokenized_price) ?? num(q.average_tokenized_price),
    marketCap: num(asset.tokenized_market_cap) ?? num(q.tokenized_market_cap),
    volume24h: num(asset.tokenized_volume_24h) ?? num(q.tokenized_volume_24h),
    lastUpdated: asset.last_updated || q.last_updated || null,
  };
}

/** Normalize one rwa_assets[] entry (from assets/list or quotes/latest). */
function normalizeAsset(raw) {
  const q = pickQuote(raw);
  const tokens = (Array.isArray(raw.tokens) ? raw.tokens : [])
    .map((t) => ({
      symbol: t.symbol,
      name: t.name,
      cryptoId: t.crypto_id ?? null,
      issuerId: t.issuer_id ?? null,
      issuer: t.issuer_name || 'Unknown issuer',
      price: num(t.price),
      marketCap: num(t.market_cap),
      volume24h: num(t.volume_24h),
    }))
    .filter((t) => t.symbol);
  const tradfi = (Array.isArray(raw.tradfi_markets) ? raw.tradfi_markets : []).map((m) => ({
    exchange: m.exchange?.name || m.exchange?.slug || 'Exchange',
    ticker: m.ticker || null,
    url: m.market_url || null,
  }));
  return {
    rwaId: raw.rwa_id,
    name: raw.name,
    symbol: raw.symbol,
    slug: raw.slug,
    type: raw.asset_type || 'other',
    rank: num(raw.rwa_rank),
    hasTokens: Boolean(raw.has_tokens ?? tokens.length),
    ...q,
    tokens,
    tradfi,
  };
}

/**
 * Tokenization spread for one asset.
 * @param {object} asset normalized asset
 * @param {object} opts  minVolume: ignore illiquid tokens (USD 24h volume)
 */
function median(values) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/**
 * Classify a token whose price is far from its siblings. Real-world data has
 * tokens quoted per gram vs per ounce, tokens not adjusted for stock splits,
 * and stale/pre-IPO quotes. These are NOT arbitrage and must be excluded.
 */
function anomalyReason(ratio) {
  const near = (x) => Math.abs(ratio / x - 1) < 0.08;
  if (near(1 / 31.1035) || near(31.1035)) return 'Unit mismatch (gram vs troy ounce)';
  for (const k of [2, 3, 4, 5, 10, 20, 25, 50, 100]) {
    if (near(k) || near(1 / k)) return `Price off by ~${k}× (unadjusted split or different unit)`;
  }
  return ratio > 1 ? 'Priced far above sibling tokens (stale or illiquid quote)' : 'Priced far below sibling tokens (stale or illiquid quote)';
}

function computeSpread(asset, { minVolume = 0, maxDeviationPct = 10 } = {}) {
  const priced = asset.tokens.filter((t) => t.price && t.price > 0);
  // Robust reference: median of all priced tokens (immune to one bad quote).
  // With only 2 tokens the median is just their midpoint, so fall back to
  // CMC's own average tokenized price to decide which one is off.
  const med = priced.length >= 3 ? median(priced.map((t) => t.price)) : asset.price || median(priced.map((t) => t.price));
  const outliers = [];
  const clean = [];
  for (const t of priced) {
    const ratio = med ? t.price / med : 1;
    if (priced.length >= 2 && Math.abs(ratio - 1) * 100 > maxDeviationPct) {
      outliers.push({ ...t, medianPrice: med, ratio, reason: anomalyReason(ratio) });
    } else clean.push(t);
  }
  const outlierSet = new Set(outliers.map((o) => o.symbol + '|' + o.issuer));
  const liquid = clean.filter((t) => (t.volume24h || 0) >= minVolume);
  const pool = liquid.length >= 2 ? liquid : [];
  const deviations = priced.map((t) => ({
    ...t,
    deviationPct: deviation(t.price, med ?? asset.price),
    anomaly: outlierSet.has(t.symbol + '|' + t.issuer),
  }));
  if (pool.length < 2) {
    return {
      rwaId: asset.rwaId,
      eligible: false,
      tokenCount: priced.length,
      liquidCount: liquid.length,
      spreadPct: 0,
      cheapest: null,
      richest: null,
      medianPrice: med,
      outliers,
      deviations,
    };
  }
  let cheapest = pool[0];
  let richest = pool[0];
  for (const t of pool) {
    if (t.price < cheapest.price) cheapest = t;
    if (t.price > richest.price) richest = t;
  }
  const spreadPct = ((richest.price - cheapest.price) / cheapest.price) * 100;
  // Capacity: the thinner leg limits how much of the spread is actually capturable.
  const capacity = Math.min(cheapest.volume24h || 0, richest.volume24h || 0);
  return {
    rwaId: asset.rwaId,
    eligible: true,
    tokenCount: priced.length,
    liquidCount: liquid.length,
    spreadPct,
    cheapest,
    richest,
    capacity24h: capacity,
    // Rough "opportunity" score: spread weighted by log liquidity of the thin leg.
    score: spreadPct * Math.log10(1 + capacity),
    medianPrice: med,
    outliers,
    deviations,
  };
}

function deviation(price, ref) {
  if (!price || !ref) return null;
  return (price / ref - 1) * 100;
}

/** Concentration of supply across issuers (Herfindahl–Hirschman index, 0–10000). */
function hhi(shares) {
  const total = shares.reduce((a, b) => a + b, 0);
  if (!total) return 0;
  return Math.round(shares.reduce((acc, s) => acc + ((s / total) * 100) ** 2, 0));
}

/** Aggregate tokens across all assets by issuer, enriched with issuers/list metadata. */
function aggregateIssuers(assets, issuersMeta = []) {
  const meta = new Map();
  for (const i of issuersMeta) {
    meta.set(i.issuer_id, i);
    if (i.name) meta.set(`name:${i.name.toLowerCase()}`, i);
  }
  const byIssuer = new Map();
  for (const a of assets) {
    for (const t of a.tokens) {
      const key = t.issuerId || `name:${t.issuer.toLowerCase()}`;
      if (!byIssuer.has(key)) {
        const m = meta.get(t.issuerId) || meta.get(`name:${t.issuer.toLowerCase()}`) || {};
        byIssuer.set(key, {
          issuerId: t.issuerId || m.issuer_id || null,
          name: m.name || t.issuer,
          website: m.website || null,
          logo: m.logo || null,
          listedTokens: num(m.num_tokens),
          marketCap: 0,
          volume24h: 0,
          tokens: 0,
          assets: new Set(),
          types: new Set(),
        });
      }
      const row = byIssuer.get(key);
      row.marketCap += t.marketCap || 0;
      row.volume24h += t.volume24h || 0;
      row.tokens += 1;
      row.assets.add(a.symbol);
      row.types.add(a.type);
    }
  }
  const totalCap = [...byIssuer.values()].reduce((s, r) => s + r.marketCap, 0) || 1;
  return [...byIssuer.values()]
    .map((r) => ({
      ...r,
      assets: [...r.assets],
      types: [...r.types],
      share: (r.marketCap / totalCap) * 100,
    }))
    .sort((a, b) => b.marketCap - a.marketCap);
}

/** Totals grouped by asset_type. */
function breakdownByType(assets) {
  const map = new Map();
  for (const a of assets) {
    const r = map.get(a.type) || { type: a.type, marketCap: 0, volume24h: 0, count: 0 };
    r.marketCap += a.marketCap || 0;
    r.volume24h += a.volume24h || 0;
    r.count += 1;
    map.set(a.type, r);
  }
  return [...map.values()].sort((a, b) => b.marketCap - a.marketCap);
}

/** Build the full dashboard payload from raw CMC responses. */
function buildOverview({ listBody, quotesBodies = [], issuersBody, minVolume = 1000, maxDeviationPct = 10 }) {
  const listed = (listBody?.data?.rwa_assets || []).map(normalizeAsset);
  // quotes/latest carries tokens[] and tradfi_markets[]; merge by rwa_id.
  const detail = new Map();
  for (const body of quotesBodies) {
    for (const raw of body?.data?.rwa_assets || []) detail.set(raw.rwa_id, normalizeAsset(raw));
  }
  const assets = listed.map((a) => {
    const d = detail.get(a.rwaId);
    if (!d) return a;
    return {
      ...a,
      tokens: d.tokens,
      tradfi: d.tradfi,
      price: a.price ?? d.price,
      marketCap: a.marketCap ?? d.marketCap,
      volume24h: a.volume24h ?? d.volume24h,
    };
  });

  // Our own market-cap rank (CMC's rwa_rank is not a market-cap ordering).
  [...assets]
    .sort((x, y) => (y.marketCap || 0) - (x.marketCap || 0))
    .forEach((a, i) => (a.mcapRank = i + 1));

  const spreads = assets.map((a) => ({ asset: a, spread: computeSpread(a, { minVolume, maxDeviationPct }) }));
  const anomalies = spreads
    .flatMap(({ asset, spread }) =>
      spread.outliers.map((o) => ({
        rwaId: asset.rwaId,
        assetSymbol: asset.symbol,
        assetName: asset.name,
        type: asset.type,
        token: o.symbol,
        issuer: o.issuer,
        price: o.price,
        medianPrice: o.medianPrice,
        ratio: o.ratio,
        reason: o.reason,
        marketCap: o.marketCap,
        volume24h: o.volume24h,
      }))
    )
    .sort((a, b) => Math.abs(Math.log(b.ratio)) - Math.abs(Math.log(a.ratio)));
  const ranked = spreads
    .filter((s) => s.spread.eligible)
    .sort((x, y) => y.spread.spreadPct - x.spread.spreadPct);

  const issuers = aggregateIssuers(assets, issuersBody?.data?.issuers || []);
  const totals = assets.reduce(
    (t, a) => ({ marketCap: t.marketCap + (a.marketCap || 0), volume24h: t.volume24h + (a.volume24h || 0) }),
    { marketCap: 0, volume24h: 0 }
  );
  const tokenCount = assets.reduce((n, a) => n + a.tokens.length, 0);
  const multiIssuer = assets.filter((a) => new Set(a.tokens.map((t) => t.issuer)).size > 1).length;

  return {
    kpis: {
      totalMarketCap: totals.marketCap,
      totalVolume24h: totals.volume24h,
      assetCount: num(listBody?.data?.total_size) ?? assets.length,
      trackedAssets: assets.length,
      tokenCount,
      issuerCount: issuers.length,
      multiIssuerAssets: multiIssuer,
      issuerHHI: hhi(issuers.map((i) => i.marketCap)),
      anomalyCount: anomalies.length,
      widestSpread: ranked[0]
        ? { symbol: ranked[0].asset.symbol, name: ranked[0].asset.name, spreadPct: ranked[0].spread.spreadPct }
        : null,
    },
    byType: breakdownByType(assets),
    assets: spreads.map(({ asset, spread }) => ({
      ...asset,
      spreadPct: spread.eligible ? spread.spreadPct : null,
      issuerCount: new Set(asset.tokens.map((t) => t.issuer)).size,
    })),
    spreads: ranked.map(({ asset, spread }) => ({
      rwaId: asset.rwaId,
      symbol: asset.symbol,
      name: asset.name,
      type: asset.type,
      refPrice: asset.price,
      spreadPct: spread.spreadPct,
      capacity24h: spread.capacity24h,
      score: spread.score,
      tokenCount: spread.tokenCount,
      buy: pickTok(spread.cheapest),
      sell: pickTok(spread.richest),
    })),
    issuers,
    anomalies,
  };
}

const pickTok = (t) =>
  t && { symbol: t.symbol, issuer: t.issuer, price: t.price, volume24h: t.volume24h };

/** Normalize quotes/historical into a simple series. */
function normalizeHistory(body) {
  const a = body?.data?.rwa_assets?.[0] || (Array.isArray(body?.data) ? body.data[0] : null);
  if (!a) return { points: [] };
  const points = (a.quotes || [])
    .map((q) => ({
      t: q.timestamp,
      price: num(q.average_tokenized_price),
      marketCap: num(q.tokenized_market_cap),
      volume24h: num(q.tokenized_volume_24h),
    }))
    .filter((p) => p.t && p.price !== null)
    .sort((x, y) => new Date(x.t) - new Date(y.t));
  const first = points[0]?.price;
  const last = points.at(-1)?.price;
  return {
    rwaId: a.rwa_id,
    symbol: a.symbol,
    name: a.name,
    points,
    changePct: first && last ? (last / first - 1) * 100 : null,
  };
}

module.exports = {
  pickQuote,
  normalizeAsset,
  computeSpread,
  aggregateIssuers,
  breakdownByType,
  buildOverview,
  normalizeHistory,
  hhi,
  median,
  anomalyReason,
};
