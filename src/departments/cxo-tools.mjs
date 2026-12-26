/**
 * Terminal-First CXO Control Plane MCP Tools (80/20 Shared Core).
 *
 * Turns ANY MCP-connected terminal (Antigravity `agy`, Claude Code, Codex CLI, Cursor)
 * into your primary CXO Entry & Exit Point across 1-3 projects:
 *  - Drive the 7-persona MBB Consulting Firm privately (zero dev-team wake-up!)
 *  - Read formatted Board Memos, ask SteerCo follow-ups, get clickable Slide Deck URLs
 *  - Launch & reconcile the autonomous 4-pass CPO -> Design -> CTO Feasibility pipeline
 *  - Mint live Workloom Meet LiveKit rooms (Joint Roundtable CPO + CTO) pre-loaded with any CASE/PRD
 *  - Pull a 1-call cross-project Executive Digest & delegate overnight waves to persisted Project CTOs
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { createAiBrain } from './brain.mjs';
import { createMeetBridge } from './meet-bridge.mjs';
import { createCpoRunner } from './cpo-runner.mjs';
import { createConsultancyEngine } from './consultancy.mjs';

export const CXO_TOOLS = [
  {
    name: 'wl_projects_summary',
    description: 'CXO 1-call cross-project executive digest across all 1-3 active projects: tasks/waves, blockers, unread CEO inbox items, recent private MBB consulting cases, pending executive call requests, and 4-Layer AI Brain stats.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Optional project filter (omit for all projects).' },
      },
    },
  },
  {
    name: 'wl_consult_start',
    description: 'Launch a private 7-persona MBB Consulting Case (SCQA/MECE framing, live Searlo web research, read-only codebase diligence, Red-Team Bake, Executive Board Memo & Interactive Slide Deck). Strictly sandboxed — NEVER wakes up your dev team.',
    inputSchema: {
      type: 'object',
      properties: {
        problem: { type: 'string', description: 'Strategic, product, pricing, or architectural problem statement.' },
        contextHint: { type: 'string', description: 'Optional constraints, hypotheses, or goals.' },
        selectedPersonas: {
          type: 'array',
          items: { type: 'string', enum: ['managing_partner', 'market_associate', 'consultant_cpo', 'consultant_cto', 'economics_analyst', 'red_team_critic', 'deck_architect'] },
          description: 'Optional subset of consultants (defaults to all enabled personas).',
        },
        focusPaths: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional priority files or directories for Consultant CTO to inspect first (e.g. ["capabilities/mailbox/src/account.ts", "app-packages/channels"]).',
        },
        depth: {
          type: 'string',
          enum: ['quick', 'standard', 'deep', 'exhaustive'],
          description: 'Audit depth (code + web): quick (16 files, 3 web queries/2 pages), standard (28 files + Truth Map, 4 queries/4 pages), deep (48 files + 10 drill reads, 6+2 two-round web queries/6 pages), or exhaustive (Layer 0 full Repo Truth Map + 4 parallel multi-turn gpt-6.2-sol investigators reading 120-250+ files + Red-Team live repo fact-check + 8+4 two-round web queries/10 domain-diversified pages).',
        },
        projectId: { type: 'string' },
      },
      required: ['problem'],
    },
  },
  {
    name: 'wl_consult_list',
    description: 'List private MBB consulting cases with status, citation counts, audited repo file counts, and clickable Studio URLs.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: 'Max cases to return (default 10).' },
      },
    },
  },
  {
    name: 'wl_consult_get',
    description: 'Fetch a full MBB Consulting Case: SCQA framing, MECE branches, Executive Board Memo, Red-Team Bake critique, specialist workstreams, live web citations, audited repo files, SteerCo Q&A, and clickable Interactive Slide Deck URL.',
    inputSchema: {
      type: 'object',
      properties: {
        caseId: { type: 'string', description: 'Case ID (e.g. CASE-edde60).' },
        includeWorkstreams: { type: 'boolean', description: 'Include full individual specialist workstreams (default false to save tokens).' },
      },
      required: ['caseId'],
    },
  },
  {
    name: 'wl_consult_ask',
    description: 'Ask any consultant persona on an existing MBB Case a SteerCo follow-up question (grounded in the case Fact Base, Codebase Diligence & AI Brain).',
    inputSchema: {
      type: 'object',
      properties: {
        caseId: { type: 'string' },
        question: { type: 'string' },
        personaId: {
          type: 'string',
          enum: ['managing_partner', 'market_associate', 'consultant_cpo', 'consultant_cto', 'economics_analyst', 'red_team_critic'],
          description: 'Which advisor to ask (default: managing_partner).',
        },
      },
      required: ['caseId', 'question'],
    },
  },
  {
    name: 'wl_consult_promote',
    description: 'Explicitly promote a private MBB Consulting Case recommendation into Active Team workflows (ONLY call after CEO approval!).',
    inputSchema: {
      type: 'object',
      properties: {
        caseId: { type: 'string' },
        target: { type: 'string', enum: ['cpo_full_flow', 'fast_track_story', 'lock_decision'] },
        selectedOption: { type: 'string', description: 'Which strategic option the CEO approved (e.g. "Option A: Pragmatic 80/20").' },
      },
      required: ['caseId', 'target'],
    },
  },
  {
    name: 'wl_consult_rebake',
    description: 'Weave CEO clarifications, SteerCo Q&A points, or follow-up call feedback back through Managing Partner + Red-Team + Deck Architect to produce an updated v2+ Executive Board Memo & refreshed Slide Deck.',
    inputSchema: {
      type: 'object',
      properties: {
        caseId: { type: 'string' },
        clarifications: { type: 'string', description: 'CEO feedback, new constraints, or clarifications to bake into v2.' },
        followUpTranscript: { type: 'string' },
      },
      required: ['caseId', 'clarifications'],
    },
  },
  {
    name: 'wl_consult_approve',
    description: 'Formally approve a finalized Consulting Brief (status -> approved), recording the chosen option & CEO notes for clean handoff to CPO/CTO.',
    inputSchema: {
      type: 'object',
      properties: {
        caseId: { type: 'string' },
        selectedOption: { type: 'string' },
        notes: { type: 'string' },
      },
      required: ['caseId'],
    },
  },
  {
    name: 'wl_cpo_start',
    description: 'Launch the autonomous 4-pass CPO pipeline (Live Web Research -> CPO PRD -> Interactive UI Artboard -> Independent CTO Feasibility Gate).',
    inputSchema: {
      type: 'object',
      properties: {
        goal: { type: 'string', description: 'Product/feature goal.' },
        contextHint: { type: 'string' },
        projectId: { type: 'string' },
      },
      required: ['goal'],
    },
  },
  {
    name: 'wl_cpo_status',
    description: 'Check active or completed CPO pipeline runs, generated artifact IDs (RES/PRD/DES/FEAS), and clickable Artboard preview URLs.',
    inputSchema: {
      type: 'object',
      properties: {
        runId: { type: 'string', description: 'Optional specific CPO run ID (omit to list recent runs).' },
      },
    },
  },
  {
    name: 'wl_cpo_reconcile',
    description: 'Reconcile a CPO PRD with an independent CTO Feasibility Report and CEO guidance to produce a reconciled v2 PRD.',
    inputSchema: {
      type: 'object',
      properties: {
        prdId: { type: 'string' },
        feasibilityId: { type: 'string' },
        ceoNotes: { type: 'string' },
      },
      required: ['prdId', 'feasibilityId'],
    },
  },
  {
    name: 'wl_call_create',
    description: 'Spin up a live Workloom Meet LiveKit voice + screen-share call room (Joint Roundtable CPO+CTO, Consultant CPO/CTO, or Active Team CPO/CTO) pre-loaded with a goal/case and return the 1-click browser join URL.',
    inputSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['consult', 'team'], description: 'consult = Private Sandbox (team stays asleep); team = Active Executive Sync.' },
        roles: {
          type: 'array',
          items: { type: 'string', enum: ['consultant_cpo', 'consultant_cto', 'consultant_partner', 'cpo', 'cto'] },
          description: 'Participants on the call (2 roles = Joint Roundtable with Floor Control).',
        },
        goal: { type: 'string', description: 'Agenda or Case/PRD reference to discuss on the call.' },
      },
    },
  },
  {
    name: 'wl_docs_sync',
    description: 'Run automated Post-Wave Doc-Sync: regenerates code-derived reference docs (docs/costs/PRICE_SHEET.generated.md, docs/apps/CATALOG.generated.md via engineering/quality/docs-gen.mjs), exports active non-superseded decisions to docs/decisions/ACTIVE_DECISIONS.md, verifies handbook links & generated-doc freshness, and re-indexes the 4-Layer AI Brain.',
    inputSchema: {
      type: 'object',
      properties: {
        checkOnly: { type: 'boolean', description: 'If true, only check for drift without writing files.' },
      },
    },
  },
];

export const CXO_TOOL_NAMES = new Set(CXO_TOOLS.map((t) => t.name));

function getStudioBase() {
  return (process.env.WRKL_STUDIO_PUBLIC_URL || 'http://127.0.0.1:4310').replace(/\/+$/, '');
}

function ensureServices(plane) {
  const aiBrain = plane._aiBrain || (plane._aiBrain = createAiBrain({ dataDir: plane.dataDir, mcpPlane: plane, repoDir: plane.repoDir }));
  const cpoRunner = plane._cpoRunner || (plane._cpoRunner = createCpoRunner({ mcpPlane: plane, repoDir: plane.repoDir, artifactsDir: plane.artifactsDir }));
  const meetBridge = plane._meetBridge || (plane._meetBridge = createMeetBridge({ mcpPlane: plane, dataDir: plane.dataDir, aiBrain, cpoRunner }));
  const consultancy = plane._consultancy || (plane._consultancy = createConsultancyEngine({ mcpPlane: plane, dataDir: plane.dataDir, repoDir: plane.repoDir, aiBrain, cpoRunner }));
  return { aiBrain, cpoRunner, meetBridge, consultancy };
}

export async function handleCxoToolCall({ name, args = {}, plane }) {
  const { aiBrain, cpoRunner, meetBridge, consultancy } = ensureServices(plane);
  const base = getStudioBase();

  if (name === 'wl_projects_summary') {
    const state = plane.load();
    const filterPid = args.projectId && args.projectId !== 'all' ? args.projectId : null;
    const projects = (state.projects || []).filter((p) => !filterPid || p.id === filterPid);
    const projectRows = (projects.length ? projects : [{ id: 'default', name: 'Default Project' }]).map((p) => {
      const pTasks = (state.tasks || []).filter((t) => (t.projectId || 'default') === p.id);
      const pStories = (state.stories || []).filter((s) => (s.projectId || 'default') === p.id);
      return {
        id: p.id,
        name: p.name || p.id,
        ctoAgentId: p.ctoAgentId || 'antigravity',
        activeWave: state.fleet?.activeWaveByProject?.[p.id] || null,
        stories: pStories.length,
        tasks: {
          total: pTasks.length,
          open: pTasks.filter((t) => !['merged', 'closed', 'done'].includes(t.status)).length,
          inProgress: pTasks.filter((t) => ['claimed', 'in_progress', 'awaiting_review', 'handed_off'].includes(t.status)).length,
          blocked: pTasks.filter((t) => t.status === 'blocked' || t.mergeStatus === 'conflict').length,
          merged: pTasks.filter((t) => ['merged', 'closed', 'done'].includes(t.status)).length,
        },
      };
    });
    const ceoUnread = (state.mail || []).filter((m) => !m.acked && ['ceo', 'cxo', 'owner'].includes(String(m.to || '').toLowerCase())).slice(-10);
    const cases = consultancy.listEngagements().slice(0, 6).map((c) => ({
      id: c.id,
      title: c.title,
      status: c.status,
      citations: (c.citations || []).length,
      filesAudited: (c.codeFilesInspected || []).length,
      slides: (c.slides || []).length,
      promotedTo: c.promotedTo || null,
      deckUrl: c.deckUrl ? `${base}${c.deckUrl}` : null,
      pdfUrl: `${base}/api/consultancy/engagements/${encodeURIComponent(c.id)}/pdf`,
    }));
    const brainAudit = aiBrain.auditContradictions();
    return {
      ok: true,
      studioUrl: base,
      fleetMode: state.fleet?.mode || 'focus',
      focusProjectId: state.fleet?.focusProjectId || null,
      projects: projectRows,
      ceoInboxUnread: ceoUnread.map((m) => ({ id: m.id, from: m.from, projectId: m.projectId, subject: m.subject, at: m.at, excerpt: String(m.body || '').slice(0, 220) })),
      recentConsultingCases: cases,
      pendingCallRequests: meetBridge.listCallRequests().slice(0, 5),
      aiBrain: brainAudit.stats,
      brainWarnings: brainAudit.warnings || [],
    };
  }

  if (name === 'wl_consult_start') {
    const out = consultancy.startEngagement({
      problem: args.problem,
      contextHint: args.contextHint || '',
      selectedPersonas: args.selectedPersonas || null,
      focusPaths: args.focusPaths || [],
      depth: args.depth || 'standard',
      projectId: args.projectId || null,
    });
    return {
      ...out,
      studioUrl: `${base}/#live`,
      note: 'Private Consulting Case launched in strict read-only sandbox (dev team NOT notified). Poll with wl_consult_get or check your ceo inbox when complete.',
    };
  }

  if (name === 'wl_consult_list') {
    const lim = Math.max(1, Math.min(30, Number(args.limit) || 10));
    const list = consultancy.listEngagements().slice(0, lim).map((c) => ({
      id: c.id,
      title: c.title,
      status: c.status,
      currentStage: c.currentStage,
      citations: (c.citations || []).length,
      codeFilesInspected: (c.codeFilesInspected || []).length,
      slides: (c.slides || []).length,
      promotedTo: c.promotedTo || null,
      deckUrl: c.deckUrl ? `${base}${c.deckUrl}` : null,
      pdfUrl: `${base}/api/consultancy/engagements/${encodeURIComponent(c.id)}/pdf`,
      createdAt: c.createdAt,
    }));
    return { ok: true, count: list.length, cases: list, studioUrl: `${base}/#live` };
  }

  if (name === 'wl_consult_get') {
    const eng = consultancy.getEngagement(args.caseId);
    if (!eng) throw new Error(`Consulting case '${args.caseId}' not found.`);
    return {
      ok: true,
      case: {
        id: eng.id,
        title: eng.title,
        status: eng.status,
        currentStage: eng.currentStage,
        stages: eng.stages || [],
        framing: eng.framing || null,
        boardMemoModel: eng.boardMemoModel || null,
        boardMemoMarkdown: eng.boardMemoMarkdown || '',
        redTeamCritique: eng.redTeamCritique || null,
        citations: eng.citations || [],
        codeFilesInspected: eng.codeFilesInspected || [],
        slidesCount: (eng.slides || []).length,
        deckUrl: eng.deckUrl ? `${base}${eng.deckUrl}` : null,
        pdfUrl: `${base}/api/consultancy/engagements/${encodeURIComponent(eng.id)}/pdf`,
        studioCaseUrl: `${base}/#live`,
        followUps: eng.followUps || [],
        promotedTo: eng.promotedTo || null,
        ...(args.includeWorkstreams ? { workstreams: eng.workstreams || [] } : { workstreamSummaries: (eng.workstreams || []).map((w) => ({ id: w.id, name: w.name, modelUsed: w.modelUsed, chars: (w.content || '').length })) }),
      },
    };
  }

  if (name === 'wl_consult_ask') {
    return consultancy.askCaseFollowUp({
      id: args.caseId,
      question: args.question,
      personaId: args.personaId || 'managing_partner',
    });
  }

  if (name === 'wl_consult_promote') {
    const out = await consultancy.promoteEngagement({
      id: args.caseId,
      target: args.target || 'cpo_full_flow',
      selectedOption: args.selectedOption || '',
    });
    return {
      ...out,
      cpoRunId: out?.result?.run?.id || null,
      studioUrl: args.target === 'cpo_full_flow' ? `${base}/#departments` : `${base}/#stories`,
    };
  }

  if (name === 'wl_consult_rebake') {
    const out = await consultancy.rebakeEngagement({
      id: args.caseId,
      clarifications: args.clarifications || '',
      followUpTranscript: args.followUpTranscript || '',
    });
    return {
      ...out,
      deckUrl: out?.engagement?.deckUrl ? `${base}${out.engagement.deckUrl}` : null,
      pdfUrl: `${base}/api/consultancy/engagements/${encodeURIComponent(args.caseId)}/pdf`,
    };
  }

  if (name === 'wl_consult_approve') {
    const out = consultancy.approveEngagement({
      id: args.caseId,
      selectedOption: args.selectedOption || '',
      notes: args.notes || '',
    });
    return {
      ...out,
      pdfUrl: `${base}/api/consultancy/engagements/${encodeURIComponent(args.caseId)}/pdf`,
      deckUrl: out?.engagement?.deckUrl ? `${base}${out.engagement.deckUrl}` : null,
    };
  }

  if (name === 'wl_cpo_start') {
    const out = typeof cpoRunner.startFullFlow === 'function'
      ? cpoRunner.startFullFlow({
        goal: args.goal,
        contextHint: args.contextHint || '',
        designBar: args.designBar || args.contextHint || '',
        searchQueries: Array.isArray(args.searchQueries) ? args.searchQueries : [],
        referenceUrls: Array.isArray(args.referenceUrls) ? args.referenceUrls : [],
        projectId: args.projectId || null,
      })
      : { ok: true, run: cpoRunner.startRun({ goal: args.goal, designBar: args.designBar || args.contextHint || '', projectId: args.projectId || null }) };
    return { ok: true, ...out, runId: out.runId || out.run?.id || null, studioUrl: `${base}/#departments` };
  }

  if (name === 'wl_cpo_status') {
    if (args.runId) {
      const run = cpoRunner.getRun(args.runId);
      if (!run) throw new Error(`CPO run '${args.runId}' not found.`);
      return {
        ok: true,
        run,
        artboardPreviewUrl: run.artifacts?.design ? `${base}/api/artifacts/${run.artifacts.design}/preview` : null,
        studioUrl: `${base}/#departments`,
      };
    }
    return { ok: true, runs: cpoRunner.listRuns().slice(0, 10), studioUrl: `${base}/#departments` };
  }

  if (name === 'wl_cpo_reconcile') {
    return cpoRunner.reconcileWithFeasibility({
      prdId: args.prdId,
      feasibilityId: args.feasibilityId,
      ceoNotes: args.ceoNotes || '',
    });
  }

  if (name === 'wl_call_create') {
    const mode = args.mode || 'consult';
    const roles = Array.isArray(args.roles) && args.roles.length
      ? args.roles
      : (mode === 'consult' ? ['consultant_cpo', 'consultant_cto'] : ['cpo', 'cto']);
    const room = meetBridge.createLiveRoom({ mode, roles, goal: args.goal || '' });
    return {
      ok: true,
      mode,
      roles,
      roundtable: roles.length > 1,
      livekitReady: room.livekitReady,
      roomName: room.roomName,
      studioCallUrl: `${base}/#live`,
      workloomMeetUrl: room.meetUrl || null,
      note: 'Open studioCallUrl in your browser and click "Start Live Call" (or share workloomMeetUrl with human guests).',
    };
  }

  if (name === 'wl_docs_sync') {
    const repo = plane.repoDir || process.cwd();
    const checkOnly = Boolean(args.checkOnly);
    const steps = [];

    // 1. Run repo's deterministic docs generator if present
    const genScript = join(repo, 'engineering', 'quality', 'docs-gen.mjs');
    if (existsSync(genScript)) {
      const cmdArgs = checkOnly ? [genScript, '--check'] : [genScript];
      try {
        const out = execFileSync(process.execPath, cmdArgs, { cwd: repo, encoding: 'utf8', timeout: 30000 }).trim();
        steps.push({ step: 'docs-gen', ok: true, output: out });
      } catch (e) {
        steps.push({ step: 'docs-gen', ok: false, error: String(e?.stderr || e?.message || e).slice(0, 400) });
      }
    }

    // 2. Sync active (non-superseded) Decision Ledger to docs/decisions/ACTIVE_DECISIONS.md
    const decFile = plane.regDir ? join(plane.regDir, 'decisions.json') : null;
    const decTarget = join(repo, 'docs', 'decisions', 'ACTIVE_DECISIONS.md');
    if (!checkOnly && decFile && existsSync(decFile) && existsSync(join(repo, 'docs'))) {
      try {
        const raw = JSON.parse(readFileSync(decFile, 'utf8'));
        const list = Array.isArray(raw) ? raw : (raw.decisions || []);
        const active = list.filter((d) => d && !d.superseded && !d.supersededBy);
        const rows = active.map((d) => {
          const dt = String(d.decidedAt || d.at || '').slice(0, 10) || 'active';
          const title = String(d.title || d.id || '').replace(/\|/g, '/');
          const rule = String(d.decision || '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
          return `| \`${d.id || ''}\` | ${dt} | ${d.scope || 'global'} | **${title}** — ${rule} |`;
        });
        const md = [
          '<!-- SYNCED from wl-mcp active Decision Ledger via wl_docs_sync. Active rules only (superseded items excluded). -->',
          '# Active Executive Decisions',
          '',
          `Source of truth: \`wl-mcp\` Decision Ledger (**${rows.length}** active rules). Superseded decisions are excluded so agents never act on reversed choices.`,
          '',
          '| ID | Date | Scope | Decision |',
          '|---|---|---|---|',
          ...rows,
          '',
        ].join('\n');
        mkdirSync(join(repo, 'docs', 'decisions'), { recursive: true });
        writeFileSync(decTarget, md, 'utf8');
        steps.push({ step: 'active-decisions', ok: true, activeCount: rows.length, file: 'docs/decisions/ACTIVE_DECISIONS.md' });
      } catch (e) {
        steps.push({ step: 'active-decisions', ok: false, error: e.message });
      }
    }

    // 3. Re-sync AI Brain so freshest canonical docs & approved briefs are indexed immediately
    const brainSync = aiBrain ? aiBrain.syncFromWorkspace() : null;
    steps.push({ step: 'ai-brain-sync', ok: true, indexedNodes: brainSync?.indexedNodes ?? 0 });

    return { ok: steps.every((s) => s.ok), checkOnly, repoDir: repo, steps };
  }

  return null;
}
