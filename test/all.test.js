// Run: npm test   (node --test, no dependencies)
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { computeSpread, normalizeAsset, buildOverview, hhi, normalizeHistory, aggregateIssuers } = require('../lib/analytics');
const { CmcClient, CmcError } = require('../lib/cmc');
const { RwaService } = require('../lib/service');

const tok = (symbol, issuer, price, volume_24h = 1e6, market_cap = 1e7) => ({ symbol, issuer_name: issuer, issuer_id: issuer.toLowerCase(), price, volume_24h, market_cap });
const rawAsset = (over = {}) => ({
  rwa_id: 1, name: 'Tesla', symbol: 'TSLA', slug: 'tesla', asset_type: 'stock', rwa_rank: 1, has_tokens: true,
  quotes: [{ symbol: 'USD', average_tokenized_price: 100, tokenized_market_cap: 3e7, tokenized_volume_24h: 3e6 }],
  tokens: [tok('A', 'Ondo', 99), tok('B', 'Backed', 101), tok('C', 'Dinari', 100)],
  ...over,
});

test('normalizeAsset reads quote from quotes[] when top-level fields are absent', () => {
  const a = normalizeAsset(rawAsset());
  assert.equal(a.price, 100);
  assert.equal(a.marketCap, 3e7);
  assert.equal(a.tokens.length, 3);
  assert.equal(a.tokens[0].issuer, 'Ondo');
});

test('normalizeAsset prefers top-level fields and tolerates missing arrays', () => {
  const a = normalizeAsset({ rwa_id: 2, name: 'X', symbol: 'X', average_tokenized_price: '5.5' });
  assert.equal(a.price, 5.5);
  assert.deepEqual(a.tokens, []);
  assert.equal(a.type, 'other');
});

test('computeSpread finds cheapest/richest and % gap', () => {
  const s = computeSpread(normalizeAsset(rawAsset()));
  assert.equal(s.eligible, true);
  assert.equal(s.cheapest.symbol, 'A');
  assert.equal(s.richest.symbol, 'B');
  assert.ok(Math.abs(s.spreadPct - (2 / 99) * 100) < 1e-9);
  assert.equal(s.deviations.length, 3);
});

test('computeSpread excludes illiquid tokens and needs 2+ tokens', () => {
  const a = normalizeAsset(rawAsset({ tokens: [tok('A', 'Ondo', 99), tok('B', 'Backed', 101, 10)] }));
  assert.equal(computeSpread(a, { minVolume: 1000 }).eligible, false);
  assert.equal(computeSpread(a, { minVolume: 0 }).eligible, true);
  assert.equal(computeSpread(normalizeAsset(rawAsset({ tokens: [] }))).eligible, false);
});

test('computeSpread ignores zero/null prices', () => {
  const a = normalizeAsset(rawAsset({ tokens: [tok('A', 'Ondo', 0), tok('B', 'Backed', null), tok('C', 'X', 100)] }));
  assert.equal(computeSpread(a).eligible, false);
});

test('hhi: monopoly = 10000, equal split of 4 = 2500, empty = 0', () => {
  assert.equal(hhi([5]), 10000);
  assert.equal(hhi([1, 1, 1, 1]), 2500);
  assert.equal(hhi([]), 0);
});

test('aggregateIssuers sums across assets and merges metadata', () => {
  const assets = [normalizeAsset(rawAsset()), normalizeAsset(rawAsset({ rwa_id: 2, symbol: 'XAU', asset_type: 'commodity', tokens: [tok('PAXG', 'Ondo', 2000, 1, 5e7)] }))];
  const out = aggregateIssuers(assets, [{ issuer_id: 'ondo', name: 'Ondo Finance', logo: 'l.png', num_tokens: 9 }]);
  const ondo = out.find((i) => i.issuerId === 'ondo');
  assert.equal(ondo.name, 'Ondo Finance');
  assert.equal(ondo.tokens, 2);
  assert.deepEqual(ondo.types.sort(), ['commodity', 'stock']);
  assert.equal(out[0].issuerId, 'ondo'); // largest first
  assert.ok(Math.abs(out.reduce((s, i) => s + i.share, 0) - 100) < 1e-9);
});

