/* Workloom Studio v1.0 — Agents & Queue, Live Task Logs, Interactive Visual PoW Lightbox & Split Inbox
 *
 * - Active-first Agent filter (`Active / On` default, `All`, search) — no endless scrolling past idle runners
 * - Confirmation dialog on every mutating action (toggle agent, Turn All On/Off, Merge Pass, Coach, Escalate)
 * - Clicking any task in Task Queue streams its owner's live log right inside the Task Inspector
 * - Visual PoW Gallery: direct pointer-drag on the image handle + sharp Fullscreen ⤢ comparison lightbox
 * - Linear/Superhuman Split Inbox: Unread / All / Sent / Escalations filters, search, avatars & Mark Read
 */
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

  const state = {
    tab: 'runners', // runners | queue | pow | messages
    workers: [],
    workerFilter: 'active', // active | all
    workerSearch: '',
    refinery: null,
    selectedWorkerId: null,
    logLines: [],
    logFilter: '',
    logFollow: true,
    logPollTimer: null,
    brief: null,
    tasks: [],
    selectedTaskId: null,
    selectedTaskDetail: null,
    selectedTaskLog: [],
    taskFilter: '',
    taskStatusFilter: 'all',
    powItems: [],
    selectedPowId: null,
    powMode: 'slider', // slider | side
    threads: [],
    selectedThreadId: null,
    inboxFilter: 'all', // all | unread | sent | escalations
    inboxSearch: '',
    busyIds: new Set(),
  };

  function getPid() {
    return window.wrklStore?.getProjectId?.() || 'all';
  }

  function relTime(iso) {
    if (!iso) return '';
    const ms = Date.now() - Date.parse(iso);
    if (!Number.isFinite(ms)) return '';
    const m = Math.floor(ms / 60000);
    if (m < 1) return 'now';
    if (m < 60) return `${m}m`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h`;
    return `${Math.floor(h / 24)}d`;
  }

  function friendlyRole(name) {
    const s = String(name || '');
    if (s === 'antigravity' || s === 'cto') return 'Orchestrator';
    if (s === 'refinery') return 'Merge Queue';
    if (s === 'deacon') return 'Watchdog';
    if (s === 'owner') return 'You';
    if (/agy-vp.*-2/.test(s)) return 'Review Lead';
    if (/agy-vp/.test(s)) return 'Build Lead';
    return s;
  }

  function avatarInitials(name) {
    const clean = friendlyRole(name).replace(/[^A-Za-z0-9\s-]/g, '').trim();
    const parts = clean.split(/[\s-]+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return clean.slice(0, 2).toUpperCase() || 'AG';
  }

  function workerTone(st) {
    const s = String(st || '').toLowerCase();
    if (s === 'working' || s === 'running') return 'is-live';
    if (s === 'watching' || s === 'idle') return 'is-watch';
    if (s === 'backoff' || s === 'error') return 'is-warn';
    return 'is-off';
  }

  function statusPill(t) {
    if (t.mergeStatus === 'merged') return '<span class="v5-pill is-good">Merged</span>';
    if (t.mergeStatus === 'conflict') return '<span class="v5-pill is-bad">Conflict</span>';
    const s = String(t.status || 'open');
    if (s === 'needs_lead' || s === 'needs_cto' || s === 'blocked') return `<span class="v5-pill is-bad">${esc(s.replace(/_/g, ' '))}</span>`;
    if (s === 'awaiting_review') return '<span class="v5-pill is-accent">In Review</span>';
    if (s === 'in_progress' || s === 'claimed') return '<span class="v5-pill is-warn">Building</span>';
    if (s === 'closed') return '<span class="v5-pill is-good">Accepted</span>';
    return `<span class="v5-pill">${esc(s.replace(/_/g, ' '))}</span>`;
  }

  function stopLogPoll() {
    if (state.logPollTimer) {
      clearInterval(state.logPollTimer);
      state.logPollTimer = null;
    }
  }

  function resolveWorkerIdForOwner(owner) {
    if (!owner) return null;
    const clean = String(owner).toLowerCase();
    const direct = state.workers.find((w) => String(w.agentId || '').toLowerCase() === clean || String(w.id || '').toLowerCase() === clean);
    if (direct) return direct.id;
    const stripped = clean.replace(/^(?:codex-|oc-|agy-)/, '');
    const match = state.workers.find((w) => String(w.id || '').toLowerCase() === stripped);
    return match ? match.id : stripped;
  }

  async function loadWorkersAndRefinery() {
    const pid = getPid();
    const q = pid && pid !== 'all' ? `?projectId=${encodeURIComponent(pid)}` : '';
    const data = await api(`/api/workers${q}`).catch(() => ({ workers: [], refinery: null }));
    state.workers = data.workers || [];
    state.refinery = data.refinery || null;
    if (!state.selectedWorkerId || !state.workers.some((w) => w.id === state.selectedWorkerId)) {
      const running = state.workers.find((w) => w.state === 'working' || w.state === 'running');
      const enabled = state.workers.find((w) => w.enabled);
      state.selectedWorkerId = running?.id || enabled?.id || state.workers[0]?.id || null;
    }
  }

  async function loadSelectedWorkerLog() {
    if (!state.selectedWorkerId) { state.logLines = []; return; }
    try {
      const data = await api(`/api/workers/${encodeURIComponent(state.selectedWorkerId)}/log?lines=220`);
      state.logLines = Array.isArray(data.lines) ? data.lines : (data.log ? String(data.log).split('\n') : []);
    } catch {
      state.logLines = ['(No live log output recorded for this agent yet.)'];
    }
  }

  async function loadTaskDetailAndLog(taskId) {
    if (!taskId) { state.selectedTaskDetail = null; state.selectedTaskLog = []; return; }
    state.selectedTaskDetail = await api(`/api/mcp/tasks/${encodeURIComponent(taskId)}/detail`).catch(() => null);
    const owner = state.selectedTaskDetail?.task?.owner || state.selectedTaskDetail?.task?.pow?.author || null;
    const wid = resolveWorkerIdForOwner(owner);
    if (wid) {
      try {
        const l = await api(`/api/workers/${encodeURIComponent(wid)}/log?lines=100`);
        state.selectedTaskLog = Array.isArray(l.lines) ? l.lines : (l.log ? String(l.log).split('\n') : []);
      } catch {
        state.selectedTaskLog = [];
      }
    } else {
      state.selectedTaskLog = [];
    }
  }

  async function loadQueueData() {
    const pid = getPid();
    const q = pid && pid !== 'all' ? `?projectId=${encodeURIComponent(pid)}` : '';
    const brief = await api(`/api/brief${q}`).catch(() => ({ stories: [], counts: {}, refinery: null }));
    state.brief = brief;
    if (brief.refinery) state.refinery = brief.refinery;
    const allTasks = [];
    for (const s of brief.stories || []) {
      for (const t of s.tasks || []) {
        allTasks.push({ ...t, storyId: s.id, storyTitle: s.title });
      }
    }
    state.tasks = allTasks;
    if (!state.selectedTaskId || !allTasks.some((t) => t.id === state.selectedTaskId)) {
      state.selectedTaskId = allTasks[0]?.id || null;
    }
    await loadTaskDetailAndLog(state.selectedTaskId);
  }

  async function loadPowGallery() {
    const pid = getPid();
    const q = pid && pid !== 'all' ? `?projectId=${encodeURIComponent(pid)}` : '';
    const res = await api(`/api/pow-gallery${q}`).catch(() => ({ items: [] }));
    state.powItems = res.items || [];
    if (!state.selectedPowId || !state.powItems.some((p) => p.taskId === state.selectedPowId)) {
      state.selectedPowId = state.powItems[0]?.taskId || null;
    }
  }

  async function loadThreads() {
    const pid = getPid();
    const q = pid && pid !== 'all' ? `?projectId=${encodeURIComponent(pid)}` : '';
    const res = await api(`/api/mail/threads${q}`).catch(() => ({ threads: [] }));
    state.threads = res.threads || [];
    if (!state.selectedThreadId || !state.threads.some((t) => t.threadId === state.selectedThreadId)) {
      state.selectedThreadId = state.threads[0]?.threadId || null;
    }
  }

  function renderCompareWidget(item, idPrefix = 'pow', { allowFullscreen = true } = {}) {
    if (!item || (!item.beforeUrl && !item.afterUrl)) {
      return '<div class="muted" style="padding:16px;font-size:12.5px">No visual screenshots attached for this item.</div>';
    }
    const before = item.beforeUrl || item.afterUrl;
    const after = item.afterUrl || item.beforeUrl;
    if (state.powMode === 'side' || !item.beforeUrl || !item.afterUrl) {
      return `
        <div class="v5-pow-side-grid">
          ${item.beforeUrl ? `
            <figure class="v5-pow-fig">
              <figcaption><span>BEFORE</span><span class="muted">${esc(item.beforeNote || item.route || '')}</span></figcaption>
              <img src="${esc(item.beforeUrl)}" alt="Before screenshot" loading="lazy" />
            </figure>
          ` : ''}
          ${item.afterUrl ? `
            <figure class="v5-pow-fig">
              <figcaption><span style="color:var(--v2-good)">AFTER</span><span class="muted">${esc(item.afterNote || item.route || '')}</span></figcaption>
              <img src="${esc(item.afterUrl)}" alt="After screenshot" loading="lazy" />
            </figure>
          ` : ''}
        </div>
      `;
    }
    return `
      <div class="v5-compare-wrap" id="${idPrefix}-compare">
        <div class="v5-compare-stage" id="${idPrefix}-stage" title="Drag left or right directly on the image">
          <img class="v5-compare-after" src="${esc(after)}" alt="After" draggable="false" />
          <div class="v5-compare-before-clip" id="${idPrefix}-clip" style="width:50%">
            <img class="v5-compare-before" src="${esc(before)}" alt="Before" draggable="false" />
          </div>
          <div class="v5-compare-divider" id="${idPrefix}-div" style="left:50%"><span>↔</span></div>
          <span class="v5-compare-lbl is-left">BEFORE</span>
          <span class="v5-compare-lbl is-right">AFTER</span>
          ${allowFullscreen ? `<button type="button" class="v5-compare-fs-btn" data-fs-pow="${esc(idPrefix)}">Fullscreen ⤢</button>` : ''}
        </div>
        <input type="range" min="0" max="100" value="50" class="v5-compare-range" id="${idPrefix}-range" aria-label="Before and after comparison slider" />
        <div class="v5-compare-notes">
          <span><strong>Before:</strong> ${esc(item.beforeNote || 'Original state')}</span>
          <span><strong>After:</strong> ${esc(item.afterNote || 'Updated state')}</span>
        </div>
      </div>
    `;
  }

  function bindCompareSlider(root, idPrefix = 'pow', itemForFs = null) {
    const stage = root.querySelector(`#${idPrefix}-stage`);
    const range = root.querySelector(`#${idPrefix}-range`);
    const clip = root.querySelector(`#${idPrefix}-clip`);
    const div = root.querySelector(`#${idPrefix}-div`);
    if (!clip || !div) return;

    const setPct = (p) => {
      const clamped = Math.max(0, Math.min(100, p));
      clip.style.width = `${clamped}%`;
      div.style.left = `${clamped}%`;
      if (range) range.value = String(Math.round(clamped));
    };

    range?.addEventListener('input', () => setPct(Number(range.value)));

    if (stage) {
      let dragging = false;
      const updateFromClientX = (clientX) => {
        const r = stage.getBoundingClientRect();
        if (!r.width) return;
        setPct(((clientX - r.left) / r.width) * 100);
      };
      stage.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.v5-compare-fs-btn')) return;
        dragging = true;
        stage.setPointerCapture?.(e.pointerId);
        updateFromClientX(e.clientX);
      });
      stage.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        updateFromClientX(e.clientX);
      });
      stage.addEventListener('pointerup', () => { dragging = false; });
      stage.addEventListener('pointercancel', () => { dragging = false; });
    }

    root.querySelector(`.v5-compare-fs-btn[data-fs-pow="${idPrefix}"]`)?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (itemForFs) openPowFullscreenModal(itemForFs);
    });
  }

  function openPowFullscreenModal(item) {
    let existing = document.getElementById('v5-pow-fs-backdrop');
    if (existing) existing.remove();
    const bd = document.createElement('div');
    bd.id = 'v5-pow-fs-backdrop';
    bd.className = 'v4-doc-backdrop open';
    const renderBody = () => {
      bd.innerHTML = `
        <div class="v4-doc-shell" style="width:96vw;height:94vh;background:var(--v2-surface)" role="dialog" aria-modal="true">
          <div class="v4-doc-top">
            <div style="display:flex;align-items:center;gap:10px;min-width:0">
              <span class="v4-doc-tag">VISUAL POW · FULLSCREEN</span>
              <strong style="font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(item.taskId || '')} · ${esc(item.title || item.route || 'Before / After Compare')}</strong>
            </div>
            <div style="display:flex;align-items:center;gap:6px">
              <button type="button" class="btn-secondary v5-fs-mode ${state.powMode === 'slider' ? 'is-on' : ''}" data-mode="slider" style="font-size:12px;padding:4px 10px">Interactive Slider</button>
              <button type="button" class="btn-secondary v5-fs-mode ${state.powMode === 'side' ? 'is-on' : ''}" data-mode="side" style="font-size:12px;padding:4px 10px">Side by Side</button>
              <button type="button" class="btn-primary" id="v5-fs-close" style="font-size:12px;padding:4px 11px">Close (Esc)</button>
            </div>
          </div>
          <div style="flex:1;overflow:auto;padding:18px;background:var(--v2-bg)">
            <div style="max-width:1600px;margin:0 auto">
              ${renderCompareWidget(item, 'fspow', { allowFullscreen: false })}
            </div>
          </div>
        </div>
      `;
      bindCompareSlider(bd, 'fspow', null);
      bd.querySelector('#v5-fs-close')?.addEventListener('click', () => bd.remove());
      bd.querySelectorAll('.v5-fs-mode').forEach((b) => {
        b.addEventListener('click', () => { state.powMode = b.dataset.mode; renderBody(); });
      });
    };
    bd.addEventListener('click', (e) => { if (e.target === bd) bd.remove(); });
    document.body.appendChild(bd);
    renderBody();
  }

  function renderRunnersPane() {
    const q = state.workerSearch.trim().toLowerCase();
    const visibleWorkers = state.workers.filter((w) => {
      if (state.workerFilter === 'active' && !w.enabled && w.state !== 'working' && w.state !== 'running') return false;
      if (q && !`${w.id} ${w.label || ''} ${w.subKey || ''} ${w.lastLine || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const vps = visibleWorkers.filter((w) => w.isLead || String(w.id).startsWith('vp'));
    const builders = visibleWorkers.filter((w) => !vps.includes(w) && !/deepseek/i.test(w.id));
    const reviewers = visibleWorkers.filter((w) => !vps.includes(w) && /deepseek/i.test(w.id));
    const groups = [
      { title: 'Build & Review Leads', items: vps },
      { title: 'Coding Agents', items: builders },
      { title: 'Automated Reviewers', items: reviewers },
    ].filter((g) => g.items.length);

    const sel = state.workers.find((w) => w.id === state.selectedWorkerId) || null;
    const filt = state.logFilter.trim().toLowerCase();
    const filteredLines = filt ? state.logLines.filter((l) => String(l).toLowerCase().includes(filt)) : state.logLines;
    const ref = state.refinery || {};
    const activeCnt = state.workers.filter((w) => w.state === 'working' || w.state === 'running').length;
    const onCnt = state.workers.filter((w) => w.enabled).length;

    return `
      <div class="v5-refinery-strip">
        <div style="display:flex;align-items:center;gap:10px;min-width:0;flex-wrap:wrap">
          <span class="v5-pill ${ref.running ? 'is-accent' : 'is-good'}">${ref.running ? 'Merge Queue Running…' : 'Merge Queue Ready'}</span>
          <span class="mono" style="font-size:12px;font-weight:600">${esc(ref.branch || 'integration')} @ ${esc(ref.head || 'HEAD')}</span>
          <span class="muted" style="font-size:12px">${esc(ref.lastMessage || 'Watching for accepted tasks')}</span>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn-secondary" id="v5-ref-tick" style="font-size:11.5px;padding:5px 10px">Run Merge Pass</button>
          <button type="button" class="btn-secondary" id="v5-all-on" style="font-size:11.5px;padding:5px 10px">Turn All On</button>
          <button type="button" class="btn-secondary" id="v5-all-off" style="font-size:11.5px;padding:5px 10px">Turn All Off</button>
        </div>
      </div>

      <div class="v5-split-runners">
        <div class="v5-rail-list">
          <div class="v5-pane-head" style="flex-direction:column;align-items:stretch;gap:7px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
              <strong>Agents (${onCnt} on · ${activeCnt} working)</strong>
              <div style="display:flex;gap:4px">
                <button type="button" class="btn-secondary td-chip-btn ${state.workerFilter === 'active' ? 'is-on' : ''}" data-wfilter="active" style="padding:2px 8px !important;font-size:11px !important">On (${onCnt})</button>
                <button type="button" class="btn-secondary td-chip-btn ${state.workerFilter === 'all' ? 'is-on' : ''}" data-wfilter="all" style="padding:2px 8px !important;font-size:11px !important">All (${state.workers.length})</button>
              </div>
            </div>
            <input id="v5-worker-search" class="v2-input" style="font-size:12px;padding:5px 9px" value="${esc(state.workerSearch)}" placeholder="Filter agents by name, model, project…" />
          </div>
          <div class="v5-runner-scroll">
            ${groups.length ? groups.map((g) => `
              <div class="v5-group-lbl">${esc(g.title)} (${g.items.length})</div>
              ${g.items.map((w) => {
                const isSel = w.id === state.selectedWorkerId;
                const busy = state.busyIds.has(w.id);
                return `
                  <div class="v5-runner-row ${isSel ? 'is-selected' : ''}" data-wid="${esc(w.id)}">
                    <span class="v5-status-dot ${workerTone(w.state)}"></span>
                    <div class="v5-runner-main">
                      <div class="v5-runner-top">
                        <strong>${esc(w.label || w.id)}</strong>
                        ${w.runs ? `<span class="mono muted" style="font-size:10.5px">${w.runs} runs</span>` : ''}
                      </div>
                      <div class="v5-runner-sub">${esc(String(w.lastLine || w.state || '').slice(0, 96))}</div>
                    </div>
                    <button type="button" class="v5-switch ${w.enabled ? 'is-on' : ''}" data-toggle-wid="${esc(w.id)}" ${busy ? 'disabled' : ''} title="${w.enabled ? 'Turn Off' : 'Turn On'}" aria-label="Toggle ${esc(w.label || w.id)}">
                      <span></span>
                    </button>
                  </div>
                `;
              }).join('')}
            `).join('') : '<div class="td-list-empty"><strong>No agents match this filter</strong><span>Click All above to view paused agents.</span></div>'}
          </div>
        </div>

        <div class="v5-log-pane">
          <div class="v5-log-head">
            <div style="display:flex;align-items:center;gap:8px;min-width:0">
              <span class="v5-status-dot ${workerTone(sel?.state)}"></span>
              <strong style="font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(sel ? (sel.label || sel.id) : 'Select an agent')}</strong>
              ${sel?.pid ? `<span class="mono muted" style="font-size:11px">PID ${esc(sel.pid)}</span>` : ''}
              ${sel?.subKey ? `<span class="v5-pill">${esc(sel.subKey)}</span>` : ''}
            </div>
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
              <input id="v5-log-filter" class="v5-log-filter" value="${esc(state.logFilter)}" placeholder="Filter log…" />
              <button type="button" class="v5-mini-btn ${state.logFollow ? 'is-on' : ''}" id="v5-log-follow">Follow</button>
              <button type="button" class="v5-mini-btn" id="v5-log-copy">Copy</button>
              <button type="button" class="v5-mini-btn" id="v5-log-refresh">↻</button>
            </div>
          </div>
          <pre id="v5-log-pre" class="v5-log-pre">${esc(filteredLines.join('\n') || 'Waiting for agent output…')}</pre>
        </div>
      </div>
    `;
  }

  function renderQueuePane() {
    const q = state.taskFilter.trim().toLowerCase();
    const stF = state.taskStatusFilter;
    const filtered = state.tasks.filter((t) => {
      if (stF === 'active' && (t.mergeStatus === 'merged' || t.status === 'closed')) return false;
      if (stF === 'review' && t.status !== 'awaiting_review') return false;
      if (stF === 'merged' && t.mergeStatus !== 'merged') return false;
      if (q && !`${t.id} ${t.title} ${t.owner || ''} ${t.storyTitle || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const detail = state.selectedTaskDetail?.task || null;
    const diffStat = state.selectedTaskDetail?.diffStat || '';
    const ba = detail?.pow?.beforeAfter || null;
    const powCard = ba ? {
      taskId: detail.id,
      title: detail.title,
      route: ba.route || '',
      beforeNote: ba.beforeNote || '',
      afterNote: ba.afterNote || '',
      beforeUrl: ba.beforeUrl || (ba.beforePath ? `/api/pow-media/${encodeURIComponent(detail.id)}/before.png` : null),
      afterUrl: ba.afterUrl || (ba.afterPath ? `/api/pow-media/${encodeURIComponent(detail.id)}/after.png` : null),
    } : null;

    return `
      <div class="v5-queue-bar">
        <input id="v5-task-search" class="v2-input" style="flex:1;min-width:200px" value="${esc(state.taskFilter)}" placeholder="Filter tasks by ID, title, owner, story…" />
        <div style="display:flex;gap:5px;flex-wrap:wrap">
          ${[
            ['all', `All (${state.tasks.length})`],
            ['active', 'Active'],
            ['review', 'In Review'],
            ['merged', 'Merged'],
          ].map(([k, lbl]) => `<button type="button" class="btn-secondary td-chip-btn ${stF === k ? 'is-on' : ''}" data-qfilter="${k}">${lbl}</button>`).join('')}
        </div>
      </div>

      <div class="td-split">
        <div class="td-list-pane">
          <div class="td-rows">
            ${filtered.length ? filtered.map((t) => `
              <div class="td-row ${t.id === state.selectedTaskId ? 'is-selected' : ''}" data-task-id="${esc(t.id)}">
                <div class="td-row-main">
                  <div class="td-row-title">${esc(t.title)}</div>
                  <div class="td-row-meta">
                    <span class="mono">${esc(t.id)}</span>
                    ${statusPill(t)}
                    ${t.owner ? `<span class="mono">${esc(t.owner)}</span>` : ''}
                    ${t.storyTitle ? `<span class="muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:190px">${esc(t.storyTitle)}</span>` : ''}
                  </div>
                </div>
              </div>
            `).join('') : '<div class="td-list-empty"><strong>No matching tasks</strong><span>Switch workspace scope or clear filters.</span></div>'}
          </div>
        </div>

        <aside class="td-inspector">
          ${detail ? `
            <div class="td-inspector-inner">
              <div class="td-insp-top">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                  <span class="mono" style="font-weight:700;font-size:12px">${esc(detail.id)}</span>
                  ${statusPill(detail)}
                  ${detail.wave != null ? `<span class="v5-pill">Wave ${esc(detail.wave)}</span>` : ''}
                  ${detail.pow?.commitSha ? `<span class="mono muted" style="font-size:11px">@ ${esc(detail.pow.commitSha.slice(0, 8))}</span>` : ''}
                </div>
                <button type="button" class="btn-secondary" id="v5-task-park" style="font-size:11.5px;padding:4px 9px">Park in To-Dos</button>
              </div>
              <h3 style="margin:0;font-size:16px;letter-spacing:-0.02em">${esc(detail.title)}</h3>
              <div class="muted" style="font-size:12px">Owner: <strong>${esc(friendlyRole(detail.owner || 'Unassigned'))}</strong> · Branch: <span class="mono">${esc(detail.branch || '—')}</span></div>
              ${detail.description ? `<p style="margin:0;font-size:12.5px;line-height:1.55;color:var(--v2-body);white-space:pre-wrap">${esc(detail.description.slice(0, 800))}</p>` : ''}

              <!-- Live Agent Log right inside Task Inspector -->
              <div class="td-section">
                <div class="td-section-head">
                  <strong>Live Agent Log (${esc(detail.owner || detail.pow?.author || 'unassigned')})</strong>
                  <button type="button" class="btn-secondary" id="v5-task-log-refresh" style="font-size:11px;padding:2px 8px">Refresh Log ↻</button>
                </div>
                <pre class="v5-diff-pre" style="max-height:240px">${esc(state.selectedTaskLog.length ? state.selectedTaskLog.slice(-60).join('\n') : '(No live worker log available for this task owner yet.)')}</pre>
              </div>

              ${powCard ? `
                <div class="td-section">
                  <div class="td-section-head">
                    <strong>Visual Proof of Work (Drag Image or Open Fullscreen)</strong>
                    <div style="display:flex;gap:5px">
                      <button type="button" class="btn-secondary v5-pow-mode" data-mode="slider" style="font-size:11px;padding:3px 8px">Slider</button>
                      <button type="button" class="btn-secondary v5-pow-mode" data-mode="side" style="font-size:11px;padding:3px 8px">Side by Side</button>
                    </div>
                  </div>
                  ${renderCompareWidget(powCard, 'taskpow')}
                </div>
              ` : ''}
              ${diffStat ? `
                <div class="td-section">
                  <strong style="font-size:12.5px">Git Diff Stat</strong>
                  <pre class="v5-diff-pre">${esc(diffStat)}</pre>
                </div>
              ` : ''}
              <div class="td-promote-bar">
                <button type="button" class="btn-secondary" id="v5-task-coach">Coach &amp; Retry</button>
                <button type="button" class="btn-secondary" id="v5-task-cto">Escalate to Orchestrator</button>
              </div>
            </div>
          ` : '<div class="td-inspector-empty"><h3>Select a task to inspect</h3><p class="muted">See live agent logs, git diff stats, Visual PoW comparisons, and coaching controls.</p></div>'}
        </aside>
      </div>
    `;
  }

  function renderPowPane() {
    const sel = state.powItems.find((p) => p.taskId === state.selectedPowId) || state.powItems[0] || null;
    if (!state.powItems.length) {
      return `
        <div class="td-list-pane" style="padding:40px 24px;text-align:center">
          <h3 style="margin:0 0 6px">No Visual PoW Screenshots Stored Yet</h3>
          <p class="muted" style="margin:0;font-size:13px">Whenever agents attach Before/After screenshots on <code>wl_task_submit_pow</code>, they appear here with draggable Before ↔ After comparisons and Fullscreen mode.</p>
        </div>
      `;
    }
    return `
      <div class="td-split">
        <div class="td-list-pane">
          <div class="td-rows">
            ${state.powItems.map((p) => `
              <div class="td-row ${p.taskId === sel?.taskId ? 'is-selected' : ''}" data-pow-id="${esc(p.taskId)}">
                ${p.afterUrl ? `<img class="v5-pow-thumb" src="${esc(p.afterUrl)}" alt="" loading="lazy" />` : ''}
                <div class="td-row-main">
                  <div class="td-row-title">${esc(p.title)}</div>
                  <div class="td-row-meta">
                    <span class="mono">${esc(p.taskId)}</span>
                    ${p.route ? `<span class="v5-pill">${esc(p.route)}</span>` : ''}
                    ${p.owner ? `<span class="mono">${esc(p.owner)}</span>` : ''}
                    <span class="td-row-time">${esc(relTime(p.updatedAt))}</span>
                  </div>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
        <aside class="td-inspector">
          ${sel ? `
            <div class="td-inspector-inner">
              <div class="td-insp-top">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                  <span class="mono" style="font-weight:700;font-size:12px">${esc(sel.taskId)}</span>
                  ${sel.route ? `<span class="v5-pill is-accent">${esc(sel.route)}</span>` : ''}
                  ${sel.commitSha ? `<span class="mono muted" style="font-size:11px">@ ${esc(sel.commitSha.slice(0, 8))}</span>` : ''}
                </div>
                <div style="display:flex;gap:6px">
                  <button type="button" class="btn-secondary v5-pow-mode ${state.powMode === 'slider' ? 'is-on' : ''}" data-mode="slider" style="font-size:11.5px;padding:4px 9px">Slider</button>
                  <button type="button" class="btn-secondary v5-pow-mode ${state.powMode === 'side' ? 'is-on' : ''}" data-mode="side" style="font-size:11.5px;padding:4px 9px">Side by Side</button>
                  <button type="button" class="btn-primary" id="v5-gal-fs-btn" style="font-size:11.5px;padding:4px 10px">Fullscreen ⤢</button>
                </div>
              </div>
              <h3 style="margin:0;font-size:16px">${esc(sel.title)}</h3>
              ${renderCompareWidget(sel, 'galpow')}
            </div>
          ` : ''}
        </aside>
      </div>
    `;
  }

  function renderMessagesPane() {
    const q = state.inboxSearch.trim().toLowerCase();
    const isUnreadThread = (th) => (th.messages || []).some((m) => !m.acked && ['owner', 'ceo', 'cxo'].includes(String(m.to || '').toLowerCase()));
    const isEscalation = (th) => (th.messages || []).some((m) => ['MERGE_CONFLICT', 'INTEGRATION_FAIL', 'DEACON_ALERT', 'ESCALATION'].includes(m.type) || /blocked|conflict|urgent|fail/i.test(th.subject || ''));
    const unreadCount = state.threads.filter(isUnreadThread).length;

    const filtered = state.threads.filter((th) => {
      if (state.inboxFilter === 'unread' && !isUnreadThread(th)) return false;
      if (state.inboxFilter === 'sent' && !(th.messages || []).some((m) => m.from === 'owner')) return false;
      if (state.inboxFilter === 'escalations' && !isEscalation(th)) return false;
      if (q) {
        const hay = `${th.subject || ''} ${(th.participants || []).join(' ')} ${(th.messages || []).map((m) => m.body).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sel = filtered.find((t) => t.threadId === state.selectedThreadId) || filtered[0] || null;

    return `
      <div class="v5-queue-bar">
        <input id="v5-inbox-search" class="v2-input" style="flex:1;min-width:210px" value="${esc(state.inboxSearch)}" placeholder="Search inbox subjects, senders, messages…" />
        <div style="display:flex;gap:5px;flex-wrap:wrap">
          ${[
            ['all', `All (${state.threads.length})`],
            ['unread', `Unread (${unreadCount})`],
            ['escalations', 'Escalations'],
            ['sent', 'Sent by Me'],
          ].map(([k, lbl]) => `<button type="button" class="btn-secondary td-chip-btn ${state.inboxFilter === k ? 'is-on' : ''}" data-ifilter="${k}">${lbl}</button>`).join('')}
          <button type="button" class="btn-primary" id="v5-msg-new" style="font-size:12px;padding:6px 12px">+ Compose</button>
        </div>
      </div>

      <div class="td-split">
        <div class="td-list-pane">
          <div class="td-rows">
            ${filtered.length ? filtered.slice(0, 80).map((th) => {
              const unread = isUnreadThread(th);
              const last = (th.messages || [])[th.messages.length - 1] || {};
              const sender = friendlyRole(last.from || th.participants?.[0] || 'Agent');
              return `
                <div class="td-row ${th.threadId === sel?.threadId ? 'is-selected' : ''}" data-thread-id="${esc(th.threadId)}">
                  <div class="v5-avatar ${unread ? 'is-unread' : ''}">${esc(avatarInitials(last.from || sender))}</div>
                  <div class="td-row-main">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
                      <strong style="font-size:12.5px;color:var(--v2-ink)">${esc(sender)}</strong>
                      <span class="muted" style="font-size:11px">${esc(relTime(th.updatedAt))}</span>
                    </div>
                    <div class="td-row-title" style="font-size:13px;font-weight:${unread ? '700' : '500'}">${esc(th.subject || th.threadId)}</div>
                    <div class="v5-runner-sub">${esc(String(last.body || '').slice(0, 110))}</div>
                  </div>
                </div>
              `;
            }).join('') : '<div class="td-list-empty"><strong>Inbox zero</strong><span>No messages match this filter.</span></div>'}
          </div>
        </div>

        <aside class="td-inspector">
          ${sel ? `
            <div class="td-inspector-inner">
              <div class="td-insp-top">
                <div style="min-width:0">
                  <strong style="font-size:15px">${esc(sel.subject || sel.threadId)}</strong>
                  <div class="muted" style="font-size:11.5px;margin-top:2px">${esc((sel.participants || []).map(friendlyRole).join(' · '))} · ${(sel.messages || []).length} messages</div>
                </div>
                <button type="button" class="btn-secondary" id="v5-inbox-ack" style="font-size:11.5px;padding:4px 9px">Mark Read ✓</button>
              </div>
              <div class="v5-msg-stream">
                ${(sel.messages || []).map((m) => `
                  <div class="v5-msg-bubble ${m.from === 'owner' ? 'is-owner' : ''}">
                    <div class="v5-msg-meta">
                      <span class="v5-avatar-sm">${esc(avatarInitials(m.from))}</span>
                      <strong>${esc(friendlyRole(m.from))}</strong> → <span>${esc(friendlyRole(m.to))}</span>
                      <span class="muted" style="margin-left:auto">${esc(relTime(m.at))}</span>
                    </div>
                    <div class="v5-msg-body">${esc(m.body)}</div>
                  </div>
                `).join('')}
              </div>
              <form id="v5-reply-form" class="v5-reply-form">
                <input id="v5-reply-to" class="v2-input" style="max-width:170px" value="${esc((sel.participants || []).find((p) => p !== 'owner') || 'antigravity')}" placeholder="To agent…" />
                <input id="v5-reply-body" class="v2-input" style="flex:1" placeholder="Write a reply…" required />
                <button type="submit" class="btn-primary" id="v5-reply-send" style="font-size:12px;padding:6px 12px">Send</button>
              </form>
            </div>
          ` : '<div class="td-inspector-empty"><h3>Select a conversation</h3><p class="muted">Read agent updates, filter escalations, and reply directly to your Orchestrator or Leads.</p></div>'}
        </aside>
      </div>
    `;
  }

  function openNewMessageModal() {
    const bodyHtml = `
      <form id="v5-new-msg-form" style="display:flex;flex-direction:column;gap:10px">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <label class="td-field">
            <span>Recipient</span>
            <select id="v5-nm-to" class="v2-input">
              <option value="antigravity">Orchestrator (antigravity)</option>
              <option value="agy-vp">Build Lead (agy-vp)</option>
              <option value="agy-vp-2">Review Lead (agy-vp-2)</option>
            </select>
          </label>
          <label class="td-field">
            <span>Subject</span>
            <input id="v5-nm-sub" class="v2-input" required placeholder="Short directive or question…" />
          </label>
        </div>
        <label class="td-field">
          <span>Message</span>
          <textarea id="v5-nm-body" class="v2-input" rows="5" required placeholder="Write clear instructions…"></textarea>
        </label>
        <div style="display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="btn-secondary" id="v5-nm-cancel">Cancel</button>
          <button type="submit" class="btn-primary" id="v5-nm-send">Send Message</button>
        </div>
      </form>
    `;
    window.wrklUI?.openModal({
      title: 'Compose Team Message',
      subtitle: 'Delivered immediately via wl-mcp inbox',
      bodyHtml,
      onMount: (el, close) => {
        el.querySelector('#v5-nm-cancel')?.addEventListener('click', close);
        el.querySelector('#v5-new-msg-form')?.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          const btn = el.querySelector('#v5-nm-send');
          if (btn.disabled) return;
          btn.disabled = true; btn.textContent = 'Sending…';
          try {
            await api('/api/mail/send', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                to: el.querySelector('#v5-nm-to').value,
                subject: el.querySelector('#v5-nm-sub').value.trim(),
                body: el.querySelector('#v5-nm-body').value.trim(),
                projectId: getPid(),
              }),
            });
            close();
            window.wrklUI?.toast('Message sent ✓');
            await loadThreads();
            paint();
          } catch (err) {
            btn.disabled = false; btn.textContent = 'Send Message';
            window.wrklUI?.toast(err.message || 'Send failed', 'error');
          }
        });
      },
    });
  }

  function paint() {
    const host = document.getElementById('runners-v5-root');
    if (!host) return;
    const activeRunners = state.workers.filter((w) => w.state === 'working' || w.state === 'running').length;

    host.innerHTML = `
      <div class="td-head">
        <div>
          <div class="eyebrow">Execution Control Plane</div>
          <h1 style="margin:3px 0 4px;font-size:22px;letter-spacing:-0.025em">Agents &amp; Queue</h1>
          <p class="v2-lead" style="margin:0">Live agent logs, task queue with inline logs, draggable Before ↔ After visual proofs, and team inbox.</p>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <button type="button" class="btn-secondary" id="v5-open-cxo-term">Open Lead Terminal →</button>
          <button type="button" class="btn-primary" id="v5-refresh-all">Refresh</button>
        </div>
      </div>

      <div class="td-bucket-tabs" style="margin-bottom:14px">
        <button type="button" class="td-bucket-tab v5-subtab ${state.tab === 'runners' ? 'active' : ''}" data-tab="runners">
          <span>Agents &amp; Live Logs</span><span class="td-b-count">${activeRunners} active</span>
        </button>
        <button type="button" class="td-bucket-tab v5-subtab ${state.tab === 'queue' ? 'active' : ''}" data-tab="queue">
          <span>Task Queue</span><span class="td-b-count">${state.tasks.length}</span>
        </button>
        <button type="button" class="td-bucket-tab v5-subtab ${state.tab === 'pow' ? 'active' : ''}" data-tab="pow">
          <span>Visual PoW Gallery</span><span class="td-b-count">${state.powItems.length}</span>
        </button>
        <button type="button" class="td-bucket-tab v5-subtab ${state.tab === 'messages' ? 'active' : ''}" data-tab="messages">
          <span>Inbox</span><span class="td-b-count">${state.threads.length}</span>
        </button>
      </div>

      <div id="v5-runners-body">
        ${state.tab === 'runners' ? renderRunnersPane()
          : state.tab === 'queue' ? renderQueuePane()
          : state.tab === 'pow' ? renderPowPane()
          : renderMessagesPane()}
      </div>
    `;

    bindEvents(host);
  }

  function bindEvents(host) {
    host.querySelector('#v5-open-cxo-term')?.addEventListener('click', () => window.wrklSwitchView?.('terminal'));
    host.querySelector('#v5-refresh-all')?.addEventListener('click', () => renderRunnersV5(state.tab));

    host.querySelectorAll('.v5-subtab').forEach((btn) => {
      btn.addEventListener('click', () => renderRunnersV5(btn.dataset.tab));
    });

    // Agents filter & search
    host.querySelectorAll('[data-wfilter]').forEach((b) => {
      b.addEventListener('click', () => { state.workerFilter = b.dataset.wfilter; paint(); });
    });
    host.querySelector('#v5-worker-search')?.addEventListener('input', (e) => {
      state.workerSearch = e.target.value;
      paint();
      const inp = document.getElementById('v5-worker-search');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });

    host.querySelectorAll('.v5-runner-row').forEach((row) => {
      row.addEventListener('click', async (e) => {
        if (e.target.closest('.v5-switch')) return;
        state.selectedWorkerId = row.dataset.wid;
        await loadSelectedWorkerLog();
        paint();
      });
    });

    host.querySelectorAll('.v5-switch[data-toggle-wid]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const wid = btn.dataset.toggleWid;
        const w = state.workers.find((x) => x.id === wid);
        if (!w || state.busyIds.has(wid)) return;
        const actionWord = w.enabled ? 'Turn OFF' : 'Turn ON';
        const ok = await confirmAction({
          title: `${actionWord} ${w.label || wid}?`,
          message: w.enabled
            ? 'This agent will stop picking up new tasks from the queue (any running build exits cleanly).'
            : 'This agent will immediately begin watching and claiming queued tasks.',
          confirmLabel: actionWord,
          danger: w.enabled,
        });
        if (!ok) return;
        state.busyIds.add(wid);
        paint();
        try {
          await api(`/api/workers/${encodeURIComponent(wid)}/${w.enabled ? 'stop' : 'start'}`, { method: 'POST' });
          window.wrklUI?.toast(`${w.label || wid} ${w.enabled ? 'turned off' : 'turned on'} ✓`);
          await loadWorkersAndRefinery();
        } catch (err) {
          window.wrklUI?.toast(err.message || 'Agent toggle failed', 'error');
        } finally {
          state.busyIds.delete(wid);
          paint();
        }
      });
    });

    host.querySelector('#v5-ref-tick')?.addEventListener('click', async (e) => {
      const ok = await confirmAction({
        title: 'Run Merge Queue Pass?',
        message: 'Attempts to integrate accepted tasks onto the integration branch and run verification.',
        confirmLabel: 'Run Merge Pass',
      });
      if (!ok) return;
      const b = e.currentTarget;
      b.disabled = true; b.textContent = 'Running…';
      try {
        await api('/api/refinery/tick', { method: 'POST' });
        window.wrklUI?.toast('Merge Queue pass triggered ✓');
        await loadWorkersAndRefinery();
      } catch (err) { window.wrklUI?.toast(err.message || 'Merge Queue failed', 'error'); }
      paint();
    });

    host.querySelector('#v5-all-on')?.addEventListener('click', async () => {
      const ok = await confirmAction({
        title: 'Turn all available agents ON?',
        message: 'Every available coding agent and lead will begin auto-picking queued tasks.',
        confirmLabel: 'Turn All On',
      });
      if (!ok) return;
      await Promise.all(state.workers.filter((w) => !w.enabled && w.available !== false).map((w) => api(`/api/workers/${encodeURIComponent(w.id)}/start`, { method: 'POST' }).catch(() => {})));
      window.wrklUI?.toast('Enabled available agents ✓');
      await loadWorkersAndRefinery();
      paint();
    });

    host.querySelector('#v5-all-off')?.addEventListener('click', async () => {
      const ok = await confirmAction({
        title: 'Turn all agents OFF?',
        message: 'Agents will stop picking up new tasks immediately.',
        confirmLabel: 'Turn All Off',
        danger: true,
      });
      if (!ok) return;
      await Promise.all(state.workers.filter((w) => w.enabled).map((w) => api(`/api/workers/${encodeURIComponent(w.id)}/stop`, { method: 'POST' }).catch(() => {})));
      window.wrklUI?.toast('All agents turned off');
      await loadWorkersAndRefinery();
      paint();
    });

    const logPre = host.querySelector('#v5-log-pre');
    if (logPre && state.logFollow) logPre.scrollTop = logPre.scrollHeight;
    host.querySelector('#v5-log-filter')?.addEventListener('input', (e) => {
      state.logFilter = e.target.value;
      const filt = state.logFilter.trim().toLowerCase();
      const lines = filt ? state.logLines.filter((l) => String(l).toLowerCase().includes(filt)) : state.logLines;
      if (logPre) logPre.textContent = lines.join('\n') || '(No matching log lines)';
    });
    host.querySelector('#v5-log-follow')?.addEventListener('click', () => { state.logFollow = !state.logFollow; paint(); });
    host.querySelector('#v5-log-copy')?.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(state.logLines.join('\n')); window.wrklUI?.toast('Log copied ✓'); } catch {}
    });
    host.querySelector('#v5-log-refresh')?.addEventListener('click', async () => { await loadSelectedWorkerLog(); paint(); });

    // Queue tab bindings
    host.querySelector('#v5-task-search')?.addEventListener('input', (e) => {
      state.taskFilter = e.target.value;
      paint();
      const inp = document.getElementById('v5-task-search');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });
    host.querySelectorAll('[data-qfilter]').forEach((b) => {
      b.addEventListener('click', () => { state.taskStatusFilter = b.dataset.qfilter; paint(); });
    });
    host.querySelectorAll('[data-task-id]').forEach((row) => {
      row.addEventListener('click', async () => {
        state.selectedTaskId = row.dataset.taskId;
        await loadTaskDetailAndLog(state.selectedTaskId);
        paint();
      });
    });
    host.querySelector('#v5-task-log-refresh')?.addEventListener('click', async () => {
      await loadTaskDetailAndLog(state.selectedTaskId);
      paint();
    });
    host.querySelector('#v5-task-park')?.addEventListener('click', () => {
      const t = state.selectedTaskDetail?.task;
      if (!t) return;
      window.wrklParkTodo?.({ title: t.title, body: t.description || '', bucket: 'now', projectId: t.projectId || undefined });
    });
    host.querySelector('#v5-task-coach')?.addEventListener('click', async () => {
      const id = state.selectedTaskId;
      if (!id) return;
      const notes = prompt('Coaching note for retry:');
      if (!notes) return;
      const ok = await confirmAction({ title: `Coach & retry ${id}?`, message: notes, confirmLabel: 'Send Retry' });
      if (!ok) return;
      try {
        await api(`/api/mcp/tasks/${encodeURIComponent(id)}/coach`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ notes }) });
        window.wrklUI?.toast(`Sent coaching retry to ${id} ✓`);
        await loadQueueData();
        paint();
      } catch (err) { window.wrklUI?.toast(err.message || 'Coach failed', 'error'); }
    });
    host.querySelector('#v5-task-cto')?.addEventListener('click', async () => {
      const id = state.selectedTaskId;
      if (!id) return;
      const ok = await confirmAction({ title: `Escalate ${id} to Orchestrator?`, message: 'Places this task in the Orchestrator escalation queue and sends an urgent notification.', confirmLabel: 'Escalate' });
      if (!ok) return;
      try {
        await api(`/api/mcp/tasks/${encodeURIComponent(id)}/hand-cto`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ notes: 'Escalated from Studio Agents & Queue.' }) });
        window.wrklUI?.toast(`Escalated ${id} to Orchestrator ✓`);
        await loadQueueData();
        paint();
      } catch (err) { window.wrklUI?.toast(err.message || 'Escalate failed', 'error'); }
    });

    // PoW gallery bindings (direct image drag + Fullscreen lightbox!)
    const selPow = state.powItems.find((p) => p.taskId === state.selectedPowId) || state.powItems[0] || null;
    const taskDetail = state.selectedTaskDetail?.task;
    const taskBa = taskDetail?.pow?.beforeAfter;
    const taskPowObj = taskBa ? {
      taskId: taskDetail.id,
      title: taskDetail.title,
      route: taskBa.route || '',
      beforeNote: taskBa.beforeNote || '',
      afterNote: taskBa.afterNote || '',
      beforeUrl: taskBa.beforeUrl || (taskBa.beforePath ? `/api/pow-media/${encodeURIComponent(taskDetail.id)}/before.png` : null),
      afterUrl: taskBa.afterUrl || (taskBa.afterPath ? `/api/pow-media/${encodeURIComponent(taskDetail.id)}/after.png` : null),
    } : null;

    host.querySelectorAll('[data-pow-id]').forEach((row) => {
      row.addEventListener('click', () => { state.selectedPowId = row.dataset.powId; paint(); });
    });
    host.querySelectorAll('.v5-pow-mode').forEach((b) => {
      b.addEventListener('click', () => { state.powMode = b.dataset.mode; paint(); });
    });
    host.querySelector('#v5-gal-fs-btn')?.addEventListener('click', () => { if (selPow) openPowFullscreenModal(selPow); });
    bindCompareSlider(host, 'taskpow', taskPowObj);
    bindCompareSlider(host, 'galpow', selPow);

    // Inbox bindings
    host.querySelector('#v5-inbox-search')?.addEventListener('input', (e) => {
      state.inboxSearch = e.target.value;
      paint();
      const inp = document.getElementById('v5-inbox-search');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });
    host.querySelectorAll('[data-ifilter]').forEach((b) => {
      b.addEventListener('click', () => { state.inboxFilter = b.dataset.ifilter; paint(); });
    });
    host.querySelector('#v5-msg-new')?.addEventListener('click', openNewMessageModal);
    host.querySelectorAll('[data-thread-id]').forEach((row) => {
      row.addEventListener('click', () => { state.selectedThreadId = row.dataset.threadId; paint(); });
    });
    host.querySelector('#v5-inbox-ack')?.addEventListener('click', async () => {
      const selTh = state.threads.find((t) => t.threadId === state.selectedThreadId);
      if (!selTh) return;
      try {
        await api('/api/mail/ack', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ threadId: selTh.threadId }) });
        window.wrklUI?.toast('Marked read ✓');
        await loadThreads();
        paint();
      } catch {}
    });
    host.querySelector('#v5-reply-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const selTh = state.threads.find((t) => t.threadId === state.selectedThreadId);
      const bodyEl = host.querySelector('#v5-reply-body');
      const toEl = host.querySelector('#v5-reply-to');
      const btn = host.querySelector('#v5-reply-send');
      const body = bodyEl?.value.trim();
      if (!body || !selTh || btn?.disabled) return;
      btn.disabled = true; btn.textContent = 'Sending…';
      try {
        await api('/api/mail/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: toEl?.value.trim() || 'antigravity',
            subject: selTh.subject,
            threadId: selTh.threadId,
            taskId: selTh.taskId || null,
            projectId: getPid(),
            body,
          }),
        });
        window.wrklUI?.toast('Reply sent ✓');
        await loadThreads();
        paint();
      } catch (err) {
        btn.disabled = false; btn.textContent = 'Send';
        window.wrklUI?.toast(err.message || 'Reply failed', 'error');
      }
    });
  }

  async function renderRunnersV5(tab = null) {
    if (tab) state.tab = tab;
    stopLogPoll();
    await Promise.all([
      loadWorkersAndRefinery(),
      state.tab === 'queue' || !state.tasks.length ? loadQueueData() : Promise.resolve(),
      state.tab === 'pow' || !state.powItems.length ? loadPowGallery() : Promise.resolve(),
      state.tab === 'messages' || !state.threads.length ? loadThreads() : Promise.resolve(),
    ]);
    if (state.tab === 'runners') await loadSelectedWorkerLog();
    paint();

    if (state.tab === 'runners') {
      state.logPollTimer = setInterval(async () => {
        if (!document.getElementById('view-briefing')?.classList.contains('active') || state.tab !== 'runners') {
          stopLogPoll();
          return;
        }
        await loadSelectedWorkerLog();
        const pre = document.getElementById('v5-log-pre');
        if (pre) {
          const filt = state.logFilter.trim().toLowerCase();
          const lines = filt ? state.logLines.filter((l) => String(l).toLowerCase().includes(filt)) : state.logLines;
          pre.textContent = lines.join('\n') || 'Waiting for agent output…';
          if (state.logFollow) pre.scrollTop = pre.scrollHeight;
        }
      }, 3500);
    }
  }

  window.renderRunnersV5 = renderRunnersV5;
})();
