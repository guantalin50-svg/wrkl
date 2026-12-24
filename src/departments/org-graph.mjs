/**
 * Org Chart, Knowledge Graph & Virtual File System Explorer (80/20 Shared Core).
 *
 * Exposes:
 *  - buildOrgGraph(): complete 4-department + Founder org chart with live worker states,
 *    owned Bibles/contracts, structured folder tree, and clickable lineage links.
 *  - readOrgFile(ref): safe, read-only viewer for Bibles, Artifacts, Stories, Decisions,
 *    Pitfalls, and Installed Skills — zero arbitrary filesystem traversal.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const CONTRACT_FILES = [
  { id: 'product-bible', relPath: 'PRODUCT_BIBLE.md', title: 'PRODUCT_BIBLE.md', dept: 'product', role: 'Product Strategy, ICP, Competitors & Psychology Anchor' },
  { id: 'design-md', relPath: 'DESIGN.md', title: 'DESIGN.md', dept: 'design', role: 'Canonical 8-Section Design System & Google Stitch Contract' },
  { id: 'agents-md', relPath: 'AGENTS.md', title: 'AGENTS.md', dept: 'engineering', role: 'Customer-First Standing Rules, Git, Cost & Architecture Rules' },
  { id: 'ui-reference', relPath: 'packages/ui/REFERENCE.md', title: 'packages/ui/REFERENCE.md', dept: 'design', role: 'Auto-Generated UI Component Library Reference' },
  { id: 'blocks-reference', relPath: 'packages/blocks/REFERENCE.md', title: 'packages/blocks/REFERENCE.md', dept: 'design', role: 'Auto-Generated Blocks Library Reference' },
];

function safeReadText(filePath, maxChars = 60000) {
  if (!filePath || !existsSync(filePath)) return null;
  try {
    const raw = readFileSync(filePath, 'utf8');
    return { text: raw.slice(0, maxChars), truncated: raw.length > maxChars, bytes: Buffer.byteLength(raw, 'utf8') };
  } catch {
    return null;
  }
}

function listInstalledSkills(skillsDirs = []) {
  const seen = new Map();
  for (const dir of skillsDirs) {
    if (!dir || !existsSync(dir)) continue;
    try {
      for (const entry of readdirSync(dir)) {
        if (!entry.startsWith('wrkl-')) continue;
        const skillFile = join(dir, entry, 'SKILL.md');
        if (!existsSync(skillFile) || seen.has(entry)) continue;
        const raw = readFileSync(skillFile, 'utf8');
        const desc = (raw.match(/^description:\s*(.+)$/m)?.[1] || '').trim();
        const dept = entry.includes('research') || entry.includes('product')
          ? 'product'
          : (entry.includes('design') || entry.includes('graphics')
            ? 'design'
            : (entry.includes('qa') ? 'product_qa' : 'founder'));
        seen.set(entry, {
          ref: `skill:${entry}`,
          id: entry,
          title: `/${entry}`,
          description: desc,
          dept,
          path: skillFile,
        });
      }
    } catch { /* ignore */ }
  }
  return [...seen.values()].sort((a, b) => a.id.localeCompare(b.id));
}

function readRegistryJson(regDir, filename) {
  if (!regDir) return [];
  const p = join(regDir, filename);
  if (!existsSync(p)) return [];
  try {
    const parsed = JSON.parse(readFileSync(p, 'utf8'));
    if (Array.isArray(parsed)) return parsed;
    if (Array.isArray(parsed.decisions)) return parsed.decisions;
    if (Array.isArray(parsed.pitfalls)) return parsed.pitfalls;
    if (Array.isArray(parsed.entries)) return parsed.entries;
    return [];
  } catch {
    return [];
  }
}

