/**
 * Multi-Department Versioned Artifact Spine & MCP Toolset (Shared 80/20 Core).
 *
 * Powers the 4-department product organization:
 *  Dept 1: Product & Strategy   (competitor_dossier, opportunity_tree, prd)
 *  Dept 2: UI/UX & Graphics     (design_pack, asset_manifest)
 *  Dept 3: Engineering          (linked stories & tasks via wl_context_get)
 *  Dept 4: Product & UX QA/Docs (product_qa_report, release_docs)
 *
 * Safeguards baked in:
 *  - Human-selected lane routing: only the human chooses full_prd_design vs fast_track.
 *  - Max-2-cycle ping-pong guard on internal skeptic/design review loops before owner escalation.
 *  - Citation warning for competitor_dossier & prd (anti-echo-chamber grounding).
 *  - Durable file mirroring under artifactsDir/<kind>/<id>.md (+ .html for interactive artboards).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { normalizeArtboardDocument, renderArtboardCanvasHtml } from '../artboards/artboard-runtime.mjs';
import { BRAIN_TOOLS } from './brain.mjs';
import { CALL_TOOLS } from './meet-bridge.mjs';
import { CXO_TOOLS } from './cxo-tools.mjs';
import { CAPTURE_TOOLS, handleCaptureTool } from './captures.mjs';

export const ARTIFACT_KINDS = [
  'competitor_dossier',
  'opportunity_tree',
  'prd',
  'design_pack',
  'asset_manifest',
  'feasibility_report',
  'product_qa_report',
  'release_docs',
];

export const ARTIFACT_STATUSES = ['draft', 'in_review', 'approved', 'changes_requested', 'superseded'];

export const DEPARTMENT_TOOLS = [
  {
    name: 'wl_artifact_upsert',
    description: 'Create or update a versioned multi-department artifact (competitor_dossier, opportunity_tree, prd, design_pack, asset_manifest, product_qa_report, release_docs). Mirrors durable Markdown/HTML to disk.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Existing artifact ID to update (omit to create new).' },
        projectId: { type: 'string' },
        kind: { type: 'string', enum: ARTIFACT_KINDS },
        title: { type: 'string' },
        lane: { type: 'string', enum: ['full_prd_design', 'fast_track'], description: 'Human-selected lane routing.' },
        summary: { type: 'string' },
        body: { type: 'string', description: 'Full Markdown content (PRD, Dossier, OST, QA Report, etc.).' },
        htmlPreview: { type: 'string', description: 'Optional self-contained interactive HTML/CSS artboard preview.' },
        parentArtifactId: { type: 'string' },
        linkedStoryId: { type: 'string' },
        status: { type: 'string', enum: ARTIFACT_STATUSES },
        author: { type: 'string' },
        citations: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              source: { type: 'string' },
              url: { type: 'string' },
              note: { type: 'string' },
              screenshotPath: { type: 'string' },
            },
          },
        },
        media: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              kind: { type: 'string' },
              label: { type: 'string' },
              path: { type: 'string' },
              url: { type: 'string' },
            },
          },
        },
        thoughtTrail: {
          type: 'object',
          description: 'Visible agent thought process & decision trail (agent, model, searchQueries, optionsConsidered, rejectedReasons, skepticNotes, whyChosen).',
        },
        artboardDoc: {
          type: 'object',
          description: 'Structured wrkl Artboards v1 document ({ title, domain: ui_design|help_center|frontdesk|form|newsletter|landing_page, theme, screens: [{ id, title, viewport: desktop|tablet|mobile|email|widget, stateTag, format: react|html, code }] }) rendered live with React 18 + Tailwind + full Lucide Icons.',
        },
        metadata: { type: 'object' },
      },
      required: ['kind', 'title'],
    },
  },
  {
    name: 'wl_artifact_get',
    description: 'Fetch a single multi-department artifact by ID, including full body, citations, media, approval history, and HTML preview path.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
    },
  },
  {
    name: 'wl_artifact_list',
    description: 'List multi-department artifacts filtered by projectId, kind, status, or linkedStoryId.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        kind: { type: 'string', enum: ARTIFACT_KINDS },
        status: { type: 'string', enum: ARTIFACT_STATUSES },
        linkedStoryId: { type: 'string' },
      },
    },
  },
  {
    name: 'wl_artifact_approve',
    description: 'Approve or request changes on an upstream artifact (HITL owner sign-off or CPO Skeptic / Design review). Enforces max-2-cycle ping-pong guard.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        verdict: { type: 'string', enum: ['approve', 'request_changes'] },
        actor: { type: 'string', description: 'owner | cpo_skeptic | design_lead | cto' },
        notes: { type: 'string' },
        lane: { type: 'string', enum: ['full_prd_design', 'fast_track'] },
      },
      required: ['id', 'verdict'],
    },
  },
  {
    name: 'wl_department_dispatch',
    description: 'Queue or trigger a scoped autonomous department run (product, design, graphics, product_qa) with explicit budget cap and human-selected lane.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        department: { type: 'string', enum: ['product', 'design', 'graphics', 'product_qa'] },
        action: { type: 'string', description: 'research | draft_prd | critique_prd | build_artboards | generate_assets | video_qa | release_docs' },
        lane: { type: 'string', enum: ['full_prd_design', 'fast_track'] },
        prompt: { type: 'string' },
        artifactId: { type: 'string' },
        targetUrls: { type: 'array', items: { type: 'string' } },
        budgetCapUsd: { type: 'number' },
        requestedBy: { type: 'string' },
      },
      required: ['department', 'action', 'prompt'],
    },
  },
  {
    name: 'wl_live_session_start',
    description: 'Create a pre-scoped Loop A Live Room session (WebRTC voice + screen share + DataChannel MCP tool calling) using the configured LiveProvider (default: openai-realtime GPT-1.2 Live; switchable to gemini-live Duplex).',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        role: { type: 'string', enum: ['product_manager', 'ui_ux_designer', 'product_qa'] },
        lane: { type: 'string', enum: ['full_prd_design', 'fast_track'] },
        artifactId: { type: 'string' },
        provider: { type: 'string', enum: ['openai-realtime', 'gemini-live', 'custom'] },
        goal: { type: 'string' },
      },
    },
  },
  {
    name: 'wl_qa_video_evaluate',
    description: 'Queue or run Loop B autonomous Playwright video/keyframe UX QA against a target URL + linked PRD + DESIGN.md (Nielsen 10 + Customer-First heuristics + optional Release Docs).',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        targetUrl: { type: 'string' },
        storyId: { type: 'string' },
        prdArtifactId: { type: 'string' },
        designArtifactId: { type: 'string' },
        journeySteps: { type: 'array', items: { type: 'string' } },
        generateReleaseDocs: { type: 'boolean' },
      },
      required: ['targetUrl'],
    },
  },
  {
    name: 'wl_web_search',
    description: 'Search the live web using the configured search provider (Searlo, Serper, Tavily, Exa, or Brave). Returns ranked URLs, titles, and snippets.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        limit: { type: 'number' },
        provider: { type: 'string', enum: ['searlo', 'serper', 'tavily', 'exa', 'brave'] },
      },
      required: ['query'],
    },
  },
  {
    name: 'wl_web_browse',
    description: 'Open a public URL with Playwright headless Chromium (or HTTP fallback), extracting clean text/headings and capturing a real PNG screenshot.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        screenshot: { type: 'boolean' },
      },
      required: ['url'],
    },
  },
  ...BRAIN_TOOLS,
  ...CALL_TOOLS,
  ...CXO_TOOLS,
  ...CAPTURE_TOOLS,
];

function kindPrefix(kind) {
  switch (kind) {
    case 'competitor_dossier': return 'RES';
    case 'opportunity_tree': return 'OST';
    case 'prd': return 'PRD';
    case 'design_pack': return 'DES';
    case 'asset_manifest': return 'GFX';
    case 'feasibility_report': return 'FEAS';
    case 'product_qa_report': return 'UXQA';
    case 'release_docs': return 'DOCS';
    default: return 'ART';
  }
}

export function resolveArtifactsDir(plane) {
  return plane.artifactsDir || join(plane.dataDir, 'artifacts');
}

function mirrorArtifactToDisk(plane, art) {
  try {
    const base = resolveArtifactsDir(plane);
    const dir = join(base, art.kind);
    mkdirSync(dir, { recursive: true });
    const mdPath = join(dir, `${art.id}.md`);
    const frontmatter = [
      '---',
      `id: ${art.id}`,
      `kind: ${art.kind}`,
      `projectId: ${art.projectId}`,
      `title: ${JSON.stringify(art.title)}`,
      `lane: ${art.lane}`,
      `status: ${art.status}`,
      `version: ${art.version}`,
      `updatedAt: ${art.updatedAt}`,
      art.parentArtifactId ? `parentArtifactId: ${art.parentArtifactId}` : null,
      art.linkedStoryId ? `linkedStoryId: ${art.linkedStoryId}` : null,
      '---',
      '',
    ].filter(Boolean).join('\n');
    const citationsBlock = (art.citations || []).length
      ? '\n\n## Evidence & Citations\n' + art.citations.map((c, i) => `${i + 1}. **${c.source || 'Source'}**${c.url ? ` (${c.url})` : ''}${c.note ? ` — ${c.note}` : ''}`).join('\n')
      : '';
    writeFileSync(mdPath, `${frontmatter}${art.body || art.summary || ''}${citationsBlock}\n`, 'utf8');
    art.filePath = mdPath;

    if (art.artboardDoc && typeof art.artboardDoc === 'object') {
      const htmlDir = join(base, 'artboards');
      mkdirSync(htmlDir, { recursive: true });
      const docPath = join(htmlDir, `${art.id}-artboard.json`);
      writeFileSync(docPath, JSON.stringify(art.artboardDoc, null, 2) + '\n', 'utf8');
      art.artboardDocPath = docPath;
      art.artboardDocUrl = `/api/artifacts/${encodeURIComponent(art.id)}/artboard`;
      const rendered = renderArtboardCanvasHtml(art.artboardDoc);
      const htmlPath = join(htmlDir, `${art.id}.html`);
      writeFileSync(htmlPath, rendered, 'utf8');
      art.htmlPreviewPath = htmlPath;
      art.htmlPreviewUrl = `/api/artifacts/${encodeURIComponent(art.id)}/preview`;
    } else if (art.htmlPreview && typeof art.htmlPreview === 'string') {
      const htmlDir = join(base, 'artboards');
      mkdirSync(htmlDir, { recursive: true });
      const htmlPath = join(htmlDir, `${art.id}.html`);
      writeFileSync(htmlPath, art.htmlPreview, 'utf8');
      art.htmlPreviewPath = htmlPath;
      art.htmlPreviewUrl = `/api/artifacts/${encodeURIComponent(art.id)}/preview`;
    }
  } catch { /* non-fatal */ }
}

