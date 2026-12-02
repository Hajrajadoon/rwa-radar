#!/usr/bin/env node
// Terminal spread scanner + optional Discord / Telegram alerts.
//   node scripts/scan.js                    one-shot table
//   node scripts/scan.js --watch 300        re-scan every 300s
//   node scripts/scan.js --alert 1.0        alert when spread >= 1.0%
// Alerts: set DISCORD_WEBHOOK_URL, or TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID in .env
require('../lib/env').loadEnv();
const { RwaService } = require('../lib/service');

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? Number(args[i + 1]) : def;
};
const watch = opt('watch', 0);
const alertAt = opt('alert', Infinity);
const minVolume = opt('min-volume', 1000);
const service = new RwaService();
const alerted = new Map(); // rwaId -> last alerted spread, avoids spamming

const pad = (s, n, right) => (right ? String(s).padStart(n) : String(s).padEnd(n));
const px = (v) => (v == null ? '-' : Number(v).toFixed(v < 10 ? 4 : 2));
const usd = (v) => (v == null ? '-' : '$' + Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 }).format(v));

async function notify(text) {
  const jobs = [];
  if (process.env.DISCORD_WEBHOOK_URL) {
    jobs.push(fetch(process.env.DISCORD_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: text }) }));
  }
  if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
    jobs.push(fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID, text }) }));
  }
  const res = await Promise.allSettled(jobs);
  res.filter((r) => r.status === 'rejected').forEach((r) => console.error('  alert failed:', r.reason.message));
  return jobs.length;
}

async function scan() {
  const o = await service.overview({ minVolume });
  const rows = o.data.spreads;
  console.log(`\n◉ RWA Radar · ${o.mode.toUpperCase()} · ${new Date().toLocaleString()} · tokenized mcap ${usd(o.data.kpis.totalMarketCap)}`);
  console.log(pad('ASSET', 10) + pad('SPREAD', 9, true) + '   ' + pad('BUY', 26) + pad('SELL', 26) + pad('CAPACITY', 10, true));
  for (const s of rows.slice(0, 15)) {
    console.log(
      pad(s.symbol, 10) + pad(s.spreadPct.toFixed(2) + '%', 9, true) + '   ' +
      pad(`${s.buy.symbol} @ ${px(s.buy.price)}`, 26) + pad(`${s.sell.symbol} @ ${px(s.sell.price)}`, 26) + pad(usd(s.capacity24h), 10, true)
    );
  }
  if (!rows.length) console.log('  (no multi-issuer assets above liquidity threshold)');
  o.warnings.forEach((w) => console.warn('  ⚠', w));

  for (const s of rows.filter((x) => x.spreadPct >= alertAt)) {
    const prev = alerted.get(s.rwaId);
    if (prev !== undefined && Math.abs(prev - s.spreadPct) < 0.25) continue;
    alerted.set(s.rwaId, s.spreadPct);
    const msg = `🛰 RWA Radar: ${s.name} (${s.symbol}) spread ${s.spreadPct.toFixed(2)}%\nBuy ${s.buy.symbol} (${s.buy.issuer}) @ $${px(s.buy.price)}\nSell ${s.sell.symbol} (${s.sell.issuer}) @ $${px(s.sell.price)}\nThin-leg 24h volume ${usd(s.capacity24h)}`;
    const sent = await notify(msg);
    console.log(sent ? `  🔔 alert sent for ${s.symbol}` : `  🔔 ${s.symbol} crossed ${alertAt}% (configure a webhook to push this)`);
  }
}

(async () => {
  try {
    await scan();
  } catch (e) {
    console.error('Scan failed:', e.message);
    if (!watch) process.exit(1);
  }
  if (watch > 0) {
    console.log(`\nwatching every ${watch}s, Ctrl+C to stop`);
    setInterval(() => scan().catch((e) => console.error('Scan failed:', e.message)), watch * 1000);
  }
})();