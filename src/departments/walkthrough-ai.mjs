/**
 * wrkl AI Narrated Walkthrough Synthesizer (Direction 2 — Auto-Framed, Auto-Annotated, Editable Report).
 *
 * Takes a natural "walk & talk" browsing session (word-timestamped voice transcript + Retina keyframes
 * + exact DOM bounding boxes + React Fiber / CSS tokens + console/network telemetry) and produces an
 * editable, vision-grounded annotated storyboard report for BOTH:
 *   1. Workloom Bug & UX Audits (`intent: 'bug'`)
 *   2. Competitor Inspiration / Reference Flows (`intent: 'reference'`, e.g. Attio, Linear, Stripe)
 *
 * Provider Support (zero lock-in):
 *   - 'studio' (default): uses Azure AI Foundry (Entra ID, gpt-6.3-astra / gpt-6.2-sol) or GEMINI_API_KEY
 *   - 'gemini' (BYOK): user's own Gemini API key (per-request only, never stored on server)
 *   - 'openai' (BYOK): user's own OpenAI API key (per-request only, never stored on server)
 *   - Deterministic DOM-aligned fallback if offline / no LLM configured
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getAzureEntraToken } from './live-provider.mjs';
import { renderDocArtboardHtml } from '../artboards/doc-artboard-runtime.mjs';

function inferProductFromUrl(urlStr = '') {
  try {
    const host = new URL(urlStr).hostname.replace(/^www\./i, '').toLowerCase();
    if (host.includes('workloom') || host === 'localhost' || host === '127.0.0.1') return 'Workloom';
    const core = host.replace(/^(app|studio|dashboard|console|my)\./, '').split('.')[0] || host;
    return core.charAt(0).toUpperCase() + core.slice(1);
  } catch {
    return 'Web App';
  }
}

function tryParseJson(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : s;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try { return JSON.parse(candidate.slice(start, end + 1)); } catch { return null; }
}

function readKeyframeBase64(kf, resolveMediaPath) {
  try {
    if (kf.screenshotDataUrl && String(kf.screenshotDataUrl).startsWith('data:image/')) {
      const m = String(kf.screenshotDataUrl).match(/^data:(image\/[a-z0-9+.-]+);base64,(.+)$/i);
      if (m && m[2].length < 2_200_000) return { mime: m[1], base64: m[2] };
    }
    if (kf.screenshotFile && typeof resolveMediaPath === 'function') {
      const full = resolveMediaPath(kf.screenshotFile);
      if (full && existsSync(full)) {
        const buf = readFileSync(full);
        if (buf.length > 0 && buf.length < 1_600_000) {
          return { mime: 'image/png', base64: buf.toString('base64') };
        }
      }
    }
  } catch {}
  return null;
}

function defaultAnnotationsFromTarget(kf, stepNum, intent) {
  const r = kf?.target?.rect;
  const vw = Math.max(320, Number(kf?.viewport?.width || 1440));
  const vh = Math.max(240, Number(kf?.viewport?.height || 900));
  if (!r || !r.width || !r.height) return [];
  const xPct = Math.max(0.5, Math.min(96, (Number(r.x || 0) / vw) * 100));
  const yPct = Math.max(0.5, Math.min(96, (Number(r.y || 0) / vh) * 100));
  const wPct = Math.max(2, Math.min(99 - xPct, (Number(r.width || 40) / vw) * 100));
  const hPct = Math.max(2, Math.min(99 - yPct, (Number(r.height || 24) / vh) * 100));
  const lbl = kf?.target?.reactComponent
    ? `${stepNum}. <${kf.target.reactComponent}>`
    : `${stepNum}. ${(kf?.target?.textSnippet || kf?.target?.tagName || 'Target').slice(0, 32)}`;
  return [{
    id: `ann-${stepNum}-1`,
    type: 'box',
    xPct: Number(xPct.toFixed(2)),
    yPct: Number(yPct.toFixed(2)),
    wPct: Number(wPct.toFixed(2)),
    hPct: Number(hPct.toFixed(2)),
    label: lbl,
    color: intent === 'reference' ? '#4450BE' : '#DC2626',
  }];
}

function normalizeRouteSection(pathname = '') {
  const clean = String(pathname || '/').split('?')[0].split('#')[0] || '/';
  return clean
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
    .replace(/\/[0-9a-f]{16,}(?=\/|$)/gi, '/:id')
    .replace(/\/\d{4,}(?=\/|$)/g, '/:id');
}

/**
 * Route-stratified chronological keyframe selector.
 * Guarantees representation from EVERY distinct route/section visited (never front-truncated
 * when a founder spends 2 minutes on section 1 and then tours 4 more sections!).
 */
