#!/usr/bin/env node
// RWA Radar MCP server: gives any MCP client (Claude Desktop, Claude Code,
// Cursor, …) live tokenized-RWA data from the CoinMarketCap API.
// Transport: stdio, newline-delimited JSON-RPC 2.0. Zero dependencies.
// IMPORTANT: stdout is the protocol channel, so all logging goes to stderr.
require('../lib/env').loadEnv();
const readline = require('node:readline');
const { RwaService } = require('../lib/service');

const SUPPORTED = ['2025-06-18', '2025-03-26', '2024-11-05'];
const service = new RwaService();
const log = (...a) => process.stderr.write(`[rwa-radar-mcp] ${a.join(' ')}\n`);

const idProps = {
  symbol: { type: 'string', description: 'RWA symbol, e.g. "TSLA", "XAU"' },
  rwa_id: { type: 'integer', description: 'CoinMarketCap RWA id' },
  slug: { type: 'string', description: 'RWA slug, e.g. "tesla"' },
};
const ASSET_TYPES = ['stock', 'commodity', 'currency', 'government_security', 'etf', 'real_estate'];

const round = (v, d = 4) => (typeof v === 'number' && Number.isFinite(v) ? +v.toFixed(d) : v);

const TOOLS = [
  {
    name: 'rwa_market_overview',
    description:
      'Snapshot of the tokenized real-world-asset market from CoinMarketCap: total tokenized market cap, 24h volume, token and issuer counts, issuer concentration (HHI), breakdown by asset class, and the largest assets.',
    inputSchema: {
      type: 'object',
      properties: { asset_type: { type: 'string', enum: ASSET_TYPES, description: 'Optional asset class filter' }, top: { type: 'integer', minimum: 1, maximum: 50, default: 10 } },
    },
    run: async ({ asset_type, top = 10 }) => {
      const o = await service.overview({ assetType: asset_type });
      return {
        mode: o.mode,
        kpis: o.data.kpis,
        by_asset_class: o.data.byType,
        top_assets: o.data.assets
          .slice()
          .sort((a, b) => (b.marketCap || 0) - (a.marketCap || 0))
          .slice(0, top)
          .map((a) => ({ rwa_id: a.rwaId, name: a.name, symbol: a.symbol, type: a.type, avg_token_price: round(a.price), tokenized_market_cap: Math.round(a.marketCap || 0), volume_24h: Math.round(a.volume24h || 0), tokens: a.tokens.length, issuers: a.issuerCount, spread_pct: round(a.spreadPct, 3) })),
        warnings: o.warnings,
      };
    },
  },
  {
    name: 'rwa_spread_scanner',
    description:
      'Find real-world assets whose tokens from different issuers trade at different prices (the "tokenization spread"). Returns the cheapest token to buy, the richest to sell, the spread %, and 24h capacity of the thinner leg. Ignores fees, KYC and market hours.',
    inputSchema: {
      type: 'object',
      properties: {
        min_volume_usd: { type: 'number', default: 1000, description: 'Exclude tokens with less 24h volume than this' },
        min_spread_pct: { type: 'number', default: 0 },
        asset_type: { type: 'string', enum: ASSET_TYPES },
        limit: { type: 'integer', minimum: 1, maximum: 50, default: 10 },
      },
    },
    run: async ({ min_volume_usd = 1000, min_spread_pct = 0, asset_type, limit = 10 }) => {
      const o = await service.overview({ minVolume: min_volume_usd, assetType: asset_type });
      return {
        mode: o.mode,
        disclaimer: 'Indicative only. Not financial advice. Excludes fees, KYC/eligibility, chain bridging and trading hours.',
        opportunities: o.data.spreads
          .filter((s) => s.spreadPct >= min_spread_pct)
          .slice(0, limit)
          .map((s) => ({ ...s, spreadPct: round(s.spreadPct, 3), score: round(s.score, 2), refPrice: round(s.refPrice) })),
      };
    },
  },
  {
    name: 'rwa_data_anomalies',
    description:
      'List tokens whose price disagrees with sibling tokens of the same real-world asset by more than a threshold, with the likely cause (gram vs ounce unit mismatch, unadjusted stock split, stale quote). Use this to sanity-check RWA prices before trusting them.',
    inputSchema: {
      type: 'object',
      properties: { max_deviation_pct: { type: 'number', default: 10 }, limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 } },
    },
    run: async ({ max_deviation_pct = 10, limit = 20 }) => {
      const o = await service.overview({ maxDeviationPct: max_deviation_pct });
      return {
        mode: o.mode,
        total_flagged: o.data.anomalies.length,
        anomalies: o.data.anomalies.slice(0, limit).map((x) => ({ ...x, ratio: round(x.ratio, 3), medianPrice: round(x.medianPrice) })),
      };
    },
  },
  {
    name: 'rwa_asset',
    description: 'Full detail for one real-world asset: average tokenized price, market cap, every token with issuer, price and deviation from the average, TradFi listings and description.',
    inputSchema: { type: 'object', properties: idProps },
    run: async (args) => {
      const r = await service.asset(args);
      const a = r.data;
      return {
        mode: r.mode,
        rwa_id: a.rwaId, name: a.name, symbol: a.symbol, type: a.type, rank: a.rank,
        avg_token_price: round(a.price), tokenized_market_cap: a.marketCap, volume_24h: a.volume24h,
        spread_pct: a.spread.eligible ? round(a.spread.spreadPct, 3) : null,
        tokens: a.spread.deviations.map((t) => ({ symbol: t.symbol, issuer: t.issuer, price: round(t.price), deviation_pct: round(t.deviationPct, 3), market_cap: t.marketCap, volume_24h: t.volume24h })),
        tradfi_markets: a.tradfi,
        info: a.info,
        warnings: r.warnings,
      };
    },
  },
  {
    name: 'rwa_price_history',
    description: 'Daily history of an RWA\'s average tokenized price and tokenized market cap, with % change over the window.',
    inputSchema: { type: 'object', properties: { ...idProps, days: { type: 'integer', minimum: 2, maximum: 365, default: 30 } } },
    run: async ({ days = 30, ...id }) => {
      const r = await service.history(id, { days });
      return { mode: r.mode, ...r.data, changePct: round(r.data.changePct, 3), points: r.data.points.map((p) => ({ ...p, price: round(p.price) })) };
    },
  },
  {
    name: 'rwa_issuers',
    description: 'Leaderboard of RWA token issuers (e.g. Ondo, Backed, Paxos, BlackRock) by tokenized market cap, with share, token count and asset classes.',
    inputSchema: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 100, default: 15 } } },
    run: async ({ limit = 15 }) => {
      const o = await service.overview();
      return { mode: o.mode, hhi: o.data.kpis.issuerHHI, issuers: o.data.issuers.slice(0, limit).map((i) => ({ ...i, share: round(i.share, 2) })) };
    },
  },
  {
    name: 'rwa_search',
    description: 'Search tokenized real-world assets by name, symbol, token symbol (e.g. "PAXG", "TSLAx") or issuer.',
    inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    run: async ({ query }) => {
      const res = await service.search(query, { limit: 10 });
      return res.map((a) => ({ rwa_id: a.rwaId, name: a.name, symbol: a.symbol, type: a.type, tokens: a.tokens.map((t) => `${t.symbol} (${t.issuer})`) }));
    },
  },
];

