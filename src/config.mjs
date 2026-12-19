/**
 * Schema-validated configuration loader & auto-detector for wrkl.config.json.
 * Enforces ToS-clean cross-provider routing:
 *  - At most ONE unmodified local CLI runner per provider (claude, codex, agy, opencode).
 *  - Unlimited configured Cloud API backends (Azure AI Foundry via Entra ID/OIDC,
 *    OpenAI API, Anthropic API, Gemini API) as the primary parallel engine.
 */
import { existsSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

export const ALLOWED_LOCAL_PROVIDERS = new Set(['claude', 'codex', 'agy', 'opencode']);
export const ALLOWED_CLOUD_PROVIDERS = new Set(['azure-foundry', 'openai-api', 'anthropic-api', 'gemini-api', 'openai-compatible']);

export function detectVerifyCommand(repoDir) {
  if (existsSync(join(repoDir, 'turbo.json'))) {
    if (existsSync(join(repoDir, 'pnpm-lock.yaml'))) {
      return 'pnpm exec turbo run typecheck --filter=...[{{preMergeSha}}] --output-logs=errors-only';
    }
    return 'npx turbo run typecheck --filter=...[{{preMergeSha}}] --output-logs=errors-only';
  }
  if (existsSync(join(repoDir, 'nx.json'))) {
    return 'npx nx affected -t typecheck --base={{preMergeSha}}';
  }
  if (existsSync(join(repoDir, 'package.json'))) {
    try {
      const pkg = JSON.parse(readFileSync(join(repoDir, 'package.json'), 'utf8'));
      if (pkg.scripts?.typecheck) return 'npm run typecheck';
      if (pkg.scripts?.test) return 'npm test';
    } catch { /* ignore */ }
  }
  if (existsSync(join(repoDir, 'go.mod'))) return 'go test ./...';
  if (existsSync(join(repoDir, 'pyproject.toml')) || existsSync(join(repoDir, 'pytest.ini'))) return 'pytest';
  return 'echo "Configure refinery.verifyCommand in wrkl.config.json"';
}

export function buildDefaultConfig(repoDir) {
  const absRepo = resolve(repoDir);
  const name = basename(absRepo) || 'workspace';
  return {
    $schema: 'https://useworkloom.com/schemas/wrkl.config.v1.json',
    project: {
      id: name.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || 'main',
      name,
      integrationBranch: 'wrkl/integration',
    },
    studio: {
      host: '127.0.0.1',
      port: 4310,
      dataDir: '.wrkl/data',
      registryDir: '.wrkl/registry',
      worktreesDir: '.wrkl/worktrees',
    },
    refinery: {
      verifyCommand: detectVerifyCommand(absRepo),
      timeoutMinutes: 15,
      rootPackageTimeoutMinutes: 25,
      rootPackagePatterns: ['packages/contracts/', 'packages/kernel/', 'packages/ui/'],
      requireWaveVisualPolish: true,
    },
    budget: {
      softAlertUsd: 100,
      hardCapUsd: 300,
      perRunTimeoutMinutes: 20,
    },
    roles: {
      ctoAgentId: 'cto',
      vpReviewerAgentId: 'reviewer-vp',
      visualCriticAgentId: 'visual-critic',
      reviewPriorityPatterns: ['^reviewer-', '^vp-'],
    },
    // Cloud APIs are the primary parallel engine (zero consumer account pooling).
    cloudBackends: [
      {
        id: 'cloud-builder-1',
        label: 'Cloud API Builder 1',
        provider: 'azure-foundry',
        cli: 'opencode',
        model: 'deepseek-v4.1-flash-1017',
        authMode: 'entra-id',
        endpointEnv: 'WRKL_AZURE_FOUNDRY_ENDPOINT',
        apiKeyEnv: 'WRKL_AZURE_FOUNDRY_API_KEY',
        enabled: false,
      },
      {
        id: 'cloud-reviewer-1',
        label: 'Cloud API Reviewer 1',
        provider: 'anthropic-api',
        cli: 'opencode',
        model: 'claude-sonnet-4-5',
        authMode: 'api-key',
        apiKeyEnv: 'ANTHROPIC_API_KEY',
        enabled: false,
      },
    ],
    // Local official CLIs: strictly at most ONE unmodified binary per provider.
    localRunners: [
      { id: 'local-claude', provider: 'claude', binary: 'claude', enabled: false },
      { id: 'local-codex', provider: 'codex', binary: 'codex', enabled: false },
      { id: 'local-agy', provider: 'agy', binary: 'agy', enabled: false },
      { id: 'local-opencode', provider: 'opencode', binary: 'opencode', enabled: false },
    ],
  };
}

export function validateConfig(cfg, repoDir) {
  if (!cfg || typeof cfg !== 'object') throw new Error('wrkl.config.json must be a JSON object.');
  const seenLocalProviders = new Set();
  for (const runner of cfg.localRunners || []) {
    const prov = String(runner.provider || '').toLowerCase();
    if (!ALLOWED_LOCAL_PROVIDERS.has(prov)) {
      throw new Error(`Unsupported localRunner provider '${prov}'. Allowed: ${[...ALLOWED_LOCAL_PROVIDERS].join(', ')}`);
    }
    if (seenLocalProviders.has(prov)) {
      throw new Error(`ToS guardrail: duplicate localRunner for provider '${prov}'. wrkl allows at most ONE local CLI runner per provider; use cloudBackends for parallel scale.`);
    }
    seenLocalProviders.add(prov);
  }
  for (const cb of cfg.cloudBackends || []) {
    const prov = String(cb.provider || '').toLowerCase();
    if (!ALLOWED_CLOUD_PROVIDERS.has(prov)) {
      throw new Error(`Unsupported cloudBackend provider '${prov}'. Allowed: ${[...ALLOWED_CLOUD_PROVIDERS].join(', ')}`);
    }
  }
  const absRepo = resolve(repoDir);
  const studio = cfg.studio || {};
  return {
    ...cfg,
    repoDir: absRepo,
    dataDir: resolve(absRepo, studio.dataDir || '.wrkl/data'),
    registryDir: resolve(absRepo, studio.registryDir || '.wrkl/registry'),
    worktreesDir: resolve(absRepo, studio.worktreesDir || '.wrkl/worktrees'),
    host: studio.host || '127.0.0.1',
    port: studio.port !== undefined && studio.port !== null ? Number(studio.port) : 4310,
  };
}

export function loadConfig(repoDir = process.cwd()) {
  const absRepo = resolve(repoDir);
  const cfgPath = join(absRepo, 'wrkl.config.json');
  const raw = existsSync(cfgPath)
    ? JSON.parse(readFileSync(cfgPath, 'utf8'))
    : buildDefaultConfig(absRepo);
  return validateConfig(raw, absRepo);
}
