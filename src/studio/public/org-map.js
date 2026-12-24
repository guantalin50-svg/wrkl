/* Org Chart & Knowledge File System Explorer (Bibles, PRDs, Artboards, Assets, Stories, Skills & Lineage Links) */
(() => {
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let cachedGraph = null;
  let selectedDept = 'all';
  let selectedRef = 'contract:product-bible';
  let searchQuery = '';
  let abViewport = 'desktop';

  function stateDot(st) {
    const map = {
      working: '#4ade80',
      ready: '#38bdf8',
      watching: '#a78bfa',
      quota_standby: '#fbbf24',
      off: '#64748b',
    };
    const col = map[st] || '#94a3b8';
    return `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${col};flex:0 0 auto" title="${esc(st)}"></span>`;
  }

  function renderSimpleMarkdown(md) {
    const lines = String(md || '').split('\n');
    const out = [];
    let inList = false;
    const closeList = () => { if (inList) { out.push('</ul>'); inList = false; } };
    const inline = (t) => esc(t)
      .replace(/`([^`]+)`/g, '<code style="background:#ffffff14;padding:1px 5px;border-radius:4px;font-size:12px">$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

    for (const raw of lines) {
      const line = raw.trimEnd();
      if (/^###\s+/.test(line)) { closeList(); out.push(`<h4 style="margin:14px 0 6px;font-size:14px;color:#e2e8f0">${inline(line.replace(/^###\s+/, ''))}</h4>`); }
      else if (/^##\s+/.test(line)) { closeList(); out.push(`<h3 style="margin:16px 0 8px;font-size:15px;color:#93c5fd;border-bottom:1px solid #ffffff14;padding-bottom:4px">${inline(line.replace(/^##\s+/, ''))}</h3>`); }
      else if (/^#\s+/.test(line)) { closeList(); out.push(`<h2 style="margin:4px 0 10px;font-size:18px;color:#f8fafc">${inline(line.replace(/^#\s+/, ''))}</h2>`); }
      else if (/^>\s?/.test(line)) { closeList(); out.push(`<blockquote style="margin:8px 0;padding:8px 12px;border-left:3px solid #6366f1;background:#6366f114;font-size:12px;color:#cbd5e1">${inline(line.replace(/^>\s?/, ''))}</blockquote>`); }
      else if (/^[-*]\s+/.test(line)) {
        if (!inList) { out.push('<ul style="margin:6px 0 10px 18px;padding:0;font-size:13px;line-height:1.55">'); inList = true; }
        out.push(`<li style="margin-bottom:4px">${inline(line.replace(/^[-*]\s+/, ''))}</li>`);
      } else if (line.trim() === '') {
        closeList();
      } else {
        closeList();
        out.push(`<p style="margin:6px 0;font-size:13px;line-height:1.55;color:#cbd5e1">${inline(line)}</p>`);
      }
    }
    closeList();
    return out.join('');
  }

  function findItemMeta(graph, ref) {
    for (const f of graph.folders || []) {
      const hit = (f.items || []).find((x) => x.ref === ref);
      if (hit) return { ...hit, folderLabel: f.label, folderIcon: f.icon };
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
      if (!res.ok) throw new Error(res.error || 'Could not load file');

      const tt = res.thoughtTrail;
      const thoughtBlock = tt ? `
        <details open style="margin:12px 0;padding:12px 14px;border:1px solid #6366f155;border-radius:10px;background:#6366f112">
          <summary style="cursor:pointer;font-size:12px;font-weight:700;color:#a5b4fc;letter-spacing:.03em">
            🧠 Thought Process &amp; Decision Trail · ${esc(tt.agent || res.kind)} ${tt.model ? `(${esc(tt.model)})` : ''}
          </summary>
          <div style="margin-top:10px;display:flex;flex-direction:column;gap:8px;font-size:12px;color:#e2e8f0">
            ${tt.verdict ? `<div><strong>Verdict:</strong> <code style="color:#4ade80">${esc(String(tt.verdict).toUpperCase())}</code></div>` : ''}
            ${(tt.searchQueries || []).length ? `<div><strong>Live Web Queries Executed:</strong><ul style="margin:4px 0 0 18px">${tt.searchQueries.map((q) => `<li><code>${esc(q)}</code></li>`).join('')}</ul></div>` : ''}
            ${(tt.optionsConsidered || []).length ? `<div><strong>Options Considered:</strong><ul style="margin:4px 0 0 18px">${tt.optionsConsidered.map((o) => `<li>${esc(o)}</li>`).join('')}</ul></div>` : ''}
            ${(tt.rejectedReasons || []).length ? `<div><strong>Why Alternatives Were Rejected:</strong><ul style="margin:4px 0 0 18px;color:#fca5a5">${tt.rejectedReasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></div>` : ''}
            ${tt.skepticNotes ? `<div><strong>Adversarial Skeptic Pushback:</strong> <span style="color:#fde68a">${esc(tt.skepticNotes)}</span></div>` : ''}
            ${(tt.recommendedAdjustments || []).length ? `<div><strong>CTO Feasibility Adjustments:</strong><ul style="margin:4px 0 0 18px;color:#93c5fd">${tt.recommendedAdjustments.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></div>` : ''}
            ${tt.whyChosen ? `<div style="padding:8px 10px;border-radius:7px;background:#0a795022;border:1px solid #0a795055"><strong>Why This Final Direction Won:</strong> ${esc(tt.whyChosen)}</div>` : ''}
          </div>
        </details>` : '';

      const previewBlock = res.htmlPreviewUrl ? `
        <div style="margin:12px 0;padding:10px;border:1px solid #ffffff1a;border-radius:10px;background:#0b0d12">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px;flex-wrap:wrap">
            <strong style="font-size:12px;color:#93c5fd">Interactive Artboard Preview</strong>
            <div style="display:flex;gap:6px">
              <button class="btn-secondary" id="org-ab-desk" type="button" style="padding:2px 8px;font-size:11px">Desktop</button>
              <button class="btn-secondary" id="org-ab-mob" type="button" style="padding:2px 8px;font-size:11px">Mobile (390px)</button>
            </div>
          </div>
          <div style="display:flex;justify-content:center">
            <iframe id="org-ab-iframe" src="${esc(res.htmlPreviewUrl)}" sandbox="allow-same-origin allow-scripts" style="width:${abViewport === 'mobile' ? '390px' : '100%'};height:420px;border:1px solid #ffffff22;border-radius:8px;background:#fff"></iframe>
          </div>
        </div>` : '';

      const mediaBlock = (res.media || []).length ? `
        <div style="margin:12px 0;display:flex;gap:10px;flex-wrap:wrap">
          ${res.media.map((m) => m.url ? `
            <div style="border:1px solid #ffffff1a;border-radius:8px;padding:8px;background:#0b0d12;max-width:260px">
              <div style="font-size:11px;color:#93c5fd;margin-bottom:4px">${esc(m.label || m.kind)}</div>
              <img src="${esc(m.url)}" alt="${esc(m.label || 'asset')}" style="max-width:100%;max-height:160px;border-radius:6px;background:#fff" />
            </div>` : `<div class="muted" style="font-size:11px">📎 ${esc(m.label || m.kind)}: <code>${esc(m.path || '')}</code></div>`).join('')}
        </div>` : '';

      const actionBar = res.artifactId ? `
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          ${res.status !== 'approved' ? `<button class="btn-primary" id="org-act-approve" type="button" style="padding:4px 10px;font-size:12px">Approve</button>` : '<span style="font-size:12px;color:#4ade80;font-weight:600">✓ Approved</span>'}
          <button class="btn-secondary" id="org-act-revise" type="button" style="padding:4px 10px;font-size:12px">Request Changes</button>
          <button class="btn-secondary" id="org-act-live" type="button" style="padding:4px 10px;font-size:12px">Discuss in Live Room</button>
        </div>` : '';

      viewer.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;padding-bottom:10px;border-bottom:1px solid #ffffff14;margin-bottom:12px">
          <div>
            <span style="font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#93c5fd">${esc(res.kind)} · dept:${esc(res.dept || 'all')}</span>
            <h3 style="margin:3px 0 2px;font-size:16px">${esc(res.title)}</h3>
            <div class="muted" style="font-size:12px">${esc(res.subtitle || '')}${res.path ? ` · <code>${esc(res.path)}</code>` : ''}</div>
          </div>
          ${actionBar}
        </div>
        ${thoughtBlock}
        ${previewBlock}
        ${mediaBlock}
        <div style="max-height:520px;overflow:auto;padding-right:6px">${renderSimpleMarkdown(res.content)}</div>
      `;

      document.getElementById('org-ab-desk')?.addEventListener('click', () => { abViewport = 'desktop'; const f = document.getElementById('org-ab-iframe'); if (f) f.style.width = '100%'; });
      document.getElementById('org-ab-mob')?.addEventListener('click', () => { abViewport = 'mobile'; const f = document.getElementById('org-ab-iframe'); if (f) f.style.width = '390px'; });
      document.getElementById('org-act-approve')?.addEventListener('click', async () => {
        await fetch(`/api/artifacts/${encodeURIComponent(res.artifactId)}/approve`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ verdict: 'approve', actor: 'owner', notes: 'Approved in Org & Files Explorer' }),
        });
        renderOrgMapView();
      });
      document.getElementById('org-act-revise')?.addEventListener('click', async () => {
        const notes = window.prompt('Changes requested:');
        if (!notes) return;
        await fetch(`/api/artifacts/${encodeURIComponent(res.artifactId)}/approve`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ verdict: 'request_changes', actor: 'owner', notes }),
        });
        renderOrgMapView();
      });
      document.getElementById('org-act-live')?.addEventListener('click', () => {
        const liveBtn = document.querySelector('.tab[data-view="live"]');
        if (liveBtn) liveBtn.click();
      });

      // Right Pane: Ownership + Bidirectional Lineage Links + Citations
      const deptNode = (graph.departments || []).find((d) => d.id === res.dept);
      const upstream = (graph.links || []).filter((l) => l.to === selectedRef);
      const downstream = (graph.links || []).filter((l) => l.from === selectedRef);

      const renderLinkBtn = (targetRef, rel) => {
        const meta = findItemMeta(graph, targetRef);
        return `<button class="btn-secondary org-jump-btn" data-ref="${esc(targetRef)}" type="button" style="width:100%;text-align:left;padding:6px 8px;font-size:12px;margin-bottom:6px;display:block">
          <div style="font-size:10px;color:#93c5fd;text-transform:uppercase">${esc(rel.replace(/_/g, ' '))}</div>
          <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(meta?.title || targetRef)}</div>
        </button>`;
      };

      linksBox.innerHTML = `
        <div style="margin-bottom:14px">
          <div style="font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#94a3b8;margin-bottom:6px">Owning Department</div>
          <div style="padding:8px 10px;border-radius:8px;border:1px solid ${esc(deptNode?.color || '#6366f1')}66;background:#ffffff08">
            <strong style="font-size:13px">${esc(deptNode?.name || 'Cross-Department')}</strong>
            <div class="muted" style="font-size:11px;margin-top:3px">${esc(deptNode?.activeProvider || '')}</div>
          </div>
        </div>

        <div style="margin-bottom:14px">
          <div style="font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#94a3b8;margin-bottom:6px">Attached Upstream (${upstream.length})</div>
          ${upstream.length ? upstream.map((l) => renderLinkBtn(l.from, l.relation)).join('') : '<div class="muted" style="font-size:12px">Root contract / top-level document</div>'}
        </div>

        <div style="margin-bottom:14px">
          <div style="font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#94a3b8;margin-bottom:6px">Feeds Downstream (${downstream.length})</div>
          ${downstream.length ? downstream.map((l) => renderLinkBtn(l.to, l.relation)).join('') : '<div class="muted" style="font-size:12px">No downstream children linked yet</div>'}
        </div>

        ${(res.citations || []).length ? `
          <div>
            <div style="font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#94a3b8;margin-bottom:6px">Grounded Citations (${res.citations.length})</div>
            ${res.citations.map((c) => `<div style="font-size:11px;margin-bottom:6px;padding:6px 8px;border-radius:6px;background:#ffffff08">
              <strong>${esc(c.source || 'Source')}</strong>${c.url ? `<div><a href="${esc(c.url)}" target="_blank" rel="noopener" style="color:#93c5fd;word-break:break-all">${esc(c.url)}</a></div>` : ''}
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
      viewer.innerHTML = `<div style="color:#fca5a5;padding:12px">${esc(err.message)}</div>`;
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
          <summary style="cursor:pointer;font-size:12px;font-weight:700;color:#e2e8f0;padding:4px 2px;user-select:none">
            ${f.icon} ${esc(f.label)} <span class="muted" style="font-weight:500">(${items.length})</span>
          </summary>
          <div style="margin-top:4px;padding-left:6px;display:flex;flex-direction:column;gap:3px">
            ${items.length ? items.map((it) => {
              const active = it.ref === selectedRef;
              return `<button class="org-file-item" data-ref="${esc(it.ref)}" type="button" style="text-align:left;padding:6px 8px;border-radius:7px;border:1px solid ${active ? '#6366f1' : 'transparent'};background:${active ? '#6366f126' : 'transparent'};color:#e2e8f0;cursor:pointer">
                <div style="font-size:12px;font-weight:${active ? '700' : '500'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.title)}</div>
                <div class="muted" style="font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.subtitle || '')}</div>
              </button>`;
            }).join('') : '<div class="muted" style="font-size:11px;padding:4px 8px">(Empty — create via Product &amp; Design tab or skill)</div>'}
          </div>
        </details>`;
    }).join('');

    tree.innerHTML = foldersHtml || '<div class="muted" style="font-size:12px;padding:8px">No matching files.</div>';
    tree.querySelectorAll('.org-file-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedRef = btn.dataset.ref;
        renderFileTree(graph);
        loadSelectedFile(graph);
      });
    });
  }

  async function renderOrgMapView() {
    const root = document.getElementById('org-map-root');
    if (!root) return;
    try {
      const graph = await fetch('/api/org/graph').then((r) => r.json());
      if (!graph.ok) throw new Error(graph.error || 'Failed to load org graph');
      cachedGraph = graph;

      const founder = graph.departments.find((d) => d.id === 'founder');
      const depts = graph.departments.filter((d) => d.id !== 'founder');

      const renderDeptCard = (d, isTop = false) => {
        const active = selectedDept === d.id;
        return `
          <div class="panel org-dept-card" data-dept="${esc(d.id)}" style="cursor:pointer;border:1px solid ${active ? d.color : '#ffffff1a'};box-shadow:${active ? `0 0 0 1px ${d.color}` : 'none'};padding:14px;${isTop ? 'margin-bottom:12px' : ''}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
              <strong style="font-size:14px;color:#f8fafc">${esc(d.name)}</strong>
              <span style="font-size:10px;padding:2px 7px;border-radius:999px;background:${esc(d.color)}26;color:${esc(d.color)};font-weight:700">${esc(d.badge)}</span>
            </div>
            <div class="muted" style="font-size:12px;line-height:1.4;margin-bottom:10px">${esc(d.mission)}</div>
            <div style="font-size:11px;color:#93c5fd;margin-bottom:8px">Engine: <strong>${esc(d.activeProvider)}</strong></div>
            <div style="display:flex;flex-direction:column;gap:5px;margin-bottom:10px;max-height:160px;overflow:auto">
              ${(d.members || []).map((m) => `
                <div style="display:flex;align-items:center;gap:7px;font-size:11px;padding:4px 7px;border-radius:6px;background:#ffffff08">
                  ${stateDot(m.state)}
                  <div style="min-width:0;flex:1">
                    <div style="font-weight:600;color:#e2e8f0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(m.name)}</div>
                    <div class="muted" style="font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(m.role)} · ${esc(m.detail || '')}</div>
                  </div>
                </div>`).join('')}
            </div>
            <div style="display:flex;gap:5px;flex-wrap:wrap">
              ${(d.bibles || []).map((bRef) => {
                const m = findItemMeta(graph, bRef);
                return `<button class="btn-secondary org-quick-open" data-ref="${esc(bRef)}" type="button" style="padding:2px 7px;font-size:10px">📜 ${esc(m?.title || bRef)}</button>`;
              }).join('')}
              ${(d.skills || []).map((sRef) => {
                const m = findItemMeta(graph, sRef);
                return `<button class="btn-secondary org-quick-open" data-ref="${esc(sRef)}" type="button" style="padding:2px 7px;font-size:10px">🧩 ${esc(m?.title || sRef)}</button>`;
              }).join('')}
            </div>
          </div>`;
      };

      root.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px">
          <div>
            <span class="eyebrow">Autonomous Product Organization · Live Org Chart &amp; File System</span>
            <h2 style="margin:3px 0 0">Who Is Doing What &amp; Connected Knowledge Graph</h2>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button class="btn-secondary" id="org-filter-all" type="button" style="${selectedDept === 'all' ? 'border-color:#6366f1;color:#fff' : ''}">All Departments</button>
            <button class="btn-secondary" id="org-refresh-btn" type="button">Refresh Live Org</button>
          </div>
        </div>

        ${founder ? renderDeptCard(founder, true) : ''}
        <div style="text-align:center;color:#64748b;font-size:11px;margin:-4px 0 8px">▼ &nbsp; Human-Selected Lane (Full PRD + Stitch Design Flow &nbsp;or&nbsp; Fast-Track) &nbsp; ▼</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;margin-bottom:20px">
          ${depts.map((d) => renderDeptCard(d, false)).join('')}
        </div>

        <div class="panel" style="padding:14px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px">
            <div>
              <strong style="font-size:14px">Connected File System, Bibles &amp; Assets Explorer</strong>
              <span class="muted" style="font-size:12px;margin-left:8px">${graph.contractsCount} Bibles · ${graph.totalArtifacts} Artifacts · ${graph.links.length} Lineage Links</span>
            </div>
            <input id="org-search" type="search" value="${esc(searchQuery)}" placeholder="Search Bibles, PRDs, Artboards, Skills, Decisions…" style="min-width:260px;padding:6px 10px;border-radius:8px;border:1px solid #ffffff22;background:#0f172a;color:#fff;font-size:12px" />
          </div>
          <div style="display:grid;grid-template-columns:270px 1fr 250px;gap:14px;align-items:start">
            <div id="org-file-tree" style="max-height:600px;overflow:auto;padding-right:6px;border-right:1px solid #ffffff14"></div>
            <div id="org-file-viewer" style="min-width:0"></div>
            <div id="org-file-links" style="border-left:1px solid #ffffff14;padding-left:12px;max-height:600px;overflow:auto"></div>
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
      root.innerHTML = `<div class="panel"><strong style="color:#fca5a5">Failed to load Org Map:</strong> ${esc(err.message)}</div>`;
    }
  }

  window.renderOrgMapView = renderOrgMapView;
  document.addEventListener('click', (e) => {
    const tab = e.target.closest?.('[data-view="org"]');
    if (tab) setTimeout(renderOrgMapView, 40);
  });
})();