export function selectStratifiedKeyframes(keyframes = [], maxCount = 24) {
  const kfs = Array.isArray(keyframes) ? keyframes.filter(Boolean) : [];
  if (kfs.length <= maxCount) return kfs.slice();

  const picked = new Set();
  const bySection = new Map();
  for (let i = 0; i < kfs.length; i++) {
    const sec = normalizeRouteSection(kfs[i].pathname || kfs[i].url || '/');
    if (!bySection.has(sec)) bySection.set(sec, []);
    bySection.get(sec).push(i);
  }

  // Pass 1: Guarantee at least 1 high-signal frame per distinct section (preferring manual/hover/route)
  for (const indices of bySection.values()) {
    if (picked.size >= maxCount) break;
    const best = indices.find((i) => ['manual', 'hover', 'route', 'start'].includes(kfs[i].reason)) ?? indices[0];
    picked.add(best);
  }

  // Pass 2: Preserve manual snaps & hover-lock frames across the timeline
  for (let i = 0; i < kfs.length && picked.size < maxCount; i++) {
    if (['manual', 'hover'].includes(kfs[i].reason)) picked.add(i);
  }

  // Pass 3: Ensure a 2nd frame per multi-frame section (e.g. last frame on that section)
  for (const indices of bySection.values()) {
    if (picked.size >= maxCount) break;
    if (indices.length > 1) {
      const last = indices[indices.length - 1];
      if (!picked.has(last)) picked.add(last);
    }
  }

  // Pass 4: Fill any remaining slots evenly across the whole chronological timeline
  const remaining = [];
  for (let i = 0; i < kfs.length; i++) if (!picked.has(i)) remaining.push(i);
  const need = maxCount - picked.size;
  if (need > 0 && remaining.length) {
    const stride = remaining.length / need;
    for (let j = 0; j < need; j++) {
      const idx = remaining[Math.min(remaining.length - 1, Math.floor(j * stride))];
      picked.add(idx);
    }
  }

  return [...picked].sort((a, b) => a - b).map((i) => kfs[i]);
}

