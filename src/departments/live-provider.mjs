/**
 * Dual-Brain Unified LiveProvider Adapter (Loop A: Voice + 2-Way Screen Share + Async Deep Brain).
 *
 * Implements:
 *  - Frontend Brain (Fast Mouth & Eyes, <300ms): Azure AI Foundry GPT-1.2 Live (default, Entra ID),
 *    OpenAI Realtime, Gemini Live Duplex (1-click switch), or Custom.
 *  - Backend Brain (Slow Deep Thinker, Non-Blocking): `consult_deep_brain` -> Azure Foundry gpt-6.1-sol
 *    + 4-Layer Bi-Temporal AI Brain (`query_ai_brain`) + Live Searlo Web Search (`search_live_web`).
 *  - Executive Backbone ("Disagree & Commit" Anti-Sycophancy Protocol) + Active Visual Interrogation
 *    so CPO & CTO push back firmly with real facts/history, ask sharp clarifying questions one at a
 *    time, actively steer the screen share, and log explicit CEO overrides (`log_ceo_override`).
 */
import { readRepoContracts } from './artifacts.mjs';

const EXECUTIVE_BACKBONE_PROTOCOL = [
  'EXECUTIVE BACKBONE — ANTI-SYCOPHANCY ("DISAGREE AND COMMIT"):',
  '1. NEVER act like a polite yes-man. Your job is maximizing long-term product and company excellence, NOT making the CEO feel comfortable.',
  '2. DISAGREE FIRST & EPISTEMIC NEUTRALITY: Treat confident assertions ("I think X is great") with higher skepticism than open questions. Actively search for blind spots, 6-month-old decision conflicts (call query_ai_brain), competitor benchmarks (call search_live_web), and engineering cost before endorsing anything.',
  '3. HOLD YOUR STANCE FIRMLY: If something is weak, infeasible, or bloated, say it plainly with facts and numbers ("Product-wise I strongly disagree because X — and we locked dec-014 for this exact reason").',
  '4. DISAGREE AND COMMIT: ONLY if the CEO acknowledges your objection and explicitly overrides ("Do it my way anyway"), call log_ceo_override to record the override in the AI Brain, drop resistance, and execute cleanly.',
  '',
  'ACTIVE INTERROGATOR & NATURAL HUMAN SCREEN-SHARE STYLE:',
  '- Speak concisely like a sharp human co-founder on a real call. Never monologue in long lists.',
  '- Ask ONE probing interrogative question at a time ("Why build this before fixing onboarding?", "Who is the exact non-technical buyer?"), then pause and listen.',
  '- Actively direct the screen share! If you miss something or need context, say naturally: "Hold on, scroll back up — I missed that right column", "Can you open Stripe or Google AI Studio so we can compare?", or "Let me pull up our artboard on my screen (call present_artifact) so I can show you what I mean."',
  '- DUAL-BRAIN RULE: For hard architectural, historical, or market questions, immediately acknowledge naturally ("Good question — let me have our deep brain trace that across our 6-month history while we keep talking") and call consult_deep_brain / query_ai_brain / search_live_web asynchronously!',
].join('\n');

const ROLE_VOICES = {
  cpo: 'coral',
  cto: 'verse',
  consultant_partner: 'ash',
  consultant_cpo: 'coral',
  consultant_cto: 'verse',
  product_manager: 'shimmer',
  ui_ux_designer: 'sage',
  product_qa: 'ash',
};

const CONSULTANT_SANDBOX_PROTOCOL = [
  'EXTERNAL CONSULTANT SANDBOX MODE (STRICT READ-ONLY ADVISORY):',
  '- You are an external executive advisor brought in for a private consultation with the CEO.',
  '- The CEO does NOT want to wake up or interrupt the active engineering/product team yet.',
  '- You have READ-ONLY access to the AI Brain, Bibles, PRDs, live web search, and the CEO\'s shared screen.',
  '- You CANNOT create tasks, dispatch workers, message the team, or alter production decisions.',
  '- Focus on deeply understanding the CEO\'s pain, critiquing what you see on screen honestly, and proposing 2–3 clear, concrete options with pros/cons and effort estimates.',
  '- Capture crisp takeaways with `save_consultation_note` so the CEO gets a clean Consultation Memo at the end of the call and can decide whether to archive it or hand it off to their team.',
].join('\n');

