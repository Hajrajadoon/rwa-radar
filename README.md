# ◉ RWA Radar

**Tokenized real-world assets, decoded.** A live tokenization-spread scanner, issuer explorer and MCP server for AI agents, built on the CoinMarketCap API's new v5 Real-World-Assets endpoints.

> Built for **#BuildwithCMC: CMC API Hackathon Round 2** · Track: **Real World Assets**

![RWA Radar dashboard](docs/screenshot.png)

---

## The problem

Tesla stock, gold and US T-bills are now on-chain, but each one is tokenized by **several issuers** (Ondo, Backed/xStocks, Dinari, Paxos, Tether, BlackRock, Franklin Templeton…) on several chains. Each token trades at its **own** price.

Nobody shows you the gap. A trader holding `TSLAx` has no idea whether `TSLAon` is 1% cheaper right now. A treasury desk can't tell which T-bill token tracks its NAV most tightly. A researcher can't see which issuers dominate which asset class.

## What RWA Radar does

| Feature | What you get |
|---|---|
| **Tokenization Spread Scanner** | For every asset with 2+ tokens: the cheapest token to buy, the richest to sell, the % spread, and the 24h volume of the thinner leg (how much you can actually capture). Illiquid tokens are filtered out with a configurable threshold. |
| **Data anomaly detector** | Real CMC data contains tokens priced per gram next to tokens priced per ounce, tokens not adjusted for stock splits, and stale quotes. Without filtering, they show up as fake "3000% spreads". RWA Radar compares each token with the median of its siblings, flags anything more than 10% away, explains the likely cause (unit mismatch, ~10× split, stale), and keeps it out of the scanner. |
| **The Radar** | A live radar plot of the whole RWA market. Sector = asset class, distance from center = spread, blip size = tokenized market cap. Wide-spread outliers stand out at a glance. |
| **Asset deep-dive** | 30-day price history, every token with its issuer and its deviation from the average, TradFi listings and the asset description. |
| **Issuer leaderboard + concentration** | Market share per issuer and a Herfindahl–Hirschman index showing how concentrated tokenization is. |
| **MCP server (7 tools)** | Ask Claude or any MCP agent "Which tokenized stocks have the widest cross-issuer spread right now?" and it answers from live CMC data. |
| **Alert bot / CLI** | `npm run scan -- --watch 300 --alert 1` pushes spreads above 1% to Discord or Telegram. |
| **Proof of live API** | An in-app log of every real CMC request with HTTP status, credits and latency. The API key never reaches the browser. |

**Zero dependencies.** Plain Node 18+ and vanilla JS. `git clone && npm start` is the whole setup, with no `npm install` and no build step.

---

## Quick start

```bash
git clone https://github.com/Hajrajadoon/rwa-radar && cd rwa-radar
cp .env.example .env          # paste your CMC API key into .env
npm start                     # → http://localhost:3000
```

No key yet? `npm run demo` opens the dashboard with clearly labelled **illustrative demo data** (amber `DEMO DATA` badge), so you can see the UI straight away.

```bash
npm test          # 21 tests: analytics, API client, live pipeline, MCP protocol, HTTP server
npm run scan      # terminal spread table
npm run evidence  # records real API calls + responses into evidence/ (key redacted)
```

### Use it from Claude (MCP)

Add this to `claude_desktop_config.json` (or `.mcp.json` for Claude Code / Cursor):

```json
{
  "mcpServers": {
    "rwa-radar": {
      "command": "node",
      "args": ["/absolute/path/to/rwa-radar/mcp/server.js"],
      "env": { "CMC_API_KEY": "your-key" }
    }
  }
}
```

| Tool | Purpose |
|---|---|
| `rwa_market_overview` | Market KPIs, asset-class breakdown and top assets |
| `rwa_spread_scanner` | Cross-issuer price gaps (`min_volume_usd`, `min_spread_pct`, `asset_type`) |
| `rwa_data_anomalies` | Tokens whose price disagrees with their siblings, with the likely cause |
| `rwa_asset` | Full detail for one asset, with every token and its deviation |
| `rwa_price_history` | Daily average tokenized price and market cap, with % change |
| `rwa_issuers` | Issuer leaderboard and HHI |
| `rwa_search` | Find assets by name, symbol, token symbol or issuer |

Example prompts: *"Scan tokenized commodities for spreads above 0.5% with at least $50k volume."* · *"Compare every gold token and tell me which one trades closest to the average."* · *"Who issues the most tokenized stocks?"*

---

## CMC API endpoints used