function buildDeterministicWalkthrough({ mode, sourceProduct, transcript, transcriptSegments, keyframes, synthesisWarning = null }) {
  const intent = mode === 'reference' ? 'reference' : 'bug';
  const segs = Array.isArray(transcriptSegments) ? transcriptSegments : [];
  const allKfs = Array.isArray(keyframes) ? keyframes : [];
  const kfs = selectStratifiedKeyframes(allKfs, 24);
  const lastKfTs = kfs.length ? Math.max(...kfs.map((k) => Number(k.tOffsetMs || 0))) : 0;

  // Map transcript segments to nearest keyframe (within 25s); keep post-capture narration separately so nothing is dropped!
  const notesByKf = new Map();
  const trailingSegs = [];
  for (const s of segs) {
    if (!s?.text) continue;
    const t = Number(s.tOffsetMs || 0);
    if (!kfs.length || (t > lastKfTs + 20_000 && segs.length > 1)) {
      trailingSegs.push(s);
      continue;
    }
    let best = kfs[0];
    let bestDist = Infinity;
    for (const kf of kfs) {
      const d = Math.abs(Number(kf.tOffsetMs || 0) - t);
      if (d < bestDist) { bestDist = d; best = kf; }
    }
    const arr = notesByKf.get(best.id) || [];
    arr.push(String(s.text).trim());
    notesByKf.set(best.id, arr);
  }

  const frames = kfs.map((kf, idx) => {
    const stepNumber = idx + 1;
    const spoken = (notesByKf.get(kf.id) || []).join(' ').trim();
    const targetLabel = kf.target?.reactComponent
      ? `<${kf.target.reactComponent}>`
      : (kf.target?.textSnippet || kf.target?.selector || kf.pathname || `Step ${stepNumber}`).slice(0, 56);
    const hasErr = (kf.consoleErrors || []).length > 0 || (kf.failedRequests || []).length > 0;
    const badge = intent === 'reference'
      ? (kf.reason === 'hover' ? 'DELIGHT' : (idx === 0 ? 'ENTRY' : 'UX_PATTERN'))
      : (hasErr ? 'BUG' : (kf.reason === 'hover' ? 'FRICTION' : 'FLOW_STEP'));
    return {
      keyframeId: kf.id,
      stepNumber,
      badge,
      title: spoken ? spoken.slice(0, 72) : `${kf.reason === 'route' ? 'Navigated to' : 'Interacted with'} ${targetLabel}`,
      note: spoken || kf.note || `Captured on ${kf.pathname || kf.url || 'page'} (${kf.reason || 'step'}).`,
      agentDirective: intent === 'reference'
        ? `Study ${sourceProduct}'s interaction on ${targetLabel} and adapt the pattern cleanly to Workloom UI Kit v2.`
        : `Inspect ${kf.target?.sourceFile || kf.target?.selector || kf.pathname || 'this view'} and fix the reported issue.`,
      tOffsetMs: Number(kf.tOffsetMs || 0),
      url: kf.url || '',
      pathname: kf.pathname || '',
      screenshotUrl: kf.screenshotUrl || null,
      screenshotFile: kf.screenshotFile || null,
      viewport: kf.viewport || { width: 1440, height: 900 },
      target: kf.target || null,
      consoleErrors: kf.consoleErrors || [],
      failedRequests: kf.failedRequests || [],
      annotations: defaultAnnotationsFromTarget(kf, stepNumber, intent),
    };
  });

  // Preserve any spoken topics narrated after the last screenshot so later sections are NEVER lost
  if (trailingSegs.length) {
    const chunks = [];
    let cur = { tOffsetMs: Number(trailingSegs[0].tOffsetMs || 0), texts: [] };
    for (const seg of trailingSegs) {
      const t = Number(seg.tOffsetMs || 0);
      if (cur.texts.length && (t - cur.tOffsetMs > 35_000 || cur.texts.join(' ').length > 280)) {
        chunks.push(cur);
        cur = { tOffsetMs: t, texts: [] };
      }
      cur.texts.push(String(seg.text).trim());
    }
    if (cur.texts.length) chunks.push(cur);
    for (const ch of chunks.slice(0, 6)) {
      const stepNumber = frames.length + 1;
      const spoken = ch.texts.join(' ').trim();
      frames.push({
        keyframeId: `narrated-${stepNumber}`,
        stepNumber,
        badge: 'TAKEAWAY',
        title: spoken.slice(0, 72),
        note: spoken,
        agentDirective: intent === 'reference'
          ? `Adapt this narrated ${sourceProduct} capability cleanly into Workloom UI Kit v2.`
          : `Address this narrated finding from the walkthrough.`,
        tOffsetMs: ch.tOffsetMs,
        url: '',
        pathname: '(narrated)',
        screenshotUrl: null,
        screenshotFile: null,
        viewport: { width: 1440, height: 900 },
        target: null,
        consoleErrors: [],
        failedRequests: [],
        annotations: [],
      });
    }
  }

  const observedTokens = [];
  for (const kf of kfs.slice(0, 12)) {
    const cs = kf.target?.computedStyles;
    if (!cs) continue;
    const line = `${kf.target.tagName || 'el'} (${(kf.target.textSnippet || kf.target.selector || '').slice(0, 28)}): font=${cs.fontSize || '?'}, color=${cs.color || '?'}, bg=${cs.backgroundColor || '?'}, display=${cs.display || '?'}`;
    if (!observedTokens.includes(line)) observedTokens.push(line);
  }

  return {
    title: `${intent === 'reference' ? `${sourceProduct} UX Inspiration` : `${sourceProduct} Bug Walkthrough`} (${frames.length} frames)`,
    summary: String(transcript || '').trim().slice(0, 500)
      || `Narrated ${intent === 'reference' ? 'competitor reference' : 'bug'} walkthrough across ${frames.length} captured frames on ${sourceProduct}.`,
    intent,
    sourceProduct,
    modelUsed: 'deterministic-dom-aligner',
    synthesisWarning: synthesisWarning || null,
    frames,
    overallDirectives: frames.slice(0, 8).map((f) => `${f.stepNumber}. [${f.badge}] ${f.agentDirective}`),
    designTokensObserved: observedTokens.slice(0, 10),
  };
}

