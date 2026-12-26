/* Workspace Map & Connected Documents Explorer — Direction A · Linear Precision
 * - Pure Light/Dark CSS Token parity (zero dark-mode hardcoded hexes)
 * - Zero window.prompt(): uses window.wrklUI.openDrawer
 * - Plain, calm product-engineering terminology
 */
(() => {
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let selectedDept = 'all';
  let selectedRef = 'contract:product-bible';
  let searchQuery = '';
  let abViewport = 'desktop';

  function cleanAreaName(raw) {
    return String(raw || '')
      .replace(/^CPO\s*·\s*Dept\s*1\s*/i, '')
      .replace(/^CPO\s*·\s*Dept\s*2\s*/i, '')
      .replace(/^CTO\s*·\s*Dept\s*3\s*/i, '')
      .replace(/^CPO\s*·\s*Dept\s*4\s*/i, '')
      .replace(/Design & Stitch/i, 'Design & Prototypes')
      .replace(/Independent UX QA & Docs/i, 'UX QA & Release Docs')
      .replace(/Bibles & Founding Contracts/i, 'Founding Specs & Contracts')
      .replace(/CPO Skeptic Gate/i, 'Product Review Gate')
      .replace(/CTO Orchestrator/i, 'Engineering Lead')
      .replace(/CPO Org\s*·\s*/i, '');
  }

  function stateDot(st) {
    const map = { working: '#10B981', ready: '#3B82F6', watching: '#6366F1', quota_standby: '#F59E0B', off: '#9CA3AF' };
    const col = map[st] || '#9CA3AF';
    return `<span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${col};flex:0 0 auto" title="${esc(st)}"></span>`;
  }

  function findItemMeta(graph, ref) {
    for (const f of graph.folders || []) {
      const hit = (f.items || []).find((x) => x.ref === ref);
      if (hit) return { ...hit, folderLabel: f.label };
    }
    return null;
  }

  async function loadSelectedFile(graph) {
    const viewer = document.getElementById('org-file-viewer');
    const linksBox = document.getElementById('org-file-links');
    if (!viewer || !linksBox) return;

    viewer.innerHTML = '<div class="muted" style="padding:16px">Loading document…</div>';
    try {
      const res = await fetch(`/api/org/file?ref=${encodeURIComponent(selectedRef)}`).then((r) => r.json());
      if (!res.ok) throw new Error(res.error || 'Could not load document');

      const tt = res.thoughtTrail;
      const thoughtBlock = tt ? `
        <details open style="margin:12px 0;padding:12px 14px;border:1px solid var(--v2-line);border-radius:10px;background:var(--v2-sunken)">
          <summary style="cursor:pointer;font-size:12.5px;font-weight:600;color:var(--v2-ink)">
            Decision &amp; Reasoning Trail ${tt.model ? `· <span class="mono muted">${esc(tt.model)}</span>` : ''}
          </summary>
          <div style="margin-top:9px;display:flex;flex-direction:column;gap:7px;font-size:12.5px;color:var(--v2-body)">
            ${tt.verdict ? `<div><strong>Verdict:</strong> <span class="v2-tag">${esc(String(tt.verdict).toUpperCase())}</span></div>` : ''}
            ${(tt.searchQueries || []).length ? `<div><strong>Web Queries:</strong><ul class="v2-doc-ul" style="margin:4px 0 0">${tt.searchQueries.map((q) => `<li><code class="v2-doc-code">${esc(q)}</code></li>`).join('')}</ul></div>` : ''}
            ${(tt.optionsConsidered || []).length ? `<div><strong>Options Considered:</strong><ul class="v2-doc-ul" style="margin:4px 0 0">${tt.optionsConsidered.map((o) => `<li>${esc(o)}</li>`).join('')}</ul></div>` : ''}
            ${(tt.rejectedReasons || []).length ? `<div><strong>Alternatives Rejected:</strong><ul class="v2-doc-ul" style="margin:4px 0 0">${tt.rejectedReasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></div>` : ''}
            ${tt.whyChosen ? `<div style="padding:8px 10px;border-radius:7px;background:var(--v2-good-bg);color:var(--v2-good)"><strong>Chosen Direction:</strong> ${esc(tt.whyChosen)}</div>` : ''}
          </div>
        </details>` : '';

      const previewBlock = res.htmlPreviewUrl ? `
        <div style="margin:12px 0;border:1px solid var(--v2-line);border-radius:10px;overflow:hidden;background:var(--v2-sunken)">
          <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 12px;border-bottom:1px solid var(--v2-line);gap:8px;flex-wrap:wrap">
            <strong style="font-size:12px">Interactive Prototype Preview</strong>
            <div style="display:flex;gap:6px">
              <button class="btn-secondary" id="org-ab-desk" type="button" style="padding:3px 9px;font-size:11.5px">Desktop</button>
              <button class="btn-secondary" id="org-ab-mob" type="button" style="padding:3px 9px;font-size:11.5px">Mobile (390px)</button>
              <a class="btn-secondary" href="${esc(res.htmlPreviewUrl)}" target="_blank" rel="noopener" style="padding:3px 9px;font-size:11.5px;text-decoration:none">Open ↗</a>
            </div>
          </div>
          <div style="display:flex;justify-content:center;padding:10px;background:var(--v2-fill)">
            <iframe id="org-ab-iframe" src="${esc(res.htmlPreviewUrl)}" sandbox="allow-same-origin allow-scripts" style="width:${abViewport === 'mobile' ? '390px' : '100%'};height:420px;border:1px solid var(--v2-line-strong);border-radius:8px;background:#fff"></iframe>
          </div>
        </div>` : '';

      const mediaBlock = (res.media || []).length ? `
        <div style="margin:12px 0;display:flex;gap:10px;flex-wrap:wrap">
          ${res.media.map((m) => m.url ? `
            <div style="border:1px solid var(--v2-line);border-radius:8px;padding:8px;background:var(--v2-sunken);max-width:260px">
              <div style="font-size:11.5px;font-weight:550;color:var(--v2-ink);margin-bottom:4px">${esc(m.label || m.kind)}</div>
              <img src="${esc(m.url)}" alt="${esc(m.label || 'asset')}" style="max-width:100%;max-height:160px;border-radius:6px;background:#fff" />
            </div>` : `<div class="muted" style="font-size:11.5px">${esc(m.label || m.kind)}: <code class="v2-doc-code">${esc(m.path || '')}</code></div>`).join('')}
        </div>` : '';

      const actionBar = res.artifactId ? `
        <div class="v2-write-only" style="display:flex;gap:6px;flex-wrap:wrap">
          ${res.status !== 'approved' ? '<button class="btn-primary" id="org-act-approve" type="button" style="padding:5px 11px;font-size:12px">Approve</button>' : '<span class="v2-status-pill is-good"><i class="v2-dot"></i>Approved</span>'}
          <button class="btn-secondary" id="org-act-revise" type="button" style="padding:5px 11px;font-size:12px">Request Changes</button>
        </div>` : '';

      const contentHtml = typeof window.renderExecutiveDoc === 'function'
        ? window.renderExecutiveDoc(res.content || '')
        : `<pre class="v2-doc-pre">${esc(res.content || '')}</pre>`;

      viewer.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;padding-bottom:12px;border-bottom:1px solid var(--v2-line);margin-bottom:14px">
          <div style="min-width:0">
            <div class="eyebrow">${esc(res.kind)}${res.dept ? ` · ${esc(res.dept)}` : ''}</div>
            <h3 style="margin:3px 0 3px;font-size:16.5px;letter-spacing:-0.015em">${esc(res.title)}</h3>
            <div class="muted" style="font-size:12px">${esc(res.subtitle || '')}${res.path ? ` · <code class="v2-doc-code">${esc(res.path)}</code>` : ''}</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
            <button class="btn-secondary" id="org-open-doc-ab" type="button" style="padding:5px 11px;font-size:12px">Docs &amp; PDF Artboard</button>
            ${actionBar}
          </div>
        </div>
        ${thoughtBlock}
        ${previewBlock}
        ${mediaBlock}
        <div style="max-height:560px;overflow:auto;padding-right:6px">${contentHtml}</div>
      `;

      document.getElementById('org-open-doc-ab')?.addEventListener('click', () => {
        window.wrklUI?.openDocArtboard({
          title: res.title || res.path || 'Workspace Document',
          doc: {
            id: res.artifactId || res.path || 'WORKSPACE-DOC',
            title: res.title || res.path || 'Workspace Document',
            subtitle: res.subtitle || res.path || '',
            kind: 'knowledge',
            badge: String(res.kind || 'DOCUMENT').toUpperCase(),
            scope: 'GLOBAL',
            author: cleanAreaName(res.dept) || 'Workloom Workspace',
            markdown: res.content || '',
            citations: [
              ...(res.path ? [{ label: res.path, kind: 'file' }] : []),
              ...(res.citations || []).map((c) => ({ label: c.source || c.url, href: c.url || '' })),
            ],
          },
        });
      });

      document.getElementById('org-ab-desk')?.addEventListener('click', () => { abViewport = 'desktop'; const f = document.getElementById('org-ab-iframe'); if (f) f.style.width = '100%'; });
      document.getElementById('org-ab-mob')?.addEventListener('click', () => { abViewport = 'mobile'; const f = document.getElementById('org-ab-iframe'); if (f) f.style.width = '390px'; });

      document.getElementById('org-act-approve')?.addEventListener('click', async () => {
        await fetch(`/api/artifacts/${encodeURIComponent(res.artifactId)}/approve`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ verdict: 'approve', actor: 'owner', notes: 'Approved in Documents Explorer' }),
        });
        window.wrklUI?.toast(`Approved ${res.artifactId}`);
        renderOrgMapView();
      });

      document.getElementById('org-act-revise')?.addEventListener('click', () => {
        window.wrklUI?.openDrawer({
          title: `Request Changes · ${res.artifactId}`,
          subtitle: res.title,
          submitLabel: 'Send Revision Notes',
          bodyHtml: '<label class="v2-field">Changes Requested<textarea name="notes" required rows="4" class="v2-textarea"></textarea></label>',
          onSubmit: async (fd) => {
            await fetch(`/api/artifacts/${encodeURIComponent(res.artifactId)}/approve`, {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ verdict: 'request_changes', actor: 'owner', notes: fd.get('notes') }),
            });
            renderOrgMapView();
            return 'Revision notes recorded';
          },
        });
      });

      const deptNode = (graph.departments || []).find((d) => d.id === res.dept);
      const upstream = (graph.links || []).filter((l) => l.to === selectedRef);
      const downstream = (graph.links || []).filter((l) => l.from === selectedRef);

      const renderLinkBtn = (targetRef, rel) => {
        const meta = findItemMeta(graph, targetRef);
        return `<button class="v2-tree-btn org-jump-btn" data-ref="${esc(targetRef)}" type="button" style="flex-direction:column;align-items:flex-start;border-color:var(--v2-line);background:var(--v2-sunken);margin-bottom:6px;padding:7px 9px">
          <div class="mono" style="font-size:10px;color:var(--v2-accent-ink);text-transform:uppercase">${esc(rel.replace(/_/g, ' '))}</div>
          <div style="font-weight:600;width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(meta?.title || targetRef)}</div>
        </button>`;
      };

      linksBox.innerHTML = `
        <div style="margin-bottom:14px">
          <div class="eyebrow" style="margin-bottom:6px">Owning Area</div>
          <div style="padding:9px 11px;border-radius:8px;border:1px solid var(--v2-line);background:var(--v2-sunken)">
            <strong style="font-size:13px;color:var(--v2-ink)">${esc(cleanAreaName(deptNode?.name) || 'Workspace-Wide')}</strong>
            <div class="muted" style="font-size:11.5px;margin-top:2px">${esc(deptNode?.activeProvider || '')}</div>
          </div>
        </div>

        <div style="margin-bottom:14px">
          <div class="eyebrow" style="margin-bottom:6px">Upstream (${upstream.length})</div>
          ${upstream.length ? upstream.map((l) => renderLinkBtn(l.from, l.relation)).join('') : '<div class="muted" style="font-size:12px">Root specification or contract</div>'}
        </div>

        <div style="margin-bottom:14px">
          <div class="eyebrow" style="margin-bottom:6px">Downstream (${downstream.length})</div>
          ${downstream.length ? downstream.map((l) => renderLinkBtn(l.to, l.relation)).join('') : '<div class="muted" style="font-size:12px">No linked children yet</div>'}
        </div>

        ${(res.citations || []).length ? `
          <div>
            <div class="eyebrow" style="margin-bottom:6px">Citations (${res.citations.length})</div>
            ${res.citations.map((c) => `<div style="font-size:11.5px;margin-bottom:6px;padding:7px 9px;border-radius:7px;border:1px solid var(--v2-line);background:var(--v2-sunken)">
              <strong>${esc(c.source || 'Source')}</strong>
              ${c.url ? `<div><a href="${esc(c.url)}" target="_blank" rel="noopener" class="v2-doc-link" style="word-break:break-all">${esc(c.url)}</a></div>` : ''}
              ${c.note ? `<div class="muted">${esc(c.note)}</div>` : ''}
            </div>`).join('')}
          </div>` : ''}
      `;

      linksBox.querySelectorAll('.org-jump-btn').forEach((b) => {
        b.addEventListener('click', () => {
          selectedRef = b.dataset.ref;
          renderFileTree(graph);
          loadSelectedFile(graph);
        });
      });
    } catch (err) {
      viewer.innerHTML = `<div style="color:var(--v2-bad);padding:12px">${esc(err.message)}</div>`;
    }
  }

  function renderFileTree(graph) {
    const tree = document.getElementById('org-file-tree');
    if (!tree) return;
    const q = searchQuery.trim().toLowerCase();

    const foldersHtml = (graph.folders || []).map((f) => {
      const items = (f.items || []).filter((it) => {
        if (selectedDept !== 'all' && f.dept !== 'all' && it.dept !== selectedDept && f.dept !== selectedDept) return false;
        if (q && !`${it.title} ${it.subtitle || ''} ${it.id}`.toLowerCase().includes(q)) return false;
        return true;
      });
      if (q && items.length === 0) return '';
      return `
        <details open style="margin-bottom:10px">
          <summary style="cursor:pointer;font-size:12px;font-weight:600;color:var(--v2-ink);padding:4px 2px;user-select:none">
            ${esc(cleanAreaName(f.label))} <span class="muted mono" style="font-weight:400">(${items.length})</span>
          </summary>
          <div style="margin-top:4px;display:flex;flex-direction:column;gap:2px">
            ${items.length ? items.map((it) => {
              const active = it.ref === selectedRef;
              return `<button class="v2-tree-btn org-file-item ${active ? 'active' : ''}" data-ref="${esc(it.ref)}" type="button" style="flex-direction:column;align-items:flex-start;gap:1px">
                <div style="width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.title)}</div>
                ${it.subtitle ? `<div class="muted" style="font-size:10.5px;width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.subtitle)}</div>` : ''}
              </button>`;
            }).join('') : '<div class="muted" style="font-size:11.5px;padding:4px 8px">Empty</div>'}
          </div>
        </details>`;
    }).join('');

    tree.innerHTML = foldersHtml || '<div class="muted" style="font-size:12px;padding:8px">No matching documents.</div>';
    tree.querySelectorAll('.org-file-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedRef = btn.dataset.ref;
        renderFileTree(graph);
        loadSelectedFile(graph);
      });
    });
  }

  async function renderOrgMapView() {
    const root = document.getElementById('org-map-root') || document.getElementById('org-root');
    if (!root) return;
    if (!root.querySelector('.v2-doc-explorer')) {
      root.innerHTML = '<div class="v2-section-card"><div style="padding:20px" class="muted">Loading workspace map &amp; documents…</div></div>';
    }
    try {
      const graph = await fetch('/api/org/graph').then((r) => r.json());
      if (!graph.ok) throw new Error(graph.error || 'Failed to load workspace map');

      const depts = (graph.departments || []).filter((d) => d.id !== 'founder');

      const renderDeptCard = (d) => {
        const active = selectedDept === d.id;
        return `
          <div class="panel org-dept-card" data-dept="${esc(d.id)}" style="cursor:pointer;padding:15px;border-color:${active ? 'var(--v2-accent) !important' : 'var(--v2-line) !important'};background:${active ? 'var(--v2-soft) !important' : 'var(--v2-surface) !important'}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
              <strong style="font-size:13.5px;color:var(--v2-ink)">${esc(cleanAreaName(d.name))}</strong>
              <span class="v2-tag">${esc(cleanAreaName(d.badge))}</span>
            </div>
            <div class="muted" style="font-size:12px;line-height:1.45;margin-bottom:10px">${esc(d.mission)}</div>
            <div style="display:flex;flex-direction:column;gap:4px;margin-bottom:10px;max-height:130px;overflow:auto">
              ${(d.members || []).map((m) => `
                <div style="display:flex;align-items:center;gap:7px;font-size:11.5px;padding:4px 7px;border-radius:6px;background:var(--v2-sunken);border:1px solid var(--v2-line)">
                  ${stateDot(m.state)}
                  <div style="min-width:0;flex:1">
                    <div style="font-weight:550;color:var(--v2-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(cleanAreaName(m.name))}</div>
                    <div class="muted" style="font-size:10.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(m.role)}${m.detail ? ` · ${esc(m.detail)}` : ''}</div>
                  </div>
                </div>`).join('')}
            </div>
            <div style="display:flex;gap:5px;flex-wrap:wrap">
              ${(d.bibles || []).map((bRef) => {
                const m = findItemMeta(graph, bRef);
                return `<button class="btn-secondary org-quick-open" data-ref="${esc(bRef)}" type="button" style="padding:3px 8px;font-size:11px">${esc(m?.title || bRef)}</button>`;
              }).join('')}
            </div>
          </div>`;
      };

      root.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px">
          <div class="muted" style="font-size:12.5px">
            <strong>${graph.contractsCount}</strong> Contracts · <strong>${graph.totalArtifacts}</strong> Artifacts · <strong>${(graph.links || []).length}</strong> Lineage Links
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button class="btn-secondary" id="org-filter-all" type="button" style="${selectedDept === 'all' ? 'border-color:var(--v2-accent) !important;color:var(--v2-accent-ink) !important' : ''}">All Areas</button>
            <button class="btn-secondary" id="org-refresh-btn" type="button">Refresh</button>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px;margin-bottom:18px">
          ${depts.map((d) => renderDeptCard(d)).join('')}
        </div>

        <div class="v2-section-card">
          <div class="v2-section-card-head">
            <div>
              <h2>Connected Documents &amp; Lineage</h2>
              <p>Inspect founding specs, product artifacts, assets, and upstream/downstream links.</p>
            </div>
            <input id="org-search" type="search" class="v2-input" value="${esc(searchQuery)}" placeholder="Filter documents…" style="max-width:260px" />
          </div>
          <div class="v2-doc-explorer" style="padding:16px">
            <div id="org-file-tree" style="max-height:600px;overflow:auto;padding-right:8px;border-right:1px solid var(--v2-line)"></div>
            <div id="org-file-viewer" style="min-width:0"></div>
            <div id="org-file-links" style="border-left:1px solid var(--v2-line);padding-left:14px;max-height:600px;overflow:auto"></div>
          </div>
        </div>
      `;

      document.getElementById('org-filter-all')?.addEventListener('click', () => { selectedDept = 'all'; renderOrgMapView(); });
      document.getElementById('org-refresh-btn')?.addEventListener('click', () => renderOrgMapView());
      document.getElementById('org-search')?.addEventListener('input', (e) => { searchQuery = e.target.value; renderFileTree(graph); });

      root.querySelectorAll('.org-dept-card').forEach((card) => {
        card.addEventListener('click', (e) => {
          if (e.target.closest('.org-quick-open')) return;
          const d = card.dataset.dept;
          selectedDept = selectedDept === d ? 'all' : d;
          renderOrgMapView();
        });
      });

      root.querySelectorAll('.org-quick-open').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          selectedRef = btn.dataset.ref;
          renderFileTree(graph);
          loadSelectedFile(graph);
        });
      });

      renderFileTree(graph);
      loadSelectedFile(graph);
    } catch (err) {
      root.innerHTML = `<div class="panel" style="padding:16px;color:var(--v2-bad)">Failed to load Workspace Map: ${esc(err.message)}</div>`;
    }
  }

  window.renderOrgMapView = renderOrgMapView;
})();
