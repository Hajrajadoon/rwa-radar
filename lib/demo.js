// DEMO MODE fixtures. Used ONLY when no CMC_API_KEY is configured, so anyone
// can open the dashboard instantly. Values are ILLUSTRATIVE, not market data,
// and the UI shows a clear "DEMO DATA" badge. Shapes mirror the real CMC v5
// responses so the exact same analytics pipeline runs in both modes.

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

const ASSETS = [
  ['Tesla', 'TSLA', 'stock', 352, [['TSLAon', 'Ondo Global Markets'], ['TSLAx', 'Backed Finance'], ['dTSLA', 'Dinari']]],
  ['NVIDIA', 'NVDA', 'stock', 181, [['NVDAon', 'Ondo Global Markets'], ['NVDAx', 'Backed Finance'], ['dNVDA', 'Dinari']]],
  ['Apple', 'AAPL', 'stock', 231, [['AAPLon', 'Ondo Global Markets'], ['AAPLx', 'Backed Finance']]],
  ['Coinbase', 'COIN', 'stock', 318, [['COINon', 'Ondo Global Markets'], ['COINx', 'Backed Finance']]],
  ['Strategy', 'MSTR', 'stock', 341, [['MSTRon', 'Ondo Global Markets'], ['MSTRx', 'Backed Finance'], ['dMSTR', 'Dinari']]],
  ['Gold', 'XAU', 'commodity', 2650, [['PAXG', 'Paxos'], ['XAUT', 'Tether Gold'], ['XAUm', 'Matrixdock'], ['VNXAU', 'VNX', 1 / 31.1035]]],
  ['Silver', 'XAG', 'commodity', 31, [['KAG', 'Kinesis'], ['XAGx', 'Backed Finance']]],
  ['US Treasury Bills', 'USTBILL', 'government_security', 1.0, [['BUIDL', 'BlackRock'], ['BENJI', 'Franklin Templeton'], ['USTB', 'Superstate'], ['OUSG', 'Ondo Finance']]],
  ['SPDR S&P 500 ETF', 'SPY', 'etf', 598, [['SPYon', 'Ondo Global Markets'], ['SPYx', 'Backed Finance']]],
  ['Invesco QQQ', 'QQQ', 'etf', 512, [['QQQon', 'Ondo Global Markets'], ['QQQx', 'Backed Finance']]],
  ['Euro', 'EUR', 'currency', 1.05, [['EURC', 'Circle'], ['EURCV', 'SG Forge']]],
  ['Manhattan Residential Index', 'NYRE', 'real_estate', 104, [['RNYC', 'RealT']]],
];

function demoBodies() {
  const r = rng(42);
  const now = new Date().toISOString();
  const status = { timestamp: now, error_code: 0, error_message: null, elapsed: 0, credit_count: 0, notice: 'DEMO' };
  const issuerIds = new Map();
  const issuerId = (name) => {
    if (!issuerIds.has(name)) issuerIds.set(name, (issuerIds.size + 1).toString(16).padStart(24, 'a'));
    return issuerIds.get(name);
  };

  const quoteAssets = ASSETS.map(([name, symbol, type, px, toks], i) => {
    const tokens = toks.map(([tsym, issuer, unit = 1], j) => {
      const dev = (r() - 0.5) * (type === 'government_security' ? 0.004 : 0.018) * (j === 2 ? 2.4 : 1);
      const cap = (type === 'government_security' ? 4e8 : type === 'commodity' ? 6e8 : 3e7) * (0.2 + r());
      return {
        symbol: tsym,
        name: `${name} (${issuer})`,
        price: +(px * unit * (1 + dev)).toFixed(px * unit < 10 ? 4 : 2),
        crypto_id: 90000 + i * 10 + j,
        issuer_id: issuerId(issuer),
        issuer_name: issuer,
        market_cap: Math.round(cap),
        volume_24h: Math.round(cap * (0.005 + r() * 0.08)),
        _unit: unit,
      };
    });
    const mc = tokens.reduce((s, t) => s + t.market_cap, 0);
    const vol = tokens.reduce((s, t) => s + t.volume_24h, 0);
    const avg = tokens.reduce((s, t) => s + (t.price / t._unit) * t.market_cap, 0) / mc;
    tokens.forEach((t) => delete t._unit);
    const q = { symbol: 'USD', average_tokenized_price: avg, tokenized_market_cap: mc, tokenized_volume_24h: vol, last_updated: now };
    return {
      rwa_id: 1000 + i,
      name,
      symbol,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      asset_type: type,
      has_tokens: true,
      quotes: [q],
      average_tokenized_price: avg,
      tokenized_market_cap: mc,
      tokenized_volume_24h: vol,
      last_updated: now,
      tokens,
      tradfi_markets:
        type === 'stock' || type === 'etf'
          ? [{ exchange: { name: 'NASDAQ', slug: 'nasdaq', exchange_id: 1 }, ticker: symbol, market_url: null }]
          : [],
    };
  });

  quoteAssets.sort((a, b) => b.tokenized_market_cap - a.tokenized_market_cap).forEach((a, i) => (a.rwa_rank = i + 1));
  const listAssets = quoteAssets.map(({ tokens, tradfi_markets, ...rest }) => rest);

  return {
    listBody: { status, data: { total_size: listAssets.length, has_more: false, rwa_assets: listAssets } },
    quotesBodies: [{ status, data: { rwa_assets: quoteAssets } }],
    issuersBody: {
      status,
      data: {
        issuers: [...issuerIds].map(([name, id]) => ({
          name,
          issuer_id: id,
          website: null,
          logo: null,
          num_tokens: quoteAssets.flatMap((a) => a.tokens).filter((t) => t.issuer_name === name).length,
        })),
      },
    },
  };
}

function demoHistory(rwaId, days = 30) {
  const { quotesBodies } = demoBodies();
  const a = quotesBodies[0].data.rwa_assets.find((x) => String(x.rwa_id) === String(rwaId)) || quotesBodies[0].data.rwa_assets[0];
  const r = rng(Number(a.rwa_id));
  // Random walk backwards from today's value so the series ends exactly at "now".
  let p = a.average_tokenized_price;
  let mc = a.tokenized_market_cap;
  const vol = a.asset_type === 'government_security' ? 0.0004 : 0.022;
  const quotes = [];
  for (let d = 0; d <= days; d++) {
    quotes.unshift({
      timestamp: new Date(Date.now() - d * 86400e3).toISOString(),
      convert_symbol: 'USD',
      average_tokenized_price: p,
      tokenized_market_cap: mc,
      tokenized_volume_24h: mc * 0.03,
    });
    p /= 1 + (r() - 0.46) * vol;
    mc /= 1 + (r() - 0.35) * 0.03;
  }
  return { status: { error_code: 0, credit_count: 0 }, data: { rwa_assets: [{ ...a, quotes }] } };
}

module.exports = { demoBodies, demoHistory };