export function readRepoContracts(repoDir) {
  const out = {};
  if (!repoDir) return out;
  for (const [key, rel] of [
    ['productBible', 'PRODUCT_BIBLE.md'],
    ['designSystem', 'DESIGN.md'],
  ]) {
    const full = join(repoDir, rel);
    if (existsSync(full)) {
      try {
        const raw = readFileSync(full, 'utf8');
        out[key] = {
          path: rel,
          excerpt: raw.slice(0, 3500),
          truncated: raw.length > 3500,
        };
      } catch { /* ignore */ }
    }
  }
  return out;
}

export function getUpstreamContextForTask(state, task, repoDir) {
  const artifacts = Array.isArray(state.artifacts) ? state.artifacts : [];
  const pid = task?.projectId || state.fleet?.focusProjectId || 'default';
  const story = task?.storyId ? (state.stories || []).find((s) => s.id === task.storyId) : null;
  const linkedIds = new Set(story?.linkedArtifactIds || []);
  const linked = artifacts.filter((a) =>
    linkedIds.has(a.id)
    || (story && a.linkedStoryId === story.id)
    || ((a.projectId || 'default') === pid && a.status === 'approved' && ['prd', 'design_pack', 'asset_manifest'].includes(a.kind))
  ).slice(-6);

  return {
    lane: story?.lane || 'fast_track',
    contracts: readRepoContracts(repoDir),
    linkedArtifacts: linked.map((a) => ({
      id: a.id,
      kind: a.kind,
      title: a.title,
      status: a.status,
      version: a.version,
      summary: (a.summary || a.body || '').slice(0, 600),
      filePath: a.filePath || null,
      htmlPreviewUrl: a.htmlPreviewUrl || null,
    })),
  };
}

