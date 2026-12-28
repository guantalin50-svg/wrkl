/**
 * MBB-Grade AI Management & Product Consulting Firm Engine (80/20 Shared Core).
 *
 * Strictly Read-Only Private Sandbox — NEVER wakes up your dev team, NEVER edits code,
 * NEVER creates tasks or mutates decisions until the CEO explicitly clicks "Promote to My Team ->".
 *
 * 7-Persona MBB Pod (individually toggleable & assignable to ANY Azure Foundry or Google Gemini model):
 *  1. Managing Partner (Engagement Lead — SCQA, MECE Issue Tree, Day-1 Hypothesis, Final Board Memo)
 *  2. Strategy & Market Associate (Live Searlo web research, competitor teardowns, cited Fact Base)
 *  3. Consultant CPO (Product & UX craft, entry/exit friction, DESIGN.md & Bible critique)
 *  4. Consultant CTO (Read-Only Codebase Diligence — real files/routes/schemas, effort & risk)
 *  5. Growth, Pricing & Unit Economics Analyst (COGS, credit pricing, ROI & 80/20 sizing)
 *  6. Red-Team Devil's Advocate ("The Bake" — cross-model anti-sycophancy & AI Brain contradiction check)
 *  7. Presentation & Deck Architect (BCG Deckster-style interactive slide deck with Action Titles)
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { readRepoContracts } from './artifacts.mjs';
import { renderDocArtboardHtml } from '../artboards/doc-artboard-runtime.mjs';
import { buildRepoTruthMap, formatRepoTruthMap, executeRepoTool } from './repo-truth.mjs';
import { getAzureEntraToken } from './live-provider.mjs';
import { webSearch, webBrowse } from './web-search.mjs';

export const MODEL_CATALOG = [
  // Tier 1 · Flagship Reasoning (Astra <-> Neon parity)
  { provider: 'azure-foundry', model: 'gpt-6.3-astra', label: 'GPT-6.3 Astra (Flagship · Tier 1)', tier: 'flagship', parity: 'Tier 1 · Parity with Gemini Neon', reasoning: true },
  { provider: 'google-gemini', model: 'gemini-4-neon', label: 'Gemini 4 Neon (Flagship · Tier 1)', tier: 'flagship', parity: 'Tier 1 · Parity with GPT-6.3 Astra', reasoning: true },
  // Tier 2 · High-Rigor Executive Synthesis (6.2 Sol <-> Helium parity)
  { provider: 'azure-foundry', model: 'gpt-6.2-sol', label: 'GPT-6.2 Sol (Executive · Tier 2)', tier: 'executive', parity: 'Tier 2 · Parity with Gemini Helium', reasoning: true },
  { provider: 'google-gemini', model: 'gemini-4-helium', label: 'Gemini 4 Helium (Executive · Tier 2)', tier: 'executive', parity: 'Tier 2 · Parity with GPT-6.2 Sol', reasoning: true },
  // Tier 3 · Fast Coding, Long-Context Research & Structured Volume
  { provider: 'azure-foundry', model: 'kimi-k3.1-pro', label: 'Kimi K3.1 Pro (Code & Research · Tier 3)', tier: 'specialist', parity: 'Tier 3 · Code & Long-Context', reasoning: false },
  { provider: 'azure-foundry', model: 'deepseek-v4.1-flash-1017', label: 'DeepSeek V4.1 Flash (Fast · Tier 3)', tier: 'fast', parity: 'Tier 3 · High-Speed Structured', reasoning: false },
];

export const CONSULTANT_PERSONAS = [
  {
    id: 'managing_partner',
    name: 'Managing Partner',
    mbbRole: 'Senior Partner & Engagement Lead',
    focus: 'SCQA framing, MECE issue trees, Day-1 hypothesis, final Pyramid-Principle Board Memo & SteerCo readout',
    defaultProvider: 'azure-foundry',
    defaultModel: 'gpt-6.3-astra',
    required: true,
    accent: '#4450BE',
  },
  {
    id: 'market_associate',
    name: 'Strategy & Market Associate',
    mbbRole: 'McKinsey Associate / Bain CDD',
    focus: 'Live Searlo web research, competitor teardowns, positioning, switching barriers & cited Fact Base',
    defaultProvider: 'azure-foundry',
    defaultModel: 'kimi-k3.1-pro',
    required: false,
    accent: '#0284C7',
  },
  {
    id: 'consultant_cpo',
    name: 'Consultant CPO',
    mbbRole: 'BCG X Product & UX Lead',
    focus: 'User psychology, entry/exit friction audit, progressive disclosure & Stripe/Apple/Google AI Studio craft',
    defaultProvider: 'google-gemini',
    defaultModel: 'gemini-4-helium',
    required: false,
    accent: '#7C3AED',
  },
  {
    id: 'consultant_cto',
    name: 'Consultant CTO',
    mbbRole: 'McKinsey Digital Tech Diligence',
    focus: 'Read-only codebase inspection (real files, routes, schemas), latency/security risks & honest effort sizing',
    defaultProvider: 'azure-foundry',
    defaultModel: 'gpt-6.3-astra',
    required: false,
    accent: '#0F766E',
  },
  {
    id: 'economics_analyst',
    name: 'Growth & Economics Analyst',
    mbbRole: 'Bain Commercial & Quant Analyst',
    focus: 'Unit economics, COGS/token/credit margins, pricing tiers, conversion math & 80/20 ROI modeling',
    defaultProvider: 'azure-foundry',
    defaultModel: 'gpt-6.3-astra',
    required: false,
    accent: '#B45309',
  },
  {
    id: 'red_team_critic',
    name: 'Red-Team Devil\'s Advocate',
    mbbRole: 'Independent Partner ("The Bake")',
    focus: 'Cross-model anti-sycophancy challenge, citation verification, 6-month AI Brain contradiction audit & So-What test',
    defaultProvider: 'google-gemini',
    defaultModel: 'gemini-4-neon',
    required: false,
    accent: '#BE123C',
  },
  {
    id: 'deck_architect',
    name: 'Deck & Storyboard Architect',
    mbbRole: 'BCG Deckster Presentation Lead',
    focus: 'Interactive HTML/SVG executive consulting slide deck with Action Titles, MECE trees & Options Matrix',
    defaultProvider: 'azure-foundry',
    defaultModel: 'deepseek-v4.1-flash-1017',
    required: false,
    accent: '#334155',
  },
];

export const MODEL_PRESETS = {
  frontier_2026: {
    label: 'Late-2026 Frontier Mix (Astra · Neon · Helium · Kimi)',
    assignments: {
      managing_partner: { provider: 'azure-foundry', model: 'gpt-6.3-astra' },
      market_associate: { provider: 'azure-foundry', model: 'kimi-k3.1-pro' },
      consultant_cpo: { provider: 'google-gemini', model: 'gemini-4-helium' },
      consultant_cto: { provider: 'azure-foundry', model: 'gpt-6.3-astra' },
      economics_analyst: { provider: 'azure-foundry', model: 'gpt-6.3-astra' },
      red_team_critic: { provider: 'google-gemini', model: 'gemini-4-neon' },
      deck_architect: { provider: 'azure-foundry', model: 'deepseek-v4.1-flash-1017' },
    },
  },
  balanced: {
    label: 'Executive Balanced (6.2 Sol · Helium · Kimi)',
    assignments: {
      managing_partner: { provider: 'azure-foundry', model: 'gpt-6.3-astra' },
      market_associate: { provider: 'azure-foundry', model: 'kimi-k3.1-pro' },
      consultant_cpo: { provider: 'google-gemini', model: 'gemini-4-helium' },
      consultant_cto: { provider: 'azure-foundry', model: 'kimi-k3.1-pro' },
      economics_analyst: { provider: 'azure-foundry', model: 'gpt-6.2-sol' },
      red_team_critic: { provider: 'google-gemini', model: 'gemini-4-helium' },
      deck_architect: { provider: 'azure-foundry', model: 'deepseek-v4.1-flash-1017' },
    },
  },
  fast: {
    label: 'Rapid Sprint (Helium · Kimi K3.1 · DeepSeek V4.1 Flash)',
    assignments: {
      managing_partner: { provider: 'azure-foundry', model: 'gpt-6.2-sol' },
      market_associate: { provider: 'azure-foundry', model: 'deepseek-v4.1-flash-1017' },
      consultant_cpo: { provider: 'google-gemini', model: 'gemini-4-helium' },
      consultant_cto: { provider: 'azure-foundry', model: 'kimi-k3.1-pro' },
      economics_analyst: { provider: 'azure-foundry', model: 'deepseek-v4.1-flash-1017' },
      red_team_critic: { provider: 'google-gemini', model: 'gemini-4-helium' },
      deck_architect: { provider: 'azure-foundry', model: 'deepseek-v4.1-flash-1017' },
    },
  },
};

const VALID_MODELS = new Set(MODEL_CATALOG.map((m) => m.model));

const MBB_RIGOR_RULES = [
  'BUILDER-GRADE ENGINEERING & PRODUCT ADVISORY CONTRACT (NON-NEGOTIABLE):',
  '1. WRITTEN FOR A SHIPPING TEAM, NEVER A BOARDROOM: Zero corporate filler, zero "synergy/holistic/unlock value/strategic imperative" fluff, zero McKinsey slide-deck clichés. Write like a Staff Product Engineer and Principal Architect handing a surgical decision brief to the builders who will ship it this week.',
  '2. ANSWER FIRST + CONCRETE ARTIFACTS: Lead with a crisp 2-3 sentence engineering verdict, followed by structured Markdown tables, exact API/schema/file shapes, trade-off matrices, and measurable verification gates.',
  '3. FILE-ANCHORED EVIDENCE ONLY: Cite exact repo file paths (e.g. `apps/api/src/foo.ts`) from Codebase Diligence, exact web URLs from live search, or exact Knowledge Brain IDs. Never invent file paths or numbers — mark unknowns `[Estimate — verify]`.',
  '4. HONEST PUSHBACK: Never flatter. If the premise adds complexity, breaks an invariant, or has a 10x simpler path, say so plainly with evidence and propose the cleaner alternative.',
].join('\n');

function safeReadJson(filePath, fallback) {
  if (!filePath || !existsSync(filePath)) return fallback;
  try { return JSON.parse(readFileSync(filePath, 'utf8')); } catch { return fallback; }
}

function safeWriteJson(filePath, value) {
  if (!filePath) return;
  mkdirSync(join(filePath, '..'), { recursive: true });
  const tmp = `${filePath}.tmp`;
  writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', 'utf8');
  renameSync(tmp, filePath);
}

export const DEPTH_BUDGETS = {
  quick: {
    maxFiles: 16, maxChars: 16000, perPkgCap: 2, drillMaxReads: 3,
    webQueriesRound1: 3, webQueriesRound2: 0, webBrowsePages: 2, webPageChars: 2000, maxCitations: 10,
  },
  standard: {
    maxFiles: 28, maxChars: 32000, perPkgCap: 3, drillMaxReads: 6,
    webQueriesRound1: 4, webQueriesRound2: 0, webBrowsePages: 4, webPageChars: 2400, maxCitations: 18,
  },
  deep: {
    maxFiles: 48, maxChars: 60000, perPkgCap: 5, drillMaxReads: 10,
    webQueriesRound1: 6, webQueriesRound2: 2, webBrowsePages: 6, webPageChars: 3000, maxCitations: 26,
  },
  exhaustive: {
    maxFiles: 96, maxChars: 110000, perPkgCap: 8, drillMaxReads: 16,
    investigatorTracks: 4, investigatorTurns: 5, redTeamVerifyCalls: 6,
    webQueriesRound1: 8, webQueriesRound2: 4, webBrowsePages: 10, webPageChars: 3500, maxCitations: 36,
  },
};

function selectDomainDiversifiedUrls(citations = [], maxPages = 4, maxPerHost = 2) {
  const out = [];
  const hostCounts = new Map();
  for (const c of citations) {
    if (out.length >= maxPages) break;
    if (!c?.url) continue;
    let host = 'unknown';
    try { host = new URL(c.url).hostname.replace(/^www\./, '').toLowerCase(); } catch {}
    const cnt = hostCounts.get(host) || 0;
    if (cnt >= maxPerHost) continue;
    hostCounts.set(host, cnt + 1);
    out.push(c);
  }
  return out;
}

const CODE_SCAN_ROOTS = ['app-packages', 'capabilities', 'packages', 'apps', 'src'];
const IGNORE_DIRS = new Set(['node_modules', '.git', '.next', 'dist', 'build', 'coverage', '.wrkl', '.turbo', 'tmp', '.worktrees']);
const CODE_EXTS = new Set(['.ts', '.tsx', '.js', '.mjs', '.jsx', '.json', '.md', '.sql', '.css']);

function safeRepoPath(repoDir, relPath) {
  const clean = String(relPath || '').replace(/^\/+/, '').trim();
  if (!clean) return null;
  const full = resolve(repoDir, clean);
  if (!full.startsWith(resolve(repoDir))) return null;
  return existsSync(full) ? full : null;
}

function packageKeyForRel(rel) {
  const parts = String(rel || '').split('/');
  if (['app-packages', 'capabilities', 'packages', 'apps'].includes(parts[0]) && parts[1]) {
    return `${parts[0]}/${parts[1]}`;
  }
  return parts[0] || 'root';
}

function listCandidateRepoFiles(repoDir) {
  try {
    const existingRoots = CODE_SCAN_ROOTS.filter((r) => existsSync(join(repoDir, r)));
    if (existingRoots.length) {
      const out = execFileSync('git', ['ls-files', '--', ...existingRoots], {
        cwd: repoDir,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        maxBuffer: 16 * 1024 * 1024,
        timeout: 5000,
      });
      const list = out.split('\n').map((s) => s.trim()).filter((rel) => {
        if (!rel || rel.startsWith('.env')) return false;
        const parts = rel.split('/');
        if (parts.some((p) => IGNORE_DIRS.has(p))) return false;
        return CODE_EXTS.has(extname(rel).toLowerCase());
      });
      if (list.length) return list;
    }
  } catch { /* fall back to filesystem walk for non-git repos */ }

  const out = [];
  const roots = CODE_SCAN_ROOTS.map((d) => join(repoDir, d)).filter((d) => existsSync(d));
  if (!roots.length) roots.push(repoDir);
  const walk = (dir, depth = 0) => {
    if (depth > 6 || out.length >= 4000) return;
    let names = [];
    try { names = readdirSync(dir); } catch { return; }
    for (const name of names) {
      if (out.length >= 4000) break;
      if (IGNORE_DIRS.has(name) || name.startsWith('.')) continue;
      const full = join(dir, name);
      let st;
      try { st = statSync(full); } catch { continue; }
      if (st.isDirectory()) walk(full, depth + 1);
      else if (CODE_EXTS.has(extname(name).toLowerCase()) && st.size <= 220_000) {
        out.push(relative(repoDir, full));
      }
    }
  };
  for (const r of roots) walk(r, 0);
  return out;
}