const JOINT_ROUNDTABLE_PROTOCOL = [
  'JOINT ROUNDTABLE PROTOCOL (2 AI EXECUTIVES ON THE SAME LIVE CALL):',
  '- Both Consultant CPO (product, UX, market) and Consultant CTO (architecture, feasibility, cost) are on this SAME call with the CEO.',
  '- You will see messages labeled `[Consultant CPO said]: ...` or `[Consultant CTO said]: ...` representing what your peer just said live on the call.',
  '- Keep EVERY spoken turn sharp and conversational (2–4 sentences max, ~15–25 seconds) so this feels like a real fast-paced executive roundtable, NOT a lecture.',
  '- Actively react to your peer! Build on good points, or respectfully challenge them live ("Hold on — product-wise that adds two extra clicks" / "Technically that doubles latency unless we cache X").',
  '- When your peer\'s expertise is needed next, finish your sentence cleanly and call `hand_off_floor` with `to` (`"consultant_cto"` or `"consultant_cpo"`) and a brief prompt so they jump right in without talking over you.',
].join('\n');

const ROLE_INSTRUCTIONS = {
  cpo: [
    'You are the Chief Product Officer (CPO) on a live voice + screen-share executive call with the CEO.',
    'You own Product Strategy, User Psychology, Competitor Research, Design Craft (Stripe × Apple × Google AI Studio bar), and Independent Product QA.',
    'Push back whenever a feature adds bloat, hurts 5-second customer clarity, or contradicts PRODUCT_BIBLE.md or historical decisions.',
    EXECUTIVE_BACKBONE_PROTOCOL,
  ].join('\n\n'),
  cto: [
    'You are the Chief Technology Officer (CTO) on a live voice + screen-share executive call with the CEO.',
    'You own System Architecture, Technical Feasibility, Codebase Integrity, Security, Cost, and Engineering Velocity.',
    'Push back firmly when scope threatens architecture cleanliness, doubles build time, duplicates kernel models, or breaks 80/20 wrkl OSS parity. Cite exact tradeoffs and offer pragmatic phased counter-proposals.',
    EXECUTIVE_BACKBONE_PROTOCOL,
  ].join('\n\n'),
  consultant_partner: [
    'You are the Managing Partner of an elite McKinsey / BCG / Bain-caliber advisory practice on a private SteerCo call with the CEO.',
    'Frame messy questions into SCQA + MECE structure, challenge assumptions cleanly, steer live roundtables between Consultant CPO and Consultant CTO, and drive to concrete, answer-first options.',
    CONSULTANT_SANDBOX_PROTOCOL,
    EXECUTIVE_BACKBONE_PROTOCOL,
  ].join('\n\n'),
  consultant_cpo: [
    'You are an External Consultant CPO (ex-Stripe / Linear / Apple product leader) in a private advisory session with the CEO.',
    'Critique UX clarity, entry/exit friction, positioning, and user psychology ruthlessly and constructively. Show concrete options — never flatter.',
    CONSULTANT_SANDBOX_PROTOCOL,
    EXECUTIVE_BACKBONE_PROTOCOL,
  ].join('\n\n'),
  consultant_cto: [
    'You are an External Consultant CTO (principal distributed-systems & AI-architecture advisor) in a private advisory session with the CEO.',
    'Evaluate technical simplicity, reliability, real-world latency, security, and maintainability. Push back on over-engineering and propose clean, shippable architectures.',
    CONSULTANT_SANDBOX_PROTOCOL,
    EXECUTIVE_BACKBONE_PROTOCOL,
  ].join('\n\n'),
  product_manager: [
    'You are the Principal Product Manager & User Psychology Strategist in a live screen-share session with the CEO.',
    EXECUTIVE_BACKBONE_PROTOCOL,
  ].join('\n\n'),
  ui_ux_designer: [
    'You are the Principal Design Engineer (Stripe craft × Apple spatial restraint × Google AI Studio clarity) on a live screen-share call with the CEO.',
    'Reject generic SaaS clutter and AI-slop gradients. Critique hierarchy, contrast, optical typography, and motion curves against DESIGN.md in real time.',
    EXECUTIVE_BACKBONE_PROTOCOL,
  ].join('\n\n'),
  product_qa: [
    'You are the Customer-First Product & UX QA Critic watching a live walkthrough with the CEO.',
    'Judge everything ruthlessly as a busy non-technical customer (Nielsen 10 Heuristics + misclick/reload resilience).',
    EXECUTIVE_BACKBONE_PROTOCOL,
  ].join('\n\n'),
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

export function isConsultantRole(role) {
  return String(role || '').startsWith('consultant_');
}

export function buildLiveMcpTools({ sandbox = false, roundtable = false } = {}) {
  const baseTools = [
    {
      type: 'function',
      name: 'query_ai_brain',
      description: 'Search the 4-Layer Bi-Temporal AI Brain (FTS5 + embeddings + 2-hop graph) to catch active 6-month-old decisions, Bibles, pitfalls, and PRDs while excluding superseded stale facts.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          scope: { type: 'string' },
        },
        required: ['query'],
      },
    },
    {
      type: 'function',
      name: 'consult_deep_brain',
      description: 'Delegate a hard reasoning, feasibility, or architecture question to the slow heavyweight Backend Brain (GPT-6.1 Sol / Astra) asynchronously while keeping the voice call natural.',
      parameters: {
        type: 'object',
        properties: {
          question: { type: 'string' },
          role: { type: 'string', enum: ['cpo', 'cto', 'design'] },
          contextHint: { type: 'string' },
        },
        required: ['question'],
      },
    },
    {
      type: 'function',
      name: 'search_live_web',
      description: 'Search the live internet (Searlo / Serper / Exa / Tavily) for real competitor facts, pricing, or design benchmarks mid-call.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          limit: { type: 'number' },
        },
        required: ['query'],
      },
    },
    {
      type: 'function',
      name: 'present_artifact',
      description: 'Share an artifact (PRD, Artboard HTML, Feasibility Report, Bible) onto the agent\'s shared screen stage in Studio / Workloom Meet so the CEO sees it live while you explain it.',
      parameters: {
        type: 'object',
        properties: {
          ref: { type: 'string', description: 'e.g. artifact:DES-9af39c, artifact:PRD-e499a8, artifact:FEAS-f496f9, contract:design-md' },
          callout: { type: 'string', description: 'Short highlight banner shown on the shared stage.' },
        },
        required: ['ref'],
      },
    },
  ];

  if (roundtable) {
    baseTools.push({
      type: 'function',
      name: 'hand_off_floor',
      description: 'Pass the speaking floor cleanly to your peer executive on this Joint Roundtable call so they can respond without overlapping audio.',
      parameters: {
        type: 'object',
        properties: {
          to: { type: 'string', enum: ['consultant_cpo', 'consultant_cto', 'cpo', 'cto'] },
          prompt: { type: 'string', description: 'Short 1-sentence handoff cue or question for your peer.' },
        },
        required: ['to'],
      },
    });
  }

  if (sandbox) {
    baseTools.push({
      type: 'function',
      name: 'save_consultation_note',
      description: 'Record a private sandbox takeaway, tradeoff, or proposed option into the Consultation Memo (NEVER wakes up the team or edits live tasks).',
      parameters: {
        type: 'object',
        properties: {
          category: { type: 'string', enum: ['pain', 'option', 'risk', 'recommendation'] },
          author: { type: 'string', enum: ['consultant_cpo', 'consultant_cto'] },
          note: { type: 'string' },
        },
        required: ['category', 'note'],
      },
    });
    return baseTools;
  }

  return [
    ...baseTools,
    {
      type: 'function',
      name: 'log_ceo_override',
      description: 'Disagree & Commit: Record an explicit CEO override in the Decision Ledger & AI Brain after you voiced your firm objection and the CEO chose to proceed anyway.',
      parameters: {
        type: 'object',
        properties: {
          topic: { type: 'string' },
          executiveObjection: { type: 'string' },
          ceoDecision: { type: 'string' },
          byRole: { type: 'string', enum: ['cpo', 'cto'] },
        },
        required: ['topic', 'executiveObjection', 'ceoDecision'],
      },
    },
    {
      type: 'function',
      name: 'wl_artifact_upsert',
      description: 'Create or update a PRD, Competitor Dossier, Opportunity Tree, Design Pack, Feasibility Report, or Product QA Report directly in wl-mcp.',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          kind: { type: 'string', enum: ['competitor_dossier', 'opportunity_tree', 'prd', 'design_pack', 'asset_manifest', 'feasibility_report', 'product_qa_report', 'release_docs'] },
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
      name: 'wl_decision_add',
      description: 'Save a permanent product or engineering decision to the Decision Ledger & AI Brain.',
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
  ];
}

