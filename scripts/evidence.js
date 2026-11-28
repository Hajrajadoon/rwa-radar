#!/usr/bin/env node
// Records REAL CoinMarketCap API calls as submission evidence.
// Saves request URL (key redacted), HTTP status, CMC status object and a
// trimmed response body to evidence/*.json, plus a markdown summary.
//   node scripts/evidence.js
require('../lib/env').loadEnv();
const fs = require('node:fs');
const path = require('node:path');
const { CmcClient } = require('../lib/cmc');

const KEY = process.env.CMC_API_KEY;
if (!KEY) {
  console.error('CMC_API_KEY missing. Put it in .env first (see .env.example).');
  process.exit(1);
}
const OUT = path.join(__dirname, '..', 'evidence');
fs.mkdirSync(OUT, { recursive: true });

const trim = (v, depth = 0) => {
  if (Array.isArray(v)) return v.slice(0, depth === 0 ? 3 : 3).map((x) => trim(x, depth + 1));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, trim(x, depth + 1)]));
  return v;
};

async function main() {
  const steps = [
    ['01-assets-list', '/v5/real-world-assets/assets/list', { sort: 'tokenized_market_cap', sort_dir: 'desc', limit: 5, convert: 'USD' }],
    ['02-map', '/v5/real-world-assets/map', { limit: 5, sort: 'rwa_rank' }],
    ['03-issuers-list', '/v5/real-world-assets/issuers/list', { limit: 5 }],
  ];
  const results = [];
  const run = async (name, endpoint, params) => {
    const url = CmcClient.buildUrl(endpoint, params);
    const res = await fetch(url, { headers: { 'X-CMC_PRO_API_KEY': KEY, Accept: 'application/json' } });
    const body = await res.json().catch(() => null);
    const rec = { recorded_at: new Date().toISOString(), request: `GET ${url}`, headers: { 'X-CMC_PRO_API_KEY': '***redacted***' }, http_status: res.status, status: body?.status, data_sample: trim(body?.data) };
    fs.writeFileSync(path.join(OUT, `${name}.json`), JSON.stringify(rec, null, 2));
    results.push({ name, endpoint, http: res.status, credits: body?.status?.credit_count, error: body?.status?.error_message, elapsed: body?.status?.elapsed });
    console.log(`${res.status === 200 ? '✔' : '✖'} ${endpoint} → HTTP ${res.status}, credits ${body?.status?.credit_count ?? '?'}${body?.status?.error_message ? ', ' + body.status.error_message : ''}`);
    return body;
  };

  let firstId = null;
  for (const [n, e, p] of steps) {
    const b = await run(n, e, p);
    if (n === '01-assets-list') firstId = b?.data?.rwa_assets?.[0]?.rwa_id ?? null;
  }
  if (firstId != null) {
    await run('04-quotes-latest', '/v5/real-world-assets/quotes/latest', { rwa_id: firstId, convert: 'USD' });
    await run('05-info', '/v5/real-world-assets/info', { rwa_id: firstId });
    await run('06-quotes-historical', '/v5/real-world-assets/quotes/historical', { rwa_id: firstId, interval: 'daily', count: 7, convert: 'USD' });
  }

  const md = [
    '# Evidence of real CoinMarketCap API calls',
    '',
    `Recorded ${new Date().toISOString()} by \`node scripts/evidence.js\`. The API key is redacted; full trimmed responses are in this folder.`,
    '',
    '| File | Endpoint | HTTP | Credits | Elapsed (ms) | Error |',
    '|---|---|---|---|---|---|',
    ...results.map((r) => `| ${r.name}.json | \`${r.endpoint}\` | ${r.http} | ${r.credits ?? ''} | ${r.elapsed ?? ''} | ${r.error ?? ''} |`),
    '',
  ].join('\n');
  fs.writeFileSync(path.join(OUT, 'README.md'), md);
  console.log(`\nSaved to ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
