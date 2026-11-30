# Submission kit

**Live site:** https://rwa-radar.onrender.com · **Dashboard:** https://rwa-radar.onrender.com/app.html · **Repo:** https://github.com/Hajrajadoon/rwa-radar

## Original plan: what YOU still need to do (about 3–4 hours total)

Deadline: **Wed 9 Dec 2026, 23:59 UTC** (Thu 10 Dec, 04:59 Pakistan time). Aim to submit by **3 Dec**.

## Day 1 (≈60 min): get live

1. Create a free account at https://coinmarketcap.com/api and copy your API key.
2. Register on DoraHacks for the hackathon using the **same email** as your CMC account. This upgrades your key to the Startup tier.
3. Unzip the project, then:
   ```bash
   cp .env.example .env      # paste key after CMC_API_KEY=
   npm test                  # should say: pass 18, fail 0
   npm start                 # open http://localhost:3000, badge should say LIVE · CMC API
   npm run evidence          # writes evidence/*.json (real calls, key redacted)
   ```
4. If anything shows a red warning, open the **Proof of live API** panel. It shows the endpoint and CMC's own error message. Paste that to me and I'll fix it.
5. Take a full-page screenshot of the live dashboard and save it as `docs/screenshot.png`, replacing the demo one.

## Day 2 (≈45 min): GitHub + deploy

1. Create a **public** GitHub repo called `rwa-radar` and push:
   ```bash
   git init && git add . && git commit -m "RWA Radar: CMC RWA spread scanner + MCP server"
   git branch -M main && git remote add origin https://github.com/Hajrajadoon/rwa-radar.git && git push -u origin main
   ```
   Check that `.env` is **NOT** in the repo (it's gitignored). A leaked key costs code-quality points.
2. Commit the `evidence/` folder (it has no key in it).
3. Deploy on https://render.com: New → Blueprint → pick the repo (it reads `render.yaml`) → set `CMC_API_KEY`. Copy the URL.
4. Replace `<you>` in README.md with your GitHub username.

## Day 3 (≈60 min): demo video (2 minutes, screen recording)

Use OBS or Loom. Script:

| Time | Show | Say |
|---|---|---|
| 0:00–0:15 | Dashboard, LIVE badge | "Tesla, gold and T-bills are on-chain now, but each one is tokenized by several issuers, all at different prices. RWA Radar shows the gap, live from CoinMarketCap's new RWA API." |
| 0:15–0:40 | Hover blips on the Radar | "Every blip is a real-world asset. The further from the center, the wider the price gap between its tokens. Size is tokenized market cap." |
| 0:40–1:05 | Spread Scanner, click the top row | "Here NVIDIA's Dinari token is 2.7% cheaper than Ondo's. Buy one, sell the other. Capacity shows how much volume the thinner side can handle." |
| 1:05–1:20 | Drawer: chart + token deviations | "Every token against the average price, plus 30-day history and TradFi listings." |
| 1:20–1:35 | Issuer leaderboard + HHI | "Who is tokenizing the world, and how concentrated that market is." |
| 1:35–1:50 | Claude Desktop asking "Which tokenized stocks have the widest spread?" | "The same data is available to any AI agent through our MCP server." |
| 1:50–2:00 | Proof of live API panel, then the terminal running `npm run scan` | "Every call is real and credit-aware, with Discord and Telegram alerts built in. RWA Radar, built on the CMC API." |

Upload to YouTube (unlisted is fine).

## Day 4 (≈30 min): submit

**DoraHacks BUIDL form:**
- Name: **RWA Radar**
- Track: **Real World Assets**
- Tagline: *Live tokenization-spread scanner, issuer explorer and AI-agent tools for real-world assets, powered by the CMC RWA API.*
- Description: copy "The problem" and "What RWA Radar does" from README.md
- Endpoints used: copy the endpoints table from README.md
- Evidence: link `evidence/README.md` in your repo plus the screenshot
- API feedback: copy "What the API made possible, and where it got in the way" from README.md
- Links: GitHub repo (https://github.com/Hajrajadoon/rwa-radar), live site (https://rwa-radar.onrender.com), YouTube video, tweet

**X/Twitter post** (required, post AFTER the BUIDL page exists so you can link it):

> Tesla, gold and T-bills are now on-chain, each tokenized by several issuers at different prices. 🛰️
>
> I built RWA Radar on @CoinMarketCap's new RWA API: a live spread scanner, issuer explorer and MCP tools for AI agents.
>
> The CMC API made this a weekend build ⚡
>
> 🎥 <video link>
> 🔗 <dorahacks link>
>
> #BuildwithCMC

Attach the screenshot or a short GIF of the radar. Then paste the tweet URL into the form.

## Final checklist
- [ ] Repo is public, no `.env` committed
- [ ] Live demo URL works (try it in an incognito window)
- [ ] Video ≤ 3 min, shows LIVE badge and a real API call
- [ ] `evidence/` folder committed
- [ ] Endpoints listed, feedback note included, track = Real World Assets
- [ ] Tweet posted with #BuildwithCMC and both links, URL pasted into the form
