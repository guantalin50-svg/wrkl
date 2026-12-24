/* Product & Design Studio View — Artifacts, Founding Contracts, Google Stitch Artboards & Loop B UX QA */
(() => {
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let activeFilter = 'all';
  let activeLane = 'full_prd_design';
  let previewViewport = 'desktop';

  async function api(url, opts) {
    const r = await fetch(url, opts);
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
    return data;
  }

  function statusPill(status) {
    const map = {
      approved: 'background:#0a795026;color:#4ade80;border:1px solid #0a795066',
      in_review: 'background:#4450be26;color:#93c5fd;border:1px solid #4450be66',
      changes_requested: 'background:#bf393226;color:#fca5a5;border:1px solid #bf393266',
      draft: 'background:#ffffff12;color:#cbd5e1;border:1px solid #ffffff22',
    };
    return `<span style="padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;${map[status] || map.draft}">${esc(status)}</span>`;
  }

  async function renderDepartmentsView() {
    const root = document.getElementById('departments-root');
    if (!root) return;
    const projSel = document.getElementById('project-select');
    const pid = projSel && projSel.value && projSel.value !== 'all' ? projSel.value : '';

    try {
      const [statusRes, listRes] = await Promise.all([
        api('/api/departments/status'),
        api(`/api/artifacts${pid ? `?projectId=${encodeURIComponent(pid)}` : ''}`),
      ]);
      const arts = (listRes.artifacts || []).filter((a) => activeFilter === 'all' || a.kind === activeFilter);
      const bibleOk = Boolean(statusRes.contracts?.productBible);
      const designOk = Boolean(statusRes.contracts?.designSystem);
      const dp = statusRes.designProvider || {};
      const lp = statusRes.liveProvider || {};
      const liveDefault = lp.providers?.[lp.defaultProvider] || {};

      root.innerHTML = `
        <div class="panel" style="margin-bottom:16px">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">
            <div>
              <span class="eyebrow">Multi-Department Product Org (80/20 wrkl Core)</span>
              <h2 style="margin:4px 0 6px">Product, Design &amp; UX QA Studio</h2>
              <div class="muted" style="font-size:12px">
                Contracts: <strong>PRODUCT_BIBLE.md</strong> ${bibleOk ? '✓' : '○'} · <strong>DESIGN.md</strong> ${designOk ? '✓' : '○'}
                &nbsp;|&nbsp; Design: <strong>${esc(dp.activeProvider || 'stitch')}</strong> (${dp.stitch?.configured ? 'Stitch API live' : 'DESIGN.md HTML preview ready'})
                &nbsp;|&nbsp; Live Room: <strong>${esc(liveDefault.label || lp.defaultProvider || 'openai-realtime')}</strong>
              </div>
            </div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <span class="muted" style="font-size:12px">Routing Lane (Owner Choice):</span>
              <button class="btn-secondary" id="lane-full-btn" style="${activeLane === 'full_prd_design' ? 'border-color:#5866D6;color:#93c5fd' : ''}" type="button">Full PRD + Design Flow</button>
              <button class="btn-secondary" id="lane-fast-btn" style="${activeLane === 'fast_track' ? 'border-color:#0A7950;color:#4ade80' : ''}" type="button">Fast-Track Mode</button>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">
            <button class="btn-primary" id="dept-btn-cpo-flow" type="button" style="background:#6366f1">🚀 Start CPO Full Flow (Research → PRD → Design → CTO Feasibility)</button>
            <button class="btn-secondary" id="dept-btn-research" type="button">+ Competitor Capture</button>
            <button class="btn-primary" id="dept-btn-prd" type="button">+ New PRD</button>
            <button class="btn-primary" id="dept-btn-stitch" type="button">+ Google Stitch Artboard</button>
            <button class="btn-secondary" id="dept-btn-qa" type="button">Run Loop B Video UX QA</button>
          </div>
          <div id="dept-action-status" class="muted" style="font-size:12px;margin-top:8px"></div>
        </div>

        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px">
          ${['all', 'competitor_dossier', 'opportunity_tree', 'prd', 'design_pack', 'asset_manifest', 'feasibility_report', 'product_qa_report', 'release_docs'].map((k) =>
            `<button class="btn-secondary dept-filter-btn" data-kind="${k}" style="${activeFilter === k ? 'border-color:#5866D6;color:#fff' : ''}" type="button">${k === 'all' ? `All (${(listRes.artifacts || []).length})` : k.replace(/_/g, ' ')}</button>`
          ).join('')}
        </div>

        <div id="dept-artboard-modal" style="display:none;margin-bottom:16px" class="panel"></div>

        <div class="card-grid">
          ${arts.length ? arts.map((a) => `
            <div class="mini-card" style="display:flex;flex-direction:column;gap:8px">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                <span style="font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#93c5fd">${esc(a.kind.replace(/_/g, ' '))} · ${esc(a.id)}</span>
                ${statusPill(a.status)}
              </div>
              <strong style="font-size:14px">${esc(a.title)}</strong>
              <div class="muted" style="font-size:12px;line-height:1.4">${esc(a.summary || '(No summary)')}</div>
              <div class="muted" style="font-size:11px">
                v${a.version} · lane: <code>${esc(a.lane)}</code> · citations: ${a.citationsCount} · media: ${a.mediaCount}
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:auto">
                ${a.hasHtmlPreview ? `<button class="btn-secondary dept-preview-btn" data-id="${esc(a.id)}" data-url="${esc(a.htmlPreviewUrl)}" type="button" style="padding:4px 9px;font-size:12px">Preview Artboard</button>` : ''}
                ${a.status !== 'approved' ? `<button class="btn-primary dept-approve-btn" data-id="${esc(a.id)}" type="button" style="padding:4px 9px;font-size:12px">Approve</button>` : ''}
                <button class="btn-secondary dept-revise-btn" data-id="${esc(a.id)}" type="button" style="padding:4px 9px;font-size:12px">Request Changes</button>
              </div>
            </div>
          `).join('') : '<div class="muted" style="padding:18px">No artifacts in this filter yet. Use the buttons above, a <code>/wrkl-product</code> / <code>/wrkl-design</code> skill, or the Live Room to create your first Dossier, PRD, or Stitch Artboard.</div>'}
        </div>
      `;

      const setMsg = (m) => { const el = document.getElementById('dept-action-status'); if (el) el.textContent = m; };

      document.getElementById('lane-full-btn')?.addEventListener('click', () => { activeLane = 'full_prd_design'; renderDepartmentsView(); });
      document.getElementById('lane-fast-btn')?.addEventListener('click', () => { activeLane = 'fast_track'; renderDepartmentsView(); });

      root.querySelectorAll('.dept-filter-btn').forEach((b) => {
        b.addEventListener('click', () => { activeFilter = b.dataset.kind; renderDepartmentsView(); });
      });

      document.getElementById('dept-btn-cpo-flow')?.addEventListener('click', async () => {
        const goal = window.prompt('What initiative should the CPO run Full Flow for?');
        if (!goal) return;
        const designBar = window.prompt('Design / quality bar (optional, e.g. Stripe + Apple + Google AI Studio):') || '';
        setMsg('Launched autonomous CPO Full Flow (Dept 1A Searlo Research → Dept 1B CPO PRD → Dept 2 Design → Dept 3 CTO Feasibility)…');
        try {
          const r = await api('/api/cpo/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId: pid || undefined, goal, designBar }) });
          setMsg(`CPO Run ${r.run.id} started! Refresh in ~60s to read the full Thought Process, Artboards & CTO Feasibility Report.`);
        } catch (e) { setMsg(`Error: ${e.message}`); }
      });

      document.getElementById('dept-btn-research')?.addEventListener('click', async () => {
        const topic = window.prompt('Research topic (e.g. CRM Import Flows):');
        if (!topic) return;
        const urls = window.prompt('Public competitor URLs (comma-separated, e.g. https://linear.app, https://attio.com):');
        if (!urls) return;
        setMsg('Capturing live competitor pages…');
        try {
          const r = await api('/api/research/capture', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ topic, urls, lane: activeLane, projectId: pid || undefined }) });
          setMsg(`Saved ${r.artifact.id} (${r.capture.citations.length} live citations).`);
          renderDepartmentsView();
        } catch (e) { setMsg(`Error: ${e.message}`); }
      });

      document.getElementById('dept-btn-prd')?.addEventListener('click', async () => {
        const title = window.prompt('PRD Title:');
        if (!title) return;
        const summary = window.prompt('Problem & Customer Outcome (1-2 sentences):') || '';
        setMsg('Creating PRD artifact…');
        try {
          const r = await api('/api/artifacts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              projectId: pid || undefined,
              kind: 'prd',
              title,
              lane: activeLane,
              summary,
              body: `# PRD: ${title}\n\n## Customer Outcome & Psychology\n${summary}\n\n## EARS Acceptance Criteria\n- WHEN a non-technical user opens this flow, THE SYSTEM SHALL make the next step obvious within 3 seconds.\n- IF a user double-clicks submit, THE SYSTEM SHALL execute the action once.\n\n## Scope Cuts (CPO Skeptic Pass)\n- (Fill in via /wrkl-product skill or Live Room)\n`,
            }),
          });
          setMsg(`Created ${r.artifact.id}.`);
          renderDepartmentsView();
        } catch (e) { setMsg(`Error: ${e.message}`); }
      });

      document.getElementById('dept-btn-stitch')?.addEventListener('click', async () => {
        const title = window.prompt('Screen / Artboard Title:');
        if (!title) return;
        const prompt = window.prompt('Describe the UI layout, states, and customer flow:') || '';
        setMsg('Generating DESIGN.md-bound artboard (Google Stitch MCP)…');
        try {
          const r = await api('/api/design/artboard', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ projectId: pid || undefined, title, prompt, lane: activeLane }),
          });
          setMsg(`Created ${r.artifact.id} via ${r.generation.provider}.`);
          renderDepartmentsView();
        } catch (e) { setMsg(`Error: ${e.message}`); }
      });

      document.getElementById('dept-btn-qa')?.addEventListener('click', async () => {
        const targetUrl = window.prompt('Target URL to evaluate with Loop B Playwright Video UX QA (e.g. http://127.0.0.1:3100/log-in):');
        if (!targetUrl) return;
        setMsg('Running Loop B Playwright Desktop + Mobile UX QA & Release Docs…');
        try {
          const r = await api('/api/qa/evaluate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ projectId: pid || undefined, targetUrl, generateReleaseDocs: true }),
          });
          setMsg(`Loop B QA complete: ${r.score}/100 (${r.verdict.toUpperCase()}) · ${r.findings.length} finding(s).`);
          renderDepartmentsView();
        } catch (e) { setMsg(`Error: ${e.message}`); }
      });

      root.querySelectorAll('.dept-preview-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const modal = document.getElementById('dept-artboard-modal');
          if (!modal) return;
          const url = btn.dataset.url;
          const w = previewViewport === 'mobile' ? '390px' : '100%';
          modal.style.display = 'block';
          modal.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px;flex-wrap:wrap">
              <strong>Interactive Artboard Preview · ${esc(btn.dataset.id)}</strong>
              <div style="display:flex;gap:6px">
                <button class="btn-secondary" id="ab-vp-desk" type="button" style="padding:3px 9px;font-size:12px">Desktop</button>
                <button class="btn-secondary" id="ab-vp-mob" type="button" style="padding:3px 9px;font-size:12px">Mobile (390px)</button>
                <button class="btn-secondary" id="ab-vp-close" type="button" style="padding:3px 9px;font-size:12px">Close</button>
              </div>
            </div>
            <div style="display:flex;justify-content:center;background:#0b0d12;padding:12px;border-radius:10px">
              <iframe id="ab-iframe" src="${esc(url)}" sandbox="allow-same-origin allow-scripts" style="width:${w};height:520px;border:1px solid #ffffff22;border-radius:8px;background:#fff"></iframe>
            </div>
          `;
          document.getElementById('ab-vp-desk')?.addEventListener('click', () => { previewViewport = 'desktop'; const f = document.getElementById('ab-iframe'); if (f) f.style.width = '100%'; });
          document.getElementById('ab-vp-mob')?.addEventListener('click', () => { previewViewport = 'mobile'; const f = document.getElementById('ab-iframe'); if (f) f.style.width = '390px'; });
          document.getElementById('ab-vp-close')?.addEventListener('click', () => { modal.style.display = 'none'; });
        });
      });

      root.querySelectorAll('.dept-approve-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const notes = window.prompt('Approval note (optional):') ?? '';
          await api(`/api/artifacts/${encodeURIComponent(btn.dataset.id)}/approve`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ verdict: 'approve', actor: 'owner', notes }),
          });
          renderDepartmentsView();
        });
      });

      root.querySelectorAll('.dept-revise-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const notes = window.prompt('What changes do you want?');
          if (!notes) return;
          await api(`/api/artifacts/${encodeURIComponent(btn.dataset.id)}/approve`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ verdict: 'request_changes', actor: 'owner', notes }),
          });
          renderDepartmentsView();
        });
      });
    } catch (err) {
      root.innerHTML = `<div class="panel"><strong style="color:#fca5a5">Failed to load Product &amp; Design view:</strong> ${esc(err.message)}</div>`;
    }
  }

  window.renderDepartmentsView = renderDepartmentsView;
  document.addEventListener('click', (e) => {
    const tab = e.target.closest?.('[data-view="departments"]');
    if (tab) setTimeout(renderDepartmentsView, 40);
  });
})();