test('buildOverview merges list + quotes/latest by rwa_id', () => {
  const list = { data: { total_size: 2, rwa_assets: [{ ...rawAsset(), tokens: undefined }, { ...rawAsset({ rwa_id: 9, symbol: 'SOLO', tokens: undefined }) }] } };
  const quotes = [{ data: { rwa_assets: [rawAsset()] } }];
  const o = buildOverview({ listBody: list, quotesBodies: quotes, issuersBody: null, minVolume: 0 });
  assert.equal(o.kpis.assetCount, 2);
  assert.equal(o.kpis.tokenCount, 3);
  assert.equal(o.spreads.length, 1);
  assert.equal(o.spreads[0].buy.symbol, 'A');
  assert.equal(o.kpis.widestSpread.symbol, 'TSLA');
  assert.equal(o.assets.find((a) => a.rwaId === 9).spreadPct, null);
});

test('buildOverview handles empty / malformed bodies without throwing', () => {
  const o = buildOverview({ listBody: {}, quotesBodies: [null], issuersBody: undefined });
  assert.equal(o.assets.length, 0);
  assert.equal(o.kpis.widestSpread, null);
});

test('normalizeHistory sorts points and computes change', () => {
  const h = normalizeHistory({ data: { rwa_assets: [{ rwa_id: 1, symbol: 'T', quotes: [
    { timestamp: '2026-01-02T00:00:00Z', average_tokenized_price: 110 },
    { timestamp: '2026-01-01T00:00:00Z', average_tokenized_price: 100 },
  ] }] } });
  assert.equal(h.points[0].price, 100);
  assert.ok(Math.abs(h.changePct - 10) < 1e-9);
  assert.deepEqual(normalizeHistory({}).points, []);
});

// ---------- CMC client with mocked fetch ----------
function mockFetch(responder) {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url: String(url), init });
    const { status = 200, body } = responder(String(url), calls.length);
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  f.calls = calls;
  return f;
}

test('CmcClient sends key header, caches, and counts credits', async () => {
  const f = mockFetch(() => ({ body: { status: { error_code: 0, credit_count: 2, elapsed: 7 }, data: { ok: 1 } } }));
  const c = new CmcClient({ apiKey: 'k', fetchImpl: f });
  await c.get('/v5/real-world-assets/map', { limit: 5 });
  await c.get('/v5/real-world-assets/map', { limit: 5 });
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].init.headers['X-CMC_PRO_API_KEY'], 'k');
  assert.match(f.calls[0].url, /limit=5/);
  assert.equal(c.stats.creditsUsed, 2);
  assert.equal(c.stats.cacheHits, 1);
  assert.equal(c.log[0].endpoint, '/v5/real-world-assets/map');
  assert.ok(!JSON.stringify(c.log).includes('"k"'));
});

test('CmcClient surfaces CMC error_code / message', async () => {
  const f = mockFetch(() => ({ status: 403, body: { status: { error_code: 1014, error_message: 'Lookback exceeds plan' } } }));
  const c = new CmcClient({ apiKey: 'k', fetchImpl: f });
  await assert.rejects(c.get('/v5/x'), (e) => e instanceof CmcError && e.errorCode === 1014 && e.httpStatus === 403 && /Lookback/.test(e.message));
});

test('CmcClient refuses to call without a key', async () => {
  await assert.rejects(new CmcClient({ apiKey: '' }).get('/v5/x'), /CMC_API_KEY/);
});

test('CmcClient.buildUrl drops empty params and joins arrays', () => {
  const u = CmcClient.buildUrl('/v5/a', { rwa_id: [1, 2, 3], asset_type: undefined, sort: '' });
  assert.equal(u.search, '?rwa_id=1%2C2%2C3');
});

