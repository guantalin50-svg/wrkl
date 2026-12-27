#!/usr/bin/env node
/**
 * Standalone Workloom Virtual-Key LLM Proxy Daemon (decoupled from Studio UI restarts).
 * - Listens on 127.0.0.1:4311 (override via WRKL_VKEY_PORT / WRKL_VKEY_HOST)
 * - Zero UI dependencies; graceful SIGTERM drain waits up to 90s for active Codex/DeepSeek SSE streams
 * - Shares virtual-keys.json with Studio so dashboard telemetry stays live
 */
import http from 'node:http';
import { join } from 'node:path';
import { createVirtualKeyProxy } from './vkey-proxy.mjs';

const host = process.env.WRKL_VKEY_HOST || '127.0.0.1';
const port = Number(process.env.WRKL_VKEY_PORT || 4311);
const dataDir = process.env.WRKL_STUDIO_DATA_DIR || join(process.env.HOME || '/tmp', '.wl', 'studio');

const proxy = createVirtualKeyProxy({ dataDir });

function readRawBody(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > maxBytes) { reject(new Error('Body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const pathname = (req.url || '/').split('?')[0];
  try {
    if (req.method === 'GET' && pathname === '/api/virtual-keys') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, keys: proxy.listSafe() }));
      return;
    }
    const handled = await proxy.handleRequest(req, res, pathname, readRawBody);
    if (!handled && !res.headersSent) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: `Unknown proxy path: ${pathname}` } }));
    }
  } catch (err) {
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: err?.message || 'Proxy internal error' } }));
    }
  }
});

// Long-reasoning SSE safeguards (Astra/Sol can pause 60-120s before first token)
server.requestTimeout = 0;
server.headersTimeout = 0;
server.keepAliveTimeout = 310_000;
server.setTimeout(0);

server.listen(port, host, () => {
  console.log(`wrkl-vkey-proxy listening on http://${host}:${port} (dataDir=${dataDir})`);
});

let draining = false;
function gracefulShutdown(sig) {
  if (draining) return;
  draining = true;
  console.log(`[wrkl-vkey-proxy] Received ${sig}, draining ${proxy.getInFlightCount()} active stream(s)…`);
  server.close(() => {
    proxy.flushNow();
    process.exit(0);
  });
  const deadline = Date.now() + 90_000;
  const iv = setInterval(() => {
    proxy.flushNow();
    if (proxy.getInFlightCount() === 0 || Date.now() >= deadline) {
      clearInterval(iv);
      process.exit(0);
    }
  }, 500);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