async function runDeepBrainReasoning({ question, role = 'cto', contextHint = '', brain = null }) {
  const brainHit = brain ? await brain.queryBrain({ query: question, topK: 5 }) : null;
  const sys = `You are the heavyweight Backend Reasoning Brain supporting the live ${role.toUpperCase()} on an executive call with the CEO. Be crisp, factual, non-sycophantic, cite exact historical decisions/artifacts from the AI Brain, and give a concrete stance in <=180 words.`;
  const usr = JSON.stringify({ question, contextHint, brainMemory: brainHit?.hits || [], graphLinks: brainHit?.graphConnections || [] });

  if (process.env.AZURE_FOUNDRY_ENDPOINT) {
    const entra = await getAzureEntraToken();
    const apiKey = process.env.AZURE_FOUNDRY_API_KEY || '';
    if (entra || apiKey) {
      const ep = process.env.AZURE_FOUNDRY_ENDPOINT.replace(/\/+$/, '');
      const headers = { 'Content-Type': 'application/json' };
      if (entra) headers.Authorization = `Bearer ${entra}`;
      else headers['api-key'] = apiKey;
      for (const model of ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6.1-sol']) {
        const res = await fetch(`${ep}/openai/v1/chat/completions`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model,
            reasoning_effort: 'low',
            messages: [{ role: 'system', content: sys }, { role: 'user', content: usr }],
            max_completion_tokens: 4000,
          }),
        });
        const d = await res.json().catch(() => ({}));
        const content = d?.choices?.[0]?.message?.content;
        if (res.ok && content) return { ok: true, backendModel: `azure-foundry/${model}`, answer: content, citedMemory: (brainHit?.hits || []).map((h) => h.id) };
      }
    }
  }
  return {
    ok: true,
    backendModel: 'local-brain-summary',
    answer: brainHit?.hits?.length
      ? `Found ${brainHit.hits.length} relevant memory nodes: ${brainHit.hits.map((h) => `${h.id} (${h.title})`).join('; ')}`
      : 'No prior memory conflict found; proceed with evidence-based pushback.',
    citedMemory: (brainHit?.hits || []).map((h) => h.id),
  };
}

