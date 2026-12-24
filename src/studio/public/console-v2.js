/* Workloom Studio & wrkl v2.0 Console Shell
 * - Collapsible 236px Left Category Rail (4 Executive Domains)
 * - Global Cmd+K Command Palette (queries 4-Layer Bi-Temporal AI Brain + Views + Quick Actions)
 * - Zero window.prompt() Slide-Over CRUD Drawers (CPO Full Flow, Fast-Track Story, PRD, Stitch, Decision, Pitfall, Fleet Policy, Executive Call)
 * - Dedicated 4-Layer Bi-Temporal AI Brain Explorer View (`#view-brain`)
 * - Light-First Default Theme + Smooth Dark Mode Toggle persisted in localStorage
 */
(() => {
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function applySavedTheme() {
    const saved = localStorage.getItem('wrkl_theme') || 'light';
    document.documentElement.dataset.theme = saved;
  }

  function switchView(viewId) {
    document.querySelectorAll('main.stage > section.view').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `view-${viewId}`);
    });
    document.querySelectorAll('.v2-nav-btn, .tab, .m-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewId);
    });
    document.body.classList.remove('v2-mobile-rail-open');
    try { history.replaceState(null, '', `#${viewId}`); } catch {}
    if (viewId === 'org' && typeof window.renderOrgMapView === 'function') window.renderOrgMapView();
    if (viewId === 'departments' && typeof window.renderDepartmentsView === 'function') window.renderDepartmentsView();
    if (viewId === 'live' && typeof window.renderLiveRoom === 'function') window.renderLiveRoom();
    if (viewId === 'brain') renderBrainView();
  }

  async function apiJson(url, opts) {
    const r = await fetch(url, opts);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
    return d;
  }

  // ─── Reusable Zero-Prompt Slide-Over CRUD Drawer ───
  function openDrawer({ title, subtitle = '', bodyHtml, submitLabel = 'Save', onSubmit }) {
    let bd = document.getElementById('v2-drawer-backdrop');
    if (!bd) {
      bd = document.createElement('div');
      bd.id = 'v2-drawer-backdrop';
      bd.className = 'v2-backdrop';
      bd.addEventListener('click', (e) => { if (e.target === bd) bd.classList.remove('open'); });
      document.body.appendChild(bd);
    }
    bd.innerHTML = `
      <aside class="v2-drawer" role="dialog" aria-modal="true">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:14px;padding-bottom:12px;border-bottom:1px solid var(--v2-line)">
          <div>
            <strong style="font-size:16px">${esc(title)}</strong>
            ${subtitle ? `<div class="muted" style="font-size:12px;margin-top:2px">${esc(subtitle)}</div>` : ''}
          </div>
          <button id="v2-drawer-close" class="btn-secondary" type="button" style="padding:4px 9px;font-size:12px">Close</button>
        </div>
        <form id="v2-drawer-form" style="display:flex;flex-direction:column;flex:1">
          <div style="flex:1">${bodyHtml}</div>
          <div id="v2-drawer-status" style="font-size:12px;margin:8px 0;min-height:18px" class="muted"></div>
          <div style="display:flex;gap:8px;justify-content:flex-end;padding-top:12px;border-top:1px solid var(--v2-line)">
            <button id="v2-drawer-cancel" class="btn-secondary" type="button" style="padding:7px 14px;font-size:12.5px">Cancel</button>
            <button id="v2-drawer-submit" class="btn-primary" type="submit" style="padding:7px 16px;font-size:12.5px">${esc(submitLabel)}</button>
          </div>
        </form>
      </aside>
    `;
    bd.classList.add('open');
    const close = () => bd.classList.remove('open');
    document.getElementById('v2-drawer-close').onclick = close;
    document.getElementById('v2-drawer-cancel').onclick = close;
    const form = document.getElementById('v2-drawer-form');
    const submitBtn = document.getElementById('v2-drawer-submit');
    const statusEl = document.getElementById('v2-drawer-status');
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (submitBtn.disabled) return;
      submitBtn.disabled = true;
      const origTxt = submitBtn.textContent;
      submitBtn.textContent = 'Working…';
      statusEl.textContent = 'Executing authoritative server operation…';
      try {
        const msg = await onSubmit(new FormData(form), form);
        statusEl.style.color = 'var(--v2-good)';
        statusEl.textContent = msg || 'Saved ✓';
        setTimeout(close, 700);
      } catch (err) {
        statusEl.style.color = 'var(--v2-bad)';
        statusEl.textContent = err.message || 'Operation failed';
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = origTxt;
      }
    };
  }

  function openActionDrawer(action) {
    const pid = document.getElementById('project-select')?.value;
    const projectId = pid && pid !== 'all' ? pid : undefined;

    if (action === 'cpo-flow') {
      return openDrawer({
        title: 'Start CPO Full Flow (Research → PRD → Design → CTO Feasibility)',
        subtitle: 'Spawns live Searlo Research → CPO Synthesis → Principal Design Engineer → Independent CTO Feasibility Gate.',
        submitLabel: 'Launch CPO Full Flow',
        bodyHtml: `
          <label class="v2-field">Initiative Goal<textarea name="goal" required class="v2-textarea" placeholder="What product or UX outcome do you want the CPO + CTO to research, design, and validate?"></textarea></label>
          <label class="v2-field">Visual &amp; Quality Bar<input name="designBar" class="v2-input" value="Stripe precision + Apple spatial restraint + Google AI Studio clarity" /></label>
          <label class="v2-field">Optional Competitor Search Queries (one per line)<textarea name="queries" class="v2-textarea" placeholder="Leave blank for automatic Searlo queries"></textarea></label>
        `,
        onSubmit: async (fd) => {
          const queries = String(fd.get('queries') || '').split('\n').map((s) => s.trim()).filter(Boolean);
          const r = await apiJson('/api/cpo/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, goal: fd.get('goal'), designBar: fd.get('designBar'), searchQueries: queries }) });
          switchView('departments');
          return `Launched CPO Run ${r.run.id} — watch progress in Product & Design!`;
        },
      });
    }

    if (action === 'fast-track-story') {
      return openDrawer({
        title: 'Create Fast-Track Engineering Story',
        subtitle: 'CEO Fast-Track lane — skips upstream PRD ceremony and queues straight for Engineering.',
        submitLabel: 'Create Story',
        bodyHtml: `
          <label class="v2-field">Story Title<input name="title" required class="v2-input" placeholder="e.g. Add keyboard shortcut for quick filter" /></label>
          <label class="v2-field">Why / Customer Outcome<textarea name="why" class="v2-textarea" placeholder="Short plain-language reason"></textarea></label>
          <label class="v2-field">First Task Title<input name="taskTitle" required class="v2-input" placeholder="e.g. Implement shortcut handler + test" /></label>
          <label class="v2-field">Target File Paths (comma-separated)<input name="paths" required class="v2-input" placeholder="apps/web/src/..., apps/web/test/..." /></label>
        `,
        onSubmit: async (fd) => {
          const paths = String(fd.get('paths') || '').split(',').map((s) => s.trim()).filter(Boolean);
          const r = await apiJson('/api/mcp/stories', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ projectId, title: fd.get('title'), why: fd.get('why'), lane: 'fast_track', tasks: [{ title: fd.get('taskTitle'), paths }] }),
          });
          return `Created Fast-Track Story ${r.story?.id || ''}`;
        },
      });
    }

    if (action === 'decision') {
      return openDrawer({
        title: 'Record Permanent Decision (Decision Ledger + AI Brain)',
        subtitle: 'Indexed as Evergreen in the Bi-Temporal AI Brain so agents remember it 6+ months from now.',
        submitLabel: 'Lock Decision',
        bodyHtml: `
          <label class="v2-field">Title<input name="title" required class="v2-input" placeholder="e.g. Never expose raw IDs in customer tables" /></label>
          <label class="v2-field">Decision Rule<textarea name="decision" required class="v2-textarea"></textarea></label>
          <label class="v2-field">Rationale<textarea name="rationale" class="v2-textarea"></textarea></label>
          <label class="v2-field">Scope<input name="scope" class="v2-input" value="global" /></label>
        `,
        onSubmit: async (fd) => {
          const r = await apiJson('/api/memory/decisions', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: fd.get('title'), decision: fd.get('decision'), rationale: fd.get('rationale'), scope: fd.get('scope'), neverReverse: true }),
          });
          const vb = document.getElementById('view-brain'); if (vb) { vb.removeAttribute('hidden'); if (vb.classList.contains('active')) renderBrainView(); }
          return `Locked Decision ${r.entry?.id || ''} into AI Brain ✓`;
        },
      });
    }

    if (action === 'fleet-policy') {
      return openDrawer({
        title: 'Fleet Pipeline Policy (Codex Concurrency & Wave Window)',
        subtitle: 'Adjust active wave, 2-wave lookahead pipelining, and max concurrent Codex slots live.',
        submitLabel: 'Apply Fleet Policy',
        bodyHtml: `
          <label class="v2-field">Max Concurrent Codex Workers (1–8)<input name="maxConcurrentCodex" type="number" min="1" max="8" value="8" class="v2-input" /></label>
          <label class="v2-field">Wave Lookahead Window (1 = strict, 2 = overlap waves, max 3)<input name="waveWindow" type="number" min="1" max="3" value="2" class="v2-input" /></label>
          <label class="v2-field">Active Wave (optional)<input name="activeWave" type="number" min="1" placeholder="Leave blank to keep current" class="v2-input" /></label>
        `,
        onSubmit: async (fd) => {
          const payload = { maxConcurrentCodex: Number(fd.get('maxConcurrentCodex')), waveWindow: Number(fd.get('waveWindow')) };
          if (fd.get('activeWave')) payload.activeWave = Number(fd.get('activeWave'));
          await apiJson('/api/fleet', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
          return 'Fleet policy updated live ✓';
        },
      });
    }

    if (action === 'call-request') {
      return openDrawer({
        title: 'Start / Request Executive Call (Workloom Meet / Live Room)',
        subtitle: 'Summons CPO or CTO with Disagree & Commit + Dual-Brain deep reasoning + 2-way screen share.',
        submitLabel: 'Create Call & Open Room',
        bodyHtml: `
          <label class="v2-field">Executive Partner
            <select name="from" class="v2-select">
              <option value="cpo">CPO (Chief Product Officer)</option>
              <option value="cto">CTO (Chief Technology Officer)</option>
              <option value="ui_ux_designer">Principal Design Engineer</option>
            </select>
          </label>
          <label class="v2-field">Topic<input name="topic" required class="v2-input" placeholder="e.g. Reconcile PRD-e499a8 vs FEAS-f496f9" /></label>
          <label class="v2-field">Agenda Points (one per line)<textarea name="agenda" class="v2-textarea"></textarea></label>
          <label class="v2-field">Optional Workloom Meet URL<input name="meetRoomUrl" class="v2-input" placeholder="Leave blank to use Studio Executive Call Room" /></label>
        `,
        onSubmit: async (fd) => {
          const agenda = String(fd.get('agenda') || '').split('\n').map((s) => s.trim()).filter(Boolean);
          await apiJson('/api/calls/request', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ from: fd.get('from'), urgency: 'high', topic: fd.get('topic'), agenda, meetRoomUrl: fd.get('meetRoomUrl') || undefined }),
          });
          switchView('live');
          return 'Executive Call created & opened ✓';
        },
      });
    }
  }

  // ─── Global Cmd+K Command Palette (Queries Bi-Temporal AI Brain + Views + Actions) ───
  function openCommandPalette() {
    let bd = document.getElementById('v2-cmd-backdrop');
    if (!bd) {
      bd = document.createElement('div');
      bd.id = 'v2-cmd-backdrop';
      bd.className = 'v2-cmd-backdrop';
      bd.addEventListener('click', (e) => { if (e.target === bd) bd.classList.remove('open'); });
      document.body.appendChild(bd);
    }
    bd.innerHTML = `
      <div class="v2-cmd-modal" role="dialog" aria-modal="true">
        <div style="display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid var(--v2-line)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.65" y2="16.65"/></svg>
          <input id="v2-cmd-input" type="text" placeholder="Search 4-Layer AI Brain (decisions, PRDs, Bibles), jump to any view, or run an action…" style="flex:1;border:0;outline:0;background:transparent;color:var(--v2-ink);font-size:14px" />
          <span class="v2-kbd">ESC</span>
        </div>
        <div id="v2-cmd-results" style="max-height:380px;overflow:auto;padding:8px"></div>
      </div>
    `;
    bd.classList.add('open');
    const inp = document.getElementById('v2-cmd-input');
    const resBox = document.getElementById('v2-cmd-results');
    inp.focus();

    const quickItems = [
      { label: 'Start CPO Full Flow (Searlo Research → PRD → Design → CTO Feasibility)', run: () => openActionDrawer('cpo-flow') },
      { label: 'Create Fast-Track Engineering Story', run: () => openActionDrawer('fast-track-story') },
      { label: 'Call CPO / CTO (Workloom Meet / Executive Call Room)', run: () => switchView('live') },
      { label: 'Open 4-Layer Bi-Temporal AI Brain Explorer', run: () => switchView('brain') },
      { label: 'Open Org Chart & Connected Knowledge Files', run: () => switchView('org') },
      { label: 'Lock Permanent Decision into AI Brain', run: () => openActionDrawer('decision') },
      { label: 'Adjust Fleet Policy (Codex Concurrency / Wave Window)', run: () => openActionDrawer('fleet-policy') },
    ];

    const renderList = (items) => {
      resBox.innerHTML = items.map((it, i) => `
        <button class="v2-create-item v2-cmd-hit" data-idx="${i}" type="button">
          <strong>${esc(it.label)}</strong>
          ${it.sub ? `<span>${esc(it.sub)}</span>` : ''}
        </button>`).join('') || '<div class="muted" style="padding:14px;font-size:12px">No matches found.</div>';
      resBox.querySelectorAll('.v2-cmd-hit').forEach((b) => {
        b.onclick = () => {
          bd.classList.remove('open');
          items[Number(b.dataset.idx)].run();
        };
      });
    };
    renderList(quickItems);

    let timer = null;
    inp.oninput = () => {
      const q = inp.value.trim();
      if (!q) return renderList(quickItems);
      const localHits = quickItems.filter((x) => x.label.toLowerCase().includes(q.toLowerCase()));
      clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          const brain = await apiJson('/api/brain/query', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: q, topK: 6 }) });
          const bHits = (brain.hits || []).map((h) => ({
            label: `[${h.kind}] ${h.title}`,
            sub: `${h.evergreen ? 'Evergreen · ' : ''}${h.excerpt.slice(0, 110)}`,
            run: () => switchView('brain'),
          }));
          renderList([...bHits, ...localHits]);
        } catch {
          renderList(localHits);
        }
      }, 220);
    };
  }

  // ─── 4-Layer Bi-Temporal AI Brain Explorer View (`#view-brain`) ───
  async function renderBrainView() {
    const root = document.getElementById('brain-root') || document.getElementById('view-brain');
    if (!root) return;
    try {
      const audit = await apiJson('/api/brain/status');
      const st = audit.stats || {};
      root.innerHTML = `
        <div class="panel" style="padding:18px;margin-bottom:16px">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">
            <div>
              <span class="eyebrow">4-Layer Bi-Temporal Hybrid AI Brain (SQLite FTS5 + Embeddings + Knowledge Graph)</span>
              <h2 style="margin:4px 0 6px">Organizational Memory &amp; Contradiction Guard</h2>
              <div class="muted" style="font-size:12.5px">
                Active Nodes: <strong>${st.activeNodes || 0}</strong> · Superseded (excluded from active context): <strong>${st.supersededNodes || 0}</strong> ·
                Graph Edges: <strong>${st.totalEdges || 0}</strong> · Embedded Vectors: <strong>${st.embeddedNodes || 0}</strong> ·
                Hygiene: <strong style="color:var(--v2-good)">${esc(audit.hygieneStatus || 'clean')}</strong>
              </div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn-secondary" id="brain-embed-btn" type="button">Sync Azure Embeddings</button>
              <button class="btn-primary" id="brain-add-dec-btn" type="button">+ Lock Evergreen Decision</button>
            </div>
          </div>
          ${(audit.warnings || []).length ? `<div style="margin-top:12px;padding:10px 12px;border-radius:8px;background:var(--v2-warn-bg);color:var(--v2-warn);font-size:12px">${audit.warnings.map((w) => `${esc(w)}`).join('<br/>')}</div>` : ''}
          <form id="brain-search-form" style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
            <input id="brain-q" class="v2-input" style="flex:1;min-width:240px" placeholder="Ask the AI Brain anything (e.g. 'What did we decide about monolithic E2E gates or CPO feasibility?')" />
            <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--v2-muted)"><input id="brain-inc-sup" type="checkbox" /> Include superseded</label>
            <button class="btn-primary" type="submit" style="padding:8px 16px">Query Brain</button>
          </form>
        </div>
        <div id="brain-results" class="panel" style="padding:18px"><div class="muted" style="font-size:13px">Run a hybrid search above to inspect BM25 + Semantic RRF hits and 2-hop Bi-Temporal Graph connections.</div></div>
      `;

      document.getElementById('brain-add-dec-btn').onclick = () => openActionDrawer('decision');
      document.getElementById('brain-embed-btn').onclick = async (e) => {
        e.target.disabled = true; e.target.textContent = 'Embedding…';
        try {
          const r = await apiJson('/api/brain/embed', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ limit: 40 }) });
          e.target.textContent = `Embedded ${r.embedded} ✓`;
          setTimeout(renderBrainView, 800);
        } catch (err) { e.target.textContent = err.message; }
      };
      document.getElementById('brain-search-form').onsubmit = async (e) => {
        e.preventDefault();
        const q = document.getElementById('brain-q').value.trim();
        if (!q) return;
        const inc = document.getElementById('brain-inc-sup').checked;
        const box = document.getElementById('brain-results');
        box.innerHTML = '<div class="muted">Traversing FTS5 + Embeddings + 2-hop Knowledge Graph…</div>';
        const res = await apiJson('/api/brain/query', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: q, includeSuperseded: inc, topK: 8 }) });
        box.innerHTML = `
          <div style="font-size:12px;margin-bottom:12px" class="muted">Found <strong>${res.count}</strong> hits (${res.semanticUsed ? 'Hybrid FTS5 + Azure Embeddings RRF' : 'FTS5 BM25 + Graph'}) · <strong>${(res.graphConnections || []).length}</strong> 2-hop causal graph links</div>
          <div style="display:grid;grid-template-columns:1.5fr 1fr;gap:16px">
            <div style="display:flex;flex-direction:column;gap:10px">
              ${(res.hits || []).map((h) => `
                <div style="padding:12px;border:1px solid var(--v2-line);border-radius:10px;background:var(--v2-sunken)">
                  <div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:4px">
                    <span style="font-size:11px;font-family:monospace;color:var(--v2-accent-ink)">${esc(h.id)} · ${h.evergreen ? 'EVERGREEN' : 'DECAYING'}</span>
                    <span class="muted" style="font-size:11px">score ${h.score}</span>
                  </div>
                  <strong style="font-size:13.5px">${esc(h.title)}</strong>
                  <div class="muted" style="font-size:12px;margin-top:4px;line-height:1.45">${esc(h.excerpt)}</div>
                  ${h.supersededBy ? `<div style="margin-top:6px;font-size:11px;color:var(--v2-bad)">Superseded by: <code>${esc(h.supersededBy)}</code></div>` : ''}
                </div>`).join('') || '<div class="muted">No matching active memory nodes.</div>'}
            </div>
            <div>
              <strong style="font-size:12.5px;display:block;margin-bottom:8px">2-Hop Bi-Temporal Graph Links</strong>
              ${(res.graphConnections || []).map((g) => `
                <div style="padding:8px 10px;border:1px solid var(--v2-line);border-radius:8px;margin-bottom:6px;font-size:12px">
                  <div style="font-size:10px;color:var(--v2-accent-ink);font-family:monospace">${esc(g.relation)} via ${esc(g.via)}</div>
                  <strong>${esc(g.title)}</strong>
                </div>`).join('') || '<div class="muted" style="font-size:12px">No extra 2-hop edges on top hits.</div>'}
            </div>
          </div>
        `;
      };
    } catch (err) {
      root.innerHTML = `<div class="panel" style="padding:16px;color:var(--v2-bad)">AI Brain error: ${esc(err.message)}</div>`;
    }
  }

  function mountConsoleV2Shell() {
    applySavedTheme();
    document.body.classList.add('v2-console');

    const topbar = document.querySelector('header.topbar');
    const main = document.querySelector('main.stage');
    if (!topbar || !main || document.getElementById('v2-left-rail')) return;

    // 1. Add Left Rail Toggle + Cmd+K Global Search + Live Pill + "+ Create" menu to Top Bar
    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'v2-rail-toggle';
    toggleBtn.type = 'button';
    toggleBtn.title = 'Toggle Navigation Rail';
    toggleBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/></svg>';
    toggleBtn.onclick = () => {
      if (window.innerWidth <= 960) document.body.classList.toggle('v2-mobile-rail-open');
      else document.body.classList.toggle('v2-rail-collapsed');
    };
    topbar.prepend(toggleBtn);

    const cmdBtn = document.createElement('button');
    cmdBtn.className = 'v2-cmd-trigger';
    cmdBtn.type = 'button';
    cmdBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.65" y2="16.65"/></svg><span>Search AI Brain, tasks, Bibles, PRDs, workers...</span><span class="v2-kbd">Ctrl K</span>';
    cmdBtn.onclick = openCommandPalette;
    const topActions = topbar.querySelector('.top-actions');
    if (topActions) topbar.insertBefore(cmdBtn, topActions);

    if (topActions) {
      const ssePill = document.createElement('span');
      ssePill.className = 'v2-sse-pill';
      ssePill.innerHTML = '<i></i> Live Console';
      topActions.prepend(ssePill);

      const createBtn = document.createElement('button');
      createBtn.className = 'btn-primary';
      createBtn.type = 'button';
      createBtn.style.cssText = 'padding:6px 12px;font-size:12px';
      createBtn.innerHTML = '+ Create<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" style="margin-left:3px;vertical-align:-1px"><polyline points="6 9 12 15 18 9"/></svg>';
      topActions.insertBefore(createBtn, topActions.querySelector('#theme-btn'));

      const menu = document.createElement('div');
      menu.className = 'v2-create-menu';
      menu.innerHTML = `
        <button class="v2-create-item" data-act="cpo-flow" type="button"><strong>Start CPO Full Flow</strong><span>Searlo Research → PRD → Design → CTO Feasibility</span></button>
        <button class="v2-create-item" data-act="fast-track-story" type="button"><strong>Fast-Track Story</strong><span>Direct to Engineering (CEO lane)</span></button>
        <button class="v2-create-item" data-act="call-request" type="button"><strong>Call CPO / CTO</strong><span>Workloom Meet / Executive Live Room</span></button>
        <button class="v2-create-item" data-act="decision" type="button"><strong>Lock Decision</strong><span>Evergreen rule in Bi-Temporal AI Brain</span></button>
        <button class="v2-create-item" data-act="fleet-policy" type="button"><strong>Fleet Policy</strong><span>Codex concurrency &amp; wave pipeline window</span></button>
      `;
      document.body.appendChild(menu);
      createBtn.onclick = (e) => { e.stopPropagation(); menu.classList.toggle('open'); };
      document.addEventListener('click', () => menu.classList.remove('open'));
      menu.querySelectorAll('.v2-create-item').forEach((it) => {
        it.onclick = () => { menu.classList.remove('open'); openActionDrawer(it.dataset.act); };
      });
    }

    // Override theme button to toggle Light <-> Dark smoothly and persist
    const themeBtn = document.getElementById('theme-btn');
    if (themeBtn) {
      const clone = themeBtn.cloneNode(true);
      themeBtn.replaceWith(clone);
      clone.onclick = () => {
        const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset.theme = next;
        localStorage.setItem('wrkl_theme', next);
      };
    }

    // 2. Add AI Brain view section inside <main class="stage">
    if (!document.getElementById('view-brain')) {
      const sec = document.createElement('section');
      sec.id = 'view-brain';
      sec.className = 'view';
      sec.innerHTML = '<div class="mc-stack"><div id="brain-root"></div></div>';
      main.appendChild(sec);
    }

    // 3. Wrap <main class="stage"> with 236px Google Cloud-style Left Category Rail
    const shell = document.createElement('div');
    shell.className = 'v2-shell';
    const rail = document.createElement('aside');
    rail.id = 'v2-left-rail';
    rail.className = 'v2-left-rail';
    rail.innerHTML = `
      <div class="v2-rail-group">Overview</div>
      <button class="v2-nav-btn active" data-view="briefing" type="button"><span>Mission Control</span></button>
      <button class="v2-nav-btn" data-view="org" type="button"><span>Org &amp; Files</span><span class="v2-nav-pill">Graph</span></button>
      <button class="v2-nav-btn" data-view="brain" type="button"><span>AI Brain</span><span class="v2-nav-pill">4-Layer</span></button>

      <div class="v2-rail-group">CPO · Product &amp; Design</div>
      <button class="v2-nav-btn" data-view="departments" type="button"><span>Product &amp; Stitch</span><span class="v2-nav-pill">Full Flow</span></button>
      <button class="v2-nav-btn" data-view="live" type="button" title="Dual-Brain Executive Call Room"><span>Call Room</span><span class="v2-nav-pill">GPT-1.2</span></button>

      <div class="v2-rail-group">CTO · Engineering</div>
      <button class="v2-nav-btn" data-view="stories" type="button"><span>Tasks, Crew &amp; Refinery</span></button>
      <button class="v2-nav-btn" data-view="inbox" type="button"><span>Inbox &amp; Mail</span></button>

      <div class="v2-rail-group">Quality &amp; Ops</div>
      <button class="v2-nav-btn" data-view="health" type="button"><span>Budgets &amp; Health</span></button>
    `;
    main.parentNode.insertBefore(shell, main);
    shell.appendChild(rail);
    shell.appendChild(main);

    rail.querySelectorAll('.v2-nav-btn').forEach((btn) => {
      btn.onclick = () => switchView(btn.dataset.view);
    });

    // Global keyboard shortcuts (Cmd+K / Ctrl+K) & hash restore on refresh
    function v2SyncThemeIcon() {
      const tb = document.getElementById('theme-btn');
      if (!tb) return;
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      tb.innerHTML = isDark ? '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>' : '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
    }
    v2SyncThemeIcon();
    const origThemeBtn = document.getElementById('theme-btn');
    if (origThemeBtn) origThemeBtn.addEventListener('click', () => setTimeout(v2SyncThemeIcon, 15));
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openCommandPalette();
      } else if (e.key === 'Escape') {
        document.getElementById('v2-cmd-backdrop')?.classList.remove('open');
        document.getElementById('v2-drawer-backdrop')?.classList.remove('open');
      }
    });

    const hashView = (location.hash || '').replace(/^#/, '').split('?')[0];
    if (hashView && document.getElementById(`view-${hashView}`)) {
      switchView(hashView);
    }
  }

  window.wrklSwitchView = switchView;
  window.wrklOpenDrawer = openActionDrawer;
  window.renderBrainView = renderBrainView;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountConsoleV2Shell);
  else mountConsoleV2Shell();
})();