export function buildOrgGraph({ mcpPlane, workerSupervisor, designProvider, liveProvider, repoDir, skillsDirs = [] } = {}) {
  const state = mcpPlane.load();
  const artifacts = Array.isArray(state.artifacts) ? state.artifacts : [];
  const stories = Array.isArray(state.stories) ? state.stories : [];
  const tasks = Array.isArray(state.tasks) ? state.tasks : [];
  const workers = typeof workerSupervisor?.snapshot === 'function' ? (workerSupervisor.snapshot().workers || []) : [];
  const decisions = readRegistryJson(mcpPlane.regDir, 'decisions.json');
  const pitfalls = readRegistryJson(mcpPlane.regDir, 'pitfalls.json');
  const skills = listInstalledSkills(skillsDirs);
  const dpStatus = designProvider?.getStatus?.() || {};
  const lpStatus = liveProvider?.getStatus?.() || {};
  const activeLiveMeta = lpStatus.providers?.[lpStatus.defaultProvider] || {};

  // 1. Existing Bibles & Repo Contracts
  const contracts = CONTRACT_FILES.map((c) => {
    const full = repoDir ? join(repoDir, c.relPath) : null;
    const present = Boolean(full && existsSync(full));
    let mtime = null;
    let bytes = 0;
    if (present) {
      try {
        const st = statSync(full);
        mtime = st.mtime.toISOString();
        bytes = st.size;
      } catch { /* ignore */ }
    }
    return {
      ref: `contract:${c.id}`,
      id: c.id,
      title: c.title,
      relPath: c.relPath,
      dept: c.dept,
      role: c.role,
      present,
      bytes,
      updatedAt: mtime,
    };
  });

  // 2. Categorize live workers into departments
  const vpVisual = workers.filter((w) => /vp-3|visual|critic/i.test(`${w.id} ${w.label || ''} ${w.role || ''}`));
  const engWorkers = workers.filter((w) => !vpVisual.includes(w));

  const byKind = (kinds) => artifacts.filter((a) => kinds.includes(a.kind));
  const prodArts = byKind(['competitor_dossier', 'opportunity_tree', 'prd']);
  const designArts = byKind(['design_pack', 'asset_manifest']);
  const feasArts = byKind(['feasibility_report']);
  const qaArts = byKind(['product_qa_report', 'release_docs']);

  // 3. Departments Org Chart Nodes
  const departments = [
    {
      id: 'founder',
      name: 'CEO / Founder · Human-in-the-Loop',
      badge: 'Decision Authority',
      color: '#f59e0b',
      mission: 'Chooses Full PRD + Design Flow vs. Fast-Track Mode, approves PRDs & Stitch Artboards, and co-designs live via Voice + Screen Share.',
      activeProvider: activeLiveMeta.label || lpStatus.defaultProvider || 'Live Room',
      members: [
        { name: 'You (Founder / Owner)', role: 'Final Sign-off & Lane Choice', state: 'ready', detail: 'Full Flow or Fast-Track on any feature' },
        { name: 'Loop A · Live Room', role: activeLiveMeta.model || 'gpt-live-1.2', state: activeLiveMeta.configured ? 'ready' : 'watching', detail: activeLiveMeta.configured ? 'WebRTC Voice + Screen Share Ready' : 'Configure Live Provider' },
      ],
      bibles: ['contract:product-bible', 'contract:design-md'],
      skills: skills.filter((s) => s.dept === 'founder').map((s) => s.ref),
      counts: { artifacts: artifacts.length, awaitingSignoff: artifacts.filter((a) => a.status === 'in_review').length },
    },
    {
      id: 'product',
      name: 'CPO · Dept 1 Product & Research',
      badge: 'CPO Org · Searlo Web',
      color: '#6366f1',
      mission: 'Grounds every feature in real competitor evidence, user psychology, Opportunity Solution Trees, and CPO Skeptic scope cuts before code starts.',
      activeProvider: 'Web + Playwright Capture + wl-mcp',
      members: [
        { name: 'Competitor Researcher', role: 'Live Browser & Pricing Teardowns', state: 'ready', detail: '/wrkl-research · POST /api/research/capture' },
        { name: 'Product & Psychology Lead', role: 'OST, JTBD & EARS PRD Author', state: 'ready', detail: '/wrkl-product · PRODUCT_BIBLE.md' },
        { name: 'CPO Skeptic Gate', role: 'Adversarial Scope-Cut Guard (max 2 loops)', state: 'ready', detail: 'Prevents synthetic echo-chamber bloat' },
      ],
      bibles: ['contract:product-bible'],
      skills: skills.filter((s) => s.dept === 'product').map((s) => s.ref),
      counts: {
        dossiers: byKind(['competitor_dossier']).length,
        trees: byKind(['opportunity_tree']).length,
        prds: byKind(['prd']).length,
        approvedPrds: byKind(['prd']).filter((a) => a.status === 'approved').length,
      },
    },
    {
      id: 'design',
      name: 'CPO · Dept 2 Design & Stitch',
      badge: 'P2 Upstream',
      color: '#ec4899',
      mission: 'Turns approved PRDs into DESIGN.md-bound Google Stitch multi-screen artboards, interactive HTML prototypes, icons, and empty-state graphics.',
      activeProvider: dpStatus.stitch?.configured ? 'Google Stitch MCP (Live)' : `${dpStatus.activeProvider || 'stitch'} (HTML fallback)`,
      members: [
        { name: 'UI/UX & Copy Architect', role: 'Flows, States & Microcopy', state: 'ready', detail: '/wrkl-design · DESIGN.md + REFERENCE.md' },
        { name: 'Google Stitch MCP Studio', role: 'Multi-Screen Artboards (v1 · Figma v2)', state: dpStatus.stitch?.configured ? 'ready' : 'watching', detail: dpStatus.stitch?.configured ? 'Connected & DESIGN.md synced' : 'Set STITCH_API_KEY' },
        { name: 'Graphics & SVG Studio', role: 'Icons, Empty States & Custom Visuals', state: 'ready', detail: '/wrkl-graphics · XSS-sanitized SVG' },
      ],
      bibles: ['contract:design-md', 'contract:ui-reference', 'contract:blocks-reference'],
      skills: skills.filter((s) => s.dept === 'design').map((s) => s.ref),
      counts: {
        artboards: byKind(['design_pack']).length,
        assets: byKind(['asset_manifest']).length,
        approvedDesigns: byKind(['design_pack']).filter((a) => a.status === 'approved').length,
      },
    },
    {
      id: 'engineering',
      name: 'CTO · Dept 3 Engineering & Feasibility',
      badge: 'Core Factory',
      color: '#10b981',
      mission: 'Slices approved PRDs & Design Packs (or Fast-Track stories) into 6–8 disjoint parallel wave tasks with deterministic Refinery merges and 2-shard gates.',
      activeProvider: `${engWorkers.filter((w) => w.enabled).length}/${engWorkers.length} Workers Enabled`,
      members: [
        { name: 'CTO Orchestrator', role: 'Wave Slicing, Architecture & Sign-off', state: 'ready', detail: 'Active in tmux · reads PRODUCT_BIBLE & DESIGN.md' },
        ...engWorkers.slice(0, 12).map((w) => ({
          name: w.label || w.id,
          role: w.role || (w.isLead ? 'VP Lead' : 'Builder / Auditor'),
          state: w.state || (w.enabled ? 'watching' : 'off'),
          detail: w.activeTaskId ? `Task ${w.activeTaskId}` : (w.enabled ? 'Enabled & watching queue' : 'Turned off'),
          workerId: w.id,
        })),
      ],
      bibles: ['contract:agents-md'],
      skills: [],
      counts: {
        stories: stories.length,
        activeTasks: tasks.filter((t) => ['open', 'in_progress', 'awaiting_review', 'handed_off'].includes(t.status)).length,
        closedTasks: tasks.filter((t) => t.status === 'closed').length,
        decisions: decisions.length,
        pitfalls: pitfalls.length,
      },
    },
    {
      id: 'product_qa',
      name: 'CPO · Dept 4 Independent UX QA & Docs',
      badge: 'P3 Loop B',
      color: '#38bdf8',
      mission: 'Runs autonomous Desktop + Mobile Playwright video walkthroughs, scores against Nielsen 10 + Customer-First rules, files P0/P1 UX bugs, and auto-drafts Release Docs.',
      activeProvider: 'Playwright Video + Multimodal Critic',
      members: [
        { name: 'Loop B · Video UX Critic', role: 'Desktop + Mobile Walkthroughs (Nielsen 10)', state: 'ready', detail: '/wrkl-ux-qa · POST /api/qa/evaluate' },
        { name: 'Release Docs & Changelog Bot', role: 'Auto Help Guides & Feedback -> OST', state: 'ready', detail: 'Generates customer docs from passing QA runs' },
        ...vpVisual.map((w) => ({
          name: w.label || w.id,
          role: 'Visual Polish Critic',
          state: w.state || (w.enabled ? 'watching' : 'off'),
          detail: w.activeTaskId ? `Task ${w.activeTaskId}` : (w.enabled ? 'Enabled' : 'Turned off'),
          workerId: w.id,
        })),
      ],
      bibles: ['contract:product-bible', 'contract:design-md'],
      skills: skills.filter((s) => s.dept === 'product_qa').map((s) => s.ref),
      counts: {
        qaReports: byKind(['product_qa_report']).length,
        releaseDocs: byKind(['release_docs']).length,
      },
    },
  ];

  // 4. Structured Knowledge File System Folders
  const artItem = (a, dept) => ({
    ref: `artifact:${a.id}`,
    id: a.id,
    kind: a.kind,
    title: a.title,
    subtitle: `${a.id} · v${a.version || 1} · ${a.status} · lane:${a.lane || 'full_prd_design'}`,
    status: a.status,
    dept,
    hasHtmlPreview: Boolean(a.htmlPreview || a.htmlPreviewPath),
    htmlPreviewUrl: a.htmlPreviewUrl || null,
    parentRef: a.parentArtifactId ? `artifact:${a.parentArtifactId}` : (a.kind === 'prd' ? 'contract:product-bible' : (a.kind === 'design_pack' ? 'contract:design-md' : null)),
    linkedStoryRef: a.linkedStoryId ? `story:${a.linkedStoryId}` : null,
    updatedAt: a.updatedAt,
  });

  const folders = [
    {
      id: 'bibles',
      label: 'Bibles & Founding Contracts',
      icon: '📜',
      dept: 'all',
      items: contracts.map((c) => ({
        ref: c.ref,
        id: c.id,
        kind: 'contract',
        title: c.title,
        subtitle: c.present ? `${c.role} (${Math.max(1, Math.round(c.bytes / 1024))} KB)` : `Not yet created (${c.relPath})`,
        status: c.present ? 'approved' : 'draft',
        dept: c.dept,
        present: c.present,
        updatedAt: c.updatedAt,
      })),
    },
    {
      id: 'product-artifacts',
      label: 'Dept 1 · Product, Research & PRDs',
      icon: '🔍',
      dept: 'product',
      items: prodArts.slice(-40).reverse().map((a) => artItem(a, 'product')),
    },
    {
      id: 'design-artifacts',
      label: 'Dept 2 · Stitch Artboards & Graphics',
      icon: '🎨',
      dept: 'design',
      items: designArts.slice(-40).reverse().map((a) => artItem(a, 'design')),
    },
    {
      id: 'engineering-memory',
      label: 'Dept 3 · Engineering Stories & Memory',
      icon: '⚙️',
      dept: 'engineering',
      items: [
        {
          ref: 'ledger:decisions',
          id: 'decisions',
          kind: 'ledger',
          title: `Decision Ledger (${decisions.length} locked rules)`,
          subtitle: 'Permanent founder & architecture rulings injected into every agent',
          status: 'approved',
          dept: 'engineering',
        },
        {
          ref: 'ledger:pitfalls',
          id: 'pitfalls',
          kind: 'ledger',
          title: `Pitfall Ledger (${pitfalls.length} learned lessons)`,
          subtitle: 'Recurring failure preventions auto-promoted from reviews',
          status: 'approved',
          dept: 'engineering',
        },
        ...feasArts.slice(-20).reverse().map((a) => artItem(a, 'engineering')),
        ...stories.slice(-20).reverse().map((s) => {
          const stTasks = tasks.filter((t) => t.storyId === s.id);
          const closed = stTasks.filter((t) => t.status === 'closed').length;
          return {
            ref: `story:${s.id}`,
            id: s.id,
            kind: 'story',
            title: `${s.id} · ${s.title}`,
            subtitle: `${closed}/${stTasks.length} tasks closed · lane:${s.lane || 'fast_track'}`,
            status: stTasks.length && closed === stTasks.length ? 'approved' : 'in_review',
            dept: 'engineering',
            linkedArtifactRefs: (s.linkedArtifactIds || []).map((aid) => `artifact:${aid}`),
            updatedAt: s.createdAt,
          };
        }),
      ],
    },
    {
      id: 'qa-docs',
      label: 'Dept 4 · Loop B UX QA & Release Docs',
      icon: '🎬',
      dept: 'product_qa',
      items: qaArts.slice(-40).reverse().map((a) => artItem(a, 'product_qa')),
    },
    {
      id: 'skills',
      label: 'Installed Department Skills (/wrkl-*)',
      icon: '🧩',
      dept: 'all',
      items: skills.map((sk) => ({
        ref: sk.ref,
        id: sk.id,
        kind: 'skill',
        title: sk.title,
        subtitle: sk.description || 'Interactive HITL skill',
        status: 'approved',
        dept: sk.dept,
      })),
    },
  ];

  // 5. Bidirectional Links Graph (Lineage across Bibles -> Research -> PRD -> Design -> Story -> QA -> Docs)
  const links = [];
  for (const a of artifacts) {
    const selfRef = `artifact:${a.id}`;
    if (a.parentArtifactId) {
      links.push({ from: `artifact:${a.parentArtifactId}`, to: selfRef, relation: 'feeds' });
    } else if (a.kind === 'prd' || a.kind === 'competitor_dossier' || a.kind === 'opportunity_tree') {
      links.push({ from: 'contract:product-bible', to: selfRef, relation: 'governed_by' });
    } else if (a.kind === 'design_pack' || a.kind === 'asset_manifest') {
      links.push({ from: 'contract:design-md', to: selfRef, relation: 'governed_by' });
    }
    if (a.linkedStoryId) {
      links.push({ from: selfRef, to: `story:${a.linkedStoryId}`, relation: 'implements' });
    }
  }
  for (const s of stories.slice(-20)) {
    for (const aid of s.linkedArtifactIds || []) {
      links.push({ from: `artifact:${aid}`, to: `story:${s.id}`, relation: 'implements' });
    }
  }
  links.push(
    { from: 'contract:product-bible', to: 'contract:design-md', relation: 'aligns_with' },
    { from: 'contract:design-md', to: 'contract:ui-reference', relation: 'bound_to' },
    { from: 'contract:design-md', to: 'contract:blocks-reference', relation: 'bound_to' },
  );

  return { ok: true, departments, folders, links, contractsCount: contracts.filter((c) => c.present).length, totalArtifacts: artifacts.length };
}

