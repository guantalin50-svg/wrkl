/**
 * The Deacon — External Self-Healing Watchdog & Hygiene Patrol for Workloom Studio.
 * Implements all 7 overnight resilience defenses outside the LLM loop:
 *  1. Wedged child subprocess surgical killer (>12m log silence + stuck child -> kill child only, agent pivots)
 *  2. Cgroup MemoryHigh/MemoryMax alignment (paired with wl-dispatch)
 *  3. Hard per-run wall-clock ceiling (25m Codex / 35m VP) to break semantic doom loops with fresh context
 *  4. 15m total-silence kill (catches dead AI provider streams / half-open TCP sockets)
 *  5. Whole-scope cleanup (systemctl --user stop <scope>) so zero orphan Postgres/Redis/Vite daemons survive
 *  6. 30m hygiene patrol (disk monitor, rotate logs >10MB, prune orphaned /tmp/wl-* >4h old)
 *  7. 2-strike auto-escalation to CTO (antigravity) with exact ps/RSS/command diagnostics
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

const PATROL_MS = 60_000;
const HYGIENE_MS = 30 * 60_000;
const CHILD_SILENCE_MS = 12 * 60_000;
const TOTAL_SILENCE_MS = 15 * 60_000;
const WORKER_MAX_RUN_MS = 25 * 60_000;
const VP_MAX_RUN_MS = 35 * 60_000;
const MAX_LOG_BYTES = 10 * 1024 * 1024;
const KEEP_LOG_BYTES = 2 * 1024 * 1024;

/**
 * Parse POSIX `ps -o etime=` values (`[[dd-]hh:]mm:ss`) into elapsed seconds.
 * Portable across both macOS BSD `ps` and Linux GNU `ps`.
 */
export function parsePosixEtime(raw) {
  const s = String(raw || '').trim();
  if (!s) return 0;
  let days = 0;
  let timePart = s;
  const dashIdx = s.indexOf('-');
  if (dashIdx !== -1) {
    days = Number(s.slice(0, dashIdx)) || 0;
    timePart = s.slice(dashIdx + 1);
  }
  const parts = timePart.split(':').map((n) => Number(n) || 0);
  if (parts.length === 3) return days * 86400 + parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return days * 86400 + parts[0] * 60 + parts[1];
  if (parts.length === 1) return days * 86400 + parts[0];
  return 0;
}

