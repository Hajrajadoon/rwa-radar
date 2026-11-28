#!/usr/bin/env node
// RWA Radar — web server. Zero dependencies. Keeps the CMC key server-side.
require('./lib/env').loadEnv();
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { RwaService } = require('./lib/service');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, 'public');
const service = new RwaService();

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
};

function send(res, code, body, headers = {}) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

const routes = {
  '/api/health': async () => ({ ok: true, mode: service.mode }),
  '/api/status': async () => service.status(),
  '/api/overview': async (q) =>
    service.overview({
      assetType: q.get('type') || undefined,
      minVolume: q.has('minVolume') ? Number(q.get('minVolume')) : 1000,
    }),
  '/api/asset': async (q) => service.asset(Object.fromEntries(q)),
  '/api/history': async (q) =>
    service.history(Object.fromEntries(q), { days: Math.min(Number(q.get('days')) || 30, 365) }),
  '/api/search': async (q) => ({ data: await service.search(q.get('q')) }),
};

function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, { error: 'Forbidden' });
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, { error: 'Not found' });
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(buf);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
  const handler = routes[url.pathname];
  if (!handler) return serveStatic(req, res, url.pathname);
  try {
    send(res, 200, await handler(url.searchParams));
  } catch (err) {
    const code = err.httpStatus && err.httpStatus >= 400 ? err.httpStatus : 502;
    send(res, code, { error: err.message, cmc_error_code: err.errorCode ?? null, endpoint: err.endpoint ?? null });
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`\n  ◉ RWA Radar running → http://localhost:${PORT}`);
    console.log(`    mode: ${service.mode.toUpperCase()}${service.mode === 'demo' ? '  (set CMC_API_KEY in .env for live data)' : ''}\n`);
  });
}

module.exports = { server, service };
