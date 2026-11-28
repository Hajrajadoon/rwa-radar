// Minimal .env loader (no dotenv dependency). Real env vars win.
// Robust to Windows quirks: UTF-8 BOM, UTF-16 files (PowerShell `>`),
// CRLF line endings, `export` prefixes, quotes, and duplicate/empty keys
// (the last NON-empty value in the file wins).
const fs = require('node:fs');
const path = require('node:path');

function decode(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.slice(2).toString('utf16le');
  if (buf[0] === 0xfe && buf[1] === 0xff) return Buffer.from(buf.slice(2)).swap16().toString('utf16le');
  if (buf.length > 1 && buf[1] === 0 && buf[0] !== 0) return buf.toString('utf16le'); // UTF-16LE without BOM
  return buf.toString('utf8').replace(/^﻿/, '');
}

function parseEnv(text) {
  const out = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\0/g, '').trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let val = m[2].trim().replace(/^(['"])(.*)\1$/, '$2').trim();
    if (val !== '') out[m[1]] = val;
  }
  return out;
}

function loadEnv(file = path.join(__dirname, '..', '.env')) {
  let buf;
  try {
    buf = fs.readFileSync(file);
  } catch {
    return {};
  }
  const vars = parseEnv(decode(buf));
  for (const [k, v] of Object.entries(vars)) {
    if (process.env[k] === undefined || process.env[k] === '') process.env[k] = v;
  }
  return vars;
}

module.exports = { loadEnv, parseEnv, decode };
