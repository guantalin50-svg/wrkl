/**
 * wrkl Capture Engine (v2) — Full Agentation + Jam.dev Parity, Native to wrkl & Workloom Studio.
 *
 * Captures atomic, zero-loss bug & UX items directly from any browser page (Chrome Extension or /capture.js):
 *  - Agentation parity: Element pin, Area/Marquee drag select, Text-highlight quote pin, Animation freeze,
 *    CSS selector, React Fiber component tree, dev source file/line, computed styles, 2-way interactive pin threads
 *  - Jam.dev parity: Rolling 90s Instant Replay DOM buffer, Video+Mic clips with synced timeline,
 *    Screenshot Annotation Editor (arrows/boxes/text/blur), Console errors, Full HAR 1.2 (fetch + XHR + headers + GraphQL),
 *    WebSocket frames, Storage/Environment snapshot, Click/route breadcrumbs, 1-click Copy Markdown for AI Agents
 *  - CEO-to-CTO Zero-Loss Ledger: Numbered atomic items (#1..#N) with 1-click Batch Send (Push-on-Mail) & Story creation
 */
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { formatWalkthroughForAgent } from './walkthrough-ai.mjs';

const REDACT_KEYS = /pass(word)?|token|secret|auth(orization)?|cookie|api[-_]?key|session|bearer|credit[-_]?card|cvv|ssn/i;
const REDACT_TEXT_PATTERNS = [
  [/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]'],
  [/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, '[REDACTED_JWT]'],
  [/\b(?:sk|pk|ghp|gho|xoxb|xoxp|AIza)[-_A-Za-z0-9]{16,}\b/g, '[REDACTED_KEY]'],
  [/\b(?:\d[ -]*?){13,19}\b/g, '[REDACTED_NUM]'],
];

export function sanitizeString(str, maxLen = 2000) {
  let out = String(str ?? '');
  for (const [re, rep] of REDACT_TEXT_PATTERNS) out = out.replace(re, rep);
  if (out.length > maxLen) out = `${out.slice(0, maxLen)}… [truncated]`;
  return out;
}

export function sanitizeData(val, depth = 0) {
  if (val == null) return val;
  if (depth > 4) return '[depth_limit]';
  if (typeof val === 'string') return sanitizeString(val, 1600);
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  if (Array.isArray(val)) return val.slice(0, 80).map((v) => sanitizeData(v, depth + 1));
  if (typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val).slice(0, 80)) {
      if (REDACT_KEYS.test(k)) out[k] = '[REDACTED]';
      else out[k] = sanitizeData(v, depth + 1);
    }
    return out;
  }
  return String(val);
}

