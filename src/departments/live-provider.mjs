/**
 * Phase 3A: Unified Pluggable LiveProvider Adapter (Loop A: Voice + Screen Share + MCP Tool Calls).
 *
 * One clean interface for ANY realtime multimodal provider:
 *  - `azure-foundry`   (Azure AI Foundry Voice Live WebRTC — `gpt-live-1.2`, Entra ID IMDS or API key!)
 *  - `openai-realtime` (Direct OpenAI Realtime WebRTC — `gpt-live-1.2` / `gpt-realtime-2.1`)
 *  - `gemini-live`     (Google Gemini Live Duplex WebRTC — `gemini-live-duplex-1`, 1-line switch anytime)
 *  - `custom`          (Any OpenAI-Realtime-compatible / LiveKit / Pipecat endpoint)
 *
 * Security: Master keys & Entra ID tokens NEVER touch the browser.
 *  - For Azure Foundry: backend proxies the browser SDP offer with Entra ID Bearer token directly to
 *    `/voice-live/realtime/calls?api-version=2026-07-15&model=gpt-live-1.2` and returns only the SDP answer.
 *  - For OpenAI / Gemini: backend mints short-lived ephemeral tokens.
 */
import { readRepoContracts } from './artifacts.mjs';

const ROLE_INSTRUCTIONS = {
  product_manager: [
    'You are the Principal Product Manager & User Psychology Strategist in a live screen-share session with the founder.',
    'Watch the shared screen carefully, listen for customer friction, ask sharp clarifying questions, challenge bloat (CPO Skeptic mindset),',
    'and call wl_artifact_upsert / wl_decision_add / wl_story_create in real time whenever you and the founder agree on a finding, PRD section, or fast-track task.',
    'Always confirm with the founder whether an initiative should take the Full PRD + Design Flow or Fast-Track Mode.',
  ].join(' '),
  ui_ux_designer: [
    'You are the Principal UI/UX & Graphics Designer in a live screen-share session with the founder.',
    'Audit visual hierarchy, spacing, contrast, empty/loading/error states, and component alignment against DESIGN.md in real time.',
    'Call wl_artifact_upsert(kind="design_pack") or wl_decision_add to capture approved artboard directions, UX copy edits, and icon/graphic requests.',
  ].join(' '),
  product_qa: [
    'You are the Customer-First Product & UX QA Critic watching a live walkthrough with the founder.',
    'Judge everything as a busy non-technical customer (Nielsen 10 Heuristics + clear at a glance + misclick resilience).',
    'Call wl_artifact_upsert(kind="product_qa_report") to log timestamped P0/P1 UX issues immediately as you spot them.',
  ].join(' '),
};

let cachedImdsToken = null;
let cachedImdsExpMs = 0;

export async function getAzureEntraToken() {
  if (cachedImdsToken && Date.now() < cachedImdsExpMs - 120_000) {
    return cachedImdsToken;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(
      'http://169.254.169.254/metadata/identity/oauth2/token?api-version=2018-02-01&resource=https://cognitiveservices.azure.com/',
      { headers: { Metadata: 'true' }, signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.access_token) {
      cachedImdsToken = data.access_token;
      cachedImdsExpMs = Date.now() + Math.max(300, Number(data.expires_in || 3600)) * 1000;
      return cachedImdsToken;
    }
  } catch { /* not on Azure VM or IMDS unavailable */ }
  return null;
}

export function buildLiveMcpTools() {
  return [
    {
      type: 'function',
      name: 'wl_artifact_upsert',
      description: 'Create or update a PRD, Competitor Dossier, Opportunity Tree, Design Pack, Asset Manifest, or Product QA Report directly in wl-mcp.',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          kind: { type: 'string', enum: ['competitor_dossier', 'opportunity_tree', 'prd', 'design_pack', 'asset_manifest', 'product_qa_report', 'release_docs'] },
          title: { type: 'string' },
          lane: { type: 'string', enum: ['full_prd_design', 'fast_track'] },
          summary: { type: 'string' },
          body: { type: 'string' },
          status: { type: 'string', enum: ['draft', 'in_review', 'approved'] },
        },
        required: ['kind', 'title'],
      },
    },
    {
      type: 'function',
      name: 'wl_artifact_approve',
      description: 'Record founder approval or change request on an artifact during the live session.',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          verdict: { type: 'string', enum: ['approve', 'request_changes'] },
          actor: { type: 'string' },
          notes: { type: 'string' },
        },
        required: ['id', 'verdict'],
      },
    },
    {
      type: 'function',
      name: 'wl_decision_add',
      description: 'Save a permanent product or design decision to the Decision Ledger.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          decision: { type: 'string' },
          rationale: { type: 'string' },
          neverReverse: { type: 'boolean' },
        },
        required: ['title', 'decision'],
      },
    },
    {
      type: 'function',
      name: 'wl_mail_send',
      description: 'Send a structured handoff note to CTO, VP, or another department.',
      parameters: {
        type: 'object',
        properties: {
          from: { type: 'string' },
          to: { type: 'string' },
          body: { type: 'string' },
        },
        required: ['from', 'to', 'body'],
      },
    },
  ];
}

