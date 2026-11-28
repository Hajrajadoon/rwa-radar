// CoinMarketCap Pro API client — zero dependencies (Node 18+ global fetch).
// Features: in-memory TTL cache (saves credits), credit accounting from
// status.credit_count, a call log used as "evidence of real API calls",
// and typed errors that surface CMC's own error_code / error_message.

const BASE_URL = process.env.CMC_BASE_URL || 'https://pro-api.coinmarketcap.com';

class CmcError extends Error {
  constructor(message, { httpStatus, errorCode, endpoint } = {}) {
    super(message);
    this.name = 'CmcError';
    this.httpStatus = httpStatus;
    this.errorCode = errorCode;
    this.endpoint = endpoint;
  }
}

class CmcClient {
  constructor({ apiKey = process.env.CMC_API_KEY, ttlMs = 60_000, fetchImpl = globalThis.fetch } = {}) {
    this.apiKey = apiKey;
    this.ttlMs = ttlMs;
    this.fetch = fetchImpl;
    this.cache = new Map();
    this.inflight = new Map();
    this.stats = { calls: 0, cacheHits: 0, creditsUsed: 0, errors: 0 };
    this.log = []; // last 50 real calls (never contains the key)
  }

  get hasKey() {
    return Boolean(this.apiKey);
  }

  static buildUrl(path, params = {}) {
    const url = new URL(path, BASE_URL);
    for (const [k, v] of Object.entries(params)) {
      if (v === undefined || v === null || v === '') continue;
      url.searchParams.set(k, Array.isArray(v) ? v.join(',') : String(v));
    }
    return url;
  }

  async get(path, params = {}, { ttlMs = this.ttlMs } = {}) {
    if (!this.hasKey) throw new CmcError('CMC_API_KEY is not set', { endpoint: path });
    const url = CmcClient.buildUrl(path, params);
    const key = url.toString();

    const hit = this.cache.get(key);
    if (hit && hit.expires > Date.now()) {
      this.stats.cacheHits++;
      return hit.body;
    }
    if (this.inflight.has(key)) return this.inflight.get(key);

    const p = this._request(url, path).finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    const body = await p;
    this.cache.set(key, { body, expires: Date.now() + ttlMs });
    return body;
  }

  async _request(url, endpoint) {
    const started = Date.now();
    let res;
    try {
      res = await this.fetch(url, {
        headers: { 'X-CMC_PRO_API_KEY': this.apiKey, Accept: 'application/json' },
      });
    } catch (err) {
      this.stats.errors++;
      throw new CmcError(`Network error calling ${endpoint}: ${err.message}`, { endpoint });
    }

    let body;
    try {
      body = await res.json();
    } catch {
      this.stats.errors++;
      throw new CmcError(`Non-JSON response from ${endpoint} (HTTP ${res.status})`, {
        httpStatus: res.status,
        endpoint,
      });
    }

    const status = body?.status || {};
    this.stats.calls++;
    this.stats.creditsUsed += Number(status.credit_count) || 0;
    this.log.unshift({
      at: new Date().toISOString(),
      endpoint,
      query: url.search,
      http: res.status,
      error_code: status.error_code ?? null,
      credit_count: status.credit_count ?? 0,
      elapsed_ms: status.elapsed ?? Date.now() - started,
    });
    this.log.length = Math.min(this.log.length, 50);

    if (!res.ok || (status.error_code && Number(status.error_code) !== 0)) {
      this.stats.errors++;
      throw new CmcError(status.error_message || `HTTP ${res.status} from ${endpoint}`, {
        httpStatus: res.status,
        errorCode: status.error_code,
        endpoint,
      });
    }
    return body;
  }

  // ---- Real World Assets (v5) ----
  rwaList(params = {}) {
    return this.get('/v5/real-world-assets/assets/list', {
      sort: 'tokenized_market_cap',
      sort_dir: 'desc',
      limit: 100,
      convert: 'USD',
      ...params,
    });
  }
  rwaQuotesLatest(params) {
    return this.get('/v5/real-world-assets/quotes/latest', { convert: 'USD', skip_invalid: true, ...params });
  }
  rwaQuotesHistorical(params) {
    return this.get('/v5/real-world-assets/quotes/historical', { convert: 'USD', ...params }, { ttlMs: 10 * 60_000 });
  }
  rwaInfo(params) {
    return this.get('/v5/real-world-assets/info', { skip_invalid: true, ...params }, { ttlMs: 60 * 60_000 });
  }
  rwaMap(params = {}) {
    return this.get('/v5/real-world-assets/map', { limit: 250, ...params }, { ttlMs: 60 * 60_000 });
  }
  rwaIssuers(params = {}) {
    return this.get('/v5/real-world-assets/issuers/list', { limit: 250, ...params }, { ttlMs: 10 * 60_000 });
  }
  rwaIssuer(issuerId) {
    return this.get('/v5/real-world-assets/issuers', { issuer_id: issuerId, limit: 250 }, { ttlMs: 10 * 60_000 });
  }

  // ---- Crypto context ----
  globalMetrics() {
    return this.get('/v1/global-metrics/quotes/latest', { convert: 'USD' }, { ttlMs: 5 * 60_000 });
  }
}

module.exports = { CmcClient, CmcError, BASE_URL };