// ---------- live-mode service end to end against doc-shaped fixtures ----------
test('RwaService live pipeline: list → quotes/latest → issuers', async () => {
  const f = mockFetch((url) => {
    const s = { error_code: 0, credit_count: 1 };
    if (url.includes('/assets/list')) return { body: { status: s, data: { total_size: 1, has_more: false, rwa_assets: [{ ...rawAsset(), tokens: undefined }] } } };
    if (url.includes('/quotes/latest')) return { body: { status: s, data: { rwa_assets: [rawAsset()] } } };
    if (url.includes('/issuers/list')) return { status: 500, body: { status: { error_code: 500, error_message: 'boom' } } };
    return { status: 404, body: {} };
  });
  const svc = new RwaService({ client: new CmcClient({ apiKey: 'k', fetchImpl: f }) });
  const o = await svc.overview({ minVolume: 0 });
  assert.equal(o.mode, 'live');
  assert.equal(o.data.spreads[0].symbol, 'TSLA');
  assert.equal(o.warnings.length, 1); // issuers failure is non-fatal
  assert.match(f.calls[1].url, /rwa_id=1/);
});

test('RwaService demo mode works with no key', async () => {
  const svc = new RwaService({ client: new CmcClient({ apiKey: '' }) });
  assert.equal(svc.mode, 'demo');
  const o = await svc.overview();
  assert.ok(o.data.assets.length > 5);
  const a = await svc.asset({ symbol: 'xau' });
  assert.equal(a.data.symbol, 'XAU');
  const h = await svc.history({ symbol: 'XAU' }, { days: 30 });
  assert.equal(h.data.points.length, 31);
  assert.ok(Math.abs(h.data.points.at(-1).price - a.data.price) < 1e-9);
  await assert.rejects(svc.asset({ symbol: 'NOPE' }), /not found/);
  await assert.rejects(svc.asset({}), /Provide rwa_id/);
});

// ---------- MCP server over stdio ----------
test('MCP server: initialize, tools/list, tools/call', async () => {
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'mcp', 'server.js')], { env: { ...process.env, CMC_API_KEY: '', DEMO: '1' } });
  const pending = new Map();
  let buf = '';
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      const m = JSON.parse(line);
      pending.get(m.id)?.(m);
    }
  });
  let n = 0;
  const rpc = (method, params) => new Promise((resolve) => { const id = ++n; pending.set(id, resolve); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
  try {
    const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    assert.equal(init.result.serverInfo.name, 'rwa-radar');
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    const list = await rpc('tools/list', {});
    assert.ok(list.result.tools.length >= 6);
    for (const t of list.result.tools) assert.equal(t.inputSchema.type, 'object');
    const call = await rpc('tools/call', { name: 'rwa_spread_scanner', arguments: { limit: 3 } });
    const out = JSON.parse(call.result.content[0].text);
    assert.equal(out.opportunities.length, 3);
    const bad = await rpc('tools/call', { name: 'rwa_asset', arguments: { symbol: 'NOPE' } });
    assert.equal(bad.result.isError, true);
    const missing = await rpc('nope/method', {});
    assert.equal(missing.error.code, -32601);
  } finally {
    child.kill();
  }
});

// ---------- HTTP server ----------
test('HTTP server serves API + static and blocks traversal', async () => {
  delete require.cache[require.resolve('../server')];
  process.env.DEMO = '1';
  const { server } = require('../server');
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const o = await (await fetch(`${base}/api/overview`)).json();
    assert.ok(o.data.kpis.totalMarketCap > 0);
    const home = await fetch(`${base}/`);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /One asset\./);
    const app = await fetch(`${base}/app.html`);
    assert.equal(app.status, 200);
    assert.match(await app.text(), /Tokenization Spread Scanner/);
    for (const f of ['landing.js', 'landing.css', 'app.js', 'styles.css', 'logo.svg', 'logo-mark.svg', 'favicon.svg']) {
      assert.equal((await fetch(`${base}/${f}`)).status, 200, f);
    }
    assert.equal((await fetch(`${base}/api/asset`)).status, 400);
    assert.equal((await fetch(`${base}/api/asset?symbol=NOPE`)).status, 404);
    assert.notEqual((await fetch(`${base}/%2e%2e/package.json`)).status, 200);
  } finally {
    server.close();
  }
});