function resolveStudioProxyForWalkthrough() {
  const proxyUrl = String(process.env.WRKL_VKEY_PROXY_URL || '').replace(/\/+$/, '');
  if (!proxyUrl) return null;
  try {
    const keysFile = join(process.env.WRKL_STUDIO_DATA_DIR || join(process.env.HOME || '/tmp', '.wl', 'studio'), 'virtual-keys.json');
    if (!existsSync(keysFile)) return null;
    const data = JSON.parse(readFileSync(keysFile, 'utf8'));
    const entry = (data.keys || []).find((k) => k.name === 'studio-consultancy' && !k.revoked && k.key);
    if (entry) return { url: `${proxyUrl}/chat/completions`, token: entry.key };
  } catch {}
  return null;
}

async function callAzureFoundryVision({ system, userParts, maxTokens = 8000 }) {
  const proxy = resolveStudioProxyForWalkthrough();
  const endpoint = String(process.env.AZURE_FOUNDRY_ENDPOINT || '').replace(/\/+$/, '');
  if (!proxy && !endpoint) throw new Error('AZURE_FOUNDRY_ENDPOINT not configured');
  const token = proxy ? proxy.token : await getAzureEntraToken();
  const targetUrl = proxy ? proxy.url : `${endpoint}/openai/v1/chat/completions`;
  const models = ['gpt-6.3-astra', 'gpt-6.2-sol'];
  let lastErr = null;
  for (const model of models) {
    try {
      const res = await fetch(targetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: userParts },
          ],
          max_completion_tokens: maxTokens,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
      const text = data?.choices?.[0]?.message?.content || '';
      if (text) return { text, modelUsed: proxy ? `vkey-proxy/${model}` : `azure-foundry/${model}` };
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('Azure Foundry vision call failed');
}

async function callOpenAiVision({ apiKey, model = 'gpt-4.1', system, userParts, maxTokens = 8000 }) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: userParts },
      ],
      max_completion_tokens: maxTokens,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `OpenAI HTTP ${res.status}`);
  return { text: data?.choices?.[0]?.message?.content || '', modelUsed: `openai/${model}` };
}

async function callGeminiVision({ apiKey, model = 'gemini-2.5-flash', system, textPrompt, images }) {
  const models = [model, 'gemini-4-neon', 'gemini-4-helium', 'gemini-2.5-flash'].filter((v, i, a) => v && a.indexOf(v) === i);
  let lastErr = null;
  for (const m of models) {
    try {
      const parts = [{ text: `${system}\n\n${textPrompt}` }];
      for (const img of images) {
        parts.push({ text: `Keyframe ${img.id} (${img.label}):` });
        parts.push({ inline_data: { mime_type: img.mime, data: img.base64 } });
      }
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { temperature: 0.2, maxOutputTokens: 8000 } }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || `Gemini HTTP ${res.status}`);
      const text = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('\n').trim();
      if (text) return { text, modelUsed: `gemini/${m}` };
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('Gemini vision call failed');
}

/**
 * Synthesize a narrated walkthrough into an auto-framed, auto-annotated, editable report.
 */