export function formatCaptureMarkdown(c) {
  if (!c) return '';
  if (c.kind === 'walkthrough' && c.walkthroughReport) {
    return formatWalkthroughForAgent(c, { target: c.intent === 'reference' ? 'planning' : 'cxo' });
  }
  const failedNet = (c.networkLogs || []).filter((n) => !n.ok || n.status >= 400 || n.status === 0);
  const errCon = (c.consoleLogs || []).filter((l) => l.level === 'error' || l.level === 'unhandledrejection');
  const wsErrs = (c.wsLogs || []).filter((w) => w.type === 'error' || (w.type === 'close' && w.code && w.code !== 1000));
  const lines = [
    `## [${String(c.severity || 'p1').toUpperCase()}] #${c.seq} ${c.id} — ${c.title}`,
    `- **Status:** ${c.status} | **Kind:** ${c.kind}`,
    `- **URL:** ${c.url || c.pathname || '(unknown)'}`,
    c.viewport ? `- **Viewport:** ${c.viewport.width}×${c.viewport.height} @${c.viewport.dpr}x${c.env?.platform ? ` (${c.env.platform})` : ''}` : null,
    c.element?.reactComponent ? `- **React Component:** \`<${c.element.reactComponent}>\`${c.element.sourceFile ? ` (\`${c.element.sourceFile}${c.element.sourceLine ? `:${c.element.sourceLine}` : ''}\`)` : ''}` : null,
    c.element?.reactTree?.length ? `- **Component Tree:** ${c.element.reactTree.map((x) => `\`<${x}>\``).join(' → ')}` : null,
    c.element?.selector ? `- **CSS Selector:** \`${c.element.selector}\`` : null,
    c.regionRect ? `- **Selected Region:** x=${c.regionRect.x}, y=${c.regionRect.y}, ${c.regionRect.width}×${c.regionRect.height}px` : null,
    c.selectedText ? `- **Highlighted Copy:** "${c.selectedText}"` : null,
    c.screenshotPath ? `- **Annotated Screenshot:** \`${c.screenshotPath}\`` : null,
    c.videoPath ? `- **Video Clip:** \`${c.videoPath}\` (${Math.round((c.videoDurationMs || 0) / 1000)}s)` : null,
    c.replayPath ? `- **Instant Replay Trace:** \`${c.replayPath}\` (${c.replayEventCount || 0} frames, ${Math.round((c.replayDurationMs || 0) / 1000)}s)` : null,
    '',
    '### Reported Issue',
    c.note || c.title,
  ].filter((x) => x !== null);

  if (c.journeySteps?.length) {
    lines.push('', `### Multi-Step Journey Storyboard (${c.journeySteps.length} steps)`);
    for (const s of c.journeySteps) {
      const tag = String(s.role || 'step').toUpperCase();
      if (s.role === 'wait') {
        lines.push(`- **Step ${s.index} [WAIT · ${Math.round((s.waitMs || 0) / 1000)}s]** — ${s.note || 'Async wait period'}${s.failedNetworkCount || s.consoleErrorCount ? ` (${s.consoleErrorCount || 0} console err, ${s.failedNetworkCount || 0} failed API during wait)` : ''}`);
      } else {
        const target = s.element?.reactComponent ? `<${s.element.reactComponent}> (${s.element.selector || ''})` : (s.regionRect ? `Area ${s.regionRect.width}×${s.regionRect.height}px` : (s.element?.selector || s.pathname || s.url || 'page'));
        lines.push(
          `- **Step ${s.index} [${tag}]** on \`${s.url || s.pathname || 'page'}\` — ${s.note || '(no note)'}`,
          `  - Target: \`${target}\`${s.screenshotPath ? ` | Screenshot: \`${s.screenshotPath}\`` : ''}${s.videoPath ? ` | Video: \`${s.videoPath}\` (${Math.max(1, Math.round((s.videoDurationMs || 0) / 1000))}s)` : ''}${s.failedNetworkCount || s.consoleErrorCount ? ` | Errors: ${s.consoleErrorCount || 0} console, ${s.failedNetworkCount || 0} API` : ''}`
        );
      }
    }
  }
  if (c.element?.computedStyles) {
    lines.push('', '### Computed Styles', '```json', JSON.stringify(c.element.computedStyles, null, 2), '```');
  }
  if (errCon.length) {
    lines.push('', `### Console Errors (${errCon.length})`);
    for (const e of errCon.slice(-8)) {
      lines.push(`- **[${e.level}]** \`${e.message.slice(0, 260)}\``);
    }
  }
  if (failedNet.length) {
    lines.push('', `### Failed Network / GraphQL Calls (${failedNet.length})`);
    for (const n of failedNet.slice(-8)) {
      lines.push(`- **${n.status || 'ERR'} ${n.method}** \`${n.url}\`${n.graphqlOperation ? ` (GraphQL: \`${n.graphqlOperation}\`)` : ''} — ${n.durationMs}ms${n.responseSnippet ? `\n  > ${n.responseSnippet.slice(0, 240)}` : ''}`);
    }
  }
  if (wsErrs.length) {
    lines.push('', `### WebSocket Events (${wsErrs.length} issues)`);
    for (const w of wsErrs.slice(-5)) {
      lines.push(`- **WS ${w.type}** \`${w.url}\` ${w.payload ? `— ${w.payload.slice(0, 180)}` : ''}`);
    }
  }
  if ((c.breadcrumbs || []).length) {
    lines.push('', `### User Click & Navigation Trail (last ${Math.min(c.breadcrumbs.length, 10)})`);
    for (const b of c.breadcrumbs.slice(-10)) {
      lines.push(`- ${b.type}: \`${b.target}\`${b.text ? ` ("${b.text.slice(0, 80)}")` : ''}${b.url ? ` on ${b.url}` : ''}`);
    }
  }
  if ((c.comments || []).length) {
    lines.push('', `### Discussion Thread (${c.comments.length})`);
    for (const cm of c.comments) {
      lines.push(`- **${cm.author}**: ${cm.text}`);
    }
  }
  return lines.join('\n');
}

export function buildHarFromCapture(c) {
  const entries = (c?.networkLogs || []).map((n) => ({
    startedDateTime: n.at || c.createdAt || new Date().toISOString(),
    time: Number(n.durationMs || 0),
    request: {
      method: n.method || 'GET',
      url: n.url || '',
      httpVersion: 'HTTP/1.1',
      headers: Object.entries(n.requestHeaders || {}).map(([name, value]) => ({ name, value: String(value) })),
      queryString: [],
      cookies: [],
      headersSize: -1,
      bodySize: n.requestSnippet ? Buffer.byteLength(n.requestSnippet, 'utf8') : 0,
      postData: n.requestSnippet ? { mimeType: 'application/json', text: n.requestSnippet } : undefined,
    },
    response: {
      status: Number(n.status || 0),
      statusText: n.ok ? 'OK' : 'Error',
      httpVersion: 'HTTP/1.1',
      headers: Object.entries(n.responseHeaders || {}).map(([name, value]) => ({ name, value: String(value) })),
      cookies: [],
      content: {
        size: n.responseSnippet ? Buffer.byteLength(n.responseSnippet, 'utf8') : 0,
        mimeType: 'application/json',
        text: n.responseSnippet || '',
      },
      redirectURL: '',
      headersSize: -1,
      bodySize: n.responseSnippet ? Buffer.byteLength(n.responseSnippet, 'utf8') : 0,
    },
    cache: {},
    timings: { send: 0, wait: Number(n.durationMs || 0), receive: 0 },
    _transport: n.transport || 'fetch',
    _graphqlOperation: n.graphqlOperation || null,
  }));
  return {
    log: {
      version: '1.2',
      creator: { name: 'wrkl Capture', version: '2.0.0' },
      pages: [{
        startedDateTime: c?.createdAt || new Date().toISOString(),
        id: c?.id || 'capture',
        title: c?.title || c?.url || 'Capture',
        pageTimings: {
          onContentLoad: Number(c?.env?.navTiming?.domContentLoadedMs || -1),
          onLoad: Number(c?.env?.navTiming?.loadMs || -1),
        },
      }],
      entries,
    },
  };
}

export const CAPTURE_TOOLS = [
  {
    name: 'wl_capture_list',
    description: 'List visual bug & UX captures dropped via the wrkl Chrome Extension or /capture.js overlay. Returns atomic numbered items (#1..#N) with open/in_progress/resolved counts, video/replay/comment indicators so zero bugs are missed.',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['open', 'in_progress', 'resolved', 'wontfix', 'all'] },
        projectId: { type: 'string' },
        batchId: { type: 'string' },
        urlContains: { type: 'string' },
        limit: { type: 'number' },
      },
    },
  },
  {
    name: 'wl_capture_get',
    description: 'Inspect a single visual bug capture in full detail: annotated screenshot path, video clip path, instant replay trace path, React component tree & source file, CSS selector, highlighted text, console errors, failed network/GraphQL calls, WebSocket events, storage/env snapshot, click trail, comment thread, and copy-ready Markdown.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Capture ID (e.g. CAP-a1b2c3).' },
      },
      required: ['id'],
    },
  },
  {
    name: 'wl_capture_create',
    description: 'Create a structured visual bug or UX capture item programmatically (same schema as Chrome Extension & /capture.js).',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        note: { type: 'string' },
        url: { type: 'string' },
        severity: { type: 'string', enum: ['p0', 'p1', 'p2', 'ux'] },
        kind: { type: 'string', enum: ['element_pin', 'area_pin', 'text_pin', 'flow_bug', 'video_clip', 'instant_replay', 'journey', 'ux_tweak'] },
        projectId: { type: 'string' },
        batchId: { type: 'string' },
        element: { type: 'object' },
        selectedText: { type: 'string' },
        regionRect: { type: 'object' },
        journeySteps: { type: 'array', items: { type: 'object' } },
        consoleLogs: { type: 'array', items: { type: 'object' } },
        networkLogs: { type: 'array', items: { type: 'object' } },
        wsLogs: { type: 'array', items: { type: 'object' } },
        breadcrumbs: { type: 'array', items: { type: 'object' } },
        env: { type: 'object' },
        storageSnapshot: { type: 'object' },
        viewport: { type: 'object' },
      },
      required: ['note'],
    },
  },
  {
    name: 'wl_capture_comment',
    description: 'Post a two-way reply or clarifying question onto a visual bug pin thread (visible live on the pinned element in the user browser and in Studio).',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Capture ID (e.g. CAP-a1b2c3).' },
        author: { type: 'string', description: 'Author label (e.g. cto, vp-1, owner).' },
        text: { type: 'string', description: 'Comment or clarifying question text.' },
      },
      required: ['id', 'text'],
    },
  },
  {
    name: 'wl_capture_resolve',
    description: 'Update or resolve a visual bug capture (two-way sync: turns the pin green in the browser overlay). Record status, fix commitSha, resolution notes, and optional linked story/task ID.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        status: { type: 'string', enum: ['open', 'in_progress', 'resolved', 'wontfix'] },
        commitSha: { type: 'string' },
        notes: { type: 'string' },
        resolvedBy: { type: 'string' },
        linkedStoryId: { type: 'string' },
        linkedTaskId: { type: 'string' },
      },
      required: ['id', 'status'],
    },
  },
  {
    name: 'wl_capture_batch_send',
    description: 'Bundle all open visual captures into a strict numbered checklist (#1..#N) and dispatch to the Lead/CTO inbox (triggers Push-on-Mail) or optionally create a tracked wl-mcp Story.',
    inputSchema: {
      type: 'object',
      properties: {
        captureIds: { type: 'array', items: { type: 'string' }, description: 'Optional specific capture IDs; omits to send all open captures.' },
        projectId: { type: 'string' },
        to: { type: 'string', description: 'Target agent ID (defaults to active CTO/Lead, e.g. antigravity).' },
        createStory: { type: 'boolean', description: 'If true, also creates a Fast-Track wl-mcp Story containing one task per capture.' },
        note: { type: 'string', description: 'Optional cover note from founder.' },
      },
    },
  },
];

