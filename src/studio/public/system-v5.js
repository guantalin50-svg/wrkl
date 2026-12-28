/* Workloom Studio v1.0 — System Control Plane (4 Tabs: Telemetry & Watchdog · Budgets & Keys · Harness Config · Integrations) */
(() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  async function api(url, opts) {
    const r = await fetch(url, opts);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
    return d;
  }

  function confirmAction({ title, message, confirmLabel = 'Confirm', danger = false }) {
    return new Promise((resolve) => {
      if (window.wrklUI?.openConfirm) {
        let settled = false;
        window.wrklUI.openConfirm({
          title,
          message,
          confirmLabel,
          danger,
          onConfirm: () => { settled = true; resolve(true); },
          onCancel: () => { if (!settled) { settled = true; resolve(false); } },
        });
      } else {
        resolve(confirm(`${title}\n\n${message}`));
      }
    });
  }

  const fmtUsd = (n) => `$${Number(n || 0).toFixed(Number(n || 0) >= 10 ? 2 : 3)}`;
  const fmtTok = (n) => {
    const v = Number(n || 0);
    if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M`;
    if (v >= 1_000) return `${(v / 1_000).toFixed(1)}k`;
    return String(v);
  };

  const state = {
    tab: 'telemetry', // telemetry | budgets | config | integrations
    tel: null,
    ov: null,
    cfg: null,
    ext: null,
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
      title: `Edit Caps · ${k.name}`,
      subtitle: 'Applies immediately on wrkl-vkey-proxy without interrupting active streams',
      bodyHtml,
      onMount: (el, close) => {
        el.querySelector('#sys-cap-cancel')?.addEventListener('click', close);
        el.querySelector('#sys-cap-form')?.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          const hard = Number(el.querySelector('#sys-cap-hard').value || 0);
          const soft = Number(el.querySelector('#sys-cap-soft').value || 0);
          const life = Number(el.querySelector('#sys-cap-life').value || 0);
          const rpm = Number(el.querySelector('#sys-cap-rpm').value || 60);
          const revoked = Boolean(el.querySelector('#sys-cap-revoked').checked);
          const ok = await confirmAction({
            title: `Apply new caps to ${k.name}?`,
            message: `Daily Hard: $${hard} · Soft Warning: $${soft} · RPM: ${rpm}${revoked ? ' · KEY PAUSED' : ''}`,
            confirmLabel: 'Apply Live',
            danger: revoked,
          });
          if (!ok) return;
          const btn = el.querySelector('#sys-cap-save');
          if (btn.disabled) return;
          btn.disabled = true; btn.textContent = 'Saving…';
          try {
            await api(`/api/virtual-keys/${encodeURIComponent(k.id)}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ dailyBudgetUsd: hard, softBudgetUsd: soft, maxBudgetUsd: life, rpmLimit: rpm, revoked }),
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
            <span>${fmtUsd(a.spentTodayUsd)} spent today (Soft ${fmtUsd(a.softBudgetUsd)} / Hard ${fmtUsd(a.dailyBudgetUsd)}). ${a.level === 'hard' ? 'New requests paused until UTC reset or cap bump.' : 'Agents continue running until Hard Cap.'}</span>
          </div>
          <button type="button" class="btn-secondary sys-open-caps-btn" style="font-size:11.5px;padding:4px 10px">Adjust Caps →</button>
        </div>
      `).join('');
      host.querySelectorAll('.sys-open-caps-btn').forEach((b) => {
        b.addEventListener('click', () => { state.tab = 'budgets'; window.wrklSwitchView?.('health'); });
      });
    } catch {
      host.innerHTML = '';
    }
  }

  function renderTelemetryTab() {
    const tel = state.tel || {};
    const h = tel.host || {};
    const p = tel.proxy || {};
    const totals = p.totals || {};
    const d = tel.delivery || {};
    const b = tel.baselines || {};
    const wd = tel.watchdog || { incidentCount: 0, events: [] };
    const agents = (tel.agents || []).filter((a) => a.enabled || a.runs > 0).sort((a, x) => (x.runs - a.runs));
    const cachePct = totals.inTokensToday > 0 ? Math.round((totals.cachedTokensToday / totals.inTokensToday) * 100) : 0;

    return `
      <div class="v5-kpi-grid">
        <div class="v5-kpi-card">
          <span class="v5-kpi-lbl">Merged PRs</span>
          <strong class="v5-kpi-val mono">${Number(d.mergedToday || 0)} <span style="font-size:13px;color:var(--v2-muted)">today</span></strong>
          <span class="v5-kpi-sub">${Number(d.mergedAll || 0)} all-time · ${Number(d.acceptancePct || 0)}% completion · ${Number(d.rollbackCount || 0)} rollbacks</span>
        </div>
        <div class="v5-kpi-card">
          <span class="v5-kpi-lbl">Stage Speed (P50 / P90)</span>
          <strong class="v5-kpi-val mono">${b.build?.p50Min || 0}m <span style="font-size:13px;color:var(--v2-muted)">build</span></strong>
          <span class="v5-kpi-sub">Review ${b.review?.p50Min || 0}m · Merge ${b.refinery?.p50Min || 0}m · ${b.build?.totalHours || 0}h total build</span>
        </div>
        <div class="v5-kpi-card">
          <span class="v5-kpi-lbl">Spend &amp; Cache Efficiency</span>
          <strong class="v5-kpi-val mono">${fmtUsd(totals.spentTodayUsd)}</strong>
          <span class="v5-kpi-sub">${cachePct}% cached (saved ${fmtUsd(totals.cachedSavingsTodayUsd)})${d.costPerMergedTodayUsd != null ? ` · ~$${d.costPerMergedTodayUsd}/PR` : ''}</span>
        </div>
        <div class="v5-kpi-card">
          <span class="v5-kpi-lbl">Host &amp; Storage (${esc(h.disk?.mount || '/')})</span>
          <strong class="v5-kpi-val mono">${esc(h.usedMemGb ?? '--')}/${esc(h.totalMemGb ?? '--')} GiB</strong>
          <span class="v5-kpi-sub">${esc(h.cpus ?? '--')} vCPUs · load ${esc(h.load1m ?? '--')} · ${h.disk ? `${h.disk.freeGb} GiB free` : ''}</span>
        </div>
      </div>

      <div class="v5-two-col">
        <!-- Watchdog Incidents & Auto-Recovery -->
        <div class="v5-panel">
          <div class="v5-pane-head" style="justify-content:space-between">
            <strong>Watchdog Incidents &amp; Auto-Recovery</strong>
            <span class="v5-pill ${wd.incidentCount ? 'is-warn' : 'is-good'}">${wd.incidentCount} logged</span>
          </div>
          <div class="td-rows" style="max-height:420px">
            ${wd.events.length ? wd.events.map((ev) => `
              <div class="td-row" style="cursor:default">
                <div class="td-row-main">
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:3px">
                    <span class="v5-pill is-warn">${esc(ev.type)}</span>
                    ${ev.taskId ? `<span class="mono" style="font-size:11px">${esc(ev.taskId)}</span>` : ''}
                    <span class="mono muted" style="font-size:10.5px;margin-left:auto">${esc(String(ev.at || '').slice(0, 16).replace('T', ' '))}</span>
                  </div>
                  <div style="font-size:12.5px;color:var(--v2-ink);line-height:1.45">${esc(ev.summary)}</div>
                </div>
              </div>
            `).join('') : '<div class="td-list-empty"><strong>Watchdog clean</strong><span>No stalls, rate-limit crashes, or rollbacks recorded recently.</span></div>'}
          </div>
        </div>

        <!-- Per-Agent Runtime & Throughput -->
        <div class="v5-panel">
          <div class="v5-pane-head" style="justify-content:space-between">
            <strong>Agent Runtime &amp; Throughput</strong>
            <span class="muted" style="font-size:11.5px">${agents.length} active/used</span>
          </div>
          <div class="td-rows" style="max-height:420px">
            ${agents.length ? agents.slice(0, 20).map((a) => `
              <div class="td-row" style="cursor:default">
                <span class="v5-status-dot ${a.state === 'working' || a.state === 'running' ? 'is-live' : a.enabled ? 'is-watch' : 'is-off'}" style="margin-top:6px"></span>
                <div class="td-row-main">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
                    <strong style="font-size:12.5px">${esc(a.label || a.id)}</strong>
                    <span class="mono" style="font-size:11.5px;font-weight:600">${a.runs} runs</span>
                  </div>
                  <div class="v5-runner-sub">${esc(a.subKey || a.state)} · ${esc(a.lastLine || 'Standing by')}</div>
                </div>
              </div>
            `).join('') : '<div class="td-list-empty"><strong>No agent runs yet</strong><span>Enable agents in Agents &amp; Queue to see per-agent telemetry.</span></div>'}
          </div>
        </div>
      </div>
    `;
  }

  function renderBudgetsTab() {
    const tel = state.tel || {};
    const p = tel.proxy || {};
    const keys = p.keys || [];
    const byModel = p.byModel || [];
    const byWorker = p.byWorker || [];
    const mapping = tel.projectVkeys || {};
    const projects = tel.projects || [];
    const maxModelUsd = Math.max(0.01, ...byModel.map((m) => Math.max(m.usdToday || 0, m.usdTotal || 0)));
    const maxWorkerUsd = Math.max(0.01, ...byWorker.map((w) => Math.max(w.usdToday || 0, w.usdTotal || 0)));

    // Invert mapping: keyName -> [projectIds]
    const projectsForKey = (keyName) => Object.entries(mapping).filter(([, kn]) => kn === keyName).map(([pid]) => pid);

    return `
      <!-- Project-to-Virtual-Key Attachment Card (Explains & edits what harness-project-1 / 2 belong to!) -->
      <div class="v5-panel" style="margin-bottom:14px">
        <div class="v5-pane-head" style="justify-content:space-between;flex-wrap:wrap">
          <div>
            <strong>Project → Virtual Key Routing</strong>
            <span class="muted" style="font-size:11.5px;margin-left:8px">Attach any project to a specific virtual API key so each project gets its own daily hard/soft budget cap.</span>
          </div>
        </div>
        <form id="sys-map-form" style="padding:12px 14px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <select id="sys-map-proj" class="v2-input" style="width:auto;flex:1 1 220px">
            ${projects.map((pr) => `<option value="${esc(pr.id)}">${esc(pr.name || pr.id)} (${esc(pr.id)})</option>`).join('')}
          </select>
          <span class="muted">→</span>
          <select id="sys-map-key" class="v2-input" style="width:auto;flex:1 1 220px">
            <option value="">(Default / Unmapped)</option>
            ${keys.map((k) => `<option value="${esc(k.name)}">${esc(k.name)} ($${k.dailyBudgetUsd || '∞'}/day)</option>`).join('')}
          </select>
          <button type="submit" class="btn-primary" style="font-size:12px;padding:7px 13px;flex-shrink:0">Attach Project to Key</button>
        </form>
        ${Object.keys(mapping).length ? `
          <div style="padding:0 14px 12px;display:flex;gap:6px;flex-wrap:wrap">
            ${Object.entries(mapping).map(([pid, kn]) => `
              <span class="v5-pill is-accent">${esc(pid)} → <strong>${esc(kn)}</strong></span>
            `).join('')}
          </div>
        ` : ''}
      </div>

      <!-- Virtual Keys & Hard/Soft Caps -->
      <div class="v5-panel" style="margin-bottom:14px">
        <div class="v5-pane-head" style="justify-content:space-between">
          <div>
            <strong>Virtual API Keys &amp; Daily Hard / Soft Caps</strong>
            <span class="muted" style="font-size:11.5px;margin-left:8px">Amber line = Soft Warning · End of bar = Hard Cap</span>
          </div>
          <button type="button" class="btn-primary" id="sys-mint-btn" style="font-size:11.5px;padding:4px 10px">+ Mint Virtual Key</button>
        </div>
        <div class="v5-vkey-list">
          ${keys.length ? keys.map((k, idx) => {
            const cap = Number(k.dailyBudgetUsd || 0);
            const soft = Number(k.softBudgetUsd || 0);
            const spent = Number(k.spentTodayUsd || 0);
            const pct = cap > 0 ? Math.min(100, Math.round((spent / cap) * 100)) : 0;
            const softPct = cap > 0 && soft > 0 ? Math.min(100, Math.round((soft / cap) * 100)) : 75;
            const barTone = k.revoked ? 'is-off' : k.hardExceeded ? 'is-bad' : k.softExceeded ? 'is-warn' : 'is-good';
            const mapped = projectsForKey(k.name);
            return `
              <div class="v5-vkey-row">
                <div class="v5-vkey-head">
                  <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
                    <strong style="font-size:13.5px">${esc(k.name)}</strong>
                    ${mapped.length ? `<span class="v5-pill is-accent">Attached: ${esc(mapped.join(', '))}</span>` : '<span class="v5-pill">Shared / Unattached</span>'}
                    ${k.revoked ? '<span class="v5-pill is-bad">Paused</span>' : k.hardExceeded ? '<span class="v5-pill is-bad">Hard Cap Hit</span>' : k.softExceeded ? '<span class="v5-pill is-warn">Soft Alert</span>' : '<span class="v5-pill is-good">Healthy</span>'}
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
                  <span>Models: ${esc((k.allowedModels || []).join(', '))}</span>
                  <span>Soft: ${soft > 0 ? fmtUsd(soft) : 'Off'}</span>
                  <span>${Number(k.requestsToday || 0)} reqs today</span>
                  <span>All-time: ${fmtUsd(k.spentUsd)}</span>
                </div>
              </div>
            `;
          }).join('') : '<div style="padding:18px" class="muted">No virtual keys configured yet.</div>'}
        </div>
      </div>

      <div class="v5-two-col">
        <div class="v5-panel">
          <div class="v5-pane-head"><strong>Usage by Model</strong></div>
          <div style="padding:12px 14px;display:flex;flex-direction:column;gap:10px">
            ${byModel.length ? byModel.map((m) => {
              const pct = Math.max(4, Math.round(((m.usdToday || m.usdTotal || 0) / maxModelUsd) * 100));
              const cachePct = m.inTokensToday > 0 ? Math.round((m.cachedTokensToday / m.inTokensToday) * 100) : 0;
              return `
                <div class="v5-bar-item">
                  <div style="display:flex;justify-content:space-between;font-size:12.5px">
                    <strong class="mono">${esc(m.model)}</strong>
                    <span class="mono"><strong>${fmtUsd(m.usdToday)}</strong> today · ${fmtUsd(m.usdTotal)} total</span>
                  </div>
                  <div class="v5-bar-track"><div class="v5-bar-fill" style="width:${pct}%"></div></div>
                  <div class="muted mono" style="font-size:11px">${m.requestsToday} reqs · ${fmtTok(m.inTokensToday)} in (${cachePct}% cached) · ${fmtTok(m.outTokensToday)} out</div>
                </div>
              `;
            }).join('') : '<div class="muted" style="font-size:12.5px">Per-model telemetry populates automatically as requests flow through the virtual-key proxy.</div>'}
          </div>
        </div>
        <div class="v5-panel">
          <div class="v5-pane-head"><strong>Usage by Agent &amp; Subscriptions</strong></div>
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
            }).join('') : '<div class="muted" style="font-size:12px">Per-agent attribution records automatically whenever agents pass <code>X-Wrkl-Worker</code>.</div>'}
            ${Array.isArray(state.ov?.usage) && state.ov.usage.length ? `
              <div style="border-top:1px solid var(--v2-line);padding-top:10px;display:flex;flex-direction:column;gap:6px">
                <strong style="font-size:12px;color:var(--v2-muted)">Provider Subscriptions</strong>
                ${state.ov.usage.map((u) => `
                  <div style="display:flex;justify-content:space-between;font-size:12px">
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
  }

  function renderConfigTab() {
    const c = state.cfg || { modules: {}, refinery: {}, execution: {}, integrations: { webhooks: {} } };
    const mods = c.modules || {};
    const ref = c.refinery || {};
    const exec = c.execution || {};
    const modList = [
      ['deepAudits', 'Deep Audits', 'Codebase + web research + Red-Team + Docs & PDF Artboard'],
      ['artboards', 'Artboards & Specs', 'Interactive React Design Artboards (turn off for pure CLI/backend repos)'],
      ['capturesQa', 'Captures & QA', 'Browser bug pins, walkthroughs, DOM replay & HAR capture'],
      ['todosAndNotes', 'To-Dos & Notes', '4-horizon anti-rot workspace memory & Project Health Pulses'],
      ['leadTerminal', 'Lead Terminal', 'Embedded WebSocket terminal attached to tmux or local shell'],
      ['visualPolishCritic', 'Visual Polish Critic', 'Auto-spawn UX/visual polish check after UI waves merge'],
      ['e2eGate', 'End-to-End Test Gate', 'Run configured E2E suite before marking a wave complete'],
    ];
    return `
      <form id="sys-cfg-form" style="display:flex;flex-direction:column;gap:14px">
        <div class="v5-panel">
          <div class="v5-pane-head"><strong>Workflow Modules (Turn On / Off Per Repo)</strong></div>
          <div style="padding:12px 14px;display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:10px">
            ${modList.map(([k, lbl, desc]) => `
              <label class="td-pin-row" style="cursor:pointer;align-items:flex-start">
                <input type="checkbox" class="cfg-mod" data-mod="${k}" ${mods[k] !== false ? 'checked' : ''} style="margin-top:3px" />
                <div>
                  <strong style="font-size:12.5px;display:block">${esc(lbl)}</strong>
                  <span class="muted" style="font-size:11.5px">${esc(desc)}</span>
                </div>
              </label>
            `).join('')}
          </div>
        </div>

        <div class="v5-two-col">
          <div class="v5-panel">
            <div class="v5-pane-head"><strong>Polyglot Verification &amp; Merge Queue</strong></div>
            <div style="padding:12px 14px;display:flex;flex-direction:column;gap:10px">
              <label class="td-field">
                <span>Merge Verify Command (JS/TS, Rust, Python, Go, Java, Swift, Ruby)</span>
                <input id="cfg-verify-cmd" class="v2-input mono" value="${esc(ref.verifyCommand || '')}" placeholder="e.g. cargo test | pytest | go test ./... | pnpm typecheck" />
              </label>
              <label class="td-field">
                <span>Optional E2E Gate Command</span>
                <input id="cfg-e2e-cmd" class="v2-input mono" value="${esc(ref.e2eGateCommand || '')}" placeholder="e.g. npx playwright test" />
              </label>
              <label class="td-field">
                <span>Max Peer Review Rounds Before Escalation</span>
                <input id="cfg-rev-rounds" type="number" min="1" max="5" class="v2-input mono" value="${esc(ref.maxReviewRounds || 2)}" />
              </label>
            </div>
          </div>

          <div class="v5-panel">
            <div class="v5-pane-head"><strong>Fleet Scale &amp; Execution Host</strong></div>
            <div style="padding:12px 14px;display:flex;flex-direction:column;gap:10px">
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
                <label class="td-field">
                  <span>Max Concurrent Agents</span>
                  <input id="cfg-max-agents" type="number" min="1" max="16" class="v2-input mono" value="${esc(exec.maxConcurrentAgents || 6)}" />
                </label>
                <label class="td-field">
                  <span>Multi-Project Mode</span>
                  <select id="cfg-fleet-mode" class="v2-input">
                    <option value="focus" ${exec.fleetMode === 'focus' ? 'selected' : ''}>Focus (1 active project)</option>
                    <option value="parallel" ${exec.fleetMode === 'parallel' ? 'selected' : ''}>Parallel (multi-project fleet)</option>
                  </select>
                </label>
              </div>
              <label class="td-field">
                <span>Execution Host Mode</span>
                <select id="cfg-host-mode" class="v2-input">
                  <option value="local" ${exec.mode === 'local' ? 'selected' : ''}>Local Laptop (macOS / Linux zero-VM)</option>
                  <option value="remote_vm" ${exec.mode === 'remote_vm' ? 'selected' : ''}>Dedicated Remote VM (SSH / Tailscale)</option>
                </select>
              </label>
              <label class="td-field">
                <span>Remote VM SSH / Studio URL (optional)</span>
                <input id="cfg-remote-url" class="v2-input mono" value="${esc(exec.remoteStudioUrl || '')}" placeholder="https://your-vm.tailnet.ts.net" />
              </label>
            </div>
          </div>
        </div>

        <div style="display:flex;justify-content:flex-end">
          <button type="submit" class="btn-primary" id="sys-cfg-save">Save Harness Configuration</button>
        </div>
      </form>
    `;
  }

  function renderIntegrationsTab() {
    const ext = state.ext || {};
    const origin = location.origin;
    const mcpUrl = `${origin}/mcp`;
    const wh = state.cfg?.integrations?.webhooks || {};
    const mcpJson = JSON.stringify({ mcpServers: { 'wl-mcp': { url: mcpUrl } } }, null, 2);

    return `
      <!-- Browser Capture Extension (Chrome / Edge / Brave + Firefox) -->
      <div class="v5-panel" style="margin-bottom:14px">
        <div class="v5-pane-head" style="justify-content:space-between;flex-wrap:wrap">
          <div style="display:flex;align-items:center;gap:8px">
            <strong>wrkl Capture Browser Extension (Chrome · Edge · Brave · Firefox)</strong>
            <span class="v5-pill ${ext.connected ? 'is-good' : 'is-warn'}">${ext.connected ? `Connected · ${esc(ext.browser || 'Browser')}` : 'Not Paired Yet'}</span>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <a href="/api/extensions/wrkl-capture.zip" class="btn-primary" style="text-decoration:none;font-size:12px;padding:5px 11px">Download Extension (.zip)</a>
            <button type="button" class="btn-secondary" id="int-copy-studio-url" style="font-size:12px;padding:5px 10px">Copy Studio URL</button>
          </div>
        </div>
        <div style="padding:12px 14px;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;font-size:12.5px">
          <div class="v5-kpi-card" style="box-shadow:none;background:var(--v2-sunken)">
            <span class="v5-kpi-lbl">Step 1 · Download &amp; Unzip</span>
            <span>Click <strong>Download Extension (.zip)</strong> above and unzip locally. Includes both Chrome MV3 and <code>manifest.firefox.json</code>.</span>
          </div>
          <div class="v5-kpi-card" style="box-shadow:none;background:var(--v2-sunken)">
            <span class="v5-kpi-lbl">Step 2 · Load in Browser</span>
            <span>Chrome/Edge/Brave: open <code>chrome://extensions</code> → Developer Mode → <strong>Load unpacked</strong>. Firefox: <code>about:debugging</code> → Load Temporary Add-on.</span>
          </div>
          <div class="v5-kpi-card" style="box-shadow:none;background:var(--v2-sunken)">
            <span class="v5-kpi-lbl">Step 3 · Connect to Studio</span>
            <span>Open extension popup and paste Studio URL: <code class="mono">${esc(origin)}</code>. Press <strong>Alt+B</strong> on any tab to pin bugs or record walkthroughs.</span>
          </div>
        </div>
      </div>

      <div class="v5-two-col">
        <!-- MCP Clients 1-Click Setup -->
        <div class="v5-panel">
          <div class="v5-pane-head" style="justify-content:space-between">
            <strong>Connect Coding Agents (MCP)</strong>
            <button type="button" class="btn-secondary" id="int-copy-mcp" style="font-size:11.5px;padding:3px 9px">Copy JSON</button>
          </div>
          <div style="padding:12px 14px;display:flex;flex-direction:column;gap:8px;font-size:12.5px">
            <span class="muted">Works with <strong>Claude Code, Codex CLI, Cursor, Antigravity, Gemini CLI, Windsurf &amp; OpenCode</strong>. Or run <code>wrkl init --wire-mcp</code> locally.</span>
            <pre class="v5-diff-pre">${esc(mcpJson)}</pre>
            <div class="muted" style="font-size:11.5px">Remote laptop access: run <code>wrkl share</code> to expose Studio privately over Tailscale Serve or Cloudflare Tunnel.</div>
          </div>
        </div>

        <!-- Outbound Webhooks & Alerts -->
        <div class="v5-panel">
          <div class="v5-pane-head"><strong>Outbound Webhooks &amp; Alerts</strong></div>
          <form id="sys-wh-form" style="padding:12px 14px;display:flex;flex-direction:column;gap:9px">
            <label class="td-field">
              <span>Slack Incoming Webhook URL</span>
              <input id="wh-slack" class="v2-input mono" value="${esc(wh.slackUrl || '')}" placeholder="https://hooks.slack.com/services/..." />
            </label>
            <label class="td-field">
              <span>Discord Webhook URL</span>
              <input id="wh-discord" class="v2-input mono" value="${esc(wh.discordUrl || '')}" placeholder="https://discord.com/api/webhooks/..." />
            </label>
            <label class="td-field">
              <span>Custom Webhook URL (wave_complete, soft_cap_hit, watchdog_alert)</span>
              <input id="wh-custom" class="v2-input mono" value="${esc(wh.customUrl || '')}" placeholder="https://example.com/hooks/wrkl" />
            </label>
            <div style="display:flex;justify-content:flex-end">
              <button type="submit" class="btn-primary" style="font-size:12px;padding:6px 12px">Save Webhooks</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  function paint() {
    const root = document.getElementById('system-v5-root');
    if (!root) return;
    const alerts = state.tel?.proxy?.softCapAlerts || [];

    root.innerHTML = `
      <div class="td-head">
        <div>
          <div class="eyebrow">wrkl v1.0 Control Plane</div>
          <h1 style="margin:3px 0 4px;font-size:22px;letter-spacing:-0.025em">System, Telemetry &amp; Integrations</h1>
          <p class="v2-lead" style="margin:0">Agent runtime telemetry, Watchdog log, virtual key budgets, polyglot harness settings, and browser extension setup.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn-secondary" id="sys-refresh-btn">Refresh</button>
        </div>
      </div>

      ${alerts.length ? `
        <div class="td-stale-banner" style="margin-bottom:14px">
          <div>
            <strong>${alerts.length} Budget Threshold Alert${alerts.length === 1 ? '' : 's'} Active</strong>
            <span>${alerts.map((a) => `${a.name}: ${fmtUsd(a.spentTodayUsd)}/${fmtUsd(a.dailyBudgetUsd)} (${a.level.toUpperCase()})`).join(' · ')}</span>
          </div>
          <button type="button" class="btn-secondary" id="sys-jump-budgets" style="font-size:11.5px;padding:4px 9px">Manage Caps →</button>
        </div>
      ` : ''}

      <div class="td-bucket-tabs" style="margin-bottom:14px">
        <button type="button" class="td-bucket-tab sys-tab ${state.tab === 'telemetry' ? 'active' : ''}" data-stab="telemetry">
          <span>Telemetry &amp; Watchdog</span><span class="td-b-count">${state.tel?.watchdog?.incidentCount || 0}</span>
        </button>
        <button type="button" class="td-bucket-tab sys-tab ${state.tab === 'budgets' ? 'active' : ''}" data-stab="budgets">
          <span>Budgets &amp; API Keys</span><span class="td-b-count">${(state.tel?.proxy?.keys || []).length}</span>
        </button>
        <button type="button" class="td-bucket-tab sys-tab ${state.tab === 'config' ? 'active' : ''}" data-stab="config">
          <span>Harness Config</span>
        </button>
        <button type="button" class="td-bucket-tab sys-tab ${state.tab === 'integrations' ? 'active' : ''}" data-stab="integrations">
          <span>Integrations &amp; Extension</span>
        </button>
      </div>

      <div id="sys-tab-body">
        ${state.tab === 'telemetry' ? renderTelemetryTab()
          : state.tab === 'budgets' ? renderBudgetsTab()
          : state.tab === 'config' ? renderConfigTab()
          : renderIntegrationsTab()}
      </div>
    `;

    root.querySelector('#sys-refresh-btn')?.addEventListener('click', () => renderSystemV5(state.tab));
    root.querySelector('#sys-jump-budgets')?.addEventListener('click', () => { state.tab = 'budgets'; paint(); });
    root.querySelectorAll('.sys-tab').forEach((b) => {
      b.addEventListener('click', () => { state.tab = b.dataset.stab; paint(); });
    });

    // Budgets bindings
    const keys = state.tel?.proxy?.keys || [];
    root.querySelector('#sys-mint-btn')?.addEventListener('click', () => openMintKeyModal(() => renderSystemV5('budgets')));
    root.querySelectorAll('.sys-edit-key-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = keys[Number(btn.dataset.kidx)];
        if (k) openEditLimitsModal(k, () => renderSystemV5('budgets'));
      });
    });
    root.querySelector('#sys-map-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const projectId = root.querySelector('#sys-map-proj')?.value;
      const keyName = root.querySelector('#sys-map-key')?.value;
      const ok = await confirmAction({
        title: `Attach project "${projectId}" to "${keyName || 'Default'}"?`,
        message: 'Agents working on this project will immediately bill to this virtual key and obey its daily hard/soft caps.',
        confirmLabel: 'Attach Project',
      });
      if (!ok) return;
      try {
        await api('/api/system/project-vkeys', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId, keyName }),
        });
        window.wrklUI?.toast(`Mapped ${projectId} → ${keyName || 'default'} ✓`);
        renderSystemV5('budgets');
      } catch (err) { window.wrklUI?.toast(err.message || 'Mapping failed', 'error'); }
    });

    // Harness Config save
    root.querySelector('#sys-cfg-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const ok = await confirmAction({
        title: 'Save Harness Configuration?',
        message: 'Updates module toggles, verification command, concurrency, and host mode.',
        confirmLabel: 'Save Config',
      });
      if (!ok) return;
      const modules = {};
      root.querySelectorAll('.cfg-mod').forEach((cb) => { modules[cb.dataset.mod] = cb.checked; });
      try {
        await api('/api/config', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            modules,
            refinery: {
              verifyCommand: root.querySelector('#cfg-verify-cmd')?.value.trim(),
              e2eGateCommand: root.querySelector('#cfg-e2e-cmd')?.value.trim(),
              maxReviewRounds: Number(root.querySelector('#cfg-rev-rounds')?.value || 2),
            },
            execution: {
              maxConcurrentAgents: Number(root.querySelector('#cfg-max-agents')?.value || 6),
              fleetMode: root.querySelector('#cfg-fleet-mode')?.value || 'focus',
              mode: root.querySelector('#cfg-host-mode')?.value || 'local',
              remoteStudioUrl: root.querySelector('#cfg-remote-url')?.value.trim() || '',
            },
          }),
        });
        window.wrklUI?.toast('Harness configuration saved ✓');
        renderSystemV5('config');
      } catch (err) { window.wrklUI?.toast(err.message || 'Config save failed', 'error'); }
    });

    // Integrations bindings
    root.querySelector('#int-copy-studio-url')?.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(location.origin); window.wrklUI?.toast(`Copied ${location.origin} ✓`); } catch {}
    });
    root.querySelector('#int-copy-mcp')?.addEventListener('click', async () => {
      const mcpJson = JSON.stringify({ mcpServers: { 'wl-mcp': { url: `${location.origin}/mcp` } } }, null, 2);
      try { await navigator.clipboard.writeText(mcpJson); window.wrklUI?.toast('Copied MCP config JSON ✓'); } catch {}
    });
    root.querySelector('#sys-wh-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const ok = await confirmAction({ title: 'Save outbound webhooks?', message: 'Alerts for wave completion, soft caps, and Watchdog events will post to these endpoints.', confirmLabel: 'Save Webhooks' });
      if (!ok) return;
      try {
        await api('/api/config', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            integrations: {
              webhooks: {
                slackUrl: root.querySelector('#wh-slack')?.value.trim() || '',
                discordUrl: root.querySelector('#wh-discord')?.value.trim() || '',
                customUrl: root.querySelector('#wh-custom')?.value.trim() || '',
              },
            },
          }),
        });
        window.wrklUI?.toast('Webhooks saved ✓');
        renderSystemV5('integrations');
      } catch (err) { window.wrklUI?.toast(err.message || 'Save failed', 'error'); }
    });
  }

  async function renderSystemV5(tab = null) {
    if (tab) state.tab = tab;
    const [tel, ov, cfg, ext] = await Promise.all([
      api('/api/system/telemetry').catch(() => ({ ok: false, host: {}, proxy: { keys: [], byModel: [], byWorker: [], softCapAlerts: [], totals: {} } })),
      api('/api/overview').catch(() => ({})),
      api('/api/config').catch(() => ({ config: {} })),
      api('/api/extensions/status').catch(() => ({ connected: false })),
    ]);
    state.tel = tel;
    state.ov = ov;
    state.cfg = cfg.config || {};
    state.ext = ext;
    paint();
  }

  window.renderSystemV5 = renderSystemV5;
  window.renderSoftLimitBanner = renderSoftLimitBanner;
})();
