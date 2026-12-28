/* Workloom Studio v5 — macOS Finder / Notion Folder-Tree Knowledge & Docs Explorer */
(() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  async function api(url, opts) {
    const r = await fetch(url, opts);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
    return d;
  }

  const state = {
    folders: [],
    openFolders: new Set(['decisions', 'contracts', 'specs']),
    activeFolderId: 'decisions',
    selectedFileId: null,
    selectedContent: null,
    search: '',
  };

  function getPid() {
    return window.wrklStore?.getProjectId?.() || 'all';
  }

  async function loadTreeData() {
    const pid = getPid();
    const pq = pid && pid !== 'all' ? `?projectId=${encodeURIComponent(pid)}` : '';
    const [brain, org, arts, mem, cases] = await Promise.all([
      api('/api/brain/status').catch(() => ({ nodes: [] })),
      api('/api/org/graph').catch(() => ({ files: [], contracts: [] })),
      api(`/api/artifacts${pq}`).catch(() => ({ artifacts: [] })),
      api('/api/memory').catch(() => ({ decisions: [], recurringPitfalls: [] })),
      api(`/api/consultancy/engagements${pq}${pq ? '&' : '?'}includeGlobal=1`).catch(() => ({ engagements: [] })),
    ]);

    const decisions = (mem.decisions || []).map((d) => ({
      id: `dec:${d.id}`,
      title: d.title || d.id,
      sub: `${d.id} · ${d.status || 'active'}`,
      badge: 'Decision',
      markdown: `# ${d.title || d.id}\n\n**ID:** \`${d.id}\` · **Date:** ${d.date || ''}\n\n${d.rule || d.summary || d.decision || ''}\n\n${d.why ? `## Rationale\n\n${d.why}` : ''}`,
    }));

    const orgFolders = Array.isArray(org.folders) ? org.folders : [];
    const mapOrgItem = (f, defaultBadge) => ({
      id: `org:${f.ref || f.id}`,
      ref: f.ref,
      title: f.title || f.name || f.id,
      sub: f.subtitle || f.ref || '',
      badge: f.kind ? String(f.kind).replace(/_/g, ' ') : defaultBadge,
      previewUrl: f.htmlPreviewUrl || null,
      docUrl: f.ref && String(f.ref).startsWith('artifact:') ? `/api/artifacts/${encodeURIComponent(String(f.ref).slice(9))}/doc` : null,
    });
    const biblesFolder = orgFolders.find((f) => f.id === 'bibles');
    const skillsFolder = orgFolders.find((f) => f.id === 'skills');
    const contracts = (biblesFolder?.files || biblesFolder?.items || []).map((f) => mapOrgItem(f, 'Contract'));
    const skillsAndDocs = [
      ...(skillsFolder?.files || skillsFolder?.items || []).map((f) => mapOrgItem(f, 'Skill')),
      ...orgFolders
        .filter((fl) => !['bibles', 'skills', 'product-artifacts', 'design-artifacts', 'engineering-memory'].includes(fl.id))
        .flatMap((fl) => (fl.files || fl.items || []).map((f) => mapOrgItem(f, fl.label || 'Doc'))),
    ];

    const specs = (arts.artifacts || []).map((a) => ({
      id: `art:${a.id}`,
      artifactId: a.id,
      title: a.title || a.id,
      sub: `${a.id} · ${String(a.kind || '').replace(/_/g, ' ')} · ${a.status || 'draft'}`,
      badge: a.kind === 'design_pack' ? 'Artboard' : 'Spec',
      docUrl: `/api/artifacts/${encodeURIComponent(a.id)}/doc`,
      previewUrl: a.kind === 'design_pack' ? `/api/artifacts/${encodeURIComponent(a.id)}/preview` : null,
      markdown: a.markdown || a.summary || '',
    }));

    const advisories = (cases.engagements || []).map((c) => ({
      id: `case:${c.id}`,
      title: c.title || c.id,
      sub: `${c.id} · v${c.version || 1} · ${c.status}`,
      badge: 'Advisory',
      docUrl: `/api/consultancy/engagements/${encodeURIComponent(c.id)}/doc`,
      markdown: c.boardMemoMarkdown || c.problem || '',
    }));

    const pitfalls = (mem.recurringPitfalls || []).map((p, i) => ({
      id: `pit:${p.id || i}`,
      title: p.symptom || p.rule || `Pitfall #${i + 1}`,
      sub: `${p.scope || 'global'}`,
      badge: 'Guardrail',
      markdown: `# ${p.symptom || p.id || 'Pitfall'}\n\n**Scope:** \`${p.scope || 'global'}\`\n\n**Rule:** ${p.rule || ''}\n\n${p.rootCause ? `## Root Cause\n\n${p.rootCause}` : ''}`,
    }));

    const brainNodes = (brain.nodes || [])
      .filter((n) => n.status !== 'superseded')
      .slice(0, 60)
      .map((n) => ({
        id: `brain:${n.id}`,
        title: n.title || n.id,
        sub: `${n.kind || 'record'} · ${n.evergreen ? 'Evergreen' : 'Indexed'}`,
        badge: n.evergreen ? 'Evergreen' : 'Brain',
        markdown: `# ${n.title || n.id}\n\n${n.summary || n.content || ''}`,
      }));

    state.folders = [
      { id: 'decisions', name: 'Active Decisions', icon: '⚖', items: decisions.length ? decisions : brainNodes },
      { id: 'contracts', name: 'Contracts & Bible', icon: '📘', items: contracts },
      { id: 'specs', name: 'Specs & Artboards', icon: '❖', items: specs },
      { id: 'advisories', name: 'Builder Advisories', icon: '▤', items: advisories },
      { id: 'pitfalls', name: 'Anti-Pitfalls', icon: '⚠', items: pitfalls },
      { id: 'docs', name: 'Skills & Release Docs', icon: '📁', items: skillsAndDocs },
    ];

    const curFolder = state.folders.find((f) => f.id === state.activeFolderId) || state.folders[0];
    if (curFolder && (!state.selectedFileId || !curFolder.items.some((x) => x.id === state.selectedFileId))) {
      state.selectedFileId = curFolder.items[0]?.id || null;
      await loadSelectedContent();
    }
  }

  function findFileById(id) {
    for (const f of state.folders) {
      const hit = f.items.find((x) => x.id === id);
      if (hit) return { folder: f, file: hit };
    }
    return null;
  }

  async function loadSelectedContent() {
    const found = findFileById(state.selectedFileId);
    if (!found) { state.selectedContent = null; return; }
    const { file } = found;
    if (file.markdown) {
      state.selectedContent = file.markdown;
      return;
    }
    if (file.ref) {
      try {
        const res = await api(`/api/org/file?ref=${encodeURIComponent(file.ref)}`);
        state.selectedContent = res.content || res.markdown || '(Empty file)';
        return;
      } catch {}
    }
    if (file.artifactId) {
      try {
        const res = await api(`/api/artifacts/${encodeURIComponent(file.artifactId)}`);
        const art = res.artifact || res;
        state.selectedContent = art.markdown || art.summary || '(No markdown body)';
        return;
      } catch {}
    }
    state.selectedContent = '(Click Docs Artboard ↗ to inspect full document.)';
  }

  function paint() {
    const root = document.getElementById('brain-root');
    if (!root) return;
    const q = state.search.trim().toLowerCase();
    const curFolder = state.folders.find((f) => f.id === state.activeFolderId) || state.folders[0];
    const visibleItems = q
      ? state.folders.flatMap((f) => f.items.filter((i) => `${i.title} ${i.sub || ''}`.toLowerCase().includes(q)).map((i) => ({ ...i, folderName: f.name })))
      : (curFolder?.items || []);
    const found = findFileById(state.selectedFileId);
    const sel = found?.file || null;

    root.innerHTML = `
      <div class="td-head">
        <div>
          <div class="eyebrow">Workspace Knowledge Finder</div>
          <h1 style="margin:3px 0 4px;font-size:22px;letter-spacing:-0.025em">Knowledge &amp; Docs</h1>
          <p class="v2-lead" style="margin:0">Browse decisions, contracts, specs, advisories, and repo docs like folders — open any file in Docs Artboard.</p>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <input id="kn-search" class="v2-input" style="min-width:230px" value="${esc(state.search)}" placeholder="Search across all folders…" />
          <button type="button" class="btn-primary" id="kn-new-dec">+ Lock Decision</button>
        </div>
      </div>

      <div class="v5-finder-grid">
        <!-- Folder Sidebar -->
        <aside class="v5-folder-tree">
          <div class="v5-pane-head"><strong>Folders</strong></div>
          <div class="v5-folder-list">
            ${state.folders.map((f) => {
              const active = !q && state.activeFolderId === f.id;
              return `
                <button type="button" class="v5-folder-btn ${active ? 'active' : ''}" data-fid="${esc(f.id)}">
                  <span class="v5-folder-ico">${f.icon}</span>
                  <span class="v5-folder-name">${esc(f.name)}</span>
                  <span class="td-b-count">${f.items.length}</span>
                </button>
              `;
            }).join('')}
          </div>
        </aside>

        <!-- Files in Selected Folder -->
        <div class="td-list-pane">
          <div class="v5-pane-head">
            <strong>${q ? `Search Results (${visibleItems.length})` : esc(curFolder?.name || 'Files')}</strong>
          </div>
          <div class="td-rows">
            ${visibleItems.length ? visibleItems.map((it) => `
              <div class="td-row ${it.id === state.selectedFileId ? 'is-selected' : ''}" data-file-id="${esc(it.id)}">
                <div class="td-row-main">
                  <div class="td-row-title">${esc(it.title)}</div>
                  <div class="td-row-meta">
                    <span class="v5-pill">${esc(it.badge || 'Doc')}</span>
                    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(it.sub || '')}</span>
                  </div>
                </div>
              </div>
            `).join('') : '<div class="td-list-empty"><strong>Empty folder</strong><span>No files match this filter yet.</span></div>'}
          </div>
        </div>

        <!-- Reader Pane -->
        <section class="td-inspector">
          ${sel ? `
            <div class="td-inspector-inner">
              <div class="td-insp-top">
                <div style="min-width:0">
                  <div class="eyebrow">${esc(sel.badge || 'Document')}</div>
                  <strong style="font-size:15px">${esc(sel.title)}</strong>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap">
                  ${sel.previewUrl ? `<a href="${esc(sel.previewUrl)}" target="_blank" rel="noopener" class="btn-secondary" style="text-decoration:none;font-size:11.5px;padding:4px 9px">Artboard ↗</a>` : ''}
                  <button type="button" class="btn-primary" id="kn-open-doc" style="font-size:11.5px;padding:4px 10px">Docs &amp; PDF Engine ↗</button>
                  <button type="button" class="btn-secondary" id="kn-park-todo" style="font-size:11.5px;padding:4px 9px">Park in To-Dos</button>
                </div>
              </div>
              <div class="v5-doc-reader">
                ${typeof window.renderExecutiveDoc === 'function'
                  ? window.renderExecutiveDoc(state.selectedContent || '')
                  : `<pre style="white-space:pre-wrap;font-size:12.5px;line-height:1.6;margin:0">${esc(state.selectedContent || '')}</pre>`}
              </div>
            </div>
          ` : '<div class="td-inspector-empty"><h3>Select a file to read</h3><p class="muted">Click any folder on the left and pick a document to read it inline or open in Docs Artboard.</p></div>'}
        </section>
      </div>
    `;

    root.querySelector('#kn-search')?.addEventListener('input', (e) => {
      state.search = e.target.value;
      paint();
      const s = document.getElementById('kn-search');
      if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
    });
    root.querySelector('#kn-new-dec')?.addEventListener('click', () => window.wrklOpenDrawer?.('decision'));
    root.querySelectorAll('.v5-folder-btn').forEach((b) => {
      b.addEventListener('click', async () => {
        state.search = '';
        state.activeFolderId = b.dataset.fid;
        const folder = state.folders.find((f) => f.id === state.activeFolderId);
        state.selectedFileId = folder?.items?.[0]?.id || null;
        await loadSelectedContent();
        paint();
      });
    });
    root.querySelectorAll('[data-file-id]').forEach((row) => {
      row.addEventListener('click', async () => {
        state.selectedFileId = row.dataset.fileId;
        await loadSelectedContent();
        paint();
      });
    });
    root.querySelector('#kn-open-doc')?.addEventListener('click', () => {
      if (!sel) return;
      if (sel.docUrl) {
        window.wrklUI?.openDocArtboard?.({ title: sel.title, url: sel.docUrl });
      } else if (sel.ref) {
        window.wrklUI?.openDocArtboard?.({ title: sel.title, url: `/api/org/file-doc?ref=${encodeURIComponent(sel.ref)}` });
      } else {
        window.wrklUI?.openDocArtboard?.({
          title: sel.title,
          doc: {
            id: sel.id,
            title: sel.title,
            subtitle: sel.sub || 'Knowledge Record',
            kind: 'knowledge',
            badge: String(sel.badge || 'KNOWLEDGE').toUpperCase(),
            scope: 'GLOBAL',
            author: 'Workloom Knowledge',
            markdown: state.selectedContent || '_Empty document._',
          },
        });
      }
    });
    root.querySelector('#kn-park-todo')?.addEventListener('click', () => {
      if (!sel) return;
      window.wrklParkTodo?.({ title: `Review doc: ${sel.title}`, body: sel.sub || '', bucket: 'inbox' });
    });
  }

  async function renderKnowledgeV5() {
    await loadTreeData();
    paint();
  }

  window.renderKnowledgeV5 = renderKnowledgeV5;
})();
