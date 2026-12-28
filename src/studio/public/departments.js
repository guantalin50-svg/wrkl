/* Product Planning View — Direction A · Linear Precision
 * - Light-First Surface Ladder (zero hardcoded dark-mode hex leaks)
 * - Zero window.prompt(): all actions use Apple × Linear Slide-Over Drawers & Modals (`window.wrklUI`)
 * - Clicking any spec/prototype opens a wide Slide-Over Reader Drawer with formatted Markdown, decision trail, citations & Desktop/Mobile iframe preview
 */
(() => {
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let activeFilter = 'all';
  let activeLane = 'full_prd_design';
  let cachedGlobalCount = 0;

  const KIND_LABELS = {
    all: 'All',
    competitor_dossier: 'Competitor Research',
    opportunity_tree: 'Opportunity Tree',
    prd: 'PRDs',
    design_pack: 'UI Prototypes',
    asset_manifest: 'Visual Assets',
    feasibility_report: 'Feasibility',
    product_qa_report: 'UX QA',
    release_docs: 'Release Docs',
  };

  async function api(url, opts) {
    const r = await fetch(url, opts);
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
    return data;
  }

  function statusPill(status) {
    const s = String(status || 'draft').toLowerCase();
    const tone = s === 'approved' ? 'is-good' : s === 'in_review' ? 'is-info' : s === 'changes_requested' ? 'is-bad' : 'is-neutral';
    return `<span class="v2-status-pill ${tone}"><i class="v2-dot"></i>${esc(s.replace(/_/g, ' '))}</span>`;
  }

  async function openArtifactDetailDrawer(artifactId) {
    const res = await api(`/api/artifacts/${encodeURIComponent(artifactId)}`).catch((e) => ({ error: e.message }));
    const a = res.artifact || res;
    if (!a || res.error) {
      window.wrklUI?.toast(res.error || 'Could not load artifact');
      return;
    }

    const previewUrl = a.htmlPreviewUrl || (a.hasHtmlPreview ? `/api/artifacts/${encodeURIComponent(a.id)}/preview` : null);
    const tt = a.thoughtTrail;
    const thoughtHtml = tt ? `
      <details open style="border:1px solid var(--v2-line);border-radius:10px;background:var(--v2-sunken);padding:12px 14px">
        <summary style="cursor:pointer;font-size:12.5px;font-weight:600;color:var(--v2-ink)">Decision &amp; Reasoning Trail${tt.model ? ` · <span class="mono muted">${esc(tt.model)}</span>` : ''}</summary>
        <div style="margin-top:10px;display:flex;flex-direction:column;gap:8px;font-size:12.5px;color:var(--v2-body)">
          ${tt.verdict ? `<div><strong>Verdict:</strong> <span class="v2-tag">${esc(String(tt.verdict).toUpperCase())}</span></div>` : ''}
          ${(tt.optionsConsidered || []).length ? `<div><strong>Options Considered:</strong><ul class="v2-doc-ul" style="margin:4px 0 0">${tt.optionsConsidered.map((o) => `<li>${esc(o)}</li>`).join('')}</ul></div>` : ''}
          ${(tt.rejectedReasons || []).length ? `<div><strong>Why Alternatives Were Rejected:</strong><ul class="v2-doc-ul" style="margin:4px 0 0">${tt.rejectedReasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></div>` : ''}
          ${tt.whyChosen ? `<div style="padding:8px 10px;border-radius:7px;background:var(--v2-good-bg);color:var(--v2-good)"><strong>Chosen Direction:</strong> ${esc(tt.whyChosen)}</div>` : ''}
        </div>
      </details>` : '';

    const previewHtml = previewUrl ? `
      <div style="border:1px solid var(--v2-line);border-radius:10px;overflow:hidden;background:var(--v2-sunken)">
        <div style="padding:9px 12px;border-bottom:1px solid var(--v2-line);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <strong style="font-size:12.5px">Interactive Prototype Preview</strong>
          <div style="display:flex;gap:6px">
            <button class="btn-secondary" id="drw-vp-desk" type="button" style="padding:3px 9px;font-size:11.5px">Desktop</button>
            <button class="btn-secondary" id="drw-vp-mob" type="button" style="padding:3px 9px;font-size:11.5px">Mobile (390px)</button>
            <a class="btn-secondary" href="${esc(previewUrl)}" target="_blank" rel="noopener" style="padding:3px 9px;font-size:11.5px;text-decoration:none">New Tab ↗</a>
          </div>
        </div>
        <div style="padding:12px;display:flex;justify-content:center;background:var(--v2-fill)">
          <iframe id="drw-ab-iframe" src="${esc(previewUrl)}" sandbox="allow-same-origin allow-scripts" style="width:100%;height:460px;border:1px solid var(--v2-line-strong);border-radius:8px;background:#fff"></iframe>
        </div>
      </div>` : '';

    const citesHtml = (a.citations || []).length ? `
      <div>
        <div class="eyebrow" style="margin-bottom:6px">Citations (${a.citations.length})</div>
        <div style="display:flex;flex-direction:column;gap:6px">
          ${a.citations.map((c) => `
            <div style="padding:8px 10px;border:1px solid var(--v2-line);border-radius:8px;background:var(--v2-sunken);font-size:12px">
              <strong>${esc(c.source || c.title || 'Source')}</strong>
              ${c.url ? `<div><a href="${esc(c.url)}" target="_blank" rel="noopener" class="v2-doc-link">${esc(c.url)}</a></div>` : ''}
              ${c.note ? `<div class="muted" style="margin-top:2px">${esc(c.note)}</div>` : ''}
            </div>`).join('')}
        </div>
      </div>` : '';

    const bodyMarkdown = a.body || a.summary || '';
    const renderedBody = typeof window.renderExecutiveDoc === 'function'
      ? window.renderExecutiveDoc(bodyMarkdown)
      : `<pre class="v2-doc-pre">${esc(bodyMarkdown)}</pre>`;

    const isRo = Boolean(window.WRKL_READ_ONLY);
    const docBtnHtml = `<button class="btn-secondary" id="drw-art-doc-ab" type="button">Docs &amp; PDF Artboard</button>`;
    const footerHtml = !isRo ? `
      ${docBtnHtml}
      ${a.status !== 'approved' ? '<button class="btn-primary" id="drw-art-approve" type="button">Approve</button>' : '<span class="v2-status-pill is-good"><i class="v2-dot"></i>Approved</span>'}
      <button class="btn-secondary" id="drw-art-revise" type="button">Request Changes</button>
    ` : `${docBtnHtml}${previewUrl ? `<a class="btn-primary" href="${esc(previewUrl)}" target="_blank" rel="noopener" style="text-decoration:none">Open Full Preview ↗</a>` : ''}`;

    window.wrklUI?.openDetailDrawer({
      eyebrow: `${KIND_LABELS[a.kind] || a.kind} · ${a.id} · v${a.version || 1}`,
      title: a.title,
      subtitle: `Status: ${String(a.status || 'draft').replace(/_/g, ' ')} · Lane: ${a.lane || 'standard'}`,
      bodyHtml: `${previewHtml}${thoughtHtml}${renderedBody}${citesHtml}`,
      footerHtml,
      wide: true,
      onMount: (_el, close) => {
        document.getElementById('drw-art-doc-ab')?.addEventListener('click', () => {
          close();
          window.wrklUI?.openDocArtboard({
            url: `/api/artifacts/${encodeURIComponent(a.id)}/doc`,
            title: `${a.id} · ${a.title}`,
          });
        });
        document.getElementById('drw-vp-desk')?.addEventListener('click', () => { const f = document.getElementById('drw-ab-iframe'); if (f) f.style.width = '100%'; });
        document.getElementById('drw-vp-mob')?.addEventListener('click', () => { const f = document.getElementById('drw-ab-iframe'); if (f) f.style.width = '390px'; });
        document.getElementById('drw-art-approve')?.addEventListener('click', async () => {
          await api(`/api/artifacts/${encodeURIComponent(a.id)}/approve`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ verdict: 'approve', actor: 'owner', notes: 'Approved in Product Planning' }),
          });
          window.wrklUI?.toast(`Approved ${a.id}`);
          close();
          renderDepartmentsView();
        });
        document.getElementById('drw-art-revise')?.addEventListener('click', () => {
          close();
          openReviseDrawer(a.id, a.title);
        });
      },
    });
  }

  function openReviseDrawer(artifactId, artifactTitle) {
    window.wrklUI?.openDrawer({
      title: `Request Changes · ${artifactId}`,
      subtitle: artifactTitle || '',
      submitLabel: 'Send Revision Notes',
      bodyHtml: '<label class="v2-field">Requested Changes<textarea name="notes" required rows="4" class="v2-textarea" placeholder="Describe what should be updated before approval…"></textarea></label>',
      onSubmit: async (fd) => {
        await api(`/api/artifacts/${encodeURIComponent(artifactId)}/approve`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ verdict: 'request_changes', actor: 'owner', notes: fd.get('notes') }),
        });
        renderDepartmentsView();
        return `Requested changes on ${artifactId}`;
      },
    });
  }

  async function renderDepartmentsView() {
    const root = document.getElementById('departments-root');
    if (!root) return;
    const projSel = document.getElementById('project-select');
    const pid = projSel && projSel.value && projSel.value !== 'all' ? projSel.value : '';

    // Instant 0ms header paint so the view never flashes blank
    if (!root.querySelector('.v2-page-head')) {
      root.innerHTML = `
        <div class="v2-page-head">
          <div>
            <div class="eyebrow">Product Planning</div>
            <h1>Specs, Research &amp; Prototypes</h1>
            <p class="v2-lead">Versioned competitor dossiers, PRDs, interactive UI artboards, feasibility checks, and UX QA reports.</p>
          </div>
        </div>
        <div class="v2-section-card"><div style="padding:20px" class="muted">Loading product artifacts…</div></div>
      `;
    }

    try {
      const listRes = await api(`/api/artifacts${pid ? `?projectId=${encodeURIComponent(pid)}` : ''}`);
      const statusRes = window.__wrklDeptStatus || {};
      const allArts = listRes.artifacts || [];
      if (!pid) cachedGlobalCount = allArts.length;
      let totalAcrossAll = pid ? cachedGlobalCount : allArts.length;
      if (pid && allArts.length === 0 && totalAcrossAll === 0) {
        const globalRes = await api('/api/artifacts').catch(() => ({ artifacts: [] }));
        totalAcrossAll = (globalRes.artifacts || []).length;
        cachedGlobalCount = totalAcrossAll;
      }
      const projLabel = projSel?.selectedOptions?.[0]?.textContent || pid;
      const badge = document.getElementById('nav-badge-specs');
      if (badge) badge.textContent = String(allArts.length);
      const arts = allArts.filter((a) => activeFilter === 'all' || a.kind === activeFilter);
      const bibleOk = Boolean(statusRes.contracts?.productBible);
      const designOk = Boolean(statusRes.contracts?.designSystem);
      const dp = statusRes.designProvider || {};
      if (!window.__wrklDeptStatus) {
        api('/api/departments/status').then((st) => {
          window.__wrklDeptStatus = st;
          const bEl = document.getElementById('dept-pill-bible');
          const dEl = document.getElementById('dept-pill-design');
          const sEl = document.getElementById('dept-pill-stitch');
          if (bEl && st.contracts?.productBible) bEl.className = 'v2-status-pill is-good';
          if (dEl && st.contracts?.designSystem) dEl.className = 'v2-status-pill is-good';
          if (sEl) {
            const p = st.designProvider?.activeProvider || 'artboards';
            const lbl = p === 'artboards'
              ? 'wrkl Artboards (React) ⚙'
              : (p === 'stitch' && st.designProvider?.stitch?.configured
                ? 'Google Stitch ⚙'
                : (p === 'figma' && st.designProvider?.figma?.configured ? 'Figma Connected ⚙' : 'Built-in Studio ⚙'));
            sEl.innerHTML = `<i class="v2-dot"></i>${lbl}`;
          }
        }).catch(() => {});
      }

      root.innerHTML = `
        <div class="v2-page-head">
          <div>
            <div class="eyebrow">Product Planning</div>
            <h1>Specs, Research &amp; Prototypes</h1>
            <p class="v2-lead">Versioned competitor dossiers, PRDs, interactive UI artboards, feasibility checks, and UX QA reports.</p>
          </div>
          <div class="v2-head-actions">
            <span id="dept-pill-bible" class="v2-status-pill ${bibleOk ? 'is-good' : 'is-neutral'}"><i class="v2-dot"></i>PRODUCT_BIBLE.md</span>
            <span id="dept-pill-design" class="v2-status-pill ${designOk ? 'is-good' : 'is-neutral'}"><i class="v2-dot"></i>DESIGN.md</span>
            <button id="dept-pill-stitch" type="button" class="v2-status-pill is-info" style="cursor:pointer;border:1px solid var(--v2-line)" title="Configure Design Provider (wrkl Artboards / Google Stitch / Figma)"><i class="v2-dot"></i>${(dp.activeProvider || 'artboards') === 'artboards' ? 'wrkl Artboards (React) ⚙' : (dp.activeProvider === 'stitch' && dp.stitch?.configured ? 'Google Stitch ⚙' : (dp.activeProvider === 'figma' && dp.figma?.configured ? 'Figma Connected ⚙' : 'Built-in Studio ⚙'))}</button>
          </div>
        </div>

        <div class="v2-write-only" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:16px">
          <button class="btn-primary" id="dept-btn-cpo-flow" type="button">+ Start Full Planning Flow</button>
          <button class="btn-secondary" id="dept-btn-research" type="button">+ Competitor Capture</button>
          <button class="btn-secondary" id="dept-btn-prd" type="button">+ New PRD</button>
          <button class="btn-secondary" id="dept-btn-stitch" type="button">+ UI Prototype</button>
          <button class="btn-secondary" id="dept-btn-qa" type="button">Run UX QA</button>
          <div class="v2-seg" style="margin-left:auto">
            <button class="v2-seg-btn ${activeLane === 'full_prd_design' ? 'active' : ''}" id="lane-full-btn" type="button">Full Flow</button>
            <button class="v2-seg-btn ${activeLane === 'fast_track' ? 'active' : ''}" id="lane-fast-btn" type="button">Fast-Track</button>
          </div>
        </div>

        <div class="v2-filter-strip">
          ${Object.keys(KIND_LABELS).map((k) => {
            const count = k === 'all' ? allArts.length : allArts.filter((a) => a.kind === k).length;
            return `<button class="v2-chip dept-filter-btn ${activeFilter === k ? 'active' : ''}" data-kind="${k}" type="button">${esc(KIND_LABELS[k])} <span class="mono" style="opacity:.75;margin-left:3px">${count}</span></button>`;
          }).join('')}
        </div>

        <div class="v2-section-card" style="background:transparent;border:0;box-shadow:none">
          <div class="v2-section-card-head" style="padding:0 0 12px;border:0;background:transparent">
            <h2 style="font-size:15px">${esc(KIND_LABELS[activeFilter] || 'Artboards & Specs')} (${arts.length})</h2>
            <span class="muted" style="font-size:12px">Click any card to inspect interactive Design Artboards or Docs &amp; PDF</span>
          </div>
          ${arts.length ? `
            <div class="v5-art-grid">
              ${arts.map((a) => `
                <div class="v5-art-card dept-art-row" data-id="${esc(a.id)}" role="button" tabindex="0">
                  <div class="v5-bento-top">
                    <span class="mono muted" style="font-size:11px">${esc(a.id)} · v${a.version || 1}</span>
                    ${statusPill(a.status)}
                  </div>
                  <div class="v5-bento-title">${esc(a.title)}</div>
                  <p class="v5-art-summary">${esc((a.summary || 'Interactive specification and visual design artifact.').slice(0, 140))}</p>
                  <div class="v5-art-foot">
                    <div style="display:flex;gap:5px;flex-wrap:wrap">
                      <span class="v5-pill ${a.kind === 'design_pack' ? 'is-accent' : ''}">${esc(KIND_LABELS[a.kind] || a.kind)}</span>
                      ${a.hasHtmlPreview ? '<span class="v5-pill is-good">Interactive Artboard</span>' : '<span class="v5-pill">Docs &amp; PDF</span>'}
                    </div>
                    <span class="mono" style="font-size:11.5px;color:var(--v2-accent);font-weight:600">Open →</span>
                  </div>
                </div>
              `).join('')}
            </div>
          ` : (pid && totalAcrossAll > 0
            ? `<div class="v2-section-card" style="padding:24px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
                <div class="muted">No artboards or specs scoped to <strong>${esc(projLabel)}</strong> yet — <strong>${totalAcrossAll}</strong> exist across all projects.</div>
                <button class="btn-primary" id="dept-show-all-projects" type="button">Show All Projects (${totalAcrossAll})</button>
              </div>`
            : '<div class="v2-section-card" style="padding:24px"><div class="muted">No items in this category yet.</div></div>')}
        </div>
      `;

      document.getElementById('dept-show-all-projects')?.addEventListener('click', () => {
        if (projSel) {
          projSel.value = 'all';
          projSel.dispatchEvent(new Event('change'));
        }
      });

      document.getElementById('lane-full-btn')?.addEventListener('click', () => { activeLane = 'full_prd_design'; renderDepartmentsView(); });
      document.getElementById('lane-fast-btn')?.addEventListener('click', () => { activeLane = 'fast_track'; renderDepartmentsView(); });

      root.querySelectorAll('.dept-filter-btn').forEach((b) => {
        b.addEventListener('click', () => { activeFilter = b.dataset.kind; renderDepartmentsView(); });
      });

      root.querySelectorAll('.dept-art-row').forEach((row) => {
        row.addEventListener('click', () => openArtifactDetailDrawer(row.dataset.id));
        row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openArtifactDetailDrawer(row.dataset.id); } });
      });

      document.getElementById('dept-pill-stitch')?.addEventListener('click', async () => {
        const st = await api('/api/design/status').catch(() => ({}));
        const projectsRes = st.stitch?.configured ? await api('/api/design/stitch/projects').catch(() => ({ projects: [] })) : { projects: [] };
        const projOpts = (projectsRes.projects || []).map((p) => `<option value="${esc(p.id)}" ${p.id === st.stitch?.projectId ? 'selected' : ''}>${esc(p.title)} (${esc(p.id)})</option>`).join('');
        window.wrklUI?.openDrawer({
          title: 'Design Provider (Open-Source BYOK)',
          subtitle: 'Choose Built-in Studio (zero keys), or connect your own Google Stitch or Figma account.',
          submitLabel: 'Save Provider',
          bodyHtml: `
            <label class="v2-field">Active Design Engine
              <select name="provider" id="dp-prov-sel" class="v2-select">
                <option value="artboards" ${(st.activeProvider || 'artboards') === 'artboards' ? 'selected' : ''}>wrkl Artboards · Live React + Tailwind + Lucide (Recommended)</option>
                <option value="stitch" ${st.activeProvider === 'stitch' ? 'selected' : ''}>Google Stitch MCP (BYOK Sync)</option>
                <option value="figma" ${st.activeProvider === 'figma' ? 'selected' : ''}>Figma (BYOK Access Token + File)</option>
                <option value="local-html" ${st.activeProvider === 'local-html' ? 'selected' : ''}>Built-in Static HTML (Offline Fallback)</option>
              </select>
            </label>
            <div style="padding:10px 12px;border:1px solid var(--v2-line);border-radius:9px;background:var(--v2-sunken);display:flex;flex-direction:column;gap:8px">
              <div class="eyebrow">Google Stitch ${st.stitch?.configured ? '· Connected ✓' : '· Not configured'}</div>
              ${st.stitch?.projectUrl ? `<a href="${esc(st.stitch.projectUrl)}" target="_blank" rel="noopener" style="font-size:12px;color:var(--v2-accent)">Open Active Stitch Project ↗</a>` : ''}
              <label class="v2-field" style="margin:0">Stitch API Key (optional override)<input name="stitchApiKey" type="password" class="v2-input" placeholder="${st.stitch?.configured ? '•••••••• (already configured)' : 'Paste Google Stitch X-Goog-Api-Key'}" /></label>
              ${projOpts ? `<label class="v2-field" style="margin:0">Stitch Project<select name="stitchProjectId" class="v2-select"><option value="">Auto-detect / Create</option>${projOpts}</select></label>` : `<label class="v2-field" style="margin:0">Stitch Project ID (optional)<input name="stitchProjectId" class="v2-input" value="${esc(st.stitch?.projectId || '')}" placeholder="Auto-created if blank" /></label>`}
            </div>
            <div style="padding:10px 12px;border:1px solid var(--v2-line);border-radius:9px;background:var(--v2-sunken);display:flex;flex-direction:column;gap:8px">
              <div class="eyebrow">Figma ${st.figma?.configured ? '· Connected ✓' : '· Optional BYOK'}</div>
              <label class="v2-field" style="margin:0">Figma Personal Access Token<input name="figmaToken" type="password" class="v2-input" placeholder="${st.figma?.configured ? '•••••••• (already configured)' : 'figd_...'}" /></label>
              <label class="v2-field" style="margin:0">Figma File Key<input name="figmaFileKey" class="v2-input" value="${esc(st.figma?.fileKey || '')}" placeholder="e.g. aBcDeFg12345" /></label>
            </div>
          `,
          onSubmit: async (fd) => {
            const payload = { provider: String(fd.get('provider') || 'stitch') };
            const sk = String(fd.get('stitchApiKey') || '').trim();
            const sp = String(fd.get('stitchProjectId') || '').trim();
            const ft = String(fd.get('figmaToken') || '').trim();
            const fk = String(fd.get('figmaFileKey') || '').trim();
            if (sk) payload.stitchApiKey = sk;
            if (sp) payload.stitchProjectId = sp;
            if (ft) payload.figmaToken = ft;
            if (fk) payload.figmaFileKey = fk;
            const out = await api('/api/design/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
            window.__wrklDeptStatus = null;
            renderDepartmentsView();
            return `Design Provider saved (${out.activeProvider})`;
          },
        });
      });

      document.getElementById('dept-btn-cpo-flow')?.addEventListener('click', () => window.wrklOpenDrawer?.('cpo-flow'));

      document.getElementById('dept-btn-research')?.addEventListener('click', () => {
        window.wrklUI?.openDrawer({
          title: 'Capture Competitor Research',
          subtitle: 'Fetches public competitor URLs and stores a grounded research dossier.',
          submitLabel: 'Capture Research',
          bodyHtml: `
            <label class="v2-field">Topic<input name="topic" required class="v2-input" placeholder="e.g. Onboarding & Import Flows" /></label>
            <label class="v2-field">Public URLs (comma-separated)<input name="urls" required class="v2-input" placeholder="https://linear.app, https://attio.com" /></label>
          `,
          onSubmit: async (fd) => {
            const r = await api('/api/research/capture', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ topic: fd.get('topic'), urls: fd.get('urls'), lane: activeLane, projectId: pid || undefined }),
            });
            renderDepartmentsView();
            return `Saved ${r.artifact.id}`;
          },
        });
      });

      document.getElementById('dept-btn-prd')?.addEventListener('click', () => {
        window.wrklUI?.openDrawer({
          title: 'Create Product Requirements Document (PRD)',
          subtitle: 'Creates a structured EARS PRD linked to the current project.',
          submitLabel: 'Create PRD',
          bodyHtml: `
            <label class="v2-field">PRD Title<input name="title" required class="v2-input" placeholder="e.g. Unified Import Wizard" /></label>
            <label class="v2-field">Customer Outcome (1–2 sentences)<textarea name="summary" required rows="3" class="v2-textarea"></textarea></label>
          `,
          onSubmit: async (fd) => {
            const title = fd.get('title');
            const summary = fd.get('summary');
            const r = await api('/api/artifacts', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                projectId: pid || undefined,
                kind: 'prd',
                title,
                lane: activeLane,
                summary,
                body: `# PRD: ${title}\n\n## Customer Outcome\n${summary}\n\n## EARS Acceptance Criteria\n- WHEN a user opens this flow, THE SYSTEM SHALL make the next step clear within 3 seconds.\n- IF a user submits twice, THE SYSTEM SHALL execute the operation once.\n`,
              }),
            });
            renderDepartmentsView();
            return `Created ${r.artifact.id}`;
          },
        });
      });

      document.getElementById('dept-btn-stitch')?.addEventListener('click', () => {
        window.wrklUI?.openDrawer({
          title: 'Generate Interactive UI Prototype',
          subtitle: 'Generates a DESIGN.md-grounded interactive HTML artboard.',
          submitLabel: 'Generate Prototype',
          bodyHtml: `
            <label class="v2-field">Screen / Prototype Title<input name="title" required class="v2-input" placeholder="e.g. Settings & Quotas Screen" /></label>
            <label class="v2-field">Layout &amp; Flow Brief<textarea name="prompt" required rows="4" class="v2-textarea" placeholder="Describe states, hierarchy, and interactions…"></textarea></label>
          `,
          onSubmit: async (fd) => {
            const r = await api('/api/design/artboard', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ projectId: pid || undefined, title: fd.get('title'), prompt: fd.get('prompt'), lane: activeLane }),
            });
            renderDepartmentsView();
            return `Created ${r.artifact.id}`;
          },
        });
      });

      document.getElementById('dept-btn-qa')?.addEventListener('click', () => {
        window.wrklUI?.openDrawer({
          title: 'Run Automated UX QA',
          subtitle: 'Evaluates Desktop + Mobile screenshots and drafts release notes.',
          submitLabel: 'Run UX QA',
          bodyHtml: '<label class="v2-field">Target URL<input name="targetUrl" required class="v2-input" placeholder="http://127.0.0.1:3100/log-in" /></label>',
          onSubmit: async (fd) => {
            const r = await api('/api/qa/evaluate', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ projectId: pid || undefined, targetUrl: fd.get('targetUrl'), generateReleaseDocs: true }),
            });
            renderDepartmentsView();
            return `UX QA ${r.score}/100 (${r.verdict})`;
          },
        });
      });
    } catch (err) {
      root.innerHTML = `<div class="panel" style="padding:18px;color:var(--v2-bad)">Failed to load Product Planning: ${esc(err.message)}</div>`;
    }
  }

  window.openArtifactDetailDrawer = openArtifactDetailDrawer;
  window.renderDepartmentsView = renderDepartmentsView;
})();