function runCmd(cmd, args, timeout = 8_000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout, maxBuffer: 2 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

function getScopeForPid(pid) {
  try {
    const raw = readFileSync(`/proc/${pid}/cgroup`, 'utf8');
    const m = raw.match(/(run-[a-z0-9]+\.scope)/i);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

export function createDeacon({
  mcpPlane,
  workerSupervisor,
  config = null,
  home = process.env.HOME || '$HOME',
  dataDir: customDataDir = null,
  worktreesDir: customWorktreesDir = null,
  startTimers = true,
} = {}) {
  const studioDir = customDataDir || config?.dataDir || join(home, '.wrkl', 'data');
  const logDir = join(studioDir, 'workers');
  const wtBase = customWorktreesDir || config?.worktreesDir || join(home, '.wrkl', 'worktrees');
  const stateFile = join(studioDir, 'deacon-state.json');
  mkdirSync(studioDir, { recursive: true });

  let persisted = {
    strikesByTask: {}, // { [taskId]: count }
    events: [],        // last 25 heal/alert events
    diskPct: null,
    lastPatrolAt: null,
    lastHygieneAt: null,
  };
  try {
    if (existsSync(stateFile)) {
      persisted = { ...persisted, ...JSON.parse(readFileSync(stateFile, 'utf8')) };
    }
  } catch { /* ignore */ }

  function saveState() {
    persisted.events = (persisted.events || []).slice(-25);
    const tmp = stateFile + '.tmp';
    writeFileSync(tmp, JSON.stringify(persisted, null, 2) + '\n');
    renameSync(tmp, stateFile);
  }

  function recordEvent({ severity = 'heal', workerId, recipientAgentId = null, taskId = null, summary }) {
    const ev = { at: new Date().toISOString(), severity, workerId, taskId, summary };
    persisted.events = persisted.events || [];
    persisted.events.push(ev);
    saveState();

    // Send structured mail to Lead (strike 1) or CTO (strike 2+)
    try {
      const state = mcpPlane.load();
      state.mail = state.mail || [];
      let strikes = 1;
      if (taskId) {
        persisted.strikesByTask[taskId] = (persisted.strikesByTask[taskId] || 0) + 1;
        strikes = persisted.strikesByTask[taskId];
        saveState();
      }
      const escalateToCto = strikes >= 2 || severity === 'alert';
      const ctoTarget = state.fleet?.roles?.ctoAgentId || config?.roles?.ctoAgentId || 'cto';
      const leadTarget = state.fleet?.roles?.vpAgentId || config?.roles?.vpAgentId || 'lead';
      state.mail.push({
        id: 'msg-' + randomBytes(4).toString('hex'),
        type: escalateToCto ? 'WATCHDOG_ALERT' : 'WATCHDOG_HEAL',
        from: 'deacon',
        to: escalateToCto ? ctoTarget : (recipientAgentId || leadTarget),
        taskId,
        body: `[${escalateToCto ? 'WATCHDOG_ALERT' : 'WATCHDOG_HEAL'} · strike ${strikes}] ${summary}`.slice(0, 2000),
        at: ev.at,
        acked: false,
      });
      mcpPlane.save(state);
    } catch { /* ignore */ }
  }

  async function stopScopeOrPid(pid) {
    const scope = getScopeForPid(pid);
    if (scope) {
      await runCmd('systemctl', ['--user', 'stop', scope], 10_000);
      return `scope ${scope}`;
    }
    try { process.kill(pid, 'SIGTERM'); } catch { /* ignore */ }
    setTimeout(() => { try { process.kill(pid, 'SIGKILL'); } catch { /* ignore */ } }, 5_000).unref?.();
    return `PID ${pid}`;
  }

  async function listProcesses() {
    const res = await runCmd('ps', ['-eo', 'pid=,ppid=,rss=,etime=,args=']);
    if (!res.ok) return [];
    const procs = [];
    for (const line of res.stdout.split(/\r?\n/)) {
      const m = line.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+([0-9:-]+)\s+(.*)$/);
      if (m) {
        procs.push({
          pid: Number(m[1]),
          ppid: Number(m[2]),
          rssMb: Math.round(Number(m[3]) / 1024),
          etimesSec: parsePosixEtime(m[4]),
          args: m[5],
        });
      }
    }
    return procs;
  }

  function findDescendants(procs, rootPid) {
    const children = [];
    const queue = [rootPid];
    const seen = new Set([rootPid]);
    while (queue.length) {
      const cur = queue.shift();
      for (const p of procs) {
        if (p.ppid === cur && !seen.has(p.pid)) {
          seen.add(p.pid);
          children.push(p);
          queue.push(p.pid);
        }
      }
    }
    return children;
  }

  async function patrol() {
    try {
      const nowMs = Date.now();
      persisted.lastPatrolAt = new Date(nowMs).toISOString();
      const procs = await listProcesses();
      const snap = workerSupervisor.snapshot();
      const tasks = snap.mcp?.tasks || [];

      // Defense 8: Orphaned vitest/tinypool reaper (reparented to systemd --user or PID 1 for >= 10m)
      const orphanVitest = procs.filter((p) =>
        (p.ppid === 1 || p.ppid === process.ppid)
        && p.etimesSec >= 600
        && /node \(vitest|tinypool|vitest.*forks/i.test(p.args)
      );
      if (orphanVitest.length) {
        const reaped = [];
        for (const p of orphanVitest) {
          try { process.kill(p.pid, 'SIGKILL'); reaped.push(p.pid); } catch { /* ignore */ }
        }
        if (reaped.length) {
          recordEvent({
            severity: 'heal',
            workerId: 'host',
            summary: `Reaped ${reaped.length} orphaned vitest process(es) stuck >=10m under PPID ${orphanVitest[0].ppid}: PIDs ${reaped.slice(0, 12).join(', ')}`,
          });
        }
      }

      for (const w of snap.workers || []) {
        if (!w.enabled) continue;
        const needle = w.isLead ? `agentId="${w.agentId}"` : `.wrkl/worktrees/worker-${w.id}`;
        const rootProc = (w.pid ? procs.find((p) => p.pid === w.pid) : null) || procs.find((p) => p.args.includes(needle));
        if (!rootProc) continue;

        const activeTask = tasks.find((t) => t.status === 'in_progress' && (t.owner === w.agentId || t.owner === w.id));
        const taskId = activeTask?.id || null;
        const logPath = join(logDir, `${w.id}.log`);
        let silentMs = 0;
        if (existsSync(logPath)) {
          try { silentMs = Math.max(0, nowMs - statSync(logPath).mtimeMs); } catch { /* ignore */ }
        }

        // Defense 1: Wedged child subprocess surgical kill (log silent > 12m + heavy/old child)
        if (silentMs >= CHILD_SILENCE_MS) {
          const desc = findDescendants(procs, rootProc.pid);
          const wedged = desc
            .filter((p) => /(tsc|vitest|eslint|turbo|pnpm|node)/.test(p.args) && (p.etimesSec >= 600 || p.rssMb >= 4500))
            .sort((a, b) => b.rssMb - a.rssMb || b.etimesSec - a.etimesSec)[0];

          if (wedged) {
            try { process.kill(wedged.pid, 'SIGTERM'); } catch { /* ignore */ }
            setTimeout(() => { try { process.kill(wedged.pid, 'SIGKILL'); } catch { /* ignore */ } }, 5_000).unref?.();
            const isFullRepo = /pnpm\s+(typecheck|test|verify|build)\b/.test(wedged.args) && !/--filter/.test(wedged.args);
            const isMemWedged = wedged.rssMb >= 4500;
            const coachHint = isFullRepo
              ? 'Optimization hint: switch to targeted package checks (corepack pnpm --filter <touched-pkg> typecheck / test) instead of full 103-package workspace runs — Refinery runs the full workspace gate.'
              : isMemWedged
                ? `Optimization hint: process hit ${wedged.rssMb} MB RAM; scope typecheck/tests to a single touched package instead of large multi-package graphs.`
                : 'Optimization hint: narrow the command scope or add a timeout so verification finishes in <5m.';
            recordEvent({
              severity: 'heal',
              workerId: w.id,
              recipientAgentId: w.agentId,
              taskId,
              summary: `Killed slow/wedged child PID ${wedged.pid} (${wedged.rssMb} MB RAM, ${Math.round(wedged.etimesSec / 60)}m elapsed) under ${w.label} after ${Math.round(silentMs / 60_000)}m silence: ${wedged.args.slice(0, 100)}. ${coachHint}`,
            });
            continue;
          }
        }

        // Defense 2b: Proactive Baseline Anomaly Detection (elapsed > max(1.8*p50, p90+120s, 8m))
        if (activeTask && typeof mcpPlane.getTimingBaselines === 'function') {
          const baselines = mcpPlane.getTimingBaselines();
          const bScope = (String(activeTask.paths?.[0] || '').match(/^((?:apps|packages|app-packages|capabilities)\/[^/]+)/)?.[1]) || 'general';
          const bucket = baselines[`build:${bScope.toLowerCase()}`] || baselines['build:general'] || null;
          if (bucket && bucket.count >= 3 && bucket.p50Sec >= 60) {
            const anomalyThresholdSec = Math.max(Math.round(bucket.p50Sec * 1.8), (bucket.p90Sec || bucket.p50Sec) + 120, 480);
            const alertKey = `anomaly:${activeTask.id}`;
            persisted.anomalyCooldowns = persisted.anomalyCooldowns || {};
            const lastAlertMs = Number(persisted.anomalyCooldowns[alertKey] || 0);
            if (rootProc.etimesSec >= anomalyThresholdSec && (nowMs - lastAlertMs) > 15 * 60_000) {
              const desc = findDescendants(procs, rootProc.pid);
              const heavy = desc.filter((p) => /(tsc|vitest|turbo|node|playwright)/.test(p.args)).sort((a, b) => b.rssMb - a.rssMb)[0];
              persisted.anomalyCooldowns[alertKey] = nowMs;
              recordEvent({
                severity: 'alert',
                workerId: w.id,
                recipientAgentId: snap.mcp?.fleet?.roles?.ctoAgentId || config?.roles?.ctoAgentId || 'cto',
                taskId,
                summary: `[BASELINE ANOMALY] ${w.label} on ${activeTask.id} (${bScope}) has run ${Math.round(rootProc.etimesSec / 60)}m vs ${Math.round(bucket.p50Sec / 60)}m median / ${Math.round(bucket.p90Sec / 60)}m p90. ${heavy ? `Top child: PID ${heavy.pid} (${heavy.rssMb} MB, ${Math.round(heavy.etimesSec / 60)}m) ${heavy.args.slice(0, 80)}` : 'No heavy child process detected — check for stalled prompt/stream.'}`,
              });
            }
          }
        }

        // Defense 4: Total silence > 15m (dead provider stream / half-open socket)
        if (silentMs >= TOTAL_SILENCE_MS) {
          const target = await stopScopeOrPid(rootProc.pid);
          recordEvent({
            severity: 'heal',
            workerId: w.id,
            taskId,
            summary: `Restarted silent ${w.label} (${target}) after ${Math.round(silentMs / 60_000)}m with zero output; worktree preserved for auto-resume.`,
          });
          continue;
        }

        // Defense 9: Zero-commit stuck-loop auto-requeue (>25m in_progress from roundStartedAt with 0 commits on worker branch)
        if (!w.isLead && activeTask) {
          const roundStartMs = Date.parse(activeTask.roundStartedAt || activeTask.claimedAt || activeTask.updatedAt || '');
          const roundElapsedMs = Number.isFinite(roundStartMs) ? (nowMs - roundStartMs) : 0;
          if (roundElapsedMs >= WORKER_MAX_RUN_MS) {
            const wtDir = join(wtBase, `worker-${w.id}`);
            const proj = (snap.mcp?.projects || []).find((p) => p.id === (activeTask.projectId || 'default'));
            const baseBranch = proj?.integrationBranch || 'wrkl/integration';
            if (existsSync(wtDir)) {
              const revRes = await runCmd('git', ['-C', wtDir, 'rev-list', '--count', `${baseBranch}..HEAD`], 6_000);
              const commitCount = revRes.ok ? parseInt(revRes.stdout.trim(), 10) : -1;
              if (commitCount === 0) {
                const target = await stopScopeOrPid(rootProc.pid);
                let nextStatus = 'handed_off';
                mcpPlane.mutate((fresh) => {
                  const t = (fresh.tasks || []).find((x) => x.id === activeTask.id);
                  if (!t || t.status !== 'in_progress') return false;
                  t.zeroCommitLoops = Number(t.zeroCommitLoops || 0) + 1;
                  nextStatus = t.zeroCommitLoops >= 2 ? 'needs_lead' : 'handed_off';
                  t.status = nextStatus;
                  t.owner = null;
                  t.preferredOwner = null;
                  t.preferredUntil = null;
                  t.avoidAgent = w.agentId;
                  t.avoidUntil = new Date(nowMs + 15 * 60_000).toISOString();
                  t.handoff = {
                    ...(t.handoff || {}),
                    fromAgent: 'deacon',
                    branch: t.branch,
                    reason: 'zero-commit-stuck-loop',
                    nextStep: `Previous worker (${w.agentId}) ran ${Math.round(roundElapsedMs / 60_000)}m with 0 commits on ${baseBranch}..HEAD. Start fresh on a clean implementation.`,
                    at: new Date(nowMs).toISOString(),
                  };
                  t.updatedAt = new Date(nowMs).toISOString();
                });
                recordEvent({
                  severity: nextStatus === 'needs_lead' ? 'alert' : 'heal',
                  workerId: w.id,
                  taskId,
                  summary: `Zero-commit stuck-loop on ${activeTask.id}: killed ${w.label} (${target}) after ${Math.round(roundElapsedMs / 60_000)}m with 0 commits -> ${nextStatus} (15m cooldown on ${w.agentId}).`,
                });
                continue;
              }
            }
          }
        }

        // Defense 3: Hard per-run wall-clock ceiling (doom-loop context reset)
        const maxRunMs = w.isLead ? VP_MAX_RUN_MS : WORKER_MAX_RUN_MS;
        if (rootProc.etimesSec * 1000 >= maxRunMs) {
          const target = await stopScopeOrPid(rootProc.pid);
          recordEvent({
            severity: 'heal',
            workerId: w.id,
            taskId,
            summary: `Context-reset ${w.label} (${target}) after ${Math.round(rootProc.etimesSec / 60)}m run ceiling to prevent doom loops; git worktree preserved for fresh auto-resume.`,
          });
        }
      }
      saveState();
    } catch { /* keep patrol resilient */ }
  }

  async function hygiene() {
    try {
      const nowMs = Date.now();
      persisted.lastHygieneAt = new Date(nowMs).toISOString();

      // 1. Check root disk usage
      const df = await runCmd('df', ['-P', '/']);
      if (df.ok) {
        const lines = df.stdout.trim().split(/\r?\n/);
        const m = (lines[1] || '').match(/(\d+)%/);
        if (m) {
          persisted.diskPct = Number(m[1]);
          if (persisted.diskPct >= 82) {
            recordEvent({
              severity: 'alert',
              workerId: 'host',
              summary: `Disk usage on host reached ${persisted.diskPct}%. Please review /tmp and build caches.`,
            });
          }
        }
      }

      // 2. Rotate worker logs > 10 MB (keep last 2 MB)
      if (existsSync(logDir)) {
        for (const name of readdirSync(logDir)) {
          if (!name.endsWith('.log')) continue;
          const p = join(logDir, name);
          try {
            const st = statSync(p);
            if (st.size > MAX_LOG_BYTES) {
              const buf = readFileSync(p);
              writeFileSync(p, buf.subarray(buf.length - KEEP_LOG_BYTES));
            }
          } catch { /* ignore */ }
        }
      }

      // 3. Prune stale /tmp/wl-* dirs older than 4 hours
      try {
        for (const name of readdirSync('/tmp')) {
          if (!name.startsWith('wl-')) continue;
          const p = join('/tmp', name);
          const st = statSync(p);
          if ((nowMs - st.mtimeMs) > 4 * 3600_000) {
            rmSync(p, { recursive: true, force: true });
          }
        }
      } catch { /* ignore */ }

      saveState();
    } catch { /* ignore */ }
  }

  let patrolTimer = null;
  let hygieneTimer = null;
  let initTimer = null;
  if (startTimers) {
    patrolTimer = setInterval(() => { patrol().catch(() => {}); }, PATROL_MS);
    patrolTimer.unref?.();
    hygieneTimer = setInterval(() => { hygiene().catch(() => {}); }, HYGIENE_MS);
    hygieneTimer.unref?.();
    initTimer = setTimeout(() => { hygiene().catch(() => {}); patrol().catch(() => {}); }, 8_000);
    initTimer.unref?.();
  }

  function stop() {
    if (patrolTimer) clearInterval(patrolTimer);
    if (hygieneTimer) clearInterval(hygieneTimer);
    if (initTimer) clearTimeout(initTimer);
    patrolTimer = null;
    hygieneTimer = null;
    initTimer = null;
  }

  function status() {
    return {
      active: true,
      diskPct: persisted.diskPct,
      lastPatrolAt: persisted.lastPatrolAt,
      lastHygieneAt: persisted.lastHygieneAt,
      recentEvents: (persisted.events || []).slice(-10).reverse(),
      totalHeals: (persisted.events || []).length,
    };
  }

  return { patrol, hygiene, status, stop };
}