export function readOrgFile({ ref, mcpPlane, repoDir, skillsDirs = [] } = {}) {
  const rawRef = String(ref || '').trim();
  const [prefix, ...rest] = rawRef.split(':');
  const id = rest.join(':');
  const state = mcpPlane.load();

  if (prefix === 'contract') {
    const spec = CONTRACT_FILES.find((c) => c.id === id);
    if (!spec) throw new Error(`Unknown contract ref: ${ref}`);
    const full = repoDir ? resolve(repoDir, spec.relPath) : null;
    const read = safeReadText(full, 80000);
    return {
      ok: true,
      ref: rawRef,
      kind: 'contract',
      dept: spec.dept,
      title: spec.title,
      subtitle: spec.role,
      path: spec.relPath,
      present: Boolean(read),
      content: read ? read.text : `Contract file \`${spec.relPath}\` does not exist yet in this repo.`,
      truncated: Boolean(read?.truncated),
    };
  }

  if (prefix === 'artifact') {
    const art = (state.artifacts || []).find((a) => a.id === id);
    if (!art) throw new Error(`Unknown artifact ref: ${ref}`);
    const dept = ['competitor_dossier', 'opportunity_tree', 'prd'].includes(art.kind)
      ? 'product'
      : (['design_pack', 'asset_manifest'].includes(art.kind) ? 'design' : 'product_qa');
    return {
      ok: true,
      ref: rawRef,
      kind: art.kind,
      dept,
      title: art.title,
      subtitle: `${art.id} · v${art.version || 1} · ${art.status} · lane:${art.lane || 'full_prd_design'}`,
      status: art.status,
      lane: art.lane,
      path: art.filePath || null,
      content: art.body || art.summary || '',
      htmlPreviewUrl: art.htmlPreviewUrl || null,
      citations: art.citations || [],
      media: art.media || [],
      approvals: art.approvals || [],
      thoughtTrail: art.thoughtTrail || null,
      artifactId: art.id,
    };
  }

  if (prefix === 'story') {
    const story = (state.stories || []).find((s) => s.id === id);
    if (!story) throw new Error(`Unknown story ref: ${ref}`);
    const tasks = (state.tasks || []).filter((t) => t.storyId === story.id);
    const md = [
      `# Story ${story.id}: ${story.title}`,
      '',
      `- **Lane:** \`${story.lane || 'fast_track'}\``,
      `- **Project:** \`${story.projectId || 'default'}\``,
      story.why ? `- **Why:** ${story.why}` : null,
      '',
      `## Tasks (${tasks.filter((t) => t.status === 'closed').length}/${tasks.length} closed)`,
      ...tasks.map((t) => `- **[${t.status}]** \`${t.id}\` — ${t.title}${t.owner ? ` (owner: ${t.owner})` : ''}${t.mergedSha ? ` @ ${t.mergedSha}` : ''}`),
    ].filter(Boolean).join('\n');
    return {
      ok: true,
      ref: rawRef,
      kind: 'story',
      dept: 'engineering',
      title: `${story.id} · ${story.title}`,
      subtitle: `Engineering Story · lane:${story.lane || 'fast_track'}`,
      content: md,
    };
  }

  if (prefix === 'ledger' && (id === 'decisions' || id === 'pitfalls')) {
    const entries = readRegistryJson(mcpPlane.regDir, `${id}.json`);
    const md = entries.length
      ? entries.map((e, i) => `### ${i + 1}. ${e.id || ''} ${e.title || e.symptom || 'Entry'}\n- **Rule / Decision:** ${e.decision || e.prevention || e.rule || ''}\n${e.rationale ? `- **Rationale:** ${e.rationale}\n` : ''}${e.decidedBy ? `- **By:** ${e.decidedBy} (${e.decidedAt || ''})\n` : ''}`).join('\n')
      : `No entries in ${id}.json yet.`;
    return {
      ok: true,
      ref: rawRef,
      kind: 'ledger',
      dept: 'engineering',
      title: id === 'decisions' ? 'Decision Ledger (decisions.json)' : 'Pitfall Ledger (pitfalls.json)',
      subtitle: `${entries.length} entries auto-injected into agent context`,
      content: md,
    };
  }

  if (prefix === 'skill') {
    const skills = listInstalledSkills(skillsDirs);
    const sk = skills.find((s) => s.id === id);
    if (!sk) throw new Error(`Unknown skill ref: ${ref}`);
    const read = safeReadText(sk.path, 40000);
    return {
      ok: true,
      ref: rawRef,
      kind: 'skill',
      dept: sk.dept,
      title: sk.title,
      subtitle: sk.description,
      path: sk.path,
      content: read ? read.text : '',
    };
  }

  throw new Error(`Unsupported org file ref: ${ref}`);
}