export async function synthesizeWalkthroughReport({
  mode = 'auto',
  sourceProduct = '',
  url = '',
  transcript = '',
  transcriptSegments = [],
  keyframes = [],
  byok = null,
  resolveMediaPath = null,
} = {}) {
  const cleanProduct = String(sourceProduct || inferProductFromUrl(url || keyframes[0]?.url || '')).trim();
  const inferredIntent = mode === 'reference' || mode === 'bug'
    ? mode
    : (cleanProduct.toLowerCase() === 'workloom' ? 'bug' : 'reference');
  const rawKfs = Array.isArray(keyframes) ? keyframes.slice(0, 80) : [];
  const kfs = selectStratifiedKeyframes(rawKfs, 24);
  const fullTranscript = String(transcript || '').trim()
    || (Array.isArray(transcriptSegments) ? transcriptSegments.map((s) => s.text).join(' ').trim() : '');

  const fallback = buildDeterministicWalkthrough({
    mode: inferredIntent,
    sourceProduct: cleanProduct,
    transcript: fullTranscript,
    transcriptSegments,
    keyframes: rawKfs,
  });

  if (!kfs.length && !fullTranscript) return fallback;

  // Select up to 12 route-stratified PNG screenshots (covering EVERY distinct product section visited!)
  const visionCandidates = selectStratifiedKeyframes(kfs, 12);
  const visionImages = [];
  for (const kf of visionCandidates) {
    const img = readKeyframeBase64(kf, resolveMediaPath);
    if (img) visionImages.push({ id: kf.id, label: `${kf.reason || 'step'} @ ${Math.round((kf.tOffsetMs || 0) / 1000)}s on ${kf.pathname || '/'}`, ...img });
  }

  const sectionsVisited = [...new Set(rawKfs.map((k) => normalizeRouteSection(k.pathname || k.url || '/')))];

  const system = [
    'You are a Principal Product & UX Engineer turning a founder\'s live narrated browser walkthrough into a crystal-clear, auto-annotated visual spec for coding and product agents.',
    inferredIntent === 'reference'
      ? `MODE: COMPETITOR INSPIRATION / REFERENCE (${cleanProduct}). Extract EVERY UX pattern, feature area, interaction choreography, layout hierarchy, and micro-detail the founder showed or praised across the ENTIRE session. Frame every directive as "Adapt this pattern cleanly into Workloom UI Kit v2 — never copy brand/copy".`
      : 'MODE: WORKLOOM BUG & UX AUDIT. Pinpoint every broken flow, visual glitch, console/API failure, and UX friction the founder narrated across the ENTIRE session. Anchor directives to the exact React components, DOM selectors, routes, and failed requests.',
    'Return ONLY valid JSON matching this exact schema:',
    '{',
    '  "title": "Crisp 6-12 word report title covering ALL major areas toured",',
    '  "summary": "2-4 sentence answer-first executive takeaway covering every product area discussed",',
    '  "frames": [',
    '    {',
    '      "keyframeId": "exact id from keyframes input (or null for a narrated-only TAKEAWAY card)",',
    '      "badge": "BUG|UX_PATTERN|DELIGHT|FRICTION|FLOW_STEP|TAKEAWAY",',
    '      "title": "Action title (<=12 words)",',
    '      "note": "Clear explanation grounded in what the founder said at this timestamp",',
    '      "agentDirective": "Exact concrete build/fix instruction for the coding or product agent",',
    '      "tOffsetMs": 0,',
    '      "annotations": [',
    '        { "type": "box", "xPct": 0-100, "yPct": 0-100, "wPct": 2-95, "hPct": 2-95, "label": "1. Short callout", "color": "#4450BE or #DC2626" }',
    '      ]',
    '    }',
    '  ],',
    '  "overallDirectives": ["4-10 crisp, concrete engineering/design directives covering ALL toured areas"],',
    '  "designTokensObserved": ["observed font sizes, spacing, colors, hover timing if relevant"]',
    '}',
    `CRITICAL COVERAGE RULE: The walkthrough spanned ${sectionsVisited.length} distinct route(s): ${sectionsVisited.join(', ') || '(narrated)'}.`,
    'You MUST include AT LEAST ONE frame for EVERY distinct route/section visited AND EVERY distinct topic narrated in the transcript (e.g. CRM/People/Companies/Emails/Files/Notes/Workflows — NEVER drop later areas to focus only on the first area!). If the founder narrated an area after screenshots ended, include a dedicated TAKEAWAY frame with keyframeId: null and its timestamp so nothing is lost. Keep 4-16 high-signal frames in chronological order. Prefer exact DOM target.rect percentages when placing annotation boxes, refined by what you see in the screenshot.',
  ].join('\n');

  const kfMeta = kfs.map((kf) => ({
    id: kf.id,
    tOffsetMs: kf.tOffsetMs || 0,
    reason: kf.reason || 'step',
    url: kf.url || '',
    pathname: kf.pathname || '',
    section: normalizeRouteSection(kf.pathname || kf.url || '/'),
    viewport: kf.viewport || { width: 1440, height: 900 },
    target: kf.target || null,
    consoleErrors: (kf.consoleErrors || []).slice(0, 4),
    failedRequests: (kf.failedRequests || []).slice(0, 4),
  }));

  const textPrompt = JSON.stringify({
    intent: inferredIntent,
    sourceProduct: cleanProduct,
    sectionsVisited,
    transcript: fullTranscript.slice(0, 24000),
    transcriptSegments: (transcriptSegments || []).slice(0, 240),
    keyframes: kfMeta,
  });

  const userParts = [{ type: 'text', text: textPrompt }];
  for (const img of visionImages) {
    userParts.push({ type: 'text', text: `Keyframe ${img.id} (${img.label}):` });
    userParts.push({ type: 'image_url', image_url: { url: `data:${img.mime};base64,${img.base64}`, detail: 'low' } });
  }

  let aiOut = null;
  let aiError = null;
  try {
    const rawProv = String(byok?.provider || 'studio').toLowerCase();
    const key = String(byok?.apiKey || '').trim();
    // If user pasted a Studio virtual key (sk-wl-...) in BYOK OpenAI, route transparently via Studio Azure Foundry!
    const prov = (rawProv === 'openai' && key.startsWith('sk-wl-')) ? 'studio' : rawProv;
    if (prov === 'openai' && key) {
      aiOut = await callOpenAiVision({ apiKey: key, model: byok?.model || 'gpt-4.1', system, userParts });
    } else if (prov === 'gemini' && key) {
      aiOut = await callGeminiVision({ apiKey: key, model: byok?.model || 'gemini-2.5-flash', system, textPrompt, images: visionImages });
    } else if (process.env.AZURE_FOUNDRY_ENDPOINT) {
      aiOut = await callAzureFoundryVision({ system, userParts });
    } else if (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY) {
      aiOut = await callGeminiVision({ apiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY, model: 'gemini-4-neon', system, textPrompt, images: visionImages });
    } else {
      aiError = 'No Vision AI provider configured on Studio (set AZURE_FOUNDRY_ENDPOINT or BYOK key).';
    }
  } catch (err) {
    aiError = err?.message || String(err);
    console.error('[wrkl-walkthrough] Vision synthesis failed, using deterministic fallback:', aiError);
    return { ...fallback, synthesisWarning: `AI Vision fallback (${aiError.slice(0, 180)})` };
  }

  const parsed = tryParseJson(aiOut?.text);
  if (!parsed || !Array.isArray(parsed.frames) || !parsed.frames.length) {
    const reason = aiError || 'Vision model returned empty or invalid JSON';
    if (!aiError) console.error('[wrkl-walkthrough] Vision parse fallback:', reason);
    return { ...fallback, synthesisWarning: `AI Vision fallback (${reason.slice(0, 180)})` };
  }

  const kfById = new Map(rawKfs.map((k) => [k.id, k]));
  const normalizedFrames = [];
  for (let i = 0; i < parsed.frames.length; i++) {
    const f = parsed.frames[i];
    const hasExplicitNull = f.keyframeId === null || f.keyframeId === '' || String(f.keyframeId || '').startsWith('narrated-');
    const kf = hasExplicitNull ? null : (kfById.get(f.keyframeId) || null);
    const stepNumber = normalizedFrames.length + 1;
    const rawAnns = kf && Array.isArray(f.annotations) && f.annotations.length
      ? f.annotations.slice(0, 6).map((a, ai) => ({
          id: `ann-${stepNumber}-${ai + 1}`,
          type: a.type === 'pin' ? 'pin' : 'box',
          xPct: Math.max(0.5, Math.min(96, Number(a.xPct ?? 10))),
          yPct: Math.max(0.5, Math.min(96, Number(a.yPct ?? 10))),
          wPct: Math.max(2, Math.min(98, Number(a.wPct ?? 24))),
          hPct: Math.max(2, Math.min(98, Number(a.hPct ?? 12))),
          label: String(a.label || `${stepNumber}. Highlight`).slice(0, 64),
          color: /^#[0-9a-fA-F]{6}$/.test(String(a.color || '')) ? a.color : (inferredIntent === 'reference' ? '#4450BE' : '#DC2626'),
        }))
      : (kf ? defaultAnnotationsFromTarget(kf, stepNumber, inferredIntent) : []);

    normalizedFrames.push({
      keyframeId: kf ? kf.id : `narrated-${stepNumber}`,
      stepNumber,
      badge: String(f.badge || (kf ? (inferredIntent === 'reference' ? 'UX_PATTERN' : 'BUG') : 'TAKEAWAY')).toUpperCase().slice(0, 20),
      title: String(f.title || `Step ${stepNumber}`).slice(0, 120),
      note: String(f.note || '').slice(0, 1400),
      agentDirective: String(f.agentDirective || '').slice(0, 600),
      tOffsetMs: Number(kf ? kf.tOffsetMs : (f.tOffsetMs || 0)),
      url: kf?.url || '',
      pathname: kf?.pathname || '(narrated)',
      screenshotUrl: kf?.screenshotUrl || null,
      screenshotFile: kf?.screenshotFile || null,
      viewport: kf?.viewport || { width: 1440, height: 900 },
      target: kf?.target || null,
      consoleErrors: kf?.consoleErrors || [],
      failedRequests: kf?.failedRequests || [],
      annotations: rawAnns,
    });
  }

  // Post-AI Coverage Guard: ensure EVERY distinct route section from the walkthrough is represented!
  const coveredSections = new Set(normalizedFrames.filter((f) => f.pathname && f.pathname !== '(narrated)').map((f) => normalizeRouteSection(f.pathname)));
  for (const fbFrame of fallback.frames) {
    if (!fbFrame.pathname || fbFrame.pathname === '(narrated)') continue;
    const sec = normalizeRouteSection(fbFrame.pathname);
    if (!coveredSections.has(sec)) {
      coveredSections.add(sec);
      normalizedFrames.push({ ...fbFrame });
    }
  }
  normalizedFrames.sort((a, b) => Number(a.tOffsetMs || 0) - Number(b.tOffsetMs || 0));
  normalizedFrames.forEach((f, idx) => { f.stepNumber = idx + 1; });

  return {
    title: String(parsed.title || fallback.title).slice(0, 140),
    summary: String(parsed.summary || fallback.summary).slice(0, 1000),
    intent: inferredIntent,
    sourceProduct: cleanProduct,
    modelUsed: aiOut?.modelUsed || 'studio-ai',
    synthesisWarning: null,
    frames: normalizedFrames.length ? normalizedFrames : fallback.frames,
    overallDirectives: Array.isArray(parsed.overallDirectives) && parsed.overallDirectives.length
      ? parsed.overallDirectives.slice(0, 12).map((d) => String(d).slice(0, 320))
      : fallback.overallDirectives,
    designTokensObserved: Array.isArray(parsed.designTokensObserved)
      ? parsed.designTokensObserved.slice(0, 12).map((d) => String(d).slice(0, 240))
      : fallback.designTokensObserved,
  };
}

