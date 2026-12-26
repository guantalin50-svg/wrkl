/**
 * Layer 0 Deterministic Repo Truth Map & Read-Only Multi-Turn Code Investigator Toolbelt.
 *
 * Built for 300k–500k+ LOC monorepos so Builder Advisories NEVER hallucinate "not implemented"
 * when a route, table, UI screen, MCP tool, or test already exists elsewhere in the codebase:
 *  - Zero LLM tokens for Layer 0: runs locally in <2s, cached per git HEAD SHA in `.wrkl/brain/repo-truth.json`.
 *  - Strictly read-only, bounded toolbelt for multi-turn investigators & Red-Team verification:
 *      rg_search | list_files | read_outline | read_lines | git_log_path
 *  - Never reads `.env*`, keys, or paths outside `repoDir`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';

const SCAN_ROOTS = ['app-packages', 'capabilities', 'packages', 'apps', 'src'];
const IGNORE_DIRS = new Set(['node_modules', '.git', '.next', 'dist', 'build', 'coverage', '.wrkl', '.turbo', 'tmp', '.worktrees']);
const CODE_EXTS = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs', '.jsx', '.json', '.md', '.sql', '.css', '.sh', '.py']);

function safeRepoPath(repoDir, relPath) {
  const clean = String(relPath || '').replace(/^\/+/, '').trim();
  if (!clean) return null;
  if (/(^|\/)\.env(\.|$)/i.test(clean) || /\.(pem|key|p12|pfx)$/i.test(clean)) return null;
  const base = resolve(repoDir);
  const full = resolve(base, clean);
  if (full !== base && !full.startsWith(base + '/')) return null;
  return existsSync(full) ? full : null;
}

function getGitHead(repoDir) {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: repoDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 2500,
    }).trim();
  } catch {
    return 'no-git';
  }
}

function listAllRepoFiles(repoDir) {
  try {
    const roots = SCAN_ROOTS.filter((r) => existsSync(join(repoDir, r)));
    if (roots.length) {
      const out = execFileSync('git', ['ls-files', '--', ...roots], {
        cwd: repoDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 24 * 1024 * 1024, timeout: 6000,
      });
      const files = out.split('\n').map((s) => s.trim()).filter((rel) => {
        if (!rel || /(^|\/)\.env/i.test(rel)) return false;
        if (rel.split('/').some((p) => IGNORE_DIRS.has(p))) return false;
        return CODE_EXTS.has(extname(rel).toLowerCase());
      });
      if (files.length) return files;
    }
  } catch { /* fall back to walk */ }

  const out = [];
  const roots = SCAN_ROOTS.map((d) => join(repoDir, d)).filter((d) => existsSync(d));
  if (!roots.length) roots.push(repoDir);
  const walk = (dir, depth = 0) => {
    if (depth > 7 || out.length >= 12000) return;
    let names = [];
    try { names = readdirSync(dir); } catch { return; }
    for (const name of names) {
      if (out.length >= 12000) break;
      if (IGNORE_DIRS.has(name) || name.startsWith('.')) continue;
      const full = join(dir, name);
      let st;
      try { st = statSync(full); } catch { continue; }
      if (st.isDirectory()) walk(full, depth + 1);
      else if (CODE_EXTS.has(extname(name).toLowerCase()) && st.size <= 350_000) {
        out.push(relative(repoDir, full));
      }
    }
  };
  for (const r of roots) walk(r, 0);
  return out;
}

function pkgKeyFor(rel) {
  const p = String(rel || '').split('/');
  if (['app-packages', 'capabilities', 'packages', 'apps'].includes(p[0]) && p[1]) return `${p[0]}/${p[1]}`;
  if (p[0] === 'src' && p[1]) return `src/${p[1]}`;
  return p[0] || 'root';
}

/**
 * Layer 0 — Build (or load cached by git HEAD) a deterministic structural truth map
 * covering packages, API routes, Next.js pages, DB tables, MCP tools, contracts,
 * recent merged commits, and active docs/decisions.
 */