export function createCaptureStore({ dataDir, mcpPlane = null } = {}) {
  const rootDir = join(dataDir || join(process.cwd(), '.wrkl'), 'captures');
  const mediaDir = join(rootDir, 'media');
  const indexPath = join(rootDir, 'index.json');
  mkdirSync(mediaDir, { recursive: true });

  function loadIndex() {
    if (!existsSync(indexPath)) return { nextSeq: 1, items: [] };
    try {
      const parsed = JSON.parse(readFileSync(indexPath, 'utf8'));
      return {
        nextSeq: Number(parsed.nextSeq || ((parsed.items || []).length + 1)),
        items: Array.isArray(parsed.items) ? parsed.items : [],
      };
    } catch {
      return { nextSeq: 1, items: [] };
    }
  }

  function saveIndex(idx) {
    mkdirSync(rootDir, { recursive: true });
    const tmp = `${indexPath}.tmp`;
    writeFileSync(tmp, JSON.stringify(idx, null, 2) + '\n');
    renameSync(tmp, indexPath);
  }

  function saveScreenshot(id, dataUrl, suffix = '') {
    if (!dataUrl || typeof dataUrl !== 'string') return { screenshotFile: null, screenshotPath: null, screenshotUrl: null };
    const m = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
    if (!m) return { screenshotFile: null, screenshotPath: null, screenshotUrl: null };
    const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
    const buf = Buffer.from(m[2], 'base64');
    if (!buf.length || buf.length > 15 * 1024 * 1024) return { screenshotFile: null, screenshotPath: null, screenshotUrl: null };
    const file = `${id}${suffix}.${ext}`;
    const full = join(mediaDir, file);
    writeFileSync(full, buf);
    return {
      screenshotFile: file,
      screenshotPath: full,
      screenshotUrl: `/api/captures/media/${encodeURIComponent(file)}`,
    };
  }

  function saveVideo(id, dataUrl, durationMs = 0, suffix = '') {
    if (!dataUrl || typeof dataUrl !== 'string') return { videoFile: null, videoPath: null, videoUrl: null, videoDurationMs: 0 };
    const m = dataUrl.match(/^data:video\/(webm|mp4)(?:;[^,]*)?;base64,(.+)$/i);
    if (!m) return { videoFile: null, videoPath: null, videoUrl: null, videoDurationMs: 0 };
    const ext = m[1].toLowerCase();
    const buf = Buffer.from(m[2], 'base64');
    if (!buf.length || buf.length > 42 * 1024 * 1024) return { videoFile: null, videoPath: null, videoUrl: null, videoDurationMs: 0 };
    const file = `${id}${suffix}.${ext}`;
    const full = join(mediaDir, file);
    writeFileSync(full, buf);
    return {
      videoFile: file,
      videoPath: full,
      videoUrl: `/api/captures/media/${encodeURIComponent(file)}`,
      videoDurationMs: Math.max(0, Math.round(Number(durationMs || 0))),
    };
  }

  function stageMedia({ videoDataUrl = null, videoDurationMs = 0, screenshotDataUrl = null } = {}) {
    const stgId = `STG-${randomBytes(4).toString('hex')}`;
    if (videoDataUrl) {
      const v = saveVideo(stgId, videoDataUrl, videoDurationMs);
      if (!v.videoUrl) return { ok: false, error: 'Invalid or oversized video payload (max 42MB).' };
      return { ok: true, ...v };
    }
    if (screenshotDataUrl) {
      const s = saveScreenshot(stgId, screenshotDataUrl);
      if (!s.screenshotUrl) return { ok: false, error: 'Invalid screenshot payload.' };
      return { ok: true, ...s };
    }
    return { ok: false, error: 'Provide videoDataUrl or screenshotDataUrl.' };
  }

  function saveReplay(id, replayEvents) {
    if (!Array.isArray(replayEvents) || !replayEvents.length) {
      return { replayFile: null, replayPath: null, replayUrl: null, replayEventCount: 0, replayDurationMs: 0 };
    }
    // Cap replay payload cleanly (up to 400 frames / 6 MB)
    const trimmed = replayEvents.slice(-400);
    const json = JSON.stringify({ id, savedAt: new Date().toISOString(), events: trimmed });
    if (Buffer.byteLength(json, 'utf8') > 8 * 1024 * 1024) {
      return { replayFile: null, replayPath: null, replayUrl: null, replayEventCount: 0, replayDurationMs: 0 };
    }
    const file = `${id}-replay.json`;
    const full = join(mediaDir, file);
    writeFileSync(full, json);
    const firstT = Number(trimmed[0]?.t || 0);
    const lastT = Number(trimmed[trimmed.length - 1]?.t || firstT);
    return {
      replayFile: file,
      replayPath: full,
      replayUrl: `/api/captures/${encodeURIComponent(id)}/replay`,
      replayEventCount: trimmed.length,
      replayDurationMs: Math.max(0, lastT - firstT),
    };
  }

  function summarize(it) {
    const net = Array.isArray(it.networkLogs) ? it.networkLogs : [];
    const con = Array.isArray(it.consoleLogs) ? it.consoleLogs : [];
    const failedNet = net.filter((n) => !n.ok || (Number(n.status) >= 400 || Number(n.status) === 0)).length;
    const errConsole = con.filter((c) => c.level === 'error' || c.level === 'unhandledrejection').length;
    return {
      id: it.id,
      seq: it.seq,
      batchId: it.batchId || null,
      projectId: it.projectId || null,
      title: it.title,
      note: it.note,
      severity: it.severity,
      kind: it.kind,
      intent: it.intent || 'bug',
      sourceProduct: it.sourceProduct || null,
      walkthroughFrameCount: (it.walkthroughReport?.frames || []).length,
      walkthroughModel: it.walkthroughReport?.modelUsed || null,
      status: it.status,
      url: it.url,
      pathname: it.pathname,
      viewport: it.viewport || null,
      reactComponent: it.element?.reactComponent || null,
      sourceFile: it.element?.sourceFile || null,
      selector: it.element?.selector || null,
      elementRect: it.element?.rect || it.regionRect || null,
      selectedText: it.selectedText || null,
      screenshotUrl: it.screenshotUrl || null,
      screenshotPath: it.screenshotPath || null,
      videoUrl: it.videoUrl || null,
      videoDurationMs: it.videoDurationMs || 0,
      replayUrl: it.replayUrl || null,
      replayEventCount: it.replayEventCount || 0,
      replayDurationMs: it.replayDurationMs || 0,
      journeyStepCount: (it.journeySteps || []).length,
      journeyWaitMs: it.journeyWaitMs || 0,
      consoleErrorCount: errConsole,
      consoleCount: con.length,
      failedNetworkCount: failedNet,
      networkCount: net.length,
      wsCount: (it.wsLogs || []).length,
      breadcrumbCount: (it.breadcrumbs || []).length,
      commentCount: (it.comments || []).length,
      comments: (it.comments || []).slice(-10),
      resolution: it.resolution || null,
      createdAt: it.createdAt,
      updatedAt: it.updatedAt,
    };
  }

  function createCapture(payload = {}) {
    const idx = loadIndex();
    const id = `CAP-${randomBytes(3).toString('hex')}`;
    const seq = idx.nextSeq++;
    const now = new Date().toISOString();
    const note = sanitizeString(payload.note || payload.transcript || '', 4000).trim();
    const rawTitle = sanitizeString(payload.title || '', 180).trim();
    const firstLine = (note.split(/\r?\n/)[0] || '').trim();
    const title = rawTitle || (firstLine ? firstLine.slice(0, 110) : `Capture #${seq}`);

    let pathname = '';
    try { pathname = payload.url ? new URL(payload.url).pathname : ''; } catch { pathname = String(payload.pathname || ''); }

    const shot = saveScreenshot(id, payload.screenshotDataUrl);
    const vid = saveVideo(id, payload.videoDataUrl, payload.videoDurationMs);
    const rep = saveReplay(id, payload.replayEvents);

    // Multi-step Journey storyboard steps (cross-page, pause/wait, blast radius)
    const rawSteps = Array.isArray(payload.journeySteps) ? payload.journeySteps.slice(0, 30) : [];
    const mergedConsole = Array.isArray(payload.consoleLogs) ? [...payload.consoleLogs] : [];
    const mergedNet = Array.isArray(payload.networkLogs) ? [...payload.networkLogs] : [];
    const mergedWs = Array.isArray(payload.wsLogs) ? [...payload.wsLogs] : [];
    const mergedCrumbs = Array.isArray(payload.breadcrumbs) ? [...payload.breadcrumbs] : [];
    let journeyWaitMs = 0;

    const journeySteps = rawSteps.map((s, idxStep) => {
      const stepNum = idxStep + 1;
      const stepShot = s.screenshotDataUrl ? saveScreenshot(id, s.screenshotDataUrl, `-step-${stepNum}`) : { screenshotFile: null, screenshotPath: null, screenshotUrl: null };
      let stepVid = { videoFile: null, videoPath: null, videoUrl: null, videoDurationMs: 0 };
      if (s.videoDataUrl) {
        stepVid = saveVideo(id, s.videoDataUrl, s.videoDurationMs || 0, `-step-${stepNum}`);
      } else if (s.videoFile) {
        const staged = resolveMediaFile(s.videoFile);
        if (staged) {
          stepVid = {
            videoFile: String(s.videoFile).replace(/[^A-Za-z0-9._-]/g, ''),
            videoPath: staged.full,
            videoUrl: `/api/captures/media/${encodeURIComponent(String(s.videoFile).replace(/[^A-Za-z0-9._-]/g, ''))}`,
            videoDurationMs: Math.max(0, Math.round(Number(s.videoDurationMs || 0))),
          };
        }
      }
      const sCon = Array.isArray(s.consoleLogs) ? s.consoleLogs : [];
      const sNet = Array.isArray(s.networkLogs) ? s.networkLogs : [];
      const sWs = Array.isArray(s.wsLogs) ? s.wsLogs : [];
      const sCrumbs = Array.isArray(s.breadcrumbs) ? s.breadcrumbs : [];
      if (sCon.length) mergedConsole.push(...sCon);
      if (sNet.length) mergedNet.push(...sNet);
      if (sWs.length) mergedWs.push(...sWs);
      if (sCrumbs.length) mergedCrumbs.push(...sCrumbs);
      const waitMs = Math.max(0, Math.round(Number(s.waitMs || 0)));
      if (s.role === 'wait') journeyWaitMs += waitMs;
      let spath = '';
      try { spath = s.url ? new URL(s.url).pathname : String(s.pathname || ''); } catch { spath = String(s.pathname || ''); }
      return {
        index: stepNum,
        role: ['trigger', 'step', 'wait', 'bug', 'blast_radius', 'video'].includes(s.role) ? s.role : (stepVid.videoUrl ? 'video' : 'step'),
        at: s.at || now,
        waitMs,
        url: sanitizeString(s.url || '', 1000),
        pathname: spath,
        note: sanitizeString(s.note || '', 1600),
        regionRect: s.regionRect && typeof s.regionRect === 'object' ? {
          x: Math.round(Number(s.regionRect.x || 0)),
          y: Math.round(Number(s.regionRect.y || 0)),
          width: Math.round(Number(s.regionRect.width || 0)),
          height: Math.round(Number(s.regionRect.height || 0)),
        } : null,
        transcriptSegments: Array.isArray(s.transcriptSegments) ? s.transcriptSegments.slice(0, 80).map((t) => ({
          tOffsetMs: Number(t.tOffsetMs || 0),
          text: sanitizeString(t.text || '', 300),
        })) : [],
        element: s.element && typeof s.element === 'object' ? {
          selector: sanitizeString(s.element.selector || '', 400),
          reactComponent: s.element.reactComponent ? sanitizeString(s.element.reactComponent, 160) : null,
          sourceFile: s.element.sourceFile ? sanitizeString(s.element.sourceFile, 300) : null,
          sourceLine: s.element.sourceLine ? Number(s.element.sourceLine) : null,
          rect: s.element.rect || null,
        } : null,
        consoleErrorCount: sCon.filter((c) => c.level === 'error' || c.level === 'unhandledrejection').length,
        failedNetworkCount: sNet.filter((n) => !n.ok || Number(n.status) >= 400 || Number(n.status) === 0).length,
        ...stepShot,
        ...stepVid,
      };
    });

    // If journey has no top-level screenshot, use the Bug step (or first step) screenshot as cover!
    if (!shot.screenshotUrl && journeySteps.length) {
      const coverStep = journeySteps.find((s) => s.role === 'bug' && s.screenshotUrl) || journeySteps.find((s) => s.screenshotUrl);
      if (coverStep) {
        shot.screenshotFile = coverStep.screenshotFile;
        shot.screenshotPath = coverStep.screenshotPath;
        shot.screenshotUrl = coverStep.screenshotUrl;
      }
    }

    const consoleLogs = mergedConsole
      .slice(-100).map((c) => ({
        at: c.at || now,
        tOffsetMs: c.tOffsetMs != null ? Number(c.tOffsetMs) : null,
        level: String(c.level || 'log'),
        message: sanitizeString(c.message || '', 1200),
        stack: c.stack ? sanitizeString(c.stack, 1500) : null,
      }));

    const networkLogs = mergedNet
      .slice(-100).map((n) => ({
        at: n.at || now,
        tOffsetMs: n.tOffsetMs != null ? Number(n.tOffsetMs) : null,
        transport: String(n.transport || 'fetch'),
        method: String(n.method || 'GET').toUpperCase(),
        url: sanitizeString(n.url || '', 600),
        status: Number(n.status ?? 0),
        ok: Boolean(n.ok),
        durationMs: Number(n.durationMs ?? 0),
        graphqlOperation: n.graphqlOperation ? sanitizeString(n.graphqlOperation, 120) : null,
        requestHeaders: n.requestHeaders ? sanitizeData(n.requestHeaders) : null,
        responseHeaders: n.responseHeaders ? sanitizeData(n.responseHeaders) : null,
        requestSnippet: n.requestSnippet ? sanitizeString(n.requestSnippet, 1000) : null,
        responseSnippet: n.responseSnippet ? sanitizeString(n.responseSnippet, 1400) : null,
      }));

    const wsLogs = mergedWs
      .slice(-80).map((w) => ({
        at: w.at || now,
        tOffsetMs: w.tOffsetMs != null ? Number(w.tOffsetMs) : null,
        type: String(w.type || 'message'),
        url: sanitizeString(w.url || '', 400),
        code: w.code != null ? Number(w.code) : null,
        payload: w.payload ? sanitizeString(w.payload, 600) : null,
      }));

    const breadcrumbs = mergedCrumbs
      .slice(-80).map((b) => ({
        at: b.at || now,
        tOffsetMs: b.tOffsetMs != null ? Number(b.tOffsetMs) : null,
        type: String(b.type || 'click'),
        target: sanitizeString(b.target || '', 260),
        text: sanitizeString(b.text || '', 160),
        url: b.url ? sanitizeString(b.url, 300) : null,
      }));

    const element = payload.element && typeof payload.element === 'object'
      ? {
        selector: sanitizeString(payload.element.selector || '', 400),
        tagName: sanitizeString(payload.element.tagName || '', 40),
        id: sanitizeString(payload.element.id || '', 120),
        className: sanitizeString(payload.element.className || '', 300),
        textSnippet: sanitizeString(payload.element.textSnippet || '', 300),
        outerHtmlSnippet: sanitizeString(payload.element.outerHtmlSnippet || '', 1500),
        rect: payload.element.rect ? {
          x: Math.round(Number(payload.element.rect.x || 0)),
          y: Math.round(Number(payload.element.rect.y || 0)),
          width: Math.round(Number(payload.element.rect.width || 0)),
          height: Math.round(Number(payload.element.rect.height || 0)),
          pageX: Math.round(Number(payload.element.rect.pageX ?? payload.element.rect.x ?? 0)),
          pageY: Math.round(Number(payload.element.rect.pageY ?? payload.element.rect.y ?? 0)),
        } : null,
        computedStyles: sanitizeData(payload.element.computedStyles || null),
        reactComponent: payload.element.reactComponent ? sanitizeString(payload.element.reactComponent, 160) : null,
        reactTree: Array.isArray(payload.element.reactTree) ? payload.element.reactTree.slice(0, 14).map((x) => sanitizeString(x, 100)) : [],
        sourceFile: payload.element.sourceFile ? sanitizeString(payload.element.sourceFile, 300) : null,
        sourceLine: payload.element.sourceLine ? Number(payload.element.sourceLine) : null,
      }
      : null;

    const regionRect = payload.regionRect && typeof payload.regionRect === 'object'
      ? {
        x: Math.round(Number(payload.regionRect.x || 0)),
        y: Math.round(Number(payload.regionRect.y || 0)),
        width: Math.round(Number(payload.regionRect.width || 0)),
        height: Math.round(Number(payload.regionRect.height || 0)),
        pageX: Math.round(Number(payload.regionRect.pageX ?? payload.regionRect.x ?? 0)),
        pageY: Math.round(Number(payload.regionRect.pageY ?? payload.regionRect.y ?? 0)),
      }
      : null;

    const validKinds = ['element_pin', 'area_pin', 'text_pin', 'flow_bug', 'video_clip', 'instant_replay', 'journey', 'walkthrough', 'ux_tweak'];
    const inferredKind = payload.walkthroughReport ? 'walkthrough' : (journeySteps.length ? 'journey' : (vid.videoUrl ? 'video_clip' : (rep.replayUrl ? 'instant_replay' : (regionRect ? 'area_pin' : (payload.selectedText ? 'text_pin' : (element ? 'element_pin' : 'flow_bug'))))));

    const item = {
      id,
      seq,
      batchId: payload.batchId ? String(payload.batchId) : null,
      projectId: payload.projectId && payload.projectId !== 'all' ? String(payload.projectId) : null,
      title,
      note,
      severity: ['p0', 'p1', 'p2', 'ux'].includes(payload.severity) ? payload.severity : 'p1',
      kind: validKinds.includes(payload.kind) ? payload.kind : inferredKind,
      intent: payload.intent === 'reference' ? 'reference' : 'bug',
      sourceProduct: payload.sourceProduct ? sanitizeString(payload.sourceProduct, 80) : null,
      transcript: payload.transcript ? sanitizeString(payload.transcript, 16000) : null,
      walkthroughReport: payload.walkthroughReport && typeof payload.walkthroughReport === 'object' ? payload.walkthroughReport : null,
      status: 'open',
      url: sanitizeString(payload.url || '', 1000),
      pathname,
      viewport: payload.viewport ? {
        width: Number(payload.viewport.width || 0),
        height: Number(payload.viewport.height || 0),
        dpr: Number(payload.viewport.dpr || 1),
      } : null,
      userAgent: sanitizeString(payload.userAgent || '', 260),
      env: payload.env ? sanitizeData(payload.env) : null,
      storageSnapshot: payload.storageSnapshot ? sanitizeData(payload.storageSnapshot) : null,
      selectedText: payload.selectedText ? sanitizeString(payload.selectedText, 600) : null,
      regionRect,
      transcriptSegments: Array.isArray(payload.transcriptSegments) ? payload.transcriptSegments.slice(0, 120).map((s) => ({
        tOffsetMs: Number(s.tOffsetMs || 0),
        text: sanitizeString(s.text || '', 400),
      })) : [],
      element,
      journeySteps,
      journeyWaitMs,
      consoleLogs,
      networkLogs,
      wsLogs,
      breadcrumbs,
      comments: [],
      ...shot,
      ...vid,
      ...rep,
      resolution: null,
      createdAt: now,
      updatedAt: now,
    };

    idx.items.unshift(item);
    if (idx.items.length > 500) idx.items = idx.items.slice(0, 500);
    saveIndex(idx);
    return { ok: true, capture: item, summary: summarize(item), markdown: formatCaptureMarkdown(item) };
  }

  function listCaptures({ status = 'all', intent = 'all', projectId = null, batchId = null, urlContains = null, limit = 100 } = {}) {
    const idx = loadIndex();
    let items = idx.items;
    if (projectId && projectId !== 'all') items = items.filter((i) => !i.projectId || i.projectId === projectId);
    if (batchId) items = items.filter((i) => i.batchId === batchId);
    if (urlContains) {
      const needle = String(urlContains).toLowerCase();
      items = items.filter((i) => String(i.url || '').toLowerCase().includes(needle) || String(i.pathname || '').toLowerCase().includes(needle));
    }
    const counts = {
      total: items.length,
      open: items.filter((i) => i.status === 'open').length,
      in_progress: items.filter((i) => i.status === 'in_progress').length,
      resolved: items.filter((i) => i.status === 'resolved').length,
      wontfix: items.filter((i) => i.status === 'wontfix').length,
      reference: items.filter((i) => i.intent === 'reference').length,
      walkthrough: items.filter((i) => i.kind === 'walkthrough').length,
    };
    if (intent === 'reference' || intent === 'bug') items = items.filter((i) => (i.intent || 'bug') === intent);
    else if (intent === 'walkthrough') items = items.filter((i) => i.kind === 'walkthrough');
    if (status && status !== 'all') items = items.filter((i) => i.status === status);
    const lim = Math.min(Math.max(Number(limit) || 100, 1), 300);
    return { ok: true, counts, captures: items.slice(0, lim).map(summarize) };
  }

  function getCapture(id) {
    const idx = loadIndex();
    const item = idx.items.find((i) => i.id === id || `#${i.seq}` === id);
    if (!item) return null;
    return item;
  }

  function getReplayData(id) {
    const item = getCapture(id);
    if (!item?.replayPath || !existsSync(item.replayPath)) return null;
    try {
      return JSON.parse(readFileSync(item.replayPath, 'utf8'));
    } catch {
      return null;
    }
  }

  function addComment(id, { author = 'owner', text = '' } = {}) {
    const idx = loadIndex();
    const item = idx.items.find((i) => i.id === id);
    if (!item) return { ok: false, error: `Capture '${id}' not found.` };
    const clean = sanitizeString(text, 2000).trim();
    if (!clean) return { ok: false, error: 'Comment text is required.' };
    const now = new Date().toISOString();
    const comment = {
      id: `CMT-${randomBytes(3).toString('hex')}`,
      author: sanitizeString(author || 'owner', 60),
      text: clean,
      createdAt: now,
    };
    if (!Array.isArray(item.comments)) item.comments = [];
    item.comments.push(comment);
    if (item.comments.length > 100) item.comments = item.comments.slice(-100);
    item.updatedAt = now;
    saveIndex(idx);
    return { ok: true, comment, capture: item, summary: summarize(item) };
  }

  function updateCapture(id, patch = {}) {
    const idx = loadIndex();
    const item = idx.items.find((i) => i.id === id);
    if (!item) return { ok: false, error: `Capture '${id}' not found.` };
    const now = new Date().toISOString();
    if (patch.status && ['open', 'in_progress', 'resolved', 'wontfix'].includes(patch.status)) {
      item.status = patch.status;
    }
    if (patch.severity && ['p0', 'p1', 'p2', 'ux'].includes(patch.severity)) {
      item.severity = patch.severity;
    }
    if (typeof patch.title === 'string' && patch.title.trim()) item.title = sanitizeString(patch.title.trim(), 180);
    if (typeof patch.note === 'string') {
      item.note = sanitizeString(patch.note, 4000);
      if (!patch.title && item.note.trim()) item.title = item.note.split(/\r?\n/)[0].trim().slice(0, 110);
    }
    if (patch.intent === 'reference' || patch.intent === 'bug') item.intent = patch.intent;
    if (typeof patch.sourceProduct === 'string' && patch.sourceProduct.trim()) item.sourceProduct = sanitizeString(patch.sourceProduct.trim(), 80);
    if (typeof patch.screenshotFile === 'string' && patch.screenshotFile.trim()) {
      item.screenshotFile = patch.screenshotFile.trim();
      item.screenshotUrl = patch.screenshotUrl || `/api/captures/media/${item.screenshotFile}`;
    }
    if (patch.walkthroughReport && typeof patch.walkthroughReport === 'object') {
      item.walkthroughReport = {
        ...(item.walkthroughReport || {}),
        ...patch.walkthroughReport,
      };
      if (typeof item.walkthroughReport.title === 'string' && item.walkthroughReport.title.trim()) {
        item.title = sanitizeString(item.walkthroughReport.title.trim(), 180);
      }
      if (typeof item.walkthroughReport.summary === 'string') {
        item.note = sanitizeString(item.walkthroughReport.summary, 4000);
      }
    }
    if (patch.commitSha || patch.notes || patch.resolvedBy || patch.linkedStoryId || patch.linkedTaskId || patch.status === 'resolved') {
      item.resolution = {
        ...(item.resolution || {}),
        commitSha: patch.commitSha ?? item.resolution?.commitSha ?? null,
        notes: patch.notes != null ? sanitizeString(patch.notes, 2000) : (item.resolution?.notes ?? null),
        resolvedBy: patch.resolvedBy ?? item.resolution?.resolvedBy ?? null,
        linkedStoryId: patch.linkedStoryId ?? item.resolution?.linkedStoryId ?? null,
        linkedTaskId: patch.linkedTaskId ?? item.resolution?.linkedTaskId ?? null,
        resolvedAt: item.status === 'resolved' ? now : (item.resolution?.resolvedAt ?? null),
      };
    }
    item.updatedAt = now;
    saveIndex(idx);
    return { ok: true, capture: item, summary: summarize(item) };
  }

  function deleteCapture(id) {
    const idx = loadIndex();
    const pos = idx.items.findIndex((i) => i.id === id);
    if (pos === -1) return { ok: false, error: `Capture '${id}' not found.` };
    const [removed] = idx.items.splice(pos, 1);
    const files = [
      removed?.screenshotPath,
      removed?.videoPath,
      removed?.replayPath,
      ...((removed?.journeySteps || []).flatMap((s) => [s.screenshotPath, s.videoPath])),
    ];
    for (const f of new Set(files.filter(Boolean))) {
      if (existsSync(f)) {
        try { unlinkSync(f); } catch {}
      }
    }
    saveIndex(idx);
    return { ok: true, deletedId: id };
  }

  function sendBatchToLead({ captureIds = null, projectId = null, to = null, createStory = false, note = '' } = {}) {
    const idx = loadIndex();
    let targets = Array.isArray(captureIds) && captureIds.length
      ? idx.items.filter((i) => captureIds.includes(i.id))
      : idx.items.filter((i) => i.status === 'open' && (!projectId || projectId === 'all' || !i.projectId || i.projectId === projectId));
    if (!targets.length) return { ok: false, error: 'No open captures to send.' };

    targets = targets.slice().sort((a, b) => (a.seq || 0) - (b.seq || 0));
    const batchId = `BATCH-${randomBytes(3).toString('hex')}`;
    const now = new Date().toISOString();
    for (const it of targets) {
      it.batchId = batchId;
      it.updatedAt = now;
    }
    saveIndex(idx);

    const lines = [
      `Founder Visual QA Capture Batch (${batchId}) — ${targets.length} atomic bug/UX item(s):`,
      note ? `Note: ${sanitizeString(note, 600)}` : null,
      '',
      ...targets.map((c, i) => {
        const failedNet = (c.networkLogs || []).filter((n) => !n.ok || n.status >= 400 || n.status === 0);
        const errCon = (c.consoleLogs || []).filter((l) => l.level === 'error' || l.level === 'unhandledrejection');
        const loc = c.element?.sourceFile
          ? `${c.element.sourceFile}${c.element.sourceLine ? `:${c.element.sourceLine}` : ''}`
          : (c.element?.reactComponent || c.element?.selector || c.pathname || c.url);
        const extras = [
          c.screenshotPath ? `Screenshot: ${c.screenshotPath}` : null,
          c.videoPath ? `Video: ${c.videoPath}` : null,
          c.replayPath ? `Replay: ${c.replayPath}` : null,
        ].filter(Boolean).join(' | ');
        return [
          `${i + 1}. [${c.severity.toUpperCase()}] ${c.id} (#${c.seq}, ${c.kind}) — ${c.title}`,
          `   URL: ${c.url || '(none)'} | Target: ${loc || 'page'}${c.selectedText ? ` | Quoted: "${c.selectedText.slice(0, 90)}"` : ''}`,
          c.note && c.note !== c.title ? `   Note: ${c.note.slice(0, 320)}` : null,
          `   Telemetry: ${errCon.length} console err(s), ${failedNet.length} failed API call(s)${extras ? ` | ${extras}` : ''}`,
        ].filter(Boolean).join('\n');
      }),
      '',
      'Mandatory protocol: Call wl_capture_get(id) for each item to inspect its exact React component, selector, annotated screenshot, video/replay trace, console errors, and failed API/GraphQL payloads. Fix every single item (1..' + targets.length + ') and call wl_capture_resolve(id, status="resolved", commitSha=..., notes=...) as each lands.',
    ].filter((x) => x !== null).join('\n');

    let mailResult = null;
    let storyResult = null;
    if (mcpPlane) {
      const state = mcpPlane.load?.() || {};
      const targetTo = to || state.roles?.ctoAgentId || 'antigravity';
      const targetProj = (projectId && projectId !== 'all') ? projectId : (state.fleet?.focusProjectId || 'default');
      try {
        mailResult = mcpPlane.callTool('wl_mail_send', {
          from: 'owner',
          to: targetTo,
          type: 'OWNER_NOTE',
          threadId: `captures-${batchId}`,
          subject: `Visual QA Batch ${batchId} (${targets.length} item${targets.length === 1 ? '' : 's'})`,
          body: lines,
          projectId: targetProj,
        });
      } catch (err) {
        mailResult = { ok: false, error: err?.message || String(err) };
      }
      if (createStory) {
        try {
          storyResult = mcpPlane.callTool('wl_story_create', {
            projectId: targetProj,
            title: `Visual QA Batch ${batchId} (${targets.length} items)`,
            why: note || `Fix all ${targets.length} founder-captured bugs/UX items from ${batchId}.`,
            lane: 'fast_track',
            tasks: targets.slice(0, 12).map((c) => ({
              title: `[${c.id}] ${c.title}`,
              paths: c.element?.sourceFile ? [c.element.sourceFile] : ['apps/web/src/'],
              acceptanceCriteria: [
                `Inspect ${c.id} via wl_capture_get("${c.id}")`,
                `Resolve root cause and call wl_capture_resolve("${c.id}", status="resolved", commitSha=...)`,
              ],
            })),
          });
        } catch (err) {
          storyResult = { ok: false, error: err?.message || String(err) };
        }
      }
    }

    return {
      ok: true,
      batchId,
      count: targets.length,
      captureIds: targets.map((t) => t.id),
      mailResult,
      storyResult,
    };
  }

  function resolveMediaFile(filename) {
    const clean = String(filename || '').replace(/[^A-Za-z0-9._-]/g, '');
    if (!clean) return null;
    const full = resolve(mediaDir, clean);
    if (!full.startsWith(resolve(mediaDir)) || !existsSync(full)) return null;
    return { full, ext: extname(full).toLowerCase() };
  }

  return {
    createCapture,
    listCaptures,
    getCapture,
    getReplayData,
    addComment,
    updateCapture,
    deleteCapture,
    sendBatchToLead,
    resolveMediaFile,
    stageMedia,
    buildHar: (id) => {
      const item = getCapture(id);
      return item ? buildHarFromCapture(item) : null;
    },
    getMarkdown: (id) => {
      const item = getCapture(id);
      return item ? formatCaptureMarkdown(item) : null;
    },
  };
}

export function handleCaptureTool(plane, name, args = {}) {
  const store = plane._captureStore || (plane._captureStore = createCaptureStore({ dataDir: plane.dataDir, mcpPlane: plane }));
  switch (name) {
    case 'wl_capture_list':
      return store.listCaptures(args);
    case 'wl_capture_get': {
      const item = store.getCapture(args.id);
      if (!item) return { ok: false, error: `Capture '${args.id}' not found.` };
      return { ok: true, capture: item, markdown: formatCaptureMarkdown(item) };
    }
    case 'wl_capture_create':
      return store.createCapture(args);
    case 'wl_capture_comment':
      return store.addComment(args.id, { author: args.author || 'agent', text: args.text });
    case 'wl_capture_resolve':
      return store.updateCapture(args.id, {
        status: args.status,
        commitSha: args.commitSha,
        notes: args.notes,
        resolvedBy: args.resolvedBy,
        linkedStoryId: args.linkedStoryId,
        linkedTaskId: args.linkedTaskId,
      });
    case 'wl_capture_batch_send':
      return store.sendBatchToLead(args);
    default:
      return null;
  }
}
