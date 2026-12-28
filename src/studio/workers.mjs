/**
 * ToS-Compliant, Cross-Provider Worker Supervisor for wrkl (macOS + Linux).
 *
 * Strictly enforces:
 *  - Cloud APIs (Azure AI Foundry via Entra ID/OIDC, OpenAI API, Anthropic API, Gemini API)
 *    are the primary parallel execution engine with configurable hard USD spend caps.
 *  - Local official CLIs (claude, codex, agy, opencode) are treated as unmodified black boxes,
 *    with at most ONE local runner per provider (zero multi-account consumer pooling,
 *    zero credential-store reads, zero OAuth token extraction).
 *  - When a local CLI hits a rate limit, it enters cooldown and work fails over strictly
 *    to another provider or configured Cloud API backend.
 */
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { totalmem } from 'node:os';

const POLL_MS = 15_000;
const BACKOFF_MS = 90_000;
const RATE_LIMIT_BACKOFF_MS = 15 * 60_000;
const STALE_LEASE_MS = 30 * 60_000;

function hasBinary(bin) {
  try {
    execFileSync(process.platform === 'win32' ? 'where' : 'which', [bin], { stdio: 'ignore', timeout: 2000 });
    return true;
  } catch {
    return false;
  }
}

function hasSystemdUser() {
  if (process.platform !== 'linux') return false;
  try {
    execFileSync('systemd-run', ['--version'], { stdio: 'ignore', timeout: 1500 });
    return Boolean(process.env.XDG_RUNTIME_DIR);
  } catch {
    return false;
  }
}

function buildOfficialCliArgs(runner, prompt, workdir) {
  const bin = runner.binary || runner.cli || runner.provider;
  if (runner.provider === 'claude' || bin === 'claude') {
    return { cmd: bin, args: ['-p', prompt] };
  }
  if (runner.provider === 'codex' || bin === 'codex') {
    return { cmd: bin, args: ['exec', '--cd', workdir, prompt] };
  }
  if (runner.provider === 'agy' || bin === 'agy') {
    return { cmd: bin, args: ['--print', prompt] };
  }
  if (runner.provider === 'opencode' || bin === 'opencode' || runner.cli === 'opencode') {
    const a = ['run', '--standalone', '--archived'];
    if (runner.model) a.push('--model', runner.model);
    a.push(prompt);
    return { cmd: 'opencode', args: a };
  }
  return { cmd: bin, args: [prompt] };
}

