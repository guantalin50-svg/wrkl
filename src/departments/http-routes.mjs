/**
 * Shared HTTP Route Handler for All Multi-Department Endpoints (80/20 Core).
 * Mounted cleanly by BOTH open-source `wrkl` Studio and internal Workloom Studio.
 */
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, resolve } from 'node:path';
import { readRepoContracts, resolveArtifactsDir } from './artifacts.mjs';
import { runCompetitorCapture } from './researcher.mjs';
import { createDesignProvider } from './design-provider.mjs';
import { createLiveProvider } from './live-provider.mjs';
import { runLoopBProductQa } from './product-qa.mjs';
import { buildOrgGraph, readOrgFile } from './org-graph.mjs';
import { getWebSearchStatus, webSearch, webBrowse } from './web-search.mjs';
import { createCpoRunner } from './cpo-runner.mjs';
import { createAiBrain } from './brain.mjs';
import { createMeetBridge } from './meet-bridge.mjs';
import { createConsultancyEngine } from './consultancy.mjs';

const MEDIA_MIME = {
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webm': 'video/webm',
  '.html': 'text/html; charset=utf-8',
};

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
  return true;
}

export function createDepartmentRoutes({ config, mcpPlane, workerSupervisor = null, repoDir, artifactsDir, skillsDirs = [] } = {}) {
  const effectiveArtifactsDir = artifactsDir || config?.artifactsDir || resolveArtifactsDir(mcpPlane);
  const effectiveRepoDir = repoDir || config?.repoDir || mcpPlane.repoDir || process.cwd();
  const designProvider = createDesignProvider({ config, repoDir: effectiveRepoDir, artifactsDir: effectiveArtifactsDir });
  const aiBrain = mcpPlane._aiBrain || (mcpPlane._aiBrain = createAiBrain({ dataDir: mcpPlane.dataDir, mcpPlane, repoDir: effectiveRepoDir }));
  try { aiBrain.syncFromWorkspace(); } catch {}
  const cpoRunner = mcpPlane._cpoRunner || (mcpPlane._cpoRunner = createCpoRunner({ mcpPlane, repoDir: effectiveRepoDir, artifactsDir: effectiveArtifactsDir }));
  const meetBridge = mcpPlane._meetBridge || (mcpPlane._meetBridge = createMeetBridge({ mcpPlane, dataDir: mcpPlane.dataDir, aiBrain, cpoRunner }));
  const consultancy = mcpPlane._consultancy || (mcpPlane._consultancy = createConsultancyEngine({ mcpPlane, dataDir: mcpPlane.dataDir, repoDir: effectiveRepoDir, aiBrain, cpoRunner }));
  const liveProvider = createLiveProvider({ config, repoDir: effectiveRepoDir, mcpPlane, aiBrain, webSearchFn: webSearch });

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

      // 1. Department Overview & Founding Contracts Status
      if (req.method === 'GET' && pathname === '/api/departments/status') {
        const state = mcpPlane.load();
        return sendJson(res, 200, {
          ok: true,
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
          let html = artifact.htmlPreview || '';
          if (!html && artifact.htmlPreviewPath && existsSync(artifact.htmlPreviewPath)) {
            html = readFileSync(artifact.htmlPreviewPath, 'utf8');
          }
          if (!html) return sendJson(res, 404, { error: 'No HTML artboard preview stored for this artifact.' });
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Security-Policy': "default-src 'self' 'unsafe-inline' data:; script-src 'self' 'unsafe-inline';",
          });
          res.end(html);
          return true;
        } catch (err) {
          return sendJson(res, 404, { error: err?.message || 'Artifact not found' });
        }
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
        return sendJson(res, 200, { ok: true, engagements: consultancy.listEngagements(pid) });
      }
      if (req.method === 'POST' && pathname === '/api/consultancy/engagements') {
        const body = await readJsonBody(req, 524288);
        const out = consultancy.startEngagement({
          problem: body.problem || body.goal || '',
          contextHint: body.contextHint || '',
          selectedPersonas: body.selectedPersonas || null,
          modelOverrides: body.modelOverrides || null,
          projectId: body.projectId || null,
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

      // 4. Dept 2: Google Stitch MCP / DesignProvider Artboard & Graphics SVG Studio
      if (req.method === 'GET' && pathname === '/api/design/status') {
        return sendJson(res, 200, { ok: true, ...designProvider.getStatus() });
      }

      if (req.method === 'POST' && pathname === '/api/design/artboard') {
        const body = await readJsonBody(req, 524288);
        const gen = await designProvider.generateArtboard({
          title: body.title || 'Untitled Screen Artboard',
          prompt: body.prompt || body.summary || '',
          summary: body.summary || body.prompt || '',
          sections: Array.isArray(body.sections) ? body.sections : [],
          providerOverride: body.provider || null,
          stitchProjectId: body.stitchProjectId || null,
        });
        const saved = mcpPlane.callTool('wl_artifact_upsert', {
          projectId: body.projectId,
          kind: 'design_pack',
          title: body.title || 'Design Pack Artboard',
          lane: body.lane || 'full_prd_design',
          parentArtifactId: body.parentArtifactId || undefined,
          summary: body.summary || `Generated via ${gen.provider} bound to DESIGN.md.`,
          body: `# Design Pack: ${body.title || 'Artboard'}\n\n- **Provider:** ${gen.provider}\n${gen.stitchFallbackReason ? `- **Stitch Note:** ${gen.stitchFallbackReason}\n` : ''}\n## Design Rationale & States\n${body.prompt || body.summary || 'Interactive HTML/CSS artboard preview bound to DESIGN.md.'}`,
          htmlPreview: gen.htmlPreview,
          author: body.author || 'design-lead',
          status: 'in_review',
          metadata: { provider: gen.provider, liveStitch: Boolean(gen.liveStitch) },
        });
        return sendJson(res, 200, { ok: true, generation: { provider: gen.provider, liveStitch: Boolean(gen.liveStitch), stitchFallbackReason: gen.stitchFallbackReason || null }, artifact: saved.artifact });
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

      // 5. Phase 3A: Unified LiveProvider (Loop A: GPT-1.2 Live default / Gemini Duplex switchable)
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

      return false;
    },
  };
}
