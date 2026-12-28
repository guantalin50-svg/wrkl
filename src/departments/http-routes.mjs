/**
 * Shared HTTP Route Handler for All Multi-Department Endpoints (80/20 Core).
 * Mounted cleanly by BOTH open-source `wrkl` Studio and internal Workloom Studio.
 */
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, resolve, dirname } from 'node:path';
import { readRepoContracts, resolveArtifactsDir } from './artifacts.mjs';
import { runCompetitorCapture } from './researcher.mjs';
import { createDesignProvider, injectIconsIntoArtboardHtml } from './design-provider.mjs';
import { renderArtboardCanvasHtml } from '../artboards/artboard-runtime.mjs';
import { renderDocArtboardHtml } from '../artboards/doc-artboard-runtime.mjs';
import { createLiveProvider } from './live-provider.mjs';
import { runLoopBProductQa } from './product-qa.mjs';
import { buildOrgGraph, readOrgFile } from './org-graph.mjs';
import { getWebSearchStatus, webSearch, webBrowse } from './web-search.mjs';
import { createCpoRunner } from './cpo-runner.mjs';
import { createAiBrain } from './brain.mjs';
import { createMeetBridge } from './meet-bridge.mjs';
import { createConsultancyEngine } from './consultancy.mjs';
import { createMeetingOrchestrator } from './meet-orchestrator.mjs';
import { createCaptureStore, formatCaptureMarkdown } from './captures.mjs';
import { createTodoStore, formatTodoMarkdown } from './todos.mjs';
import { listTerminalSessions, sendKeysToTmux } from './terminal-bridge.mjs';
import { createVirtualKeyProxy } from '../studio/vkey-proxy.mjs';
import { execFileSync } from 'node:child_process';
import { freemem, loadavg, totalmem, cpus } from 'node:os';
import { synthesizeWalkthroughReport, renderWalkthroughDocArtboard, formatWalkthroughForAgent } from './walkthrough-ai.mjs';

const MEDIA_MIME = {
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.json': 'application/json; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
};

function sendJson(res, status, data, extraHeaders = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders });
  res.end(JSON.stringify(data));
  return true;
}