export function buildRepoTruthMap(repoDir, { cacheDir = null, force = false } = {}) {
  if (!repoDir || !existsSync(repoDir)) {
    return { available: false, head: 'none', packages: [], apiRoutes: [], webPages: [], dbTables: [], mcpTools: [], contracts: [], recentCommits: [] };
  }
  const head = getGitHead(repoDir);
  const cachePath = cacheDir ? join(cacheDir, 'repo-truth.json') : null;
  if (!force && cachePath && existsSync(cachePath)) {
    try {
      const cached = JSON.parse(readFileSync(cachePath, 'utf8'));
      if (cached && cached.head === head && cached.version === 1) return cached;
    } catch { /* rebuild */ }
  }

  const allFiles = listAllRepoFiles(repoDir);
  const pkgMap = new Map();
  const webPages = [];
  const apiRoutes = [];
  const dbTables = [];
  const mcpTools = [];
  const contracts = [];
  const seenApi = new Set();
  const seenTables = new Set();
  const seenMcp = new Set();

  let totalBytes = 0;
  let testFilesCount = 0;

  for (const rel of allFiles) {
    const pk = pkgKeyFor(rel);
    if (!pkgMap.has(pk)) pkgMap.set(pk, { pkg: pk, files: 0, testFiles: 0, approxLines: 0, entrypoints: [] });
    const entry = pkgMap.get(pk);
    entry.files++;

    const isTest = /(^|\/)(test|tests|__tests__|e2e)\/|\.(test|spec)\.[a-z]+$/i.test(rel);
    if (isTest) { entry.testFiles++; testFilesCount++; }

    const full = join(repoDir, rel);
    let st;
    try { st = statSync(full); } catch { continue; }
    if (!st.isFile() || st.size > 350_000) continue;
    totalBytes += st.size;
    entry.approxLines += Math.round(st.size / 38);

    if (/\/src\/(index|server|app|main)\.(ts|tsx|js|mjs)$/.test(rel) && entry.entrypoints.length < 3) {
      entry.entrypoints.push(rel);
    }

    // Web pages (Next.js App Router / Pages / Studio views)
    if (/(?:apps\/web\/src\/app\/.*\/page\.tsx|apps\/web\/app\/.*\/page\.tsx|apps\/web\/src\/routes\/.*\.tsx)$/.test(rel)) {
      const route = rel
        .replace(/^apps\/web\/(?:src\/)?app/, '')
        .replace(/\/page\.tsx$/, '') || '/';
      webPages.push({ route, file: rel });
    }

    // Contracts inventory
    if (/^packages\/contracts\/src\/[A-Za-z0-9_-]+\.ts$/.test(rel) && !rel.endsWith('index.ts')) {
      contracts.push(rel);
    }

    // Read selective high-signal files for routes, tables, and MCP tools
    const shouldScanApi = !isTest && /(?:apps\/api\/src\/|src\/(?:studio|departments)\/).*\.(ts|js|mjs)$/.test(rel);
    const shouldScanSql = /\.sql$/i.test(rel) || (!isTest && /migrat|schema/i.test(rel) && /\.(ts|js|mjs|sql)$/.test(rel));
    const shouldScanMcp = !isTest && /mcp|cxo-tools|tools/i.test(rel) && /\.(ts|js|mjs)$/.test(rel);

    if (!shouldScanApi && !shouldScanSql && !shouldScanMcp) continue;
    let text = '';
    try { text = readFileSync(full, 'utf8'); } catch { continue; }

    if (shouldScanApi && apiRoutes.length < 220) {
      const reRoute = /\b(?:app|router|fastify|server)\.(get|post|put|patch|delete)\s*\(\s*['"`]([^'"`\n]{2,110})['"`]|pathname\s*===\s*['"`](\/api\/[^'"`\n]{1,90})['"`]/g;
      let m;
      while ((m = reRoute.exec(text)) !== null && apiRoutes.length < 220) {
        const method = (m[1] || 'ROUTE').toUpperCase();
        const pathStr = m[2] || m[3];
        const key = `${method} ${pathStr}`;
        if (!seenApi.has(key)) {
          seenApi.add(key);
          apiRoutes.push({ method, path: pathStr, file: rel });
        }
      }
    }

    if (shouldScanSql && dbTables.length < 180) {
      const reTbl = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?["`]?([a-zA-Z0-9_]+)["`]?/gi;
      let m;
      while ((m = reTbl.exec(text)) !== null && dbTables.length < 180) {
        const tbl = m[1].toLowerCase();
        if (!seenTables.has(tbl)) {
          seenTables.add(tbl);
          dbTables.push({ table: tbl, file: rel });
        }
      }
    }

    if (shouldScanMcp && mcpTools.length < 160) {
      const reTool = /name\s*:\s*['"`]([a-z][a-z0-9_.-]{2,64})['"`]/g;
      let m;
      while ((m = reTool.exec(text)) !== null && mcpTools.length < 160) {
        const t = m[1];
        if (!/^(?:wl_|wren_|crm_|workloom_|get_|list_|create_|update_|delete_|send_|search_)/.test(t)) continue;
        if (!seenMcp.has(t)) {
          seenMcp.add(t);
          mcpTools.push({ name: t, file: rel });
        }
      }
    }
  }

  let recentCommits = [];
  try {
    const out = execFileSync('git', ['log', '--oneline', '-n', '40'], {
      cwd: repoDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000,
    });
    recentCommits = out.split('\n').map((s) => s.trim()).filter(Boolean);
  } catch { /* non-git */ }

  let nowExcerpt = '';
  const nowPath = join(repoDir, 'docs', 'NOW.md');
  if (existsSync(nowPath)) {
    try { nowExcerpt = readFileSync(nowPath, 'utf8').slice(0, 1800); } catch {}
  }

  let decisionsTail = '';
  const decLogPath = join(repoDir, 'docs', 'decisions', 'log.md');
  if (existsSync(decLogPath)) {
    try {
      const lines = readFileSync(decLogPath, 'utf8').split('\n').filter(Boolean);
      decisionsTail = lines.slice(-28).join('\n').slice(0, 2200);
    } catch {}
  }

  const packages = [...pkgMap.values()].sort((a, b) => b.approxLines - a.approxLines);
  const truthMap = {
    version: 1,
    available: true,
    builtAt: new Date().toISOString(),
    head,
    stats: {
      totalFiles: allFiles.length,
      testFiles: testFilesCount,
      approxTotalLines: Math.round(totalBytes / 38),
      packageCount: packages.length,
      apiRouteCount: apiRoutes.length,
      webPageCount: webPages.length,
      dbTableCount: dbTables.length,
      mcpToolCount: mcpTools.length,
      contractCount: contracts.length,
    },
    packages,
    apiRoutes,
    webPages,
    dbTables,
    mcpTools,
    contracts,
    recentCommits,
    nowExcerpt,
    decisionsTail,
  };

  if (cachePath) {
    try {
      mkdirSync(join(cachePath, '..'), { recursive: true });
      const tmp = `${cachePath}.tmp`;
      writeFileSync(tmp, JSON.stringify(truthMap, null, 2) + '\n', 'utf8');
      renameSync(tmp, cachePath);
    } catch { /* non-fatal */ }
  }
  return truthMap;
}

/**
 * Format the Repo Truth Map into a compact, high-signal prompt block (~3-4k tokens).
 */
export function formatRepoTruthMap(tm, maxChars = 13500) {
  if (!tm || !tm.available) return '(no repository truth map available)';
  const s = tm.stats || {};
  const parts = [
    `REPO TRUTH MAP (git HEAD: ${(tm.head || '').slice(0, 10)} · ${s.totalFiles} files · ~${s.approxTotalLines} LOC · ${s.testFiles} test files · ${s.packageCount} packages)`,
    '',
    'PACKAGES (top 40 by size):',
    ...(tm.packages || []).slice(0, 40).map((p) => `- ${p.pkg}: ${p.files} files (~${p.approxLines} LOC, ${p.testFiles} tests)`),
  ];
  if ((tm.webPages || []).length) {
    parts.push('', `WEB PAGES (${tm.webPages.length}):`, (tm.webPages || []).slice(0, 50).map((w) => w.route).join(', '));
  }
  if ((tm.apiRoutes || []).length) {
    parts.push('', `API ROUTES (${tm.apiRoutes.length}, sample):`, ...(tm.apiRoutes || []).slice(0, 65).map((r) => `- ${r.method} ${r.path} (${r.file})`));
  }
  if ((tm.dbTables || []).length) {
    parts.push('', `DB TABLES (${tm.dbTables.length}):`, (tm.dbTables || []).slice(0, 80).map((t) => t.table).join(', '));
  }
  if ((tm.mcpTools || []).length) {
    parts.push('', `MCP TOOLS (${tm.mcpTools.length}):`, (tm.mcpTools || []).slice(0, 65).map((t) => t.name).join(', '));
  }
  if ((tm.contracts || []).length) {
    parts.push('', `CONTRACTS (${tm.contracts.length}):`, (tm.contracts || []).slice(0, 50).map((c) => c.replace(/^packages\/contracts\/src\//, '')).join(', '));
  }
  if ((tm.recentCommits || []).length) {
    parts.push('', 'RECENT MERGED COMMITS (latest 25):', ...(tm.recentCommits || []).slice(0, 25).map((c) => `- ${c}`));
  }
  if (tm.nowExcerpt) {
    parts.push('', 'docs/NOW.md EXCERPT:', tm.nowExcerpt.slice(0, 1200));
  }
  if (tm.decisionsTail) {
    parts.push('', 'RECENT DECISIONS (docs/decisions/log.md tail):', tm.decisionsTail.slice(0, 1400));
  }
  return parts.join('\n').slice(0, maxChars);
}

/**
 * Strictly Read-Only Multi-Turn Toolbelt for Exhaustive Investigators & Red-Team Fact Verification.
 * Supported tools:
 *  - rg_search: { query, dir?, maxHits? }
 *  - list_files: { dir?, pattern?, limit? }
 *  - read_outline: { path }
 *  - read_lines: { path, startLine?, endLine? }
 *  - git_log_path: { path, limit? }
 */
export function executeRepoTool(repoDir, call = {}) {
  const tool = String(call.tool || call.name || '').trim();
  const args = call.args || call;
  if (!repoDir || !existsSync(repoDir)) return { ok: false, error: 'No repository directory available' };

  if (tool === 'rg_search') {
    const query = String(args.query || '').trim();
    if (!query) return { ok: false, error: 'Missing query' };
    const dir = String(args.dir || '').replace(/^\/+|\/+$/g, '').trim();
    const maxHits = Math.min(35, Math.max(1, Number(args.maxHits) || 18));
    const target = dir ? safeRepoPath(repoDir, dir) : resolve(repoDir);
    if (!target) return { ok: false, error: `Invalid or missing dir: ${dir}` };

    // Try fast ripgrep first, fall back to JS scan if rg not installed
    try {
      const rgArgs = ['-n', '--no-heading', '-i', '-F', '--max-count', '3', '-g', '!node_modules/**', '-g', '!.git/**', '-g', '!dist/**', '-g', '!.next/**', '-g', '!.env*', query, target];
      const out = execFileSync('rg', rgArgs, { cwd: repoDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 4 * 1024 * 1024, timeout: 4000 });
      const hits = out.split('\n').filter(Boolean).slice(0, maxHits).map((ln) => {
        const m = ln.match(/^([^:]+):(\d+):(.*)$/);
        if (!m) return { raw: ln.slice(0, 160) };
        return { path: relative(repoDir, resolve(repoDir, m[1])), line: Number(m[2]), preview: m[3].trim().slice(0, 150) };
      });
      return { ok: true, tool, query, dir: dir || '.', hitCount: hits.length, hits };
    } catch (err) {
      // rg exit code 1 means 0 matches; ENOENT means rg not installed
      if (err && err.status === 1) return { ok: true, tool, query, dir: dir || '.', hitCount: 0, hits: [] };
      const qLower = query.toLowerCase();
      const files = listAllRepoFiles(repoDir).filter((r) => !dir || r.startsWith(dir));
      const hits = [];
      for (const rel of files) {
        if (hits.length >= maxHits) break;
        const full = safeRepoPath(repoDir, rel);
        if (!full) continue;
        let text = '';
        try { text = readFileSync(full, 'utf8'); } catch { continue; }
        if (!text.toLowerCase().includes(qLower)) continue;
        const lines = text.split('\n');
        for (let i = 0; i < lines.length && hits.length < maxHits; i++) {
          if (lines[i].toLowerCase().includes(qLower)) {
            hits.push({ path: rel, line: i + 1, preview: lines[i].trim().slice(0, 150) });
            break;
          }
        }
      }
      return { ok: true, tool, query, dir: dir || '.', hitCount: hits.length, hits };
    }
  }

  if (tool === 'list_files') {
    const dir = String(args.dir || '').replace(/^\/+|\/+$/g, '').trim();
    const pattern = String(args.pattern || '').trim().toLowerCase();
    const limit = Math.min(80, Math.max(1, Number(args.limit) || 40));
    const files = listAllRepoFiles(repoDir)
      .filter((r) => (!dir || r.startsWith(`${dir}/`) || r === dir) && (!pattern || r.toLowerCase().includes(pattern)));
    return { ok: true, tool, dir: dir || '.', totalMatching: files.length, files: files.slice(0, limit) };
  }

  if (tool === 'read_outline') {
    const full = safeRepoPath(repoDir, args.path);
    if (!full || !statSync(full).isFile()) return { ok: false, error: `File not found: ${args.path}` };
    const lines = readFileSync(full, 'utf8').split('\n');
    const symbols = [];
    const symRe = /^\s*(?:export\s+)?(?:async\s+)?(?:function|class|interface|type|const|let|enum)\s+([A-Za-z0-9_$]+)|^\s*(?:app|router|server)\.(get|post|put|patch|delete)\s*\(\s*['"`]([^'"`]+)/;
    for (let i = 0; i < lines.length && symbols.length < 55; i++) {
      if (symRe.test(lines[i])) symbols.push(`L${i + 1}: ${lines[i].trim().slice(0, 125)}`);
    }
    return { ok: true, tool, path: relative(repoDir, full), totalLines: lines.length, symbols: symbols.length ? symbols : lines.slice(0, 15).map((l, i) => `L${i + 1}: ${l.trim().slice(0, 115)}`) };
  }

  if (tool === 'read_lines') {
    const full = safeRepoPath(repoDir, args.path);
    if (!full || !statSync(full).isFile()) return { ok: false, error: `File not found: ${args.path}` };
    const lines = readFileSync(full, 'utf8').split('\n');
    const s = Math.max(1, Number(args.startLine) || 1);
    const e = Math.min(lines.length, Math.max(s, Math.min(s + 150, Number(args.endLine) || (s + 110))));
    const content = lines.slice(s - 1, e).map((l, idx) => `${s + idx}: ${l}`).join('\n').slice(0, 5200);
    return { ok: true, tool, path: relative(repoDir, full), startLine: s, endLine: e, totalLines: lines.length, content };
  }

  if (tool === 'git_log_path') {
    const clean = String(args.path || '.').replace(/^\/+/, '').trim() || '.';
    const limit = Math.min(20, Math.max(1, Number(args.limit) || 10));
    try {
      const out = execFileSync('git', ['log', '--oneline', '-n', String(limit), '--', clean], {
        cwd: repoDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000,
      });
      return { ok: true, tool, path: clean, commits: out.split('\n').map((s) => s.trim()).filter(Boolean) };
    } catch (err) {
      return { ok: false, error: err?.message || 'git log failed' };
    }
  }

  return { ok: false, error: `Unknown read-only tool '${tool}'. Allowed: rg_search, list_files, read_outline, read_lines, git_log_path.` };
}