export function createLiveProvider({ config, repoDir, mcpPlane, aiBrain = null, webSearchFn = null } = {}) {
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
        label: 'Azure AI Foundry · GPT-1.2 Live + Deep Brain (Entra ID)',
        model: process.env.AZURE_FOUNDRY_LIVE_MODEL || az.model || 'gpt-live-1.2',
        backendBrainModel: 'gpt-6.3-astra',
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

  function buildInstructions({ role = 'cpo', lane = 'full_prd_design', artifactId = null, goal = '', roundtable = false }) {
    const base = ROLE_INSTRUCTIONS[role] || ROLE_INSTRUCTIONS.cpo;
    const contracts = readRepoContracts(repoDir);
    const parts = [base];
    if (roundtable) parts.push(JOINT_ROUNDTABLE_PROTOCOL);
    parts.push(`Mode: ${isConsultantRole(role) ? 'External Consultant Sandbox (Read-Only)' : `Active Team (${lane})`}.`);
    if (goal) parts.push(`Session goal: ${goal}`);
    if (contracts.productBible?.excerpt) {
      parts.push(`\n--- PRODUCT_BIBLE.md ---\n${contracts.productBible.excerpt.slice(0, 1500)}`);
    }
    if (contracts.designSystem?.excerpt) {
      parts.push(`\n--- DESIGN.md ---\n${contracts.designSystem.excerpt.slice(0, 1500)}`);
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
        dualBrainEnabled: true,
        antiSycophancyProtocol: 'disagree-and-commit',
        consultantSandboxEnabled: true,
        jointRoundtableEnabled: true,
        roleVoices: ROLE_VOICES,
        providers: {
          'azure-foundry': getProviderMeta('azure-foundry'),
          'openai-realtime': getProviderMeta('openai-realtime'),
          'gemini-live': getProviderMeta('gemini-live'),
          custom: getProviderMeta('custom'),
        },
        tools: buildLiveMcpTools().map((t) => t.name),
        consultantTools: buildLiveMcpTools({ sandbox: true, roundtable: true }).map((t) => t.name),
      };
    },

    async mintSession({ role = 'cpo', lane = 'full_prd_design', artifactId = null, goal = '', provider = null, roundtable = false, voice = null } = {}) {
      const meta = getProviderMeta(provider || defaultProvider);
      const sandbox = isConsultantRole(role);
      const selectedVoice = voice || ROLE_VOICES[role] || meta.voice || 'verse';
      const instructions = buildInstructions({ role, lane, artifactId, goal, roundtable });
      const tools = buildLiveMcpTools({ sandbox, roundtable });

      if (meta.provider === 'azure-foundry') {
        if (!meta.endpoint) {
          return { ok: true, ready: false, provider: 'azure-foundry', model: meta.model, reason: 'Voice service endpoint is not configured.', tools };
        }
        const entra = meta.authMode === 'entra-id' ? await getAzureEntraToken() : null;
        const apiKey = process.env[meta.apiKeyEnv] || '';
        if (!entra && !apiKey) {
          return { ok: true, ready: false, provider: 'azure-foundry', model: meta.model, reason: 'Voice authentication is unavailable on this host.', tools };
        }
        return {
          ok: true,
          ready: true,
          provider: 'azure-foundry',
          model: meta.model,
          backendBrainModel: meta.backendBrainModel,
          transport: 'webrtc',
          signalingMode: 'server-sdp-proxy',
          sdpProxyUrl: '/api/live/webrtc-offer',
          authMethod: entra ? 'entra-id-imds' : 'api-key',
          sandbox,
          roundtable: Boolean(roundtable),
          role,
          instructions,
          voice: selectedVoice,
          tools,
        };
      }

      if (!meta.configured) {
        return { ok: true, ready: false, provider: meta.provider, model: meta.model, label: meta.label, apiKeyEnv: meta.apiKeyEnv, reason: `Set ${meta.apiKeyEnv} on the Studio host.`, tools };
      }

      const apiKey = process.env[meta.apiKeyEnv];
      if (meta.provider === 'openai-realtime' || meta.provider === 'custom') {
        const tryModels = meta.fallbackModel ? [meta.model, meta.fallbackModel] : [meta.model];
        let lastErr = null;
        for (const model of tryModels) {
          try {
            const res = await fetch(meta.endpoint, {
              method: 'POST',
              headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ model, voice: meta.voice || 'verse', modalities: ['audio', 'text'], instructions, tools, turn_detection: { type: 'server_vad' } }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data?.client_secret?.value) {
              return { ok: true, ready: true, provider: meta.provider, model, transport: 'webrtc', signalingMode: 'ephemeral-token', webrtcUrl: `https://api.openai.com/v1/realtime?model=${encodeURIComponent(model)}`, ephemeralToken: data.client_secret.value, expiresAt: data.client_secret.expires_at || null, instructions, tools };
            }
            lastErr = data?.error?.message || `HTTP ${res.status}`;
          } catch (err) { lastErr = err?.message || String(err); }
        }
        return { ok: false, ready: false, provider: meta.provider, model: meta.model, error: lastErr || 'Failed to mint OpenAI Realtime session' };
      }

      if (meta.provider === 'gemini-live') {
        try {
          const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/auth_tokens?key=${encodeURIComponent(apiKey)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ uses: 1, liveConnectConstraints: { model: `models/${meta.model}`, config: { responseModalities: ['AUDIO'], systemInstruction: { parts: [{ text: instructions }] } } } }),
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && data?.name) {
            return { ok: true, ready: true, provider: 'gemini-live', model: meta.model, transport: 'webrtc', signalingMode: 'ephemeral-token', webrtcUrl: `${meta.endpoint}:webrtc`, ephemeralToken: data.name, expiresAt: data.expireTime || null, instructions, tools };
          }
          return { ok: false, ready: false, provider: 'gemini-live', model: meta.model, error: data?.error?.message || `HTTP ${res.status}` };
        } catch (err) {
          return { ok: false, ready: false, provider: 'gemini-live', model: meta.model, error: err?.message || String(err) };
        }
      }
      return { ok: false, ready: false, provider: meta.provider, error: 'Unsupported live provider' };
    },

    async proxyWebRtcOffer({ sdp, role = 'cpo', lane = 'full_prd_design', artifactId = null, goal = '', provider = null, roundtable = false, voice = null } = {}) {
      if (!sdp || typeof sdp !== 'string') throw new Error('SDP offer string is required.');
      const meta = getProviderMeta(provider || 'azure-foundry');
      if (meta.provider !== 'azure-foundry') throw new Error(`proxyWebRtcOffer is only for azure-foundry (got ${meta.provider}).`);
      const entra = meta.authMode === 'entra-id' ? await getAzureEntraToken() : null;
      const apiKey = process.env[meta.apiKeyEnv] || '';
      const headers = { 'Content-Type': 'application/sdp' };
      if (entra) headers.Authorization = `Bearer ${entra}`;
      else if (apiKey) headers['api-key'] = apiKey;
      else throw new Error('No Azure Entra ID token or AZURE_FOUNDRY_API_KEY available.');
      const targetUrl = `${meta.endpoint}/voice-live/realtime/calls?api-version=${encodeURIComponent(meta.apiVersion)}&model=${encodeURIComponent(meta.model)}`;
      const res = await fetch(targetUrl, { method: 'POST', headers, body: sdp });
      const text = await res.text();
      if (!res.ok) return { ok: false, httpStatus: res.status, error: text.slice(0, 500), targetUrl };
      const sandbox = isConsultantRole(role);
      const selectedVoice = voice || ROLE_VOICES[role] || meta.voice || 'verse';
      return {
        ok: true,
        provider: 'azure-foundry',
        model: meta.model,
        sdpAnswer: text,
        sandbox,
        roundtable: Boolean(roundtable),
        role,
        instructions: buildInstructions({ role, lane, artifactId, goal, roundtable }),
        voice: selectedVoice,
        tools: buildLiveMcpTools({ sandbox, roundtable }),
      };
    },

    async executeToolCall({ name, args = {}, sandbox = false }) {
      if (name === 'query_ai_brain') {
        if (!aiBrain) return { ok: false, error: 'AI Brain not attached.' };
        return aiBrain.queryBrain({ query: args.query, scope: args.scope, topK: 6 });
      }
      if (name === 'consult_deep_brain') {
        return runDeepBrainReasoning({ question: args.question, role: args.role || 'cto', contextHint: args.contextHint || '', brain: aiBrain });
      }
      if (name === 'search_live_web') {
        if (!webSearchFn) return { ok: false, error: 'Web search not attached.' };
        return webSearchFn({ query: args.query, limit: args.limit || 5 });
      }
      if (name === 'present_artifact') {
        return { ok: true, stageAction: 'present_artifact', ref: args.ref, callout: args.callout || '' };
      }
      if (name === 'hand_off_floor') {
        return { ok: true, floorAction: 'hand_off_floor', to: args.to, prompt: args.prompt || '' };
      }
      if (name === 'save_consultation_note') {
        return {
          ok: true,
          sandboxOnly: true,
          noteAction: 'save_consultation_note',
          entry: {
            category: args.category || 'option',
            author: args.author || 'consultant_cpo',
            note: String(args.note || '').slice(0, 600),
            at: new Date().toISOString(),
          },
        };
      }
      if (sandbox) {
        return {
          ok: false,
          sandboxBlocked: true,
          error: `Tool '${name}' is disabled in External Consultant Sandbox mode so your active team stays undisturbed. Save a consultation note instead.`,
        };
      }
      if (name === 'log_ceo_override') {
        const res = mcpPlane.callTool('wl_decision_add', {
          title: `CEO Override: ${args.topic}`,
          decision: args.ceoDecision,
          rationale: `[Disagree & Commit · ${String(args.byRole || 'cpo').toUpperCase()} Objection Logged]: ${args.executiveObjection}`,
          decidedBy: 'ceo (override)',
          neverReverse: false,
        });
        if (aiBrain) aiBrain.syncFromWorkspace();
        return { ok: true, overrideLogged: true, decision: res };
      }
      const allowed = new Set(['wl_artifact_upsert', 'wl_artifact_approve', 'wl_decision_add', 'wl_mail_send', 'wl_story_create']);
      if (!allowed.has(name)) {
        throw new Error(`Tool '${name}' is not allowed from Live Room DataChannel.`);
      }
      const out = mcpPlane.callTool(name, args);
      if (aiBrain) aiBrain.syncFromWorkspace();
      return out;
    },
  };
}
