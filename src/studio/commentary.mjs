/**
 * Human-first Commentary Engine & 15-Minute Digest Recorder for Workloom Studio.
 * Translates raw wl-mcp state, Refinery status, and worker logs into plain-English
 * executive briefs, 15-minute narrative updates, Stuck Radar alerts, and per-agent dossiers.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DIGEST_INTERVAL_MS = 15 * 60_000;
const MAX_DIGESTS = 48; // 12 hours of 15-min snapshots

const AGENT_DIRECTORY = [
  { key: 'cto', agentId: 'cto', workerId: null, name: 'CTO', subtitle: 'Strategy & Architecture', tier: 'Executive', model: 'Local CLI / Cloud API' },
  { key: 'vp', agentId: 'reviewer-vp', workerId: 'reviewer-vp', name: 'VP Reviewer', subtitle: 'Adversarial Review & Triage', tier: 'Leadership', model: 'Cross-Provider Reviewer' },
  { key: 'cloud-1', agentId: 'cloud-builder-1', workerId: 'cloud-builder-1', name: 'Cloud Builder 1', subtitle: 'Parallel Feature Builder', tier: 'Engineering', model: 'Azure AI Foundry / OpenAI API' },
  { key: 'cloud-2', agentId: 'cloud-builder-2', workerId: 'cloud-builder-2', name: 'Cloud Builder 2', subtitle: 'Parallel Feature Builder', tier: 'Engineering', model: 'Anthropic API / Gemini API' },
  { key: 'critic', agentId: 'visual-critic', workerId: 'visual-critic', name: 'Visual Polish Critic', subtitle: 'Playwright Interaction & UI Gate', tier: 'Quality', model: 'Cross-Provider Vision Model' },
  { key: 'refinery', agentId: 'refinery', workerId: null, name: 'Refinery', subtitle: 'Deterministic Merge Queue & Verify Gate', tier: 'Infrastructure', model: 'Git + Affected Typecheck' },
];

function stripAnsi(s) {
  return String(s || '').replace(/\x1b\[[0-9;]*m/g, '').trim();
}

function humanizeLogLine(raw) {
  const line = stripAnsi(raw);
  if (!line || line.length < 6) return null;
  if (/^(hook:|exec$|succeeded in|=== |\{|\[|\]|\}|total |drwx|-rw|model:|provider:|reasoning effort:|tokens used|workdir:|approval:|sandbox:|session id:|mcp:)/i.test(line)) {
    return null;
  }
  if (/^\/bin\/bash -lc/.test(line)) {
    const filterMatch = line.match(/--filter\s+([@\w/-]+)\s+(\w+)/);
    if (filterMatch) return `Running ${filterMatch[2]} for ${filterMatch[1]}.`;
    if (/git\s+(rebase|merge|cherry-pick)/.test(line)) return 'Integrating commits with the latest wrkl/integration branch.';
    if (/git\s+(diff|status|log)/.test(line)) return 'Inspecting code changes and git history.';
    if (/pnpm\s+verify/.test(line)) return 'Running full repository verification suite.';
    if (/workloom\s+validate/.test(line)) return 'Validating app package contracts and schemas.';
    return null;
  }
  if (/^root agent idle; waiting for (\d+) background/.test(line)) {
    const m = line.match(/waiting for (\d+)/);
    return `Waiting on ${m?.[1] || '1'} background command(s) (tests / build) to finish.`;
  }
  if (/^ERROR:\s*Reconnecting/i.test(line)) return 'Briefly reconnecting to the AI provider stream (automatic retry).';
  if (/Authentication required|oauth2\/auth/i.test(line)) return null;
  if (line.startsWith('You are Cloud API workers worker') || line.startsWith('You are the Workloom Foundry')) return null;
  if (line.length > 220) return line.slice(0, 217) + '…';
  return line;
}

function extractRecentSteps(logPath, maxSteps = 6) {
  if (!logPath || !existsSync(logPath)) return [];
  try {
    const raw = readFileSync(logPath, 'utf8');
    // Only look at the latest run (after the last "=== [" marker)
    const parts = raw.split(/\n=== \[/);
    const latest = parts[parts.length - 1] || raw.slice(-12000);
    const lines = latest.split(/\r?\n/);
    const steps = [];
    for (const l of lines) {
      const h = humanizeLogLine(l);
      if (h && steps[steps.length - 1] !== h) steps.push(h);
    }
    return steps.slice(-maxSteps);
  } catch {
    return [];
  }
}

function minutesAgo(iso, nowMs = Date.now()) {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.round((nowMs - t) / 60_000));
}

function formatAge(mins) {
  if (mins == null) return 'unknown';
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m ago` : `${h}h ago`;
}

export function createCommentaryEngine({ mcpPlane, workerSupervisor, refinery, deacon = null, home = process.env.HOME || '$HOME' }) {
  const studioDir = join(home, '.wl', 'studio');
  const digestFile = join(studioDir, 'digests.json');
  const workerLogDir = join(studioDir, 'workers');
  mkdirSync(studioDir, { recursive: true });

  let digests = [];
  try {
    if (existsSync(digestFile)) {
      const parsed = JSON.parse(readFileSync(digestFile, 'utf8'));
      if (Array.isArray(parsed)) digests = parsed.slice(-MAX_DIGESTS);
    }
  } catch { /* ignore */ }

  function saveDigests() {
    const tmp = digestFile + '.tmp';
    writeFileSync(tmp, JSON.stringify(digests.slice(-MAX_DIGESTS), null, 2) + '\n');
    renameSync(tmp, digestFile);
  }

  function buildBrief(projectId = null) {
    const nowMs = Date.now();
    const state = mcpPlane.load();
    const rawTasks = projectId && projectId !== 'all'
      ? (state.tasks || []).filter((t) => (t.projectId || 'default') === projectId)
      : (state.tasks || []);
    const tasks = rawTasks.map((t) => ({
      ...t,
      blockers: mcpPlane.getBlockers ? mcpPlane.getBlockers(state, t) : [],
    }));
    const stories = projectId && projectId !== 'all'
      ? (state.stories || []).filter((s) => (s.projectId || 'default') === projectId)
      : (state.stories || []);
    const mail = projectId && projectId !== 'all'
      ? (state.mail || []).filter((m) => (m.projectId || 'default') === projectId)
      : (state.mail || []);
    const lastSeen = state.agentLastSeen || {};
    const workerSnap = workerSupervisor.snapshot();
    const workersById = new Map((workerSnap.workers || []).map((w) => [w.id, w]));
    const ref = refinery.status();

    // Pipeline counts
    const counts = {
      total: tasks.length,
      queued: tasks.filter((t) => t.status === 'open' || t.status === 'handed_off').length,
      blocked: tasks.filter((t) => t.status === 'open' && (t.blockers || []).length > 0).length,
      inProgress: tasks.filter((t) => t.status === 'in_progress').length,
      inReview: tasks.filter((t) => t.status === 'awaiting_review').length,
      needsLead: tasks.filter((t) => t.status === 'needs_lead').length,
      needsCto: tasks.filter((t) => t.status === 'needs_cto').length,
      needsHuman: tasks.filter((t) => t.status === 'needs_human').length,
      closed: tasks.filter((t) => t.status === 'closed').length,
      merged: tasks.filter((t) => t.mergeStatus === 'merged').length,
      conflicts: tasks.filter((t) => t.mergeStatus === 'conflict').length,
    };

    // Stuck & Attention Radar
    const stuck = [];
    for (const t of tasks) {
      if (t.status === 'needs_human') {
        const isCutover = /F24|F25|cutover|legacy cleanup/i.test(t.title);
        stuck.push({
          severity: isCutover ? 'decision' : 'attention',
          kind: isCutover ? 'Waiting for Your Go-Ahead' : 'Needs Your Attention',
          taskId: t.id,
          title: t.title,
          summary: isCutover
            ? 'Intentionally paused until you approve production cutover / post-soak cleanup.'
            : (t.handoff?.nextStep || 'Hit the retry ceiling and needs a quick decision or hint.').slice(0, 220),
          suggestedAction: isCutover ? 'ask_cto' : 'coach',
        });
      } else if (t.mergeStatus === 'conflict' && t.status !== 'in_progress') {
        stuck.push({
          severity: 'attention',
          kind: 'Merge Conflict',
          taskId: t.id,
          title: t.title,
          summary: `Conflicted on ${ref.branch} (${(t.mergeConflictFiles || []).join(', ') || 'overlapping files'}). Waiting for VP Lead to rebase or mark duplicate.`,
          suggestedAction: 'ask_cto',
        });
      } else if (t.status === 'in_progress') {
        const mins = minutesAgo(t.updatedAt, nowMs);
        if (mins != null && mins >= 35) {
          stuck.push({
            severity: 'watch',
            kind: 'Long-Running Task',
            taskId: t.id,
            title: t.title,
            summary: `${t.owner || 'An agent'} has been working on this for ${formatAge(mins).replace(' ago', '')}. Check their dossier to see if tests are still running or if CTO should nudge them.`,
            suggestedAction: 'ask_cto',
          });
        }
      }
    }
    for (const w of workerSnap.workers || []) {
      if (w.state === 'backoff') {
        stuck.push({
          severity: 'watch',
          kind: 'Agent Cooling Down',
          taskId: null,
          title: w.label,
          summary: w.lastLine || 'Paused briefly due to rate limits or quick exits; will auto-resume.',
          suggestedAction: 'none',
        });
      }
    }

    // Build per-agent dossiers
    const agents = AGENT_DIRECTORY.map((meta) => {
      const w = meta.workerId ? workersById.get(meta.workerId) : null;
      const inbox = mail.filter((m) => m.to === meta.agentId || m.to === 'all').slice().reverse();
      const sent = mail.filter((m) => m.from === meta.agentId).slice().reverse();
      const unreadCount = inbox.filter((m) => !m.acked && m.to === meta.agentId).length;
      const activeBuild = tasks.find((t) => t.status === 'in_progress' && (t.owner === meta.agentId || t.owner === meta.key));
      const activeReview = tasks.find(
        (t) => t.status === 'awaiting_review' && t.reviewingBy === meta.agentId && (!t.reviewingUntil || Date.parse(t.reviewingUntil) > nowMs),
      );
      const authored = tasks.filter((t) => t.pow?.author === meta.agentId || t.owner === meta.agentId);
      const reviewed = tasks.filter((t) => (t.reviewHistory || []).some((r) => r.reviewer === meta.agentId) || t.review?.reviewer === meta.agentId);
      const steps = meta.workerId ? extractRecentSteps(join(workerLogDir, `${meta.workerId}.log`), 6) : [];
      const seenMins = minutesAgo(lastSeen[meta.agentId], nowMs);

      let status = 'standby';
      let statusLabel = 'Standing by';
      let commentary = '';

      const ctoAssigned = meta.key === 'cto' ? tasks.find((t) => t.status === 'needs_cto' || (t.status === 'in_progress' && t.owner === 'antigravity')) : null;
      if (meta.key === 'cto') {
        status = ctoAssigned ? 'working' : (seenMins != null && seenMins < 45 ? 'active' : 'standby');
        statusLabel = ctoAssigned
          ? (ctoAssigned.status === 'needs_cto' ? `Assigned ${ctoAssigned.id}` : `Working on ${ctoAssigned.id}`)
          : (seenMins != null ? `Active ${formatAge(seenMins)}` : 'Interactive session');
        commentary = ctoAssigned
          ? `Handed ${ctoAssigned.id} (“${ctoAssigned.title}”) after VP interventions — woken via Push-on-Mail to resolve.`
          : (unreadCount
            ? `Has ${unreadCount} unread update(s) in inbox (Push-on-Mail active — 0 tokens when idle).`
            : 'Interactive CTO session on foundry-dev (Push-on-Mail active). Sets direction, resolves Tier-3 escalations, and prepares prod cutover.');
      } else if (meta.key === 'refinery') {
        status = ref.verifyStatus === 'running' || ref.running ? 'working' : ref.verifyStatus === 'passed' && ref.verifiedHead === ref.head ? 'ready' : ref.conflicts > 0 ? 'attention' : 'active';
        statusLabel = ref.verifyStatus === 'running'
          ? 'Verifying build'
          : ref.verifyStatus === 'passed' && ref.verifiedHead === ref.head
            ? 'Verified green'
            : ref.conflicts > 0
              ? `${ref.conflicts} conflict(s)`
              : `${ref.merged} merged`;
        commentary = ref.lastVerifySummary || ref.lastMessage || `Keeping ${ref.branch} cleanly integrated.`;
      } else if (w) {
        status = w.state;
        statusLabel = w.state === 'working' ? 'Working' : w.state === 'watching' ? 'Standing by' : w.state === 'quota_standby' ? 'Quota standby' : w.state === 'backoff' ? 'Cooling down' : 'Turned off';
        if (activeBuild) {
          const latestStep = steps[steps.length - 1];
          commentary = `Building ${activeBuild.id} (“${activeBuild.title}”).${latestStep ? ` Right now: ${latestStep}` : ''}`;
        } else if (activeReview) {
          const author = activeReview.pow?.author || activeReview.owner || 'a teammate';
          const latestStep = steps[steps.length - 1];
          commentary = `Independently reviewing ${activeReview.id} (written by ${author}).${latestStep ? ` Right now: ${latestStep}` : ''}`;
        } else if (w.state === 'working') {
          const latestStep = steps[steps.length - 1];
          commentary = latestStep || 'Checking the queue and running verification steps.';
        } else if (w.state === 'watching') {
          commentary = meta.key === 'vp'
            ? 'All escalations and conflicts are clear — standing by for new work or CTO messages.'
            : 'Queue is clear right now — ready to pick up the next task or review within 15 seconds.';
        } else if (w.state === 'backoff') {
          commentary = w.lastLine || 'Temporarily paused due to rate limits; will resume automatically.';
        } else {
          commentary = 'Turned off. Click Turn On to bring this engineer back online.';
        }
      }

      return {
        ...meta,
        enabled: w ? w.enabled : true,
        available: w ? w.available : true,
        pid: w ? w.pid : null,
        runs: w ? w.runs : 0,
        status,
        statusLabel,
        lastSeenAge: formatAge(seenMins),
        commentary,
        steps,
        activeTask: ctoAssigned ? { id: ctoAssigned.id, title: ctoAssigned.title, mode: 'cto' } : activeBuild ? { id: activeBuild.id, title: activeBuild.title, mode: 'building' } : activeReview ? { id: activeReview.id, title: activeReview.title, mode: 'reviewing', author: activeReview.pow?.author || activeReview.owner } : null,
        stats: {
          authoredCount: authored.length,
          mergedCount: authored.filter((t) => t.mergeStatus === 'merged').length,
          reviewedCount: reviewed.length,
        },
        unreadCount,
        inbox: inbox.slice(0, 25),
        sent: sent.slice(0, 25),
      };
    });

    // Executive Brief headline + bullets
    const activeAgents = agents.filter((a) => a.status === 'working');
    let health = 'smooth';
    let headline = '';
    if (ref.verifyStatus === 'passed' && ref.verifiedHead === ref.head && counts.inProgress === 0 && counts.queued === 0 && counts.inReview === 0 && counts.needsLead === 0) {
      health = 'ready';
      headline = `All ${counts.merged} features are merged and verified green — ready for CTO review & production cutover.`;
    } else if (counts.inProgress > 0 || counts.inReview > 0 || counts.needsLead > 0 || ref.verifyStatus === 'running') {
      health = counts.conflicts > 0 ? 'attention' : 'smooth';
      const who = activeAgents.map((a) => a.name).join(', ') || 'The team';
      headline = `${who} ${activeAgents.length === 1 ? 'is' : 'are'} actively working — ${counts.merged} of ${counts.total} tasks are already merged into ${ref.branch}.`;
    } else if (counts.needsHuman > 0) {
      health = 'attention';
      headline = `Coding queue is clear (${counts.merged} merged). ${counts.needsHuman} item(s) are waiting for your decision.`;
    } else {
      headline = `All quiet — ${counts.merged} of ${counts.total} tasks merged cleanly into ${ref.branch}.`;
    }

    const bullets = [];
    if (activeAgents.length) {
      for (const a of activeAgents.slice(0, 3)) {
        bullets.push(`${a.name}: ${a.commentary}`);
      }
    } else {
      bullets.push(`All ${agents.filter((a) => a.workerId && a.enabled).length} automated agents are healthy and standing by.`);
    }
    bullets.push(`Refinery (${ref.branch}${ref.head ? ` @ ${ref.head}` : ''}): ${ref.merged} merged, ${ref.pending} queued to merge, ${ref.conflicts} conflict(s). ${ref.lastVerifySummary || ''}`.trim());
    if (stuck.length) {
      bullets.push(`${stuck.length} item(s) on your Attention Radar — review below or click “Ask CTO to Handle”.`);
    } else {
      bullets.push('Nothing is stuck right now.');
    }

    // Story progress view
    const storyCards = stories.map((s) => {
      const sTasks = tasks.filter((t) => t.storyId === s.id);
      const merged = sTasks.filter((t) => t.mergeStatus === 'merged' || t.mergeStatus === 'skipped_duplicate' || t.mergeStatus === 'skipped_split').length;
      const closed = sTasks.filter((t) => t.status === 'closed').length;
      const active = sTasks.filter((t) => ['in_progress', 'awaiting_review', 'needs_lead'].includes(t.status)).length;
      const pct = sTasks.length ? Math.round((closed / sTasks.length) * 100) : 0;
      return {
        id: s.id,
        title: s.title,
        why: s.why || '',
        total: sTasks.length,
        closed,
        merged,
        active,
        percent: pct,
        tasks: sTasks.map((t) => ({
          id: t.id,
          title: t.title,
          status: t.status,
          owner: t.owner || t.pow?.author || null,
          reviewingBy: t.reviewingBy || null,
          mergeStatus: t.mergeStatus || null,
        })),
      };
    });

    return {
      generatedAt: new Date(nowMs).toISOString(),
      projectId: projectId || 'all',
      projects: state.projects || [],
      activeProject: (state.projects || []).find((p) => p.id === (projectId && projectId !== 'all' ? projectId : 'default')) || null,
      quotas: workerSnap.quotas || {},
      executive: { health, headline, bullets },
      counts,
      refinery: ref,
      deacon: deacon ? deacon.status() : null,
      stuck,
      agents,
      stories: storyCards,
      digests: digests.slice().reverse().slice(0, 16),
    };
  }

  function recordDigest(force = false) {
    try {
      const brief = buildBrief();
      const nowMs = Date.now();
      const prev = digests[digests.length - 1];
      if (!force && prev && (nowMs - Date.parse(prev.at)) < (DIGEST_INTERVAL_MS - 30_000)) {
        return prev;
      }
      const prevMerged = prev?.counts?.merged ?? brief.counts.merged;
      const prevClosed = prev?.counts?.closed ?? brief.counts.closed;
      const deltaMerged = brief.counts.merged - prevMerged;
      const deltaClosed = brief.counts.closed - prevClosed;

      const notes = [brief.executive.headline];
      if (deltaClosed > 0 || deltaMerged > 0) {
        notes.push(`Progress in this 15m window: +${Math.max(0, deltaClosed)} task(s) closed, +${Math.max(0, deltaMerged)} merged into ${brief.refinery.branch}.`);
      }
      const activeList = brief.agents.filter((a) => a.status === 'working');
      if (activeList.length) {
        notes.push(`Active right now: ${activeList.map((a) => `${a.name} (${a.activeTask?.id || 'working'})`).join(', ')}.`);
      }
      if (brief.stuck.length) {
        notes.push(`Attention items: ${brief.stuck.length} (${brief.stuck.map((s) => s.taskId || s.title).slice(0, 3).join(', ')}).`);
      }

      const entry = {
        at: new Date(nowMs).toISOString(),
        health: brief.executive.health,
        counts: brief.counts,
        head: brief.refinery.head,
        notes,
      };
      digests.push(entry);
      if (digests.length > MAX_DIGESTS) digests = digests.slice(-MAX_DIGESTS);
      saveDigests();
      return entry;
    } catch {
      return null;
    }
  }

  // Record an initial snapshot shortly after boot, then every 15 minutes
  setTimeout(() => recordDigest(false), 4_000).unref?.();
  const timer = setInterval(() => recordDigest(true), DIGEST_INTERVAL_MS);
  timer.unref?.();

  return { buildBrief, recordDigest };
}
