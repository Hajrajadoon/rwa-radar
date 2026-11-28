// Shared data service used by the web server, the MCP server and the CLI.
const { CmcClient } = require('./cmc');
const { buildOverview, normalizeHistory, normalizeAsset, computeSpread } = require('./analytics');
const { demoBodies, demoHistory } = require('./demo');

const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

class RwaService {
  constructor({ client = new CmcClient(), forceDemo = process.env.DEMO === '1' } = {}) {
    this.client = client;
    this.demo = forceDemo || !client.hasKey;
    this.warnings = [];
  }

  get mode() {
    return this.demo ? 'demo' : 'live';
  }

  /** Full dashboard payload: list + per-asset token breakdown + issuers. */
  async overview({ limit = 100, assetType, minVolume = 1000, maxDeviationPct = 20 } = {}) {
    if (this.demo) {
      const o = buildOverview({ ...demoBodies(), minVolume, maxDeviationPct });
      return this._wrap(filterType(o, assetType), []);
    }
    const warnings = [];
    const listBody = await this.client.rwaList({ limit, asset_type: assetType });
    const ids = (listBody?.data?.rwa_assets || []).map((a) => a.rwa_id).filter((x) => x != null);

    // quotes/latest gives tokens[] per issuer. Batch ids to keep URLs short.
    const quotesBodies = [];
    for (const group of chunk(ids, 50)) {
      try {
        quotesBodies.push(await this.client.rwaQuotesLatest({ rwa_id: group }));
      } catch (e) {
        warnings.push(`quotes/latest: ${e.message}`);
      }
    }
    let issuersBody = null;
    try {
      issuersBody = await this.client.rwaIssuers({ active: true });
    } catch (e) {
      warnings.push(`issuers/list: ${e.message}`);
    }
    return this._wrap(buildOverview({ listBody, quotesBodies, issuersBody, minVolume, maxDeviationPct }), warnings);
  }

  /** One asset: live quote, tokens, metadata, spread. */
  async asset(query) {
    const params = toIdParams(query);
    if (this.demo) {
      const raw = demoBodies().quotesBodies[0].data.rwa_assets.find((a) => matches(a, query));
      if (!raw) throw notFound(query);
      const a = normalizeAsset(raw);
      return this._wrap({ ...a, spread: computeSpread(a, { minVolume: 0 }), info: null }, []);
    }
    const body = await this.client.rwaQuotesLatest(params);
    const raw = body?.data?.rwa_assets?.[0];
    if (!raw) throw notFound(query);
    const a = normalizeAsset(raw);
    let info = null;
    const warnings = [];
    try {
      const ib = await this.client.rwaInfo({ rwa_id: a.rwaId });
      const m = ib?.data?.rwa_assets?.[0];
      if (m)
        info = {
          description: m.about?.description || null,
          logo: m.about?.logo || null,
          website: m.website || m.about?.website || null,
          industry: m.industry || null,
          founded: m.founded || null,
          employees: m.employees || null,
          primaryExchange: m.primary_exchange || null,
        };
    } catch (e) {
      warnings.push(`info: ${e.message}`);
    }
    return this._wrap({ ...a, spread: computeSpread(a, { minVolume: 0 }), info }, warnings);
  }

  /** Daily history of the average tokenized price. */
  async history(query, { days = 30, interval = 'daily' } = {}) {
    if (this.demo) {
      const raw = demoBodies().quotesBodies[0].data.rwa_assets.find((a) => matches(a, query));
      return this._wrap(normalizeHistory(demoHistory(raw?.rwa_id ?? query.rwa_id, days)), []);
    }
    const body = await this.client.rwaQuotesHistorical({
      ...toIdParams(query),
      time_start: new Date(Date.now() - days * 86400e3).toISOString(),
      time_end: new Date().toISOString(),
      interval,
    });
    return this._wrap(normalizeHistory(body), []);
  }

  async search(q, { limit = 10 } = {}) {
    const needle = String(q || '').toLowerCase();
    const o = await this.overview();
    return o.data.assets
      .filter((a) => [a.name, a.symbol, a.slug, ...a.tokens.map((t) => t.symbol)].some((s) => String(s || '').toLowerCase().includes(needle)))
      .slice(0, limit);
  }

  status() {
    return {
      mode: this.mode,
      stats: this.client.stats,
      recentCalls: this.client.log.slice(0, 20),
    };
  }

  _wrap(data, warnings) {
    return { mode: this.mode, generatedAt: new Date().toISOString(), warnings, data };
  }
}

function filterType(o, type) {
  if (!type) return o;
  return { ...o, assets: o.assets.filter((a) => a.type === type), spreads: o.spreads.filter((s) => s.type === type), anomalies: o.anomalies.filter((x) => x.type === type) };
}

function toIdParams(q = {}) {
  if (q.rwa_id != null && q.rwa_id !== '') return { rwa_id: q.rwa_id };
  if (q.slug) return { rwa_slug: q.slug };
  if (q.symbol) return { symbol: String(q.symbol).toUpperCase() };
  const err = new Error('Provide rwa_id, slug or symbol');
  err.httpStatus = 400;
  throw err;
}

function matches(a, q) {
  return (
    (q.rwa_id != null && String(a.rwa_id) === String(q.rwa_id)) ||
    (q.slug && a.slug === q.slug) ||
    (q.symbol && a.symbol.toUpperCase() === String(q.symbol).toUpperCase())
  );
}

function notFound(q) {
  const err = new Error(`RWA not found: ${JSON.stringify(q)}`);
  err.httpStatus = 404;
  return err;
}

module.exports = { RwaService };
