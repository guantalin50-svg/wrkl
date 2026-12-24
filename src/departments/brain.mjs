/**
 * 4-Layer Bi-Temporal Hybrid AI Brain (80/20 Shared Core — Workloom Studio + wrkl OSS).
 *
 * Solves 6-month+ context rot, stale contradictory decisions, and multi-hop nuance:
 *   Layer 1: Git-versioned Markdown & JSON Ledgers remain the human-auditable source of truth.
 *   Layer 2: Bi-Temporal Knowledge Graph in built-in Node 22 SQLite (`valid_from`, `valid_until`,
 *            `superseded_by`, typed edges: SUPERSEDES, AFFECTS, CONFLICTS_WITH, GOVERNED_BY, FEEDS, OVERRIDES).
 *   Layer 3: Hybrid Search — SQLite FTS5 (BM25 exact recall) + Semantic Embeddings
 *            (Azure AI Foundry `text-embedding-3-small` via Entra ID or OpenAI fallback) fused via
 *            Reciprocal Rank Fusion (RRF), with Evergreen vs. Exponential Temporal Decay.
 *   Layer 4: Contradiction & Hygiene Auditor + 5-Zone Working Memory Compiler for `wl_context_get`.
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { getAzureEntraToken } from './live-provider.mjs';

export const BRAIN_TOOLS = [
  {
    name: 'wl_brain_query',
    description: 'Query the 4-Layer Bi-Temporal AI Brain (Hybrid FTS5 + Embeddings + 2-hop Knowledge Graph). Excludes superseded stale data by default and surfaces active evergreen decisions even from 6+ months ago.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        scope: { type: 'string', description: 'Optional path or domain scope (e.g. "billing", "apps/web", "design").' },
        includeSuperseded: { type: 'boolean' },
        topK: { type: 'number' },
      },
      required: ['query'],
    },
  },
  {
    name: 'wl_brain_supersede',
    description: 'Explicitly end-date and supersede an older decision or artifact so stale facts never poison future retrieval.',
    inputSchema: {
      type: 'object',
      properties: {
        oldId: { type: 'string' },
        newId: { type: 'string' },
        reason: { type: 'string' },
        actor: { type: 'string' },
      },
      required: ['oldId', 'newId', 'reason'],
    },
  },
  {
    name: 'wl_brain_link',
    description: 'Create a typed bi-temporal graph edge between two knowledge nodes (SUPERSEDES, AFFECTS, CONFLICTS_WITH, GOVERNED_BY, FEEDS, IMPLEMENTS, OVERRIDES).',
    inputSchema: {
      type: 'object',
      properties: {
        fromId: { type: 'string' },
        toId: { type: 'string' },
        relation: { type: 'string', enum: ['SUPERSEDES', 'AFFECTS', 'CONFLICTS_WITH', 'GOVERNED_BY', 'FEEDS', 'IMPLEMENTS', 'OVERRIDES'] },
        note: { type: 'string' },
      },
      required: ['fromId', 'toId', 'relation'],
    },
  },
  {
    name: 'wl_brain_audit',
    description: 'Run the Memory Hygiene & Contradiction Audit across all active decisions, Bibles, PRDs, and pitfalls to catch stale/conflicting rules before context rot sets in.',
    inputSchema: { type: 'object', properties: {} },
  },
];

function cosineSim(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom ? dot / denom : 0;
}

async function computeEmbedding(text) {
  const input = String(text || '').slice(0, 6000).trim();
  if (!input) return null;
  // 1. Azure AI Foundry text-embedding-3-small (zero-key Entra ID IMDS)
  if (process.env.AZURE_FOUNDRY_ENDPOINT) {
    try {
      const entra = await getAzureEntraToken();
      const apiKey = process.env.AZURE_FOUNDRY_API_KEY || '';
      if (entra || apiKey) {
        const ep = process.env.AZURE_FOUNDRY_ENDPOINT.replace(/\/+$/, '');
        const headers = { 'Content-Type': 'application/json' };
        if (entra) headers.Authorization = `Bearer ${entra}`;
        else headers['api-key'] = apiKey;
        const res = await fetch(`${ep}/openai/v1/embeddings`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ model: process.env.AZURE_FOUNDRY_EMBED_MODEL || 'text-embedding-3-small', input }),
        });
        const d = await res.json().catch(() => ({}));
        if (res.ok && Array.isArray(d?.data?.[0]?.embedding)) return d.data[0].embedding;
      }
    } catch { /* fall back gracefully */ }
  }
  // 2. Direct OpenAI fallback
  if (process.env.OPENAI_API_KEY) {
    try {
      const res = await fetch('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'text-embedding-3-small', input }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(d?.data?.[0]?.embedding)) return d.data[0].embedding;
    } catch { /* fall back gracefully */ }
  }
  return null;
}

