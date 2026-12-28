/**
 * Lightweight Virtual-Key OpenAI-Compatible Proxy with Daily & Lifetime Hard USD Spend Caps.
 * - Supports Azure AI Foundry via Managed Identity / Entra ID (zero static keys)
 *   OR any OpenAI-compatible upstream via WRKL_UPSTREAM_BASE_URL + WRKL_UPSTREAM_API_KEY.
 * - Full pass-through for:
 *     • GET  /v1/models
 *     • POST /v1/chat/completions (streaming SSE + non-streaming, cached-token metering)
 *     • POST /v1/responses        (Codex CLI Responses API SSE + non-streaming, cached-token metering)
 * - Production safeguards:
 *     • Atomic in-memory spend ledger + debounced atomic disk flush (zero races across 12+ workers)
 *     • Daily UTC hard cap (`dailyBudgetUsd`) + lifetime cap (`maxBudgetUsd`)
 *     • Distinct 429 `code: "workloom_daily_cap_exceeded"` so harnesses pause cleanly
 *     • Long-reasoning upstream timeouts (10 min) + `X-Accel-Buffering: no` + `flushHeaders()`
 *     • Per-key `defaultReasoningEffort` (never forces `none` on coding/review agents)
 */
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

const IMDS_URL = 'http://169.254.169.254/metadata/identity/oauth2/token?api-version=2018-02-01&resource=https%3A%2F%2Fcognitiveservices.azure.com';

export const VKEY_RATES = {
  // Standard public API model rates (USD per 1M tokens)
  'gpt-5.4':                  { in: 2.50, cacheRead: 0.25,  out: 10.00 },
  'gpt-5.4-mini':             { in: 0.40, cacheRead: 0.04,  out: 1.60 },
  'gpt-4.1':                  { in: 2.00, cacheRead: 0.50,  out: 8.00 },
  'gpt-4.1-mini':             { in: 0.40, cacheRead: 0.10,  out: 1.60 },
  'gpt-realtime':             { in: 4.00, cacheRead: 0.40,  out: 16.00 },
  'claude-sonnet-4-5':        { in: 3.00, cacheRead: 0.30,  out: 15.00 },
  'claude-opus-4-1':          { in: 15.0, cacheRead: 1.50,  out: 75.00 },
  'gemini-2.5-pro':           { in: 1.25, cacheRead: 0.31,  out: 10.00 },
  'gemini-2.5-flash':         { in: 0.15, cacheRead: 0.04,  out: 0.60 },
  'deepseek-chat':            { in: 0.27, cacheRead: 0.07,  out: 1.10 },
  'deepseek-reasoner':        { in: 0.55, cacheRead: 0.14,  out: 2.19 },
  // Custom / Azure Foundry deployment aliases
  'deepseek-v4.1-flash-1017': { in: 0.30, cacheRead: 0.006, out: 1.20 },
  'deepseek-v4.1-flash':      { in: 0.30, cacheRead: 0.006, out: 1.20 },
  'deepseek-v4-pro':          { in: 1.35, cacheRead: 0.14,  out: 5.40 },
  'deepseek-v4-pro-0813':     { in: 1.35, cacheRead: 0.14,  out: 5.40 },
  'kimi-k3.1-pro':            { in: 2.05, cacheRead: 0.20,  out: 10.35 },
  'kimi-k2.7-code':           { in: 1.50, cacheRead: 0.15,  out: 6.00 },
  'gpt-6-luna':               { in: 0.50, cacheRead: 0.05,  out: 2.00 },
  'gpt-6.1-terra':            { in: 1.25, cacheRead: 0.125, out: 5.00 },
  'gpt-6.1-sol':              { in: 2.50, cacheRead: 0.25,  out: 10.00 },
  'gpt-6.2-sol':              { in: 2.50, cacheRead: 0.25,  out: 10.00 },
  'gpt-6.2-astra':            { in: 10.0, cacheRead: 2.50,  out: 40.00 },
  'gpt-6.3-astra':            { in: 10.0, cacheRead: 2.50,  out: 40.00 },
  default:                    { in: 2.50, cacheRead: 0.25,  out: 10.00 },
};

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

