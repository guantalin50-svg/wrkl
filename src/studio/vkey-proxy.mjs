/**
 * Lightweight Virtual-Key OpenAI-Compatible Proxy with Hard USD Spend Caps.
 * - Supports Azure AI Foundry via Managed Identity / Entra ID (zero static keys)
 *   OR any OpenAI-compatible upstream via WRKL_UPSTREAM_BASE_URL + WRKL_UPSTREAM_API_KEY.
 * - Enforces per-key hard USD budget cap, model allowlist, and RPM rate limit.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

const IMDS_URL = 'http://169.254.169.254/metadata/identity/oauth2/token?api-version=2018-02-01&resource=https%3A%2F%2Fcognitiveservices.azure.com';

const RATES = {
  'deepseek-v4.1-flash-1017': { in: 0.30, cacheRead: 0.006, out: 1.20 },
  'deepseek-v4.1-flash':      { in: 0.30, cacheRead: 0.006, out: 1.20 },
  'kimi-k3.1-pro':            { in: 2.05, cacheRead: 0.20,  out: 10.35 },
  'gpt-6.2-sol':              { in: 2.50, cacheRead: 0.25,  out: 10.00 },
  'gpt-6.3-astra':            { in: 10.0, cacheRead: 2.50,  out: 40.00 },
  default:                    { in: 2.50, cacheRead: 0.25,  out: 10.00 },
};

export function createVirtualKeyProxy({ dataDir } = {}) {
  const dir = dataDir || join(process.cwd(), '.wrkl', 'data');
  const keysPath = join(dir, 'virtual-keys.json');
  mkdirSync(dir, { recursive: true });

  let cachedToken = null;
  let tokenExpiresAt = 0;
  const rpmWindow = new Map();

  function loadKeys() {
    if (!existsSync(keysPath)) return { keys: [] };
    try { return JSON.parse(readFileSync(keysPath, 'utf8')); } catch { return { keys: [] }; }
  }

  function saveKeys(data) {
    const tmp = keysPath + '.tmp';
    writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
    renameSync(tmp, keysPath);
  }

  function ensureKey({ name, maxBudgetUsd = 50, allowedModels = ['deepseek-v4.1-flash-1017'], rpmLimit = 30 }) {
    const data = loadKeys();
    const existing = (data.keys || []).find((k) => k.name === name && !k.revoked);
    if (existing) return existing;
    const key = 'sk-wrkl-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + randomBytes(18).toString('hex');
    const entry = {
      id: 'vk-' + randomBytes(4).toString('hex'),
      name,
      key,
      maxBudgetUsd: Number(maxBudgetUsd),
      spentUsd: 0,
      requests: 0,
      allowedModels: Array.isArray(allowedModels) && allowedModels.length ? allowedModels : ['deepseek-v4.1-flash-1017'],
      rpmLimit: Number(rpmLimit) || 30,
      revoked: false,
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
    };
    data.keys = data.keys || [];
    data.keys.push(entry);
    saveKeys(data);
    return entry;
  }

  async function getUpstreamAuth() {
    if (process.env.WRKL_UPSTREAM_API_KEY) return process.env.WRKL_UPSTREAM_API_KEY;
    if (cachedToken && Date.now() < tokenExpiresAt - 120_000) return cachedToken;
    const res = await fetch(IMDS_URL, { headers: { Metadata: 'true' } });
    if (!res.ok) throw new Error(`Upstream auth unavailable (set WRKL_UPSTREAM_API_KEY or enable Azure Managed Identity).`);
    const json = await res.json();
    cachedToken = json.access_token;
    tokenExpiresAt = (Number(json.expires_on) || (Math.floor(Date.now() / 1000) + 3000)) * 1000;
    return cachedToken;
  }

  function calcCostUsd(model, usage) {
    const r = RATES[model] || RATES.default;
    const inTok = Number(usage?.prompt_tokens || 0);
    const cached = Number(usage?.prompt_tokens_details?.cached_tokens || 0);
    const outTok = Number(usage?.completion_tokens || 0);
    const uncached = Math.max(0, inTok - cached);
    return (uncached * r.in + cached * r.cacheRead + outTok * r.out) / 1_000_000;
  }

  function recordSpend(keyId, costUsd) {
    const data = loadKeys();
    const k = (data.keys || []).find((x) => x.id === keyId);
    if (!k) return;
    k.spentUsd = Math.round((Number(k.spentUsd || 0) + costUsd) * 1_000_000) / 1_000_000;
    k.requests = Number(k.requests || 0) + 1;
    k.lastUsedAt = new Date().toISOString();
    saveKeys(data);
  }

  function authenticate(req) {
    const auth = String(req.headers['authorization'] || req.headers['api-key'] || '').trim();
    const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : auth;
    if (!token) return { ok: false, status: 401, error: 'Missing Authorization Bearer key.' };
    const data = loadKeys();
    const entry = (data.keys || []).find((k) => k.key === token);
    if (!entry || entry.revoked) return { ok: false, status: 401, error: 'Invalid or revoked virtual key.' };
    if (Number(entry.spentUsd || 0) >= Number(entry.maxBudgetUsd || 0)) {
      return { ok: false, status: 429, error: `Budget exceeded: $${Number(entry.spentUsd).toFixed(4)} / $${entry.maxBudgetUsd} hard cap reached.` };
    }
    const now = Date.now();
    const arr = (rpmWindow.get(entry.id) || []).filter((ts) => now - ts < 60_000);
    if (arr.length >= (entry.rpmLimit || 30)) {
      return { ok: false, status: 429, error: `Rate limit exceeded (${entry.rpmLimit} req/min).` };
    }
    arr.push(now);
    rpmWindow.set(entry.id, arr);
    return { ok: true, entry };
  }

  async function handleRequest(req, res, pathname, readRawBody) {
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, api-key',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    };
    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders);
      res.end();
      return true;
    }
    const sendErr = (status, message) => {
      res.writeHead(status, { ...corsHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message, type: 'virtual_key_error', code: status } }));
      return true;
    };

    if (req.method === 'GET' && (pathname === '/v1/models' || pathname === '/v1/models/')) {
      const auth = authenticate(req);
      const models = auth.ok ? auth.entry.allowedModels : ['deepseek-v4.1-flash-1017'];
      res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        object: 'list',
        data: models.map((id) => ({ id, object: 'model', created: 1700000000, owned_by: 'wrkl-proxy' })),
      }));
      return true;
    }

    if (req.method === 'POST' && pathname === '/v1/chat/completions') {
      const auth = authenticate(req);
      if (!auth.ok) return sendErr(auth.status, auth.error);
      const upstreamBase = (process.env.WRKL_UPSTREAM_BASE_URL || process.env.WRKL_AZURE_FOUNDRY_ENDPOINT || '').replace(/\/$/, '');
      if (!upstreamBase) return sendErr(503, 'Upstream proxy not configured (set WRKL_UPSTREAM_BASE_URL or WRKL_AZURE_FOUNDRY_ENDPOINT).');
      let body;
      try {
        body = JSON.parse((await readRawBody(req, 4 * 1024 * 1024)) || '{}');
      } catch {
        return sendErr(400, 'Invalid JSON body.');
      }
      const reqModel = String(body.model || auth.entry.allowedModels[0] || '').trim();
      if (!auth.entry.allowedModels.includes(reqModel)) {
        return sendErr(403, `Model '${reqModel}' is not allowed for this virtual key.`);
      }
      try {
        const tok = await getUpstreamAuth();
        const upstream = await fetch(`${upstreamBase}/chat/completions`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const text = await upstream.text();
        try {
          const parsed = JSON.parse(text);
          if (parsed?.usage) recordSpend(auth.entry.id, calcCostUsd(reqModel, parsed.usage));
        } catch { /* ignore */ }
        res.writeHead(upstream.status, { ...corsHeaders, 'Content-Type': upstream.headers.get('content-type') || 'application/json' });
        res.end(text);
        return true;
      } catch (err) {
        return sendErr(502, `Upstream error: ${err.message}`);
      }
    }

    return false;
  }

  function listSafe() {
    const data = loadKeys();
    return (data.keys || []).map((k) => ({
      id: k.id,
      name: k.name,
      keyPrefix: k.key.slice(0, 16) + '…',
      maxBudgetUsd: k.maxBudgetUsd,
      spentUsd: k.spentUsd,
      remainingUsd: Math.max(0, Math.round((k.maxBudgetUsd - k.spentUsd) * 10000) / 10000),
      requests: k.requests,
      allowedModels: k.allowedModels,
      rpmLimit: k.rpmLimit,
      revoked: k.revoked,
      lastUsedAt: k.lastUsedAt,
    }));
  }

  return { ensureKey, handleRequest, listSafe };
}