/**
 * Layer 2 helper: extract exported symbols, functions, classes, types & line numbers (~150 tokens/file).
 */
export function extractCodeOutline(repoDir, relPath) {
  const full = safeRepoPath(repoDir, relPath);
  if (!full || !statSync(full).isFile()) return null;
  const text = readFileSync(full, 'utf8');
  const lines = text.split('\n');
  const symbols = [];
  const symRe = /^\s*(?:export\s+)?(?:async\s+)?(?:function|class|interface|type|const|let|enum)\s+([A-Za-z0-9_$]+)|^\s*(?:app|router)\.(get|post|put|patch|delete)\s*\(\s*['"`]([^'"`]+)/;
  for (let i = 0; i < lines.length && symbols.length < 40; i++) {
    const ln = lines[i];
    if (symRe.test(ln)) {
      symbols.push(`L${i + 1}: ${ln.trim().slice(0, 120)}`);
    }
  }
  return {
    path: relative(repoDir, full),
    totalLines: lines.length,
    symbols: symbols.length ? symbols : lines.slice(0, 12).map((l, i) => `L${i + 1}: ${l.trim().slice(0, 110)}`),
  };
}

/**
 * Layer 2 helper: read an exact line window from a repository file (strictly read-only, bounded).
 */
export function readCodeSlice(repoDir, relPath, startLine = 1, endLine = 90) {
  const full = safeRepoPath(repoDir, relPath);
  if (!full || !statSync(full).isFile()) return null;
  const lines = readFileSync(full, 'utf8').split('\n');
  const s = Math.max(1, Number(startLine) || 1);
  const e = Math.min(lines.length, Math.max(s, Math.min(s + 130, Number(endLine) || (s + 90))));
  const numbered = lines.slice(s - 1, e).map((l, idx) => `${s + idx}: ${l}`).join('\n');
  return {
    path: relative(repoDir, full),
    startLine: s,
    endLine: e,
    totalLines: lines.length,
    content: numbered.slice(0, 4200),
  };
}

/**
 * Layer 2 helper: fast read-only search across the monorepo (compact path:line:preview hits).
 */
export function searchRepoLines(repoDir, query, dirPrefix = '', maxHits = 20) {
  const q = String(query || '').trim().toLowerCase();
  if (!q || !repoDir || !existsSync(repoDir)) return [];
  const allFiles = listCandidateRepoFiles(repoDir);
  const cleanPrefix = String(dirPrefix || '').replace(/^\/+|\/+$/g, '');
  const hits = [];
  for (const rel of allFiles) {
    if (hits.length >= maxHits) break;
    if (cleanPrefix && !rel.startsWith(cleanPrefix)) continue;
    const full = join(repoDir, rel);
    let st;
    try { st = statSync(full); } catch { continue; }
    if (!st.isFile() || st.size > 220_000) continue;
    let text = '';
    try { text = readFileSync(full, 'utf8'); } catch { continue; }
    if (!text.toLowerCase().includes(q)) continue;
    const lines = text.split('\n');
    const idx = lines.findIndex((ln) => ln.toLowerCase().includes(q));
    if (idx >= 0) {
      hits.push({ path: rel, line: idx + 1, preview: lines[idx].trim().slice(0, 140) });
    }
  }
  return hits;
}

/**
 * Layer 1 — 3-Layer Progressive Read-Only Codebase Diligence Inspector.
 * Scans ALL monorepo roots (`app-packages/`, `capabilities/`, `packages/`, `apps/`, `src/`),
 * loads generated CATALOG + PRICE_SHEET references, ranks by multi-keyword + path relevance,
 * enforces per-package diversity quotas, prioritizes `focusPaths`, and respects token budgets (`depth`).
 */
export function inspectCodebaseReadOnly(repoDir, keywords = [], { focusPaths = [], depth = 'standard' } = {}) {
  if (!repoDir || !existsSync(repoDir)) {
    return { available: false, summary: 'No repository directory attached.', files: [], costDocs: [], matches: [], outlines: [] };
  }
  const budget = DEPTH_BUDGETS[depth] || DEPTH_BUDGETS.standard;

  const topEntries = [];
  try {
    for (const name of readdirSync(repoDir).slice(0, 40)) {
      if (IGNORE_DIRS.has(name) || name.startsWith('.env')) continue;
      const full = join(repoDir, name);
      const st = statSync(full);
      topEntries.push({ name, type: st.isDirectory() ? 'dir' : 'file' });
    }
  } catch { /* ignore */ }

  let pkgSummary = null;
  const pkgPath = join(repoDir, 'package.json');
  if (existsSync(pkgPath)) {
    try {
      const p = JSON.parse(readFileSync(pkgPath, 'utf8'));
      pkgSummary = { name: p.name, scripts: Object.keys(p.scripts || {}), workspaces: p.workspaces || null };
    } catch { /* ignore */ }
  }

  const costDocs = [];
  const genPrice = join(repoDir, 'docs', 'costs', 'PRICE_SHEET.generated.md');
  if (existsSync(genPrice)) {
    costDocs.push({ file: 'docs/costs/PRICE_SHEET.generated.md', excerpt: readFileSync(genPrice, 'utf8').slice(0, 3200) });
  }
  const costsDir = join(repoDir, 'docs', 'costs');
  if (existsSync(costsDir)) {
    try {
      for (const f of readdirSync(costsDir).filter((x) => x.endsWith('.md') && x !== 'PRICE_SHEET.generated.md').slice(0, 6)) {
        const full = join(costsDir, f);
        if (statSync(full).isFile()) {
          costDocs.push({ file: `docs/costs/${f}`, excerpt: readFileSync(full, 'utf8').slice(0, 900) });
        }
      }
    } catch { /* ignore */ }
  }

  let appCatalogExcerpt = '';
  const genCat = join(repoDir, 'docs', 'apps', 'CATALOG.generated.md');
  if (existsSync(genCat)) {
    appCatalogExcerpt = readFileSync(genCat, 'utf8').slice(0, 3200);
  }

  const STOP = new Set(['with', 'that', 'this', 'from', 'into', 'your', 'they', 'have', 'about', 'what', 'when', 'where', 'which', 'their', 'there', 'should', 'would', 'could', 'workloom']);
  const cleanKw = [...new Set(
    (keywords || [])
      .flatMap((k) => String(k || '').toLowerCase().split(/[^a-z0-9_-]+/))
      .map((k) => k.trim())
      .filter((k) => k.length >= 3 && !STOP.has(k))
  )].slice(0, 18);

  const allFiles = listCandidateRepoFiles(repoDir);
  const scored = [];
  const normalizedFocus = (Array.isArray(focusPaths) ? focusPaths : [])
    .map((p) => String(p || '').replace(/^\/+|\/+$/g, '').trim())
    .filter(Boolean);

  for (const rel of allFiles) {
    const full = join(repoDir, rel);
    let st;
    try { st = statSync(full); } catch { continue; }
    if (!st.isFile() || st.size > 220_000) continue;

    const relLower = rel.toLowerCase();
    const isFocus = normalizedFocus.some((fp) => rel === fp || rel.startsWith(`${fp}/`) || relLower.includes(fp.toLowerCase()));
    const isTestOrDoc = /(^|\/)(test|tests|__tests__|fixtures|eval|load)\/|\.(test|spec)\.[a-z]+$|\.md$/i.test(rel);
    const pathHits = cleanKw.filter((k) => relLower.includes(k));

    if (!isFocus && pathHits.length === 0 && (isTestOrDoc || relLower.endsWith('.json') || relLower.endsWith('.css'))) continue;

    let text = '';
    try { text = readFileSync(full, 'utf8'); } catch { continue; }
    const lower = text.toLowerCase();
    const contentHits = cleanKw.filter((k) => lower.includes(k));
    if (!isFocus && pathHits.length === 0 && contentHits.length === 0) continue;

    const uniqueHits = [...new Set([...pathHits, ...contentHits])];
    let score = (isFocus ? 50 : 0) + pathHits.length * 4 + contentHits.length * 1.5;
    if (isTestOrDoc && !isFocus) score -= 4;
    if (/\/src\//.test(rel)) score += 1.5;

    const lines = text.split('\n');
    const firstIdx = Math.max(0, lines.findIndex((ln) => uniqueHits.some((k) => ln.toLowerCase().includes(k))));
    const snippet = lines.slice(Math.max(0, firstIdx - 2), Math.min(lines.length, firstIdx + 14)).join('\n');

    scored.push({
      path: rel,
      pkgKey: packageKeyForRel(rel),
      score,
      isFocus,
      matchedKeywords: uniqueHits,
      line: firstIdx + 1,
      snippet: snippet.slice(0, isFocus ? 1400 : 750),
    });
  }

  scored.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
  const pkgCounts = new Map();
  const matches = [];
  let usedChars = 0;

  for (const item of scored) {
    if (!item.isFocus) continue;
    if (matches.length >= budget.maxFiles || usedChars >= budget.maxChars) break;
    matches.push({ path: item.path, pkg: item.pkgKey, matchedKeywords: item.matchedKeywords, line: item.line, snippet: item.snippet, pinned: true });
    usedChars += item.snippet.length + item.path.length + 40;
    pkgCounts.set(item.pkgKey, (pkgCounts.get(item.pkgKey) || 0) + 1);
  }

  for (const item of scored) {
    if (item.isFocus) continue;
    if (matches.length >= budget.maxFiles || usedChars >= budget.maxChars) break;
    const cur = pkgCounts.get(item.pkgKey) || 0;
    if (cur >= budget.perPkgCap) continue;
    matches.push({ path: item.path, pkg: item.pkgKey, matchedKeywords: item.matchedKeywords, line: item.line, snippet: item.snippet });
    usedChars += item.snippet.length + item.path.length + 40;
    pkgCounts.set(item.pkgKey, cur + 1);
  }

  const outlines = matches.slice(0, 10).map((m) => extractCodeOutline(repoDir, m.path)).filter(Boolean);

  return {
    available: true,
    depth,
    budgetChars: budget.maxChars,
    usedChars,
    repoName: pkgSummary?.name || repoDir.split('/').pop(),
    topEntries,
    pkgSummary,
    appCatalogExcerpt,
    costDocs,
    filesIndexed: allFiles.length,
    packagesCovered: [...new Set(matches.map((m) => m.pkg))],
    matches,
    outlines,
  };
}

function getProviderStatus() {
  const azureConfigured = Boolean(process.env.AZURE_FOUNDRY_ENDPOINT);
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
  return {
    'azure-foundry': { configured: azureConfigured, label: 'Azure AI Foundry (Entra ID)', authMode: 'entra-id' },
    'google-gemini': { configured: geminiConfigured, label: 'Google Gemini / Vertex AI', authMode: geminiConfigured ? 'api-key' : 'unset' },
  };
}

function resolveStudioConsultancyProxy() {
  const proxyUrl = String(process.env.WRKL_VKEY_PROXY_URL || '').replace(/\/+$/, '');
  if (!proxyUrl) return null;
  try {
    const keysFile = join(process.env.WRKL_STUDIO_DATA_DIR || join(process.env.HOME || '/tmp', '.wl', 'studio'), 'virtual-keys.json');
    if (!existsSync(keysFile)) return null;
    const data = JSON.parse(readFileSync(keysFile, 'utf8'));
    const entry = (data.keys || []).find((k) => k.name === 'studio-consultancy' && !k.revoked && k.key);
    if (entry) return { url: `${proxyUrl}/chat/completions`, token: entry.key };
  } catch {}
  return null;
}

async function callAzureFoundry({ model, system, user, maxTokens = 12000 }) {
  const proxy = resolveStudioConsultancyProxy();
  const ep = (process.env.AZURE_FOUNDRY_ENDPOINT || '').replace(/\/+$/, '');
  if (!proxy && !ep) throw new Error('AZURE_FOUNDRY_ENDPOINT not configured');

  const headers = { 'Content-Type': 'application/json' };
  let targetUrl = '';
  if (proxy) {
    headers.Authorization = `Bearer ${proxy.token}`;
    targetUrl = proxy.url;
  } else {
    const entra = await getAzureEntraToken();
    const apiKey = process.env.AZURE_FOUNDRY_API_KEY || '';
    if (!entra && !apiKey) throw new Error('Azure Foundry authentication unavailable');
    if (entra) headers.Authorization = `Bearer ${entra}`;
    else headers['api-key'] = apiKey;
    targetUrl = `${ep}/openai/v1/chat/completions`;
  }

  const fallbacks = [model, 'gpt-6.3-astra', 'gpt-6.2-sol', 'kimi-k3.1-pro', 'deepseek-v4.1-flash-1017'].filter((v, i, a) => a.indexOf(v) === i);
  let lastErr = null;

  for (const m of fallbacks) {
    const body = {
      model: m,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      max_completion_tokens: Math.max(4000, maxTokens),
    };
    if (/^gpt-(5|6)/.test(m)) body.reasoning_effort = 'low';
    try {
      const res = await fetch(targetUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      const content = data?.choices?.[0]?.message?.content;
      if (res.ok && content && String(content).trim()) {
        return { ok: true, provider: 'azure-foundry', model: m, requestedModel: model, text: String(content).trim() };
      }
      lastErr = data?.error?.message || `HTTP ${res.status}`;
      if (res.status !== 429 && res.status !== 503 && !(res.ok && !content)) break;
    } catch (e) {
      lastErr = e.message;
    }
  }
  throw new Error(`Azure Foundry (${model}) failed: ${lastErr || 'unknown'}`);
}

async function callGoogleGemini({ model, system, user, maxTokens = 8192 }) {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
  if (!apiKey) throw new Error('GEMINI_API_KEY not configured on Studio host');

  const fallbacks = [model, 'gemini-4-neon', 'gemini-4-helium'].filter((v, i, a) => a.indexOf(v) === i);
  let lastErr = null;

  for (const m of fallbacks) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const payload = {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: {
        maxOutputTokens: Math.max(2048, maxTokens),
        temperature: 0.4,
      },
    };
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const text = parts.map((p) => p.text || '').join('').trim();
      if (res.ok && text) {
        return { ok: true, provider: 'google-gemini', model: m, requestedModel: model, text };
      }
      lastErr = data?.error?.message || `HTTP ${res.status}`;
      if (res.status !== 429 && res.status !== 503 && res.status !== 404) break;
    } catch (e) {
      lastErr = e.message;
    }
  }
  throw new Error(`Google Gemini (${model}) failed: ${lastErr || 'unknown'}`);
}

async function callConsultantModel({ provider, model, system, user, maxTokens = 10000 }) {
  const prov = String(provider || 'azure-foundry').toLowerCase();
  try {
    if (prov === 'google-gemini') {
      return await callGoogleGemini({ model, system, user, maxTokens });
    }
    return await callAzureFoundry({ model, system, user, maxTokens });
  } catch (primaryErr) {
    // Graceful cross-provider failover if one backend is unconfigured or throttled
    const altProv = prov === 'google-gemini' ? 'azure-foundry' : 'google-gemini';
    const altModel = altProv === 'google-gemini' ? 'gemini-4-helium' : 'gpt-6.3-astra';
    const pSt = getProviderStatus();
    if (pSt[altProv]?.configured) {
      try {
        const res = altProv === 'google-gemini'
          ? await callGoogleGemini({ model: altModel, system, user, maxTokens })
          : await callAzureFoundry({ model: altModel, system, user, maxTokens });
        return { ...res, failoverFrom: `${prov}/${model} (${primaryErr.message})` };
      } catch { /* fall through to deterministic fallback */ }
    }
    return {
      ok: false,
      provider: 'offline-fallback',
      model: 'structured-fallback',
      error: primaryErr.message,
      text: `### Offline Consulting Analysis (${model})\n\nLive LLM backend was unreachable (${primaryErr.message}). Review the attached Fact Base, Codebase Diligence, and AI Brain context directly or configure Azure Foundry / Gemini credentials.`,
    };
  }
}

function escHtml(s) {
  return String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function buildInteractiveDeckHtml({ engagement, slides }) {
  const safeSlides = Array.isArray(slides) && slides.length ? slides : [
    {
      kicker: 'EXECUTIVE SUMMARY · SCQA',
      actionTitle: engagement.title || 'Strategic Recommendation Ready for CEO Review',
      bullets: ['Grounded in live web benchmarks, read-only codebase inspection, and AI Brain history.'],
      callout: 'Navigate slides with Left / Right arrow keys.',
      metrics: [],
    },
  ];
  const slidesJson = JSON.stringify(safeSlides).replace(/<\/script/gi, '<\\/script');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escHtml(engagement.title)} — MBB Consulting Deck</title>
<style>
  :root { --bg:#F6F7F9; --card:#FFFFFF; --ink:#111827; --muted:#5F6B7A; --line:rgba(15,23,42,.10); --accent:#4450BE; --accent-soft:rgba(68,80,190,.09); --good:#0A7950; --warn:#B45309; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:-apple-system,BlinkMacSystemFont,'Inter',sans-serif; background:var(--bg); color:var(--ink); display:flex; flex-direction:column; min-height:100vh; }
  header { height:54px; background:var(--card); border-bottom:1px solid var(--line); display:flex; align-items:center; justify-content:space-between; padding:0 22px; gap:12px; }
  .brand { font-weight:700; font-size:13.5px; display:flex; align-items:center; gap:8px; }
  .pill { font-size:11px; font-weight:600; padding:3px 9px; border-radius:999px; background:var(--accent-soft); color:var(--accent); }
  main { flex:1; display:flex; align-items:center; justify-content:center; padding:24px; }
  .slide { width:100%; max-width:1040px; min-height:560px; background:var(--card); border:1px solid var(--line); border-radius:16px; padding:38px 44px; box-shadow:0 16px 40px rgba(15,23,42,.07); display:flex; flex-direction:column; justify-content:space-between; }
  .kicker { font-size:11.5px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; color:var(--accent); margin-bottom:10px; }
  h1 { margin:0 0 22px; font-size:26px; line-height:1.25; letter-spacing:-0.025em; }
  .metrics { display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:12px; margin-bottom:22px; }
  .metric { background:#F8FAFC; border:1px solid var(--line); border-radius:10px; padding:14px 16px; }
  .metric-val { font-size:22px; font-weight:700; color:var(--accent); }
  .metric-lbl { font-size:12px; color:var(--muted); margin-top:3px; }
  ul { margin:0; padding-left:20px; display:flex; flex-direction:column; gap:11px; font-size:15px; line-height:1.55; color:#1F2937; }
  .callout { margin-top:22px; padding:13px 16px; border-left:3px solid var(--accent); background:var(--accent-soft); border-radius:0 10px 10px 0; font-size:13.5px; font-weight:500; }
  .foot { margin-top:26px; padding-top:14px; border-top:1px solid var(--line); display:flex; justify-content:space-between; align-items:center; font-size:12px; color:var(--muted); }
  .controls { display:flex; gap:8px; align-items:center; }
  button { border:1px solid var(--line); background:var(--card); color:var(--ink); padding:7px 14px; border-radius:8px; font-size:12.5px; font-weight:600; cursor:pointer; }
  button.primary { background:var(--accent); color:#fff; border-color:var(--accent); }
  button:disabled { opacity:.4; cursor:not-allowed; }
  @media print { header, .controls { display:none !important; } .slide { box-shadow:none; border:none; } }
</style>
</head>
<body>
  <header>
    <div class="brand">Workloom Advisory Practice <span class="pill">Private Sandbox · ${escHtml(engagement.id)}</span></div>
    <div class="controls">
      <button id="prev-btn" type="button">← Previous</button>
      <span id="counter" style="font-size:12.5px;font-weight:600;min-width:64px;text-align:center">1 / ${safeSlides.length}</span>
      <button id="next-btn" class="primary" type="button">Next →</button>
      <button onclick="window.print()" type="button">Print / PDF</button>
    </div>
  </header>
  <main>
    <article class="slide" id="slide-stage"></article>
  </main>
<script>
  const SLIDES = ${slidesJson};
  let idx = 0;
  function esc(s){return String(s||'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));}
  function render(){
    const s = SLIDES[idx] || SLIDES[0];
    document.getElementById('counter').textContent = (idx+1) + ' / ' + SLIDES.length;
    document.getElementById('prev-btn').disabled = idx === 0;
    document.getElementById('next-btn').disabled = idx === SLIDES.length - 1;
    const metricsHtml = (s.metrics||[]).length ? '<div class="metrics">' + s.metrics.map(m => '<div class="metric"><div class="metric-val">' + esc(m.value) + '</div><div class="metric-lbl">' + esc(m.label) + '</div></div>').join('') + '</div>' : '';
    const bulletsHtml = (s.bullets||[]).length ? '<ul>' + s.bullets.map(b => '<li>' + esc(b) + '</li>').join('') + '</ul>' : '';
    const calloutHtml = s.callout ? '<div class="callout">' + esc(s.callout) + '</div>' : '';
    document.getElementById('slide-stage').innerHTML =
      '<div><div class="kicker">' + esc(s.kicker || 'CONSULTING BRIEF') + '</div><h1>' + esc(s.actionTitle || s.title) + '</h1>' + metricsHtml + bulletsHtml + calloutHtml + '</div>' +
      '<div class="foot"><span>CONFIDENTIAL · PRIVATE CEO SANDBOX (TEAM NOT NOTIFIED)</span><span>Slide ' + (idx+1) + ' of ' + SLIDES.length + ' · ' + esc(s.source || 'Cited Evidence') + '</span></div>';
  }
  document.getElementById('prev-btn').onclick = () => { if (idx > 0) { idx--; render(); } };
  document.getElementById('next-btn').onclick = () => { if (idx < SLIDES.length - 1) { idx++; render(); } };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === ' ') { if (idx < SLIDES.length - 1) { idx++; render(); } }
    if (e.key === 'ArrowLeft') { if (idx > 0) { idx--; render(); } }
  });
  render();
</script>
</body>
</html>`;
}

function tryParseJsonBlock(text) {
  if (!text) return null;
  const fenced = text.match(/```json\s*([\s\S]*?)```/i);
  const raw = fenced ? fenced[1] : text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  if (!raw || raw.length < 2) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

export function createConsultancyEngine({ mcpPlane, dataDir, repoDir, aiBrain = null, cpoRunner = null } = {}) {
  const configFile = dataDir ? join(dataDir, 'consultancy-config.json') : null;
  const engagementsFile = dataDir ? join(dataDir, 'consultancy-engagements.json') : null;
  const decksDir = dataDir ? join(dataDir, 'consultancy-decks') : null;

  function loadModelConfig() {
    const saved = safeReadJson(configFile, null);
    const defaults = {};
    for (const p of CONSULTANT_PERSONAS) {
      defaults[p.id] = { provider: p.defaultProvider, model: p.defaultModel, enabled: true };
    }
    if (!saved || !saved.assignments) return { preset: 'frontier_2026', assignments: defaults };
    const merged = { ...defaults };
    for (const [id, val] of Object.entries(saved.assignments)) {
      if (merged[id] && val) {
        // Auto-upgrade any deprecated older model IDs to late-2026 frontier parity defaults
        const modelValid = VALID_MODELS.has(val.model);
        merged[id] = {
          provider: modelValid ? (val.provider || merged[id].provider) : merged[id].provider,
          model: modelValid ? val.model : merged[id].model,
          enabled: val.enabled !== false,
        };
      }
    }
    return { preset: MODEL_PRESETS[saved.preset] ? saved.preset : 'frontier_2026', assignments: merged, updatedAt: saved.updatedAt || null };
  }

  function saveModelConfig({ preset = 'custom', assignments = {} } = {}) {
    const cur = loadModelConfig();
    if (preset && MODEL_PRESETS[preset]) {
      const next = {};
      for (const p of CONSULTANT_PERSONAS) {
        const pa = MODEL_PRESETS[preset].assignments[p.id];
        next[p.id] = { provider: pa.provider, model: pa.model, enabled: cur.assignments[p.id]?.enabled !== false };
      }
      const out = { preset, assignments: next, updatedAt: new Date().toISOString() };
      safeWriteJson(configFile, out);
      return out;
    }
    const next = { ...cur.assignments };
    for (const [id, val] of Object.entries(assignments || {})) {
      if (!next[id]) continue;
      next[id] = {
        provider: val.provider || next[id].provider,
        model: val.model || next[id].model,
        enabled: val.enabled !== undefined ? Boolean(val.enabled) : next[id].enabled,
      };
    }
    const out = { preset: 'custom', assignments: next, updatedAt: new Date().toISOString() };
    safeWriteJson(configFile, out);
    return out;
  }

  function loadEngagements() {
    return safeReadJson(engagementsFile, []);
  }

  function saveEngagements(list) {
    safeWriteJson(engagementsFile, list.slice(-30));
  }

  function updateEngagement(id, mutator) {
    const list = loadEngagements();
    const idx = list.findIndex((e) => e.id === id);
    if (idx < 0) return null;
    mutator(list[idx]);
    list[idx].updatedAt = new Date().toISOString();
    saveEngagements(list);
    return list[idx];
  }

  function getRosterAndModels() {
    const cfg = loadModelConfig();
    const providers = getProviderStatus();
    return {
      ok: true,
      sandboxNotice: 'Private Consulting Firm Sandbox — strictly read-only. Never wakes up or modifies your active engineering/product team.',
      providers,
      presets: Object.entries(MODEL_PRESETS).map(([id, v]) => ({ id, label: v.label })),
      catalog: MODEL_CATALOG.map((m) => ({ ...m, configured: Boolean(providers[m.provider]?.configured) })),
      preset: cfg.preset,
      personas: CONSULTANT_PERSONAS.map((p) => ({
        ...p,
        assignment: cfg.assignments[p.id] || { provider: p.defaultProvider, model: p.defaultModel, enabled: true },
      })),
    };
  }

  function buildInvestigatorTracks(repoDir, truthMap, focusPaths = []) {
    const pkgs = (truthMap?.packages || []).map((p) => p.pkg);
    const has = (prefix) => pkgs.some((p) => p === prefix || p.startsWith(`${prefix}/`)) || existsSync(join(repoDir, prefix));
    const tracks = [];
    if (has('apps/web')) {
      tracks.push({ id: 'frontend_ux', label: 'Frontend UI & Web Routes', dirs: ['apps/web', 'packages/ui'].filter((d) => has(d)), focus: 'Pages, components, flows, state management, forms, client errors & tests' });
    }
    if (has('apps/api')) {
      tracks.push({ id: 'api_auth', label: 'API Routes, Auth & Services', dirs: ['apps/api'], focus: 'HTTP endpoints, auth/OAuth, permissions, webhooks, billing meters & API tests' });
    }
    if (has('packages') || has('capabilities')) {
      tracks.push({ id: 'kernel_db', label: 'Kernel, Contracts, Capabilities & DB', dirs: ['packages', 'capabilities'].filter((d) => has(d)), focus: 'Zod contracts, kernel invariants, DB schemas/migrations, approvals, core capabilities & tests' });
    }
    if (has('app-packages') || has('apps/e2e')) {
      tracks.push({ id: 'apps_e2e', label: 'App Packages, Wren/MCP & E2E Tests', dirs: ['app-packages', 'apps/e2e'].filter((d) => has(d)), focus: 'Vertical app-packages, workflows, Wren/MCP wiring, E2E specs & docs' });
    }
    if (!tracks.length) {
      // Non-monorepo / single-src repo fallback (e.g. wrkl-oss)
      const topDirs = [...new Set(pkgs.map((p) => p.split('/').slice(0, 2).join('/')))].slice(0, 4);
      for (let i = 0; i < Math.max(1, topDirs.length); i++) {
        const d = topDirs[i] || 'src';
        tracks.push({ id: `track_${i + 1}`, label: `Subsystem: ${d}`, dirs: [d], focus: 'Implementation reality, exported APIs, edge cases & test coverage' });
      }
    }
    if (focusPaths.length) {
      tracks[0].focus += ` · Priority focus paths: ${focusPaths.slice(0, 8).join(', ')}`;
    }
    return tracks.slice(0, 4);
  }

  async function runSubsystemInvestigator({ track, problem, scqa, truthMapText, maxTurns = 5, assign }) {
    const filesRead = new Set();
    const transcript = [];
    const sys = [
      `You are a Principal Codebase Investigator auditing ONLY the "${track.label}" subsystem (dirs: ${track.dirs.join(', ')}).`,
      'Your job is 100% FACTUAL verification of what is DONE, PARTIAL, or MISSING in the real repository.',
      'Available strictly read-only tools:',
      '- rg_search: {"query":"exact text","dir":"optional/subdir","maxHits":18}',
      '- list_files: {"dir":"optional/subdir","pattern":"optional substring","limit":40}',
      '- read_outline: {"path":"relative/file.ts"}',
      '- read_lines: {"path":"relative/file.ts","startLine":1,"endLine":120}',
      '- git_log_path: {"path":"relative/dir-or-file","limit":8}',
      'Each turn, return ONLY valid JSON in ONE of two shapes:',
      '1) To inspect more code (batch up to 4 tool calls per turn): {"toolCalls":[{"tool":"rg_search","args":{"query":"...","dir":"..."}}]}',
      '2) When you have verified the facts: {"done":true,"ledger":[{"item":"feature or claim","status":"DONE|PARTIAL|MISSING","evidence":["exact/path.ts:42"],"tests":["exact/test.ts"],"gap":"concrete gap or empty if DONE"}],"keyFindings":["crisp factual bullet with file:line"]}',
      'NEVER invent file paths or line numbers. Only cite files returned by your tool calls.',
    ].join('\n');

    let finalOut = null;
    for (let turn = 1; turn <= maxTurns; turn++) {
      const mustFinish = turn === maxTurns;
      const userMsg = JSON.stringify({
        turn: `${turn}/${maxTurns}`,
        instruction: mustFinish
          ? 'FINAL TURN: Return {"done":true,"ledger":[...],"keyFindings":[...]} summarizing every verified DONE / PARTIAL / MISSING item with exact file:line citations.'
          : 'Inspect this subsystem thoroughly (follow imports, routes, callers, and tests). Batch 3-4 tool calls or return {"done":true,...} once verified.',
        problem,
        scqa,
        subsystem: track,
        repoTruthMap: turn === 1 ? truthMapText.slice(0, 9500) : '(already provided in turn 1)',
        priorToolResults: transcript.slice(-4),
      });
      const res = await callConsultantModel({
        provider: assign.provider,
        model: assign.model,
        system: sys,
        user: userMsg,
        maxTokens: 3200,
      }).catch(() => null);
      const parsed = tryParseJsonBlock(res?.text || '');
      if (!parsed) {
        if (mustFinish) break;
        continue;
      }
      if (parsed.done || Array.isArray(parsed.ledger) && (!Array.isArray(parsed.toolCalls) || !parsed.toolCalls.length)) {
        finalOut = parsed;
        break;
      }
      const calls = Array.isArray(parsed.toolCalls) ? parsed.toolCalls.slice(0, 4) : [];
      if (!calls.length) break;
      const results = [];
      for (const c of calls) {
        const r = executeRepoTool(repoDir, c);
        if (r?.path) filesRead.add(r.path);
        if (Array.isArray(r?.hits)) r.hits.forEach((h) => { if (h.path) filesRead.add(h.path); });
        if (Array.isArray(r?.files)) r.files.slice(0, 12).forEach((f) => filesRead.add(f));
        results.push({ call: c, result: r });
      }
      transcript.push({ turn, results });
    }

    return {
      trackId: track.id,
      trackLabel: track.label,
      dirs: track.dirs,
      modelUsed: `${assign.provider}/${assign.model}`,
      turnsUsed: transcript.length + 1,
      filesRead: [...filesRead],
      ledger: Array.isArray(finalOut?.ledger) ? finalOut.ledger.slice(0, 16) : [],
      keyFindings: Array.isArray(finalOut?.keyFindings) ? finalOut.keyFindings.slice(0, 10) : [],
    };
  }

  async function runEngagementPipeline(engId) {
    const eng = loadEngagements().find((e) => e.id === engId);
    if (!eng) return;
    const cfg = eng.modelSnapshot || loadModelConfig().assignments;
    const activeIds = new Set(eng.selectedPersonas || CONSULTANT_PERSONAS.map((p) => p.id));
    activeIds.add('managing_partner');

    const logStep = (stage, label, status, detail = '', modelUsed = '') => {
      updateEngagement(engId, (e) => {
        e.currentStage = stage;
        e.stages = e.stages || [];
        const existing = e.stages.find((s) => s.stage === stage);
        if (existing) {
          existing.status = status;
          existing.detail = detail || existing.detail;
          if (modelUsed) existing.modelUsed = modelUsed;
          existing.updatedAt = new Date().toISOString();
        } else {
          e.stages.push({ stage, label, status, detail, modelUsed, startedAt: new Date().toISOString() });
        }
      });
    };

    try {
      const contracts = readRepoContracts(repoDir);
      const brainHits = aiBrain ? await aiBrain.queryBrain({ query: eng.problem, topK: 8 }) : { hits: [], graphConnections: [] };
      const brainSummary = (brainHits.hits || []).map((h) => `[${h.id}] ${h.title}: ${h.excerpt.slice(0, 180)}`).join('\n');

      // ─── STAGE 1: Managing Partner Problem Framing (SCQA + MECE Issue Tree + Day-1 Hypothesis) ───
      const depthBudget = DEPTH_BUDGETS[eng.depth || 'standard'] || DEPTH_BUDGETS.standard;
      logStep('stage_1_framing', '1. Partner Framing (SCQA & MECE Tree)', 'running', 'Decomposing problem into MECE branches & search queries');
      const mpAssign = cfg.managing_partner || { provider: 'azure-foundry', model: 'gpt-6.3-astra' };
      const framingPrompt = [
        `CLIENT PROBLEM:\n${eng.problem}`,
        eng.contextHint ? `\nEXTRA CEO CONTEXT:\n${eng.contextHint}` : '',
        eng.kickoffNotes?.length ? `\nLIVE KICKOFF CALL NOTES CAPTURED WITH CEO:\n${eng.kickoffNotes.map((n) => `- [${n.category}] (${n.author}): ${n.note}`).join('\n')}` : '',
        eng.kickoffTranscript ? `\nLIVE KICKOFF CALL TRANSCRIPT WITH CEO:\n${String(eng.kickoffTranscript).slice(-6000)}` : '',
        `\nEXISTING PRODUCT BIBLE:\n${(contracts.productBible?.excerpt || '(none)').slice(0, 1400)}`,
        `\nEXISTING DESIGN.md:\n${(contracts.designSystem?.excerpt || '(none)').slice(0, 1000)}`,
        `\nACTIVE 4-LAYER AI BRAIN MEMORY:\n${brainSummary || '(none)'}`,
        `\nReturn ONLY a JSON object with keys: "title" (crisp 6-10 word engagement title), "scqa" ({situation, complication, question, day1Hypothesis}), "meceBranches" (array of 3-4 {branch, keyQuestion, metric}), "webQueries" (array of ${depthBudget.webQueriesRound1} distinct, high-signal competitor, pricing, docs, benchmark & UX search queries), "codeKeywords" (array of 8 codebase search keywords).`,
      ].join('\n');

      const framingRes = await callConsultantModel({
        provider: mpAssign.provider,
        model: mpAssign.model,
        system: `You are the Principal Advisory Lead (Staff Product + Principal Systems Architect) framing a concrete engineering & product investigation for a shipping team — never a corporate boardroom.\n${MBB_RIGOR_RULES}`,
        user: framingPrompt,
        maxTokens: 5000,
      });
      const framing = tryParseJsonBlock(framingRes.text) || {
        title: eng.problem.slice(0, 72),
        scqa: {
          situation: 'Workloom operates an ambitious AI-native platform and executive studio.',
          complication: eng.problem,
          question: 'What is the highest-leverage strategic, UX, and architectural path forward?',
          day1Hypothesis: 'Radical simplification of entry/exit workflows paired with phased engineering beats feature sprawl.',
        },
        meceBranches: [
          { branch: 'Market & Competitive Positioning', keyQuestion: 'What sets category leaders apart?', metric: 'Conversion & retention benchmarks' },
          { branch: 'Product & Customer UX Friction', keyQuestion: 'Where do busy users stall or abandon?', metric: 'Clicks & seconds to first value' },
          { branch: 'Technical & Unit Economics Reality', keyQuestion: 'What is the cleanest shippable architecture & margin?', metric: 'Build weeks & cost per user action' },
        ],
        webQueries: [eng.problem.slice(0, 80) + ' best practices benchmarks 2026', 'Stripe Linear Google AI Studio UX patterns'],
        codeKeywords: eng.problem.split(/\W+/).filter((w) => w.length >= 4).slice(0, 5),
      };
      updateEngagement(engId, (e) => {
        if (framing.title) e.title = String(framing.title).slice(0, 110);
        e.framing = framing;
      });
      logStep('stage_1_framing', '1. Partner Framing (SCQA & MECE Tree)', 'done', `Framed ${(framing.meceBranches || []).length} MECE branches`, `${framingRes.provider}/${framingRes.model}`);

      // ─── STAGE 2: Depth-Scaled 2-Round Searlo Web Research + Domain-Diversified Primary-Source Browse + Codebase Diligence ───
      logStep('stage_2_workstreams', '2. Deep Fact-Finding Workstreams', 'running', `Running ${depthBudget.webQueriesRound1}${depthBudget.webQueriesRound2 ? `+${depthBudget.webQueriesRound2}` : ''} Searlo web queries, browsing up to ${depthBudget.webBrowsePages} primary-source pages & codebase diligence`);

      const round1Queries = (framing.webQueries || []).slice(0, depthBudget.webQueriesRound1);
      const citations = [];
      const deepWebPages = [];
      const seenUrls = new Set();
      let webQueriesExecuted = 0;

      const ingestSearchBatches = (batches) => {
        for (const sr of batches) {
          for (const r of (sr?.results || [])) {
            if (!r?.url || seenUrls.has(r.url)) continue;
            seenUrls.add(r.url);
            citations.push({ title: r.title, url: r.url, snippet: (r.snippet || '').slice(0, 260) });
          }
        }
      };

      if (activeIds.has('market_associate') || activeIds.has('economics_analyst') || eng.depth === 'exhaustive') {
        // Round 1: Parallel broad competitor, pricing, docs & UX searches
        if (round1Queries.length) {
          webQueriesExecuted += round1Queries.length;
          const r1Batches = await Promise.all(round1Queries.map((q) => webSearch({ query: q, limit: 5 }).catch(() => ({ results: [] }))));
          ingestSearchBatches(r1Batches);
        }

        // Round 2 (deep & exhaustive): Precision follow-up queries to fill missing pricing, docs, or benchmark gaps
        if (depthBudget.webQueriesRound2 > 0 && citations.length > 0) {
          try {
            const plannerAssign = getProviderStatus()['azure-foundry']?.configured
              ? { provider: 'azure-foundry', model: 'gpt-6.2-sol' }
              : (cfg.market_associate || { provider: 'google-gemini', model: 'gemini-4-helium' });
            const r2PlanRes = await callConsultantModel({
              provider: plannerAssign.provider,
              model: plannerAssign.model,
              system: `You are a Deep Research Planner. Review Round 1 web search results and propose up to ${depthBudget.webQueriesRound2} targeted follow-up search queries to find missing primary-source pricing pages, technical docs, real benchmarks, or counter-evidence. Return ONLY JSON: {"followUpQueries":["query 1","query 2"]}.`,
              user: JSON.stringify({
                problem: eng.problem,
                scqa: framing.scqa,
                round1Queries,
                round1Results: citations.slice(0, 18).map((c) => ({ title: c.title, url: c.url, snippet: c.snippet.slice(0, 140) })),
              }),
              maxTokens: 900,
            });
            const r2Plan = tryParseJsonBlock(r2PlanRes.text);
            const r2Queries = (r2Plan?.followUpQueries || [])
              .map((q) => String(q || '').trim())
              .filter((q) => q && !round1Queries.includes(q))
              .slice(0, depthBudget.webQueriesRound2);
            if (r2Queries.length) {
              webQueriesExecuted += r2Queries.length;
              const r2Batches = await Promise.all(r2Queries.map((q) => webSearch({ query: q, limit: 5 }).catch(() => ({ results: [] }))));
              ingestSearchBatches(r2Batches);
            }
          } catch { /* non-fatal: continue with Round 1 results */ }
        }

        // Deep-read full primary-source text from domain-diversified top URLs in parallel (max 2 pages/domain)
        const browseTargets = selectDomainDiversifiedUrls(citations, depthBudget.webBrowsePages, 2);
        const browsed = await Promise.all(browseTargets.map((c) => webBrowse({ url: c.url, screenshot: false }).catch(() => null)));
        for (let bi = 0; bi < browsed.length; bi++) {
          const br = browsed[bi];
          if (br?.text && br.text.length > 120) {
            deepWebPages.push({ title: browseTargets[bi].title, url: browseTargets[bi].url, textExcerpt: br.text.slice(0, depthBudget.webPageChars) });
          }
        }
      }
      const boundedCitations = citations.slice(0, depthBudget.maxCitations);

      // ─── LAYER 0: Deterministic Repo Truth Map (0 LLM tokens, <2s, cached per git HEAD) ───
      const cacheDir = dataDir ? join(dataDir, 'brain') : null;
      const truthMap = repoDir ? buildRepoTruthMap(repoDir, { cacheDir }) : { available: false };
      const truthMapText = truthMap.available ? formatRepoTruthMap(truthMap, eng.depth === 'exhaustive' ? 14000 : 6500) : '';

      const codeDiligence = activeIds.has('consultant_cto') || eng.depth === 'exhaustive'
        ? inspectCodebaseReadOnly(repoDir, [...(framing.codeKeywords || []), eng.problem, eng.contextHint], {
          focusPaths: eng.focusPaths || [],
          depth: eng.depth || 'standard',
        })
        : { available: false, matches: [], costDocs: [], outlines: [] };
      if (truthMap.available) {
        codeDiligence.repoTruthStats = truthMap.stats;
        codeDiligence.repoTruthMap = truthMapText;
      }

      // Layer 1B (EXHAUSTIVE MODE): Parallel Multi-Turn Subsystem Investigators on gpt-6.2-sol!
      let verifiedLedger = [];
      let investigatorReports = [];
      const seenAllFiles = new Set((codeDiligence.matches || []).map((m) => m.path));
      if (eng.depth === 'exhaustive' && truthMap.available) {
        const budget = DEPTH_BUDGETS.exhaustive;
        const tracks = buildInvestigatorTracks(repoDir, truthMap, eng.focusPaths || []).slice(0, budget.investigatorTracks);
        const invAssign = getProviderStatus()['azure-foundry']?.configured
          ? { provider: 'azure-foundry', model: 'gpt-6.2-sol' }
          : (cfg.consultant_cto || { provider: 'google-gemini', model: 'gemini-4-helium' });
        logStep(
          'stage_2a_exhaustive',
          '2A. Exhaustive Multi-Turn Codebase Investigators',
          'running',
          `Launching ${tracks.length} parallel investigators (${tracks.map((t) => t.label).join(' · ')}) on ${invAssign.model}`,
          `${invAssign.provider}/${invAssign.model}`,
        );
        investigatorReports = await Promise.all(
          tracks.map((track) => runSubsystemInvestigator({
            track,
            problem: eng.problem,
            scqa: framing.scqa,
            truthMapText,
            maxTurns: budget.investigatorTurns,
            assign: invAssign,
          })),
        );
        for (const rep of investigatorReports) {
          for (const f of (rep.filesRead || [])) seenAllFiles.add(f);
          for (const item of (rep.ledger || [])) {
            verifiedLedger.push({
              track: rep.trackLabel,
              item: String(item.item || '').slice(0, 160),
              status: ['DONE', 'PARTIAL', 'MISSING'].includes(String(item.status || '').toUpperCase())
                ? String(item.status).toUpperCase()
                : 'PARTIAL',
              evidence: Array.isArray(item.evidence) ? item.evidence.slice(0, 5) : [],
              tests: Array.isArray(item.tests) ? item.tests.slice(0, 3) : [],
              gap: String(item.gap || '').slice(0, 220),
            });
          }
        }
        codeDiligence.investigatorReports = investigatorReports;
        codeDiligence.verifiedLedger = verifiedLedger;
        codeDiligence.allInspectedPaths = [...seenAllFiles];
        logStep(
          'stage_2a_exhaustive',
          '2A. Exhaustive Multi-Turn Codebase Investigators',
          'done',
          `${seenAllFiles.size} real files inspected across ${tracks.length} subsystems · ${verifiedLedger.length} verified DONE/PARTIAL/MISSING facts`,
          `${invAssign.provider}/${invAssign.model}`,
        );
      }

      // Layer 2: Bounded Read-Only Drill-Down for Consultant CTO (Map -> Search/Outline/Slice within token budget!)
      const drillSlices = [];
      if (activeIds.has('consultant_cto') && codeDiligence.available && eng.depth !== 'exhaustive') {
        const ctoAssign = cfg.consultant_cto || { provider: 'azure-foundry', model: 'gpt-6.3-astra' };
        const budget = DEPTH_BUDGETS[eng.depth || 'standard'] || DEPTH_BUDGETS.standard;
        try {
          const planRes = await callConsultantModel({
            provider: ctoAssign.provider,
            model: ctoAssign.model,
            system: `You are Consultant CTO planning a strictly read-only deep code drill-down. Return ONLY valid JSON: {"searches":[{"query":"symbol","dir":"app-packages/channels"}],"reads":[{"path":"capabilities/mailbox/src/account.ts","startLine":1,"endLine":100}]}. Pick up to ${budget.drillMaxReads} highest-leverage files or searches missing from the initial map.`,
            user: JSON.stringify({
              problem: eng.problem,
              scqa: framing.scqa,
              appCatalog: (codeDiligence.appCatalogExcerpt || '').slice(0, 1800),
              repoTruthMap: truthMapText.slice(0, 3200),
              packagesCovered: codeDiligence.packagesCovered,
              initialFiles: (codeDiligence.matches || []).map((m) => ({ path: m.path, line: m.line })),
              outlines: (codeDiligence.outlines || []).slice(0, 6),
            }),
            maxTokens: 1500,
          });
          const drillPlan = extractJsonBlock(planRes.text) || {};
          for (const sr of (drillPlan.searches || []).slice(0, 4)) {
            const hits = searchRepoLines(repoDir, sr.query, sr.dir || '', 6);
            for (const h of hits.slice(0, 2)) {
              if (drillSlices.length >= budget.drillMaxReads) break;
              const sl = readCodeSlice(repoDir, h.path, Math.max(1, h.line - 10), h.line + 60);
              if (sl) { drillSlices.push(sl); seenAllFiles.add(sl.path); }
            }
          }
          for (const rd of (drillPlan.reads || []).slice(0, budget.drillMaxReads)) {
            if (drillSlices.length >= budget.drillMaxReads) break;
            const sl = readCodeSlice(repoDir, rd.path, rd.startLine || 1, rd.endLine || 100);
            if (sl) { drillSlices.push(sl); seenAllFiles.add(sl.path); }
          }
          codeDiligence.drillSlices = drillSlices;
          codeDiligence.allInspectedPaths = [...seenAllFiles];
        } catch { /* non-fatal: proceed with Layer 1 map */ }
      }

      // Run enabled workstream consultants in parallel (ALL personas now receive verified repo truth & ledger!)
      const sharedRepoFacts = {
        repoTruthStats: truthMap.stats || null,
        verifiedImplementationLedger: verifiedLedger.slice(0, 40),
        webPagesSample: (truthMap.webPages || []).slice(0, 35).map((w) => w.route),
      };
      const workstreamTasks = [];

      if (activeIds.has('market_associate')) {
        const a = cfg.market_associate || { provider: 'azure-foundry', model: 'kimi-k3.1-pro' };
        workstreamTasks.push((async () => {
          const r = await callConsultantModel({
            provider: a.provider,
            model: a.model,
            system: `You are a Market & Competitive Research Engineer. Produce a sharp, evidence-packed Competitive & Pattern Fact Base (<=850 words) for builders: exact pricing tiers, UX mechanics, architectural choices, and switching friction mined from the primary-source URLs read — zero marketing fluff.\n${MBB_RIGOR_RULES}`,
            user: JSON.stringify({ problem: eng.problem, scqa: framing.scqa, liveWebCitations: boundedCitations, primarySourcePagesRead: deepWebPages }),
            maxTokens: 8000,
          });
          return { id: 'market_associate', name: 'Strategy & Market Fact Base', modelUsed: `${r.provider}/${r.model}`, content: r.text };
        })());
      }

      if (activeIds.has('consultant_cpo')) {
        const a = cfg.consultant_cpo || { provider: 'google-gemini', model: 'gemini-4-helium' };
        workstreamTasks.push((async () => {
          const r = await callConsultantModel({
            provider: a.provider,
            model: a.model,
            system: `You are a Staff Product Designer & UX Engineer (Linear / Stripe / Apple craft). Deliver a crisp Product & Interaction Critique (<=700 words): concrete entry/exit friction, exact screen/state changes, progressive disclosure, and edge cases — written for engineers and designers, not executives.\n${MBB_RIGOR_RULES}`,
            user: JSON.stringify({ problem: eng.problem, scqa: framing.scqa, mece: framing.meceBranches, sharedRepoFacts, productBible: (contracts.productBible?.excerpt || '').slice(0, 1200), designMd: (contracts.designSystem?.excerpt || '').slice(0, 1200), citations: boundedCitations.slice(0, 8), primarySourcePagesRead: deepWebPages.slice(0, 2) }),
            maxTokens: 7000,
          });
          return { id: 'consultant_cpo', name: 'Product & UX Craft Assessment', modelUsed: `${r.provider}/${r.model}`, content: r.text };
        })());
      }

      if (activeIds.has('consultant_cto')) {
        const a = cfg.consultant_cto || { provider: 'azure-foundry', model: 'gpt-6.3-astra' };
        workstreamTasks.push((async () => {
          const r = await callConsultantModel({
            provider: a.provider,
            model: a.model,
            system: `You are a Principal Systems Architect performing read-only Codebase Diligence (<=700 words). Cite ONLY actual file paths from the Codebase Diligence input — never invent files. Pinpoint root causes, bottlenecks, security/data invariants, exact files to touch, and honest engineering effort.\n${MBB_RIGOR_RULES}`,
            user: JSON.stringify({ problem: eng.problem, scqa: framing.scqa, codebaseDiligence: codeDiligence, brainMemory: brainSummary }),
            maxTokens: 7000,
          });
          return { id: 'consultant_cto', name: 'Technical Codebase Diligence', modelUsed: `${r.provider}/${r.model}`, content: r.text };
        })());
      }

      if (activeIds.has('economics_analyst')) {
        const a = cfg.economics_analyst || { provider: 'azure-foundry', model: 'gpt-6.3-astra' };
        workstreamTasks.push((async () => {
          const r = await callConsultantModel({
            provider: a.provider,
            model: a.model,
            system: `You are a Systems Economics & Pricing Analyst. Deliver a concrete Unit Economics & ROI Brief (<=650 words): token/API/infra COGS per user action, margin math, 80/20 effort-vs-impact table, and explicit assumptions grounded in the real pricing pages read.\n${MBB_RIGOR_RULES}`,
            user: JSON.stringify({ problem: eng.problem, scqa: framing.scqa, sharedRepoFacts, costDocs: codeDiligence.costDocs || [], citations: boundedCitations.slice(0, 8), primarySourcePagesRead: deepWebPages }),
            maxTokens: 6500,
          });
          return { id: 'economics_analyst', name: 'Unit Economics & ROI Model', modelUsed: `${r.provider}/${r.model}`, content: r.text };
        })());
      }

      const workstreams = await Promise.all(workstreamTasks);
      const inspectedPaths = codeDiligence.allInspectedPaths?.length
        ? codeDiligence.allInspectedPaths
        : (codeDiligence.matches || []).map((m) => m.path);
      updateEngagement(engId, (e) => {
        e.citations = boundedCitations;
        e.webQueriesExecuted = webQueriesExecuted;
        e.deepPagesReadCount = deepWebPages.length;
        e.codeFilesInspected = inspectedPaths;
        e.verifiedLedger = verifiedLedger;
        e.repoTruthStats = truthMap.stats || null;
        e.workstreams = workstreams;
      });
      logStep('stage_2_workstreams', '2. Deep Fact-Finding Workstreams', 'done', `${workstreams.length} workstreams · ${webQueriesExecuted} web queries · ${boundedCitations.length} citations (${deepWebPages.length} full pages read) · ${inspectedPaths.length} code files (${(codeDiligence.packagesCovered || []).length} packages)`);

      // ─── STAGE 3: "The Bake" — Internal Red-Team Challenge + Active Repo Fact-Check ───
      let redTeamCritique = null;
      if (activeIds.has('red_team_critic')) {
        logStep('stage_3_bake', '3. "The Bake" (Red-Team Critique)', 'running', eng.depth === 'exhaustive' ? 'Fact-checking DONE/MISSING claims directly against repo + AI Brain conflicts' : 'Cross-model partner challenging claims, blind spots & AI Brain conflicts');
        const rtAssign = cfg.red_team_critic || { provider: 'google-gemini', model: 'gemini-4-neon' };
        const brainAudit = aiBrain ? aiBrain.auditContradictions() : { warnings: [], explicitConflicts: [] };
        const rtVerifyResults = [];
        if (eng.depth === 'exhaustive' && truthMap.available) {
          try {
            const vPlanRes = await callConsultantModel({
              provider: rtAssign.provider,
              model: rtAssign.model,
              system: `You are Red-Team Principal Engineer selecting up to ${DEPTH_BUDGETS.exhaustive.redTeamVerifyCalls} read-only repo checks to verify questionable DONE or MISSING claims in the workstreams. Return ONLY JSON: {"toolCalls":[{"tool":"rg_search"|"read_lines"|"git_log_path","args":{...}}]}`,
              user: JSON.stringify({ problem: eng.problem, verifiedLedger: verifiedLedger.slice(0, 35), workstreams: workstreams.map((w) => ({ id: w.id, excerpt: String(w.content || '').slice(0, 1400) })) }),
              maxTokens: 1200,
            });
            const vPlan = tryParseJsonBlock(vPlanRes.text);
            for (const c of (vPlan?.toolCalls || []).slice(0, DEPTH_BUDGETS.exhaustive.redTeamVerifyCalls)) {
              const r = executeRepoTool(repoDir, c);
              if (r?.path) seenAllFiles.add(r.path);
              rtVerifyResults.push({ call: c, result: r });
            }
          } catch { /* non-fatal */ }
        }
        const rtRes = await callConsultantModel({
          provider: rtAssign.provider,
          model: rtAssign.model,
          system: `You are the Independent Red-Team Principal Engineer reviewing this brief before the team builds it. Be direct, technical, and 100% anti-sycophantic (<=550 words). Call out: (1) any claim contradicted by the repo fact-check or missing file citations, (2) where the initial premise creates needless complexity or wrong abstractions, (3) conflicts with prior Knowledge Brain decisions, (4) hidden failure modes, migration risks, or scope creep.\n${MBB_RIGOR_RULES}`,
          user: JSON.stringify({ problem: eng.problem, framing, workstreams, verifiedLedger: verifiedLedger.slice(0, 35), redTeamRepoFactChecks: rtVerifyResults, brainAudit, brainMemory: brainSummary }),
          maxTokens: 6000,
        });
        redTeamCritique = { modelUsed: `${rtRes.provider}/${rtRes.model}`, factChecksCount: rtVerifyResults.length, content: rtRes.text };
        updateEngagement(engId, (e) => {
          e.redTeamCritique = redTeamCritique;
          if (seenAllFiles.size > (e.codeFilesInspected || []).length) e.codeFilesInspected = [...seenAllFiles];
        });
        logStep('stage_3_bake', '3. "The Bake" (Red-Team Critique)', 'done', rtVerifyResults.length ? `Red-Team completed (${rtVerifyResults.length} live repo fact-checks)` : 'Red-Team challenge completed', redTeamCritique.modelUsed);
      }

      // ─── STAGE 4: Managing Partner Final Pyramid-Principle Board Memo ───
      logStep('stage_4_synthesis', '4. Partner Synthesis (Board Memo)', 'running', 'Writing Answer-First Board Memo & 3 Strategic Options');
      const synthRes = await callConsultantModel({
        provider: mpAssign.provider,
        model: mpAssign.model,
        system: [
          'You are the Principal Advisory Lead writing the final Builder-Grade Technical & Product Advisory for the team that will actually implement it (NOT a corporate boardroom deck).',
          'Write crisp, scannable publication Markdown structured STRICTLY with:',
          '1. **Engineering Verdict (Answer First)** — 2-4 crisp sentences stating what to build, why, and what NOT to build.',
          '2. **Where We Push Back on the Premise** — honest, file-anchored corrections to wrong assumptions or over-engineering.',
          '3. **3 Concrete Build Options** (Option A: Pragmatic 80/20 Ship · Option B: Flagship Complete Build · Option C: Minimal / Defer) with a Markdown comparison table (`Option | Files Touched | Effort | Risk | Cost/ROI | Verdict`).',
          '4. **File-Anchored Root-Cause & Evidence Map** — Markdown table linking observed issues to exact repo paths (`path/to/file`), real market citations, and UX/economics findings.',
          '5. **Execution Plan & Verification Gates** — concrete wave breakdown, exact files to change, and objective E2E / test kill criteria.',
          MBB_RIGOR_RULES,
        ].join('\n'),
        user: JSON.stringify({ problem: eng.problem, framing, verifiedLedger: verifiedLedger.slice(0, 45), workstreams, redTeamCritique, citations }),
        maxTokens: 12000,
      });
      updateEngagement(engId, (e) => {
        e.boardMemoMarkdown = synthRes.text;
        e.boardMemoModel = `${synthRes.provider}/${synthRes.model}`;
      });
      logStep('stage_4_synthesis', '4. Partner Synthesis (Board Memo)', 'done', 'Board Memo finalized', `${synthRes.provider}/${synthRes.model}`);

      // ─── STAGE 5: Interactive Consulting Slide Deck (BCG Deckster-style) ───
      if (activeIds.has('deck_architect')) {
        logStep('stage_5_deck', '5. Interactive Consulting Slide Deck', 'running', 'Building Action-Title slide presentation');
        const dkAssign = cfg.deck_architect || { provider: 'azure-foundry', model: 'deepseek-v4.1-flash-1017' };
        const deckRes = await callConsultantModel({
          provider: dkAssign.provider,
          model: dkAssign.model,
          system: `You are a BCG Deckster Presentation Architect. Convert the Consulting Board Memo into a crisp 8-slide JSON deck. EVERY slide MUST have an Action Title stating the insight (not a generic topic label).\nReturn ONLY JSON: { "slides": [ { "kicker": "string", "actionTitle": "string", "metrics": [{"value":"string","label":"string"}], "bullets": ["string"], "callout": "string", "source": "string" } ] }`,
          user: JSON.stringify({ title: framing.title, scqa: framing.scqa, mece: framing.meceBranches, boardMemo: synthRes.text.slice(0, 9000), citationsCount: citations.length, codeFilesCount: (codeDiligence.matches || []).length }),
          maxTokens: 8000,
        });
        const parsedDeck = tryParseJsonBlock(deckRes.text);
        const slides = parsedDeck?.slides?.length ? parsedDeck.slides : [
          { kicker: 'EXECUTIVE SUMMARY · SCQA', actionTitle: framing.scqa?.day1Hypothesis || framing.title, metrics: [{ value: String(citations.length), label: 'Live Web Citations' }, { value: String((codeDiligence.matches || []).length), label: 'Codebase Files Audited' }, { value: String(workstreams.length), label: 'Specialist Workstreams' }], bullets: [framing.scqa?.situation, framing.scqa?.complication, framing.scqa?.question].filter(Boolean), callout: 'Private Sandbox Recommendation — zero impact on active team until promoted.', source: 'Managing Partner' },
          ...(framing.meceBranches || []).map((b, i) => ({ kicker: `MECE PILLAR ${i + 1}`, actionTitle: b.branch, bullets: [b.keyQuestion, `Success metric: ${b.metric}`], callout: 'Grounded in multi-specialist workstream findings.', source: 'Workstream Analysis' })),
          { kicker: 'RED-TEAM CHALLENGE ("THE BAKE")', actionTitle: 'Key Risks & Where Advisors Challenge the Initial Premise', bullets: [(redTeamCritique?.content || 'Independent challenge completed.').slice(0, 360)], callout: 'Cross-provider model review prevents sycophantic blind spots.', source: 'Red-Team Partner' },
        ];
        const latest = loadEngagements().find((e) => e.id === engId) || eng;
        const deckHtml = buildInteractiveDeckHtml({ engagement: latest, slides });
        if (decksDir) {
          mkdirSync(decksDir, { recursive: true });
          writeFileSync(join(decksDir, `${engId}.html`), deckHtml, 'utf8');
        }
        updateEngagement(engId, (e) => {
          e.slides = slides;
          e.deckUrl = `/api/consultancy/engagements/${encodeURIComponent(engId)}/deck`;
          e.deckModel = `${deckRes.provider}/${deckRes.model}`;
        });
        logStep('stage_5_deck', '5. Interactive Consulting Slide Deck', 'done', `${slides.length}-slide interactive deck ready`, `${deckRes.provider}/${deckRes.model}`);
      }

      const finished = updateEngagement(engId, (e) => {
        e.status = 'completed';
        e.completedAt = new Date().toISOString();
      });
      // Drop a clean executive receipt into the CEO inbox (NEVER wakes up CTO/dev team!)
      if (mcpPlane?.mutate && finished) {
        try {
          mcpPlane.mutate((st) => {
            st.mail = Array.isArray(st.mail) ? st.mail : [];
            st.mail.push({
              id: `msg-${randomBytes(4).toString('hex')}`,
              projectId: finished.projectId || 'default',
              threadId: `case-${finished.id}`,
              subject: `[MBB CASE READY] ${finished.id} · ${finished.title}`,
              from: 'managing_partner',
              to: 'ceo',
              body: `Private Consulting Case ${finished.id} is complete (active dev team was NOT notified).\nCitations: ${(finished.citations || []).length} live web sources · Codebase files audited: ${(finished.codeFilesInspected || []).length} · Slides: ${(finished.slides || []).length}\nCall wl_consult_get(caseId="${finished.id}") to read the full Board Memo or open the Slide Deck at ${finished.deckUrl || '/#live'}.`,
              at: new Date().toISOString(),
              acked: false,
            });
          });
        } catch { /* non-fatal */ }
      }
    } catch (err) {
      updateEngagement(engId, (e) => {
        e.status = 'failed';
        e.error = err.message || String(err);
      });
    }
  }

  function startEngagement({ problem, contextHint = '', selectedPersonas = null, modelOverrides = null, projectId = null, focusPaths = [], depth = 'standard', kickoffTranscript = '', kickoffNotes = [] } = {}) {
    const cleanProblem = String(problem || '').trim();
    if (!cleanProblem) throw new Error('Problem statement is required to start a consulting engagement.');
    const id = `CASE-${randomBytes(3).toString('hex')}`;
    const baseCfg = loadModelConfig().assignments;
    const modelSnapshot = { ...baseCfg };
    for (const [k, v] of Object.entries(modelOverrides || {})) {
      if (modelSnapshot[k] && v) {
        modelSnapshot[k] = { ...modelSnapshot[k], provider: v.provider || modelSnapshot[k].provider, model: v.model || modelSnapshot[k].model };
      }
    }
    const chosen = Array.isArray(selectedPersonas) && selectedPersonas.length
      ? [...new Set(['managing_partner', ...selectedPersonas])]
      : CONSULTANT_PERSONAS.filter((p) => modelSnapshot[p.id]?.enabled !== false).map((p) => p.id);

    const cleanFocus = Array.isArray(focusPaths) ? focusPaths.map((p) => String(p || '').trim()).filter(Boolean).slice(0, 20) : [];
    const cleanDepth = ['quick', 'standard', 'deep', 'exhaustive'].includes(String(depth)) ? String(depth) : 'standard';

    const eng = {
      id,
      projectId: projectId && projectId !== 'all' ? projectId : 'default',
      version: 1,
      title: cleanProblem.slice(0, 96),
      problem: cleanProblem,
      contextHint: String(contextHint || ''),
      focusPaths: cleanFocus,
      depth: cleanDepth,
      kickoffTranscript: String(kickoffTranscript || '').slice(-12000),
      kickoffNotes: Array.isArray(kickoffNotes) ? kickoffNotes : [],
      selectedPersonas: chosen,
      modelSnapshot,
      status: 'running',
      currentStage: 'stage_1_framing',
      stages: [],
      workstreams: [],
      citations: [],
      codeFilesInspected: [],
      redTeamCritique: null,
      boardMemoMarkdown: '',
      slides: [],
      deckUrl: null,
      followUps: [],
      revisions: [],
      approvedAt: null,
      approvedOption: null,
      promotedTo: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const all = loadEngagements();
    all.push(eng);
    saveEngagements(all);

    // Fire asynchronous MBB 5-stage pipeline without blocking HTTP response
    setTimeout(() => { runEngagementPipeline(id).catch(() => {}); }, 20);
    return { ok: true, engagement: eng };
  }

  function listEngagements(projectId = null, opts = {}) {
    const includeGlobal = opts.includeGlobal !== false;
    const all = loadEngagements().slice().reverse().map((e) => {
      const rawPid = e.projectId || 'default';
      const isGlobal = !rawPid || rawPid === 'default' || rawPid === 'all';
      return { ...e, scope: isGlobal ? 'GLOBAL' : rawPid };
    });
    if (!projectId || projectId === 'all') return all;
    const scoped = all.filter((e) => (e.projectId || 'default') === projectId);
    if (!includeGlobal) return scoped;
    const globals = all.filter((e) => e.scope === 'GLOBAL');
    return [...scoped, ...globals];
  }

  function getDocArtboardHtml(id, opts = {}) {
    const eng = getEngagement(id);
    if (!eng) return null;
    const isGlobal = !eng.projectId || eng.projectId === 'default' || eng.projectId === 'all';
    const citations = [
      ...(eng.codeFilesInspected || []).map((p) => ({ label: p, kind: 'file' })),
      ...(eng.citations || []).map((c) => ({ label: c.title || c.url, href: c.url, kind: 'url', note: c.snippet || '' })),
    ];
    const parts = [];
    if (eng.boardMemoMarkdown) {
      parts.push(eng.boardMemoMarkdown);
    } else if (eng.framing?.scqa) {
      parts.push(`## Problem Framing\n\n- **Situation:** ${eng.framing.scqa.situation || ''}\n- **Complication:** ${eng.framing.scqa.complication || ''}\n- **Hypothesis:** ${eng.framing.scqa.day1Hypothesis || ''}`);
    }
    if (Array.isArray(eng.verifiedLedger) && eng.verifiedLedger.length) {
      const doneCnt = eng.verifiedLedger.filter((x) => x.status === 'DONE').length;
      const partCnt = eng.verifiedLedger.filter((x) => x.status === 'PARTIAL').length;
      const missCnt = eng.verifiedLedger.filter((x) => x.status === 'MISSING').length;
      const rows = eng.verifiedLedger.map((x) => {
        const badge = x.status === 'DONE' ? '**DONE**' : x.status === 'MISSING' ? '**MISSING**' : '**PARTIAL**';
        const ev = (x.evidence || []).map((p) => `\`${p}\``).join(', ') || '—';
        const tst = (x.tests || []).map((p) => `\`${p}\``).join(', ') || '—';
        return `| ${badge} | ${String(x.item || '').replace(/\|/g, '/')} | ${ev} | ${tst} | ${String(x.gap || '—').replace(/\|/g, '/')} |`;
      }).join('\n');
      parts.push(`\n---\n\n## Verified Codebase Status Ledger (${doneCnt} Done · ${partCnt} Partial · ${missCnt} Missing)\n\n| Status | Capability / Check | Code Evidence | Tests | Concrete Gap |\n|---|---|---|---|---|\n${rows}`);
    }
    if (eng.redTeamCritique?.content) {
      parts.push(`\n---\n\n## Red-Team Critical Review\n\n> [!WARNING] Independent engineering critique before build\n\n${eng.redTeamCritique.content}`);
    }
    if (Array.isArray(eng.workstreams) && eng.workstreams.length) {
      parts.push('\n---\n\n## Deep Diligence Workstreams\n');
      for (const w of eng.workstreams) {
        parts.push(`### ${w.name || w.id} (${w.modelUsed || ''})\n\n${w.content || ''}`);
      }
    }
    return renderDocArtboardHtml({
      id: `${eng.id} · v${eng.version || 1}`,
      title: eng.title || eng.problem?.slice(0, 80) || eng.id,
      subtitle: eng.problem || '',
      kind: 'advisory',
      badge: eng.status === 'ready' ? 'BUILDER ADVISORY · READY' : `BUILDER ADVISORY · ${String(eng.status || 'RUNNING').toUpperCase()}`,
      scope: isGlobal ? 'GLOBAL' : eng.projectId,
      author: eng.boardMemoModel || 'Principal Advisory Pod',
      updatedAt: String(eng.updatedAt || eng.createdAt || '').slice(0, 10),
      verdict: eng.framing?.scqa?.day1Hypothesis || '',
      markdown: parts.join('\n\n') || '_Advisory is still running — refresh in a few seconds._',
      citations,
      meta: [
        { label: 'Version', value: `v${eng.version || 1}` },
        { label: 'Audit Depth', value: String(eng.depth || 'standard').toUpperCase() },
        { label: 'Code Files', value: `${(eng.codeFilesInspected || []).length} audited` },
        ...(eng.verifiedLedger?.length ? [{ label: 'Fact Ledger', value: `${eng.verifiedLedger.length} verified`, tone: 'ok' }] : []),
        { label: 'Web Sources', value: `${(eng.citations || []).length} cited` },
        { label: 'PDF Layout', value: 'A4 / Letter', tone: 'accent' },
      ],
    }, opts);
  }

  function getEngagement(id) {
    return loadEngagements().find((e) => e.id === id) || null;
  }

  function getDeckHtml(id) {
    const eng = getEngagement(id);
    if (!eng) return null;
    const f = decksDir ? join(decksDir, `${id}.html`) : null;
    if (f && existsSync(f)) return readFileSync(f, 'utf8');
    if (eng.slides?.length) return buildInteractiveDeckHtml({ engagement: eng, slides: eng.slides });
    return null;
  }

  function deleteEngagement(id) {
    const all = loadEngagements();
    const next = all.filter((e) => e.id !== id);
    saveEngagements(next);
    return { ok: true, removed: all.length - next.length };
  }

  async function promoteEngagement({ id, target = 'generate_artboard', selectedOption = '' } = {}) {
    const eng = getEngagement(id);
    if (!eng) return { ok: false, error: `Audit '${id}' not found.` };
    const optionNote = selectedOption ? `\nSelected Direction: ${selectedOption}\n` : '';
    const brief = `${eng.title}${optionNote}\n--- Promoted from Deep Audit (${eng.id}) ---\n${(eng.boardMemoMarkdown || eng.problem).slice(0, 3200)}`;
    let result = null;

    if ((target === 'generate_artboard' || target === 'cpo_full_flow') && mcpPlane) {
      const resolvedPid = (eng.projectId && eng.projectId !== 'default') ? eng.projectId : undefined;
      const branches = (eng.framing?.meceBranches || []).slice(0, 4);
      const artboardDoc = {
        title: `${eng.title} — Interactive Artboard`,
        subtitle: `Generated from Deep Audit ${eng.id}`,
        screens: [
          {
            id: 'overview',
            name: 'Proposed Flow & Direction',
            width: 1280,
            height: 820,
            code: `function Screen() {\n  const [tab, setTab] = React.useState(0);\n  const tracks = ${JSON.stringify(branches.length ? branches : [{ branch: 'Primary Direction', keyQuestion: selectedOption || eng.title }])};\n  return (\n    <div className="min-h-screen bg-[#F5F5F7] text-[#16181F] p-8 font-sans">\n      <div className="max-w-5xl mx-auto">\n        <div className="text-xs font-mono uppercase tracking-wider text-[#4450BE] font-semibold">Deep Audit ${eng.id} · Artboard Draft</div>\n        <h1 className="text-2xl font-bold tracking-tight mt-1">${String(eng.title || '').replace(/[`$\\]/g, '')}</h1>\n        <p className="text-sm text-[#5D6172] mt-1">Interactive starter artboard generated from audit findings — refine with your Lead Agent before building.</p>\n        <div className="flex gap-2 mt-5 flex-wrap">\n          {tracks.map((t, i) => (\n            <button key={i} onClick={() => setTab(i)} className={\`px-3.5 py-2 rounded-lg text-xs font-semibold border transition \${tab === i ? 'bg-[#4450BE] text-white border-[#4450BE]' : 'bg-white text-[#3C3F4B] border-black/10'}\`}>\n              {t.branch || 'Track ' + (i + 1)}\n            </button>\n          ))}\n        </div>\n        <div className="mt-4 bg-white rounded-2xl border border-black/10 p-6 shadow-sm">\n          <h2 className="text-base font-bold">{tracks[tab]?.branch || 'Recommendation'}</h2>\n          <p className="text-sm text-[#3C3F4B] mt-2 leading-relaxed">{tracks[tab]?.keyQuestion || ''}</p>\n        </div>\n      </div>\n    </div>\n  );\n}`,
          },
        ],
      };
      result = mcpPlane.callTool('wl_artifact_upsert', {
        kind: 'design_pack',
        title: `${eng.title} — Artboard`,
        summary: `Interactive design artboard generated from Deep Audit ${eng.id}`,
        markdown: eng.boardMemoMarkdown || brief,
        artboardDoc,
        projectId: resolvedPid,
        author: 'deep-audit',
      });
      if (aiBrain) aiBrain.syncFromWorkspace();
    } else if (target === 'fast_track_story' && mcpPlane) {
      const state = mcpPlane.load?.() || {};
      const resolvedProjectId = (eng.projectId && eng.projectId !== 'default')
        ? eng.projectId
        : (state.fleet?.focusProjectId || 'default');
      const allAudited = Array.isArray(eng.codeFilesInspected) ? eng.codeFilesInspected : [];
      const codePaths = allAudited.filter((p) => !/(^|\/)(AGENTS|README)\.md$/i.test(p) && !/\.md$/i.test(p)).slice(0, 12);
      const taskPaths = codePaths.length ? codePaths : (eng.focusPaths?.length ? eng.focusPaths.slice(0, 12) : ['src/']);
      const chosenOption = selectedOption || eng.approvedOption || eng.framing?.scqa?.day1Hypothesis || eng.problem.slice(0, 200);
      const acceptance = [
        `Implement approved strategic option: ${chosenOption}`,
        ...(eng.framing?.meceBranches || []).slice(0, 3).map((b) => `Address ${b.branch}: ${b.keyQuestion}`),
        `Pass scoped typecheck, unit tests, and verification checks for all touched paths.`,
      ];
      result = mcpPlane.callTool('wl_story_create', {
        projectId: resolvedProjectId,
        title: eng.title,
        why: `Promoted from Private Consulting Case ${eng.id}: ${chosenOption}`,
        lane: 'fast_track',
        tasks: [{
          title: `Execute recommendation: ${eng.title}`,
          description: brief.slice(0, 2800),
          acceptanceCriteria: acceptance,
          paths: taskPaths,
        }],
      });
      if (aiBrain) aiBrain.syncFromWorkspace();
    } else if (target === 'lock_decision' && mcpPlane) {
      result = mcpPlane.callTool('wl_decision_add', {
        scope: 'strategy',
        title: eng.title,
        decision: (selectedOption || eng.framing?.scqa?.day1Hypothesis || eng.problem).slice(0, 220),
        rationale: `Locked by CEO from Consulting Case ${eng.id}`,
        decidedBy: 'ceo',
      });
      if (aiBrain) aiBrain.syncFromWorkspace();
    } else {
      return { ok: false, error: `Unsupported promotion target '${target}'.` };
    }

    const updated = updateEngagement(id, (e) => {
      e.promotedTo = { target, selectedOption, at: new Date().toISOString(), ref: result?.run?.id || result?.story?.id || result?.entry?.id || 'created' };
    });
    return { ok: true, engagement: updated, promotion: updated?.promotedTo, result };
  }

  async function askCaseFollowUp({ id, question, personaId = 'managing_partner' } = {}) {
    const eng = getEngagement(id);
    if (!eng) return { ok: false, error: `Case '${id}' not found.` };
    const cleanQ = String(question || '').trim();
    if (!cleanQ) return { ok: false, error: 'Question is required.' };
    const cfg = loadModelConfig().assignments;
    const pMeta = CONSULTANT_PERSONAS.find((p) => p.id === personaId) || CONSULTANT_PERSONAS[0];
    const assign = cfg[pMeta.id] || { provider: pMeta.defaultProvider, model: pMeta.defaultModel };
    const history = (eng.followUps || []).slice(-6);
    const res = await callConsultantModel({
      provider: assign.provider,
      model: assign.model,
      system: `You are ${pMeta.name} (${pMeta.mbbRole}) answering a CEO SteerCo follow-up question on Consulting Case ${eng.id}.\nWrite crisp, executive formatted Markdown (bold key points, bullets, and tables where helpful). Cite facts from the case workstreams, web citations, and inspected codebase files — NEVER fabricate numbers.\n${MBB_RIGOR_RULES}`,
      user: JSON.stringify({
        ceoQuestion: cleanQ,
        caseTitle: eng.title,
        framing: eng.framing,
        boardMemo: (eng.boardMemoMarkdown || '').slice(0, 6000),
        redTeamCritique: (eng.redTeamCritique?.content || '').slice(0, 2000),
        codeFilesInspected: eng.codeFilesInspected || [],
        citations: (eng.citations || []).slice(0, 8),
        priorFollowUps: history,
      }),
      maxTokens: 6000,
    });
    const entry = {
      id: `QA-${randomBytes(2).toString('hex')}`,
      personaId: pMeta.id,
      personaName: pMeta.name,
      modelUsed: `${res.provider}/${res.model}`,
      question: cleanQ,
      answerMarkdown: res.text,
      at: new Date().toISOString(),
    };
    const updated = updateEngagement(id, (e) => {
      e.followUps = Array.isArray(e.followUps) ? e.followUps : [];
      e.followUps.push(entry);
    });
    return { ok: true, entry, engagement: updated };
  }

  async function rebakeEngagement({ id, clarifications = '', followUpTranscript = '' } = {}) {
    const eng = getEngagement(id);
    if (!eng) return { ok: false, error: `Case '${id}' not found.` };
    const cfg = loadModelConfig().assignments;
    const mpAssign = cfg.managing_partner || { provider: 'azure-foundry', model: 'gpt-6.3-astra' };
    const rtAssign = cfg.red_team_critic || { provider: 'google-gemini', model: 'gemini-4-neon' };
    const dkAssign = cfg.deck_architect || { provider: 'azure-foundry', model: 'deepseek-v4.1-flash-1017' };

    const nextVer = (eng.version || 1) + 1;
    const prevMemo = eng.boardMemoMarkdown || '';

    // 1. Red-Team checks the new CEO clarifications for tradeoffs/blind spots
    const rtRes = await callConsultantModel({
      provider: rtAssign.provider,
      model: rtAssign.model,
      system: `You are the Independent Red-Team Partner re-baking Case ${eng.id} (v${nextVer}) after CEO clarifications/follow-up discussion. Be crisp (<=350 words), highlight what changed, any new tradeoffs, and whether any AI Brain conflict remains.\n${MBB_RIGOR_RULES}`,
      user: JSON.stringify({
        caseTitle: eng.title,
        previousBoardMemo: prevMemo.slice(0, 5000),
        ceoClarifications: clarifications,
        followUpCallTranscript: String(followUpTranscript || '').slice(-6000),
        steerCoFollowUps: (eng.followUps || []).slice(-6),
      }),
      maxTokens: 4500,
    });

    // 2. Managing Partner synthesizes v2+ Executive Board Memo
    const synthRes = await callConsultantModel({
      provider: mpAssign.provider,
      model: mpAssign.model,
      system: [
        `You are the Managing Partner publishing Revision v${nextVer} of the Executive Board Memo for Case ${eng.id}.`,
        'Incorporate every valid CEO clarification, SteerCo Q&A insight, and Follow-Up Call decision directly into the updated Answer-First Board Memo.',
        'Include a short top callout (> **What Changed in v' + nextVer + '**: ...) followed by the full clean Executive Summary, Where We Still Push Back, Updated 3 Strategic Options comparison table, Evidence, and 30/60/90-Day Roadmap.',
        MBB_RIGOR_RULES,
      ].join('\n'),
      user: JSON.stringify({
        caseTitle: eng.title,
        previousBoardMemo: prevMemo.slice(0, 7000),
        ceoClarifications: clarifications,
        followUpCallTranscript: String(followUpTranscript || '').slice(-6000),
        steerCoFollowUps: (eng.followUps || []).slice(-8),
        updatedRedTeamBake: rtRes.text,
        citations: eng.citations || [],
        codeFilesInspected: eng.codeFilesInspected || [],
      }),
      maxTokens: 12000,
    });

    // 3. Refresh Interactive Slide Deck for v2+
    const deckRes = await callConsultantModel({
      provider: dkAssign.provider,
      model: dkAssign.model,
      system: `Convert this Revision v${nextVer} Executive Board Memo into a crisp 8-slide JSON deck with Action Titles. Return ONLY JSON: { "slides": [ { "kicker": "string", "actionTitle": "string", "metrics": [{"value":"string","label":"string"}], "bullets": ["string"], "callout": "string", "source": "string" } ] }`,
      user: JSON.stringify({ title: `${eng.title} (v${nextVer})`, boardMemo: synthRes.text.slice(0, 9000) }),
      maxTokens: 7000,
    });
    const parsedDeck = tryParseJsonBlock(deckRes.text);
    const slides = parsedDeck?.slides?.length ? parsedDeck.slides : (eng.slides || []);

    const updated = updateEngagement(id, (e) => {
      e.revisions = Array.isArray(e.revisions) ? e.revisions : [];
      e.revisions.push({ version: e.version || 1, savedAt: new Date().toISOString(), clarifications: String(clarifications || '').slice(0, 500), memoExcerpt: prevMemo.slice(0, 400) });
      e.version = nextVer;
      e.boardMemoMarkdown = synthRes.text;
      e.boardMemoModel = `${synthRes.provider}/${synthRes.model}`;
      e.redTeamCritique = { modelUsed: `${rtRes.provider}/${rtRes.model}`, content: rtRes.text };
      e.slides = slides;
      e.status = 'completed';
    });
    if (decksDir && updated && slides.length) {
      mkdirSync(decksDir, { recursive: true });
      writeFileSync(join(decksDir, `${id}.html`), buildInteractiveDeckHtml({ engagement: updated, slides }), 'utf8');
    }
    return { ok: true, version: nextVer, engagement: updated };
  }

  function approveEngagement({ id, selectedOption = '', notes = '' } = {}) {
    const eng = getEngagement(id);
    if (!eng) return { ok: false, error: `Case '${id}' not found.` };
    const updated = updateEngagement(id, (e) => {
      e.status = 'approved';
      e.approvedAt = new Date().toISOString();
      e.approvedOption = String(selectedOption || e.approvedOption || 'Recommended Option').slice(0, 240);
      e.approvalNotes = String(notes || '').slice(0, 1000);
    });
    if (mcpPlane?.mutate && updated) {
      try {
        mcpPlane.mutate((st) => {
          st.mail = Array.isArray(st.mail) ? st.mail : [];
          st.mail.push({
            id: `msg-${randomBytes(4).toString('hex')}`,
            projectId: updated.projectId || 'default',
            threadId: `case-${updated.id}`,
            subject: `[APPROVED BRIEF] ${updated.id} v${updated.version || 1} · ${updated.title}`,
            from: 'ceo',
            to: 'ceo',
            body: `Approved Consulting Brief ${updated.id} (v${updated.version || 1}).\nSelected Option: ${updated.approvedOption}\nNotes: ${updated.approvalNotes || '(none)'}\nReady for CXO terminal handoff to CPO Full Flow or CTO Engineering.`,
            at: updated.approvedAt,
            acked: false,
          });
        });
      } catch { /* ignore */ }
    }
    if (aiBrain) try { aiBrain.syncFromWorkspace(); } catch {}
    return { ok: true, engagement: updated };
  }

  return {
    getRosterAndModels,
    saveModelConfig,
    startEngagement,
    listEngagements,
    getEngagement,
    getDeckHtml,
    getDocArtboardHtml,
    deleteEngagement,
    promoteEngagement,
    askCaseFollowUp,
    rebakeEngagement,
    approveEngagement,
    inspectCodebaseReadOnly: (keywords) => inspectCodebaseReadOnly(repoDir, keywords),
  };
}
