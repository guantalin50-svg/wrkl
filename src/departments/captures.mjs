/**
 * wrkl Capture Engine (v1) — Agentation + Jam.dev Core Parity, Native to wrkl & Workloom Studio.
 *
 * Captures atomic, zero-loss bug & UX items directly from any browser page (Chrome Extension or /capture.js):
 *  - Agentation parity: Element pin, CSS selector, React Fiber component tree, dev source file/line, computed styles, 2-way resolved sync
 *  - Jam.dev parity: Console errors/warnings ring buffer, Network fetch/XHR waterfall (auto-redacted), Click/navigation breadcrumbs, Annotated PNG screenshot
 *  - CEO-to-CTO Zero-Loss Ledger: Numbered atomic items (#1..#N) with 1-click Batch Send (Push-on-Mail) & Story creation
 */
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';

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
  if (Array.isArray(val)) return val.slice(0, 60).map((v) => sanitizeData(v, depth + 1));
  if (typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val).slice(0, 60)) {
      if (REDACT_KEYS.test(k)) out[k] = '[REDACTED]';
      else out[k] = sanitizeData(v, depth + 1);
    }
    return out;
  }
  return String(val);
}

export const CAPTURE_TOOLS = [
  {
    name: 'wl_capture_list',
    description: 'List visual bug & UX captures dropped via the wrkl Chrome Extension or /capture.js overlay. Returns atomic numbered items (#1..#N) with open/in_progress/resolved counts so zero bugs are missed.',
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
    description: 'Inspect a single visual bug capture in full detail: annotated screenshot path on disk, React component tree & source file, CSS selector, console errors, failed network calls, click trail breadcrumbs, and spoken/typed note.',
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
        kind: { type: 'string', enum: ['element_pin', 'flow_bug', 'ux_tweak'] },
        projectId: { type: 'string' },
        batchId: { type: 'string' },
        element: { type: 'object' },
        consoleLogs: { type: 'array', items: { type: 'object' } },
        networkLogs: { type: 'array', items: { type: 'object' } },
        breadcrumbs: { type: 'array', items: { type: 'object' } },
        viewport: { type: 'object' },
      },
      required: ['note'],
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

  function saveScreenshot(id, dataUrl) {
    if (!dataUrl || typeof dataUrl !== 'string') return { screenshotFile: null, screenshotPath: null, screenshotUrl: null };
    const m = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
    if (!m) return { screenshotFile: null, screenshotPath: null, screenshotUrl: null };
    const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
    const buf = Buffer.from(m[2], 'base64');
    if (!buf.length || buf.length > 10 * 1024 * 1024) return { screenshotFile: null, screenshotPath: null, screenshotUrl: null };
    const file = `${id}.${ext}`;
    const full = join(mediaDir, file);
    writeFileSync(full, buf);
    return {
      screenshotFile: file,
      screenshotPath: full,
      screenshotUrl: `/api/captures/media/${encodeURIComponent(file)}`,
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
      status: it.status,
      url: it.url,
      pathname: it.pathname,
      viewport: it.viewport || null,
      reactComponent: it.element?.reactComponent || null,
      sourceFile: it.element?.sourceFile || null,
      selector: it.element?.selector || null,
      elementRect: it.element?.rect || null,
      screenshotUrl: it.screenshotUrl || null,
      screenshotPath: it.screenshotPath || null,
      consoleErrorCount: errConsole,
      consoleCount: con.length,
      failedNetworkCount: failedNet,
      networkCount: net.length,
      breadcrumbCount: (it.breadcrumbs || []).length,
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
    const consoleLogs = Array.isArray(payload.consoleLogs)
      ? payload.consoleLogs.slice(-50).map((c) => ({
        at: c.at || now,
        level: String(c.level || 'log'),
        message: sanitizeString(c.message || '', 1200),
        stack: c.stack ? sanitizeString(c.stack, 1500) : null,
      }))
      : [];

    const networkLogs = Array.isArray(payload.networkLogs)
      ? payload.networkLogs.slice(-40).map((n) => ({
        at: n.at || now,
        method: String(n.method || 'GET').toUpperCase(),
        url: sanitizeString(n.url || '', 600),
        status: Number(n.status ?? 0),
        ok: Boolean(n.ok),
        durationMs: Number(n.durationMs ?? 0),
        requestSnippet: n.requestSnippet ? sanitizeString(n.requestSnippet, 800) : null,
        responseSnippet: n.responseSnippet ? sanitizeString(n.responseSnippet, 1200) : null,
      }))
      : [];

    const breadcrumbs = Array.isArray(payload.breadcrumbs)
      ? payload.breadcrumbs.slice(-30).map((b) => ({
        at: b.at || now,
        type: String(b.type || 'click'),
        target: sanitizeString(b.target || '', 260),
        text: sanitizeString(b.text || '', 160),
        url: b.url ? sanitizeString(b.url, 300) : null,
      }))
      : [];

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

    const item = {
      id,
      seq,
      batchId: payload.batchId ? String(payload.batchId) : null,
      projectId: payload.projectId && payload.projectId !== 'all' ? String(payload.projectId) : null,
      title,
      note,
      severity: ['p0', 'p1', 'p2', 'ux'].includes(payload.severity) ? payload.severity : 'p1',
      kind: ['element_pin', 'flow_bug', 'ux_tweak'].includes(payload.kind) ? payload.kind : (element ? 'element_pin' : 'flow_bug'),
      status: 'open',
      url: sanitizeString(payload.url || '', 1000),
      pathname,
      viewport: payload.viewport ? {
        width: Number(payload.viewport.width || 0),
        height: Number(payload.viewport.height || 0),
        dpr: Number(payload.viewport.dpr || 1),
      } : null,
      userAgent: sanitizeString(payload.userAgent || '', 260),
      element,
      consoleLogs,
      networkLogs,
      breadcrumbs,
      ...shot,
      resolution: null,
      createdAt: now,
      updatedAt: now,
    };

    idx.items.unshift(item);
    if (idx.items.length > 500) idx.items = idx.items.slice(0, 500);
    saveIndex(idx);
    return { ok: true, capture: item, summary: summarize(item) };
  }

  function listCaptures({ status = 'all', projectId = null, batchId = null, urlContains = null, limit = 100 } = {}) {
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
    };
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
    if (typeof patch.note === 'string') item.note = sanitizeString(patch.note, 4000);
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
    if (removed?.screenshotPath && existsSync(removed.screenshotPath)) {
      try { unlinkSync(removed.screenshotPath); } catch {}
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

    // Sort oldest -> newest (#1..#N) so checklist matches capture order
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
        return [
          `${i + 1}. [${c.severity.toUpperCase()}] ${c.id} (#${c.seq}) — ${c.title}`,
          `   URL: ${c.url || '(none)'} | Target: ${loc || 'page'}`,
          c.note && c.note !== c.title ? `   Note: ${c.note.slice(0, 320)}` : null,
          `   Telemetry: ${errCon.length} console err(s), ${failedNet.length} failed API call(s)${c.screenshotPath ? ` | Screenshot: ${c.screenshotPath}` : ''}`,
        ].filter(Boolean).join('\n');
      }),
      '',
      'Mandatory protocol: Call wl_capture_get(id) for each item to inspect its exact React component, selector, screenshot, console errors, and failed API payloads. Fix every single item (1..' + targets.length + ') and call wl_capture_resolve(id, status="resolved", commitSha=..., notes=...) as each lands.',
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
    updateCapture,
    deleteCapture,
    sendBatchToLead,
    resolveMediaFile,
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
      return { ok: true, capture: item };
    }
    case 'wl_capture_create':
      return store.createCapture(args);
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