// ---------- anomaly detector, using cases seen in live CMC data ----------
test('anomaly: gram-priced gold token is excluded and labelled', () => {
  const a = normalizeAsset(rawAsset({ symbol: 'GOLD', average_tokenized_price: 3646, tokens: [
    tok('XAUT', 'Tether', 3640), tok('PAXG', 'Paxos', 3648), tok('XAUM', 'Matrixdock', 3650), tok('VNXAU', 'VNX', 116.12),
  ] }));
  const s = computeSpread(a);
  assert.equal(s.outliers.length, 1);
  assert.equal(s.outliers[0].symbol, 'VNXAU');
  assert.match(s.outliers[0].reason, /gram/);
  assert.ok(s.spreadPct < 1, `clean spread should be small, got ${s.spreadPct}`);
});

test('anomaly: 2-token asset with unadjusted 10:1 split uses CMC average as reference', () => {
  const a = normalizeAsset(rawAsset({ symbol: 'NFLX', average_tokenized_price: 60.476, quotes: [], tokens: [tok('NFLXB', 'bStocks', 60.579), tok('NFLXon', 'Ondo', 602.08)] }));
  const s = computeSpread(a);
  assert.equal(s.eligible, false);
  assert.deepEqual(s.outliers.map((o) => o.symbol), ['NFLXon']);
  assert.match(s.outliers[0].reason, /10×/);
});

test('buildOverview exposes anomalies, mcapRank, and keeps them out of spreads', () => {
  const gold = rawAsset({ rwa_id: 7, symbol: 'GOLD', tokenized_market_cap: 9e9, average_tokenized_price: 3646, tokens: [tok('A', 'x', 3640), tok('B', 'y', 3650), tok('C', 'z', 3645), tok('G', 'VNX', 117)] });
  const o = buildOverview({ listBody: { data: { rwa_assets: [rawAsset(), gold] } }, quotesBodies: [{ data: { rwa_assets: [rawAsset(), gold] } }], minVolume: 0 });
  assert.equal(o.kpis.anomalyCount, 1);
  assert.equal(o.anomalies[0].token, 'G');
  assert.ok(o.spreads.every((s) => s.spreadPct < 5));
  assert.equal(o.assets.find((a) => a.rwaId === 7).mcapRank, 1);
});

// ---------- .env loader robustness (Windows quirks) ----------
test('env loader: empty duplicate key, BOM, CRLF, UTF-16, quotes, export', () => {
  const { parseEnv, decode } = require('../lib/env');
  assert.equal(parseEnv('CMC_API_KEY=\r\nPORT=3000\r\nCMC_API_KEY=abc123\r\n').CMC_API_KEY, 'abc123');
  assert.equal(parseEnv('CMC_API_KEY=abc\nCMC_API_KEY=\n').CMC_API_KEY, 'abc');
  assert.equal(parseEnv('export CMC_API_KEY = "abc"  ').CMC_API_KEY, 'abc');
  assert.equal(parseEnv('# CMC_API_KEY=nope').CMC_API_KEY, undefined);
  assert.equal(parseEnv(decode(Buffer.from('﻿CMC_API_KEY=bom', 'utf8'))).CMC_API_KEY, 'bom');
  const u16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('CMC_API_KEY=wide\r\n', 'utf16le')]);
  assert.equal(parseEnv(decode(u16)).CMC_API_KEY, 'wide');
  assert.equal(parseEnv(decode(Buffer.from('CMC_API_KEY=nobom', 'utf16le'))).CMC_API_KEY, 'nobom');
});

test('anomaly: 19% stale quote (live TQQQX case) is filtered at the 10% default', () => {
  const a = normalizeAsset(rawAsset({ symbol: 'TQQQ', average_tokenized_price: 49.976, quotes: [], tokens: [
    tok('TQQQon', 'Ondo', 50.503), tok('TQQQB', 'bStocks', 49.9), tok('TQQQX', 'Backed', 40.669), tok('rTQQQ', 'Reality', 50.1),
  ] }));
  const s = computeSpread(a);
  assert.deepEqual(s.outliers.map((o) => o.symbol), ['TQQQX']);
  assert.ok(s.spreadPct < 2, `expected clean spread < 2%, got ${s.spreadPct}`);
});
