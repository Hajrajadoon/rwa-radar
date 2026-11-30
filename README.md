<div align="center">

<img src="./assets/logo.svg" alt="RWA Radar logo" width="460" />

<br />

### One asset. Many tokens. Many prices.

**A live tokenization-spread scanner, data-anomaly detector and AI-agent toolkit for real-world assets, powered by the CoinMarketCap v5 RWA API.**

<br />

[![Live Site](https://img.shields.io/badge/Live%20Site-Render-46E3B7?style=for-the-badge&logo=render&logoColor=black)](https://rwa-radar.onrender.com/)
[![Dashboard](https://img.shields.io/badge/Live%20Dashboard-app.html-f5c542?style=for-the-badge&logoColor=black)](https://rwa-radar.onrender.com/app.html)
![CoinMarketCap](https://img.shields.io/badge/CoinMarketCap%20API-v5%20RWA-3861fb?style=for-the-badge)
![Track](https://img.shields.io/badge/Track-Real%20World%20Assets-22d39a?style=for-the-badge)
![Node](https://img.shields.io/badge/Node.js-18%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Dependencies](https://img.shields.io/badge/dependencies-zero-8a94a7?style=for-the-badge)
![Tests](https://img.shields.io/badge/tests-23%20passing-2ea44f?style=for-the-badge)
![MCP](https://img.shields.io/badge/MCP-7%20tools-8b5cf6?style=for-the-badge)
![License](https://img.shields.io/badge/license-MIT-blue?style=for-the-badge)

<br />

**[Live Site](https://rwa-radar.onrender.com/)** · **[Live Dashboard](https://rwa-radar.onrender.com/app.html)** · **[Proof of Live API](#proof-of-live-api)** · **[Getting Started](#getting-started)**

<br />

> Built for **#BuildwithCMC: CMC API Hackathon Round 2** · Track: **Real World Assets**

</div>

---

## Table of Contents

- [Overview](#overview)
- [Live Deployment](#live-deployment)
- [Proof of Live API](#proof-of-live-api)
- [The Problem and Our Solution](#the-problem-and-our-solution)
- [Key Features](#key-features)
- [How RWA Radar Works](#how-rwa-radar-works)
- [System Architecture](#system-architecture)
- [Workflow Diagrams](#workflow-diagrams)
  - [Request Lifecycle](#request-lifecycle)
  - [Anomaly Decision Logic](#anomaly-decision-logic)
  - [Spread Engine](#spread-engine)
- [The Math](#the-math)
- [CMC API Endpoints Used](#cmc-api-endpoints-used)
- [MCP Server for AI Agents](#mcp-server-for-ai-agents)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [Install and Run](#install-and-run)
  - [Configuration](#configuration)
  - [Alert Bot](#alert-bot)
- [Using the Site](#using-the-site)
- [HTTP API Reference](#http-api-reference)
- [Deployment](#deployment)
- [API Feedback: What CMC Made Possible and Where It Got in the Way](#api-feedback-what-cmc-made-possible-and-where-it-got-in-the-way)
- [Security](#security)
- [Limitations](#limitations)
- [Live Snapshot](#live-snapshot)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)
- [Author](#author)

---

## Overview

Tesla stock, gold and US Treasuries now live on-chain. But each one is tokenized by **several issuers**, including Ondo, Backed, bStocks, Robinhood, Coinbase, Paxos and Tether, and **every token trades at its own price**.

**RWA Radar scans all of them, live, and answers three questions no price tracker answers:**

1. **Where are the gaps?** For every asset with two or more tokens, it finds the cheapest token to buy, the richest to sell, the spread, and how much volume can actually capture it.
2. **Which prices are broken?** It detects tokens quoted per gram next to tokens quoted per ounce, tokens not adjusted for stock splits, and stale quotes, explains each one, and keeps it out of the signals.
3. **Who controls the market?** It ranks issuers by tokenized market cap and measures concentration with a Herfindahl–Hirschman index.

It's a **landing page**, a **live dashboard**, an **MCP server for AI agents**, and a **Discord/Telegram alert bot**, all running from one zero-dependency Node server.

> *Radar: see every blip at once, and know which ones are real.*

---

## Live Deployment

| Component | Platform | URL |
|---|---|---|
| **Landing page** | Render | [rwa-radar.onrender.com](https://rwa-radar.onrender.com/) |
| **Live dashboard** | Render | [rwa-radar.onrender.com/app.html](https://rwa-radar.onrender.com/app.html) |
| **Health check** | Render | [rwa-radar.onrender.com/api/health](https://rwa-radar.onrender.com/api/health) → `{"ok":true,"mode":"live"}` |
| **Source** | GitHub | [github.com/Hajrajadoon/rwa-radar](https://github.com/Hajrajadoon/rwa-radar) |

> **Free hosting:** the first visit after a quiet period takes about 30–50 seconds while the server wakes up. After that it's instant.

![RWA Radar dashboard](docs/screenshot.png)

---

## Proof of Live API

Every endpoint was called for real with the hackathon Startup-tier key. `npm run evidence` recorded each request, HTTP status, CMC `status` object and a trimmed response into [`evidence/`](./evidence) (key redacted).

| # | Endpoint | HTTP | Credits | Evidence |
|:---:|---|:---:|:---:|---|
| 1 | `GET /v5/real-world-assets/assets/list` | ✅ 200 | 1 | [`01-assets-list.json`](./evidence/01-assets-list.json) |
| 2 | `GET /v5/real-world-assets/map` | ✅ 200 | 0 | [`02-map.json`](./evidence/02-map.json) |
| 3 | `GET /v5/real-world-assets/issuers/list` | ✅ 200 | 1 | [`03-issuers-list.json`](./evidence/03-issuers-list.json) |
| 4 | `GET /v5/real-world-assets/quotes/latest` | ✅ 200 | 1 | [`04-quotes-latest.json`](./evidence/04-quotes-latest.json) |
| 5 | `GET /v5/real-world-assets/info` | ✅ 200 | 1 | [`05-info.json`](./evidence/05-info.json) |
| 6 | `GET /v5/real-world-assets/quotes/historical` | ✅ 200 | 1 | [`06-quotes-historical.json`](./evidence/06-quotes-historical.json) |

The dashboard also has a **Proof of live API** panel. It lists every real request the server makes, with status, credits and latency, and the API key never reaches the browser.

---

## The Problem and Our Solution

**The problem**

- Tokenization split one price into many. One NVIDIA share exists as **8+ tokens** from different issuers, each with its own price and liquidity.
- No tool shows the **cross-issuer gap**. Price trackers show a single average and hide the spread.
- The raw data is **dirty**. In live CMC data, gold token VNXAU trades at ~$116 (per **gram**) next to XAUT at ~$3,633 (per **ounce**). Netflix token NFLXon sits at ~$516 next to siblings at ~$61 (an unadjusted split). A naive scanner reports a **3,043% "arbitrage"**.

**Our solution:** compare every token with its siblings, filter what's broken, and rank what's real.

| Need | How RWA Radar addresses it |
|---|---|
| See every issuer's token for one asset | `quotes/latest → tokens[]`, merged with `assets/list` by `rwa_id` |
| A reference price one bad quote can't skew | The median of sibling tokens (CMC's average when there are only 2) |
| Separate real gaps from broken data | A 10% deviation filter that classifies each anomaly: gram vs ounce, ~k× split, or stale |
| Rank gaps you can actually trade | Liquidity floor + `spread × log10(capacity)` score |
| See the whole market at a glance | The Radar: sector = asset class, distance = spread, size = market cap |
| Let AI agents use it | An MCP server with 7 tools, using the same engine as the dashboard |
| Get notified | A CLI scanner with Discord and Telegram alerts |
| Prove the data is live | An evidence recorder plus an in-app call log with credits and latency |

---

## Key Features

- **Tokenization Spread Scanner:** every multi-issuer asset ranked by its clean cross-issuer gap, with buy/sell legs, 24h capacity and a liquidity-weighted score.
- **Data Anomaly Detector:** flags tokens more than 10% from their siblings and explains the likely cause (gram vs troy ounce, unadjusted ~k× split, stale quote).
- **The Radar:** an animated, clickable map of the whole RWA market.
- **Asset deep-dive:** 30-day average-price history, every token against the median, TradFi listings and the description.
- **Issuer leaderboard + HHI:** market share by issuer and a concentration gauge.
- **Landing page:** explains the product with live stats, a live hero radar, a live preview of spreads and anomalies, and an FAQ.
- **MCP server (7 tools):** Claude Desktop, Claude Code, Cursor or any MCP client can query live RWA data.
- **Alert bot:** `npm run scan -- --watch 300 --alert 1` pushes new spreads to Discord or Telegram, with de-duplication.
- **Proof of live API:** an evidence recorder and in-app call log.
- **Credit-aware client:** 60 s TTL cache (1 h for metadata), in-flight de-duplication, batched quote calls and credit accounting from `status.credit_count`.
- **Zero dependencies:** plain Node 18+ and vanilla JS. No `npm install`, no build step.
- **23 automated tests:** analytics, API client, live pipeline, anomaly cases taken from real data, the MCP protocol, the HTTP server and the `.env` loader.

---

## How RWA Radar Works

| Step | Stage | Description |
|:---:|---|---|
| **01** | **Fetch** | Pull the top 100 RWAs (`assets/list`), every issuer's token prices (`quotes/latest`, batched 50 per call) and the issuer directory (`issuers/list`). |
| **02** | **Normalise** | Merge by `rwa_id`, pick the USD quote, and build a robust reference price per asset: the median of its tokens. |
| **03** | **Filter** | Flag tokens more than 10% from the reference, classify the cause, and exclude them from the signals. |
| **04** | **Rank** | For the clean tokens with enough liquidity, compute the spread, capacity and score, then rank. |

```mermaid
flowchart LR
    A["CoinMarketCap<br/>v5 RWA API"] --> B["01 Fetch<br/>list + quotes + issuers"]
    B --> C["02 Normalise<br/>median reference"]
    C --> D["03 Filter<br/>anomalies flagged"]
    D --> E["04 Rank<br/>clean spreads scored"]
    E --> F["Landing · Dashboard<br/>MCP · Alerts"]

    style A fill:#0f1e4a,stroke:#3861fb,color:#fff
    style B fill:#1b1f2a,stroke:#f5c542,color:#fff
    style C fill:#1b1f2a,stroke:#f5c542,color:#fff
    style D fill:#3d0f14,stroke:#ff5d73,color:#fff
    style E fill:#0f3d2a,stroke:#22d39a,color:#fff
    style F fill:#2a1a3d,stroke:#8b5cf6,color:#fff
```

---

## System Architecture

One Node process serves the website and the JSON API, and holds the CMC key. The MCP server and the CLI reuse the same service layer.

```mermaid
flowchart TB
    subgraph CMC["CoinMarketCap Pro API"]
        L["/v5/.../assets/list"]
        Q["/v5/.../quotes/latest"]
        H["/v5/.../quotes/historical"]
        I["/v5/.../info"]
        S["/v5/.../issuers/list"]
    end

    subgraph CORE["RWA Radar core (Node 18+, zero deps)"]
        C["lib/cmc.js<br/>client · TTL cache · dedupe · credits"]
        SV["lib/service.js<br/>shared data layer"]
        AN["lib/analytics.js<br/>median · anomalies · spreads · HHI"]
    end

    subgraph OUT["Interfaces"]
        WEB["server.js<br/>/ · /app.html · /api/*"]
        MCP["mcp/server.js<br/>7 MCP tools over stdio"]
        CLI["scripts/scan.js<br/>terminal + alerts"]
    end

    L --> C
    Q --> C
    H --> C
    I --> C
    S --> C
    C --> SV
    SV --> AN
    AN --> SV
    SV --> WEB
    SV --> MCP
    SV --> CLI
    WEB --> B["Browser<br/>landing + dashboard"]
    MCP --> AG["Claude / any MCP agent"]
    CLI --> AL["Discord / Telegram"]

    style CMC fill:#0f1e4a,stroke:#3861fb,color:#fff
    style CORE fill:#1b1f2a,stroke:#f5c542,color:#fff
    style OUT fill:#0f3d2a,stroke:#22d39a,color:#fff
```

### Components

| Component | Responsibility |
|---|---|
| **`lib/cmc.js`** | CMC client: API-key header, TTL cache, in-flight request sharing, typed `CmcError` with CMC's `error_code`, credit accounting and a 50-entry call log |
| **`lib/analytics.js`** | Pure functions: normalisation, median reference, anomaly classification, spread engine, issuer aggregation, HHI, history |
| **`lib/service.js`** | Orchestrates calls (batched quotes), tolerates partial failures and serves live or demo data |
| **`server.js`** | HTTP server: landing page, dashboard and `/api/*`. Blocks path traversal, keeps the key server-side |
| **`mcp/server.js`** | MCP stdio server (JSON-RPC 2.0, protocol 2025-06-18) with 7 tools |
| **`scripts/scan.js`** | Terminal scanner with de-duplicated Discord/Telegram alerts |
| **`scripts/evidence.js`** | Records real calls into `evidence/` for judges |
| **`public/`** | Landing page (`index.html`) and dashboard (`app.html`), vanilla JS with hand-drawn SVG charts |

---

## Workflow Diagrams

### Request Lifecycle

What happens when someone opens the dashboard.

```mermaid
sequenceDiagram
    autonumber
    actor U as Visitor
    participant W as server.js
    participant SV as service + cache
    participant CMC as CMC Pro API
    participant AN as analytics

    U->>W: GET /api/overview
    W->>SV: overview()
    alt cached less than 60 s ago
        SV-->>W: cached payload
    else cache miss
        SV->>CMC: assets/list (top 100)
        SV->>CMC: quotes/latest (ids 1-50)
        SV->>CMC: quotes/latest (ids 51-100)
        SV->>CMC: issuers/list
        CMC-->>SV: 4 responses, about 4 credits
        SV->>AN: buildOverview()
        AN-->>SV: KPIs, spreads, anomalies, issuers
    end
    SV-->>W: JSON (no API key inside)
    W-->>U: render radar, tables, call log
```

### Anomaly Decision Logic

How each token is judged before it can appear in a spread.

```mermaid
flowchart TD
    A["Token with a price"] --> B{"Asset has 3+ priced tokens?"}
    B -- "Yes" --> C["Reference = median of tokens"]
    B -- "No" --> D["Reference = CMC average price"]
    C --> E{"Price within 10% of reference?"}
    D --> E
    E -- "Yes" --> F{"24h volume at least min?"}
    F -- "Yes" --> G["Eligible for spread"]
    F -- "No" --> H["Shown, but not traded"]
    E -- "No" --> I{"Ratio near 31.1 or 1/31.1?"}
    I -- "Yes" --> J["Anomaly: gram vs troy ounce"]
    I -- "No" --> K{"Ratio near 2, 3, 4, 5, 10, 20...?"}
    K -- "Yes" --> L["Anomaly: unadjusted split or unit"]
    K -- "No" --> M["Anomaly: stale or illiquid quote"]

    style G fill:#0f3d2a,stroke:#22d39a,color:#fff
    style J fill:#3d0f14,stroke:#ff5d73,color:#fff
    style L fill:#3d0f14,stroke:#ff5d73,color:#fff
    style M fill:#3d0f14,stroke:#ff5d73,color:#fff
```

### Spread Engine

```mermaid
stateDiagram-v2
    [*] --> Collected: tokens from quotes/latest
    Collected --> Cleaned: anomalies removed
    Cleaned --> Liquid: volume floor applied
    Liquid --> Ineligible: fewer than 2 tokens
    Liquid --> Scored: 2+ tokens, cheapest and richest found
    Scored --> Ranked: score = spread x log10(capacity)
    Ranked --> [*]
    Ineligible --> [*]
```

---

## The Math

**Reference price.** For an asset with token prices `p₁ … pₙ`:

```
ref = median(p₁ … pₙ)                 if n ≥ 3
ref = CMC average_tokenized_price     if n = 2   (the median of 2 is just their midpoint)
```

**Anomaly test and classification.** Token `i` is an anomaly when `|pᵢ / ref − 1| > 10%`. Its ratio `r = pᵢ / ref` is then classified:

```
r ≈ 31.1035 or 1/31.1035   →  unit mismatch: gram vs troy ounce
r ≈ k or 1/k, k ∈ {2,3,4,5,10,20,25,50,100}   →  unadjusted split or different unit
otherwise                  →  stale or illiquid quote          (≈ means within ±8%)
```

**Spread, capacity and score** over the clean tokens with `volume₂₄h ≥ min`:

```
spread   = (p_max − p_min) / p_min
capacity = min(volume₂₄h(cheapest), volume₂₄h(richest))     the thinner leg limits what you can capture
score    = spread% × log10(1 + capacity)                    ranks tradeable gaps above gaps on dust
```

**Issuer concentration (Herfindahl–Hirschman index)** over the issuer market-cap shares `sⱼ` (in %):

```
HHI = Σ sⱼ²      0 = perfectly competitive · 10,000 = monopoly · >2,500 = highly concentrated
```

A worked example from live data: gold has 7 tokens. VNXAU at $116.53 against a reference of $3,643.79 gives `r = 0.0320 ≈ 1/31.3`, which is classified as **gram vs troy ounce** and filtered. The clean spread between XAUT0 ($3,633.31) and XAUM ($3,649.95) is **0.46%**, not 3,043%.

---

## CMC API Endpoints Used

| Endpoint | Used for | Cache |
|---|---|---|
| `GET /v5/real-world-assets/assets/list` | Universe ranked by tokenized market cap: KPIs, radar, tables | 60 s |
| `GET /v5/real-world-assets/quotes/latest` | Per-issuer `tokens[]` prices, the spread and anomaly engine's input. Batched 50 `rwa_id`s per call | 60 s |
| `GET /v5/real-world-assets/quotes/historical` | 30-day chart in the asset drawer and `rwa_price_history` | 10 min |
| `GET /v5/real-world-assets/info` | Description, logo and website in the asset drawer | 1 h |
| `GET /v5/real-world-assets/issuers/list` | Issuer names, logos and websites | 10 min |
| `GET /v5/real-world-assets/map` | ID lookup in the evidence recorder | 1 h |

**Cost:** a full dashboard refresh is about **4 credits**. Concurrent identical requests share one call, and every credit is counted from `status.credit_count` and shown live in the header.

---

## MCP Server for AI Agents

Add RWA Radar to `claude_desktop_config.json`, or to `.mcp.json` for Claude Code and Cursor:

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

| Tool | Purpose | Key arguments |
|---|---|---|
| `rwa_market_overview` | Market KPIs, asset-class breakdown, top assets | `asset_type`, `top` |
| `rwa_spread_scanner` | Clean cross-issuer price gaps | `min_volume_usd`, `min_spread_pct`, `asset_type`, `limit` |
| `rwa_data_anomalies` | Bad quotes, with likely causes | `max_deviation_pct`, `limit` |
| `rwa_asset` | Every token for one asset, with deviation from the median | `symbol` / `rwa_id` / `slug` |
| `rwa_price_history` | Daily average tokenized price and market cap | `symbol`, `days` |
| `rwa_issuers` | Issuer leaderboard and HHI | `limit` |
| `rwa_search` | Find by name, symbol, token symbol or issuer | `query` |

**Example prompts**

- *"Which tokenized stocks have the widest clean spread right now, with at least $50k of volume?"*
- *"Compare every gold token and tell me which one tracks the median best."*
- *"Are any RWA prices broken today? Explain why."*

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Data** | CoinMarketCap Pro API, v5 Real-World-Assets endpoints |
| **Server** | Node.js 18+ (`node:http`, global `fetch`), zero npm dependencies |
| **Analytics** | Pure JavaScript (median, anomaly classifier, spread engine, HHI) |
| **Frontend** | Vanilla HTML, CSS and JS. Charts and radars hand-drawn in SVG |
| **AI agents** | Model Context Protocol (JSON-RPC 2.0 over stdio, protocol 2025-06-18) |
| **Alerts** | Discord webhooks, Telegram Bot API |
| **Testing** | `node:test` with 23 tests: mocked CMC, real-data anomaly cases, MCP protocol, HTTP |
| **Hosting** | Render (Blueprint via `render.yaml`) |

---

## Project Structure

```text
rwa-radar/
├── assets/
│   └── logo.svg                Project logo (README)
├── public/                     Static site served by server.js
│   ├── index.html              Landing page (live stats, hero radar, FAQ)
│   ├── landing.css · landing.js
│   ├── app.html                Live dashboard
│   ├── app.js · styles.css
│   └── logo.svg · logo-mark.svg · favicon.svg
├── lib/
│   ├── cmc.js                  CMC client: cache, dedupe, credits, errors
│   ├── analytics.js            Median, anomalies, spreads, issuers, HHI
│   ├── service.js              Shared data layer (live + demo)
│   ├── demo.js                 Illustrative fixtures for keyless demo mode
│   └── env.js                  Robust .env loader (BOM, UTF-16, CRLF)
├── mcp/
│   └── server.js               MCP server, 7 tools
├── scripts/
│   ├── scan.js                 Terminal scanner + Discord/Telegram alerts
│   └── evidence.js             Records real API calls into evidence/
├── evidence/                   Real CMC responses (key redacted)
├── docs/
│   └── screenshot.png          Live dashboard screenshot
├── test/
│   └── all.test.js             23 tests
├── server.js                   HTTP server: /, /app.html, /api/*
├── render.yaml                 One-click Render deployment
├── package.json · .env.example · .gitignore · LICENSE
└── SUBMISSION.md               Hackathon checklist + demo script
```

---

## Getting Started

### Prerequisites

- **Node.js 18+**
- **Git**
- A free **CoinMarketCap API key** from [coinmarketcap.com/api](https://coinmarketcap.com/api). Hackathon participants get the Startup tier.

### Install and Run

```bash
git clone https://github.com/Hajrajadoon/rwa-radar.git
cd rwa-radar
cp .env.example .env        # then set CMC_API_KEY=your-key
npm start                   # → http://localhost:3000  (landing)  ·  /app.html (dashboard)
```

No `npm install` is needed: there are zero dependencies. Without a key, the app starts in a clearly labelled **demo mode** with illustrative data.

```bash
npm test                    # 23 tests, expected: pass 23, fail 0
npm run evidence            # record real API calls into evidence/
npm run scan                # terminal spread table
npm run mcp                 # start the MCP server on stdio
```

### Configuration

All settings live in `.env`. Never commit `.env`: it's in `.gitignore`.

| Variable | Default | Meaning |
|---|---|---|
| `CMC_API_KEY` | none | Your CoinMarketCap Pro API key. **Secret.** |
| `PORT` | `3000` | HTTP port |
| `DEMO` | unset | Set to `1` to force demo data |
| `CMC_BASE_URL` | `https://pro-api.coinmarketcap.com` | Override for testing |
| `DISCORD_WEBHOOK_URL` | unset | Alert destination |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | unset | Alert destination |

### Alert Bot

```bash
npm run scan -- --watch 300 --alert 1 --min-volume 10000
```

This re-scans every 300 s and alerts when a clean spread reaches 1% or more, ignoring tokens under $10k of 24h volume. It only alerts again when a spread changes by more than 0.25 points.

---

## Using the Site

1. Open the **[landing page](https://rwa-radar.onrender.com/)**. Live stats, the hero radar and the "live right now" preview come straight from the API.
2. Click **Launch dashboard** to open the **[live dashboard](https://rwa-radar.onrender.com/app.html)**.
3. Hover any **Radar** blip for details, or click it to open the asset drawer.
4. In the **Spread Scanner**, change **Min 24h vol** to hide thin markets.
5. Check the **Data anomaly detector** to see which quotes were excluded and why.
6. Watch **Proof of live API** fill with real requests, credits and latency.

| Section | What it shows |
|---|---|
| **KPIs** | Tokenized market cap, 24h volume, tokens, issuers, widest clean spread, bad quotes filtered |
| **The Radar** | Every asset: sector = class, distance = spread, size = market cap |
| **Where the value sits** | Market cap by asset class |
| **Issuer concentration** | HHI gauge |
| **Spread Scanner** | Buy/sell legs, spread, 24h capacity, score |
| **Data anomaly detector** | Token price vs sibling median, ratio, likely cause |
| **All tokenized assets** | Sortable, searchable, filterable by asset class |
| **Asset drawer** | 30-day chart, every token vs the median, TradFi listings, description |
| **Issuer leaderboard** | Market cap, share, token count, asset classes |
| **Proof of live API** | Every real CMC request: status, credits, latency |

---

## HTTP API Reference

| Route | Description |
|---|---|
| `GET /api/health` | `{ ok, mode }` where mode is `live` or `demo` |
| `GET /api/overview?type=&minVolume=` | KPIs, by-type breakdown, assets, spreads, anomalies, issuers |
| `GET /api/asset?symbol=` (or `rwa_id`, `slug`) | One asset with tokens, spread and info |
| `GET /api/history?symbol=&days=30` | Daily average tokenized price series |
| `GET /api/search?q=` | Search by name, symbol, token or issuer |
| `GET /api/status` | Call count, cache hits, credits and recent calls (no key) |

---

## Deployment

**Render (free):** New → **Blueprint** → select this repo. It reads `render.yaml` automatically. Set `CMC_API_KEY` when asked, then deploy. Every `git push` redeploys.

| Setting | Value |
|---|---|
| Runtime | Node |
| Build command | *(none needed)* |
| Start command | `node server.js` |
| Health check | `/api/health` |
| Env var | `CMC_API_KEY` |

It's a single process that listens on `$PORT`, so Railway, Fly.io or any VPS work too.

---

## API Feedback: What CMC Made Possible and Where It Got in the Way

**Made possible.** The v5 RWA endpoints are the only source I found that returns **every issuer's token for the same underlying asset in one response** (`quotes/latest → tokens[]` with `issuer_name`, `price`, `volume_24h`). That field is the whole product. Without it you'd have to scrape each issuer on each chain. `tradfi_markets[]` next to it puts on-chain and traditional listings side by side.

**Where it got in the way:**

1. **Inconsistent price units in `tokens[]`.** Live data mixes per-gram and per-ounce gold tokens under one asset (VNXAU and CGO at ~$116 next to XAUT0 at ~$3,633), and some stock tokens aren't split-adjusted (NFLXon at ~$516 next to siblings at ~$61). A per-token `unit` or `price_multiplier` field would let every consumer compare them safely. RWA Radar detects and labels these automatically.
2. **No TradFi reference price.** `tradfi_markets[]` gives the exchange and ticker but not the actual NASDAQ/NYSE price, so token-vs-underlying premium can't be measured. Spreads are therefore token-vs-token.
3. **No per-token history.** `quotes/historical` returns only the asset-level average, so you can't chart how one issuer's token drifted against another.
4. **No chain or contract address in `tokens[]`.** A second lookup is needed to know where each token trades, which matters for judging whether a gap is reachable.
5. **`market-pairs` is Growth+ only,** so venue-level liquidity isn't available on the Startup tier.
6. **`rwa_rank` is not a market-cap order,** so RWA Radar computes its own ranking.
7. **Docs:** the `interval` enum for `quotes/historical` is truncated, and plan lookback limits aren't stated next to the parameter (you find out from error `1014`).

---

## Security

- **The key stays on the server.** It lives in `.env` (gitignored) or a host environment variable. The browser only calls `/api/*`, and responses and the call log never include it.
- **Path traversal blocked:** static file serving is confined to `public/`.
- **Output escaping:** every value rendered in the browser is HTML-escaped.
- **Read-only:** only `GET` is accepted, and there is no state, auth or database to attack.
- **The MCP server** logs to stderr only, so stdout stays a clean protocol channel. Tool errors are returned in-band.

---

## Limitations

- **Spreads are indicative, not guaranteed profit.** They ignore trading fees, issuer KYC and eligibility rules, bridging between chains and stock-market hours. **Not financial advice.**
- **Token-vs-token only.** Without a TradFi reference price from the API, premium against the real stock isn't measured.
- **The anomaly filter is heuristic.** A real 10%+ dislocation would be flagged as an anomaly. The threshold is configurable (`max_deviation_pct`).
- **Top 100 assets** by tokenized market cap per refresh. This is configurable in `lib/service.js`.
- **Free hosting** sleeps when idle, so the first request takes ~30–50 s.

---

## Live Snapshot

From the live deployment on **30 November 2026**:

| Metric | Value |
|---|---|
| Tokenized market cap tracked | **$7.98B** |
| 24h tokenized volume | $1.39B |
| Assets tracked | 100 (67 stocks, 32 ETFs, 1 commodity) |
| Tokens on-chain | **535** |
| Assets with 2+ issuers | 86 |
| Issuers | 19 (largest: Tether 34.6%, Paxos 20.6%, bStocks 17.7%) |
| Issuer HHI | 2,166 (moderately concentrated) |
| Bad quotes caught | gram/ounce gold tokens, unadjusted splits (NFLX, SNDK, SPCX), stale quotes |
| Real API calls recorded | 6 of 6 endpoints, HTTP 200 |
| Credits per dashboard refresh | ~4 |
| Automated tests | 23 passing |

---

## Roadmap

- [x] Live spread scanner across every multi-issuer RWA
- [x] Data anomaly detector with cause classification
- [x] The Radar, asset drawer, issuer leaderboard + HHI
- [x] Landing page with live stats and FAQ
- [x] MCP server with 7 tools
- [x] Discord / Telegram alert bot
- [x] Evidence recorder + in-app proof of live API
- [x] One-click Render deployment
- [ ] Token-vs-TradFi premium once a reference price is available
- [ ] Per-token history to chart issuer drift over time
- [ ] Chain-aware reachability (bridges, venues) for each spread
- [ ] Historical spread database and backtests
- [ ] Webhook API so other apps can subscribe to anomalies

---

## Contributing

Contributions, ideas and feedback are welcome.

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/your-feature`
3. Run the tests: `npm test`
4. Commit your changes: `git commit -m "Add your feature"`
5. Push the branch and open a Pull Request

> Never commit `.env` files or API keys.

---

## License

This project is released under the **MIT License**. See [`LICENSE`](./LICENSE).

---

## Author

Built by **[Hajrajadoon](https://github.com/Hajrajadoon)** for **#BuildwithCMC: CMC API Hackathon Round 2** (18 November – 9 December 2026).

---

<div align="center">

**[Live Site](https://rwa-radar.onrender.com/)** · **[Live Dashboard](https://rwa-radar.onrender.com/app.html)** · **[CoinMarketCap API](https://coinmarketcap.com/api/)**

**RWA Radar** · One asset. Many tokens. Many prices.

*Live data · Not financial advice · #BuildwithCMC*

</div>
