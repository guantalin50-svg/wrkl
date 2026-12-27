/* Workloom Studio v5 — System Telemetry, Model/Worker Spend Breakdown & Hard/Soft Budget Control Plane */
(() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  async function api(url, opts) {
    const r = await fetch(url, opts);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
    return d;
  }

  const fmtUsd = (n) => `$${Number(n || 0).toFixed(Number(n || 0) >= 10 ? 2 : 3)}`;
  const fmtTok = (n) => {
    const v = Number(n || 0);
    if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M`;
    if (v >= 1_000) return `${(v / 1_000).toFixed(1)}k`;
    return String(v);
  };

  function openEditLimitsModal(k, onDone) {
    const bodyHtml = `
      <form id="sys-cap-form" style="display:flex;flex-direction:column;gap:11px">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:9px">
          <label class="td-field">
            <span>Daily Hard Cap (USD / UTC day)</span>
            <input id="sys-cap-hard" type="number" step="1" min="0" class="v2-input mono" value="${esc(k.dailyBudgetUsd || 0)}" />
          </label>
          <label class="td-field">
            <span>Daily Soft Warning Cap (USD)</span>
            <input id="sys-cap-soft" type="number" step="1" min="0" class="v2-input mono" value="${esc(k.softBudgetUsd || 0)}" />
          </label>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:9px">
          <label class="td-field">
            <span>Lifetime Max Cap (0 = unlimited)</span>
            <input id="sys-cap-life" type="number" step="1" min="0" class="v2-input mono" value="${esc(k.maxBudgetUsd || 0)}" />
          </label>
          <label class="td-field">
            <span>RPM Rate Limit</span>
            <input id="sys-cap-rpm" type="number" step="1" min="1" max="2000" class="v2-input mono" value="${esc(k.rpmLimit || 60)}" />
          </label>
        </div>
        <label class="td-pin-toggle">
          <input type="checkbox" id="sys-cap-revoked" ${k.revoked ? 'checked' : ''} />
          <span><strong>Pause / Revoke this key</strong> (blocks new API requests immediately)</span>
        </label>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px">
          <button type="button" class="btn-secondary" id="sys-cap-cancel">Cancel</button>
          <button type="submit" class="btn-primary" id="sys-cap-save">Save Limits Live</button>
        </div>
      </form>
    `;
    window.wrklUI?.openModal({
      title: `Edit Limits · ${k.name}`,
      subtitle: 'Applies immediately on wrkl-vkey-proxy (:4311) without interrupting active streams',
      bodyHtml,
      onMount: (el, close) => {
        el.querySelector('#sys-cap-cancel')?.addEventListener('click', close);
        el.querySelector('#sys-cap-form')?.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          const btn = el.querySelector('#sys-cap-save');
          if (btn.disabled) return;
          btn.disabled = true; btn.textContent = 'Saving…';
          try {
            await api(`/api/virtual-keys/${encodeURIComponent(k.id)}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                dailyBudgetUsd: Number(el.querySelector('#sys-cap-hard').value || 0),
                softBudgetUsd: Number(el.querySelector('#sys-cap-soft').value || 0),
                maxBudgetUsd: Number(el.querySelector('#sys-cap-life').value || 0),
                rpmLimit: Number(el.querySelector('#sys-cap-rpm').value || 60),
                revoked: Boolean(el.querySelector('#sys-cap-revoked').checked),
              }),
            });
            close();
            window.wrklUI?.toast(`Updated caps for ${k.name} ✓`);
            onDone?.();
          } catch (err) {
            btn.disabled = false; btn.textContent = 'Save Limits Live';
            window.wrklUI?.toast(err.message || 'Failed to update limits', 'error');
          }
        });
      },
    });
  }

  function openMintKeyModal(onDone) {
    const bodyHtml = `
      <form id="sys-mint-form" style="display:flex;flex-direction:column;gap:10px">
        <label class="td-field">
          <span>Key Name (e.g. harness-project-3 or extension-byok)</span>
          <input id="sys-m-name" class="v2-input" required placeholder="harness-project-3" />
        </label>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <label class="td-field">
            <span>Daily Hard Cap (USD)</span>
            <input id="sys-m-hard" type="number" step="1" min="1" class="v2-input mono" value="50" />
          </label>
          <label class="td-field">
            <span>Soft Warning Cap (USD)</span>
            <input id="sys-m-soft" type="number" step="1" min="0" class="v2-input mono" value="35" />
          </label>
        </div>
        <label class="td-field">
          <span>Allowed Models (comma-separated)</span>
          <input id="sys-m-models" class="v2-input mono" value="gpt-6.2-sol, gpt-6.3-astra, deepseek-v4-pro" />
        </label>
        <div style="display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="btn-secondary" id="sys-m-cancel">Cancel</button>
          <button type="submit" class="btn-primary" id="sys-m-submit">Mint Virtual Key</button>
        </div>
      </form>
    `;
    window.wrklUI?.openModal({
      title: 'Mint Virtual API Key',
      subtitle: 'Scoped key routed through wrkl-vkey-proxy with hard & soft daily caps',
      bodyHtml,
      onMount: (el, close) => {
        el.querySelector('#sys-m-cancel')?.addEventListener('click', close);
        el.querySelector('#sys-mint-form')?.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          const btn = el.querySelector('#sys-m-submit');
          if (btn.disabled) return;
          btn.disabled = true; btn.textContent = 'Minting…';
          try {
            const res = await api('/api/virtual-keys', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                name: el.querySelector('#sys-m-name').value.trim(),
                dailyBudgetUsd: Number(el.querySelector('#sys-m-hard').value || 50),
                softBudgetUsd: Number(el.querySelector('#sys-m-soft').value || 35),
                allowedModels: el.querySelector('#sys-m-models').value.split(',').map((s) => s.trim()).filter(Boolean),
              }),
            });
            close();
            if (res.key) {
              try { await navigator.clipboard.writeText(res.key); } catch {}
              window.wrklUI?.toast(`Minted ${res.name} (copied key to clipboard) ✓`);
            } else {
              window.wrklUI?.toast(`Minted ${res.name} ✓`);
            }
            onDone?.();
          } catch (err) {
            btn.disabled = false; btn.textContent = 'Mint Virtual Key';
            window.wrklUI?.toast(err.message || 'Mint failed', 'error');
          }
        });
      },
    });
  }

  async function renderSoftLimitBanner(containerId) {
    const host = document.getElementById(containerId);
    if (!host) return;
    try {
      const tel = await api('/api/system/telemetry');
      const alerts = tel?.proxy?.softCapAlerts || [];
      if (!alerts.length) { host.innerHTML = ''; return; }
      host.innerHTML = alerts.map((a) => `
        <div class="td-stale-banner" style="margin-bottom:12px">
          <div>
            <strong>${a.level === 'hard' ? 'Hard Cap Reached' : 'Soft Budget Warning'} · ${esc(a.name)}</strong>
            <span>${fmtUsd(a.spentTodayUsd)} spent today (Soft ${fmtUsd(a.softBudgetUsd)} / Hard ${fmtUsd(a.dailyBudgetUsd)}). ${a.level === 'hard' ? 'New requests paused until UTC reset or cap bump.' : 'Workers continue running until Hard Cap.'}</span>
          </div>
          <button type="button" class="btn-secondary sys-open-caps-btn" style="font-size:11.5px;padding:4px 10px">Adjust Caps →</button>
        </div>
      `).join('');
      host.querySelectorAll('.sys-open-caps-btn').forEach((b) => {
        b.addEventListener('click', () => window.wrklSwitchView?.('health'));
      });
    } catch {
      host.innerHTML = '';
    }
  }

  async function renderSystemV5() {
    const root = document.getElementById('system-v5-root');
    if (!root) return;
    const [tel, ov] = await Promise.all([
      api('/api/system/telemetry').catch(() => ({ ok: false, host: {}, proxy: { keys: [], byModel: [], byWorker: [], softCapAlerts: [], totals: {} } })),
      api('/api/overview').catch(() => ({})),
    ]);

    const p = tel.proxy || {};
    const totals = p.totals || {};
    const keys = p.keys || [];
    const byModel = p.byModel || [];
    const byWorker = p.byWorker || [];
    const alerts = p.softCapAlerts || [];
    const host = tel.host || {};
    const maxModelUsd = Math.max(0.01, ...byModel.map((m) => Math.max(m.usdToday || 0, m.usdTotal || 0)));
    const maxWorkerUsd = Math.max(0.01, ...byWorker.map((w) => Math.max(w.usdToday || 0, w.usdTotal || 0)));

    root.innerHTML = `
      <div class="td-head">
        <div>
          <div class="eyebrow">Cost, Quota &amp; Infrastructure Control Plane</div>
          <h1 style="margin:3px 0 4px;font-size:22px;letter-spacing:-0.025em">System &amp; API Telemetry</h1>
          <p class="v2-lead" style="margin:0">Live spend by virtual key, model, and worker — adjust hard &amp; soft daily caps with zero restarts.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn-secondary" id="sys-refresh-btn">Refresh</button>
          <button type="button" class="btn-primary" id="sys-mint-btn">+ Mint Virtual Key</button>
        </div>
      </div>

      ${alerts.length ? `
        <div class="td-stale-banner" style="margin-bottom:14px">
          <div>
            <strong>${alerts.length} Budget Threshold Alert${alerts.length === 1 ? '' : 's'} Active (${esc(p.utcDay || 'UTC')})</strong>
            <span>${alerts.map((a) => `${a.name}: ${fmtUsd(a.spentTodayUsd)}/${fmtUsd(a.dailyBudgetUsd)} (${a.level.toUpperCase()})`).join(' · ')}</span>
          </div>
        </div>
      ` : ''}

      <div class="v5-kpi-grid">
        <div class="v5-kpi-card">
          <span class="v5-kpi-lbl">Spent Today (UTC)</span>
          <strong class="v5-kpi-val mono">${fmtUsd(totals.spentTodayUsd)}</strong>
          <span class="v5-kpi-sub">${Number(totals.requestsToday || 0).toLocaleString()} API requests · ${fmtUsd(totals.spentTotalUsd)} all-time</span>
        </div>
        <div class="v5-kpi-card">
          <span class="v5-kpi-lbl">Prompt Cache Savings Today</span>
          <strong class="v5-kpi-val mono" style="color:var(--v2-good)">${fmtUsd(totals.cachedSavingsTodayUsd)}</strong>
          <span class="v5-kpi-sub">${fmtTok(totals.cachedTokensToday)} cached / ${fmtTok(totals.inTokensToday)} input tokens</span>
        </div>
        <div class="v5-kpi-card">
          <span class="v5-kpi-lbl">Host Memory &amp; CPU</span>
          <strong class="v5-kpi-val mono">${esc(host.usedMemGb ?? '--')} / ${esc(host.totalMemGb ?? '--')} GiB</strong>
          <span class="v5-kpi-sub">${esc(host.cpus ?? '--')} vCPUs · load ${esc(host.load1m ?? '--')} · ${Number(p.inFlightStreams || 0)} live streams</span>
        </div>
        <div class="v5-kpi-card">
          <span class="v5-kpi-lbl">Data Volume (${esc(host.disk?.mount || '/')})</span>
          <strong class="v5-kpi-val mono">${host.disk ? `${host.disk.freeGb} GiB free` : '--'}</strong>
          <span class="v5-kpi-sub">${host.disk ? `${host.disk.usedGb} / ${host.disk.totalGb} GiB (${host.disk.usedPct}% used)` : 'Local workspace storage'}</span>
        </div>
      </div>

      <!-- Virtual Keys & Hard/Soft Caps Table -->
      <div class="v5-panel" style="margin-bottom:14px">
        <div class="v5-pane-head" style="justify-content:space-between">
          <div>
            <strong>Virtual API Keys &amp; Daily Hard / Soft Caps</strong>
            <span class="muted" style="font-size:11.5px;margin-left:8px">Amber line = Soft Warning Cap · End of bar = Hard Cap</span>
          </div>
          <span class="mono muted" style="font-size:11px">UTC ${esc(p.utcDay || '')}</span>
        </div>
        <div class="v5-vkey-list">
          ${keys.length ? keys.map((k, idx) => {
            const cap = Number(k.dailyBudgetUsd || 0);
            const soft = Number(k.softBudgetUsd || 0);
            const spent = Number(k.spentTodayUsd || 0);
            const pct = cap > 0 ? Math.min(100, Math.round((spent / cap) * 100)) : 0;
            const softPct = cap > 0 && soft > 0 ? Math.min(100, Math.round((soft / cap) * 100)) : 75;
            const barTone = k.revoked ? 'is-off' : k.hardExceeded ? 'is-bad' : k.softExceeded ? 'is-warn' : 'is-good';
            return `
              <div class="v5-vkey-row">
                <div class="v5-vkey-head">
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                    <strong style="font-size:13.5px">${esc(k.name)}</strong>
                    <span class="mono muted" style="font-size:11px">${esc(k.keyPrefix)}</span>
                    ${k.revoked ? '<span class="v5-pill is-bad">Paused</span>' : k.hardExceeded ? '<span class="v5-pill is-bad">Hard Cap Hit</span>' : k.softExceeded ? '<span class="v5-pill is-warn">Soft Cap Alert</span>' : '<span class="v5-pill is-good">Healthy</span>'}
                    <span class="v5-pill">${esc((k.allowedModels || []).join(', '))}</span>
                  </div>
                  <div style="display:flex;align-items:center;gap:8px">
                    <span class="mono" style="font-size:12.5px;font-weight:600">${fmtUsd(spent)} <span class="muted">/ ${cap > 0 ? fmtUsd(cap) : '∞'}</span></span>
                    <button type="button" class="btn-secondary sys-edit-key-btn" data-kidx="${idx}" style="font-size:11.5px;padding:4px 9px">Edit Caps</button>
                  </div>
                </div>
                <div class="v5-cap-track">
                  <div class="v5-cap-fill ${barTone}" style="width:${pct}%"></div>
                  ${cap > 0 ? `<div class="v5-cap-soft-mark" style="left:${softPct}%" title="Soft Warning Cap: ${fmtUsd(soft)}"></div>` : ''}
                </div>
                <div class="v5-vkey-foot muted mono">
                  <span>Soft: ${soft > 0 ? fmtUsd(soft) : 'Off'}</span>
                  <span>Hard: ${cap > 0 ? fmtUsd(cap) : 'Unlimited'}</span>
                  <span>${Number(k.requestsToday || 0)} reqs today</span>
                  <span>${fmtTok(k.inTokensToday)} in · ${fmtTok(k.cachedTokensToday)} cached · ${fmtTok(k.outTokensToday)} out</span>
                  <span>All-time: ${fmtUsd(k.spentUsd)}</span>
                </div>
              </div>
            `;
          }).join('') : '<div style="padding:18px" class="muted">No virtual keys configured yet. Click + Mint Virtual Key to create one.</div>'}
        </div>
      </div>

      <div class="v5-two-col">
        <!-- Spend by Model -->
        <div class="v5-panel">
          <div class="v5-pane-head"><strong>Usage by Model</strong></div>
          <div style="padding:12px 14px;display:flex;flex-direction:column;gap:10px">
            ${byModel.length ? byModel.map((m) => {
              const val = m.usdToday || m.usdTotal || 0;
              const pct = Math.max(4, Math.round((val / maxModelUsd) * 100));
              const cachePct = m.inTokensToday > 0 ? Math.round((m.cachedTokensToday / m.inTokensToday) * 100) : 0;
              return `
                <div class="v5-bar-item">
                  <div style="display:flex;justify-content:space-between;font-size:12.5px">
                    <strong class="mono">${esc(m.model)}</strong>
                    <span class="mono"><strong>${fmtUsd(m.usdToday)}</strong> today · ${fmtUsd(m.usdTotal)} total</span>
                  </div>
                  <div class="v5-bar-track"><div class="v5-bar-fill" style="width:${pct}%"></div></div>
                  <div class="muted mono" style="font-size:11px">${m.requestsToday} reqs today · ${fmtTok(m.inTokensToday)} in (${cachePct}% cached) · ${fmtTok(m.outTokensToday)} out</div>
                </div>
              `;
            }).join('') : '<div class="muted" style="font-size:12.5px">Per-model telemetry populates automatically on the next API request through :4311.</div>'}
          </div>
        </div>

        <!-- Spend by Worker + Antigravity OAuth Quotas -->
        <div class="v5-panel">
          <div class="v5-pane-head"><strong>Usage by Worker &amp; OAuth Quotas</strong></div>
          <div style="padding:12px 14px;display:flex;flex-direction:column;gap:10px">
            ${byWorker.length ? byWorker.map((w) => {
              const pct = Math.max(4, Math.round(((w.usdToday || w.usdTotal || 0) / maxWorkerUsd) * 100));
              return `
                <div class="v5-bar-item">
                  <div style="display:flex;justify-content:space-between;font-size:12.5px">
                    <strong class="mono">${esc(w.worker)}</strong>
                    <span class="mono"><strong>${fmtUsd(w.usdToday)}</strong> today · ${w.requestsToday} reqs</span>
                  </div>
                  <div class="v5-bar-track"><div class="v5-bar-fill is-sol" style="width:${pct}%"></div></div>
                </div>
              `;
            }).join('') : '<div class="muted" style="font-size:12px">Per-worker attribution records automatically whenever runners send <code>X-Wrkl-Worker</code>.</div>'}

            ${Array.isArray(ov?.usage) && ov.usage.length ? `
              <div style="border-top:1px solid var(--v2-line);padding-top:10px;margin-top:4px;display:flex;flex-direction:column;gap:6px">
                <strong style="font-size:12px;color:var(--v2-muted)">Provider Subscriptions &amp; Quotas</strong>
                ${ov.usage.map((u) => `
                  <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px">
                    <span>${esc(u.label || u.provider || u.name)}</span>
                    <span class="mono muted">${esc(u.detail || u.status || (u.remainingPct != null ? `${u.remainingPct}% left` : 'Active'))}</span>
                  </div>
                `).join('')}
              </div>
            ` : ''}
          </div>
        </div>
      </div>
    `;

    root.querySelector('#sys-refresh-btn')?.addEventListener('click', renderSystemV5);
    root.querySelector('#sys-mint-btn')?.addEventListener('click', () => openMintKeyModal(renderSystemV5));
    root.querySelectorAll('.sys-edit-key-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = keys[Number(btn.dataset.kidx)];
        if (k) openEditLimitsModal(k, renderSystemV5);
      });
    });
  }

  window.renderSystemV5 = renderSystemV5;
  window.renderSoftLimitBanner = renderSoftLimitBanner;
})();
