/* Visual Bug & UX Captures View — Direction A · Linear Precision (Agentation + Jam.dev Parity)
 * - Numbered zero-loss ledger (#1..#N) with Severity, React Component, Console/Network chips
 * - Wide Apple × Linear Slide-Over Detail Drawer (Screenshot, Network Waterfall, Console, Click Trail, Element/React Fiber)
 * - 1-Click "Send Open Batch to Lead" (Push-on-Mail + optional Fast-Track Story) & Extension/Script setup modal
 */
(() => {
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let statusFilter = 'all'; // 'all' | 'open' | 'in_progress' | 'resolved'
  let sevFilter = 'all';

  async function api(url, opts) {
    const r = await fetch(url, opts);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
    return d;
  }

  function sevTone(sev) {
    if (sev === 'p0') return 'is-bad';
    if (sev === 'p1') return 'is-warn';
    if (sev === 'ux') return 'is-info';
    return 'is-neutral';
  }

  function stTone(st) {
    if (st === 'resolved') return 'is-good';
    if (st === 'in_progress') return 'is-info';
    if (st === 'open') return 'is-warn';
    return 'is-neutral';
  }

  function fmtTime(iso) {
    if (!iso) return '';
    try { return new Date(iso).toLocaleString([], { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch { return String(iso).slice(0, 16); }
  }

  function openInstallModal() {
    const origin = location.origin;
    const snippet = `<script src="${origin}/capture.js"></script>`;
    window.wrklUI?.openModal({
      title: 'Capture Bugs from Any Page',
      subtitle: 'Use the Chrome Extension on any site (recommended) or drop the 1-line script into dev/staging.',
      bodyHtml: `
        <div style="display:flex;flex-direction:column;gap:14px">
          <div style="padding:12px 14px;border:1px solid var(--v2-line);border-radius:10px;background:var(--v2-sunken)">
            <div class="eyebrow" style="margin-bottom:6px">Option 1 · Chrome Extension (Works on Any URL, Bypasses CSP, Retina PNGs)</div>
            <ol class="v2-doc-ol" style="margin:0;font-size:13px">
              <li>Open <code>chrome://extensions</code> and enable <strong>Developer mode</strong>.</li>
              <li>Click <strong>Load unpacked</strong> and select the <code>wrkl-extension/</code> folder.</li>
              <li>Click the <strong>wrkl Capture</strong> icon, set Studio URL to <code class="v2-doc-code">${esc(origin)}</code>, and press <span class="v2-kbd">Alt+B</span> on any page to pin bugs.</li>
            </ol>
          </div>
          <div style="padding:12px 14px;border:1px solid var(--v2-line);border-radius:10px;background:var(--v2-sunken)">
            <div class="eyebrow" style="margin-bottom:6px">Option 2 · 1-Line Embeddable Script (Works on Mobile &amp; Dev Servers)</div>
            <pre class="v2-doc-pre" style="margin:6px 0 8px">${esc(snippet)}</pre>
            <button class="btn-secondary" id="cap-copy-snippet" type="button">Copy Script Tag</button>
          </div>
        </div>
      `,
      onMount: () => {
        document.getElementById('cap-copy-snippet')?.addEventListener('click', async () => {
          try { await navigator.clipboard.writeText(snippet); window.wrklUI?.toast('Copied script tag'); } catch {}
        });
      },
    });
  }

  function openSendBatchModal(openCount) {
    const projSel = document.getElementById('project-select');
    const pid = projSel && projSel.value && projSel.value !== 'all' ? projSel.value : null;
    window.wrklUI?.openDrawer({
      title: `Send ${openCount} Open Capture${openCount === 1 ? '' : 's'} to Lead`,
      subtitle: 'Bundles all open items into a strict numbered checklist (#1..#N) and wakes your Lead/CTO terminal via Push-on-Mail.',
      submitLabel: `Send Batch (${openCount})`,
      bodyHtml: `
        <label class="v2-field">Optional Cover Note<textarea name="note" rows="3" class="v2-textarea" placeholder="e.g. Please fix P0/P1 items first before pilot demo tomorrow."></textarea></label>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer">
          <input type="checkbox" name="createStory" value="1" />
          <span>Also create a Fast-Track Engineering Story (1 task per capture)</span>
        </label>
      `,
      onSubmit: async (fd) => {
        const res = await api('/api/captures/send-batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: pid,
            note: String(fd.get('note') || ''),
            createStory: fd.get('createStory') === '1',
          }),
        });
        renderCapturesView();
        return `Dispatched ${res.count} capture(s) (${res.batchId})`;
      },
    });
  }

  async function openCaptureDetailDrawer(captureId) {
    const res = await api(`/api/captures/${encodeURIComponent(captureId)}`).catch((e) => ({ error: e.message }));
    const c = res.capture;
    if (!c) { window.wrklUI?.toast(res.error || 'Could not load capture'); return; }

    let activeTab = 'overview';
    const netLogs = c.networkLogs || [];
    const conLogs = c.consoleLogs || [];
    const crumbs = c.breadcrumbs || [];
    const failedNet = netLogs.filter((n) => !n.ok || n.status >= 400 || n.status === 0);
    const errCon = conLogs.filter((l) => l.level === 'error' || l.level === 'unhandledrejection');

    function renderPane() {
      if (activeTab === 'network') {
        if (!netLogs.length) return '<div class="muted">No network calls captured in the ring buffer.</div>';
        return `
          <div class="v2-doc-table-wrap" style="margin:0">
            <table class="v2-doc-table">
              <thead><tr><th>Status</th><th>Method</th><th>Endpoint</th><th>Time</th></tr></thead>
              <tbody>
                ${netLogs.slice().reverse().map((n) => {
                  const bad = !n.ok || n.status >= 400 || n.status === 0;
                  return `<tr style="${bad ? 'background:var(--v2-bad-bg)' : ''}">
                    <td><span class="v2-status-pill ${bad ? 'is-bad' : 'is-good'}">${n.status || 'ERR'}</span></td>
                    <td class="mono">${esc(n.method)}</td>
                    <td class="mono" style="word-break:break-all;font-size:11.5px">${esc(n.url)}${n.responseSnippet ? `<div class="muted" style="margin-top:4px;white-space:pre-wrap">${esc(n.responseSnippet.slice(0, 320))}</div>` : ''}</td>
                    <td class="mono muted">${n.durationMs}ms</td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        `;
      }
      if (activeTab === 'console') {
        if (!conLogs.length) return '<div class="muted">No console errors or warnings captured.</div>';
        return conLogs.slice().reverse().map((l) => `
          <div style="padding:10px 12px;border:1px solid var(--v2-line);border-radius:8px;margin-bottom:8px;background:${l.level === 'error' || l.level === 'unhandledrejection' ? 'var(--v2-bad-bg)' : 'var(--v2-warn-bg)'}">
            <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:4px">
              <strong class="mono">${esc(l.level.toUpperCase())}</strong>
              <span class="mono muted">${esc(fmtTime(l.at))}</span>
            </div>
            <div class="mono" style="font-size:12px;white-space:pre-wrap;word-break:break-word">${esc(l.message)}</div>
            ${l.stack ? `<pre class="v2-doc-pre" style="margin:6px 0 0;font-size:11px">${esc(l.stack)}</pre>` : ''}
          </div>
        `).join('');
      }
      if (activeTab === 'trail') {
        if (!crumbs.length) return '<div class="muted">No click breadcrumbs recorded.</div>';
        return `
          <div class="v2-list" style="border:1px solid var(--v2-line);border-radius:10px;overflow:hidden">
            ${crumbs.map((b, i) => `
              <div class="v2-list-row" style="cursor:default">
                <span class="v2-list-id" style="min-width:34px">#${i + 1}</span>
                <div class="v2-list-main">
                  <div class="v2-list-title" style="font-size:12.5px">${esc(b.text || b.target || b.type)}</div>
                  <div class="v2-list-meta mono">${esc(b.target)}${b.url ? ` · ${esc(b.url)}` : ''}</div>
                </div>
                <span class="mono muted" style="font-size:11px">${esc(fmtTime(b.at))}</span>
              </div>
            `).join('')}
          </div>
        `;
      }
      if (activeTab === 'element') {
        const el = c.element;
        if (!el) return '<div class="muted">Flow-level capture (no single DOM element pinned).</div>';
        return `
          <div style="display:flex;flex-direction:column;gap:12px">
            ${el.reactComponent ? `<div><div class="eyebrow">React Component</div><div class="mono" style="font-size:13.5px;font-weight:600;margin-top:3px">&lt;${esc(el.reactComponent)}&gt;${el.sourceFile ? ` · <span class="muted">${esc(el.sourceFile)}${el.sourceLine ? `:${el.sourceLine}` : ''}</span>` : ''}</div></div>` : ''}
            ${(el.reactTree || []).length ? `<div><div class="eyebrow">Component Tree</div><div class="mono" style="font-size:12px;margin-top:3px;color:var(--v2-body)">${el.reactTree.map((x) => `&lt;${esc(x)}&gt;`).join(' → ')}</div></div>` : ''}
            <div><div class="eyebrow">CSS Selector</div><pre class="v2-doc-pre" style="margin:4px 0 0">${esc(el.selector)}</pre></div>
            ${el.computedStyles ? `<div><div class="eyebrow">Computed Styles</div><pre class="v2-doc-pre" style="margin:4px 0 0">${esc(JSON.stringify(el.computedStyles, null, 2))}</pre></div>` : ''}
            ${el.outerHtmlSnippet ? `<div><div class="eyebrow">HTML Snippet</div><pre class="v2-doc-pre" style="margin:4px 0 0">${esc(el.outerHtmlSnippet)}</pre></div>` : ''}
          </div>
        `;
      }
      // Overview tab
      return `
        <div style="display:flex;flex-direction:column;gap:14px">
          <div style="padding:13px 15px;border-radius:10px;border:1px solid var(--v2-line);background:var(--v2-sunken)">
            <div class="eyebrow" style="margin-bottom:5px">Reported Issue / Note</div>
            <div style="font-size:14px;color:var(--v2-ink);line-height:1.6;white-space:pre-wrap">${esc(c.note || c.title)}</div>
          </div>
          ${c.screenshotUrl ? `
            <div style="border:1px solid var(--v2-line);border-radius:10px;overflow:hidden;background:var(--v2-sunken)">
              <div style="padding:8px 12px;border-bottom:1px solid var(--v2-line);display:flex;justify-content:space-between;align-items:center">
                <strong style="font-size:12px">Annotated Screenshot</strong>
                <a class="btn-secondary" href="${esc(c.screenshotUrl)}" target="_blank" rel="noopener" style="padding:3px 9px;font-size:11.5px;text-decoration:none">Full Size ↗</a>
              </div>
              <div style="padding:10px;background:var(--v2-fill)">
                <img src="${esc(c.screenshotUrl)}" alt="Capture screenshot" style="width:100%;height:auto;border-radius:7px;border:1px solid var(--v2-line-strong);display:block" />
              </div>
            </div>
          ` : ''}
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px">
            <div class="v2-scqa-box"><span>URL</span><p class="mono" style="word-break:break-all;font-size:11.5px">${esc(c.url || c.pathname || '—')}</p></div>
            <div class="v2-scqa-box"><span>React / Target</span><p class="mono" style="font-size:11.5px">${esc(c.element?.reactComponent ? `<${c.element.reactComponent}>` : (c.element?.selector || 'Full Page'))}</p></div>
            <div class="v2-scqa-box"><span>Viewport</span><p class="mono" style="font-size:11.5px">${c.viewport ? `${c.viewport.width}×${c.viewport.height} @${c.viewport.dpr}x` : '—'}</p></div>
          </div>
          ${c.resolution ? `
            <div style="padding:12px 14px;border-radius:9px;background:var(--v2-good-bg);color:var(--v2-good);font-size:12.5px">
              <strong>Resolution:</strong> ${esc(c.resolution.notes || c.status)}${c.resolution.commitSha ? ` · Commit <code class="v2-doc-code">${esc(c.resolution.commitSha)}</code>` : ''}
            </div>
          ` : ''}
        </div>
      `;
    }

    const bodyHtml = `
      <div class="v2-tabs" style="margin-bottom:14px">
        <button class="v2-tab cap-dtab selected" data-tab="overview" type="button">Overview</button>
        <button class="v2-tab cap-dtab" data-tab="network" type="button">Network (${netLogs.length}${failedNet.length ? ` · ${failedNet.length} err` : ''})</button>
        <button class="v2-tab cap-dtab" data-tab="console" type="button">Console (${conLogs.length}${errCon.length ? ` · ${errCon.length} err` : ''})</button>
        <button class="v2-tab cap-dtab" data-tab="trail" type="button">Click Trail (${crumbs.length})</button>
        <button class="v2-tab cap-dtab" data-tab="element" type="button">Element &amp; React</button>
      </div>
      <div id="cap-detail-pane">${renderPane()}</div>
    `;

    const footerHtml = `
      ${c.status !== 'resolved' ? '<button class="btn-primary" id="cap-mark-resolved" type="button">Mark Resolved ✓</button>' : '<button class="btn-secondary" id="cap-mark-open" type="button">Reopen</button>'}
      ${c.status === 'open' ? '<button class="btn-secondary" id="cap-mark-prog" type="button">In Progress</button>' : ''}
      <button class="btn-secondary" id="cap-del-btn" type="button" style="margin-left:auto;color:var(--v2-bad) !important">Delete</button>
    `;

    window.wrklUI?.openDetailDrawer({
      eyebrow: `#${c.seq} · ${c.id} · ${c.severity.toUpperCase()}${c.batchId ? ` · ${c.batchId}` : ''}`,
      title: c.title,
      subtitle: `${fmtTime(c.createdAt)} · Status: ${c.status.replace(/_/g, ' ')}`,
      bodyHtml,
      footerHtml,
      wide: true,
      onMount: (bd, close) => {
        bd.querySelectorAll('.cap-dtab').forEach((b) => {
          b.onclick = () => {
            activeTab = b.dataset.tab;
            bd.querySelectorAll('.cap-dtab').forEach((x) => x.classList.toggle('selected', x === b));
            const p = document.getElementById('cap-detail-pane');
            if (p) p.innerHTML = renderPane();
          };
        });
        const patchStatus = async (status) => {
          await api(`/api/captures/${encodeURIComponent(c.id)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status }),
          });
          window.wrklUI?.toast(`${c.id} → ${status}`);
          close();
          renderCapturesView();
        };
        document.getElementById('cap-mark-resolved')?.addEventListener('click', () => patchStatus('resolved'));
        document.getElementById('cap-mark-open')?.addEventListener('click', () => patchStatus('open'));
        document.getElementById('cap-mark-prog')?.addEventListener('click', () => patchStatus('in_progress'));
        document.getElementById('cap-del-btn')?.addEventListener('click', () => {
          window.wrklUI?.openConfirm({
            title: `Delete capture ${c.id}?`,
            message: 'This permanently deletes the capture and its annotated screenshot.',
            confirmLabel: 'Delete',
            danger: true,
            onConfirm: async () => {
              await api(`/api/captures/${encodeURIComponent(c.id)}`, { method: 'DELETE' });
              close();
              renderCapturesView();
              window.wrklUI?.toast(`Deleted ${c.id}`);
            },
          });
        });
      },
    });
  }

  async function renderCapturesView() {
    const root = document.getElementById('captures-root');
    if (!root) return;
    const projSel = document.getElementById('project-select');
    const pid = projSel && projSel.value && projSel.value !== 'all' ? projSel.value : '';

    if (!root.querySelector('.v2-page-head')) {
      root.innerHTML = `
        <div class="v2-page-head">
          <div>
            <div class="eyebrow">Visual QA &amp; Captures</div>
            <h1>Captures &amp; Bug Ledger</h1>
            <p class="v2-lead">Atomic element pins, annotated screenshots, React components, console errors, and failed API traces synced two-way with MCP.</p>
          </div>
        </div>
        <div class="v2-section-card"><div style="padding:20px" class="muted">Loading captures…</div></div>
      `;
    }

    try {
      const data = await api(`/api/captures?limit=120${pid ? `&projectId=${encodeURIComponent(pid)}` : ''}`);
      const counts = data.counts || { total: 0, open: 0, in_progress: 0, resolved: 0 };
      const all = data.captures || [];
      const badge = document.getElementById('nav-badge-captures');
      if (badge) badge.textContent = String(counts.open || 0);

      const filtered = all.filter((c) => {
        if (statusFilter !== 'all' && c.status !== statusFilter) return false;
        if (sevFilter !== 'all' && c.severity !== sevFilter) return false;
        return true;
      });

      root.innerHTML = `
        <div class="v2-page-head">
          <div>
            <div class="eyebrow">Visual QA &amp; Captures</div>
            <h1>Captures &amp; Bug Ledger</h1>
            <p class="v2-lead">Pin elements or flows from any page with voice notes and full telemetry — every item stays tracked 1-to-1 until verified fixed.</p>
          </div>
          <div class="v2-head-actions">
            <button class="btn-secondary" id="cap-install-btn" type="button">Install Extension / Script</button>
            <button class="btn-secondary" id="cap-quick-add" type="button">+ Quick Capture</button>
            <button class="btn-primary" id="cap-send-batch" type="button" ${counts.open === 0 ? 'disabled' : ''}>Send Open Batch to Lead (${counts.open})</button>
          </div>
        </div>

        <div class="v2-overview">
          <div class="v2-stat"><p class="v2-stat-lbl">Open</p><div class="v2-stat-val">${String(counts.open).padStart(2, '0')}<span>pending</span></div><p class="v2-stat-sub">Ready to dispatch or fix</p></div>
          <div class="v2-stat"><p class="v2-stat-lbl">In Progress</p><div class="v2-stat-val">${String(counts.in_progress).padStart(2, '0')}<span>claimed</span></div><p class="v2-stat-sub">Actively being patched</p></div>
          <div class="v2-stat"><p class="v2-stat-lbl">Resolved</p><div class="v2-stat-val">${String(counts.resolved).padStart(2, '0')}<span>verified</span></div><p class="v2-stat-sub">Pins turn green in browser</p></div>
          <div class="v2-stat"><p class="v2-stat-lbl">Total Ledger</p><div class="v2-stat-val">${String(counts.total).padStart(2, '0')}<span>captures</span></div><p class="v2-stat-sub">Zero-loss numbered checklist</p></div>
        </div>

        <div class="v2-filter-strip">
          ${[['all', `All ${counts.total}`], ['open', `Open ${counts.open}`], ['in_progress', `In Progress ${counts.in_progress}`], ['resolved', `Resolved ${counts.resolved}`]].map(([k, lbl]) =>
            `<button class="v2-chip cap-st-chip ${statusFilter === k ? 'active' : ''}" data-st="${k}" type="button">${esc(lbl)}</button>`
          ).join('')}
          <span style="width:1px;background:var(--v2-line);margin:0 4px"></span>
          ${[['all', 'All Severities'], ['p0', 'P0 Blocker'], ['p1', 'P1 Bug'], ['p2', 'P2 Polish'], ['ux', 'UX']].map(([k, lbl]) =>
            `<button class="v2-chip cap-sev-chip ${sevFilter === k ? 'active' : ''}" data-sev="${k}" type="button">${esc(lbl)}</button>`
          ).join('')}
        </div>

        <div class="v2-section-card">
          <div class="v2-section-card-head">
            <h2>Captured Items (${filtered.length})</h2>
            <span class="muted" style="font-size:12px">Click any row to inspect screenshot, React component, console &amp; network trace</span>
          </div>
          <div class="v2-list">
            ${filtered.length ? filtered.map((c) => `
              <button class="v2-list-row cap-row" data-id="${esc(c.id)}" type="button">
                <span class="v2-list-id">#${c.seq} · ${esc(c.id)}</span>
                <div class="v2-list-main">
                  <div class="v2-list-title">${esc(c.title)}</div>
                  <div class="v2-list-meta">
                    ${c.reactComponent ? `<span class="mono">&lt;${esc(c.reactComponent)}&gt;</span> · ` : ''}
                    ${esc(c.pathname || c.url || 'page')}
                    ${c.failedNetworkCount ? ` · <span style="color:var(--v2-bad)">${c.failedNetworkCount} failed API</span>` : ''}
                    ${c.consoleErrorCount ? ` · <span style="color:var(--v2-bad)">${c.consoleErrorCount} console err</span>` : ''}
                    ${c.screenshotUrl ? ' · Screenshot' : ''}
                  </div>
                </div>
                <div class="v2-list-right">
                  <span class="v2-status-pill ${sevTone(c.severity)}">${esc(c.severity.toUpperCase())}</span>
                  <span class="v2-status-pill ${stTone(c.status)}"><i class="v2-dot"></i>${esc(c.status.replace(/_/g, ' '))}</span>
                  <span class="muted">→</span>
                </div>
              </button>
            `).join('') : '<div style="padding:26px" class="muted">No captures yet. Load the <code>wrkl-extension/</code> Chrome extension (click <strong>Install Extension / Script</strong> above) and press <span class="v2-kbd">Alt+B</span> on any page to drop your first bug pin.</div>'}
          </div>
        </div>
      `;

      document.getElementById('cap-install-btn')?.addEventListener('click', openInstallModal);
      document.getElementById('cap-send-batch')?.addEventListener('click', () => openSendBatchModal(counts.open));
      document.getElementById('cap-quick-add')?.addEventListener('click', () => {
        window.wrklUI?.openDrawer({
          title: 'Log Quick Capture',
          subtitle: 'Record a manual bug or UX note directly into the zero-loss capture ledger.',
          submitLabel: 'Save Capture',
          bodyHtml: `
            <label class="v2-field">What is broken or needs to change?<textarea name="note" required rows="3" class="v2-textarea"></textarea></label>
            <label class="v2-field">Page URL (optional)<input name="url" class="v2-input" placeholder="https://app.useworkloom.com/..." /></label>
            <label class="v2-field">Severity<select name="severity" class="v2-select"><option value="p0">P0 Blocker</option><option value="p1" selected>P1 Bug</option><option value="p2">P2 Polish</option><option value="ux">UX Improvement</option></select></label>
          `,
          onSubmit: async (fd) => {
            const r = await api('/api/captures', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ note: fd.get('note'), url: fd.get('url') || '', severity: fd.get('severity'), projectId: pid || null }),
            });
            renderCapturesView();
            return `Saved #${r.capture.seq} (${r.capture.id})`;
          },
        });
      });

      root.querySelectorAll('.cap-st-chip').forEach((b) => { b.onclick = () => { statusFilter = b.dataset.st; renderCapturesView(); }; });
      root.querySelectorAll('.cap-sev-chip').forEach((b) => { b.onclick = () => { sevFilter = b.dataset.sev; renderCapturesView(); }; });
      root.querySelectorAll('.cap-row').forEach((b) => { b.onclick = () => openCaptureDetailDrawer(b.dataset.id); });
    } catch (err) {
      root.innerHTML = `<div class="panel" style="padding:18px;color:var(--v2-bad)">Failed to load Captures: ${esc(err.message)}</div>`;
    }
  }

  window.renderCapturesView = renderCapturesView;
  window.openCaptureDetailDrawer = openCaptureDetailDrawer;
})();
