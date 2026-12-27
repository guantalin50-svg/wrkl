/* Workloom Studio — Linear-Grade To-Dos, Triage, Notes & Project Health Pulses
 *
 * 4 Horizons (Anti-Rot Architecture):
 *   1. Inbox / Triage     — Quick captures & mid-chat AI mentions waiting to be sorted
 *   2. Now · Short-Lived  — Active focus (top 10 non-private auto-injected into wl_context_get; 7d decay badge)
 *   3. Later · Long-Lived — Persistent parking lot (searchable via MCP, never bloats default prompt)
 *   4. Personal & Notes   — Private founder to-dos & rich Markdown notes (hidden from AI by default)
 *
 * Keyboard Shortcuts:
 *   C (anywhere)   Quick Capture Modal
 *   1 / 2 / 3 / 4  Switch Horizon Tab
 *   J / K          Select Next / Previous Item
 *   Space          Toggle Complete
 *   H              Focus Snooze Controls
 *   P              Toggle Pin to AI Context
 *   E              Promote Selected Item
 */
(() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  async function api(url, opts) {
    const r = await fetch(url, opts);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
    return d;
  }

  const BUCKETS = [
    { id: 'inbox', key: '1', label: 'Inbox / Triage', short: 'Inbox', desc: 'Quick captures & AI mentions waiting to be triaged.' },
    { id: 'now', key: '2', label: 'Now · Short-Lived', short: 'Now', desc: 'Active working items. Top 10 non-private auto-inject into AI context so nothing is forgotten across /compact.' },
    { id: 'later', key: '3', label: 'Later · Long-Lived', short: 'Later', desc: 'Persistent roadmap & parking lot. AI agents can search it on demand without bloating every prompt.' },
    { id: 'personal', key: '4', label: 'Personal & Notes', short: 'Personal', desc: 'Private founder to-dos & rich Markdown notes. Invisible to AI agents unless you explicitly share an item.' },
  ];

  const PRIORITY_META = {
    p0: { label: 'P0 · Urgent', cls: 'is-p0' },
    p1: { label: 'P1 · High', cls: 'is-p1' },
    p2: { label: 'P2 · Normal', cls: 'is-p2' },
    p3: { label: 'P3 · Low', cls: 'is-p3' },
  };

  const VIS_META = {
    ai_active: { label: 'AI Active · Context Injected', short: 'AI Active', cls: 'is-active' },
    ai_searchable: { label: 'AI Searchable (On Demand)', short: 'AI Searchable', cls: 'is-search' },
    private: { label: 'Private · Human Only', short: 'Private', cls: 'is-private' },
  };

  const PULSE_META = {
    on_track: { label: 'On Track', cls: 'is-good', dot: '#0F6B48' },
    at_risk: { label: 'At Risk', cls: 'is-warn', dot: '#D97706' },
    off_track: { label: 'Off Track', cls: 'is-bad', dot: '#DC2626' },
  };

  const state = {
    bucket: 'now',
    selectedId: null,
    search: '',
    customer: '',
    showSnoozed: false,
    showDone: false,
    todos: [],
    counts: { inbox: 0, now: 0, later: 0, personal: 0, snoozed: 0, stale: 0, done: 0, pilot: 0, openTotal: 0 },
    customers: [],
    projects: [],
    loading: false,
    savingId: null,
    submittingQuick: false,
  };

  function getActiveProjectId() {
    return window.wrklStore?.getProjectId?.() || 'all';
  }

  function relTime(iso) {
    if (!iso) return '';
    const ms = Date.now() - Date.parse(iso);
    if (!Number.isFinite(ms)) return '';
    const m = Math.floor(ms / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    const d = Math.floor(h / 24);
    return `${d}d ago`;
  }

  function fmtSnooze(item) {
    if (item.snoozeMode === 'next_wave') return 'Until Next Wave';
    if (!item.snoozedUntil) return '';
    const d = new Date(item.snoozedUntil);
    if (Number.isNaN(d.getTime())) return 'Snoozed';
    return `Until ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
  }

  function updateNavBadge(counts) {
    const el = document.getElementById('nav-badge-todos');
    if (!el || !counts) return;
    const active = Number(counts.inbox || 0) + Number(counts.now || 0);
    el.textContent = String(active || counts.openTotal || 0);
  }

  async function refreshProjectsCache() {
    try {
      const r = await api('/api/projects');
      state.projects = r.projects || [];
    } catch {}
  }

  async function fetchTodos({ keepSelection = true } = {}) {
    const pid = getActiveProjectId();
    const params = new URLSearchParams();
    params.set('bucket', state.bucket);
    params.set('status', state.showDone ? 'all' : 'open');
    if (pid && pid !== 'all') params.set('projectId', pid);
    if (state.customer) params.set('customer', state.customer);
    if (state.search.trim()) params.set('q', state.search.trim());
    if (state.showSnoozed) params.set('includeSnoozed', '1');

    state.loading = true;
    try {
      const data = await api(`/api/todos?${params.toString()}`);
      state.todos = data.todos || [];
      state.counts = data.counts || state.counts;
      state.customers = data.customers || [];
      updateNavBadge(state.counts);
      if (!keepSelection || (state.selectedId && !state.todos.some((t) => t.id === state.selectedId))) {
        state.selectedId = state.todos[0]?.id || null;
      } else if (!state.selectedId && state.todos.length) {
        state.selectedId = state.todos[0].id;
      }
    } finally {
      state.loading = false;
    }
  }

  function renderInspectorHtml(item) {
    if (!item) {
      return `
        <div class="td-inspector-empty">
          <div class="td-empty-icon">✓</div>
          <h3>Select an item or press <span class="v2-kbd">C</span> to capture</h3>
          <p class="muted">Keep short-lived focus in <strong>Now</strong> (auto-shared with AI so nothing drops across <code>/compact</code>), park roadmap items in <strong>Later</strong>, and keep private thoughts in <strong>Personal &amp; Notes</strong>.</p>
          <div class="td-kbd-grid">
            <div><span class="v2-kbd">C</span> Quick capture anywhere</div>
            <div><span class="v2-kbd">1–4</span> Switch horizon</div>
            <div><span class="v2-kbd">J / K</span> Navigate list</div>
            <div><span class="v2-kbd">Space</span> Mark done</div>
            <div><span class="v2-kbd">H</span> Snooze item</div>
            <div><span class="v2-kbd">P</span> Pin to AI context</div>
            <div><span class="v2-kbd">E</span> Promote to Story / CTO</div>
          </div>
        </div>
      `;
    }

    const vis = VIS_META[item.visibility] || VIS_META.ai_searchable;
    const isPrivate = item.visibility === 'private';
    const checklist = Array.isArray(item.checklist) ? item.checklist : [];
    const projOptions = [
      { id: 'all', name: 'All Projects (Global)' },
      ...state.projects.filter((p) => p.id !== 'all'),
    ];
    if (item.projectId && item.projectId !== 'all' && !projOptions.some((p) => p.id === item.projectId)) {
      projOptions.push({ id: item.projectId, name: item.projectId });
    }

    return `
      <div class="td-inspector-inner" data-id="${esc(item.id)}">
        <div class="td-insp-top">
          <div style="display:flex;align-items:center;gap:8px;min-width:0">
            <button type="button" class="td-check ${item.status === 'done' ? 'is-done' : ''}" id="td-insp-toggle-done" title="Toggle Done (Space)" aria-label="Toggle Done">
              ${item.status === 'done' ? '✓' : ''}
            </button>
            <span class="mono muted" style="font-size:11.5px;font-weight:600">${esc(item.id)}</span>
            <span class="td-vis-pill ${vis.cls}">${esc(vis.short)}</span>
            ${item.autoClosedByMerge ? `<span class="td-pill is-good">Auto-closed on merge${item.completedCommitSha ? ` @ ${esc(item.completedCommitSha.slice(0, 7))}` : ''}</span>` : ''}
            <span id="td-save-status" class="mono muted" style="font-size:11px;margin-left:4px"></span>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
            <button type="button" class="btn-secondary" id="td-open-doc" style="font-size:11.5px;padding:4px 9px">Docs Artboard ↗</button>
            <button type="button" class="btn-secondary" id="td-del-btn" style="font-size:11.5px;padding:4px 9px;color:var(--v2-bad) !important">Delete</button>
          </div>
        </div>

        ${item.isStale ? `
          <div class="td-stale-banner">
            <div>
              <strong>Aging in Now (${item.ageDays} days)</strong>
              <span>Keep it active, move it to Later, or mark done so AI context stays sharp.</span>
            </div>
            <div style="display:flex;gap:6px;flex-shrink:0;flex-wrap:wrap">
              <button type="button" class="btn-secondary" id="td-stale-fresh" style="font-size:11.5px;padding:4px 9px">Keep Fresh</button>
              <button type="button" class="btn-secondary" id="td-stale-later" style="font-size:11.5px;padding:4px 9px">Move to Later</button>
            </div>
          </div>
        ` : ''}

        ${item.isSnoozed ? `
          <div class="td-snooze-banner">
            <span><strong>Snoozed</strong> · ${esc(fmtSnooze(item))}</span>
            <button type="button" class="btn-secondary" id="td-unsnooze-btn" style="font-size:11.5px;padding:3px 9px">Unsnooze Now</button>
          </div>
        ` : ''}

        <input id="td-edit-title" class="td-title-input" value="${esc(item.title)}" placeholder="Title…" />

        <div class="td-meta-grid">
          <label class="td-field">
            <span>Horizon</span>
            <select id="td-edit-bucket" class="v2-input">
              ${BUCKETS.map((b) => `<option value="${b.id}" ${item.bucket === b.id ? 'selected' : ''}>${esc(b.label)}</option>`).join('')}
            </select>
          </label>
          <label class="td-field">
            <span>Priority</span>
            <select id="td-edit-priority" class="v2-input">
              ${Object.entries(PRIORITY_META).map(([k, v]) => `<option value="${k}" ${item.priority === k ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}
            </select>
          </label>
          <label class="td-field">
            <span>AI Visibility</span>
            <select id="td-edit-vis" class="v2-input">
              <option value="ai_active" ${item.visibility === 'ai_active' ? 'selected' : ''}>AI Active · Injected when in Now</option>
              <option value="ai_searchable" ${item.visibility === 'ai_searchable' ? 'selected' : ''}>AI Searchable · On demand via MCP</option>
              <option value="private" ${item.visibility === 'private' ? 'selected' : ''}>Private · Hidden from AI</option>
            </select>
          </label>
          <label class="td-field">
            <span>Project</span>
            <select id="td-edit-project" class="v2-input">
              ${projOptions.map((p) => `<option value="${esc(p.id)}" ${(item.projectId || 'all') === p.id ? 'selected' : ''}>${esc(p.name || p.id)}</option>`).join('')}
            </select>
          </label>
          <label class="td-field">
            <span>Customer / Pilot Tag</span>
            <input id="td-edit-customer" class="v2-input" value="${esc(item.customer || '')}" placeholder="e.g. Pilot · Acme Agency" />
          </label>
          <label class="td-field">
            <span>Linked Task (Auto-Closes on Merge)</span>
            <input id="td-edit-linked-task" class="v2-input mono" value="${esc(item.linkedTaskId || '')}" placeholder="e.g. S-abc123-T1" />
          </label>
        </div>

        <div class="td-pin-row">
          <label class="td-pin-toggle ${isPrivate ? 'is-disabled' : ''}">
            <input type="checkbox" id="td-edit-pin" ${item.pinnedToContext && !isPrivate ? 'checked' : ''} ${isPrivate ? 'disabled' : ''} />
            <span><strong>Pin to AI Context</strong> — stays at top of <code>wl_context_get</code> across <code>/compact</code></span>
          </label>
          ${isPrivate ? '<span class="muted" style="font-size:11px">Switch visibility off Private to pin.</span>' : ''}
        </div>

        <!-- Sub-Checklist -->
        <div class="td-section">
          <div class="td-section-head">
            <strong>Sub-Checklist</strong>
            <span class="mono muted" style="font-size:11px">${item.checklistDone}/${item.checklistTotal} done</span>
          </div>
          <div class="td-checklist" id="td-checklist-list">
            ${checklist.map((c, idx) => `
              <div class="td-chk-row ${c.done ? 'is-done' : ''}" data-chk-idx="${idx}">
                <input type="checkbox" class="td-chk-box" data-chk-idx="${idx}" ${c.done ? 'checked' : ''} />
                <span class="td-chk-text">${esc(c.text)}</span>
                <button type="button" class="td-chk-del" data-chk-idx="${idx}" title="Remove step">×</button>
              </div>
            `).join('')}
          </div>
          <form id="td-chk-add-form" class="td-chk-add">
            <input id="td-chk-add-input" class="v2-input" placeholder="+ Add sub-step and press Enter…" />
            <button type="submit" class="btn-secondary" style="font-size:12px;padding:5px 10px">Add</button>
          </form>
        </div>

        <!-- Rich Markdown Notes -->
        <div class="td-section">
          <div class="td-section-head">
            <strong>Notes (Markdown)</strong>
            <span class="muted" style="font-size:11px">Auto-saves · preview formatted in Docs Artboard</span>
          </div>
          <textarea id="td-edit-body" class="td-notes-area" rows="7" placeholder="Capture context, decisions, links, reproduction steps, or scratchpad notes…">${esc(item.body || '')}</textarea>
        </div>

        <!-- Snooze Bar -->
        <div class="td-section" id="td-snooze-section">
          <div class="td-section-head">
            <strong>Snooze</strong>
            <span class="muted" style="font-size:11px">Hide until ready — auto-resurfaces on time or on wave merge</span>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn-secondary td-snooze-btn" data-preset="tomorrow" style="font-size:11.5px;padding:4px 10px">Tomorrow 9am</button>
            <button type="button" class="btn-secondary td-snooze-btn" data-preset="3d" style="font-size:11.5px;padding:4px 10px">3 Days</button>
            <button type="button" class="btn-secondary td-snooze-btn" data-preset="1w" style="font-size:11.5px;padding:4px 10px">Next Week</button>
            <button type="button" class="btn-secondary td-snooze-btn" data-preset="next_wave" style="font-size:11.5px;padding:4px 10px">Next Wave</button>
            ${item.isSnoozed ? '<button type="button" class="btn-secondary td-snooze-btn" data-preset="clear" style="font-size:11.5px;padding:4px 10px">Clear Snooze</button>' : ''}
          </div>
        </div>

        <!-- Promotion Bar -->
        <div class="td-promote-bar">
          <button type="button" class="btn-primary td-promote-btn" data-target="story">Promote to Engineering Story →</button>
          <button type="button" class="btn-secondary td-promote-btn" data-target="cto">Send to CTO</button>
          ${item.bucket !== 'now' ? '<button type="button" class="btn-secondary td-promote-btn" data-target="now">Move to Now</button>' : ''}
          ${item.bucket !== 'later' ? '<button type="button" class="btn-secondary td-promote-btn" data-target="later">Park in Later</button>' : ''}
        </div>

        <div class="td-insp-foot muted mono">
          <span>Source: ${esc(item.sourceAgent || 'founder')}</span>
          <span>Created ${esc(relTime(item.createdAt))}</span>
          <span>Updated ${esc(relTime(item.updatedAt))}</span>
          ${item.linkedStoryId ? `<span>Story: ${esc(item.linkedStoryId)}</span>` : ''}
        </div>
      </div>
    `;
  }

  function renderRowHtml(t) {
    const selected = t.id === state.selectedId;
    const prio = PRIORITY_META[t.priority] || PRIORITY_META.p2;
    const vis = VIS_META[t.visibility] || VIS_META.ai_searchable;
    return `
      <div class="td-row ${selected ? 'is-selected' : ''} ${t.status === 'done' ? 'is-done' : ''}" data-todo-id="${esc(t.id)}" role="button" tabindex="0">
        <button type="button" class="td-check ${t.status === 'done' ? 'is-done' : ''}" data-check-id="${esc(t.id)}" aria-label="Toggle complete">
          ${t.status === 'done' ? '✓' : ''}
        </button>
        <span class="td-prio-dot ${prio.cls}" title="${esc(prio.label)}"></span>
        <div class="td-row-main">
          <div class="td-row-title">${esc(t.title)}</div>
          <div class="td-row-meta">
            <span class="mono">${esc(t.id)}</span>
            ${t.pinnedToContext && t.visibility !== 'private' ? '<span class="td-pill is-accent">Pinned to AI</span>' : ''}
            ${t.visibility === 'private' ? '<span class="td-pill is-private">Private</span>' : ''}
            ${t.customer ? `<span class="td-pill is-pilot">${esc(t.customer)}</span>` : ''}
            ${t.checklistTotal > 0 ? `<span class="td-pill">${t.checklistDone}/${t.checklistTotal} steps</span>` : ''}
            ${t.isStale ? `<span class="td-pill is-warn">${t.ageDays}d stale</span>` : ''}
            ${t.isSnoozed ? `<span class="td-pill is-snooze">${esc(fmtSnooze(t))}</span>` : ''}
            ${t.linkedTaskId ? `<span class="td-pill ${t.autoClosedByMerge ? 'is-good' : ''}">${t.autoClosedByMerge ? 'Merged ✓' : esc(t.linkedTaskId)}</span>` : ''}
            ${t.projectId && t.projectId !== 'all' ? `<span class="mono">${esc(t.projectId)}</span>` : ''}
            <span class="td-row-time">${esc(relTime(t.updatedAt))}</span>
          </div>
        </div>
      </div>
    `;
  }

  function paintView() {
    const root = document.getElementById('todos-root');
    if (!root) return;
    const activeBucketMeta = BUCKETS.find((b) => b.id === state.bucket) || BUCKETS[1];
    const selectedItem = state.todos.find((t) => t.id === state.selectedId) || null;
    const c = state.counts || {};

    root.innerHTML = `
      <div class="td-head">
        <div>
          <div class="eyebrow">Anti-Rot Workspace Memory</div>
          <h1 style="margin:3px 0 4px;font-size:22px;letter-spacing:-0.025em">To-Dos &amp; Notes</h1>
          <p class="v2-lead" style="margin:0">${esc(activeBucketMeta.desc)}</p>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <button type="button" class="btn-primary" id="td-new-btn">+ New Item <span class="v2-kbd" style="margin-left:5px;background:rgba(255,255,255,.18);color:#fff;border-color:transparent">C</span></button>
        </div>
      </div>

      <div class="td-toolbar">
        <div class="td-bucket-tabs" role="tablist">
          ${BUCKETS.map((b) => `
            <button type="button" role="tab" class="td-bucket-tab ${state.bucket === b.id ? 'active' : ''}" data-bucket="${b.id}">
              <span class="td-b-key">${b.key}</span>
              <span>${esc(b.label)}</span>
              <span class="td-b-count">${Number(c[b.id] || 0)}</span>
            </button>
          `).join('')}
        </div>

        <div class="td-filters">
          <input id="td-search-in" class="v2-input td-search" type="search" value="${esc(state.search)}" placeholder="Filter title, notes, task ID…" />
          <select id="td-customer-filter" class="v2-input td-cust-sel" aria-label="Filter by Pilot or Customer">
            <option value="">All Customers / Pilots (${Number(c.pilot || 0)})</option>
            <option value="__any__" ${state.customer === '__any__' ? 'selected' : ''}>Any Pilot / Customer</option>
            ${state.customers.map((cust) => `<option value="${esc(cust)}" ${state.customer === cust ? 'selected' : ''}>${esc(cust)}</option>`).join('')}
          </select>
          <button type="button" class="btn-secondary td-chip-btn ${state.showSnoozed ? 'is-on' : ''}" id="td-toggle-snoozed">
            Snoozed (${Number(c.snoozed || 0)})
          </button>
          <button type="button" class="btn-secondary td-chip-btn ${state.showDone ? 'is-on' : ''}" id="td-toggle-done">
            Done (${Number(c.done || 0)})
          </button>
        </div>
      </div>

      <div class="td-split">
        <div class="td-list-pane">
          <form id="td-inline-add" class="td-inline-add">
            <input id="td-inline-input" class="td-inline-input" placeholder="Add to ${esc(activeBucketMeta.short)} and press Enter… (private by default in Personal)" autocomplete="off" />
            <select id="td-inline-prio" class="td-inline-prio" aria-label="Priority">
              <option value="p1">P1</option>
              <option value="p2" selected>P2</option>
              <option value="p0">P0</option>
              <option value="p3">P3</option>
            </select>
            <button type="submit" class="btn-primary" id="td-inline-submit" style="font-size:12px;padding:6px 12px">Add</button>
          </form>
          <div class="td-rows" id="td-rows-list">
            ${state.todos.length
              ? state.todos.map(renderRowHtml).join('')
              : `<div class="td-list-empty">
                  <strong>Nothing in ${esc(activeBucketMeta.label)}</strong>
                  <span>Type above and press Enter, or press <span class="v2-kbd">C</span> anywhere in Studio to capture an item.</span>
                </div>`}
          </div>
        </div>

        <aside class="td-inspector" id="td-inspector-pane">
          ${renderInspectorHtml(selectedItem)}
        </aside>
      </div>
    `;

    bindEvents(root, selectedItem);
  }

  function showSavedStatus(text) {
    const el = document.getElementById('td-save-status');
    if (!el) return;
    el.textContent = text;
    if (text === 'Saved') {
      setTimeout(() => { if (el.textContent === 'Saved') el.textContent = ''; }, 1400);
    }
  }

  async function patchSelected(id, patch, { rerenderList = true } = {}) {
    showSavedStatus('Saving…');
    try {
      const r = await api(`/api/todos/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      showSavedStatus('Saved');
      if (rerenderList) {
        await fetchTodos({ keepSelection: true });
        paintView();
      } else if (r?.todo) {
        const idx = state.todos.findIndex((t) => t.id === id);
        if (idx >= 0) state.todos[idx] = r.todo;
      }
      return r?.todo;
    } catch (err) {
      showSavedStatus('');
      window.wrklUI?.toast(err.message || 'Save failed', 'error');
      return null;
    }
  }

  async function toggleTodoDone(id) {
    const item = state.todos.find((t) => t.id === id);
    if (!item || state.savingId === id) return;
    state.savingId = id;
    try {
      const reopen = item.status === 'done';
      await api(`/api/todos/${encodeURIComponent(id)}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reopen, actor: 'founder' }),
      });
      window.wrklUI?.toast(reopen ? `Reopened ${id}` : `Completed ${id} ✓`);
      await fetchTodos({ keepSelection: true });
      paintView();
    } catch (err) {
      window.wrklUI?.toast(err.message || 'Failed to update status', 'error');
    } finally {
      state.savingId = null;
    }
  }

  function bindEvents(root, selectedItem) {
    root.querySelector('#td-new-btn')?.addEventListener('click', () => openQuickTodoModal({ bucket: state.bucket }));

    root.querySelectorAll('.td-bucket-tab').forEach((btn) => {
      btn.addEventListener('click', async () => {
        state.bucket = btn.dataset.bucket;
        state.selectedId = null;
        await fetchTodos({ keepSelection: false });
        paintView();
      });
    });

    let searchTimer = null;
    root.querySelector('#td-search-in')?.addEventListener('input', (e) => {
      state.search = e.target.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(async () => {
        await fetchTodos({ keepSelection: true });
        paintView();
        const s = document.getElementById('td-search-in');
        if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
      }, 180);
    });

    root.querySelector('#td-customer-filter')?.addEventListener('change', async (e) => {
      state.customer = e.target.value;
      await fetchTodos({ keepSelection: true });
      paintView();
    });

    root.querySelector('#td-toggle-snoozed')?.addEventListener('click', async () => {
      state.showSnoozed = !state.showSnoozed;
      await fetchTodos({ keepSelection: true });
      paintView();
    });

    root.querySelector('#td-toggle-done')?.addEventListener('click', async () => {
      state.showDone = !state.showDone;
      await fetchTodos({ keepSelection: true });
      paintView();
    });

    // Inline quick add
    root.querySelector('#td-inline-add')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (state.submittingQuick) return;
      const inp = root.querySelector('#td-inline-input');
      const prio = root.querySelector('#td-inline-prio')?.value || 'p2';
      const title = inp?.value.trim();
      if (!title) return;
      state.submittingQuick = true;
      const submitBtn = root.querySelector('#td-inline-submit');
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Adding…'; }
      try {
        const res = await api('/api/todos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            bucket: state.bucket,
            priority: prio,
            projectId: getActiveProjectId(),
            customer: state.customer && state.customer !== '__any__' ? state.customer : '',
          }),
        });
        if (res.duplicateWarning) window.wrklUI?.toast(res.duplicateWarning, 'warn');
        else window.wrklUI?.toast(`Added to ${state.bucket} ✓`);
        state.selectedId = res.todo?.id || null;
        await fetchTodos({ keepSelection: true });
        paintView();
        document.getElementById('td-inline-input')?.focus();
      } catch (err) {
        window.wrklUI?.toast(err.message || 'Could not add item', 'error');
      } finally {
        state.submittingQuick = false;
      }
    });

    // Row selection & checkbox
    root.querySelectorAll('.td-row').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('.td-check')) return;
        state.selectedId = row.dataset.todoId;
        paintView();
      });
    });

    root.querySelectorAll('.td-check[data-check-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleTodoDone(btn.dataset.checkId);
      });
    });

    if (!selectedItem) return;
    const sid = selectedItem.id;

    root.querySelector('#td-insp-toggle-done')?.addEventListener('click', () => toggleTodoDone(sid));

    root.querySelector('#td-open-doc')?.addEventListener('click', () => {
      const url = `/api/todos/${encodeURIComponent(sid)}/doc`;
      if (window.wrklUI?.openDocArtboard) window.wrklUI.openDocArtboard({ title: selectedItem.title, url });
      else window.open(url, '_blank', 'noopener');
    });

    root.querySelector('#td-del-btn')?.addEventListener('click', () => {
      const doDelete = async () => {
        try {
          await api(`/api/todos/${encodeURIComponent(sid)}`, { method: 'DELETE' });
          window.wrklUI?.toast('Deleted');
          state.selectedId = null;
          await fetchTodos({ keepSelection: false });
          paintView();
        } catch (err) {
          window.wrklUI?.toast(err.message || 'Delete failed', 'error');
        }
      };
      if (window.wrklUI?.openConfirm) {
        window.wrklUI.openConfirm({
          title: 'Delete item?',
          message: `Permanently delete "${selectedItem.title}"?`,
          confirmLabel: 'Delete',
          danger: true,
          onConfirm: doDelete,
        });
      } else if (confirm(`Delete "${selectedItem.title}"?`)) {
        doDelete();
      }
    });

    root.querySelector('#td-stale-fresh')?.addEventListener('click', () => patchSelected(sid, { keepFresh: true }));
    root.querySelector('#td-stale-later')?.addEventListener('click', () => patchSelected(sid, { bucket: 'later' }));
    root.querySelector('#td-unsnooze-btn')?.addEventListener('click', async () => {
      await api(`/api/todos/${encodeURIComponent(sid)}/snooze`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ preset: 'clear' }) });
      window.wrklUI?.toast('Unsnoozed');
      await fetchTodos({ keepSelection: true });
      paintView();
    });

    // Title & Notes auto-save
    const titleEl = root.querySelector('#td-edit-title');
    titleEl?.addEventListener('blur', () => {
      const v = titleEl.value.trim();
      if (v && v !== selectedItem.title) patchSelected(sid, { title: v });
    });
    titleEl?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); titleEl.blur(); }
    });

    const bodyEl = root.querySelector('#td-edit-body');
    let bodyTimer = null;
    bodyEl?.addEventListener('input', () => {
      clearTimeout(bodyTimer);
      bodyTimer = setTimeout(() => {
        if (bodyEl.value !== (selectedItem.body || '')) {
          selectedItem.body = bodyEl.value;
          patchSelected(sid, { body: bodyEl.value }, { rerenderList: false });
        }
      }, 650);
    });
    bodyEl?.addEventListener('blur', () => {
      clearTimeout(bodyTimer);
      if (bodyEl.value !== (selectedItem.body || '')) {
        selectedItem.body = bodyEl.value;
        patchSelected(sid, { body: bodyEl.value }, { rerenderList: false });
      }
    });

    root.querySelector('#td-edit-bucket')?.addEventListener('change', (e) => patchSelected(sid, { bucket: e.target.value }));
    root.querySelector('#td-edit-priority')?.addEventListener('change', (e) => patchSelected(sid, { priority: e.target.value }));
    root.querySelector('#td-edit-vis')?.addEventListener('change', (e) => patchSelected(sid, { visibility: e.target.value }));
    root.querySelector('#td-edit-project')?.addEventListener('change', (e) => patchSelected(sid, { projectId: e.target.value }));
    root.querySelector('#td-edit-customer')?.addEventListener('blur', (e) => {
      const v = e.target.value.trim();
      if (v !== (selectedItem.customer || '')) patchSelected(sid, { customer: v });
    });
    root.querySelector('#td-edit-linked-task')?.addEventListener('blur', (e) => {
      const v = e.target.value.trim();
      if (v !== (selectedItem.linkedTaskId || '')) patchSelected(sid, { linkedTaskId: v || null });
    });
    root.querySelector('#td-edit-pin')?.addEventListener('change', (e) => patchSelected(sid, { pinnedToContext: e.target.checked }));

    // Checklist toggles, deletes, adds
    root.querySelectorAll('.td-chk-box').forEach((cb) => {
      cb.addEventListener('change', () => {
        const idx = Number(cb.dataset.chkIdx);
        const next = (selectedItem.checklist || []).map((c, i) => (i === idx ? { ...c, done: cb.checked } : c));
        patchSelected(sid, { checklist: next });
      });
    });
    root.querySelectorAll('.td-chk-del').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.chkIdx);
        const next = (selectedItem.checklist || []).filter((_, i) => i !== idx);
        patchSelected(sid, { checklist: next });
      });
    });
    root.querySelector('#td-chk-add-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = root.querySelector('#td-chk-add-input');
      const text = inp?.value.trim();
      if (!text) return;
      const next = [...(selectedItem.checklist || []), { text, done: false }];
      patchSelected(sid, { checklist: next });
    });

    // Snooze buttons
    root.querySelectorAll('.td-snooze-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (btn.disabled) return;
        btn.disabled = true;
        try {
          const preset = btn.dataset.preset;
          await api(`/api/todos/${encodeURIComponent(sid)}/snooze`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ preset }),
          });
          window.wrklUI?.toast(preset === 'clear' ? 'Unsnoozed' : `Snoozed (${btn.textContent.trim()})`);
          await fetchTodos({ keepSelection: true });
          paintView();
        } catch (err) {
          window.wrklUI?.toast(err.message || 'Snooze failed', 'error');
        }
      });
    });

    // Promote buttons
    root.querySelectorAll('.td-promote-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (btn.disabled) return;
        const target = btn.dataset.target;
        const origText = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'Working…';
        try {
          const res = await api(`/api/todos/${encodeURIComponent(sid)}/promote`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ target, projectId: selectedItem.projectId && selectedItem.projectId !== 'all' ? selectedItem.projectId : undefined }),
          });
          if (target === 'story') window.wrklUI?.toast(`Promoted to Story ${res.story?.id || ''} (linked for auto-close) ✓`);
          else if (target === 'cto') window.wrklUI?.toast('Sent to CTO inbox ✓');
          else window.wrklUI?.toast(`Moved to ${target} ✓`);
          await fetchTodos({ keepSelection: true });
          paintView();
        } catch (err) {
          window.wrklUI?.toast(err.message || 'Promote failed', 'error');
          btn.disabled = false;
          btn.textContent = origText;
        }
      });
    });
  }

  // ─── Global Quick Capture Modal (C anywhere, Cmd+K `todo:`, or "Park in To-Dos") ───
  function openQuickTodoModal(prefill = {}) {
    const defaultBucket = prefill.bucket || (document.getElementById('view-todos')?.classList.contains('active') ? state.bucket : 'inbox');
    const defaultProj = prefill.projectId || getActiveProjectId();
    const projOptions = [{ id: 'all', name: 'All Projects (Global)' }, ...state.projects.filter((p) => p.id !== 'all')];
    if (defaultProj && defaultProj !== 'all' && !projOptions.some((p) => p.id === defaultProj)) {
      projOptions.push({ id: defaultProj, name: defaultProj });
    }

    const bodyHtml = `
      <form id="td-quick-form" style="display:flex;flex-direction:column;gap:11px">
        <div id="td-quick-dup-warn" class="td-stale-banner" style="display:none"></div>
        <label class="td-field">
          <span>What needs to be remembered or done?</span>
          <input id="td-q-title" class="v2-input" required placeholder="e.g. Fix Attio sidebar hover tooltip for Pilot Acme" value="${esc(prefill.title || '')}" />
        </label>
        <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">
          <label class="td-field">
            <span>Horizon</span>
            <select id="td-q-bucket" class="v2-input">
              ${BUCKETS.map((b) => `<option value="${b.id}" ${defaultBucket === b.id ? 'selected' : ''}>${esc(b.label)}</option>`).join('')}
            </select>
          </label>
          <label class="td-field">
            <span>Priority</span>
            <select id="td-q-priority" class="v2-input">
              <option value="p0" ${prefill.priority === 'p0' ? 'selected' : ''}>P0 · Urgent</option>
              <option value="p1" ${prefill.priority === 'p1' ? 'selected' : ''}>P1 · High</option>
              <option value="p2" ${!prefill.priority || prefill.priority === 'p2' ? 'selected' : ''}>P2 · Normal</option>
              <option value="p3" ${prefill.priority === 'p3' ? 'selected' : ''}>P3 · Low</option>
            </select>
          </label>
          <label class="td-field">
            <span>Project</span>
            <select id="td-q-project" class="v2-input">
              ${projOptions.map((p) => `<option value="${esc(p.id)}" ${defaultProj === p.id ? 'selected' : ''}>${esc(p.name || p.id)}</option>`).join('')}
            </select>
          </label>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <label class="td-field">
            <span>Customer / Pilot Tag (optional)</span>
            <input id="td-q-customer" class="v2-input" placeholder="e.g. Pilot · Acme Agency" value="${esc(prefill.customer || '')}" />
          </label>
          <label class="td-field">
            <span>AI Visibility</span>
            <select id="td-q-vis" class="v2-input">
              <option value="">Auto (Private in Personal, AI in Now/Inbox)</option>
              <option value="ai_active">AI Active · Inject into context</option>
              <option value="ai_searchable">AI Searchable · On demand</option>
              <option value="private">Private · Human Only</option>
            </select>
          </label>
        </div>
        <label class="td-field">
          <span>Notes (Markdown, optional)</span>
          <textarea id="td-q-body" class="v2-input" rows="4" placeholder="Context, links, acceptance notes…">${esc(prefill.body || '')}</textarea>
        </label>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px">
          <button type="button" class="btn-secondary" id="td-q-cancel">Cancel</button>
          <button type="submit" class="btn-primary" id="td-q-submit">Save to To-Dos</button>
        </div>
      </form>
    `;

    if (window.wrklUI?.openModal) {
      window.wrklUI.openModal({
        title: prefill.modalTitle || 'Quick Capture · To-Do or Note',
        subtitle: 'Press C anytime in Studio · Personal notes stay private unless shared',
        bodyHtml,
        onMount: (el, close) => {
          const titleInp = el.querySelector('#td-q-title');
          setTimeout(() => titleInp?.focus(), 20);
          el.querySelector('#td-q-cancel')?.addEventListener('click', close);
          el.querySelector('#td-quick-form')?.addEventListener('submit', async (ev) => {
            ev.preventDefault();
            const btn = el.querySelector('#td-q-submit');
            if (btn.disabled) return;
            const title = titleInp.value.trim();
            if (!title) return;
            btn.disabled = true;
            btn.textContent = 'Saving…';
            try {
              const bucket = el.querySelector('#td-q-bucket').value;
              const vis = el.querySelector('#td-q-vis').value || undefined;
              const res = await api('/api/todos', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  title,
                  bucket,
                  priority: el.querySelector('#td-q-priority').value,
                  projectId: el.querySelector('#td-q-project').value,
                  customer: el.querySelector('#td-q-customer').value.trim(),
                  body: el.querySelector('#td-q-body').value,
                  ...(vis ? { visibility: vis } : {}),
                  sourceRef: prefill.sourceRef || null,
                }),
              });
              close();
              if (res.duplicateWarning) window.wrklUI?.toast(res.duplicateWarning, 'warn');
              else window.wrklUI?.toast(`Saved to ${bucket} ✓`);
              state.bucket = bucket;
              state.selectedId = res.todo?.id || null;
              await fetchTodos({ keepSelection: true });
              if (document.getElementById('view-todos')?.classList.contains('active')) paintView();
            } catch (err) {
              btn.disabled = false;
              btn.textContent = 'Save to To-Dos';
              window.wrklUI?.toast(err.message || 'Save failed', 'error');
            }
          });
        },
      });
    }
  }

  // ─── Project Health Pulses Strip (Overview `#view-home`) ───
  function openPulseModal(row, onSaved) {
    const cur = row.pulse || {};
    const bodyHtml = `
      <form id="pulse-edit-form" style="display:flex;flex-direction:column;gap:11px">
        <div class="td-field">
          <span>Health Status</span>
          <div style="display:flex;gap:8px;flex-wrap:wrap" id="pulse-status-pills">
            ${Object.entries(PULSE_META).map(([k, m]) => `
              <label class="pulse-radio ${(cur.status || 'on_track') === k ? 'is-active' : ''}" data-st="${k}">
                <input type="radio" name="pulseStatus" value="${k}" ${(cur.status || 'on_track') === k ? 'checked' : ''} />
                <span class="pulse-dot" style="background:${m.dot}"></span>
                <span>${m.label}</span>
              </label>
            `).join('')}
          </div>
        </div>
        <label class="td-field">
          <span>Summary (1–2 crisp sentences)</span>
          <textarea id="pulse-summary" class="v2-input" rows="3" required placeholder="What shipped, what is on track, or what needs attention?">${esc(cur.summary || '')}</textarea>
        </label>
        <label class="td-field">
          <span>Next Milestone</span>
          <input id="pulse-milestone" class="v2-input" value="${esc(cur.nextMilestone || '')}" placeholder="e.g. Wave 2 E2E green & staging deploy" />
        </label>
        <label class="td-field">
          <span>Blockers (one per line, optional)</span>
          <textarea id="pulse-blockers" class="v2-input" rows="2" placeholder="Leave empty if clear…">${esc((cur.blockers || []).join('\n'))}</textarea>
        </label>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px">
          <button type="button" class="btn-secondary" id="pulse-cancel">Cancel</button>
          <button type="submit" class="btn-primary" id="pulse-submit">Save Project Pulse</button>
        </div>
      </form>
    `;

    window.wrklUI?.openModal({
      title: `Project Health Pulse · ${row.projectName || row.projectId}`,
      subtitle: 'Visible on Studio Overview and injected into project AI context',
      bodyHtml,
      onMount: (el, close) => {
        el.querySelectorAll('.pulse-radio input').forEach((r) => {
          r.addEventListener('change', () => {
            el.querySelectorAll('.pulse-radio').forEach((lbl) => lbl.classList.toggle('is-active', lbl.dataset.st === r.value));
          });
        });
        el.querySelector('#pulse-cancel')?.addEventListener('click', close);
        el.querySelector('#pulse-edit-form')?.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          const btn = el.querySelector('#pulse-submit');
          if (btn.disabled) return;
          const summary = el.querySelector('#pulse-summary').value.trim();
          if (!summary) return;
          btn.disabled = true;
          btn.textContent = 'Saving…';
          try {
            const status = el.querySelector('input[name="pulseStatus"]:checked')?.value || 'on_track';
            const blockers = el.querySelector('#pulse-blockers').value.split('\n').map((s) => s.trim()).filter(Boolean);
            await api('/api/project-pulses', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                projectId: row.projectId,
                status,
                summary,
                nextMilestone: el.querySelector('#pulse-milestone').value.trim(),
                blockers,
                author: 'founder',
              }),
            });
            close();
            window.wrklUI?.toast(`Updated pulse for ${row.projectName || row.projectId} ✓`);
            if (typeof onSaved === 'function') onSaved();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Save Project Pulse';
            window.wrklUI?.toast(err.message || 'Could not save pulse', 'error');
          }
        });
      },
    });
  }

  let showAllPulses = false;

  async function renderProjectPulsesStrip(containerId, projectId = 'all') {
    const host = document.getElementById(containerId);
    if (!host) return;
    try {
      const q = projectId && projectId !== 'all' ? `?projectId=${encodeURIComponent(projectId)}` : '';
      const [pulseRes, todoRes] = await Promise.all([
        api(`/api/project-pulses${q}`).catch(() => ({ pulses: [] })),
        api(`/api/todos?bucket=all&status=open${projectId && projectId !== 'all' ? `&projectId=${encodeURIComponent(projectId)}` : ''}`).catch(() => ({ counts: null })),
      ]);
      if (todoRes?.counts) updateNavBadge(todoRes.counts);
      const allRows = (pulseRes.pulses || []).filter((r) => r.projectId !== 'default' || (pulseRes.pulses || []).length === 1);
      if (!allRows.length) {
        host.innerHTML = '';
        return;
      }
      const activeOnly = allRows.filter((r) => r.isActive || r.openTasks > 0 || r.pulse);
      const baseVisible = (projectId && projectId !== 'all')
        ? allRows
        : (activeOnly.length ? activeOnly : allRows.slice(-3));
      const rows = showAllPulses ? allRows : baseVisible.slice(0, 4);
      const hiddenCount = Math.max(0, allRows.length - rows.length);

      host.innerHTML = `
        <div class="pulse-strip">
          <div class="pulse-strip-head">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <strong style="font-size:13px">Project Health Pulses</strong>
              <span class="muted" style="font-size:11.5px">${projectId === 'all' ? `${activeOnly.length || rows.length} active track${(activeOnly.length || rows.length) === 1 ? '' : 's'}` : esc(projectId)}</span>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              ${(hiddenCount > 0 || showAllPulses) && (!projectId || projectId === 'all') ? `
                <button type="button" class="btn-secondary" id="pulse-toggle-all" style="font-size:11.5px;padding:4px 9px">
                  ${showAllPulses ? 'Active Only' : `All ${allRows.length} Projects`}
                </button>
              ` : ''}
              <button type="button" class="btn-secondary" id="pulse-open-todos-btn" style="font-size:11.5px;padding:4px 10px">
                To-Dos &amp; Notes (${Number(todoRes?.counts?.now || 0)} Now · ${Number(todoRes?.counts?.inbox || 0)} Inbox) →
              </button>
            </div>
          </div>
          <div class="pulse-grid">
            ${rows.map((r, idx) => {
              const p = r.pulse;
              const meta = p ? (PULSE_META[p.status] || PULSE_META.on_track) : null;
              return `
                <div class="pulse-card" data-pulse-idx="${idx}">
                  <div class="pulse-card-top">
                    <strong class="pulse-proj">${esc(r.projectName || r.projectId)}</strong>
                    ${meta
                      ? `<span class="pulse-badge ${meta.cls}"><i style="background:${meta.dot}"></i>${meta.label}</span>`
                      : (r.openTasks > 0 ? `<span class="pulse-badge is-none">${r.openTasks} open</span>` : '<span class="pulse-badge is-none">No pulse yet</span>')}
                  </div>
                  <p class="pulse-summary">${p ? esc(p.summary) : 'Click Update to record status, blockers, and next milestone.'}</p>
                  <div class="pulse-card-foot">
                    <span class="muted" style="font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
                      ${p?.nextMilestone ? `Next: ${esc(p.nextMilestone)}` : (p ? `Updated ${esc(relTime(p.updatedAt))}` : (r.activeWave ? `Wave ${r.activeWave} active` : 'Ready for check-in'))}
                    </span>
                    <button type="button" class="pulse-edit-btn" data-pulse-idx="${idx}">Update</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
      host.querySelector('#pulse-toggle-all')?.addEventListener('click', () => {
        showAllPulses = !showAllPulses;
        renderProjectPulsesStrip(containerId, projectId);
      });
      host.querySelector('#pulse-open-todos-btn')?.addEventListener('click', () => window.wrklSwitchView?.('todos'));
      host.querySelectorAll('.pulse-edit-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const row = rows[Number(btn.dataset.pulseIdx)];
          if (row) openPulseModal(row, () => renderProjectPulsesStrip(containerId, projectId));
        });
      });
    } catch {
      host.innerHTML = '';
    }
  }

  // ─── Keyboard Shortcuts (Global `C` + Linear View Navigation) ───
  document.addEventListener('keydown', (e) => {
    const tag = (e.target?.tagName || '').toLowerCase();
    const inInput = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable;
    if (inInput || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.querySelector('.v2-modal-backdrop.open, .v2-drawer-backdrop.open, #v4-doc-backdrop.open')) return;

    const k = e.key.toLowerCase();
    // Global Quick Capture (`C` from ANY view in Studio!)
    if (k === 'c') {
      e.preventDefault();
      openQuickTodoModal();
      return;
    }

    // View-specific Linear shortcuts when To-Dos & Notes is active
    if (!document.getElementById('view-todos')?.classList.contains('active')) return;

    if (['1', '2', '3', '4'].includes(e.key)) {
      const idx = Number(e.key) - 1;
      if (BUCKETS[idx]) {
        e.preventDefault();
        state.bucket = BUCKETS[idx].id;
        state.selectedId = null;
        fetchTodos({ keepSelection: false }).then(paintView);
      }
      return;
    }

    if ((k === 'j' || k === 'k') && state.todos.length) {
      e.preventDefault();
      const curIdx = Math.max(0, state.todos.findIndex((t) => t.id === state.selectedId));
      const nextIdx = k === 'j' ? Math.min(state.todos.length - 1, curIdx + 1) : Math.max(0, curIdx - 1);
      state.selectedId = state.todos[nextIdx].id;
      paintView();
      return;
    }

    if (e.key === ' ' && state.selectedId) {
      e.preventDefault();
      toggleTodoDone(state.selectedId);
      return;
    }

    if (k === 'h' && state.selectedId) {
      e.preventDefault();
      const sec = document.getElementById('td-snooze-section');
      sec?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      sec?.querySelector('.td-snooze-btn')?.focus();
      return;
    }

    if (k === 'p' && state.selectedId) {
      e.preventDefault();
      const item = state.todos.find((t) => t.id === state.selectedId);
      if (item && item.visibility !== 'private') {
        patchSelected(item.id, { pinnedToContext: !item.pinnedToContext });
      } else if (item?.visibility === 'private') {
        window.wrklUI?.toast('Private items cannot be pinned to AI context — change visibility first.', 'warn');
      }
      return;
    }

    if (k === 'e' && state.selectedId) {
      e.preventDefault();
      document.querySelector('.td-promote-btn[data-target="story"]')?.focus();
    }
  });

  async function renderTodosView() {
    if (!state.projects.length) await refreshProjectsCache();
    await fetchTodos({ keepSelection: true });
    paintView();
  }

  // Subscribe to instant 0ms project switching (works even if todos.js loads before console-v2.js)
  function wireStoreSubscription() {
    if (window.wrklStore?.subscribe && !window.__wrklTodosSubscribed) {
      window.__wrklTodosSubscribed = true;
      window.wrklStore.subscribe(() => {
        if (document.getElementById('view-todos')?.classList.contains('active')) {
          renderTodosView();
        } else {
          fetchTodos({ keepSelection: true }).catch(() => {});
        }
      });
    }
    const pulseSlot = document.getElementById('home-pulses-slot');
    if (pulseSlot && !pulseSlot.children.length && document.getElementById('view-home')?.classList.contains('active')) {
      renderProjectPulsesStrip('home-pulses-slot', getActiveProjectId());
    }
    if (document.getElementById('view-todos')?.classList.contains('active') && !document.getElementById('todos-root')?.children.length) {
      renderTodosView();
    }
  }

  // Background boot count badge + late store hook
  setTimeout(() => {
    wireStoreSubscription();
    refreshProjectsCache();
    fetchTodos({ keepSelection: true }).catch(() => {});
  }, 150);

  window.renderTodosView = renderTodosView;
  window.openQuickTodoModal = openQuickTodoModal;
  window.wrklParkTodo = (prefill = {}) => openQuickTodoModal({ ...prefill, modalTitle: 'Park in To-Dos' });
  window.renderProjectPulsesStrip = renderProjectPulsesStrip;
})();