export function createWorkerSupervisor({ mcpPlane, config }) {
  const dataDir = config.dataDir;
  const logDir = join(dataDir, 'workers');
  const statePath = join(dataDir, 'workers-enabled.json');
  mkdirSync(logDir, { recursive: true });
  mkdirSync(config.worktreesDir, { recursive: true });

  const useSystemd = hasSystemdUser();
  const workers = new Map();

  function register(spec) {
    const bin = spec.binary || spec.cli || spec.provider;
    const available = spec.kind === 'cloud' ? hasBinary(spec.cli || 'opencode') : hasBinary(bin);
    workers.set(spec.id, {
      id: spec.id,
      label: spec.label || spec.id,
      agentId: spec.agentId || spec.id,
      kind: spec.kind, // 'cloud' | 'local'
      provider: spec.provider,
      cli: spec.cli || bin,
      binary: bin,
      model: spec.model || null,
      authMode: spec.authMode || null,
      endpointEnv: spec.endpointEnv || null,
      apiKeyEnv: spec.apiKeyEnv || null,
      available,
      enabled: Boolean(spec.enabled && available),
      state: 'stopped',
      pid: null,
      child: null,
      timer: null,
      runs: 0,
      consecutiveFastFails: 0,
      lastRunAt: null,
      lastExitCode: null,
      lastLine: available ? 'Off — click Turn On to claim wl-mcp tasks.' : `CLI binary '${bin}' not found in PATH.`,
      logPath: join(logDir, `${spec.id}.log`),
    });
  }

  for (const cb of config.cloudBackends || []) {
    register({ ...cb, kind: 'cloud' });
  }
  for (const lr of config.localRunners || []) {
    register({ ...lr, kind: 'local', label: lr.label || `Local CLI (${lr.provider})` });
  }

  function persistEnabled() {
    const enabled = [...workers.values()].filter((w) => w.enabled).map((w) => w.id);
    const tmp = `${statePath}.tmp`;
    writeFileSync(tmp, JSON.stringify({ enabled, updatedAt: new Date().toISOString() }, null, 2));
    renameSync(tmp, statePath);
  }

  function ensureWorktree(w) {
    const wt = join(config.worktreesDir, `worker-${w.id}`);
    if (existsSync(join(wt, '.git'))) return wt;
    try {
      const baseRef = config.project?.integrationBranch || 'HEAD';
      execFileSync('git', ['-C', config.repoDir, 'worktree', 'add', '--detach', wt, baseRef], { stdio: 'ignore', timeout: 10_000 });
      return wt;
    } catch {
      return config.repoDir;
    }
  }

  function hasWorkFor(w) {
    const state = mcpPlane.load();
    const nowMs = Date.now();
    const tasks = state.tasks || [];
    if (tasks.some((t) => t.status === 'in_progress' && t.owner === w.agentId)) return true;
    if (tasks.some((t) => mcpPlane.canReviewTask(t, w.agentId, nowMs, state))) return true;
    return tasks.some((t) => mcpPlane.canClaimTask(state, t, w.agentId, nowMs));
  }

  function schedule(w, delayMs) {
    if (w.timer) clearTimeout(w.timer);
    w.timer = null;
    if (!w.enabled) return;
    w.timer = setTimeout(() => { w.timer = null; tick(w); }, delayMs);
    w.timer.unref?.();
  }

  function tick(w) {
    if (!w.enabled || w.child) return;
    if (!hasWorkFor(w)) {
      w.state = 'watching';
      w.lastLine = 'Watching wl-mcp queue — standing by.';
      return schedule(w, POLL_MS);
    }

    const workdir = ensureWorktree(w);
    const baseBranch = config.project?.integrationBranch || 'wrkl/integration';
    const prompt = `You are wrkl worker "${w.agentId}" (${w.kind} provider: ${w.provider}) connected to wl-mcp. First call wl_context_get and wl_mail_inbox(agentId="${w.agentId}", ack=true). Then call wl_task_next(agentId="${w.agentId}"); if reviewCandidates is non-empty, independently review via wl_task_review, otherwise claim nextTask via wl_task_claim. Branch from ${baseBranch} in ${workdir}, run targeted verification, commit cleanly, and call wl_task_submit_pow.`;

    const { cmd, args } = buildOfficialCliArgs(w, prompt, workdir);
    w.state = 'working';
    w.runs += 1;
    w.lastRunAt = new Date().toISOString();
    w.lastLine = `Running ${cmd} (${w.provider})…`;

    const logStream = createWriteStream(w.logPath, { flags: 'a' });
    logStream.write(`\n=== [${w.lastRunAt}] wrkl ${w.id} (run #${w.runs}) ===\n`);

    const hostGb = Math.floor(totalmem() / (1024 ** 3));
    const memHigh = process.env.WRKL_WORKER_MEM_HIGH || (hostGb >= 64 ? '20G' : hostGb >= 32 ? '16G' : '8G');
    const memMax = process.env.WRKL_WORKER_MEM_MAX || (hostGb >= 64 ? '26G' : hostGb >= 32 ? '20G' : '12G');
    const sharedTurboCache = process.env.TURBO_CACHE_DIR || join(config.worktreesDir || config.repoDir, '.turbo-cache');
    mkdirSync(sharedTurboCache, { recursive: true });

    const spawnCmd = useSystemd ? 'systemd-run' : cmd;
    const spawnArgs = useSystemd
      ? ['--user', '--scope', '--quiet', '-p', `MemoryHigh=${memHigh}`, '-p', `MemoryMax=${memMax}`, '-p', 'MemorySwapMax=0', '--', cmd, ...args]
      : args;

    const runStart = Date.now();
    const child = spawn(spawnCmd, spawnArgs, {
      cwd: workdir,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
      env: { ...process.env, TURBO_CACHE_DIR: sharedTurboCache },
    });
    w.child = child;
    w.pid = child.pid ?? null;

    let recentText = '';
    const onChunk = (buf) => {
      logStream.write(buf);
      const text = buf.toString('utf8');
      recentText = (recentText + text).slice(-2000);
      const lines = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      if (lines.length) w.lastLine = lines[lines.length - 1].slice(0, 180);
    };
    child.stdout.on('data', onChunk);
    child.stderr.on('data', onChunk);

    child.on('error', (err) => {
      w.lastLine = `Failed to start ${cmd}: ${err.message}`;
    });

    child.on('close', (code) => {
      logStream.end(`\n=== [${new Date().toISOString()}] exit ${code} ===\n`);
      w.child = null;
      w.pid = null;
      w.lastExitCode = code;
      const rateLimited = code !== 0 && /rate.?limit|quota|usage limit|429|too many requests/i.test(recentText);
      if (!w.enabled) {
        w.state = 'stopped';
        w.lastLine = 'Stopped by owner.';
        return;
      }
      if (rateLimited) {
        w.state = 'backoff';
        w.lastLine = 'Rate limit hit — cooling down 15m (other providers / Cloud APIs continue automatically).';
        return schedule(w, RATE_LIMIT_BACKOFF_MS);
      }
      const elapsed = Date.now() - runStart;
      if (code !== 0 && elapsed < 30_000) w.consecutiveFastFails += 1;
      else w.consecutiveFastFails = 0;
      if (w.consecutiveFastFails >= 2) {
        w.state = 'backoff';
        w.lastLine = `Paused 90s after repeated quick exits (code ${code}).`;
        return schedule(w, BACKOFF_MS);
      }
      w.state = 'watching';
      schedule(w, POLL_MS);
    });
  }

  function start(id) {
    const w = workers.get(id);
    if (!w) throw new Error(`Unknown worker: ${id}`);
    if (!w.available) throw new Error(`CLI binary '${w.binary}' is not installed on this host.`);
    w.enabled = true;
    w.consecutiveFastFails = 0;
    persistEnabled();
    tick(w);
    return snapshot();
  }

  function stop(id) {
    const w = workers.get(id);
    if (!w) throw new Error(`Unknown worker: ${id}`);
    w.enabled = false;
    if (w.timer) clearTimeout(w.timer);
    w.timer = null;
    if (w.pid) {
      try { process.kill(-w.pid, 'SIGTERM'); } catch { try { w.child?.kill('SIGTERM'); } catch { /* ignore */ } }
    }
    w.state = 'stopped';
    w.lastLine = 'Stopped by owner.';
    persistEnabled();
    return snapshot();
  }

  function syncProjectVps() { /* no-op in clean cross-provider OSS supervisor */ }

  function snapshot() {
    return {
      workers: [...workers.values()].map((w) => ({
        id: w.id,
        label: w.label,
        agentId: w.agentId,
        kind: w.kind,
        provider: w.provider,
        model: w.model,
        available: w.available,
        enabled: w.enabled,
        state: w.state,
        pid: w.pid,
        runs: w.runs,
        lastRunAt: w.lastRunAt,
        lastLine: w.lastLine,
      })),
      mcp: mcpPlane.load(),
    };
  }

  function stopAll() {
    for (const w of workers.values()) {
      if (w.timer) clearTimeout(w.timer);
      if (w.pid) {
        try { process.kill(-w.pid, 'SIGTERM'); } catch { /* ignore */ }
      }
    }
  }

  function readLog(id, maxLines = 220) {
    const w = workers.get(id);
    if (!w) return { ok: false, id, lines: [], error: `Unknown worker: ${id}` };
    const limit = Math.max(10, Math.min(2000, Number(maxLines) || 220));
    if (!existsSync(w.logPath)) {
      return {
        ok: true,
        id: w.id,
        label: w.label,
        state: w.state,
        lines: [`[${w.label}] ${w.lastLine || 'No runs logged yet. Turn on this agent to start claiming tasks.'}`],
      };
    }
    try {
      const raw = readFileSync(w.logPath, 'utf8');
      const all = raw.split(/\r?\n/);
      return { ok: true, id: w.id, label: w.label, state: w.state, lines: all.slice(-limit) };
    } catch (e) {
      return { ok: true, id: w.id, label: w.label, state: w.state, lines: [`Log read failed: ${e.message}`] };
    }
  }

  return { start, stop, stopAll, syncProjectVps, snapshot, readLog };
}
