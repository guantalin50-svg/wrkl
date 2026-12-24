/**
 * True 0-token Push-on-Mail Notifier for a persisted CXO/CTO tmux terminal (`wrkl` built-in).
 * - Watches control-plane.json for newly arrived unread mail addressed to the configured CTO agentId.
 * - Coalesces bursts (8s debounce) + enforces a 45s cooldown so it never floods an active turn.
 * - Uses 0 LLM tokens when idle; wakes your persisted CLI (agy / claude / codex / gemini / opencode)
 *   in the configured tmux pane (`WL_CTO_TMUX_TARGET` or `WRKL_CTO_TMUX_TARGET`) when real mail arrives.
 */
import { execFile } from 'node:child_process';
import { watch } from 'node:fs';

function runCmd(cmd, args, timeout = 5_000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: String(stdout || '').trim(), stderr: String(stderr || '').trim() });
    });
  });
}

const SUPPORTED_CLIS = ['agy', 'claude', 'codex', 'gemini', 'opencode', 'node'];

export function createCtoNotifier({
  mcpPlane,
  tmuxTarget = process.env.WL_CTO_TMUX_TARGET || process.env.WRKL_CTO_TMUX_TARGET || '',
  enabled = Boolean(process.env.WL_CTO_TMUX_TARGET || process.env.WRKL_CTO_TMUX_TARGET),
} = {}) {
  const notifiedIds = new Set();
  let debounceTimer = null;
  let lastPushAt = 0;
  let lastPushSummary = enabled
    ? `Standing by (${tmuxTarget}) — 0 tokens when idle.`
    : 'Standby — set WL_CTO_TMUX_TARGET (e.g. wl-cxo:0.0) to enable 0-token tmux Push-on-Mail.';
  let totalPushes = 0;
  let watcher = null;
  let fallback = null;
  let stopped = false;

  try {
    const state = mcpPlane?.load?.() || {};
    for (const m of state.mail || []) {
      if (m.id) notifiedIds.add(m.id);
    }
  } catch { /* ignore */ }

  async function checkAndPush() {
    debounceTimer = null;
    if (stopped || !enabled || !tmuxTarget) return;
    try {
      const state = mcpPlane.load();
      const ctoId = state?.fleet?.roles?.ctoAgentId || 'antigravity';
      const fresh = (state.mail || []).filter(
        (m) =>
          m.id &&
          !notifiedIds.has(m.id) &&
          !m.acked &&
          m.to === ctoId &&
          m.from !== ctoId,
      );
      if (!fresh.length) return;

      const now = Date.now();
      if (now - lastPushAt < 45_000) {
        debounceTimer = setTimeout(checkAndPush, 45_000 - (now - lastPushAt) + 1000);
        debounceTimer.unref?.();
        return;
      }

      const paneCheck = await runCmd('tmux', ['list-panes', '-t', tmuxTarget, '-F', '#{pane_current_command}']);
      const cmd = paneCheck.stdout.toLowerCase();
      if (!paneCheck.ok || !SUPPORTED_CLIS.some((c) => cmd.includes(c))) {
        lastPushSummary = `Pane (${tmuxTarget}) not running an agent CLI — ${fresh.length} unread message(s) queued in inbox.`;
        return;
      }

      for (const m of fresh) notifiedIds.add(m.id);
      const latest = fresh[fresh.length - 1];
      const subject = latest.subject || (latest.taskId ? `Task ${latest.taskId}` : latest.type || 'New Mail');
      const threadHint = latest.threadId ? ` (threadId="${latest.threadId}")` : '';
      const prompt = `[Push-on-Mail: ${fresh.length} new wl-mcp message(s), latest from ${latest.from} on "${subject}"${threadHint}] Call wl_mail_inbox(agentId="${ctoId}", ack=true), handle it, and reply using wl_mail_send with the same threadId.`;

      const sendText = await runCmd('tmux', ['send-keys', '-t', tmuxTarget, '-l', prompt]);
      if (sendText.ok) {
        await runCmd('tmux', ['send-keys', '-t', tmuxTarget, 'Enter']);
        lastPushAt = Date.now();
        totalPushes += 1;
        lastPushSummary = `Woke terminal (${tmuxTarget}) for ${fresh.length} message(s) from ${latest.from} at ${new Date(lastPushAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`;
      }
    } catch { /* ignore transient errors */ }
  }

  function trigger() {
    if (stopped || !enabled || !tmuxTarget || debounceTimer) return;
    debounceTimer = setTimeout(checkAndPush, 8_000);
    debounceTimer.unref?.();
  }

  if (enabled && tmuxTarget && mcpPlane?.dataDir) {
    try {
      watcher = watch(mcpPlane.dataDir, (_, filename) => {
        if (!filename || filename === 'control-plane.json') trigger();
      });
      watcher.unref?.();
    } catch { /* fallback timer below */ }
    fallback = setInterval(trigger, 30_000);
    fallback.unref?.();
  }

  function stop() {
    stopped = true;
    if (debounceTimer) { clearTimeout(debounceTimer); debounceTimer = null; }
    if (fallback) { clearInterval(fallback); fallback = null; }
    try { watcher?.close?.(); } catch {}
    watcher = null;
  }

  function status() {
    return {
      active: Boolean(enabled && tmuxTarget),
      mode: 'push-on-mail (0 tokens when idle)',
      tmuxTarget: tmuxTarget || null,
      totalPushes,
      lastPushAt: lastPushAt ? new Date(lastPushAt).toISOString() : null,
      lastPushSummary,
    };
  }

  return { trigger, status, stop };
}