/**
 * Format a finalized (human-edited) Walkthrough Capture as a surgical Markdown spec for CXO / Coding / CPO agents.
 */
export function formatWalkthroughForAgent(capture, { target = 'cxo' } = {}) {
  const rep = capture.walkthroughReport || {};
  const intent = capture.intent || rep.intent || 'bug';
  const product = capture.sourceProduct || rep.sourceProduct || 'Workloom';
  const frames = rep.frames || [];
  const header = intent === 'reference'
    ? `[COMPETITOR REFERENCE WALKTHROUGH · ${product.toUpperCase()}] ${capture.title || rep.title}`
    : `[VISUAL BUG WALKTHROUGH · ${product.toUpperCase()}] ${capture.title || rep.title}`;

  const lines = [
    `# ${header}`,
    '',
    `- **Capture ID:** \`${capture.id}\``,
    `- **Intent:** ${intent === 'reference' ? `Competitor UX Inspiration from ${product} (adapt cleanly to Workloom UI Kit v2 — do NOT copy brand/copy)` : 'Workloom Bug & UX Fix'}`,
    `- **URL:** ${capture.url || '(multiple pages)'}`,
    `- **Synthesized by:** ${rep.modelUsed || 'wrkl-walkthrough'} · **Frames:** ${frames.length}`,
    '',
    '## Answer-First Summary',
    rep.summary || capture.note || '',
    '',
  ];

  if ((rep.overallDirectives || []).length) {
    lines.push(target === 'planning' ? '## Product & UX Takeaways' : '## Concrete Engineering & UX Directives');
    for (const d of rep.overallDirectives) lines.push(`- ${d}`);
    lines.push('');
  }

  if ((rep.designTokensObserved || []).length) {
    lines.push('## Observed UI & Motion Tokens');
    for (const t of rep.designTokensObserved) lines.push(`- \`${t}\``);
    lines.push('');
  }

  lines.push('## Annotated Storyboard Frames');
  for (const f of frames) {
    lines.push(`### ${f.stepNumber}. [${f.badge}] ${f.title}`);
    if (f.pathname || f.url) lines.push(`- **Route:** \`${f.pathname || f.url}\` (@ ${Math.round((f.tOffsetMs || 0) / 1000)}s)`);
    if (f.target?.reactComponent) lines.push(`- **Component:** \`<${f.target.reactComponent}>\`${f.target.sourceFile ? ` (\`${f.target.sourceFile}\`)` : ''}`);
    if (f.target?.selector) lines.push(`- **Selector:** \`${f.target.selector}\``);
    lines.push(`- **Observation:** ${f.note}`);
    if (f.agentDirective) lines.push(`- **Action:** ${f.agentDirective}`);
    if ((f.annotations || []).length) {
      lines.push(`- **Annotated Callouts:** ${f.annotations.map((a) => `"${a.label}" (${a.xPct}%,${a.yPct}% ${a.wPct}×${a.hPct}%)`).join(' · ')}`);
    }
    if ((f.failedRequests || []).length) {
      lines.push(`- **Failed APIs:** ${f.failedRequests.map((n) => `${n.status} ${n.method} ${n.url}`).join('; ')}`);
    }
    if ((f.consoleErrors || []).length) {
      lines.push(`- **Console Errors:** ${f.consoleErrors.map((e) => e.message).join('; ')}`);
    }
    lines.push('');
  }

  if (capture.transcript) {
    lines.push('## Full Narrated Transcript', '', `> ${String(capture.transcript).replace(/\n+/g, '\n> ')}`, '');
  }

  return lines.join('\n');
}