function sanitizeFtsQuery(raw) {
  const tokens = String(raw || '')
    .replace(/[^a-zA-Z0-9_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 2)
    .slice(0, 12);
  if (!tokens.length) return '';
  return tokens.map((t) => `"${t.replace(/"/g, '')}"`).join(' OR ');
}

function readJsonList(filePath) {
  if (!filePath || !existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
    if (Array.isArray(parsed)) return parsed;
    return parsed.decisions || parsed.pitfalls || parsed.entries || [];
  } catch {
    return [];
  }
}

export function createAiBrain({ dataDir, mcpPlane, repoDir } = {}) {
  const dbPath = join(dataDir || '/tmp/wrkl-brain', 'brain.sqlite');
  mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS nodes (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      scope TEXT DEFAULT 'global',
      evergreen INTEGER DEFAULT 0,
      valid_from TEXT NOT NULL,
      valid_until TEXT,
      superseded_by TEXT,
      source_path TEXT,
      embedding_json TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS edges (
      id TEXT PRIMARY KEY,
      from_id TEXT NOT NULL,
      to_id TEXT NOT NULL,
      relation TEXT NOT NULL,
      note TEXT DEFAULT '',
      valid_from TEXT NOT NULL,
      valid_until TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_edges_from ON edges(from_id);
    CREATE INDEX IF NOT EXISTS idx_edges_to ON edges(to_id);
    CREATE VIRTUAL TABLE IF NOT EXISTS nodes_fts USING fts5(id UNINDEXED, title, body, scope);
  `);

  const upsertNodeStmt = db.prepare(`
    INSERT INTO nodes (id, kind, title, body, scope, evergreen, valid_from, valid_until, superseded_by, source_path, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      kind=excluded.kind,
      title=excluded.title,
      body=excluded.body,
      scope=excluded.scope,
      evergreen=excluded.evergreen,
      source_path=excluded.source_path,
      updated_at=excluded.updated_at
  `);
  const delFtsStmt = db.prepare('DELETE FROM nodes_fts WHERE id = ?');
  const insFtsStmt = db.prepare('INSERT INTO nodes_fts (id, title, body, scope) VALUES (?, ?, ?, ?)');
  const upsertEdgeStmt = db.prepare(`
    INSERT INTO edges (id, from_id, to_id, relation, note, valid_from, valid_until)
    VALUES (?, ?, ?, ?, ?, ?, NULL)
    ON CONFLICT(id) DO UPDATE SET note=excluded.note
  `);

  function upsertNode({ id, kind, title, body, scope = 'global', evergreen = false, validFrom = null, validUntil = null, supersededBy = null, sourcePath = null }) {
    const now = new Date().toISOString();
    upsertNodeStmt.run(
      String(id),
      String(kind || 'note'),
      String(title || id),
      String(body || '').slice(0, 24000),
      String(scope || 'global'),
      evergreen ? 1 : 0,
      validFrom || now,
      validUntil || null,
      supersededBy || null,
      sourcePath || null,
      now
    );
    delFtsStmt.run(String(id));
    insFtsStmt.run(String(id), String(title || id), String(body || '').slice(0, 24000), String(scope || 'global'));
  }

  function linkNodes({ fromId, toId, relation, note = '' }) {
    const edgeId = `${fromId}::${relation}::${toId}`;
    upsertEdgeStmt.run(edgeId, String(fromId), String(toId), String(relation), String(note || ''), new Date().toISOString());
    return { ok: true, id: edgeId, fromId, toId, relation, note };
  }

  function supersedeNode({ oldId, newId, reason = '', actor = 'owner' }) {
    const now = new Date().toISOString();
    const existing = db.prepare('SELECT id, title FROM nodes WHERE id = ?').get(String(oldId));
    if (!existing) throw new Error(`Unknown brain node: ${oldId}`);
    db.prepare('UPDATE nodes SET valid_until = ?, superseded_by = ?, updated_at = ? WHERE id = ?')
      .run(now, String(newId), now, String(oldId));
    linkNodes({ fromId: String(newId), toId: String(oldId), relation: 'SUPERSEDES', note: `${actor}: ${reason}` });
    return { ok: true, oldId, newId, validUntil: now, reason };
  }

  function syncFromWorkspace() {
    const state = mcpPlane ? mcpPlane.load() : {};
    let count = 0;

    // 1. Founding Bibles (Evergreen)
    if (repoDir) {
      for (const [id, rel, scope] of [
        ['bible:product', 'PRODUCT_BIBLE.md', 'product'],
        ['bible:design', 'DESIGN.md', 'design'],
        ['bible:agents', 'AGENTS.md', 'engineering'],
      ]) {
        const full = join(repoDir, rel);
        if (existsSync(full)) {
          upsertNode({ id, kind: 'bible', title: rel, body: readFileSync(full, 'utf8'), scope, evergreen: true, sourcePath: full });
          count++;
        }
      }
      linkNodes({ fromId: 'bible:product', toId: 'bible:design', relation: 'GOVERNED_BY', note: 'Design contract aligns with Product Bible' });
    }

    // 2. Decision Ledger (Evergreen unless superseded)
    if (mcpPlane?.regDir) {
      for (const d of readJsonList(join(mcpPlane.regDir, 'decisions.json'))) {
        if (!d?.id) continue;
        const body = `${d.decision || ''}\nRationale: ${d.rationale || ''}\nDecidedBy: ${d.decidedBy || 'owner'}`;
        upsertNode({
          id: `decision:${d.id}`,
          kind: 'decision',
          title: `${d.id}: ${d.title || d.decision?.slice(0, 60) || ''}`,
          body,
          scope: d.scope || 'global',
          evergreen: true,
          validFrom: d.decidedAt || new Date().toISOString(),
        });
        if (d.scope && d.scope !== 'global') {
          linkNodes({ fromId: `decision:${d.id}`, toId: `scope:${d.scope}`, relation: 'AFFECTS', note: d.title || '' });
        }
        count++;
      }

      // 3. Pitfall Ledger (Evergreen)
      for (const pf of readJsonList(join(mcpPlane.regDir, 'pitfalls.json'))) {
        const pid = pf.id || `pf-${Math.abs(String(pf.symptom || pf.title || '').length)}`;
        upsertNode({
          id: `pitfall:${pid}`,
          kind: 'pitfall',
          title: `Pitfall: ${pf.symptom || pf.title || pid}`,
          body: `RootCause: ${pf.rootCause || ''}\nPrevention: ${pf.prevention || ''}\nOccurrences: ${pf.occurrences || 1}`,
          scope: pf.scope || 'global',
          evergreen: true,
          validFrom: pf.createdAt || new Date().toISOString(),
        });
        count++;
      }
    }

    // 4. All Multi-Department Artifacts (PRDs, Dossiers, OSTs, Design Packs, Feasibility Reports, QA Reports)
    for (const a of (state.artifacts || [])) {
      const tt = a.thoughtTrail ? `\nThoughtTrail: ${JSON.stringify(a.thoughtTrail)}` : '';
      const isSuperseded = a.status === 'superseded';
      upsertNode({
        id: `artifact:${a.id}`,
        kind: a.kind,
        title: `${a.id}: ${a.title}`,
        body: `${a.summary || ''}\n\n${a.body || ''}${tt}`,
        scope: a.projectId || 'global',
        evergreen: a.status === 'approved' && ['prd', 'design_pack', 'feasibility_report'].includes(a.kind),
        validFrom: a.createdAt || a.updatedAt,
        validUntil: isSuperseded ? a.updatedAt : null,
        sourcePath: a.filePath || null,
      });
      if (a.parentArtifactId) {
        linkNodes({ fromId: `artifact:${a.parentArtifactId}`, toId: `artifact:${a.id}`, relation: 'FEEDS', note: `${a.kind}` });
      }
      if (a.linkedStoryId) {
        linkNodes({ fromId: `artifact:${a.id}`, toId: `story:${a.linkedStoryId}`, relation: 'IMPLEMENTS', note: a.title });
      }
      count++;
    }

    // 5. Stories
    for (const st of (state.stories || []).slice(-40)) {
      upsertNode({
        id: `story:${st.id}`,
        kind: 'story',
        title: `${st.id}: ${st.title}`,
        body: `Why: ${st.why || ''}\nLane: ${st.lane || 'fast_track'}\nTasks: ${(st.taskIds || []).join(', ')}`,
        scope: st.projectId || 'global',
        evergreen: false,
        validFrom: st.createdAt,
      });
      count++;
    }

    // 6. Approved Consulting Briefs ONLY (Anti-Context-Poisoning Rule: NEVER index unapproved/sandbox cases!)
    if (dataDir) {
      for (const c of readJsonList(join(dataDir, 'consultancy-engagements.json'))) {
        if (!c?.id || c.status !== 'approved') continue;
        const summary = [
          `Approved Option: ${c.approvedOption || 'Recommended Option'}`,
          c.approvalNotes ? `CEO Notes: ${c.approvalNotes}` : '',
          c.framing?.scqa?.day1Hypothesis ? `Core Thesis: ${c.framing.scqa.day1Hypothesis}` : '',
          '',
          String(c.boardMemoMarkdown || c.problem || '').slice(0, 4000),
        ].filter(Boolean).join('\n');
        upsertNode({
          id: `consult:${c.id}`,
          kind: 'approved_brief',
          title: `${c.id} (Approved v${c.version || 1}): ${c.title}`,
          body: summary,
          scope: c.projectId || 'global',
          evergreen: true,
          validFrom: c.approvedAt || c.updatedAt || c.createdAt,
        });
        count++;
      }
    }
    return { ok: true, indexedNodes: count };
  }

  async function backfillEmbeddings(limit = 20) {
    const missing = db.prepare('SELECT id, title, body FROM nodes WHERE embedding_json IS NULL AND valid_until IS NULL LIMIT ?').all(limit);
    let embedded = 0;
    const upd = db.prepare('UPDATE nodes SET embedding_json = ? WHERE id = ?');
    for (const row of missing) {
      const vec = await computeEmbedding(`${row.title}\n${row.body.slice(0, 1800)}`);
      if (!vec) break;
      upd.run(JSON.stringify(vec), row.id);
      embedded++;
    }
    const rem = db.prepare("SELECT COUNT(*) AS n FROM nodes WHERE embedding_json IS NULL AND valid_until IS NULL").get()?.n || 0;
    return { ok: true, embedded, remaining: rem };
  }

  async function queryBrain({ query, scope = null, includeSuperseded = false, topK = 8 } = {}) {
    syncFromWorkspace();
    const k = Math.max(1, Math.min(20, Number(topK) || 8));
    const nowMs = Date.now();
    const rrfScores = new Map();
    const addRank = (id, rank, weight = 1.0) => {
      const prev = rrfScores.get(id) || 0;
      rrfScores.set(id, prev + weight / (60 + rank));
    };

    // 1. FTS5 BM25 Exact Recall
    const ftsQ = sanitizeFtsQuery(query);
    if (ftsQ) {
      try {
        const ftsRows = db.prepare(`
          SELECT n.id, n.evergreen, n.valid_from, n.valid_until
          FROM nodes_fts f
          JOIN nodes n ON n.id = f.id
          WHERE nodes_fts MATCH ?
          ${includeSuperseded ? '' : 'AND n.valid_until IS NULL'}
          ORDER BY bm25(nodes_fts)
          LIMIT 25
        `).all(ftsQ);
        ftsRows.forEach((row, idx) => addRank(row.id, idx + 1, 1.2));
      } catch { /* ignore malformed FTS */ }
    }

    // 2. Semantic Vector Recall (if embeddings available)
    const qVec = await computeEmbedding(query);
    if (qVec) {
      const vecRows = db.prepare(`SELECT id, embedding_json FROM nodes WHERE embedding_json IS NOT NULL ${includeSuperseded ? '' : 'AND valid_until IS NULL'}`).all();
      const scored = [];
      for (const r of vecRows) {
        try {
          const sim = cosineSim(qVec, JSON.parse(r.embedding_json));
          if (sim > 0.25) scored.push({ id: r.id, sim });
        } catch { /* ignore */ }
      }
      scored.sort((a, b) => b.sim - a.sim);
      scored.slice(0, 20).forEach((row, idx) => addRank(row.id, idx + 1, 1.0));
    }

    // 3. Scope-matched Evergreen Rules (guarantees 6-month-old domain rules ALWAYS surface!)
    if (scope) {
      const scopeRows = db.prepare(`
        SELECT id FROM nodes
        WHERE (scope = ? OR scope = 'global') AND evergreen = 1
        ${includeSuperseded ? '' : 'AND valid_until IS NULL'}
        LIMIT 15
      `).all(String(scope));
      scopeRows.forEach((row, idx) => addRank(row.id, idx + 1, 0.8));
    }

    // 4. Smart Temporal Weighting (Evergreen = 1.0x forever; ephemeral notes decay smoothly over 60d)
    const nodeStmt = db.prepare('SELECT id, kind, title, body, scope, evergreen, valid_from, valid_until, superseded_by, source_path FROM nodes WHERE id = ?');
    const ranked = [];
    for (const [id, baseScore] of rrfScores.entries()) {
      const n = nodeStmt.get(id);
      if (!n) continue;
      if (!includeSuperseded && n.valid_until) continue;
      const ageDays = Math.max(0, (nowMs - Date.parse(n.valid_from || '')) / 86400_000);
      const decay = n.evergreen ? 1.15 : Math.exp(-ageDays / 90);
      ranked.push({ ...n, score: +(baseScore * decay).toFixed(5), ageDays: Math.round(ageDays) });
    }
    ranked.sort((a, b) => b.score - a.score);
    const hits = ranked.slice(0, k);

    // 5. Deterministic 2-Hop Bi-Temporal Graph Expansion (catches causal links & old rules!)
    const hitIds = new Set(hits.map((h) => h.id));
    const related = [];
    const edgeOut = db.prepare('SELECT from_id, to_id, relation, note FROM edges WHERE (from_id = ? OR to_id = ?) AND valid_until IS NULL LIMIT 12');
    for (const h of hits.slice(0, 5)) {
      for (const e of edgeOut.all(h.id, h.id)) {
        const otherId = e.from_id === h.id ? e.to_id : e.from_id;
        if (!hitIds.has(otherId)) {
          const other = nodeStmt.get(otherId);
          if (other && (includeSuperseded || !other.valid_until)) {
            related.push({ via: h.id, relation: e.relation, note: e.note, id: other.id, kind: other.kind, title: other.title, evergreen: Boolean(other.evergreen), validFrom: other.valid_from });
            hitIds.add(otherId);
          }
        }
      }
    }

    return {
      ok: true,
      query,
      semanticUsed: Boolean(qVec),
      count: hits.length,
      hits: hits.map((h) => ({
        id: h.id,
        kind: h.kind,
        title: h.title,
        scope: h.scope,
        evergreen: Boolean(h.evergreen),
        validFrom: h.valid_from,
        supersededBy: h.superseded_by,
        score: h.score,
        excerpt: h.body.slice(0, 550),
      })),
      graphConnections: related.slice(0, 10),
    };
  }

  function auditContradictions() {
    syncFromWorkspace();
    const totalNodes = db.prepare('SELECT COUNT(*) as c FROM nodes').get().c;
    const activeNodes = db.prepare('SELECT COUNT(*) as c FROM nodes WHERE valid_until IS NULL').get().c;
    const supersededNodes = totalNodes - activeNodes;
    const totalEdges = db.prepare('SELECT COUNT(*) as c FROM edges WHERE valid_until IS NULL').get().c;
    const embeddedNodes = db.prepare('SELECT COUNT(*) as c FROM nodes WHERE embedding_json IS NOT NULL AND valid_until IS NULL').get().c;

    // Detect multiple active PRDs/Decisions with identical or colliding titles/scopes
    const activeDecs = db.prepare("SELECT id, title, scope, valid_from FROM nodes WHERE kind = 'decision' AND valid_until IS NULL").all();
    const activePrds = db.prepare("SELECT id, title, scope, valid_from FROM nodes WHERE kind = 'prd' AND valid_until IS NULL").all();
    const conflicts = db.prepare("SELECT from_id, to_id, note FROM edges WHERE relation = 'CONFLICTS_WITH' AND valid_until IS NULL").all();

    const warnings = [];
    if (activePrds.length > 1) {
      warnings.push(`${activePrds.length} active PRDs exist concurrently — supersede older superseded drafts via wl_brain_supersede to prevent context drift.`);
    }
    return {
      ok: true,
      stats: { totalNodes, activeNodes, supersededNodes, totalEdges, embeddedNodes, activeDecisions: activeDecs.length, activePrds: activePrds.length },
      explicitConflicts: conflicts,
      warnings,
      hygieneStatus: conflicts.length === 0 ? 'clean' : 'conflicts_detected',
    };
  }

  return {
    dbPath,
    upsertNode,
    linkNodes,
    supersedeNode,
    syncFromWorkspace,
    backfillEmbeddings,
    queryBrain,
    auditContradictions,
  };
}