export function handleDepartmentTool(plane, state, name, args = {}) {
  state.artifacts = Array.isArray(state.artifacts) ? state.artifacts : [];
  state.departmentJobs = Array.isArray(state.departmentJobs) ? state.departmentJobs : [];
  state.liveSessions = Array.isArray(state.liveSessions) ? state.liveSessions : [];

  const defaultProj = args.projectId || state.fleet?.focusProjectId || (state.projects?.[0]?.id) || 'default';
  const now = new Date().toISOString();

  if (name.startsWith('wl_capture_')) {
    return handleCaptureTool(plane, name, args);
  }

  switch (name) {
    case 'wl_artifact_upsert': {
      const kind = String(args.kind || '').trim();
      if (!ARTIFACT_KINDS.includes(kind)) {
        throw new Error(`Invalid artifact kind '${kind}'. Allowed: ${ARTIFACT_KINDS.join(', ')}`);
      }
      if (!args.title || !String(args.title).trim()) {
        throw new Error('Artifact title is required.');
      }
      let art = args.id ? state.artifacts.find((a) => a.id === args.id) : null;
      const isNew = !art;
      if (isNew) {
        const id = args.id || `${kindPrefix(kind)}-${randomBytes(3).toString('hex')}`;
        art = {
          id,
          projectId: defaultProj,
          kind,
          title: String(args.title).trim(),
          lane: args.lane === 'fast_track' ? 'fast_track' : 'full_prd_design',
          summary: String(args.summary || '').trim(),
          body: String(args.body || ''),
          artboardDoc: args.artboardDoc && typeof args.artboardDoc === 'object' ? normalizeArtboardDocument({ title: args.title, ...args.artboardDoc }) : null,
          htmlPreview: typeof args.htmlPreview === 'string' ? args.htmlPreview : null,
          parentArtifactId: args.parentArtifactId || null,
          linkedStoryId: args.linkedStoryId || null,
          status: args.status && ARTIFACT_STATUSES.includes(args.status) ? args.status : 'draft',
          version: 1,
          author: args.author || 'owner',
          citations: Array.isArray(args.citations) ? args.citations : [],
          media: Array.isArray(args.media) ? args.media : [],
          thoughtTrail: args.thoughtTrail && typeof args.thoughtTrail === 'object' ? args.thoughtTrail : null,
          metadata: args.metadata && typeof args.metadata === 'object' ? args.metadata : {},
          reviewCycles: 0,
          approvals: [],
          createdAt: now,
          updatedAt: now,
        };
        state.artifacts.push(art);
      } else {
        art.title = String(args.title).trim();
        if (args.lane) art.lane = args.lane === 'fast_track' ? 'fast_track' : 'full_prd_design';
        if (args.summary !== undefined) art.summary = String(args.summary);
        if (args.body !== undefined) art.body = String(args.body);
        if (args.artboardDoc && typeof args.artboardDoc === 'object') {
          art.artboardDoc = normalizeArtboardDocument({ title: art.title, ...args.artboardDoc });
        }
        if (args.htmlPreview !== undefined) art.htmlPreview = args.htmlPreview;
        if (args.parentArtifactId !== undefined) art.parentArtifactId = args.parentArtifactId;
        if (args.linkedStoryId !== undefined) art.linkedStoryId = args.linkedStoryId;
        if (args.status && ARTIFACT_STATUSES.includes(args.status)) art.status = args.status;
        if (Array.isArray(args.citations)) art.citations = args.citations;
        if (Array.isArray(args.media)) art.media = args.media;
        if (args.thoughtTrail && typeof args.thoughtTrail === 'object') {
          art.thoughtTrail = { ...(art.thoughtTrail || {}), ...args.thoughtTrail };
        }
        if (args.metadata && typeof args.metadata === 'object') {
          art.metadata = { ...(art.metadata || {}), ...args.metadata };
        }
        art.version = Number(art.version || 1) + 1;
        art.updatedAt = now;
      }

      mirrorArtifactToDisk(plane, art);
      plane.save(state);

      const warnings = [];
      if (['competitor_dossier', 'prd'].includes(art.kind) && (art.citations || []).length === 0) {
        warnings.push('No external citations attached yet — run competitor/market capture or cite user evidence before owner sign-off to avoid echo-chamber drift.');
      }
      return {
        ok: true,
        created: isNew,
        artifact: { ...art, htmlPreview: art.htmlPreview ? `[${art.htmlPreview.length} chars HTML stored]` : null },
        warnings,
      };
    }

    case 'wl_artifact_get': {
      const art = state.artifacts.find((a) => a.id === args.id);
      if (!art) throw new Error(`Unknown artifact id: ${args.id}`);
      return { ok: true, artifact: art };
    }

    case 'wl_artifact_list': {
      let list = state.artifacts;
      if (args.projectId && args.projectId !== 'all') {
        list = list.filter((a) => (a.projectId || 'default') === args.projectId);
      }
      if (args.kind) list = list.filter((a) => a.kind === args.kind);
      if (args.status) list = list.filter((a) => a.status === args.status);
      if (args.linkedStoryId) list = list.filter((a) => a.linkedStoryId === args.linkedStoryId);
      return {
        ok: true,
        count: list.length,
        artifacts: list.slice(-100).reverse().map((a) => ({
          id: a.id,
          projectId: a.projectId,
          kind: a.kind,
          title: a.title,
          lane: a.lane,
          status: a.status,
          version: a.version,
          author: a.author,
          parentArtifactId: a.parentArtifactId,
          linkedStoryId: a.linkedStoryId,
          citationsCount: (a.citations || []).length,
          mediaCount: (a.media || []).length,
          hasHtmlPreview: Boolean(a.htmlPreview || a.htmlPreviewPath || a.artboardDoc),
          hasArtboardDoc: Boolean(a.artboardDoc || a.artboardDocPath),
          screenCount: (a.artboardDoc?.screens || []).length,
          htmlPreviewUrl: a.htmlPreviewUrl || null,
          filePath: a.filePath || null,
          reviewCycles: a.reviewCycles || 0,
          updatedAt: a.updatedAt,
          summary: (a.summary || a.body || '').slice(0, 260),
        })),
      };
    }

    case 'wl_artifact_approve': {
      const art = state.artifacts.find((a) => a.id === args.id);
      if (!art) throw new Error(`Unknown artifact id: ${args.id}`);
      const actor = String(args.actor || 'owner').trim();
      const verdict = args.verdict === 'approve' ? 'approve' : 'request_changes';
      const maxSkepticCycles = 2;

      art.approvals = Array.isArray(art.approvals) ? art.approvals : [];
      art.approvals.push({ actor, verdict, notes: String(args.notes || ''), at: now });
      if (args.lane) art.lane = args.lane === 'fast_track' ? 'fast_track' : 'full_prd_design';

      let escalatedToOwner = false;
      if (verdict === 'approve') {
        if (actor === 'owner' || actor === 'human') {
          art.status = 'approved';
          art.approvedBy = actor;
          art.approvedAt = now;
        } else {
          // Non-owner approval (e.g. cpo_skeptic) advances to in_review awaiting owner sign-off
          art.status = 'in_review';
        }
      } else {
        art.reviewCycles = Number(art.reviewCycles || 0) + 1;
        if (actor !== 'owner' && art.reviewCycles >= maxSkepticCycles) {
          // Ping-pong circuit breaker: stop agent loops after 2 internal rejections and escalate to human
          art.status = 'in_review';
          escalatedToOwner = true;
        } else {
          art.status = 'changes_requested';
        }
      }
      art.updatedAt = now;
      mirrorArtifactToDisk(plane, art);
      plane.save(state);

      return {
        ok: true,
        id: art.id,
        status: art.status,
        reviewCycles: art.reviewCycles,
        escalatedToOwner,
        nextStep: art.status === 'approved'
          ? (art.kind === 'prd' ? 'Ready for Dept 2 (UI/UX & Google Stitch Design Pack) or Fast-Track Engineering.' : 'Approved and locked for downstream consumption.')
          : (escalatedToOwner ? 'Max internal review cycles (2/2) reached — escalated to Owner for decision.' : 'Revise artifact and re-submit.'),
      };
    }

    case 'wl_department_dispatch': {
      const job = {
        id: `DJ-${randomBytes(3).toString('hex')}`,
        projectId: defaultProj,
        department: args.department,
        action: args.action,
        lane: args.lane === 'fast_track' ? 'fast_track' : 'full_prd_design',
        prompt: String(args.prompt || ''),
        artifactId: args.artifactId || null,
        targetUrls: Array.isArray(args.targetUrls) ? args.targetUrls : [],
        budgetCapUsd: Number(args.budgetCapUsd || 25),
        requestedBy: args.requestedBy || 'owner',
        status: 'queued',
        createdAt: now,
        updatedAt: now,
      };
      state.departmentJobs.push(job);
      if (state.departmentJobs.length > 200) state.departmentJobs = state.departmentJobs.slice(-200);
      plane.save(state);

      if (typeof plane.onDepartmentDispatch === 'function') {
        try {
          const hookRes = plane.onDepartmentDispatch(job);
          return { ok: true, job, dispatched: true, hook: hookRes || null };
        } catch (err) {
          return { ok: true, job, dispatched: false, hookError: err?.message || String(err) };
        }
      }
      return { ok: true, job, dispatched: false, note: 'Queued in wl-mcp; Studio or connected skill runner will execute it.' };
    }

    case 'wl_live_session_start': {
      const session = {
        id: `LIVE-${randomBytes(3).toString('hex')}`,
        projectId: defaultProj,
        role: args.role || 'product_manager',
        lane: args.lane === 'fast_track' ? 'fast_track' : 'full_prd_design',
        artifactId: args.artifactId || null,
        provider: args.provider || 'openai-realtime',
        goal: String(args.goal || ''),
        status: 'created',
        createdAt: now,
      };
      state.liveSessions.push(session);
      if (state.liveSessions.length > 50) state.liveSessions = state.liveSessions.slice(-50);
      plane.save(state);
      const studioPort = Number(process.env.WRKL_STUDIO_PORT || process.env.PORT || 4310);
      const roomUrl = `http://127.0.0.1:${studioPort}/#live?session=${encodeURIComponent(session.id)}&role=${encodeURIComponent(session.role)}&provider=${encodeURIComponent(session.provider)}${session.artifactId ? `&artifact=${encodeURIComponent(session.artifactId)}` : ''}`;
      return {
        ok: true,
        session,
        roomUrl,
        contractsLoaded: Object.keys(readRepoContracts(plane.repoDir)),
        note: 'Open roomUrl in your browser to start WebRTC voice + screen-share co-design with live wl-mcp tool calling.',
      };
    }

    case 'wl_qa_video_evaluate': {
      const job = {
        id: `QA-${randomBytes(3).toString('hex')}`,
        projectId: defaultProj,
        department: 'product_qa',
        action: 'video_qa',
        targetUrl: String(args.targetUrl),
        storyId: args.storyId || null,
        prdArtifactId: args.prdArtifactId || null,
        designArtifactId: args.designArtifactId || null,
        journeySteps: Array.isArray(args.journeySteps) ? args.journeySteps : [],
        generateReleaseDocs: args.generateReleaseDocs !== false,
        status: 'queued',
        createdAt: now,
        updatedAt: now,
      };
      state.departmentJobs.push(job);
      plane.save(state);
      if (typeof plane.onQaVideoEvaluate === 'function') {
        try {
          const hookRes = plane.onQaVideoEvaluate(job);
          return { ok: true, job, started: true, hook: hookRes || null };
        } catch (err) {
          return { ok: true, job, started: false, hookError: err?.message || String(err) };
        }
      }
      return { ok: true, job, started: false, note: 'Loop B Product QA job queued. Trigger via Studio /api/qa/evaluate or /wrkl-ux-qa skill.' };
    }

    default:
      return null;
  }
}