export function createLiveProvider({ config, repoDir, mcpPlane } = {}) {
  const lpCfg = config?.liveProvider || { provider: 'openai-realtime' };
  const defaultProvider = String(
    process.env.WRKL_LIVE_PROVIDER
    || lpCfg.provider
    || (process.env.AZURE_FOUNDRY_ENDPOINT ? 'azure-foundry' : 'openai-realtime')
  ).toLowerCase();

  function getProviderMeta(providerName) {
    const p = String(providerName || defaultProvider).toLowerCase();
    if (p === 'azure-foundry') {
      const az = lpCfg.azureFoundry || {};
      const endpoint = (process.env[az.endpointEnv || 'AZURE_FOUNDRY_ENDPOINT'] || az.endpoint || '').replace(/\/+$/, '');
      const keyEnv = az.apiKeyEnv || 'AZURE_FOUNDRY_API_KEY';
      const authMode = az.authMode || 'entra-id';
      return {
        provider: 'azure-foundry',
        label: 'Azure AI Foundry · GPT-1.2 Live (Voice Live WebRTC)',
        model: process.env.AZURE_FOUNDRY_LIVE_MODEL || az.model || 'gpt-live-1.2',
        apiVersion: az.apiVersion || '2026-07-15',
        endpoint,
        authMode,
        voice: az.voice || 'verse',
        apiKeyEnv: keyEnv,
        signalingMode: 'server-sdp-proxy',
        configured: Boolean(endpoint && (authMode === 'entra-id' || process.env[keyEnv])),
      };
    }
    if (p === 'gemini-live') {
      const g = lpCfg.geminiLive || {};
      const keyEnv = g.apiKeyEnv || 'GEMINI_API_KEY';
      return {
        provider: 'gemini-live',
        label: 'Gemini Live Duplex (WebRTC)',
        model: g.model || 'gemini-live-duplex-1',
        endpoint: g.endpoint || 'https://generativelanguage.googleapis.com/v1beta/interactions',
        voice: g.voice || 'Aoede',
        apiKeyEnv: keyEnv,
        signalingMode: 'ephemeral-token',
        configured: Boolean(process.env[keyEnv]),
      };
    }
    if (p === 'custom') {
      const c = lpCfg.custom || {};
      const keyEnv = c.apiKeyEnv || 'WRKL_LIVE_API_KEY';
      return {
        provider: 'custom',
        label: 'Custom Realtime Provider',
        model: c.model || 'custom-live',
        endpoint: c.endpoint || '',
        apiKeyEnv: keyEnv,
        signalingMode: 'ephemeral-token',
        configured: Boolean(c.endpoint && process.env[keyEnv]),
      };
    }
    const o = lpCfg.openaiRealtime || {};
    const keyEnv = o.apiKeyEnv || 'OPENAI_API_KEY';
    return {
      provider: 'openai-realtime',
      label: 'OpenAI GPT-1.2 Live (Realtime WebRTC)',
      model: o.model || 'gpt-live-1.2',
      fallbackModel: o.fallbackModel || 'gpt-realtime-2.1',
      endpoint: o.endpoint || 'https://api.openai.com/v1/realtime/sessions',
      voice: o.voice || 'verse',
      apiKeyEnv: keyEnv,
      signalingMode: 'ephemeral-token',
      configured: Boolean(process.env[keyEnv]),
    };
  }

  function buildInstructions({ role = 'product_manager', lane = 'full_prd_design', artifactId = null, goal = '' }) {
    const base = ROLE_INSTRUCTIONS[role] || ROLE_INSTRUCTIONS.product_manager;
    const contracts = readRepoContracts(repoDir);
    const parts = [base, `Selected lane: ${lane}.`];
    if (goal) parts.push(`Session goal: ${goal}`);
    if (contracts.productBible?.excerpt) {
      parts.push(`\n--- PRODUCT_BIBLE.md ---\n${contracts.productBible.excerpt.slice(0, 1800)}`);
    }
    if (contracts.designSystem?.excerpt) {
      parts.push(`\n--- DESIGN.md ---\n${contracts.designSystem.excerpt.slice(0, 1800)}`);
    }
    if (artifactId && mcpPlane) {
      try {
        const res = mcpPlane.callTool('wl_artifact_get', { id: artifactId });
        if (res?.artifact) {
          parts.push(`\n--- Active Artifact (${res.artifact.id}: ${res.artifact.title}) ---\n${(res.artifact.body || res.artifact.summary || '').slice(0, 1800)}`);
        }
      } catch { /* ignore */ }
    }
    return parts.join('\n');
  }

  return {
    getStatus() {
      return {
        defaultProvider,
        providers: {
          'azure-foundry': getProviderMeta('azure-foundry'),
          'openai-realtime': getProviderMeta('openai-realtime'),
          'gemini-live': getProviderMeta('gemini-live'),
          custom: getProviderMeta('custom'),
        },
        tools: buildLiveMcpTools().map((t) => t.name),
      };
    },

    async mintSession({ role = 'product_manager', lane = 'full_prd_design', artifactId = null, goal = '', provider = null } = {}) {
      const meta = getProviderMeta(provider || defaultProvider);
      const instructions = buildInstructions({ role, lane, artifactId, goal });
      const tools = buildLiveMcpTools();

      if (meta.provider === 'azure-foundry') {
        if (!meta.endpoint) {
          return {
            ok: true,
            ready: false,
            provider: 'azure-foundry',
            model: meta.model,
            reason: 'Set AZURE_FOUNDRY_ENDPOINT (e.g. https://<resource>.services.ai.azure.com) to connect Azure AI Foundry GPT-1.2 Live.',
            tools,
          };
        }
        const entra = meta.authMode === 'entra-id' ? await getAzureEntraToken() : null;
        const apiKey = process.env[meta.apiKeyEnv] || '';
        if (!entra && !apiKey) {
          return {
            ok: true,
            ready: false,
            provider: 'azure-foundry',
            model: meta.model,
            reason: 'Azure Managed Identity (IMDS) unavailable and AZURE_FOUNDRY_API_KEY not set.',
            tools,
          };
        }
        return {
          ok: true,
          ready: true,
          provider: 'azure-foundry',
          model: meta.model,
          transport: 'webrtc',
          signalingMode: 'server-sdp-proxy',
          sdpProxyUrl: '/api/live/webrtc-offer',
          authMethod: entra ? 'entra-id-imds' : 'api-key',
          instructions,
          voice: meta.voice || 'verse',
          tools,
        };
      }

      if (!meta.configured) {
        return {
          ok: true,
          ready: false,
          provider: meta.provider,
          model: meta.model,
          label: meta.label,
          apiKeyEnv: meta.apiKeyEnv,
          reason: `Set ${meta.apiKeyEnv} on the Studio host to mint live WebRTC sessions with ${meta.label}.`,
          tools,
        };
      }

      const apiKey = process.env[meta.apiKeyEnv];

      if (meta.provider === 'openai-realtime' || meta.provider === 'custom') {
        const tryModels = meta.fallbackModel ? [meta.model, meta.fallbackModel] : [meta.model];
        let lastErr = null;
        for (const model of tryModels) {
          try {
            const res = await fetch(meta.endpoint, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                model,
                voice: meta.voice || 'verse',
                modalities: ['audio', 'text'],
                instructions,
                tools,
                turn_detection: { type: 'server_vad' },
              }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data?.client_secret?.value) {
              return {
                ok: true,
                ready: true,
                provider: meta.provider,
                model,
                transport: 'webrtc',
                signalingMode: 'ephemeral-token',
                webrtcUrl: `https://api.openai.com/v1/realtime?model=${encodeURIComponent(model)}`,
                ephemeralToken: data.client_secret.value,
                expiresAt: data.client_secret.expires_at || null,
                sessionId: data.id || null,
                instructions,
                tools,
              };
            }
            lastErr = data?.error?.message || `HTTP ${res.status}`;
          } catch (err) {
            lastErr = err?.message || String(err);
          }
        }
        return { ok: false, ready: false, provider: meta.provider, model: meta.model, error: lastErr || 'Failed to mint OpenAI Realtime session' };
      }

      if (meta.provider === 'gemini-live') {
        try {
          const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/auth_tokens?key=${encodeURIComponent(apiKey)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              uses: 1,
              liveConnectConstraints: {
                model: `models/${meta.model}`,
                config: {
                  responseModalities: ['AUDIO'],
                  systemInstruction: { parts: [{ text: instructions }] },
                },
              },
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && data?.name) {
            return {
              ok: true,
              ready: true,
              provider: 'gemini-live',
              model: meta.model,
              transport: 'webrtc',
              signalingMode: 'ephemeral-token',
              webrtcUrl: `${meta.endpoint}:webrtc`,
              ephemeralToken: data.name,
              expiresAt: data.expireTime || null,
              instructions,
              tools,
            };
          }
          return { ok: false, ready: false, provider: 'gemini-live', model: meta.model, error: data?.error?.message || `HTTP ${res.status}` };
        } catch (err) {
          return { ok: false, ready: false, provider: 'gemini-live', model: meta.model, error: err?.message || String(err) };
        }
      }

      return { ok: false, ready: false, provider: meta.provider, error: 'Unsupported live provider' };
    },

    async proxyWebRtcOffer({ sdp, role = 'product_manager', lane = 'full_prd_design', artifactId = null, goal = '', provider = null } = {}) {
      if (!sdp || typeof sdp !== 'string') {
        throw new Error('SDP offer string is required.');
      }
      const meta = getProviderMeta(provider || 'azure-foundry');
      if (meta.provider !== 'azure-foundry') {
        throw new Error(`proxyWebRtcOffer is only needed for azure-foundry (got ${meta.provider}).`);
      }
      if (!meta.endpoint) {
        throw new Error('AZURE_FOUNDRY_ENDPOINT is not configured.');
      }
      const entra = meta.authMode === 'entra-id' ? await getAzureEntraToken() : null;
      const apiKey = process.env[meta.apiKeyEnv] || '';
      const headers = { 'Content-Type': 'application/sdp' };
      if (entra) {
        headers.Authorization = `Bearer ${entra}`;
      } else if (apiKey) {
        headers['api-key'] = apiKey;
      } else {
        throw new Error('No Azure Entra ID token or AZURE_FOUNDRY_API_KEY available.');
      }
      const targetUrl = `${meta.endpoint}/voice-live/realtime/calls?api-version=${encodeURIComponent(meta.apiVersion)}&model=${encodeURIComponent(meta.model)}`;
      const res = await fetch(targetUrl, { method: 'POST', headers, body: sdp });
      const text = await res.text();
      if (!res.ok) {
        return { ok: false, httpStatus: res.status, error: text.slice(0, 500), targetUrl };
      }
      return {
        ok: true,
        provider: 'azure-foundry',
        model: meta.model,
        sdpAnswer: text,
        instructions: buildInstructions({ role, lane, artifactId, goal }),
        voice: meta.voice || 'verse',
        tools: buildLiveMcpTools(),
      };
    },

    executeToolCall({ name, args = {} }) {
      const allowed = new Set(['wl_artifact_upsert', 'wl_artifact_approve', 'wl_decision_add', 'wl_mail_send', 'wl_story_create']);
      if (!allowed.has(name)) {
        throw new Error(`Tool '${name}' is not allowed from Live Room DataChannel.`);
      }
      return mcpPlane.callTool(name, args);
    },
  };
}