async function handle(msg) {
  const { id, method, params = {} } = msg;
  switch (method) {
    case 'initialize':
      return {
        protocolVersion: SUPPORTED.includes(params.protocolVersion) ? params.protocolVersion : SUPPORTED[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'rwa-radar', version: '1.0.0' },
        instructions: 'Live tokenized real-world-asset data from the CoinMarketCap API. Use rwa_spread_scanner for cross-issuer price gaps.',
      };
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: TOOLS.map(({ run, ...t }) => t) };
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === params.name);
      if (!tool) throw Object.assign(new Error(`Unknown tool: ${params.name}`), { code: -32602 });
      try {
        const out = await tool.run(params.arguments || {});
        return { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }], isError: false };
      } catch (e) {
        // Tool errors are reported in-band so the model can react to them.
        return { content: [{ type: 'text', text: `Error: ${e.message}${e.errorCode ? ` (CMC error_code ${e.errorCode})` : ''}` }], isError: true };
      }
    }
    default:
      if (id === undefined) return undefined; // notification (e.g. notifications/initialized)
      throw Object.assign(new Error(`Method not found: ${method}`), { code: -32601 });
  }
}

function write(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

function start() {
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', async (line) => {
    if (!line.trim()) return;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    }
    try {
      const result = await handle(msg);
      if (msg.id !== undefined && result !== undefined) write({ jsonrpc: '2.0', id: msg.id, result });
    } catch (e) {
      if (msg.id !== undefined) write({ jsonrpc: '2.0', id: msg.id, error: { code: e.code || -32603, message: e.message } });
    }
  });
  log(`ready (mode: ${service.mode})`);
}

if (require.main === module) start();
module.exports = { handle, TOOLS };