export function calcCostUsd(model, usage) {
  const key = String(model || '').toLowerCase();
  const r = VKEY_RATES[key] || VKEY_RATES[model] || VKEY_RATES.default;
  const inTok = Number(usage?.input_tokens ?? usage?.prompt_tokens ?? 0);
  const cached = Number(
    usage?.input_tokens_details?.cached_tokens
    ?? usage?.prompt_tokens_details?.cached_tokens
    ?? 0,
  );
  const outTok = Number(usage?.output_tokens ?? usage?.completion_tokens ?? 0);
  const uncached = Math.max(0, inTok - cached);
  return (uncached * r.in + cached * r.cacheRead + outTok * r.out) / 1_000_000;
}

export function createVirtualKeyProxy({ dataDir, home, upstreamBaseUrl, onSoftCapAlert = null } = {}) {
  const dir = dataDir || (home ? join(home, '.wl', 'studio') : join(process.cwd(), '.wrkl', 'data'));
  const keysPath = join(dir, 'virtual-keys.json');
  mkdirSync(dir, { recursive: true });

  let cachedToken = null;
  let tokenExpiresAt = 0;
  const rpmWindow = new Map();

  // Authoritative in-memory state with external-edit reload & debounced atomic flush
  let memState = { keys: [] };
  let lastMtimeMs = 0;
  let flushTimer = null;
  let dirty = false;
  let inFlightStreams = 0;

  function syncFromDiskIfChanged(force = false) {
    if (!existsSync(keysPath)) {
      if (force) memState = { keys: [] };
      return memState;
    }
    try {
      const st = statSync(keysPath);
      if (force || (!dirty && st.mtimeMs > lastMtimeMs)) {
        const parsed = JSON.parse(readFileSync(keysPath, 'utf8'));
        memState = { keys: Array.isArray(parsed?.keys) ? parsed.keys : [] };
        lastMtimeMs = st.mtimeMs;
      }
    } catch { /* keep in-memory state */ }
    return memState;
  }

  function flushNow() {
    clearTimeout(flushTimer);
    flushTimer = null;
    if (!dirty) return;
    try {
      const tmp = `${keysPath}.${process.pid}.tmp`;
      writeFileSync(tmp, JSON.stringify(memState, null, 2) + '\n', { mode: 0o600 });
      renameSync(tmp, keysPath);
      try { lastMtimeMs = statSync(keysPath).mtimeMs; } catch {}
      dirty = false;
    } catch { /* retry next tick */ }
  }

  function scheduleFlush() {
    dirty = true;
    if (!flushTimer) {
      flushTimer = setTimeout(flushNow, 400);
      if (typeof flushTimer.unref === 'function') flushTimer.unref();
    }
  }

  function rollDailyIfNeeded(entry) {
    const utc = todayUtc();
    if (entry.utcDay !== utc) {
      if (entry.utcDay && (Number(entry.spentTodayUsd || 0) > 0 || Number(entry.requestsToday || 0) > 0)) {
        entry.dailyHistory = Array.isArray(entry.dailyHistory) ? entry.dailyHistory : [];
        entry.dailyHistory.unshift({
          day: entry.utcDay,
          usd: Math.round(Number(entry.spentTodayUsd || 0) * 10000) / 10000,
          requests: Number(entry.requestsToday || 0),
        });
        entry.dailyHistory = entry.dailyHistory.slice(0, 14);
      }
      entry.utcDay = utc;
      entry.spentTodayUsd = 0;
      entry.requestsToday = 0;
      entry.cachedSavingsTodayUsd = 0;
      entry.inTokensToday = 0;
      entry.cachedTokensToday = 0;
      entry.outTokensToday = 0;
      if (entry.byModel && typeof entry.byModel === 'object') {
        for (const m of Object.values(entry.byModel)) {
          m.usdToday = 0;
          m.requestsToday = 0;
          m.inTokensToday = 0;
          m.cachedTokensToday = 0;
          m.outTokensToday = 0;
        }
      }
      if (entry.byWorker && typeof entry.byWorker === 'object') {
        for (const w of Object.values(entry.byWorker)) {
          w.usdToday = 0;
          w.requestsToday = 0;
        }
      }
    }
  }

  syncFromDiskIfChanged(true);

  function ensureKey({
    name,
    maxBudgetUsd = 0,
    dailyBudgetUsd = 0,
    softBudgetUsd = 0,
    allowedModels = ['deepseek-v4.1-flash-1017'],
    rpmLimit = 60,
    defaultReasoningEffort = null,
    updateExisting = false,
  }) {
    syncFromDiskIfChanged();
    const existing = (memState.keys || []).find((k) => k.name === name && !k.revoked);
    if (existing) {
      if (updateExisting) {
        if (maxBudgetUsd > 0) existing.maxBudgetUsd = Number(maxBudgetUsd);
        if (dailyBudgetUsd > 0) existing.dailyBudgetUsd = Number(dailyBudgetUsd);
        if (softBudgetUsd > 0) existing.softBudgetUsd = Number(softBudgetUsd);
        if (Array.isArray(allowedModels) && allowedModels.length) existing.allowedModels = allowedModels;
        if (rpmLimit > 0) existing.rpmLimit = Number(rpmLimit);
        if (defaultReasoningEffort !== null) existing.defaultReasoningEffort = defaultReasoningEffort;
        dirty = true;
        flushNow();
      }
      return existing;
    }
    const key = 'sk-wl-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + randomBytes(18).toString('hex');
    const effDaily = Number(dailyBudgetUsd || 0);
    const effSoft = Number(softBudgetUsd || 0) || (effDaily > 0 ? Math.round(effDaily * 0.75 * 100) / 100 : 0);
    const entry = {
      id: 'vk-' + randomBytes(4).toString('hex'),
      name,
      key,
      maxBudgetUsd: Number(maxBudgetUsd || 0),
      dailyBudgetUsd: effDaily,
      softBudgetUsd: effSoft,
      utcDay: todayUtc(),
      spentTodayUsd: 0,
      requestsToday: 0,
      cachedSavingsTodayUsd: 0,
      spentUsd: 0,
      requests: 0,
      byModel: {},
      byWorker: {},
      dailyHistory: [],
      allowedModels: Array.isArray(allowedModels) && allowedModels.length ? allowedModels : ['deepseek-v4.1-flash-1017'],
      rpmLimit: Number(rpmLimit) || 60,
      defaultReasoningEffort: defaultReasoningEffort || null,
      revoked: false,
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
    };
    memState.keys.push(entry);
    dirty = true;
    flushNow();
    return entry;
  }

  function updateKey(idOrName, patch = {}) {
    syncFromDiskIfChanged();
    const entry = (memState.keys || []).find((k) => k.id === idOrName || k.name === idOrName);
    if (!entry) return { ok: false, error: `Virtual key not found: ${idOrName}` };
    if (patch.dailyBudgetUsd !== undefined) {
      const v = Math.max(0, Number(patch.dailyBudgetUsd) || 0);
      entry.dailyBudgetUsd = v;
      if (patch.softBudgetUsd === undefined && (Number(entry.softBudgetUsd || 0) > v || !entry.softBudgetUsd)) {
        entry.softBudgetUsd = v > 0 ? Math.round(v * 0.75 * 100) / 100 : 0;
      }
    }
    if (patch.softBudgetUsd !== undefined) entry.softBudgetUsd = Math.max(0, Number(patch.softBudgetUsd) || 0);
    if (patch.maxBudgetUsd !== undefined) entry.maxBudgetUsd = Math.max(0, Number(patch.maxBudgetUsd) || 0);
    if (patch.rpmLimit !== undefined) entry.rpmLimit = Math.max(1, Math.min(2000, Math.round(Number(patch.rpmLimit) || 60)));
    if (patch.revoked !== undefined) entry.revoked = Boolean(patch.revoked);
    if (Array.isArray(patch.allowedModels) && patch.allowedModels.length) {
      entry.allowedModels = patch.allowedModels.map((m) => String(m || '').trim()).filter(Boolean);
    }
    dirty = true;
    flushNow();
    return { ok: true, key: formatSafeKey(entry) };
  }

  function resolveUpstreamBase() {
    if (upstreamBaseUrl) return String(upstreamBaseUrl).replace(/\/+$/, '');
    if (process.env.WRKL_UPSTREAM_BASE_URL) return String(process.env.WRKL_UPSTREAM_BASE_URL).replace(/\/+$/, '');
    if (process.env.AZURE_FOUNDRY_ENDPOINT) {
      const base = String(process.env.AZURE_FOUNDRY_ENDPOINT).replace(/\/+$/, '');
      return base.endsWith('/openai/v1') ? base : `${base}/openai/v1`;
    }
    return '';
  }

  async function getUpstreamAuth() {
    if (process.env.WRKL_UPSTREAM_API_KEY) return process.env.WRKL_UPSTREAM_API_KEY;
    if (cachedToken && Date.now() < tokenExpiresAt - 120_000) return cachedToken;
    const res = await fetch(IMDS_URL, { headers: { Metadata: 'true' }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error('Upstream auth unavailable (set WRKL_UPSTREAM_API_KEY or enable Azure Managed Identity).');
    const json = await res.json();
    cachedToken = json.access_token;
    tokenExpiresAt = (Number(json.expires_on) || (Math.floor(Date.now() / 1000) + 3000)) * 1000;
    return cachedToken;
  }

  function recordSpend(keyId, costUsd, usage = null, meta = {}) {
    const k = (memState.keys || []).find((x) => x.id === keyId);
    if (!k) return;
    rollDailyIfNeeded(k);
    const add = Math.max(0, Number(costUsd || 0));
    k.spentUsd = Math.round((Number(k.spentUsd || 0) + add) * 1_000_000) / 1_000_000;
    k.spentTodayUsd = Math.round((Number(k.spentTodayUsd || 0) + add) * 1_000_000) / 1_000_000;
    k.requests = Number(k.requests || 0) + 1;
    k.requestsToday = Number(k.requestsToday || 0) + 1;

    const modelName = String(meta.model || 'unknown').trim().slice(0, 80);
    const workerName = String(meta.worker || '').trim().slice(0, 64);

    let inTok = 0;
    let cachedTok = 0;
    let outTok = 0;
    if (usage) {
      inTok = Number(usage.input_tokens ?? usage.prompt_tokens ?? 0);
      cachedTok = Number(usage.input_tokens_details?.cached_tokens ?? usage.prompt_tokens_details?.cached_tokens ?? 0);
      outTok = Number(usage.output_tokens ?? usage.completion_tokens ?? 0);
      k.totalInTokens = Number(k.totalInTokens || 0) + inTok;
      k.totalCachedTokens = Number(k.totalCachedTokens || 0) + cachedTok;
      k.totalOutTokens = Number(k.totalOutTokens || 0) + outTok;
      k.inTokensToday = Number(k.inTokensToday || 0) + inTok;
      k.cachedTokensToday = Number(k.cachedTokensToday || 0) + cachedTok;
      k.outTokensToday = Number(k.outTokensToday || 0) + outTok;
      if (cachedTok > 0) {
        const rate = VKEY_RATES[modelName] || { inPerM: 2.5, cachedInPerM: 0.25 };
        const saved = (cachedTok / 1_000_000) * Math.max(0, (rate.inPerM || 0) - (rate.cachedInPerM ?? (rate.inPerM || 0) * 0.1));
        k.cachedSavingsTodayUsd = Math.round((Number(k.cachedSavingsTodayUsd || 0) + saved) * 1_000_000) / 1_000_000;
      }
    }

    k.byModel = k.byModel && typeof k.byModel === 'object' ? k.byModel : {};
    const m = k.byModel[modelName] || (k.byModel[modelName] = { usdToday: 0, usdTotal: 0, requestsToday: 0, requestsTotal: 0, inTokensToday: 0, cachedTokensToday: 0, outTokensToday: 0 });
    m.usdToday = Math.round((Number(m.usdToday || 0) + add) * 1_000_000) / 1_000_000;
    m.usdTotal = Math.round((Number(m.usdTotal || 0) + add) * 1_000_000) / 1_000_000;
    m.requestsToday = Number(m.requestsToday || 0) + 1;
    m.requestsTotal = Number(m.requestsTotal || 0) + 1;
    m.inTokensToday = Number(m.inTokensToday || 0) + inTok;
    m.cachedTokensToday = Number(m.cachedTokensToday || 0) + cachedTok;
    m.outTokensToday = Number(m.outTokensToday || 0) + outTok;

    if (workerName) {
      k.byWorker = k.byWorker && typeof k.byWorker === 'object' ? k.byWorker : {};
      const w = k.byWorker[workerName] || (k.byWorker[workerName] = { usdToday: 0, usdTotal: 0, requestsToday: 0, requestsTotal: 0 });
      w.usdToday = Math.round((Number(w.usdToday || 0) + add) * 1_000_000) / 1_000_000;
      w.usdTotal = Math.round((Number(w.usdTotal || 0) + add) * 1_000_000) / 1_000_000;
      w.requestsToday = Number(w.requestsToday || 0) + 1;
      w.requestsTotal = Number(w.requestsTotal || 0) + 1;
    }

    const dailyCap = Number(k.dailyBudgetUsd || 0);
    const softCap = Number(k.softBudgetUsd || 0) || (dailyCap > 0 ? Math.round(dailyCap * 0.75 * 100) / 100 : 0);
    if (softCap > 0 && k.spentTodayUsd >= softCap && k.softAlertSentDay !== k.utcDay) {
      k.softAlertSentDay = k.utcDay;
      if (typeof onSoftCapAlert === 'function') {
        try {
          onSoftCapAlert({
            keyId: k.id,
            keyName: k.name,
            spentTodayUsd: k.spentTodayUsd,
            softBudgetUsd: softCap,
            dailyBudgetUsd: dailyCap,
            utcDay: k.utcDay,
          });
        } catch {}
      }
    }

    k.lastUsedAt = new Date().toISOString();
    scheduleFlush();
  }

  function authenticate(req) {
    syncFromDiskIfChanged();
    const auth = String(req.headers['authorization'] || req.headers['api-key'] || '').trim();
    const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : auth;
    if (!token) return { ok: false, status: 401, code: 'missing_key', error: 'Missing Authorization Bearer key.' };
    const entry = (memState.keys || []).find((k) => k.key === token);
    if (!entry || entry.revoked) return { ok: false, status: 401, code: 'invalid_key', error: 'Invalid or revoked virtual key.' };

    rollDailyIfNeeded(entry);
    if (Number(entry.dailyBudgetUsd || 0) > 0 && Number(entry.spentTodayUsd || 0) >= Number(entry.dailyBudgetUsd)) {
      return {
        ok: false,
        status: 429,
        code: 'workloom_daily_cap_exceeded',
        error: `Daily UTC budget cap reached for ${entry.name}: $${Number(entry.spentTodayUsd).toFixed(4)} / $${entry.dailyBudgetUsd} (${entry.utcDay}).`,
      };
    }
    if (Number(entry.maxBudgetUsd || 0) > 0 && Number(entry.spentUsd || 0) >= Number(entry.maxBudgetUsd)) {
      return {
        ok: false,
        status: 429,
        code: 'workloom_budget_cap_exceeded',
        error: `Lifetime budget cap reached for ${entry.name}: $${Number(entry.spentUsd).toFixed(4)} / $${entry.maxBudgetUsd}.`,
      };
    }

    const now = Date.now();
    const arr = (rpmWindow.get(entry.id) || []).filter((t) => now - t < 60_000);
    if (arr.length >= (Number(entry.rpmLimit) || 60)) {
      return { ok: false, status: 429, code: 'rate_limit_exceeded', error: `Rate limit exceeded (${entry.rpmLimit} RPM).` };
    }
    arr.push(now);
    rpmWindow.set(entry.id, arr);
    return { ok: true, entry };
  }

  function extractUsageFromEvent(obj) {
    if (!obj || typeof obj !== 'object') return null;
    if (obj.usage && (obj.usage.total_tokens || obj.usage.input_tokens || obj.usage.prompt_tokens || obj.usage.output_tokens)) {
      return obj.usage;
    }
    if (obj.response?.usage && (obj.response.usage.total_tokens || obj.response.usage.input_tokens || obj.response.usage.output_tokens)) {
      return obj.response.usage;
    }
    return null;
  }

  async function forwardOpenAiEndpoint({ req, res, endpointPath, body, entry, corsHeaders, isResponsesApi }) {
    const upstreamBase = resolveUpstreamBase();
    if (!upstreamBase) {
      res.writeHead(503, { ...corsHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Upstream base URL not configured (set AZURE_FOUNDRY_ENDPOINT or WRKL_UPSTREAM_BASE_URL).', code: 'upstream_unconfigured' } }));
      return true;
    }

    const reqModel = String(body.model || entry.allowedModels[0] || '').trim();
    if (!entry.allowedModels.includes(reqModel) && !entry.allowedModels.includes('*')) {
      res.writeHead(403, { ...corsHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: `Model '${reqModel}' is not allowed for key '${entry.name}'. Allowed: ${entry.allowedModels.join(', ')}`, code: 'model_not_allowed' } }));
      return true;
    }

    // Per-key reasoning_effort default (preserves fast dictation on openwhispr without weakening DeepSeek coding agents!)
    const defEffort = entry.defaultReasoningEffort || (entry.name === 'openwhispr' && reqModel.startsWith('deepseek-v4.1-flash') ? 'none' : null);
    if (defEffort && !isResponsesApi && !body.reasoning_effort) {
      body.reasoning_effort = defEffort;
    }

    const isStream = Boolean(body.stream);
    if (isStream && !isResponsesApi) {
      body.stream_options = { ...(body.stream_options || {}), include_usage: true };
    }

    inFlightStreams++;
    try {
      const tok = await getUpstreamAuth();
      const fwdHeaders = {
        Authorization: `Bearer ${tok}`,
        'Content-Type': 'application/json',
      };
      for (const h of ['openai-beta', 'x-client-request-id', 'openai-organization']) {
        if (req.headers[h]) fwdHeaders[h] = String(req.headers[h]);
      }

      const upstream = await fetch(`${upstreamBase}${endpointPath}`, {
        method: 'POST',
        headers: fwdHeaders,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(600_000), // 10 min safety ceiling for high-reasoning turns
      });

      const respHeaders = {
        ...corsHeaders,
        'Content-Type': upstream.headers.get('content-type') || (isStream ? 'text/event-stream' : 'application/json'),
      };
      for (const h of ['retry-after', 'x-ratelimit-remaining-requests', 'x-ratelimit-remaining-tokens', 'x-ratelimit-reset-tokens', 'x-request-id']) {
        const val = upstream.headers.get(h);
        if (val) respHeaders[h] = val;
      }

      const workerTag = String(req.headers['x-wrkl-worker'] || req.headers['x-worker-id'] || '').trim().slice(0, 64);
      if (!isStream || !upstream.ok) {
        const text = await upstream.text();
        if (upstream.ok) {
          try {
            const parsed = JSON.parse(text);
            const usage = extractUsageFromEvent(parsed);
            if (usage) recordSpend(entry.id, calcCostUsd(reqModel, usage), usage, { model: reqModel, worker: workerTag });
            else recordSpend(entry.id, 0.0005, null, { model: reqModel, worker: workerTag });
          } catch { recordSpend(entry.id, 0.0005, null, { model: reqModel, worker: workerTag }); }
        }
        res.writeHead(upstream.status, respHeaders);
        res.end(text);
        return true;
      }

      // Unbuffered SSE streaming pass-through (Chat Completions + Responses API)
      res.writeHead(upstream.status, {
        ...respHeaders,
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      if (typeof res.flushHeaders === 'function') res.flushHeaders();

      const reader = upstream.body?.getReader();
      const decoder = new TextDecoder();
      let usageCaptured = false;
      let lineBuf = '';
      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(value);
          lineBuf += decoder.decode(value, { stream: true });
          const lines = lineBuf.split('\n');
          lineBuf = lines.pop() || '';
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data: {') || !line.includes('"usage"')) continue;
            try {
              const obj = JSON.parse(line.slice(6));
              const usage = extractUsageFromEvent(obj);
              if (usage) {
                recordSpend(entry.id, calcCostUsd(reqModel, usage), usage, { model: reqModel, worker: workerTag });
                usageCaptured = true;
              }
            } catch { /* partial/non-JSON SSE line */ }
          }
        }
        // Flush any remaining line buffer
        if (!usageCaptured && lineBuf.trim().startsWith('data: {') && lineBuf.includes('"usage"')) {
          try {
            const usage = extractUsageFromEvent(JSON.parse(lineBuf.trim().slice(6)));
            if (usage) { recordSpend(entry.id, calcCostUsd(reqModel, usage), usage, { model: reqModel, worker: workerTag }); usageCaptured = true; }
          } catch {}
        }
      }
      if (!usageCaptured && upstream.ok) recordSpend(entry.id, 0.0005, null, { model: reqModel, worker: workerTag });
      res.end();
      return true;
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(502, { ...corsHeaders, 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: `Upstream proxy error: ${err.message}`, code: 'upstream_error' } }));
      } else {
        try { res.end(); } catch {}
      }
      return true;
    } finally {
      inFlightStreams = Math.max(0, inFlightStreams - 1);
    }
  }

  async function handleRequest(req, res, pathname, readRawBody) {
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, api-key, OpenAI-Beta, x-client-request-id',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    };
    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders);
      res.end();
      return true;
    }
    const sendErr = (status, message, code = 'virtual_key_error') => {
      res.writeHead(status, { ...corsHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message, type: 'virtual_key_error', code } }));
      return true;
    };

    if (req.method === 'GET' && pathname === '/health') {
      res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, service: 'wrkl-vkey-proxy', inFlightStreams, keysCount: (memState.keys || []).length }));
      return true;
    }

    if (req.method === 'GET' && (pathname === '/v1/models' || pathname === '/v1/models/')) {
      const auth = authenticate(req);
      const models = auth.ok ? auth.entry.allowedModels : ['deepseek-v4.1-flash-1017', 'deepseek-v4.1-flash', 'gpt-6.2-sol'];
      res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        object: 'list',
        data: models.map((id) => ({ id, object: 'model', created: 1700000000, owned_by: 'azure-foundry' })),
      }));
      return true;
    }

    if (req.method === 'POST' && (pathname === '/v1/chat/completions' || pathname === '/v1/responses')) {
      const auth = authenticate(req);
      if (!auth.ok) return sendErr(auth.status, auth.error, auth.code);
      let body;
      try {
        const raw = await readRawBody(req, 25 * 1024 * 1024);
        body = JSON.parse(raw || '{}');
      } catch {
        return sendErr(400, 'Invalid JSON body or payload exceeded 25 MB limit.', 'invalid_body');
      }
      return forwardOpenAiEndpoint({
        req,
        res,
        endpointPath: pathname === '/v1/responses' ? '/responses' : '/chat/completions',
        body,
        entry: auth.entry,
        corsHeaders,
        isResponsesApi: pathname === '/v1/responses',
      });
    }

    return false;
  }

  function formatSafeKey(k) {
    rollDailyIfNeeded(k);
    const dailyCap = Number(k.dailyBudgetUsd || 0);
    const softCap = Number(k.softBudgetUsd || 0) || (dailyCap > 0 ? Math.round(dailyCap * 0.75 * 100) / 100 : 0);
    const lifeCap = Number(k.maxBudgetUsd || 0);
    const spentToday = Number(k.spentTodayUsd || 0);
    const softExceeded = softCap > 0 && spentToday >= softCap;
    const hardExceeded = dailyCap > 0 && spentToday >= dailyCap;
    return {
      id: k.id,
      name: k.name,
      keyPrefix: String(k.key || '').slice(0, 18) + '…',
      dailyBudgetUsd: dailyCap,
      softBudgetUsd: softCap,
      spentTodayUsd: spentToday,
      remainingTodayUsd: dailyCap > 0 ? Math.max(0, Math.round((dailyCap - spentToday) * 10000) / 10000) : null,
      softExceeded,
      hardExceeded,
      utcDay: k.utcDay || todayUtc(),
      requestsToday: Number(k.requestsToday || 0),
      cachedSavingsTodayUsd: Number(k.cachedSavingsTodayUsd || 0),
      inTokensToday: Number(k.inTokensToday || 0),
      cachedTokensToday: Number(k.cachedTokensToday || 0),
      outTokensToday: Number(k.outTokensToday || 0),
      totalInTokens: Number(k.totalInTokens || 0),
      totalCachedTokens: Number(k.totalCachedTokens || 0),
      totalOutTokens: Number(k.totalOutTokens || 0),
      maxBudgetUsd: lifeCap,
      spentUsd: Number(k.spentUsd || 0),
      remainingUsd: lifeCap > 0 ? Math.max(0, Math.round((lifeCap - Number(k.spentUsd || 0)) * 10000) / 10000) : null,
      requests: Number(k.requests || 0),
      allowedModels: k.allowedModels,
      rpmLimit: k.rpmLimit,
      revoked: Boolean(k.revoked),
      lastUsedAt: k.lastUsedAt || null,
      byModel: k.byModel || {},
      byWorker: k.byWorker || {},
      dailyHistory: Array.isArray(k.dailyHistory) ? k.dailyHistory.slice(0, 7) : [],
    };
  }

  function listSafe() {
    syncFromDiskIfChanged();
    return (memState.keys || []).map(formatSafeKey);
  }

  function getTelemetrySummary() {
    const keys = listSafe();
    const byModel = {};
    const byWorker = {};
    let spentTodayUsd = 0;
    let spentTotalUsd = 0;
    let requestsToday = 0;
    let cachedSavingsTodayUsd = 0;
    let inTokensToday = 0;
    let cachedTokensToday = 0;
    let outTokensToday = 0;
    const softCapAlerts = [];

    for (const k of keys) {
      spentTodayUsd += k.spentTodayUsd;
      spentTotalUsd += k.spentUsd;
      requestsToday += k.requestsToday;
      cachedSavingsTodayUsd += k.cachedSavingsTodayUsd;
      inTokensToday += k.inTokensToday;
      cachedTokensToday += k.cachedTokensToday;
      outTokensToday += k.outTokensToday;
      if (!k.revoked && (k.softExceeded || k.hardExceeded)) {
        softCapAlerts.push({
          keyId: k.id,
          name: k.name,
          level: k.hardExceeded ? 'hard' : 'soft',
          spentTodayUsd: k.spentTodayUsd,
          softBudgetUsd: k.softBudgetUsd,
          dailyBudgetUsd: k.dailyBudgetUsd,
        });
      }
      for (const [mName, mVal] of Object.entries(k.byModel || {})) {
        const agg = byModel[mName] || (byModel[mName] = { model: mName, usdToday: 0, usdTotal: 0, requestsToday: 0, requestsTotal: 0, inTokensToday: 0, cachedTokensToday: 0, outTokensToday: 0 });
        agg.usdToday += Number(mVal.usdToday || 0);
        agg.usdTotal += Number(mVal.usdTotal || 0);
        agg.requestsToday += Number(mVal.requestsToday || 0);
        agg.requestsTotal += Number(mVal.requestsTotal || 0);
        agg.inTokensToday += Number(mVal.inTokensToday || 0);
        agg.cachedTokensToday += Number(mVal.cachedTokensToday || 0);
        agg.outTokensToday += Number(mVal.outTokensToday || 0);
      }
      for (const [wName, wVal] of Object.entries(k.byWorker || {})) {
        const agg = byWorker[wName] || (byWorker[wName] = { worker: wName, usdToday: 0, usdTotal: 0, requestsToday: 0, requestsTotal: 0 });
        agg.usdToday += Number(wVal.usdToday || 0);
        agg.usdTotal += Number(wVal.usdTotal || 0);
        agg.requestsToday += Number(wVal.requestsToday || 0);
        agg.requestsTotal += Number(wVal.requestsTotal || 0);
      }
    }
    return {
      ok: true,
      utcDay: todayUtc(),
      inFlightStreams,
      totals: {
        spentTodayUsd: Math.round(spentTodayUsd * 10000) / 10000,
        spentTotalUsd: Math.round(spentTotalUsd * 10000) / 10000,
        requestsToday,
        cachedSavingsTodayUsd: Math.round(cachedSavingsTodayUsd * 10000) / 10000,
        inTokensToday,
        cachedTokensToday,
        outTokensToday,
      },
      softCapAlerts,
      keys,
      byModel: Object.values(byModel).sort((a, b) => (b.usdToday - a.usdToday) || (b.usdTotal - a.usdTotal)),
      byWorker: Object.values(byWorker).sort((a, b) => (b.usdToday - a.usdToday) || (b.usdTotal - a.usdTotal)),
    };
  }

  return {
    ensureKey,
    updateKey,
    handleRequest,
    listSafe,
    getTelemetrySummary,
    flushNow,
    getInFlightCount: () => inFlightStreams,
  };
}