| Endpoint | Used for |
|---|---|
| `GET /v5/real-world-assets/assets/list` | Universe of assets ranked by tokenized market cap (KPIs, radar, tables) |
| `GET /v5/real-world-assets/quotes/latest` | Per-issuer `tokens[]` prices, which drive the spread engine, plus `tradfi_markets[]`. Batched by `rwa_id` (50 per call) |
| `GET /v5/real-world-assets/quotes/historical` | 30-day chart in the asset drawer and the `rwa_price_history` MCP tool |
| `GET /v5/real-world-assets/info` | Description, logo and website in the asset drawer |
| `GET /v5/real-world-assets/issuers/list` | Issuer names, logos and websites for the leaderboard |
| `GET /v5/real-world-assets/map` | Used by the evidence recorder |

**Credit-aware by design.** One dashboard load costs about 4 calls (list + 2 batched quote calls + issuers). Responses are cached for 60s (metadata for 1h) and concurrent identical requests share one call. Credits are read from `status.credit_count` and shown live in the header.

### Evidence of real API calls

* `evidence/`: raw request URL, HTTP status, CMC `status` object and response sample for each endpoint, produced by `npm run evidence`.
* The **Proof of live API** panel in the dashboard (screenshot in `docs/`).
* `lib/cmc.js`: the client code that makes every call.

---

## Architecture

```
public/            vanilla JS dashboard (radar + charts hand-drawn in SVG)
server.js          HTTP server: static files + /api/* (key stays server-side)
mcp/server.js      MCP stdio server (JSON-RPC 2.0, protocol 2025-06-18)
scripts/scan.js    CLI scanner + Discord/Telegram alerts
scripts/evidence.js  records real calls for judges
lib/cmc.js         CMC client: TTL cache, in-flight dedupe, credit accounting, typed errors
lib/analytics.js   pure functions: normalisation, spread engine, issuer HHI, history
lib/service.js     shared data layer used by web, MCP and CLI
lib/demo.js        illustrative fixtures for keyless demo mode
test/              node:test suite
```

**How the spread is calculated.** For each asset, a reference price is taken: the median of all its tokens (or CMC's `average_tokenized_price` when there are only 2). Tokens more than 10% from it are flagged as anomalies and dropped. The remaining tokens with at least `minVolume` 24h volume are compared. `spread = (max − min) / min`. `capacity = min(volume_buy_leg, volume_sell_leg)`. `score = spread × log10(1 + capacity)`, which ranks spreads you can actually trade above spreads on dust.

---

## What the API made possible, and where it got in the way

**Made possible.** The v5 RWA endpoints are the only place I found that put **every issuer's token for the same underlying** in one response (`quotes/latest → tokens[]` with `issuer_name`). That single field is the whole product. Without it you would have to scrape each issuer and each chain separately. Having `tradfi_markets[]` next to it also lets on-chain and traditional listings sit side by side.

**Got in the way:**
1. **No TradFi reference price.** `tradfi_markets[]` returns the exchange and ticker but not the stock's actual NASDAQ/NYSE price. That makes it impossible to measure token-vs-underlying premium, which is the metric users want most. Spreads are therefore measured token-vs-token.
2. **No historical prices per token.** `quotes/historical` returns only the asset-level average, so you can't chart how one issuer's token drifted against another over time.
3. **`market-pairs` is Growth+ only.** Venue-level liquidity (where to actually buy `TSLAx`) isn't available on the Startup tier.
4. **No chain or contract address in `tokens[]`.** You have to make a second lookup to know which chain each token lives on, which is needed to judge whether a spread is actually reachable.
5. **Inconsistent price units in `tokens[]`.** Live data mixes per-gram and per-ounce gold tokens under one asset (e.g. VNXAU at ~$116 next to XAUT at ~$3,650), and some stock tokens aren't adjusted for splits (NFLXon at ~$602 next to NFLXB at ~$60). A `unit` / `price_multiplier` field per token would let every consumer compare them safely. RWA Radar detects and labels these automatically.
6. **`rwa_rank` isn't a market-cap order**, so we compute our own ranking.
7. Docs: the `interval` enum for `quotes/historical` is truncated ("show 18 more"), and plan lookback limits aren't stated next to the parameter (you find out via error `1014`).

---

## Deploy (free)

**Render:** New → Web Service → connect the repo → Build command: *(empty)* · Start command: `node server.js` · add the env var `CMC_API_KEY`. A `render.yaml` is included.
Railway, Fly.io and any VPS work too: it's a single `node server.js` process listening on `$PORT`.

## Disclaimer

Spreads are indicative. They ignore trading fees, issuer KYC/eligibility rules, bridging between chains and market hours. Not financial advice.

## License

MIT