/**
 * Render a Walkthrough Capture inside our standalone Claude-Style Docs & PDF Artboard.
 */
export function renderWalkthroughDocArtboard(capture, opts = {}) {
  const rep = capture.walkthroughReport || {};
  const intent = capture.intent || rep.intent || 'bug';
  const product = capture.sourceProduct || rep.sourceProduct || 'Workloom';
  const frames = rep.frames || [];
  const citations = [];
  for (const f of frames) {
    if (f.target?.sourceFile) citations.push({ label: f.target.sourceFile, kind: 'file' });
    else if (f.url) citations.push({ label: `${f.stepNumber}. ${f.pathname || f.url}`, href: f.url, kind: 'url' });
  }
  const md = formatWalkthroughForAgent(capture, { target: intent === 'reference' ? 'planning' : 'cxo' });
  return renderDocArtboardHtml({
    id: capture.id,
    title: capture.title || rep.title || 'Narrated Walkthrough Report',
    subtitle: `${intent === 'reference' ? `Competitor Reference (${product})` : `Bug & UX Audit (${product})`} · ${frames.length} annotated frames`,
    kind: intent === 'reference' ? 'competitor_dossier' : 'advisory',
    badge: intent === 'reference' ? `INSPIRATION · ${product.toUpperCase()}` : 'AI WALKTHROUGH · AUDIT',
    scope: capture.projectId && capture.projectId !== 'default' ? capture.projectId : 'GLOBAL',
    author: rep.modelUsed || 'wrkl Walkthrough AI',
    updatedAt: String(capture.updatedAt || capture.createdAt || '').slice(0, 10),
    verdict: rep.summary || capture.note || '',
    markdown: md,
    citations,
    meta: [
      { label: 'Intent', value: intent === 'reference' ? 'Inspiration' : 'Bug Audit', tone: intent === 'reference' ? 'accent' : 'ok' },
      { label: 'Frames', value: `${frames.length} annotated` },
      { label: 'Product', value: product },
      { label: 'PDF Layout', value: 'A4 / Letter', tone: 'accent' },
    ],
  }, opts);
}