const CAPTURE_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export function createDepartmentRoutes({ config, mcpPlane, workerSupervisor = null, repoDir, artifactsDir, skillsDirs = [] } = {}) {
  const effectiveArtifactsDir = artifactsDir || config?.artifactsDir || resolveArtifactsDir(mcpPlane);
  const effectiveRepoDir = repoDir || config?.repoDir || mcpPlane.repoDir || process.cwd();
  const designProvider = createDesignProvider({ config, repoDir: effectiveRepoDir, artifactsDir: effectiveArtifactsDir, dataDir: mcpPlane.dataDir });
  const aiBrain = mcpPlane._aiBrain || (mcpPlane._aiBrain = createAiBrain({ dataDir: mcpPlane.dataDir, mcpPlane, repoDir: effectiveRepoDir }));
  try { aiBrain.syncFromWorkspace(); } catch {}
  const cpoRunner = mcpPlane._cpoRunner || (mcpPlane._cpoRunner = createCpoRunner({ mcpPlane, repoDir: effectiveRepoDir, artifactsDir: effectiveArtifactsDir, designProvider }));
  const meetBridge = mcpPlane._meetBridge || (mcpPlane._meetBridge = createMeetBridge({ mcpPlane, dataDir: mcpPlane.dataDir, aiBrain, cpoRunner }));
  const consultancy = mcpPlane._consultancy || (mcpPlane._consultancy = createConsultancyEngine({ mcpPlane, dataDir: mcpPlane.dataDir, repoDir: effectiveRepoDir, aiBrain, cpoRunner }));
  const liveProvider = createLiveProvider({ config, repoDir: effectiveRepoDir, mcpPlane, aiBrain, webSearchFn: webSearch });
  const meetOrchestrator = mcpPlane._meetOrchestrator || (mcpPlane._meetOrchestrator = createMeetingOrchestrator({ liveProvider, meetBridge, mcpPlane, aiBrain, webSearchFn: webSearch, repoDir: effectiveRepoDir }));
  const captureStore = mcpPlane._captureStore || (mcpPlane._captureStore = createCaptureStore({ dataDir: mcpPlane.dataDir, mcpPlane }));
  const todoStore = mcpPlane._todoStore || (mcpPlane._todoStore = createTodoStore({ dataDir: mcpPlane.dataDir, mcpPlane }));

  function resolveArtboardVendorFile(filename) {
    const clean = String(filename || '').replace(/[^A-Za-z0-9._-]/g, '');
    if (!/^(react|react-dom|babel|lucide)\.min\.js$/.test(clean)) return null;
    const candidates = [
      resolve(dirname(new URL(import.meta.url).pathname), '../studio/public/vendor/artboards', clean),
      resolve(effectiveRepoDir, 'src/studio/public/vendor/artboards', clean),
    ];
    for (const c of candidates) {
      if (existsSync(c)) return c;
    }
    return null;
  }

  function getArtboardVendorBaseUrl(req) {
    if (!resolveArtboardVendorFile('react.min.js')) return null;
    const proto = req.headers['x-forwarded-proto'] || 'http';
    const host = req.headers['x-forwarded-host'] || req.headers.host || '127.0.0.1:4310';
    return `${proto}://${host}/vendor/artboards`;
  }

  function resolveLiveKitClientBundle() {
    const candidates = [
      process.env.WRKL_LIVEKIT_CLIENT_JS || '',
      join(effectiveRepoDir, 'node_modules', 'livekit-client', 'dist', 'livekit-client.umd.js'),
    ].filter(Boolean);
    for (const c of candidates) {
      if (existsSync(c)) return c;
    }
    try {
      const req = createRequire(import.meta.url);
      return req.resolve('livekit-client/dist/livekit-client.umd.js');
    } catch { return null; }
  }

  return {
    designProvider,
    liveProvider,
    meetOrchestrator,

    async handle(req, res, pathname, url, readJsonBody) {
      // 0. Org Chart, Knowledge Graph & File System Explorer
      if (req.method === 'GET' && pathname === '/api/org/graph') {
        const defaultSkillsDirs = [
          ...skillsDirs,
          join(effectiveRepoDir, 'skills'),
          join(process.env.HOME || '/tmp', '.agents', 'skills'),
        ];
        const graph = buildOrgGraph({
          mcpPlane,
          workerSupervisor,
          designProvider,
          liveProvider,
          repoDir: effectiveRepoDir,
          skillsDirs: defaultSkillsDirs,
        });
        return sendJson(res, 200, graph);
      }

      if (req.method === 'GET' && pathname === '/api/org/file') {
        const ref = url.searchParams.get('ref') || '';
        const defaultSkillsDirs = [
          ...skillsDirs,
          join(effectiveRepoDir, 'skills'),
          join(process.env.HOME || '/tmp', '.agents', 'skills'),
        ];
        try {
          const out = readOrgFile({ ref, mcpPlane, repoDir: effectiveRepoDir, skillsDirs: defaultSkillsDirs });
          return sendJson(res, 200, out);
        } catch (err) {
          return sendJson(res, 404, { error: err?.message || 'File not found' });
        }
      }

      if (req.method === 'GET' && pathname === '/api/org/file-doc') {
        const ref = url.searchParams.get('ref') || '';
        const defaultSkillsDirs = [
          ...skillsDirs,
          join(effectiveRepoDir, 'skills'),
          join(process.env.HOME || '/tmp', '.agents', 'skills'),
        ];
        try {
          const out = readOrgFile({ ref, mcpPlane, repoDir: effectiveRepoDir, skillsDirs: defaultSkillsDirs });
          const html = renderDocArtboardHtml({
            id: ref,
            title: out.title || ref,
            subtitle: out.path || ref,
            kind: 'doc',
            badge: String(ref.split(':')[0] || 'DOCUMENT').toUpperCase(),
            scope: 'KNOWLEDGE',
            author: 'Workloom Studio',
            updatedAt: new Date().toISOString().slice(0, 10),
            markdown: out.content || out.markdown || '_Empty document._',
          }, {
            embed: url.searchParams.get('embed') === '1',
            pdfPreview: url.searchParams.get('pdf') === '1',
            autoPrint: url.searchParams.get('print') === '1',
          });
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...CAPTURE_CORS });
          res.end(html);
          return true;
        } catch (err) {
          return sendJson(res, 404, { error: err?.message || 'File not found' });
        }
      }

      // 1. Department Overview & Founding Contracts Status
      if (req.method === 'GET' && pathname === '/api/departments/status') {
        const state = mcpPlane.load();
        const readOnlyViewer = process.env.WRKL_STUDIO_READ_ONLY === '1' || process.env.WRKL_STUDIO_READ_ONLY === 'true';
        return sendJson(res, 200, {
          ok: true,
          readOnlyViewer,
          contracts: readRepoContracts(effectiveRepoDir),
          designProvider: designProvider.getStatus(),
          liveProvider: liveProvider.getStatus(),
          qaProvider: config?.qaProvider || { provider: 'openai' },
          webSearch: getWebSearchStatus(),
          brain: aiBrain.auditContradictions(),
          meet: meetBridge.getStatus(),
          callRequests: meetBridge.listCallRequests().slice(0, 5),
          cpoRuns: cpoRunner.listRuns().slice(0, 5),
          counts: {
            artifacts: (state.artifacts || []).length,
            approvedPrds: (state.artifacts || []).filter((a) => a.kind === 'prd' && a.status === 'approved').length,
            approvedDesigns: (state.artifacts || []).filter((a) => a.kind === 'design_pack' && a.status === 'approved').length,
            qaReports: (state.artifacts || []).filter((a) => a.kind === 'product_qa_report').length,
            departmentJobs: (state.departmentJobs || []).length,
          },
        });
      }

      // 2. Artifact Ledger CRUD + Interactive HTML Preview
      if (req.method === 'GET' && pathname === '/api/artifacts') {
        const list = mcpPlane.callTool('wl_artifact_list', {
          projectId: url.searchParams.get('projectId') || undefined,
          kind: url.searchParams.get('kind') || undefined,
          status: url.searchParams.get('status') || undefined,
          linkedStoryId: url.searchParams.get('linkedStoryId') || undefined,
        });
        return sendJson(res, 200, list);
      }

      if (req.method === 'POST' && pathname === '/api/artifacts') {
        const body = await readJsonBody(req, 1024 * 1024);
        const out = mcpPlane.callTool('wl_artifact_upsert', body);
        return sendJson(res, 200, out);
      }

      const previewMatch = pathname.match(/^\/api\/artifacts\/([A-Za-z0-9._-]+)\/preview$/);
      if (req.method === 'GET' && previewMatch) {
        try {
          const { artifact } = mcpPlane.callTool('wl_artifact_get', { id: previewMatch[1] });
          const embed = url.searchParams.get('embed') === '1';
          if (artifact.artboardDoc) {
            const vendorBaseUrl = getArtboardVendorBaseUrl(req);
            const html = renderArtboardCanvasHtml(artifact.artboardDoc, { embed, vendorBaseUrl });
            res.writeHead(200, {
              'Content-Type': 'text/html; charset=utf-8',
              'Content-Security-Policy': "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob: https://cdn.tailwindcss.com https://unpkg.com https://fonts.googleapis.com https://fonts.gstatic.com; img-src 'self' data: blob: https:; frame-src 'self' data: blob:;",
            });
            res.end(html);
            return true;
          }
          let html = artifact.htmlPreview || '';
          if (!html && artifact.htmlPreviewPath && existsSync(artifact.htmlPreviewPath)) {
            html = readFileSync(artifact.htmlPreviewPath, 'utf8');
          }
          if (!html) return sendJson(res, 404, { error: 'No HTML artboard preview stored for this artifact.' });
          html = injectIconsIntoArtboardHtml(html);
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Security-Policy': "default-src 'self' 'unsafe-inline' data:; img-src 'self' data: https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; script-src 'self' 'unsafe-inline';",
          });
          res.end(html);
          return true;
        } catch (err) {
          return sendJson(res, 404, { error: err?.message || 'Artifact not found' });
        }
      }

      const artDocMatch = pathname.match(/^\/api\/artifacts\/([A-Za-z0-9._-]+)\/artboard$/);
      if (req.method === 'GET' && artDocMatch) {
        try {
          const { artifact } = mcpPlane.callTool('wl_artifact_get', { id: artDocMatch[1] });
          if (!artifact.artboardDoc) return sendJson(res, 404, { ok: false, error: 'No structured artboardDoc on this artifact' });
          return sendJson(res, 200, { ok: true, id: artifact.id, artboardDoc: artifact.artboardDoc }, CAPTURE_CORS);
        } catch (err) {
          return sendJson(res, 404, { ok: false, error: err?.message || 'Artifact not found' });
        }
      }

      // Stateless embeddable Artboard renderer (for Workloom CRM Help Center / Frontdesk / Form / Newsletter builders!)
      if (pathname === '/api/artboards/render' && req.method === 'OPTIONS') {
        res.writeHead(204, CAPTURE_CORS);
        res.end();
        return true;
      }
      if (req.method === 'POST' && pathname === '/api/artboards/render') {
        const body = await readJsonBody(req, 2 * 1024 * 1024);
        const doc = body?.artboardDoc || body;
        const vendorBaseUrl = getArtboardVendorBaseUrl(req);
        const html = renderArtboardCanvasHtml(doc, { embed: Boolean(body?.embed), vendorBaseUrl });
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...CAPTURE_CORS });
        res.end(html);
        return true;
      }

      // Stateless embeddable Docs Artboard renderer (for Workloom CRM / Wren & Studio!)
      if (pathname === '/api/doc-artboards/render' && req.method === 'OPTIONS') {
        res.writeHead(204, CAPTURE_CORS);
        res.end();
        return true;
      }
      if (req.method === 'POST' && pathname === '/api/doc-artboards/render') {
        const body = await readJsonBody(req, 2 * 1024 * 1024);
        const doc = body?.doc || body;
        const html = renderDocArtboardHtml(doc, {
          embed: Boolean(body?.embed),
          pdfPreview: Boolean(body?.pdfPreview),
          autoPrint: Boolean(body?.autoPrint),
        });
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...CAPTURE_CORS });
        res.end(html);
        return true;
      }

      const artDocReaderMatch = pathname.match(/^\/api\/artifacts\/([A-Za-z0-9._-]+)\/doc$/);
      if (req.method === 'GET' && artDocReaderMatch) {
        try {
          const out = mcpPlane.callTool('wl_artifact_get', { id: artDocReaderMatch[1] });
          const art = out?.artifact || out;
          if (!art) return sendJson(res, 404, { error: 'Artifact not found' });
          const html = renderDocArtboardHtml({
            id: art.id,
            title: art.title || art.id,
            subtitle: art.summary || '',
            kind: art.kind || 'prd',
            badge: String(art.kind || 'DOCUMENT').replace(/_/g, ' ').toUpperCase(),
            scope: (!art.projectId || art.projectId === 'default' || art.projectId === 'all') ? 'GLOBAL' : art.projectId,
            author: art.author || 'Workloom Studio',
            updatedAt: String(art.updatedAt || art.createdAt || '').slice(0, 10),
            markdown: art.markdown || art.content || art.summary || '_No markdown content recorded._',
            citations: (art.sources || []).map((s) => (typeof s === 'string' ? { label: s } : { label: s.title || s.url || s.path, href: s.url || '' })),
          }, {
            embed: url.searchParams.get('embed') === '1',
            pdfPreview: url.searchParams.get('pdf') === '1',
            autoPrint: url.searchParams.get('print') === '1',
          });
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...CAPTURE_CORS });
          res.end(html);
          return true;
        } catch (err) {
          return sendJson(res, 404, { error: err?.message || 'Artifact not found' });
        }
      }

      const artVendorMatch = pathname.match(/^\/vendor\/artboards\/([a-z0-9.-]+\.js)$/);
      if (req.method === 'GET' && artVendorMatch) {
        const f = resolveArtboardVendorFile(artVendorMatch[1]);
        if (!f) return sendJson(res, 404, { error: 'Artboard vendor bundle not found' });
        res.writeHead(200, {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'public, max-age=604800',
          ...CAPTURE_CORS,
        });
        createReadStream(f).pipe(res);
        return true;
      }

      const approveMatch = pathname.match(/^\/api\/artifacts\/([A-Za-z0-9._-]+)\/approve$/);
      if (req.method === 'POST' && approveMatch) {
        const body = await readJsonBody(req, 262144);
        const out = mcpPlane.callTool('wl_artifact_approve', {
          id: approveMatch[1],
          verdict: body.verdict || 'approve',
          actor: body.actor || 'owner',
          notes: body.notes || '',
          lane: body.lane,
        });
        return sendJson(res, 200, out);
      }

      const getArtMatch = pathname.match(/^\/api\/artifacts\/([A-Za-z0-9._-]+)$/);
      if (req.method === 'GET' && getArtMatch) {
        try {
          const out = mcpPlane.callTool('wl_artifact_get', { id: getArtMatch[1] });
          return sendJson(res, 200, out);
        } catch (err) {
          return sendJson(res, 404, { error: err?.message || 'Artifact not found' });
        }
      }

      // 2.5 Web Search, Visual Browse & Autonomous CPO Full Flow Runner
      if (req.method === 'GET' && pathname === '/api/web/status') {
        return sendJson(res, 200, { ok: true, ...getWebSearchStatus() });
      }
      if (req.method === 'POST' && pathname === '/api/web/search') {
        const body = await readJsonBody(req, 65536);
        const out = await webSearch({ query: body.query, limit: body.limit, provider: body.provider });
        return sendJson(res, out.ok ? 200 : 400, out);
      }
      if (req.method === 'POST' && pathname === '/api/web/browse') {
        const body = await readJsonBody(req, 65536);
        const out = await webBrowse({ url: body.url, screenshot: body.screenshot !== false, artifactsDir: effectiveArtifactsDir });
        return sendJson(res, 200, out);
      }
      const resMediaMatch = pathname.match(/^\/api\/research\/media\/([A-Za-z0-9._-]+)$/);
      if (req.method === 'GET' && resMediaMatch) {
        const base = resolve(effectiveArtifactsDir, 'research');
        const full = resolve(base, resMediaMatch[1]);
        if (!full.startsWith(base) || !existsSync(full)) return sendJson(res, 404, { error: 'Research media not found' });
        const ext = extname(full).toLowerCase();
        res.writeHead(200, { 'Content-Type': MEDIA_MIME[ext] || 'image/png', 'Cache-Control': 'private, max-age=300' });
        res.end(readFileSync(full));
        return true;
      }
      if (req.method === 'POST' && pathname === '/api/cpo/run') {
        const body = await readJsonBody(req, 262144);
        const run = cpoRunner.startRun(body);
        return sendJson(res, 202, { ok: true, run });
      }
      if (req.method === 'GET' && pathname === '/api/cpo/runs') {
        return sendJson(res, 200, { ok: true, runs: cpoRunner.listRuns() });
      }
      const cpoRunMatch = pathname.match(/^\/api\/cpo\/runs\/([A-Za-z0-9._-]+)$/);
      if (req.method === 'GET' && cpoRunMatch) {
        const run = cpoRunner.getRun(cpoRunMatch[1]);
        if (!run) return sendJson(res, 404, { error: 'Run not found' });
        return sendJson(res, 200, { ok: true, run });
      }
      if (req.method === 'POST' && pathname === '/api/cpo/reconcile') {
        const body = await readJsonBody(req, 262144);
        const out = await cpoRunner.reconcileWithFeasibility(body);
        return sendJson(res, 200, out);
      }

      // 2.6 Bi-Temporal AI Brain, Workloom Meet Bridge & CRUD Helpers
      if (req.method === 'GET' && pathname === '/api/brain/status') {
        return sendJson(res, 200, aiBrain.auditContradictions());
      }
      if (req.method === 'POST' && pathname === '/api/brain/query') {
        const body = await readJsonBody(req, 65536);
        const out = await aiBrain.queryBrain(body);
        return sendJson(res, 200, out);
      }
      if (req.method === 'POST' && pathname === '/api/brain/supersede') {
        const body = await readJsonBody(req, 65536);
        const out = aiBrain.supersedeNode(body);
        return sendJson(res, 200, out);
      }
      if (req.method === 'POST' && pathname === '/api/brain/link') {
        const body = await readJsonBody(req, 65536);
        const out = aiBrain.linkNodes(body);
        return sendJson(res, 200, out);
      }
      if (req.method === 'POST' && pathname === '/api/brain/embed') {
        const body = await readJsonBody(req, 16384);
        const out = await aiBrain.backfillEmbeddings(Number(body.limit || 25));
        return sendJson(res, 200, out);
      }
      if (req.method === 'GET' && pathname === '/api/meet/status') {
        return sendJson(res, 200, { ok: true, ...meetBridge.getStatus(), callRequests: meetBridge.listCallRequests() });
      }
      if (req.method === 'GET' && pathname === '/api/calls') {
        return sendJson(res, 200, { ok: true, calls: meetBridge.listCallRequests() });
      }
      if (req.method === 'POST' && pathname === '/api/calls/request') {
        const body = await readJsonBody(req, 65536);
        const out = meetBridge.createCallRequest(body);
        return sendJson(res, 200, out);
      }
      if (req.method === 'POST' && pathname === '/api/meet/invite-agent') {
        const body = await readJsonBody(req, 65536);
        const out = meetBridge.mintMeetParticipant({ roomName: body.roomName || ('wrkl-' + Date.now()), role: body.role || 'cpo', participantName: body.participantName || null });
        return sendJson(res, 200, out);
      }
      if (req.method === 'POST' && pathname === '/api/meet/join-room') {
        const body = await readJsonBody(req, 65536);
        const out = meetBridge.createLiveRoom({
          mode: body.mode || 'consult',
          roles: Array.isArray(body.roles) && body.roles.length ? body.roles : [body.role || 'consultant_cpo'],
          goal: body.goal || '',
          roomName: body.roomName || null,
        });
        return sendJson(res, 200, out);
      }
      if (req.method === 'GET' && pathname === '/vendor/livekit-client.umd.js') {
        const bundle = resolveLiveKitClientBundle();
        if (!bundle) return sendJson(res, 404, { error: 'livekit-client bundle not installed on host' });
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'private, max-age=3600' });
        res.end(readFileSync(bundle));
        return true;
      }
      if (req.method === 'GET' && pathname === '/api/consultations') {
        const pid = url.searchParams.get('projectId') || null;
        return sendJson(res, 200, { ok: true, consultations: meetBridge.listConsultations(pid) });
      }
      if (req.method === 'POST' && pathname === '/api/consultations/memo') {
        const body = await readJsonBody(req, 524288);
        const out = await meetBridge.saveConsultationMemo(body);
        return sendJson(res, 200, out);
      }
      const promoteMatch = pathname.match(/^\/api\/consultations\/([A-Za-z0-9._-]+)\/promote$/);
      if (req.method === 'POST' && promoteMatch) {
        const body = await readJsonBody(req, 131072);
        const out = await meetBridge.promoteConsultationMemo({
          id: promoteMatch[1],
          target: body.target || 'cpo_full_flow',
          customGoal: body.customGoal || null,
        });
        return sendJson(res, out.ok ? 200 : 400, out);
      }
      const delConsultMatch = pathname.match(/^\/api\/consultations\/([A-Za-z0-9._-]+)$/);
      if (req.method === 'DELETE' && delConsultMatch) {
        return sendJson(res, 200, meetBridge.deleteConsultation(delConsultMatch[1]));
      }

      // 2C. MBB Consulting Firm Practice (7-Persona Pod, Per-Consultant Model Picker, 5-Stage Case Lifecycle & Interactive Deck)
      if (req.method === 'GET' && pathname === '/api/consultancy/roster') {
        return sendJson(res, 200, consultancy.getRosterAndModels());
      }
      if (req.method === 'POST' && pathname === '/api/consultancy/models') {
        const body = await readJsonBody(req, 65536);
        const saved = consultancy.saveModelConfig({ preset: body.preset || 'custom', assignments: body.assignments || {} });
        return sendJson(res, 200, { ok: true, ...saved, roster: consultancy.getRosterAndModels() });
      }
      if (req.method === 'GET' && pathname === '/api/consultancy/engagements') {
        const pid = url.searchParams.get('projectId') || null;
        const includeGlobal = url.searchParams.get('includeGlobal') !== '0';
        return sendJson(res, 200, { ok: true, engagements: consultancy.listEngagements(pid, { includeGlobal }) });
      }
      if (req.method === 'POST' && pathname === '/api/consultancy/engagements') {
        const body = await readJsonBody(req, 524288);
        const out = consultancy.startEngagement({
          problem: body.problem || body.goal || '',
          contextHint: body.contextHint || '',
          selectedPersonas: body.selectedPersonas || null,
          modelOverrides: body.modelOverrides || null,
          projectId: body.projectId || null,
          focusPaths: Array.isArray(body.focusPaths) ? body.focusPaths : [],
          depth: body.depth || 'standard',
          kickoffTranscript: body.kickoffTranscript || '',
          kickoffNotes: body.kickoffNotes || [],
        });
        return sendJson(res, 200, out);
      }
      const engDeckMatch = pathname.match(/^\/api\/consultancy\/engagements\/([A-Za-z0-9._-]+)\/deck$/);
      if (req.method === 'GET' && engDeckMatch) {
        const html = consultancy.getDeckHtml(engDeckMatch[1]);
        if (!html) return sendJson(res, 404, { error: 'Consulting deck not ready or not found' });
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(html);
        return true;
      }
      const engDocMatch = pathname.match(/^\/api\/consultancy\/engagements\/([A-Za-z0-9._-]+)\/doc$/);
      if (req.method === 'GET' && engDocMatch) {
        const html = consultancy.getDocArtboardHtml(engDocMatch[1], {
          embed: url.searchParams.get('embed') === '1',
          pdfPreview: url.searchParams.get('pdf') === '1',
          autoPrint: url.searchParams.get('print') === '1',
        });
        if (!html) return sendJson(res, 404, { error: 'Advisory document not found' });
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...CAPTURE_CORS });
        res.end(html);
        return true;
      }
      const engPromoteMatch = pathname.match(/^\/api\/consultancy\/engagements\/([A-Za-z0-9._-]+)\/promote$/);
      if (req.method === 'POST' && engPromoteMatch) {
        const body = await readJsonBody(req, 65536);
        const out = await consultancy.promoteEngagement({
          id: engPromoteMatch[1],
          target: body.target || 'cpo_full_flow',
          selectedOption: body.selectedOption || '',
        });
        return sendJson(res, out.ok ? 200 : 400, out);
      }
      const engAskMatch = pathname.match(/^\/api\/consultancy\/engagements\/([A-Za-z0-9._-]+)\/ask$/);
      if (req.method === 'POST' && engAskMatch) {
        const body = await readJsonBody(req, 65536);
        const out = await consultancy.askCaseFollowUp({
          id: engAskMatch[1],
          question: body.question || '',
          personaId: body.personaId || 'managing_partner',
        });
        return sendJson(res, out.ok ? 200 : 400, out);
      }
      const engRebakeMatch = pathname.match(/^\/api\/consultancy\/engagements\/([A-Za-z0-9._-]+)\/rebake$/);
      if (req.method === 'POST' && engRebakeMatch) {
        const body = await readJsonBody(req, 524288);
        const out = await consultancy.rebakeEngagement({
          id: engRebakeMatch[1],
          clarifications: body.clarifications || '',
          followUpTranscript: body.followUpTranscript || '',
        });
        return sendJson(res, out.ok ? 200 : 400, out);
      }
      const engApproveMatch = pathname.match(/^\/api\/consultancy\/engagements\/([A-Za-z0-9._-]+)\/approve$/);
      if (req.method === 'POST' && engApproveMatch) {
        const body = await readJsonBody(req, 65536);
        const out = consultancy.approveEngagement({
          id: engApproveMatch[1],
          selectedOption: body.selectedOption || '',
          notes: body.notes || '',
        });
        return sendJson(res, out.ok ? 200 : 400, out);
      }
      const engGetMatch = pathname.match(/^\/api\/consultancy\/engagements\/([A-Za-z0-9._-]+)$/);
      if (req.method === 'GET' && engGetMatch) {
        const eng = consultancy.getEngagement(engGetMatch[1]);
        if (!eng) return sendJson(res, 404, { error: 'Consulting engagement not found' });
        return sendJson(res, 200, { ok: true, engagement: eng });
      }
      if (req.method === 'DELETE' && engGetMatch) {
        return sendJson(res, 200, consultancy.deleteEngagement(engGetMatch[1]));
      }
      if (req.method === 'POST' && pathname === '/api/memory/decisions') {
        const body = await readJsonBody(req, 65536);
        const out = mcpPlane.callTool('wl_decision_add', body);
        try { aiBrain.syncFromWorkspace(); } catch {}
        return sendJson(res, 200, { ok: true, ...out });
      }
      if (req.method === 'POST' && pathname === '/api/memory/pitfalls') {
        const body = await readJsonBody(req, 65536);
        const out = mcpPlane.callTool('wl_pitfall_add', body);
        try { aiBrain.syncFromWorkspace(); } catch {}
        return sendJson(res, 200, { ok: true, ...out });
      }
      if (req.method === 'POST' && pathname === '/api/mcp/stories') {
        const body = await readJsonBody(req, 262144);
        const out = mcpPlane.callTool('wl_story_create', body);
        try { aiBrain.syncFromWorkspace(); } catch {}
        return sendJson(res, 200, { ok: true, ...out });
      }

      // 3. Dept 1: Live Competitor Research Capture
      if (req.method === 'POST' && pathname === '/api/research/capture') {
        const body = await readJsonBody(req, 262144);
        const urls = Array.isArray(body.urls) ? body.urls : String(body.urls || '').split(/[\s,]+/).filter(Boolean);
        const cap = await runCompetitorCapture({
          urls,
          topic: body.topic || 'Competitor Teardown',
          artifactsDir: effectiveArtifactsDir,
          preferBrowser: body.preferBrowser !== false,
        });
        const saved = mcpPlane.callTool('wl_artifact_upsert', {
          projectId: body.projectId,
          kind: 'competitor_dossier',
          title: body.topic || `Competitor Dossier (${urls.length} sources)`,
          lane: body.lane || 'full_prd_design',
          summary: `Captured ${cap.citations.length}/${urls.length} competitor pages with real citations.`,
          body: cap.markdown,
          citations: cap.citations,
          author: body.author || 'product-researcher',
          status: 'draft',
          metadata: { runId: cap.runId, urls },
        });
        return sendJson(res, 200, { ok: true, capture: { runId: cap.runId, citations: cap.citations }, artifact: saved.artifact });
      }

      // 4. Dept 2: Google Stitch MCP / Figma BYOK / Built-in Studio DesignProvider
      if (req.method === 'GET' && pathname === '/api/design/status') {
        return sendJson(res, 200, { ok: true, ...designProvider.getStatus() });
      }

      if (req.method === 'POST' && pathname === '/api/design/config') {
        const body = await readJsonBody(req, 65536);
        const status = designProvider.saveConfig(body || {});
        return sendJson(res, 200, { ok: true, ...status });
      }

      if (req.method === 'GET' && pathname === '/api/design/stitch/projects') {
        const out = await designProvider.listStitchProjects();
        return sendJson(res, out.ok ? 200 : 400, out);
      }

      if (req.method === 'POST' && pathname === '/api/design/artboard') {
        const body = await readJsonBody(req, 524288);
        const gen = await designProvider.generateArtboard({
          title: body.title || 'Untitled Screen Artboard',
          prompt: body.prompt || body.summary || '',
          summary: body.summary || body.prompt || '',
          domain: body.domain || 'ui_design',
          sections: Array.isArray(body.sections) ? body.sections : [],
          artboardDoc: body.artboardDoc || null,
          providerOverride: body.provider || null,
          stitchProjectId: body.stitchProjectId || null,
          deviceType: body.deviceType || 'DESKTOP',
        });
        const stitchLinkMd = gen.stitchProjectUrl ? `- **Google Stitch:** [Open in Google Stitch ↗](${gen.stitchProjectUrl})\n` : '';
        const figmaLinkMd = gen.figmaFileUrl ? `- **Figma:** [Open in Figma ↗](${gen.figmaFileUrl})\n` : '';
        const saved = mcpPlane.callTool('wl_artifact_upsert', {
          projectId: body.projectId,
          kind: 'design_pack',
          title: body.title || 'Design Pack Artboard',
          lane: body.lane || 'full_prd_design',
          parentArtifactId: body.parentArtifactId || undefined,
          summary: body.summary || `Generated via ${gen.provider} bound to DESIGN.md.`,
          body: `# Design Pack: ${body.title || 'Artboard'}\n\n- **Provider:** ${gen.provider}\n${stitchLinkMd}${figmaLinkMd}${gen.stitchFallbackReason ? `- **Note:** ${gen.stitchFallbackReason}\n` : ''}\n## Design Rationale & States\n${body.prompt || body.summary || 'Interactive multi-screen React + Tailwind + Lucide artboard bound to DESIGN.md.'}`,
          artboardDoc: gen.artboardDoc || undefined,
          htmlPreview: gen.artboardDoc ? undefined : gen.htmlPreview,
          author: body.author || 'design-lead',
          status: 'in_review',
          metadata: {
            provider: gen.provider,
            liveStitch: Boolean(gen.liveStitch),
            stitchProjectId: gen.stitchProjectId || null,
            stitchProjectUrl: gen.stitchProjectUrl || null,
            stitchScreenId: gen.stitchScreenId || null,
            figmaFileUrl: gen.figmaFileUrl || null,
          },
        });
        return sendJson(res, 200, {
          ok: true,
          generation: {
            provider: gen.provider,
            liveStitch: Boolean(gen.liveStitch),
            stitchProjectUrl: gen.stitchProjectUrl || null,
            stitchScreenId: gen.stitchScreenId || null,
            figmaFileUrl: gen.figmaFileUrl || null,
            stitchFallbackReason: gen.stitchFallbackReason || null,
          },
          artifact: saved.artifact,
        });
      }

      if (req.method === 'POST' && pathname === '/api/design/svg') {
        const body = await readJsonBody(req, 524288);
        const asset = designProvider.saveSvgAsset({ name: body.name || 'graphic', svgContent: body.svg || '' });
        const saved = mcpPlane.callTool('wl_artifact_upsert', {
          projectId: body.projectId,
          kind: 'asset_manifest',
          title: body.title || `SVG Graphic: ${asset.name}`,
          summary: `Sanitized SVG asset (${asset.bytes} bytes) ready for UI integration.`,
          body: `# Graphic Asset: ${asset.name}\n\n- **Path:** \`${asset.path}\`\n- **Preview URL:** ${asset.url}`,
          media: [{ kind: 'svg', label: asset.name, path: asset.path, url: asset.url }],
          author: 'graphics-studio',
          status: 'in_review',
        });
        return sendJson(res, 200, { ok: true, asset, artifact: saved.artifact });
      }

      const assetMatch = pathname.match(/^\/api\/assets\/([A-Za-z0-9._-]+)$/);
      if (req.method === 'GET' && assetMatch) {
        const base = resolve(effectiveArtifactsDir, 'assets');
        const full = resolve(base, assetMatch[1]);
        if (!full.startsWith(base) || !existsSync(full)) return sendJson(res, 404, { error: 'Asset not found' });
        const ext = extname(full).toLowerCase();
        res.writeHead(200, { 'Content-Type': MEDIA_MIME[ext] || 'application/octet-stream', 'Cache-Control': 'private, max-age=300' });
        res.end(readFileSync(full));
        return true;
      }

      // 5. Phase 3A: Unified LiveProvider + Server-Side Workloom Meet LiveKit Orchestrator
      const meetPageMatch = pathname.match(/^\/meet\/([A-Za-z0-9:._-]+)$/);
      if (req.method === 'GET' && meetPageMatch) {
        const htmlCandidates = [
          resolve(import.meta.dirname, '..', 'studio', 'public', 'meet-room.html'),
          resolve(effectiveRepoDir, 'src', 'studio', 'public', 'meet-room.html'),
        ];
        const htmlFile = htmlCandidates.find((p) => existsSync(p));
        if (!htmlFile) return sendJson(res, 404, { error: 'Meet room UI not installed.' });
        const lkOrigin = (() => { try { return process.env.LIVEKIT_URL ? new URL(process.env.LIVEKIT_URL).origin : ''; } catch { return ''; } })();
        const lkHttps = lkOrigin.startsWith('wss://') ? lkOrigin.replace('wss://', 'https://') : '';
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Security-Policy': `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; frame-src 'self'; connect-src 'self' https://api.openai.com https://generativelanguage.googleapis.com ${lkOrigin} ${lkHttps}`.trim(),
        });
        res.end(readFileSync(htmlFile));
        return true;
      }

      if (req.method === 'POST' && pathname === '/api/meet/orchestrator/spawn') {
        const body = await readJsonBody(req, 262144);
        const out = await meetOrchestrator.spawnRoom({
          roomCode: body.roomCode || null,
          meetUrl: body.meetUrl || null,
          roles: body.roles || ['consultant_cpo', 'consultant_cto'],
          mode: body.mode || 'consult',
          goal: body.goal || '',
          caseId: body.caseId || null,
          projectId: body.projectId || null,
        });
        return sendJson(res, 200, out);
      }

      if (req.method === 'GET' && pathname === '/api/meet/orchestrator/rooms') {
        return sendJson(res, 200, { ok: true, rooms: meetOrchestrator.listRooms() });
      }

      const orchJoinMatch = pathname.match(/^\/api\/meet\/orchestrator\/room\/([^/]+)\/join$/);
      if (req.method === 'POST' && orchJoinMatch) {
        const body = await readJsonBody(req, 65536);
        const out = meetOrchestrator.mintJoinPass(decodeURIComponent(orchJoinMatch[1]), body || {});
        return sendJson(res, out.ok ? 200 : 400, out);
      }

      const orchCtrlMatch = pathname.match(/^\/api\/meet\/orchestrator\/room\/([^/]+)\/control$/);
      if (req.method === 'POST' && orchCtrlMatch) {
        const body = await readJsonBody(req, 131072);
        const out = await meetOrchestrator.controlRoom(decodeURIComponent(orchCtrlMatch[1]), body || {});
        return sendJson(res, out.ok ? 200 : 404, out);
      }

      const orchStopMatch = pathname.match(/^\/api\/meet\/orchestrator\/room\/([^/]+)\/stop$/);
      if (req.method === 'POST' && orchStopMatch) {
        const body = await readJsonBody(req, 65536);
        const out = await meetOrchestrator.stopRoom(decodeURIComponent(orchStopMatch[1]), body || {});
        return sendJson(res, 200, out);
      }

      const orchGetMatch = pathname.match(/^\/api\/meet\/orchestrator\/room\/([^/]+)$/);
      if (req.method === 'GET' && orchGetMatch) {
        const st = meetOrchestrator.getRoomState(decodeURIComponent(orchGetMatch[1]));
        return sendJson(res, st ? 200 : 404, st ? { ok: true, state: st } : { ok: false, error: 'Room not active' });
      }

      const briefMatch = pathname.match(/^\/api\/meet\/room\/([^/]+)\/brief\.html$/);
      if (req.method === 'GET' && briefMatch) {
        const code = decodeURIComponent(briefMatch[1]);
        const st = meetOrchestrator.getRoomState(code);
        const escH = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const html = `<!doctype html><html><head><meta charset="utf-8"><title>Executive Call Brief · ${escH(code)}</title><style>body{font-family:Inter,system-ui,sans-serif;max-width:820px;margin:40px auto;padding:0 24px;color:#0f172a;line-height:1.6}h1{font-size:24px;margin-bottom:4px}.meta{color:#64748b;font-size:13px;margin-bottom:24px}.line{padding:8px 0;border-bottom:1px solid #e2e8f0}.who{font-weight:700;margin-right:8px}@media print{.noprint{display:none}}</style></head><body><button class="noprint" onclick="window.print()" style="float:right;padding:8px 14px;border-radius:8px;border:1px solid #cbd5e1;background:#0f172a;color:#fff;cursor:pointer">Save / Print PDF</button><h1>Executive Call Brief · ${escH(code)}</h1><div class="meta">Goal: ${escH(st?.goal || 'Executive Advisory Call')} · Participants: ${escH((st?.agents || []).map((a) => a.name).join(', ') || 'CEO + AI Advisors')}</div><h2>Live Transcript</h2>${(st?.transcript || []).map((t) => `<div class="line"><span class="who">${escH(t.speaker)}:</span>${escH(t.text)}</div>`).join('') || '<p>No transcript captured yet.</p>'}</body></html>`;
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(html);
        return true;
      }

      const casePdfMatch = pathname.match(/^\/api\/consultancy\/engagements\/([^/]+)\/pdf$/);
      if (req.method === 'GET' && casePdfMatch) {
        const eng = consultancy.getEngagement(decodeURIComponent(casePdfMatch[1]));
        if (!eng) return sendJson(res, 404, { error: 'Engagement not found' });
        const escH = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const bodyLines = String(eng.boardMemoMarkdown || eng.problem || '').split('\n').map((l) => {
          const t = l.trim();
          if (/^###\s+/.test(t)) return `<h3>${escH(t.replace(/^###\s+/, ''))}</h3>`;
          if (/^##\s+/.test(t)) return `<h2>${escH(t.replace(/^##\s+/, ''))}</h2>`;
          if (/^#\s+/.test(t)) return `<h1>${escH(t.replace(/^#\s+/, ''))}</h1>`;
          if (/^[-*]\s+/.test(t)) return `<li>${escH(t.replace(/^[-*]\s+/, ''))}</li>`;
          return t ? `<p>${escH(t)}</p>` : '';
        }).join('\n');
        const html = `<!doctype html><html><head><meta charset="utf-8"><title>${escH(eng.id)} · Board Report PDF</title><style>body{font-family:Inter,system-ui,sans-serif;max-width:860px;margin:36px auto;padding:0 28px;color:#0f172a;line-height:1.65}h1{font-size:26px;border-bottom:2px solid #0f172a;padding-bottom:10px}h2{font-size:18px;margin-top:24px;color:#1e293b}h3{font-size:15px;margin-top:16px}.bar{display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;padding:12px 16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px}@media print{.bar{display:none}}</style></head><body><div class="bar"><span><strong>${escH(eng.id)}</strong> · v${eng.version || 1} · ${(eng.citations || []).length} citations · ${(eng.codeFilesInspected || []).length} files audited</span><div style="display:flex;gap:8px">${eng.deckUrl ? `<a href="${escH(eng.deckUrl)}" style="padding:7px 12px;border-radius:7px;border:1px solid #cbd5e1;color:#0f172a;text-decoration:none;font-size:13px">Open Slide Deck</a>` : ''}<button onclick="window.print()" style="padding:7px 14px;border-radius:7px;border:0;background:#4450BE;color:#fff;cursor:pointer;font-size:13px;font-weight:600">Download / Print PDF</button></div></div>${bodyLines}</body></html>`;
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(html);
        return true;
      }

      if (req.method === 'GET' && pathname === '/api/live/status') {
        return sendJson(res, 200, { ok: true, ...liveProvider.getStatus() });
      }

      if (req.method === 'POST' && pathname === '/api/live/session') {
        const body = await readJsonBody(req, 262144);
        const minted = await liveProvider.mintSession({
          role: body.role || 'consultant_cpo',
          lane: body.lane || 'full_prd_design',
          artifactId: body.artifactId || null,
          caseId: body.caseId || null,
          goal: body.goal || '',
          provider: body.provider || null,
          roundtable: Boolean(body.roundtable),
          voice: body.voice || null,
        });
        return sendJson(res, 200, minted);
      }

      if (req.method === 'POST' && pathname === '/api/live/webrtc-offer') {
        const body = await readJsonBody(req, 524288);
        const out = await liveProvider.proxyWebRtcOffer(body);
        return sendJson(res, out.ok ? 200 : (out.httpStatus || 502), out);
      }

      if (req.method === 'POST' && pathname === '/api/live/delegate') {
        const body = await readJsonBody(req, 524288);
        const out = await liveProvider.handleLiveDelegation(body || {});
        return sendJson(res, 200, out);
      }

      if (req.method === 'POST' && pathname === '/api/live/tool-call') {
        const body = await readJsonBody(req, 524288);
        const result = await liveProvider.executeToolCall({ name: body.name, args: body.args || {}, sandbox: Boolean(body.sandbox) });
        return sendJson(res, 200, { ok: true, name: body.name, result });
      }

      // 6. Phase 3B: Loop B Autonomous Playwright Video/Media UX QA & Docs
      if (req.method === 'POST' && pathname === '/api/qa/evaluate') {
        const body = await readJsonBody(req, 262144);
        if (!body.targetUrl) return sendJson(res, 400, { error: 'targetUrl is required.' });
        const out = await runLoopBProductQa({
          config,
          repoDir: effectiveRepoDir,
          artifactsDir: effectiveArtifactsDir,
          mcpPlane,
          targetUrl: body.targetUrl,
          projectId: body.projectId || null,
          storyId: body.storyId || null,
          prdArtifactId: body.prdArtifactId || null,
          generateReleaseDocs: body.generateReleaseDocs !== false,
        });
        return sendJson(res, 200, out);
      }

      const qaMediaMatch = pathname.match(/^\/api\/qa\/media\/([A-Za-z0-9._-]+)$/);
      if (req.method === 'GET' && qaMediaMatch) {
        const base = resolve(effectiveArtifactsDir, 'qa');
        const full = resolve(base, qaMediaMatch[1]);
        if (!full.startsWith(base) || !existsSync(full)) return sendJson(res, 404, { error: 'QA media not found' });
        const ext = extname(full).toLowerCase();
        res.writeHead(200, { 'Content-Type': MEDIA_MIME[ext] || 'application/octet-stream', 'Cache-Control': 'private, max-age=300' });
        res.end(readFileSync(full));
        return true;
      }

      // 7. Visual Bug & UX Captures (Agentation + Jam.dev core parity with CORS for Extension & /capture.js)
      if (pathname.startsWith('/api/captures') && req.method === 'OPTIONS') {
        res.writeHead(204, CAPTURE_CORS);
        res.end();
        return true;
      }

      if (req.method === 'GET' && pathname === '/api/captures') {
        const out = captureStore.listCaptures({
          status: url.searchParams.get('status') || 'all',
          intent: url.searchParams.get('intent') || 'all',
          projectId: url.searchParams.get('projectId') || null,
          batchId: url.searchParams.get('batchId') || null,
          urlContains: url.searchParams.get('url') || null,
          limit: Number(url.searchParams.get('limit') || 100),
        });
        return sendJson(res, 200, out, CAPTURE_CORS);
      }

      if (req.method === 'POST' && pathname === '/api/captures/walkthrough/synthesize') {
        const body = await readJsonBody(req, 45 * 1024 * 1024);
        const rawKeyframes = Array.isArray(body?.keyframes) ? body.keyframes.slice(0, 80) : [];
        const keyframes = rawKeyframes.map((kf, idx) => {
          const item = { ...(kf || {}), id: kf?.id || `kf-${idx + 1}` };
          if (item.screenshotDataUrl && !item.screenshotUrl) {
            const stg = captureStore.stageMedia({ screenshotDataUrl: item.screenshotDataUrl });
            if (stg?.ok) {
              item.screenshotFile = stg.screenshotFile;
              item.screenshotUrl = stg.screenshotUrl;
              delete item.screenshotDataUrl;
            }
          }
          return item;
        });
        const report = await synthesizeWalkthroughReport({
          mode: body?.mode || body?.intent || 'auto',
          sourceProduct: body?.sourceProduct || '',
          url: body?.url || keyframes[0]?.url || '',
          transcript: body?.transcript || '',
          transcriptSegments: Array.isArray(body?.transcriptSegments) ? body.transcriptSegments : [],
          keyframes,
          byok: body?.byok || null,
          resolveMediaPath: (file) => captureStore.resolveMediaFile(file)?.full || null,
        });
        const firstShotFile = report.frames?.[0]?.screenshotFile || keyframes[0]?.screenshotFile || null;
        const firstShotUrl = report.frames?.[0]?.screenshotUrl || keyframes[0]?.screenshotUrl || null;
        const created = captureStore.createCapture({
          kind: 'walkthrough',
          intent: report.intent,
          sourceProduct: report.sourceProduct,
          projectId: body?.projectId || null,
          title: report.title,
          note: report.summary,
          severity: report.intent === 'reference' ? 'ux' : 'p1',
          url: body?.url || keyframes[0]?.url || '',
          viewport: keyframes[0]?.viewport || body?.viewport || null,
          userAgent: body?.userAgent || '',
          transcript: body?.transcript || (body?.transcriptSegments || []).map((s) => s.text).join(' '),
          transcriptSegments: body?.transcriptSegments || [],
          walkthroughReport: report,
        });
        if (created?.capture && firstShotFile) {
          const upd = captureStore.updateCapture(created.capture.id, {
            screenshotFile: firstShotFile,
            screenshotUrl: firstShotUrl,
            walkthroughReport: report,
          });
          if (upd?.capture) created.capture = upd.capture;
        }
        return sendJson(res, 201, {
          ok: true,
          capture: created.capture,
          docUrl: `/api/captures/${encodeURIComponent(created.capture.id)}/doc`,
        }, CAPTURE_CORS);
      }

      const capWalkPatchMatch = pathname.match(/^\/api\/captures\/([A-Za-z0-9._-]+)\/walkthrough$/);
      if ((req.method === 'PATCH' || req.method === 'POST') && capWalkPatchMatch) {
        const body = await readJsonBody(req, 4 * 1024 * 1024);
        const out = captureStore.updateCapture(capWalkPatchMatch[1], {
          title: body?.title,
          note: body?.summary ?? body?.note,
          intent: body?.intent,
          sourceProduct: body?.sourceProduct,
          walkthroughReport: body?.walkthroughReport || body,
        });
        return sendJson(res, out.ok ? 200 : 404, out, CAPTURE_CORS);
      }

      const capResynMatch = pathname.match(/^\/api\/captures\/([A-Za-z0-9._-]+)\/resynthesize$/);
      if (req.method === 'POST' && capResynMatch) {
        const body = await readJsonBody(req, 262144).catch(() => ({}));
        const existing = captureStore.getCapture(capResynMatch[1]);
        if (!existing) return sendJson(res, 404, { ok: false, error: 'Capture not found' }, CAPTURE_CORS);
        const prevFrames = Array.isArray(existing.walkthroughReport?.frames) ? existing.walkthroughReport.frames : [];
        const keyframes = prevFrames
          .filter((f) => f && f.screenshotFile)
          .map((f, idx) => ({
            id: f.keyframeId || `kf-${idx + 1}`,
            tOffsetMs: Number(f.tOffsetMs || 0),
            url: f.url || existing.url || '',
            pathname: f.pathname || '',
            reason: 'frame',
            viewport: f.viewport || existing.viewport || { width: 1440, height: 900 },
            target: f.target || null,
            consoleErrors: f.consoleErrors || [],
            failedRequests: f.failedRequests || [],
            screenshotFile: f.screenshotFile,
            screenshotUrl: f.screenshotUrl,
          }));
        const report = await synthesizeWalkthroughReport({
          mode: body?.mode || existing.intent || 'auto',
          sourceProduct: existing.sourceProduct || '',
          url: existing.url || '',
          transcript: existing.transcript || '',
          transcriptSegments: existing.transcriptSegments || [],
          keyframes,
          byok: body?.byok || null,
          resolveMediaPath: (file) => captureStore.resolveMediaFile(file)?.full || null,
        });
        const upd = captureStore.updateCapture(existing.id, {
          title: report.title,
          note: report.summary,
          intent: report.intent,
          sourceProduct: report.sourceProduct,
          walkthroughReport: report,
        });
        return sendJson(res, 200, { ok: true, capture: upd.capture || existing }, CAPTURE_CORS);
      }

      const capDocMatch = pathname.match(/^\/api\/captures\/([A-Za-z0-9._-]+)\/doc$/);
      if (req.method === 'GET' && capDocMatch) {
        const c = captureStore.getCapture(capDocMatch[1]);
        if (!c) return sendJson(res, 404, { error: 'Capture not found' }, CAPTURE_CORS);
        const html = c.walkthroughReport
          ? renderWalkthroughDocArtboard(c, { embed: url.searchParams.get('embed') === '1', autoPrint: url.searchParams.get('print') === '1' })
          : renderDocArtboardHtml({
            id: c.id,
            title: c.title || c.id,
            subtitle: c.url || '',
            kind: c.intent === 'reference' ? 'competitor_dossier' : 'advisory',
            badge: c.intent === 'reference' ? 'REFERENCE CAPTURE' : 'BUG CAPTURE',
            markdown: formatCaptureMarkdown(c),
          }, { embed: url.searchParams.get('embed') === '1', autoPrint: url.searchParams.get('print') === '1' });
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...CAPTURE_CORS });
        res.end(html);
        return true;
      }

      const capDispatchMatch = pathname.match(/^\/api\/captures\/([A-Za-z0-9._-]+)\/dispatch-agent$/);
      if (req.method === 'POST' && capDispatchMatch) {
        const body = await readJsonBody(req, 262144);
        const c = captureStore.getCapture(capDispatchMatch[1]);
        if (!c) return sendJson(res, 404, { ok: false, error: 'Capture not found' }, CAPTURE_CORS);
        const target = body?.target === 'planning' ? 'planning' : 'cxo';
        const briefMd = c.walkthroughReport
          ? formatWalkthroughForAgent(c, { target })
          : formatCaptureMarkdown(c);
        if (target === 'planning') {
          const art = mcpPlane.callTool('wl_artifact_upsert', {
            kind: c.intent === 'reference' ? 'competitor_dossier' : 'product_qa_report',
            title: c.title || `Walkthrough ${c.id}`,
            summary: c.note || '',
            markdown: briefMd,
            projectId: body?.projectId || c.projectId || undefined,
            author: 'wrkl-walkthrough',
          });
          return sendJson(res, 200, { ok: true, target: 'planning', artifact: art?.artifact || art }, CAPTURE_CORS);
        }
        const mail = mcpPlane.callTool('wl_mail_send', {
          from: 'owner-walkthrough',
          to: body?.to || 'antigravity',
          body: `${briefMd}\n\nStudio Docs Artboard: /api/captures/${c.id}/doc`,
          urgent: c.intent !== 'reference',
        });
        return sendJson(res, 200, { ok: true, target: 'cxo', mail }, CAPTURE_CORS);
      }

      if (req.method === 'POST' && pathname === '/api/captures') {
        const body = await readJsonBody(req, 45 * 1024 * 1024);
        const out = captureStore.createCapture(body || {});
        return sendJson(res, 201, out, CAPTURE_CORS);
      }

      if (req.method === 'POST' && pathname === '/api/captures/media-stage') {
        const body = await readJsonBody(req, 45 * 1024 * 1024);
        const out = captureStore.stageMedia(body || {});
        return sendJson(res, out.ok ? 201 : 400, out, CAPTURE_CORS);
      }

      if (req.method === 'POST' && pathname === '/api/captures/send-batch') {
        const body = await readJsonBody(req, 262144);
        const out = captureStore.sendBatchToLead(body || {});
        return sendJson(res, out.ok ? 200 : 400, out, CAPTURE_CORS);
      }

      const capMediaMatch = pathname.match(/^\/api\/captures\/media\/([A-Za-z0-9._-]+)$/);
      if (req.method === 'GET' && capMediaMatch) {
        const file = captureStore.resolveMediaFile(capMediaMatch[1]);
        if (!file) return sendJson(res, 404, { error: 'Capture media not found' }, CAPTURE_CORS);
        const mime = MEDIA_MIME[file.ext] || 'application/octet-stream';
        const stat = statSync(file.full);
        const range = req.headers.range;
        if (range && /^bytes=\d*-\d*$/.test(range)) {
          const [sStr, eStr] = range.replace(/^bytes=/, '').split('-');
          const start = sStr ? parseInt(sStr, 10) : 0;
          const end = eStr ? Math.min(parseInt(eStr, 10), stat.size - 1) : stat.size - 1;
          if (start >= stat.size || start > end) {
            res.writeHead(416, { 'Content-Range': `bytes */${stat.size}`, ...CAPTURE_CORS });
            res.end();
            return true;
          }
          res.writeHead(206, {
            'Content-Type': mime,
            'Content-Range': `bytes ${start}-${end}/${stat.size}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': (end - start) + 1,
            'Cache-Control': 'private, max-age=300',
            ...CAPTURE_CORS,
          });
          createReadStream(file.full, { start, end }).pipe(res);
          return true;
        }
        res.writeHead(200, {
          'Content-Type': mime,
          'Content-Length': stat.size,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'private, max-age=300',
          ...CAPTURE_CORS,
        });
        createReadStream(file.full).pipe(res);
        return true;
      }

      const capSubMatch = pathname.match(/^\/api\/captures\/(CAP-[A-Za-z0-9]+)\/(comments|replay|har|markdown)$/);
      if (capSubMatch) {
        const [, cid, sub] = capSubMatch;
        if (sub === 'comments' && req.method === 'POST') {
          const body = await readJsonBody(req, 65536);
          const out = captureStore.addComment(cid, body || {});
          return sendJson(res, out.ok ? 201 : 400, out, CAPTURE_CORS);
        }
        if (sub === 'replay' && req.method === 'GET') {
          const replay = captureStore.getReplayData(cid);
          return sendJson(res, replay ? 200 : 404, replay ? { ok: true, ...replay } : { ok: false, error: 'No replay data for this capture' }, CAPTURE_CORS);
        }
        if (sub === 'har' && req.method === 'GET') {
          const har = captureStore.buildHar(cid);
          if (!har) return sendJson(res, 404, { ok: false, error: 'Capture not found' }, CAPTURE_CORS);
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': `attachment; filename="${cid}.har"`,
            ...CAPTURE_CORS,
          });
          res.end(JSON.stringify(har, null, 2));
          return true;
        }
        if (sub === 'markdown' && req.method === 'GET') {
          const md = captureStore.getMarkdown(cid);
          if (!md) return sendJson(res, 404, { ok: false, error: 'Capture not found' }, CAPTURE_CORS);
          res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8', ...CAPTURE_CORS });
          res.end(md);
          return true;
        }
      }

      const capIdMatch = pathname.match(/^\/api\/captures\/(CAP-[A-Za-z0-9]+)$/);
      if (capIdMatch) {
        const cid = capIdMatch[1];
        if (req.method === 'GET') {
          const item = captureStore.getCapture(cid);
          return sendJson(res, item ? 200 : 404, item ? { ok: true, capture: item } : { ok: false, error: 'Not found' }, CAPTURE_CORS);
        }
        if (req.method === 'PATCH') {
          const body = await readJsonBody(req, 262144);
          const out = captureStore.updateCapture(cid, body || {});
          return sendJson(res, out.ok ? 200 : 404, out, CAPTURE_CORS);
        }
        if (req.method === 'DELETE') {
          const out = captureStore.deleteCapture(cid);
          return sendJson(res, out.ok ? 200 : 404, out, CAPTURE_CORS);
        }
      }

      // ─── Linear-Grade To-Dos, Triage, Notes & Project Health Pulses ───
      if (pathname.startsWith('/api/todos') || pathname.startsWith('/api/project-pulses')) {
        if (req.method === 'OPTIONS') {
          res.writeHead(204, CAPTURE_CORS);
          res.end();
          return true;
        }
      }

      if (req.method === 'GET' && pathname === '/api/todos') {
        const out = todoStore.listTodos({
          bucket: url.searchParams.get('bucket') || 'all',
          status: url.searchParams.get('status') || 'open',
          projectId: url.searchParams.get('projectId') || 'all',
          customer: url.searchParams.get('customer') || '',
          query: url.searchParams.get('q') || '',
          includeSnoozed: url.searchParams.get('includeSnoozed') === '1',
          limit: Number(url.searchParams.get('limit') || 200),
          forAgent: false,
        });
        return sendJson(res, 200, out, CAPTURE_CORS);
      }

      if (req.method === 'POST' && pathname === '/api/todos') {
        const body = await readJsonBody(req, 512 * 1024);
        const out = todoStore.createTodo(body || {}, { forAgent: false });
        return sendJson(res, out.ok ? 201 : 400, out, CAPTURE_CORS);
      }

      const todoActionMatch = pathname.match(/^\/api\/todos\/(TD-[A-Za-z0-9]+)\/(complete|snooze|promote|doc)$/);
      if (todoActionMatch) {
        const [, tid, action] = todoActionMatch;
        if (action === 'doc' && req.method === 'GET') {
          const item = todoStore.getTodo(tid, { forAgent: false });
          if (!item) return sendJson(res, 404, { ok: false, error: 'Todo not found' }, CAPTURE_CORS);
          const html = renderDocArtboardHtml({
            id: item.id,
            title: item.title,
            subtitle: item.customer ? `Customer / Pilot: ${item.customer}` : (item.projectId && item.projectId !== 'all' ? `Project: ${item.projectId}` : 'Workloom Studio Note'),
            kind: item.isNote ? 'note' : 'prd',
            badge: item.bucket === 'personal' ? 'PERSONAL NOTE' : item.bucket === 'now' ? 'ACTIVE TO-DO' : item.bucket === 'later' ? 'LONG-LIVED NOTE' : 'TRIAGE NOTE',
            scope: item.projectId && item.projectId !== 'all' ? item.projectId : 'GLOBAL',
            author: item.sourceAgent || 'Founder',
            updatedAt: String(item.updatedAt || item.createdAt || '').slice(0, 10),
            markdown: formatTodoMarkdown(item),
          }, {
            embed: url.searchParams.get('embed') === '1',
            pdfPreview: url.searchParams.get('pdf') === '1',
            autoPrint: url.searchParams.get('print') === '1',
          });
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...CAPTURE_CORS });
          res.end(html);
          return true;
        }
        if (action === 'complete' && req.method === 'POST') {
          const body = await readJsonBody(req, 65536).catch(() => ({}));
          const out = todoStore.completeTodo(tid, body || {}, { forAgent: false });
          return sendJson(res, out.ok ? 200 : 404, out, CAPTURE_CORS);
        }
        if (action === 'snooze' && req.method === 'POST') {
          const body = await readJsonBody(req, 65536).catch(() => ({}));
          const out = todoStore.snoozeTodo(tid, body || {}, { forAgent: false });
          return sendJson(res, out.ok ? 200 : 400, out, CAPTURE_CORS);
        }
        if (action === 'promote' && req.method === 'POST') {
          const body = await readJsonBody(req, 65536).catch(() => ({}));
          const out = todoStore.promoteTodo(tid, body || {}, { forAgent: false });
          return sendJson(res, out.ok ? 200 : 400, out, CAPTURE_CORS);
        }
      }

      const todoIdMatch = pathname.match(/^\/api\/todos\/(TD-[A-Za-z0-9]+)$/);
      if (todoIdMatch) {
        const tid = todoIdMatch[1];
        if (req.method === 'GET') {
          const item = todoStore.getTodo(tid, { forAgent: false });
          return sendJson(res, item ? 200 : 404, item ? { ok: true, todo: item } : { ok: false, error: 'Not found' }, CAPTURE_CORS);
        }
        if (req.method === 'PATCH') {
          const body = await readJsonBody(req, 512 * 1024);
          const out = todoStore.updateTodo(tid, body || {}, { forAgent: false });
          return sendJson(res, out.ok ? 200 : 404, out, CAPTURE_CORS);
        }
        if (req.method === 'DELETE') {
          const out = todoStore.deleteTodo(tid);
          return sendJson(res, out.ok ? 200 : 404, out, CAPTURE_CORS);
        }
      }

      if (req.method === 'GET' && pathname === '/api/project-pulses') {
        const pid = url.searchParams.get('projectId') || null;
        return sendJson(res, 200, todoStore.listProjectPulses({ projectId: pid }), CAPTURE_CORS);
      }

      if (req.method === 'POST' && pathname === '/api/project-pulses') {
        const body = await readJsonBody(req, 131072);
        const out = todoStore.setProjectPulse(body || {});
        return sendJson(res, out.ok ? 200 : 400, out, CAPTURE_CORS);
      }

      // ─── Visual PoW Before/After Gallery (all tasks with beforeAfter media) ───
      if (req.method === 'GET' && pathname === '/api/pow-gallery') {
        const pid = url.searchParams.get('projectId');
        const state = mcpPlane.load();
        const items = (state.tasks || [])
          .filter((t) => t.pow?.beforeAfter && (!pid || pid === 'all' || (t.projectId || 'default') === pid))
          .map((t) => {
            const ba = t.pow.beforeAfter || {};
            const normUrl = (u, kind) => {
              if (!u) return null;
              if (u.startsWith('/api/pow-media/') || u.startsWith('http') || u.startsWith('data:')) return u;
              return `/api/pow-media/${encodeURIComponent(t.id)}/${kind}.png`;
            };
            return {
              taskId: t.id,
              storyId: t.storyId || null,
              projectId: t.projectId || 'default',
              wave: t.wave ?? null,
              title: t.title,
              status: t.status,
              mergeStatus: t.mergeStatus || null,
              owner: t.pow?.author || t.owner || '',
              commitSha: t.pow?.commitSha || null,
              route: ba.route || '',
              beforeNote: ba.beforeNote || '',
              afterNote: ba.afterNote || '',
              beforeUrl: normUrl(ba.beforeUrl || ba.beforePath, 'before'),
              afterUrl: normUrl(ba.afterUrl || ba.afterPath, 'after'),
              updatedAt: t.mergedAt || t.updatedAt || null,
            };
          })
          .sort((a, b) => Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0))
          .slice(0, 60);
        return sendJson(res, 200, { ok: true, items }, CAPTURE_CORS);
      }

      // ─── Embedded Terminal REST Helpers ───
      if (req.method === 'GET' && pathname === '/api/terminal/sessions') {
        return sendJson(res, 200, listTerminalSessions(), CAPTURE_CORS);
      }
      if (req.method === 'POST' && pathname === '/api/terminal/send') {
        const body = await readJsonBody(req, 65536);
        const out = sendKeysToTmux(body || {});
        return sendJson(res, out.ok ? 200 : 400, out, CAPTURE_CORS);
      }

      // ─── System Telemetry, Watchdog, Project-to-Key Mapping, Harness Config & Extension Hub ───
      const vkeyPort = Number(process.env.WRKL_VKEY_PORT || 4311);
      const studioDataDir = dirname(mcpPlane.dataDir || join(process.env.HOME || '/tmp', '.wl', 'studio', 'mcp'));
      const getLocalVkeyProxy = () => (mcpPlane._localVkeyProxy || (mcpPlane._localVkeyProxy = createVirtualKeyProxy({ dataDir: studioDataDir })));
      const projectVkeysFile = join(studioDataDir, 'project-vkeys.json');
      const harnessCfgFile = join(studioDataDir, 'harness-config.json');
      const extStatusRef = mcpPlane._extStatus || (mcpPlane._extStatus = { connectedAt: null, browser: null, version: null });

      const readProjectVkeys = () => {
        try {
          if (existsSync(projectVkeysFile)) return JSON.parse(readFileSync(projectVkeysFile, 'utf8')) || {};
        } catch {}
        return {};
      };
      const writeProjectVkeys = (map) => {
        mkdirSync(studioDataDir, { recursive: true });
        const tmp = `${projectVkeysFile}.tmp`;
        writeFileSync(tmp, JSON.stringify(map, null, 2) + '\n', 'utf8');
        renameSync(tmp, projectVkeysFile);
      };

      const readHarnessConfig = () => {
        const defaults = {
          version: '1.0',
          modules: {
            deepAudits: true,
            artboards: true,
            capturesQa: true,
            todosAndNotes: true,
            leadTerminal: true,
            visualPolishCritic: true,
            e2eGate: true,
          },
          refinery: {
            verifyCommand: config?.refinery?.verifyCommand || 'auto',
            e2eGateCommand: config?.hooks?.e2eGateCommand || '',
            requireWaveVisualPolish: true,
            maxReviewRounds: 2,
          },
          execution: {
            mode: existsSync('/mnt/wl-data') ? 'remote_vm' : 'local',
            remoteHost: '',
            remoteStudioUrl: process.env.WRKL_STUDIO_PUBLIC_URL || '',
            maxConcurrentAgents: 6,
            fleetMode: mcpPlane.load().fleet?.mode || 'focus',
            perProjectReviewLead: true,
          },
          integrations: {
            webhooks: { slackUrl: '', discordUrl: '', customUrl: '', events: ['wave_complete', 'soft_cap_hit', 'watchdog_alert'] },
          },
        };
        try {
          if (existsSync(harnessCfgFile)) {
            const saved = JSON.parse(readFileSync(harnessCfgFile, 'utf8'));
            return {
              ...defaults,
              ...saved,
              modules: { ...defaults.modules, ...(saved.modules || {}) },
              refinery: { ...defaults.refinery, ...(saved.refinery || {}) },
              execution: { ...defaults.execution, ...(saved.execution || {}) },
              integrations: {
                ...defaults.integrations,
                ...(saved.integrations || {}),
                webhooks: { ...defaults.integrations.webhooks, ...(saved.integrations?.webhooks || {}) },
              },
            };
          }
        } catch {}
        return defaults;
      };

      if (req.method === 'GET' && pathname === '/api/config') {
        return sendJson(res, 200, { ok: true, config: readHarnessConfig() }, CAPTURE_CORS);
      }
      if ((req.method === 'PATCH' || req.method === 'POST') && pathname === '/api/config') {
        const body = await readJsonBody(req, 65536);
        const cur = readHarnessConfig();
        const merged = {
          ...cur,
          ...(body || {}),
          modules: { ...cur.modules, ...(body?.modules || {}) },
          refinery: { ...cur.refinery, ...(body?.refinery || {}) },
          execution: { ...cur.execution, ...(body?.execution || {}) },
          integrations: {
            ...cur.integrations,
            ...(body?.integrations || {}),
            webhooks: { ...cur.integrations.webhooks, ...(body?.integrations?.webhooks || {}) },
          },
          updatedAt: new Date().toISOString(),
        };
        mkdirSync(studioDataDir, { recursive: true });
        const tmp = `${harnessCfgFile}.tmp`;
        writeFileSync(tmp, JSON.stringify(merged, null, 2) + '\n', 'utf8');
        renameSync(tmp, harnessCfgFile);
        // Sync fleetMode / maxConcurrentAgents into control-plane if present
        try {
          if (body?.execution?.fleetMode || body?.execution?.maxConcurrentAgents) {
            mcpPlane.callTool('wl_fleet_mode', {
              action: 'set',
              ...(body.execution.fleetMode ? { mode: body.execution.fleetMode } : {}),
              ...(body.execution.maxConcurrentAgents ? { maxConcurrentWorkers: Number(body.execution.maxConcurrentAgents) } : {}),
              updatedBy: 'owner',
            });
          }
        } catch {}
        return sendJson(res, 200, { ok: true, config: merged }, CAPTURE_CORS);
      }

      if (req.method === 'GET' && pathname === '/api/system/project-vkeys') {
        const state = mcpPlane.load();
        return sendJson(res, 200, {
          ok: true,
          mapping: readProjectVkeys(),
          projects: (state.projects || []).map((p) => ({ id: p.id, name: p.name || p.id })),
        }, CAPTURE_CORS);
      }
      if (req.method === 'POST' && pathname === '/api/system/project-vkeys') {
        const body = await readJsonBody(req, 32768);
        const pid = String(body?.projectId || '').trim();
        const keyName = String(body?.keyName || '').trim();
        if (!pid) return sendJson(res, 400, { ok: false, error: 'projectId is required' }, CAPTURE_CORS);
        const cur = readProjectVkeys();
        if (!keyName) delete cur[pid];
        else cur[pid] = keyName;
        writeProjectVkeys(cur);
        return sendJson(res, 200, { ok: true, mapping: cur }, CAPTURE_CORS);
      }

      // Extension heartbeat + 1-click downloadable zip (Chrome / Edge / Brave + Firefox manifest)
      if (req.method === 'POST' && pathname === '/api/extensions/ping') {
        const body = await readJsonBody(req, 8192).catch(() => ({}));
        extStatusRef.connectedAt = new Date().toISOString();
        extStatusRef.browser = String(body?.browser || 'Chrome').slice(0, 40);
        extStatusRef.version = String(body?.version || '1.0.0').slice(0, 24);
        return sendJson(res, 200, { ok: true, ...extStatusRef }, CAPTURE_CORS);
      }
      if (req.method === 'GET' && pathname === '/api/extensions/status') {
        const recent = extStatusRef.connectedAt && (Date.now() - Date.parse(extStatusRef.connectedAt)) < 24 * 3600_000;
        const caps = captureStore.listCaptures({});
        return sendJson(res, 200, {
          ok: true,
          connected: Boolean(recent || (caps.captures || []).length > 0),
          lastPingAt: extStatusRef.connectedAt || caps.captures?.[0]?.createdAt || null,
          browser: extStatusRef.browser || ((caps.captures || []).length ? 'Chrome / Browser' : null),
          downloadUrl: '/api/extensions/wrkl-capture.zip',
        }, CAPTURE_CORS);
      }
      if (req.method === 'GET' && pathname === '/api/extensions/wrkl-capture.zip') {
        const extCandidates = [
          resolve(dirname(new URL(import.meta.url).pathname), '../../wrkl-extension'),
          resolve(effectiveRepoDir, 'wrkl-extension'),
          join(process.env.HOME || '/tmp', 'wrkl-oss', 'wrkl-extension'),
          join(process.env.HOME || '/tmp', 'wl-tasks', 'studio', 'wrkl-extension'),
        ];
        const extDir = extCandidates.find((d) => existsSync(join(d, 'manifest.json')));
        if (!extDir) return sendJson(res, 404, { ok: false, error: 'wrkl-extension folder not found on host' }, CAPTURE_CORS);
        try {
          const pyZip = `import os,sys,zipfile,io\nd=sys.argv[1]\nbuf=io.BytesIO()\nwith zipfile.ZipFile(buf,'w',zipfile.ZIP_DEFLATED) as z:\n for r,_,fs in os.walk(d):\n  for f in fs:\n   p=os.path.join(r,f)\n   z.write(p,os.path.relpath(p,d))\nsys.stdout.buffer.write(buf.getvalue())`;
          const zipBuf = execFileSync('python3', ['-c', pyZip, extDir], { maxBuffer: 20 * 1024 * 1024, timeout: 10000 });
          res.writeHead(200, {
            'Content-Type': 'application/zip',
            'Content-Disposition': 'attachment; filename="wrkl-capture-extension-v1.zip"',
            'Content-Length': zipBuf.length,
            ...CAPTURE_CORS,
          });
          res.end(zipBuf);
          return true;
        } catch (err) {
          return sendJson(res, 500, { ok: false, error: err?.message || 'Failed to package extension zip' }, CAPTURE_CORS);
        }
      }

      if (req.method === 'GET' && pathname === '/api/system/telemetry') {
        let proxyTelemetry = null;
        try {
          const r = await fetch(`http://127.0.0.1:${vkeyPort}/api/virtual-keys/telemetry`, { signal: AbortSignal.timeout(1500) });
          if (r.ok) proxyTelemetry = await r.json();
        } catch {}
        if (!proxyTelemetry) {
          try { proxyTelemetry = getLocalVkeyProxy().getTelemetrySummary(); } catch { proxyTelemetry = { ok: true, keys: [], byModel: [], byWorker: [], softCapAlerts: [], totals: {} }; }
        }
        let disk = null;
        try {
          const targetMount = existsSync('/mnt/wl-data') ? '/mnt/wl-data' : '/';
          const df = execFileSync('df', ['-BG', targetMount], { encoding: 'utf8', timeout: 1500 }).trim().split(/\r?\n/).pop() || '';
          const parts = df.trim().split(/\s+/);
          if (parts.length >= 5) {
            disk = { mount: targetMount, totalGb: parseInt(parts[1], 10) || 0, usedGb: parseInt(parts[2], 10) || 0, freeGb: parseInt(parts[3], 10) || 0, usedPct: parseInt(parts[4], 10) || 0 };
          }
        } catch {}
        const totMemGb = Math.round((totalmem() / (1024 ** 3)) * 10) / 10;
        const freeMemGb = Math.round((freemem() / (1024 ** 3)) * 10) / 10;

        // Aggregate timing baselines (build / review / merge queue P50, P90, total hours)
        const stageStats = { build: { n: 0, p50Min: 0, p90Min: 0, totalHours: 0 }, review: { n: 0, p50Min: 0, p90Min: 0, totalHours: 0 }, refinery: { n: 0, p50Min: 0, p90Min: 0, totalHours: 0 } };
        try {
          const bFile = join(mcpPlane.dataDir, 'baselines.json');
          if (existsSync(bFile)) {
            const bJson = JSON.parse(readFileSync(bFile, 'utf8'));
            const stages = { build: [], review: [], refinery: [] };
            for (const [bk, bv] of Object.entries(bJson.buckets || {})) {
              const st = bk.split(':')[0];
              if (!stages[st]) continue;
              for (const s of bv.samples || []) {
                if (Number.isFinite(s.sec) && s.sec > 0 && s.sec < 14400) stages[st].push(s.sec);
              }
            }
            for (const st of Object.keys(stages)) {
              const arr = stages[st].sort((a, b) => a - b);
              const sum = arr.reduce((a, b) => a + b, 0);
              stageStats[st] = {
                n: arr.length,
                p50Min: arr.length ? Math.round((arr[Math.floor(arr.length * 0.5)] / 60) * 10) / 10 : 0,
                p90Min: arr.length ? Math.round((arr[Math.floor(arr.length * 0.9)] / 60) * 10) / 10 : 0,
                totalHours: Math.round((sum / 3600) * 10) / 10,
              };
            }
          }
        } catch {}

        // Delivery & Watchdog summary from control-plane + refinery-state
        const cpState = mcpPlane.load();
        const tasks = cpState.tasks || [];
        const todayStr = new Date().toISOString().slice(0, 10);
        const mergedAll = tasks.filter((t) => t.mergeStatus === 'merged');
        const mergedToday = mergedAll.filter((t) => String(t.mergedAt || t.updatedAt || '').startsWith(todayStr));
        const closedAll = tasks.filter((t) => t.status === 'closed');
        const rollbacks = (cpState.mail || []).filter((m) => m.type === 'MERGE_CONFLICT' || /rolled back|AFFECTED_GATE_FAIL/i.test(m.body || ''));
        const watchdogEvents = (cpState.mail || [])
          .filter((m) => ['DEACON_ALERT', 'MERGE_CONFLICT', 'INTEGRATION_FAIL', 'STALL_REAP', 'QUOTA_ALERT'].includes(m.type) || /deacon|watchdog|backoff|rate limit|429|stalled|rolled back/i.test(`${m.from || ''} ${m.subject || ''} ${m.body || ''}`))
          .slice(-25)
          .reverse()
          .map((m) => ({
            id: m.id,
            at: m.at,
            type: m.type || 'WATCHDOG',
            from: m.from,
            taskId: m.taskId || null,
            projectId: m.projectId || 'default',
            summary: String(m.subject || m.body || '').slice(0, 180),
          }));

        let agentsSnap = [];
        try {
          if (workerSupervisor?.snapshot) {
            agentsSnap = (workerSupervisor.snapshot().workers || []).map((w) => ({
              id: w.id,
              label: w.label,
              state: w.state,
              enabled: Boolean(w.enabled),
              runs: Number(w.runs || 0),
              subKey: w.subKey || '',
              startedAt: w.startedAt || null,
              lastRunAt: w.lastRunAt || null,
              lastExitCode: w.lastExitCode ?? null,
              lastLine: String(w.lastLine || '').slice(0, 120),
            }));
          }
        } catch {}

        const spentToday = Number(proxyTelemetry?.totals?.spentTodayUsd || 0);
        const spentTotal = Number(proxyTelemetry?.totals?.spentTotalUsd || 0);
        return sendJson(res, 200, {
          ok: true,
          host: {
            cpus: cpus().length,
            load1m: Math.round((loadavg()[0] || 0) * 100) / 100,
            totalMemGb: totMemGb,
            usedMemGb: Math.round((totMemGb - freeMemGb) * 10) / 10,
            freeMemGb,
            disk,
          },
          proxy: proxyTelemetry,
          projectVkeys: readProjectVkeys(),
          projects: (cpState.projects || []).map((p) => ({ id: p.id, name: p.name || p.id })),
          baselines: stageStats,
          delivery: {
            totalTasks: tasks.length,
            closedTasks: closedAll.length,
            mergedAll: mergedAll.length,
            mergedToday: mergedToday.length,
            acceptancePct: tasks.length ? Math.round((closedAll.length / tasks.length) * 100) : 100,
            rollbackCount: rollbacks.length,
            costPerMergedTodayUsd: mergedToday.length > 0 ? Math.round((spentToday / mergedToday.length) * 100) / 100 : null,
            avgCostPerTrackedTaskUsd: spentTotal > 0 && mergedAll.length > 0 ? Math.round((spentTotal / mergedAll.length) * 100) / 100 : null,
          },
          watchdog: {
            incidentCount: watchdogEvents.length,
            events: watchdogEvents,
          },
          agents: agentsSnap,
        }, CAPTURE_CORS);
      }

      if (req.method === 'POST' && pathname === '/api/virtual-keys') {
        const body = await readJsonBody(req, 65536);
        try {
          const r = await fetch(`http://127.0.0.1:${vkeyPort}/api/virtual-keys`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body || {}),
            signal: AbortSignal.timeout(2500),
          });
          const data = await r.json().catch(() => ({}));
          return sendJson(res, r.status, data, CAPTURE_CORS);
        } catch {
          if (!body?.name) return sendJson(res, 400, { ok: false, error: 'name is required' }, CAPTURE_CORS);
          const created = getLocalVkeyProxy().ensureKey(body);
          return sendJson(res, 201, { ok: true, id: created.id, name: created.name, key: created.key, dailyBudgetUsd: created.dailyBudgetUsd, softBudgetUsd: created.softBudgetUsd }, CAPTURE_CORS);
        }
      }

      const vkPatchMatch = pathname.match(/^\/api\/virtual-keys\/([A-Za-z0-9._-]+)$/);
      if (req.method === 'PATCH' && vkPatchMatch) {
        const id = decodeURIComponent(vkPatchMatch[1]);
        const body = await readJsonBody(req, 65536);
        try {
          const r = await fetch(`http://127.0.0.1:${vkeyPort}/api/virtual-keys/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body || {}),
            signal: AbortSignal.timeout(2500),
          });
          const data = await r.json().catch(() => ({}));
          return sendJson(res, r.status, data, CAPTURE_CORS);
        } catch {
          const out = getLocalVkeyProxy().updateKey(id, body || {});
          return sendJson(res, out.ok ? 200 : 404, out, CAPTURE_CORS);
        }
      }

      return false;
    },
  };
}
