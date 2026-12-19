/**
 * Owner Urgent Phone Alert Dispatcher for wrkl Studio.
 * All endpoints/topics are configured strictly via environment variables:
 *   WRKL_NTFY_URL          (default: https://ntfy.sh)
 *   WRKL_NTFY_TOPIC        (optional secret ntfy topic)
 *   WRKL_BETTERSTACK_URL   (optional Better Stack / PagerDuty / Slack webhook URL)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const COOLDOWN_MS = 15 * 60_000;

export function createOwnerAlerter({ dataDir } = {}) {
  const dir = dataDir || join(process.cwd(), '.wrkl', 'data');
  const statePath = join(dir, 'alert-cooldowns.json');
  mkdirSync(dir, { recursive: true });

  function loadState() {
    if (!existsSync(statePath)) return { sent: {} };
    try { return JSON.parse(readFileSync(statePath, 'utf8')); } catch { return { sent: {} }; }
  }

  function saveState(st) {
    try { writeFileSync(statePath, JSON.stringify(st, null, 2)); } catch { /* ignore */ }
  }

  async function sendOwnerAlert({ severity = 'info', title = 'wrkl Alert', body = '', key = null, bypassCooldown = false } = {}) {
    const ntfyTopic = process.env.WRKL_NTFY_TOPIC || '';
    const ntfyBase = (process.env.WRKL_NTFY_URL || 'https://ntfy.sh').replace(/\/$/, '');
    const webhookUrl = process.env.WRKL_BETTERSTACK_URL || process.env.WRKL_ALERT_WEBHOOK_URL || '';
    if (!ntfyTopic && !webhookUrl) return { ok: true, skipped: 'unconfigured' };

    const dedupKey = key || `${severity}:${title}`;
    const st = loadState();
    const lastMs = Number(st.sent?.[dedupKey] || 0);
    if (!bypassCooldown && (Date.now() - lastMs) < COOLDOWN_MS) {
      return { ok: true, skipped: 'cooldown', key: dedupKey };
    }
    st.sent = st.sent || {};
    st.sent[dedupKey] = Date.now();
    saveState(st);

    const results = {};
    if (ntfyTopic) {
      try {
        const prio = severity === 'urgent' ? '5' : severity === 'warn' ? '4' : '3';
        const r = await fetch(`${ntfyBase}/${encodeURIComponent(ntfyTopic)}`, {
          method: 'POST',
          headers: { Title: String(title).slice(0, 120), Priority: prio },
          body: String(body || title).slice(0, 1800),
        });
        results.ntfy = { ok: r.ok, status: r.status };
      } catch (err) {
        results.ntfy = { ok: false, error: err.message };
      }
    }
    if (webhookUrl && severity === 'urgent') {
      try {
        const r = await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title, description: body, severity, source: 'wrkl' }),
        });
        results.webhook = { ok: r.ok, status: r.status };
      } catch (err) {
        results.webhook = { ok: false, error: err.message };
      }
    }
    return { ok: true, results };
  }

  return { sendOwnerAlert };
}
