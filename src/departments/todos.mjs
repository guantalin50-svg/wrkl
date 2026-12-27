/**
 * Workloom Studio — Linear-Grade To-Dos, Triage, Notes & Project Health Pulses (80/20 Shared Core).
 *
 * Anti-Rot & Zero Context Poisoning Architecture:
 *  - 4 Horizons (`bucket`):
 *      'inbox'    -> Inbox / Triage (quick captures & AI mid-chat mentions)
 *      'now'      -> Now · Short-Lived (active working items; top 10 non-private auto-inject into wl_context_get)
 *      'later'    -> Later · Long-Lived (persistent parking lot; searchable on-demand via MCP, never bloats default prompt)
 *      'personal' -> Personal & Notes (founder private items & rich Markdown notes; `visibility: 'private'` by default)
 *  - Strict Privacy Guard:
 *      Items with `visibility === 'private'` are NEVER returned to AI agents via `wl_todo_list` or `wl_context_get`
 *      unless the founder explicitly toggles them to `'ai_searchable'` or `'ai_active'`.
 *  - Linear Superpowers:
 *      - Snooze (`tomorrow` | `3d` | `1w` | `next_wave` | ISO date) with auto-resurface
 *      - Auto-Close on Refinery Merge (`linkedTaskId` / `linkedStoryId`)
 *      - Customer / Pilot Tag (`customer`) for pilot-blocker filtering
 *      - Title Similarity Duplicate Guard (Jaccard >= 0.72)
 *      - Sub-Checklists (`checklist`), Relations (`blockedBy`), Rich Markdown Notes (`Docs Artboard`)
 *      - 7-Day Anti-Rot Decay Flag on `now` items
 *      - 1-Click Promotion (`story` | `cto` | `now` | `later`)
 *      - Project Health Pulses (`on_track` | `at_risk` | `off_track`)
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

const VALID_BUCKETS = new Set(['inbox', 'now', 'later', 'personal']);
const VALID_PRIORITIES = new Set(['p0', 'p1', 'p2', 'p3']);
const VALID_VISIBILITIES = new Set(['ai_active', 'ai_searchable', 'private']);
const VALID_PULSE_STATUS = new Set(['on_track', 'at_risk', 'off_track']);
const PRIORITY_RANK = { p0: 0, p1: 1, p2: 2, p3: 3 };
const DAY_MS = 24 * 60 * 60 * 1000;

export const TODO_TOOLS = [
  {
    name: 'wl_todo_list',
    description: 'List open/done Workloom Studio To-Dos & shared Notes (strictly excludes founder-private items). Use to check active short-lived work (`now`), triage captures (`inbox`), long-lived backlog (`later`), or pilot customer items.',
    inputSchema: {
      type: 'object',
      properties: {
        bucket: { type: 'string', enum: ['all', 'inbox', 'now', 'later', 'personal'], description: 'Filter by horizon bucket (default: all non-private).' },
        status: { type: 'string', enum: ['open', 'done', 'all'], description: 'Filter by status (default: open).' },
        projectId: { type: 'string', description: 'Optional project ID filter (also includes global items).' },
        customer: { type: 'string', description: 'Optional customer/pilot tag substring filter.' },
        query: { type: 'string', description: 'Optional keyword search across title, notes, tags, and customer.' },
        includeSnoozed: { type: 'boolean', description: 'Include currently snoozed items (default: false).' },
        limit: { type: 'number', description: 'Max items to return (default: 40).' },
      },
    },
  },
  {
    name: 'wl_todo_add',
    description: 'Capture a To-Do, follow-up, bug note, or long-lived parking-lot item into Workloom Studio so neither the founder nor AI agents drop it across /compact or sessions. Runs automatic duplicate detection.',
    inputSchema: {
      type: 'object',
      required: ['title'],
      properties: {
        title: { type: 'string', description: 'Crisp, actionable title.' },
        body: { type: 'string', description: 'Optional Markdown notes, context, file paths, or decisions.' },
        bucket: { type: 'string', enum: ['inbox', 'now', 'later'], description: 'Horizon: inbox (triage), now (active short-lived, injected into context), or later (long-lived parking lot). Default: inbox.' },
        priority: { type: 'string', enum: ['p0', 'p1', 'p2', 'p3'], description: 'Priority (p0 urgent .. p3 low). Default: p2.' },
        projectId: { type: 'string', description: 'Project ID or "all" for workspace-wide.' },
        customer: { type: 'string', description: 'Optional pilot customer or account tag (e.g. "Pilot · Acme Agency").' },
        tags: { type: 'array', items: { type: 'string' } },
        pinnedToContext: { type: 'boolean', description: 'Pin to top of wl_context_get activeTodos (only applies to bucket="now").' },
        ttlDays: { type: 'number', description: 'Days before anti-rot decay badge warns on "now" items (default: 7).' },
        checklist: { type: 'array', items: { type: 'string' }, description: 'Optional sub-checklist items.' },
        blockedBy: { type: 'array', items: { type: 'string' }, description: 'Optional IDs of blocking todos (e.g. ["TD-a1b2c3"]).' },
        linkedTaskId: { type: 'string', description: 'Optional wl-mcp task ID — auto-closes this todo when Refinery merges that task.' },
        linkedStoryId: { type: 'string', description: 'Optional wl-mcp story ID.' },
        sourceAgent: { type: 'string', description: 'Calling agent ID (e.g. antigravity, agy-vp, codex-primary).' },
        dedupe: { type: 'boolean', description: 'If true and a high-similarity open duplicate exists, return the existing item instead of creating a duplicate.' },
      },
    },
  },
  {
    name: 'wl_todo_update',
    description: 'Update an existing non-private To-Do or Note (move bucket, edit notes, toggle checklist items, link task ID, pin to context, or tag a pilot customer).',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string' },
        title: { type: 'string' },
        body: { type: 'string' },
        bucket: { type: 'string', enum: ['inbox', 'now', 'later'] },
        priority: { type: 'string', enum: ['p0', 'p1', 'p2', 'p3'] },
        projectId: { type: 'string' },
        customer: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
        pinnedToContext: { type: 'boolean' },
        ttlDays: { type: 'number' },
        checklist: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              text: { type: 'string' },
              done: { type: 'boolean' },
            },
          },
        },
        blockedBy: { type: 'array', items: { type: 'string' } },
        linkedTaskId: { type: 'string' },
        linkedStoryId: { type: 'string' },
      },
    },
  },
  {
    name: 'wl_todo_complete',
    description: 'Mark a non-private To-Do as completed (or reopen it), optionally recording a resolution note or commit SHA.',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string' },
        resolution: { type: 'string', description: 'Short note on how it was resolved.' },
        commitSha: { type: 'string', description: 'Optional git commit SHA.' },
        reopen: { type: 'boolean', description: 'Set true to reopen a completed todo.' },
        actor: { type: 'string' },
      },
    },
  },
  {
    name: 'wl_todo_snooze',
    description: 'Snooze a To-Do until Tomorrow, 3 Days, Next Week, Next Wave (auto-resurfaces on wave completion), a custom ISO date, or clear snooze.',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string' },
        preset: { type: 'string', enum: ['tomorrow', '3d', '1w', 'next_wave', 'clear'] },
        until: { type: 'string', description: 'Optional ISO 8601 timestamp when preset is omitted.' },
      },
    },
  },
  {
    name: 'wl_todo_promote',
    description: 'Promote a To-Do into an active Engineering Story (linked so Refinery merge auto-closes it), escalate to CTO mail, or move it into Now / Later.',
    inputSchema: {
      type: 'object',
      required: ['id', 'target'],
      properties: {
        id: { type: 'string' },
        target: { type: 'string', enum: ['story', 'cto', 'now', 'later'] },
        projectId: { type: 'string' },
        wave: { type: 'number' },
        paths: { type: 'array', items: { type: 'string' } },
        notes: { type: 'string' },
      },
    },
  },
  {
    name: 'wl_project_pulse_set',
    description: 'Post a Linear-style Project Health Pulse (On Track / At Risk / Off Track + crisp summary, highlights, blockers, next milestone) visible on Studio Overview and injected into project context.',
    inputSchema: {
      type: 'object',
      required: ['projectId', 'status', 'summary'],
      properties: {
        projectId: { type: 'string' },
        status: { type: 'string', enum: ['on_track', 'at_risk', 'off_track'] },
        summary: { type: 'string', description: '1-2 sentence executive health update.' },
        highlights: { type: 'array', items: { type: 'string' } },
        blockers: { type: 'array', items: { type: 'string' } },
        nextMilestone: { type: 'string' },
        author: { type: 'string' },
      },
    },
  },
  {
    name: 'wl_project_pulse_get',
    description: 'Fetch current Project Health Pulses (On Track / At Risk / Off Track) across all projects or a single project.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Optional project ID (omit for all projects).' },
      },
    },
  },
];

export const TODO_TOOL_NAMES = new Set(TODO_TOOLS.map((t) => t.name));

function tokenizeTitle(str) {
  const stop = new Set(['the', 'a', 'an', 'to', 'of', 'for', 'in', 'on', 'and', 'or', 'with', 'from', 'is', 'are', 'be', 'it', 'that', 'this', 'we', 'should']);
  const tokens = String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !stop.has(w));
  return new Set(tokens);
}

export function titleSimilarity(a, b) {
  const sa = tokenizeTitle(a);
  const sb = tokenizeTitle(b);
  if (!sa.size || !sb.size) return 0;
  let inter = 0;
  for (const w of sa) if (sb.has(w)) inter++;
  const union = sa.size + sb.size - inter;
  return union ? inter / union : 0;
}

function normalizeChecklist(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      if (typeof entry === 'string') {
        const text = entry.trim().slice(0, 300);
        if (!text) return null;
        return { id: 'chk-' + randomBytes(3).toString('hex'), text, done: false };
      }
      if (entry && typeof entry === 'object') {
        const text = String(entry.text || '').trim().slice(0, 300);
        if (!text) return null;
        return {
          id: String(entry.id || ('chk-' + randomBytes(3).toString('hex'))).slice(0, 32),
          text,
          done: Boolean(entry.done),
        };
      }
      return null;
    })
    .filter(Boolean)
    .slice(0, 50);
}

function normalizeTags(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const t of raw) {
    const clean = String(t || '').trim().slice(0, 40);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 12) break;
  }
  return out;
}

function defaultVisibilityForBucket(bucket) {
  if (bucket === 'personal') return 'private';
  if (bucket === 'now') return 'ai_active';
  return 'ai_searchable';
}

function computeDerived(item, nowMs = Date.now()) {
  const snoozedUntilMs = item.snoozedUntil ? Date.parse(item.snoozedUntil) : NaN;
  const isSnoozed = item.status === 'open' && (
    item.snoozeMode === 'next_wave' || (Number.isFinite(snoozedUntilMs) && snoozedUntilMs > nowMs)
  );
  const ttl = Number.isFinite(Number(item.ttlDays)) && Number(item.ttlDays) > 0 ? Number(item.ttlDays) : 7;
  const refTs = Date.parse(item.bucketChangedAt || item.refreshedAt || item.createdAt || '') || nowMs;
  const ageDays = Math.max(0, Math.floor((nowMs - refTs) / DAY_MS));
  const isStale = item.status === 'open' && item.bucket === 'now' && !isSnoozed && ageDays >= ttl;
  const checklist = Array.isArray(item.checklist) ? item.checklist : [];
  const checklistDone = checklist.filter((c) => c.done).length;
  const checklistTotal = checklist.length;
  return {
    ...item,
    isSnoozed,
    ageDays,
    isStale,
    checklistDone,
    checklistTotal,
  };
}

export function formatTodoMarkdown(item) {
  const lines = [];
  lines.push(`# ${item.title || item.id}`);
  lines.push('');
  const meta = [
    `**ID:** \`${item.id}\``,
    `**Horizon:** ${item.bucket === 'now' ? 'Now (Short-Lived)' : item.bucket === 'later' ? 'Later (Long-Lived)' : item.bucket === 'personal' ? 'Personal & Notes' : 'Inbox / Triage'}`,
    `**Priority:** ${String(item.priority || 'p2').toUpperCase()}`,
    `**Status:** ${item.status === 'done' ? 'Done' : item.isSnoozed ? 'Snoozed' : 'Open'}`,
    `**Project:** ${item.projectId && item.projectId !== 'all' ? item.projectId : 'All Projects'}`,
    `**AI Visibility:** ${item.visibility === 'private' ? 'Private (Human Only)' : item.visibility === 'ai_active' ? 'AI Active (Context Injected)' : 'AI Searchable'}`,
  ];
  if (item.customer) meta.push(`**Customer / Pilot:** ${item.customer}`);
  if (item.linkedTaskId) meta.push(`**Linked Task:** \`${item.linkedTaskId}\``);
  if (item.linkedStoryId) meta.push(`**Linked Story:** \`${item.linkedStoryId}\``);
  if (item.completedCommitSha) meta.push(`**Merged Commit:** \`${item.completedCommitSha}\``);
  lines.push(meta.join(' · '));
  lines.push('');

  if (item.body && item.body.trim()) {
    lines.push('## Notes');
    lines.push('');
    lines.push(item.body.trim());
    lines.push('');
  }

  if (Array.isArray(item.checklist) && item.checklist.length) {
    const doneCount = item.checklist.filter((c) => c.done).length;
    lines.push(`## Checklist (${doneCount}/${item.checklist.length})`);
    lines.push('');
    for (const c of item.checklist) {
      lines.push(`- [${c.done ? 'x' : ' '}] ${c.text}`);
    }
    lines.push('');
  }

  if (Array.isArray(item.blockedBy) && item.blockedBy.length) {
    lines.push('## Blocked By');
    lines.push('');
    for (const b of item.blockedBy) lines.push(`- \`${b}\``);
    lines.push('');
  }

  if (item.resolution) {
    lines.push('## Resolution');
    lines.push('');
    lines.push(item.resolution);
    lines.push('');
  }

  return lines.join('\n');
}

export function createTodoStore({ dataDir, mcpPlane = null } = {}) {
  const dir = dataDir || join(process.env.HOME || '/tmp', '.wl', 'mcp');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'todos.json');

  function loadRaw() {
    if (!existsSync(file)) return { version: 1, items: [], pulses: {} };
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8'));
      return {
        version: 1,
        items: Array.isArray(parsed.items) ? parsed.items : [],
        pulses: parsed.pulses && typeof parsed.pulses === 'object' ? parsed.pulses : {},
      };
    } catch {
      return { version: 1, items: [], pulses: {} };
    }
  }

  function saveRaw(data) {
    const tmp = `${file}.${process.pid}.${randomBytes(3).toString('hex')}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
    renameSync(tmp, file);
  }

  function loadAndUnsnooze() {
    const data = loadRaw();
    const nowMs = Date.now();
    let changed = false;
    for (const item of data.items) {
      if (item.status === 'open' && item.snoozedUntil && item.snoozeMode !== 'next_wave') {
        const untilMs = Date.parse(item.snoozedUntil);
        if (Number.isFinite(untilMs) && untilMs <= nowMs) {
          item.snoozedUntil = null;
          item.snoozeMode = null;
          item.resurfacedAt = new Date(nowMs).toISOString();
          item.updatedAt = item.resurfacedAt;
          changed = true;
        }
      }
    }
    if (changed) saveRaw(data);
    return data;
  }

  function findSimilarOpen(items, title, excludeId = null) {
    const matches = [];
    for (const it of items) {
      if (it.status !== 'open' || it.id === excludeId) continue;
      const sim = titleSimilarity(title, it.title);
      if (sim >= 0.72) {
        matches.push({ id: it.id, title: it.title, bucket: it.bucket, similarity: Number(sim.toFixed(2)) });
      }
    }
    return matches.sort((a, b) => b.similarity - a.similarity).slice(0, 3);
  }

  function listTodos(opts = {}) {
    const data = loadAndUnsnooze();
    const forAgent = Boolean(opts.forAgent);
    const bucket = opts.bucket && opts.bucket !== 'all' ? String(opts.bucket) : null;
    const status = opts.status || 'open';
    const projectId = opts.projectId && opts.projectId !== 'all' && opts.projectId !== 'default' ? String(opts.projectId) : null;
    const customerQ = opts.customer ? String(opts.customer).trim().toLowerCase() : '';
    const q = opts.query ? String(opts.query).trim().toLowerCase() : '';
    const includeSnoozed = Boolean(opts.includeSnoozed);
    const limit = Math.min(Math.max(Number(opts.limit) || 200, 1), 500);
    const nowMs = Date.now();

    // First compute visible base pool (for counts across buckets)
    const visibleAll = data.items
      .filter((it) => {
        if (forAgent && it.visibility === 'private') return false;
        if (projectId && it.projectId && it.projectId !== 'all' && it.projectId !== projectId) return false;
        return true;
      })
      .map((it) => computeDerived(it, nowMs));

    const counts = {
      inbox: 0,
      now: 0,
      later: 0,
      personal: 0,
      snoozed: 0,
      stale: 0,
      done: 0,
      pilot: 0,
      openTotal: 0,
    };
    const customersSet = new Set();

    for (const it of visibleAll) {
      if (it.customer) customersSet.add(it.customer);
      if (it.status === 'done') {
        counts.done++;
        continue;
      }
      if (it.isSnoozed) {
        counts.snoozed++;
        continue;
      }
      counts.openTotal++;
      if (counts[it.bucket] !== undefined) counts[it.bucket]++;
      if (it.isStale) counts.stale++;
      if (it.customer) counts.pilot++;
    }

    const filtered = visibleAll.filter((it) => {
      if (status === 'open' && it.status !== 'open') return false;
      if (status === 'done' && it.status !== 'done') return false;
      if (bucket && it.bucket !== bucket) return false;
      if (!includeSnoozed && it.isSnoozed && status !== 'done') return false;
      if (customerQ) {
        if (customerQ === '__any__') {
          if (!it.customer) return false;
        } else if (!String(it.customer || '').toLowerCase().includes(customerQ)) {
          return false;
        }
      }
      if (q) {
        const hay = `${it.id} ${it.title} ${it.body || ''} ${it.customer || ''} ${(it.tags || []).join(' ')} ${it.linkedTaskId || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
      if (Boolean(a.pinnedToContext) !== Boolean(b.pinnedToContext)) return a.pinnedToContext ? -1 : 1;
      const pa = PRIORITY_RANK[a.priority] ?? 2;
      const pb = PRIORITY_RANK[b.priority] ?? 2;
      if (pa !== pb) return pa - pb;
      return Date.parse(b.updatedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.createdAt || 0);
    });

    return {
      ok: true,
      todos: filtered.slice(0, limit),
      total: filtered.length,
      counts,
      customers: [...customersSet].sort((a, b) => a.localeCompare(b)),
    };
  }

  function getTodo(id, { forAgent = false } = {}) {
    const data = loadAndUnsnooze();
    const item = data.items.find((x) => x.id === id);
    if (!item) return null;
    if (forAgent && item.visibility === 'private') return null;
    return computeDerived(item);
  }

  function createTodo(input = {}, { forAgent = false } = {}) {
    const title = String(input.title || '').trim().slice(0, 260);
    if (!title) return { ok: false, error: 'Title is required' };

    const rawBucket = String(input.bucket || 'inbox').toLowerCase();
    let bucket = VALID_BUCKETS.has(rawBucket) ? rawBucket : 'inbox';
    if (forAgent && bucket === 'personal') bucket = 'inbox';

    const rawPriority = String(input.priority || 'p2').toLowerCase();
    const priority = VALID_PRIORITIES.has(rawPriority) ? rawPriority : 'p2';

    const rawVis = String(input.visibility || '').toLowerCase();
    let visibility = VALID_VISIBILITIES.has(rawVis) ? rawVis : defaultVisibilityForBucket(bucket);
    if (forAgent && visibility === 'private') visibility = 'ai_searchable';

    const data = loadAndUnsnooze();
    const similar = findSimilarOpen(
      forAgent ? data.items.filter((x) => x.visibility !== 'private') : data.items,
      title,
    );

    if (input.dedupe && similar.length > 0) {
      const existing = data.items.find((x) => x.id === similar[0].id);
      return {
        ok: true,
        deduplicated: true,
        todo: computeDerived(existing),
        similarItems: similar,
      };
    }

    const now = new Date().toISOString();
    const todo = {
      id: 'TD-' + randomBytes(3).toString('hex'),
      title,
      body: String(input.body || '').slice(0, 32000),
      bucket,
      priority,
      status: 'open',
      projectId: input.projectId && input.projectId !== 'default' ? String(input.projectId).trim().slice(0, 80) : 'all',
      customer: input.customer ? String(input.customer).trim().slice(0, 100) : '',
      tags: normalizeTags(input.tags),
      visibility,
      pinnedToContext: Boolean(input.pinnedToContext) && visibility !== 'private',
      ttlDays: Number.isFinite(Number(input.ttlDays)) && Number(input.ttlDays) > 0 ? Math.min(90, Math.round(Number(input.ttlDays))) : 7,
      isNote: Boolean(input.isNote || (bucket === 'personal' && String(input.body || '').length > 120)),
      checklist: normalizeChecklist(input.checklist),
      blockedBy: Array.isArray(input.blockedBy) ? [...new Set(input.blockedBy.map((s) => String(s || '').trim()).filter(Boolean))].slice(0, 10) : [],
      linkedTaskId: input.linkedTaskId ? String(input.linkedTaskId).trim().slice(0, 80) : null,
      linkedStoryId: input.linkedStoryId ? String(input.linkedStoryId).trim().slice(0, 80) : null,
      sourceRef: input.sourceRef && typeof input.sourceRef === 'object' ? input.sourceRef : null,
      sourceAgent: input.sourceAgent ? String(input.sourceAgent).trim().slice(0, 60) : (forAgent ? 'agent' : 'founder'),
      snoozedUntil: null,
      snoozeMode: null,
      resurfacedAt: null,
      completedAt: null,
      completedBy: null,
      completedCommitSha: null,
      autoClosedByMerge: false,
      resolution: '',
      bucketChangedAt: now,
      refreshedAt: now,
      createdAt: now,
      updatedAt: now,
    };

    data.items.unshift(todo);
    saveRaw(data);
    return {
      ok: true,
      todo: computeDerived(todo),
      duplicateWarning: similar.length > 0 ? `Similar open item already exists: ${similar[0].id} ("${similar[0].title}")` : null,
      similarItems: similar,
    };
  }

  function updateTodo(id, patch = {}, { forAgent = false } = {}) {
    const data = loadAndUnsnooze();
    const item = data.items.find((x) => x.id === id);
    if (!item) return { ok: false, error: `Todo not found: ${id}` };
    if (forAgent && item.visibility === 'private') return { ok: false, error: 'Cannot access private founder item' };

    const now = new Date().toISOString();
    if (patch.title !== undefined) {
      const t = String(patch.title || '').trim().slice(0, 260);
      if (t) item.title = t;
    }
    if (patch.body !== undefined) item.body = String(patch.body || '').slice(0, 32000);
    if (patch.bucket !== undefined && VALID_BUCKETS.has(String(patch.bucket))) {
      const nextB = String(patch.bucket);
      if (!(forAgent && nextB === 'personal')) {
        if (item.bucket !== nextB) {
          item.bucket = nextB;
          item.bucketChangedAt = now;
          // Auto-align default visibility ONLY if caller did not pass explicit visibility
          if (patch.visibility === undefined) {
            if (nextB === 'personal') {
              item.visibility = 'private';
              item.pinnedToContext = false;
            } else if (nextB === 'now' && item.visibility === 'ai_searchable') {
              item.visibility = 'ai_active';
            }
          }
        }
      }
    }
    if (patch.priority !== undefined && VALID_PRIORITIES.has(String(patch.priority))) {
      item.priority = String(patch.priority);
    }
    if (patch.projectId !== undefined) {
      item.projectId = patch.projectId && patch.projectId !== 'default' ? String(patch.projectId).trim().slice(0, 80) : 'all';
    }
    if (patch.customer !== undefined) item.customer = String(patch.customer || '').trim().slice(0, 100);
    if (patch.tags !== undefined) item.tags = normalizeTags(patch.tags);
    if (patch.visibility !== undefined && VALID_VISIBILITIES.has(String(patch.visibility))) {
      if (!(forAgent && patch.visibility === 'private')) {
        item.visibility = String(patch.visibility);
        if (item.visibility === 'private') item.pinnedToContext = false;
      }
    }
    if (patch.pinnedToContext !== undefined) {
      item.pinnedToContext = Boolean(patch.pinnedToContext) && item.visibility !== 'private';
    }
    if (patch.ttlDays !== undefined && Number.isFinite(Number(patch.ttlDays)) && Number(patch.ttlDays) > 0) {
      item.ttlDays = Math.min(90, Math.round(Number(patch.ttlDays)));
    }
    if (patch.keepFresh) {
      item.bucketChangedAt = now;
      item.refreshedAt = now;
    }
    if (patch.isNote !== undefined) item.isNote = Boolean(patch.isNote);
    if (patch.checklist !== undefined) item.checklist = normalizeChecklist(patch.checklist);
    if (patch.blockedBy !== undefined && Array.isArray(patch.blockedBy)) {
      item.blockedBy = [...new Set(patch.blockedBy.map((s) => String(s || '').trim()).filter((x) => x && x !== id))].slice(0, 10);
    }
    if (patch.linkedTaskId !== undefined) item.linkedTaskId = patch.linkedTaskId ? String(patch.linkedTaskId).trim().slice(0, 80) : null;
    if (patch.linkedStoryId !== undefined) item.linkedStoryId = patch.linkedStoryId ? String(patch.linkedStoryId).trim().slice(0, 80) : null;
    if (patch.status === 'done' && item.status !== 'done') {
      item.status = 'done';
      item.completedAt = now;
      item.snoozedUntil = null;
      item.snoozeMode = null;
    } else if (patch.status === 'open' && item.status !== 'open') {
      item.status = 'open';
      item.completedAt = null;
      item.autoClosedByMerge = false;
    }

    item.updatedAt = now;
    saveRaw(data);
    return { ok: true, todo: computeDerived(item) };
  }

  function completeTodo(id, { resolution = '', commitSha = null, reopen = false, actor = 'founder', autoClosedByMerge = false } = {}, { forAgent = false } = {}) {
    const data = loadAndUnsnooze();
    const item = data.items.find((x) => x.id === id);
    if (!item) return { ok: false, error: `Todo not found: ${id}` };
    if (forAgent && item.visibility === 'private') return { ok: false, error: 'Cannot access private founder item' };

    const now = new Date().toISOString();
    if (reopen) {
      item.status = 'open';
      item.completedAt = null;
      item.completedBy = null;
      item.autoClosedByMerge = false;
      item.bucketChangedAt = now;
    } else {
      item.status = 'done';
      item.completedAt = now;
      item.completedBy = String(actor || 'founder').slice(0, 60);
      item.snoozedUntil = null;
      item.snoozeMode = null;
      item.autoClosedByMerge = Boolean(autoClosedByMerge);
      if (resolution) item.resolution = String(resolution).slice(0, 1000);
      if (commitSha) item.completedCommitSha = String(commitSha).slice(0, 40);
    }
    item.updatedAt = now;
    saveRaw(data);
    return { ok: true, todo: computeDerived(item) };
  }

  function snoozeTodo(id, { preset = null, until = null } = {}, { forAgent = false } = {}) {
    const data = loadAndUnsnooze();
    const item = data.items.find((x) => x.id === id);
    if (!item) return { ok: false, error: `Todo not found: ${id}` };
    if (forAgent && item.visibility === 'private') return { ok: false, error: 'Cannot access private founder item' };

    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    if (preset === 'clear' || (!preset && !until)) {
      item.snoozedUntil = null;
      item.snoozeMode = null;
      item.resurfacedAt = now;
    } else if (preset === 'next_wave') {
      item.snoozeMode = 'next_wave';
      item.snoozedUntil = null;
      item.status = 'open';
    } else {
      let targetMs = NaN;
      if (preset === 'tomorrow') {
        const d = new Date(nowMs + DAY_MS);
        d.setHours(9, 0, 0, 0);
        targetMs = d.getTime();
      } else if (preset === '3d') {
        targetMs = nowMs + 3 * DAY_MS;
      } else if (preset === '1w') {
        targetMs = nowMs + 7 * DAY_MS;
      } else if (until) {
        targetMs = Date.parse(until);
      }
      if (!Number.isFinite(targetMs) || targetMs <= nowMs) {
        return { ok: false, error: 'Invalid snooze target time' };
      }
      item.snoozeMode = preset || 'custom';
      item.snoozedUntil = new Date(targetMs).toISOString();
      item.status = 'open';
    }
    item.updatedAt = now;
    saveRaw(data);
    return { ok: true, todo: computeDerived(item) };
  }

  function deleteTodo(id) {
    const data = loadAndUnsnooze();
    const idx = data.items.findIndex((x) => x.id === id);
    if (idx === -1) return { ok: false, error: `Todo not found: ${id}` };
    const [removed] = data.items.splice(idx, 1);
    saveRaw(data);
    return { ok: true, deleted: removed.id };
  }

  function autoCloseByTask(taskId, { commitSha = null, storyId = null } = {}) {
    if (!taskId && !storyId) return { ok: true, closedIds: [] };
    const data = loadAndUnsnooze();
    const now = new Date().toISOString();
    const closedIds = [];
    for (const item of data.items) {
      if (item.status !== 'open') continue;
      if ((taskId && item.linkedTaskId === taskId) || (storyId && !item.linkedTaskId && item.linkedStoryId === storyId)) {
        item.status = 'done';
        item.completedAt = now;
        item.completedBy = 'refinery';
        item.completedCommitSha = commitSha ? String(commitSha).slice(0, 40) : null;
        item.autoClosedByMerge = true;
        item.snoozedUntil = null;
        item.snoozeMode = null;
        item.resolution = `Auto-closed by Refinery when ${taskId || storyId} merged cleanly${commitSha ? ` @ ${String(commitSha).slice(0, 8)}` : ''}.`;
        item.updatedAt = now;
        closedIds.push(item.id);
      }
    }
    if (closedIds.length) saveRaw(data);
    return { ok: true, closedIds };
  }

  function resurfaceNextWave(projectId = null) {
    const data = loadAndUnsnooze();
    const now = new Date().toISOString();
    const resurfacedIds = [];
    for (const item of data.items) {
      if (item.status === 'open' && item.snoozeMode === 'next_wave') {
        if (!projectId || !item.projectId || item.projectId === 'all' || item.projectId === projectId) {
          item.snoozeMode = null;
          item.snoozedUntil = null;
          item.resurfacedAt = now;
          item.updatedAt = now;
          resurfacedIds.push(item.id);
        }
      }
    }
    if (resurfacedIds.length) saveRaw(data);
    return { ok: true, resurfacedIds };
  }

  function promoteTodo(id, { target = 'now', projectId = null, wave = null, paths = [], notes = '' } = {}, { forAgent = false } = {}) {
    const data = loadAndUnsnooze();
    const item = data.items.find((x) => x.id === id);
    if (!item) return { ok: false, error: `Todo not found: ${id}` };
    if (forAgent && item.visibility === 'private') return { ok: false, error: 'Cannot access private founder item' };

    const effProjectId = projectId || (item.projectId && item.projectId !== 'all' ? item.projectId : 'default');
    const now = new Date().toISOString();

    if (target === 'now' || target === 'later') {
      item.bucket = target;
      item.bucketChangedAt = now;
      item.snoozedUntil = null;
      item.snoozeMode = null;
      if (target === 'now' && item.visibility === 'ai_searchable') item.visibility = 'ai_active';
      item.updatedAt = now;
      saveRaw(data);
      return { ok: true, target, todo: computeDerived(item) };
    }

    if (target === 'story') {
      if (!mcpPlane) return { ok: false, error: 'MCP control plane unavailable' };
      const checklistLines = (item.checklist || []).map((c) => `- [${c.done ? 'x' : ' '}] ${c.text}`).join('\n');
      const desc = [
        item.body || '',
        checklistLines ? `\nChecklist:\n${checklistLines}` : '',
        item.customer ? `\nCustomer / Pilot: ${item.customer}` : '',
        notes ? `\nFounder notes: ${notes}` : '',
        `\nOrigin Studio To-Do: ${item.id}`,
      ].filter(Boolean).join('\n').trim();
      const created = mcpPlane.callTool('wl_story_create', {
        projectId: effProjectId,
        title: item.title,
        why: item.customer ? `Customer/Pilot priority (${item.customer}) promoted from Studio To-Do ${item.id}.` : `Promoted from Studio To-Do ${item.id}.`,
        lane: 'fast_track',
        ...(wave != null ? { wave: Number(wave) } : {}),
        tasks: [{
          title: item.title,
          description: desc,
          paths: Array.isArray(paths) ? paths : [],
          acceptanceCriteria: (item.checklist || []).map((c) => c.text),
        }],
      });
      const storyId = created?.story?.id || null;
      const taskId = created?.tasks?.[0]?.id || null;
      item.linkedStoryId = storyId;
      item.linkedTaskId = taskId;
      item.bucket = 'now';
      item.bucketChangedAt = now;
      if (item.visibility === 'private') item.visibility = 'ai_active';
      item.updatedAt = now;
      saveRaw(data);
      return { ok: true, target: 'story', story: created.story, tasks: created.tasks, todo: computeDerived(item) };
    }

    if (target === 'cto') {
      if (!mcpPlane) return { ok: false, error: 'MCP control plane unavailable' };
      const state = mcpPlane.load();
      const ctoId = state.fleet?.roles?.ctoAgentId || 'antigravity';
      const mailBody = [
        `[STUDIO TO-DO · ${item.id}] ${item.title}`,
        item.customer ? `Customer/Pilot: ${item.customer}` : null,
        `Priority: ${String(item.priority || 'p2').toUpperCase()} | Project: ${effProjectId}`,
        item.body ? `\nNotes:\n${item.body.slice(0, 1100)}` : null,
        (item.checklist || []).length ? `\nChecklist:\n${item.checklist.map((c) => `- [${c.done ? 'x' : ' '}] ${c.text}`).join('\n')}` : null,
        notes ? `\nFounder note: ${notes}` : null,
        `\nDocs Artboard: /api/todos/${item.id}/doc`,
      ].filter(Boolean).join('\n').slice(0, 1950);
      const mail = mcpPlane.callTool('wl_mail_send', {
        from: 'owner-todos',
        to: ctoId,
        projectId: effProjectId,
        subject: `To-Do ${item.id}: ${item.title.slice(0, 90)}`,
        body: mailBody,
        urgent: item.priority === 'p0',
      });
      if (item.bucket === 'inbox') {
        item.bucket = 'now';
        item.bucketChangedAt = now;
      }
      if (item.visibility === 'private') item.visibility = 'ai_active';
      item.updatedAt = now;
      saveRaw(data);
      return { ok: true, target: 'cto', mail, todo: computeDerived(item) };
    }

    return { ok: false, error: `Unsupported promote target: ${target}` };
  }

  /**
   * Smart Anti-Rot Injection for `wl_context_get`:
   * Strictly ONLY open, non-snoozed, non-private items in `bucket === 'now'`,
   * pinned first, hard-capped at `maxItems` (default 10).
   */
  function getActiveContextTodos({ projectId = null, maxItems = 10 } = {}) {
    const res = listTodos({
      forAgent: true,
      bucket: 'now',
      status: 'open',
      projectId,
      includeSnoozed: false,
      limit: maxItems,
    });
    return (res.todos || []).slice(0, maxItems).map((t) => ({
      id: t.id,
      title: t.title,
      priority: t.priority,
      projectId: t.projectId,
      ...(t.customer ? { customer: t.customer } : {}),
      ...(t.pinnedToContext ? { pinned: true } : {}),
      ...(t.linkedTaskId ? { linkedTaskId: t.linkedTaskId } : {}),
      ...(t.checklistTotal ? { checklist: `${t.checklistDone}/${t.checklistTotal}` } : {}),
      ...(t.blockedBy?.length ? { blockedBy: t.blockedBy } : {}),
      ...(t.isStale ? { staleDays: t.ageDays } : {}),
    }));
  }

  // ─── Project Health Pulses (On Track / At Risk / Off Track) ───
  function setProjectPulse({ projectId, status = 'on_track', summary = '', highlights = [], blockers = [], nextMilestone = '', author = 'founder' } = {}) {
    const pid = String(projectId || '').trim();
    if (!pid) return { ok: false, error: 'projectId is required' };
    const cleanStatus = VALID_PULSE_STATUS.has(String(status)) ? String(status) : 'on_track';
    const cleanSummary = String(summary || '').trim().slice(0, 1200);
    if (!cleanSummary) return { ok: false, error: 'summary is required' };

    const data = loadRaw();
    const now = new Date().toISOString();
    const prev = data.pulses[pid] || null;
    const history = Array.isArray(prev?.history) ? [...prev.history] : [];
    if (prev && prev.summary) {
      history.unshift({
        status: prev.status,
        summary: prev.summary,
        author: prev.author,
        updatedAt: prev.updatedAt,
      });
    }
    const pulse = {
      projectId: pid,
      status: cleanStatus,
      summary: cleanSummary,
      highlights: Array.isArray(highlights) ? highlights.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 8) : [],
      blockers: Array.isArray(blockers) ? blockers.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 8) : [],
      nextMilestone: String(nextMilestone || '').trim().slice(0, 240),
      author: String(author || 'founder').trim().slice(0, 60),
      updatedAt: now,
      history: history.slice(0, 10),
    };
    data.pulses[pid] = pulse;
    saveRaw(data);
    return { ok: true, pulse };
  }

  function listProjectPulses({ projectId = null } = {}) {
    const data = loadRaw();
    const state = mcpPlane ? mcpPlane.load() : { projects: [], tasks: [], fleet: {} };
    const projects = state.projects || [];
    const tasks = state.tasks || [];
    const activeWaves = state.fleet?.activeWaveByProject || {};
    const byId = new Map();
    for (const p of projects) {
      const pTasks = tasks.filter((t) => (t.projectId || 'default') === p.id);
      const openTasks = pTasks.filter((t) => !['closed', 'merged', 'done'].includes(t.status)).length;
      byId.set(p.id, {
        projectId: p.id,
        projectName: p.name || p.id,
        openTasks,
        totalTasks: pTasks.length,
        activeWave: activeWaves[p.id] || null,
        isActive: openTasks > 0 || Boolean(data.pulses[p.id]),
        pulse: data.pulses[p.id] || null,
      });
    }
    for (const [pid, pulse] of Object.entries(data.pulses || {})) {
      if (!byId.has(pid)) {
        byId.set(pid, {
          projectId: pid,
          projectName: pid,
          openTasks: 0,
          totalTasks: 0,
          activeWave: activeWaves[pid] || null,
          isActive: true,
          pulse,
        });
      }
    }
    let rows = [...byId.values()];
    if (projectId && projectId !== 'all') {
      rows = rows.filter((r) => r.projectId === projectId);
    }
    return {
      ok: true,
      pulses: rows,
    };
  }

  return {
    file,
    listTodos,
    getTodo,
    createTodo,
    updateTodo,
    completeTodo,
    snoozeTodo,
    deleteTodo,
    promoteTodo,
    autoCloseByTask,
    resurfaceNextWave,
    getActiveContextTodos,
    setProjectPulse,
    listProjectPulses,
    formatTodoMarkdown,
  };
}

export function handleTodoToolCall({ name, args = {}, plane }) {
  const store = plane._todoStore || (plane._todoStore = createTodoStore({ dataDir: plane.dataDir, mcpPlane: plane }));
  switch (name) {
    case 'wl_todo_list':
      return store.listTodos({ ...args, forAgent: true });
    case 'wl_todo_add':
      return store.createTodo(args, { forAgent: true });
    case 'wl_todo_update':
      return store.updateTodo(args.id, args, { forAgent: true });
    case 'wl_todo_complete':
      return store.completeTodo(args.id, args, { forAgent: true });
    case 'wl_todo_snooze':
      return store.snoozeTodo(args.id, args, { forAgent: true });
    case 'wl_todo_promote':
      return store.promoteTodo(args.id, args, { forAgent: true });
    case 'wl_project_pulse_set':
      return store.setProjectPulse({ ...args, author: args.author || 'agent' });
    case 'wl_project_pulse_get':
      return store.listProjectPulses({ projectId: args.projectId || null });
    default:
      throw new Error(`Unknown todo MCP tool: ${name}`);
  }
}
