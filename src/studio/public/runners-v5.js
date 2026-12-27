/* Workloom Studio v5 — Linear-Grade Runners, Live Logs, Task Queue, Visual PoW Compare & Team Messages
 *
 * Unifies #view-briefing, #view-stories, and #view-inbox into one cohesive Apple × Linear Master-Detail console:
 *   1. Runners & Live Logs — grouped runner rail + On/Off toggles + Refinery bar + always-on live log stream
 *   2. Task Queue          — Linear issue rows + sticky inspector (git diff stat, PoW, Coach / Hand to CTO / Park)
 *   3. Visual PoW Gallery  — Before ↔ After interactive draggable comparison slider & side-by-side lightbox
 *   4. Team Messages       — Linear split inbox with inline replies & direct compose to CTO / VPs
 */
(() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  async function api(url, opts) {
    const r = await fetch(url, opts);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
    return d;
  }

  const state = {
    tab: 'runners', // runners | queue | pow | messages
    workers: [],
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
    taskFilter: '',
    taskStatusFilter: 'all',
    powItems: [],
    selectedPowId: null,
    powMode: 'slider', // slider | side
    threads: [],
    selectedThreadId: null,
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
      state.logLines = ['(No live log output recorded for this runner yet.)'];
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
    if (state.selectedTaskId) {
      state.selectedTaskDetail = await api(`/api/mcp/tasks/${encodeURIComponent(state.selectedTaskId)}/detail`).catch(() => null);
    } else {
      state.selectedTaskDetail = null;
    }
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

  function renderCompareWidget(item, idPrefix = 'pow') {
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
        <div class="v5-compare-stage">
          <img class="v5-compare-after" src="${esc(after)}" alt="After" />
          <div class="v5-compare-before-clip" id="${idPrefix}-clip" style="width:50%">
            <img class="v5-compare-before" src="${esc(before)}" alt="Before" />
          </div>
          <div class="v5-compare-divider" id="${idPrefix}-div" style="left:50%"><span>↔</span></div>
          <span class="v5-compare-lbl is-left">BEFORE</span>
          <span class="v5-compare-lbl is-right">AFTER</span>
        </div>
        <input type="range" min="0" max="100" value="50" class="v5-compare-range" id="${idPrefix}-range" aria-label="Before and after comparison slider" />
        <div class="v5-compare-notes">
          <span><strong>Before:</strong> ${esc(item.beforeNote || 'Original state')}</span>
          <span><strong>After:</strong> ${esc(item.afterNote || 'Updated state')}</span>
        </div>
      </div>
    `;
  }

  function bindCompareSlider(root, idPrefix = 'pow') {
    const range = root.querySelector(`#${idPrefix}-range`);
    const clip = root.querySelector(`#${idPrefix}-clip`);
    const div = root.querySelector(`#${idPrefix}-div`);
    if (!range || !clip || !div) return;
    range.addEventListener('input', () => {
      const pct = `${range.value}%`;
      clip.style.width = pct;
      div.style.left = pct;
    });
  }

  function renderRunnersPane() {
    const vps = state.workers.filter((w) => w.isLead || String(w.id).startsWith('vp'));
    const builders = state.workers.filter((w) => !vps.includes(w) && !/deepseek/i.test(w.id));
    const reviewers = state.workers.filter((w) => !vps.includes(w) && /deepseek/i.test(w.id));
    const groups = [
      { title: 'VP Leads & Reviewers', items: vps },
      { title: 'Codex Builders', items: builders },
      { title: 'L1 Audit & Review', items: reviewers },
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
          <span class="v5-pill ${ref.running ? 'is-accent' : 'is-good'}">${ref.running ? 'Refinery Merging…' : 'Refinery Ready'}</span>
          <span class="mono" style="font-size:12px;font-weight:600">${esc(ref.branch || 'foundry/integration')} @ ${esc(ref.head || 'HEAD')}</span>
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
          <div class="v5-pane-head">
            <strong>Runners (${onCnt}/${state.workers.length} on · ${activeCnt} active)</strong>
          </div>
          <div class="v5-runner-scroll">
            ${groups.map((g) => `
              <div class="v5-group-lbl">${esc(g.title)}</div>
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
            `).join('')}
          </div>
        </div>

        <div class="v5-log-pane">
          <div class="v5-log-head">
            <div style="display:flex;align-items:center;gap:8px;min-width:0">
              <span class="v5-status-dot ${workerTone(sel?.state)}"></span>
              <strong style="font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(sel ? (sel.label || sel.id) : 'Select a runner')}</strong>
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
          <pre id="v5-log-pre" class="v5-log-pre">${esc(filteredLines.join('\n') || 'Waiting for runner output…')}</pre>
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
            `).join('') : '<div class="td-list-empty"><strong>No matching tasks</strong><span>Switch project scope or clear filters.</span></div>'}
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
              <div class="muted" style="font-size:12px">Owner: <strong>${esc(detail.owner || 'Unassigned')}</strong> · Branch: <span class="mono">${esc(detail.branch || '—')}</span></div>
              ${detail.description ? `<p style="margin:0;font-size:12.5px;line-height:1.55;color:var(--v2-body);white-space:pre-wrap">${esc(detail.description.slice(0, 900))}</p>` : ''}
              ${powCard ? `
                <div class="td-section">
                  <div class="td-section-head">
                    <strong>Visual Proof of Work (Before ↔ After)</strong>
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
                <button type="button" class="btn-secondary" id="v5-task-cto">Escalate to CTO</button>
              </div>
            </div>
          ` : '<div class="td-inspector-empty"><h3>Select a task to inspect</h3><p class="muted">See full diff stats, Visual PoW Before/After comparisons, and trigger coaching or escalation.</p></div>'}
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
          <p class="muted" style="margin:0;font-size:13px">Whenever builders attach Before/After Playwright screenshots on <code>wl_task_submit_pow</code>, they appear here with interactive Before ↔ After comparison sliders.</p>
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
    const sel = state.threads.find((t) => t.threadId === state.selectedThreadId) || state.threads[0] || null;
    return `
      <div class="td-split">
        <div class="td-list-pane">
          <div class="v5-pane-head" style="justify-content:space-between">
            <strong>Team Threads (${state.threads.length})</strong>
            <button type="button" class="btn-primary" id="v5-msg-new" style="font-size:11.5px;padding:4px 10px">+ New Message</button>
          </div>
          <div class="td-rows">
            ${state.threads.length ? state.threads.map((th) => {
              const unread = (th.messages || []).some((m) => !m.acked && ['owner', 'ceo', 'cxo'].includes(String(m.to || '').toLowerCase()));
              return `
                <div class="td-row ${th.threadId === sel?.threadId ? 'is-selected' : ''}" data-thread-id="${esc(th.threadId)}">
                  <div class="td-row-main">
                    <div class="td-row-title">${unread ? '<span class="v5-unread-dot"></span>' : ''}${esc(th.subject || th.threadId)}</div>
                    <div class="td-row-meta">
                      <span>${esc((th.participants || []).slice(0, 3).join(' · '))}</span>
                      <span class="v5-pill">${(th.messages || []).length}</span>
                      <span class="td-row-time">${esc(relTime(th.updatedAt))}</span>
                    </div>
                  </div>
                </div>
              `;
            }).join('') : '<div class="td-list-empty"><strong>No threads yet</strong><span>Click + New Message to reach your CTO or VPs directly.</span></div>'}
          </div>
        </div>

        <aside class="td-inspector">
          ${sel ? `
            <div class="td-inspector-inner">
              <div class="td-insp-top">
                <strong style="font-size:14px">${esc(sel.subject || sel.threadId)}</strong>
                <span class="mono muted" style="font-size:11px">${esc((sel.participants || []).join(', '))}</span>
              </div>
              <div class="v5-msg-stream">
                ${(sel.messages || []).map((m) => `
                  <div class="v5-msg-bubble ${m.from === 'owner' ? 'is-owner' : ''}">
                    <div class="v5-msg-meta">
                      <strong>${esc(m.from)}</strong> → <span>${esc(m.to)}</span>
                      <span class="muted" style="margin-left:auto">${esc(relTime(m.at))}</span>
                    </div>
                    <div class="v5-msg-body">${esc(m.body)}</div>
                  </div>
                `).join('')}
              </div>
              <form id="v5-reply-form" class="v5-reply-form">
                <input id="v5-reply-to" class="v2-input" style="max-width:170px" value="${esc((sel.participants || []).find((p) => p !== 'owner') || 'antigravity')}" placeholder="To agent…" />
                <input id="v5-reply-body" class="v2-input" style="flex:1" placeholder="Reply on this thread…" required />
                <button type="submit" class="btn-primary" id="v5-reply-send" style="font-size:12px;padding:6px 12px">Send</button>
              </form>
            </div>
          ` : '<div class="td-inspector-empty"><h3>Select a thread or send a message</h3><p class="muted">Direct messages go straight into the agent\'s wl-mcp inbox.</p></div>'}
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
              <option value="antigravity">CTO (antigravity)</option>
              <option value="agy-vp-platform-primitives">VP-1 · Platform Primitives</option>
              <option value="agy-vp-pilot-integrations">VP-1 · Pilot Integrations</option>
              <option value="agy-vp">VP Lead (agy-vp)</option>
            </select>
          </label>
          <label class="td-field">
            <span>Subject</span>
            <input id="v5-nm-sub" class="v2-input" required placeholder="Short directive or question…" />
          </label>
        </div>
        <label class="td-field">
          <span>Message</span>
          <textarea id="v5-nm-body" class="v2-input" rows="5" required placeholder="Write clear instructions for your CTO or VP…"></textarea>
        </label>
        <div style="display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="btn-secondary" id="v5-nm-cancel">Cancel</button>
          <button type="submit" class="btn-primary" id="v5-nm-send">Send Message</button>
        </div>
      </form>
    `;
    window.wrklUI?.openModal({
      title: 'New Team Message',
      subtitle: 'Delivered immediately via wl-mcp (Push-on-Mail wakes CTO automatically)',
      bodyHtml,
      onMount: (el, close) => {
        el.querySelector('#v5-nm-cancel')?.addEventListener('click', close);
        el.querySelector('#v5-new-msg-form')?.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          const btn = el.querySelector('#v5-nm-send');
          if (btn.disabled) return;
          btn.disabled = true;
          btn.textContent = 'Sending…';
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
            btn.disabled = false;
            btn.textContent = 'Send Message';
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
          <h1 style="margin:3px 0 4px;font-size:22px;letter-spacing:-0.025em">Runners &amp; Queue</h1>
          <p class="v2-lead" style="margin:0">Live worker logs, task queue, Before ↔ After visual proofs, and direct team inbox.</p>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <button type="button" class="btn-secondary" id="v5-open-cxo-term">Open CXO Terminal →</button>
          <button type="button" class="btn-primary" id="v5-refresh-all">Refresh</button>
        </div>
      </div>

      <div class="td-bucket-tabs" style="margin-bottom:14px">
        <button type="button" class="td-bucket-tab v5-subtab ${state.tab === 'runners' ? 'active' : ''}" data-tab="runners">
          <span>Runners &amp; Live Logs</span><span class="td-b-count">${activeRunners} active</span>
        </button>
        <button type="button" class="td-bucket-tab v5-subtab ${state.tab === 'queue' ? 'active' : ''}" data-tab="queue">
          <span>Task Queue</span><span class="td-b-count">${state.tasks.length}</span>
        </button>
        <button type="button" class="td-bucket-tab v5-subtab ${state.tab === 'pow' ? 'active' : ''}" data-tab="pow">
          <span>Visual PoW Gallery</span><span class="td-b-count">${state.powItems.length}</span>
        </button>
        <button type="button" class="td-bucket-tab v5-subtab ${state.tab === 'messages' ? 'active' : ''}" data-tab="messages">
          <span>Messages</span><span class="td-b-count">${state.threads.length}</span>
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

    // Runners tab bindings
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
        state.busyIds.add(wid);
        paint();
        try {
          await api(`/api/workers/${encodeURIComponent(wid)}/${w.enabled ? 'stop' : 'start'}`, { method: 'POST' });
          window.wrklUI?.toast(`${w.label || wid} ${w.enabled ? 'turned off' : 'turned on'} ✓`);
          await loadWorkersAndRefinery();
        } catch (err) {
          window.wrklUI?.toast(err.message || 'Worker toggle failed', 'error');
        } finally {
          state.busyIds.delete(wid);
          paint();
        }
      });
    });

    host.querySelector('#v5-ref-tick')?.addEventListener('click', async (e) => {
      const b = e.currentTarget;
      b.disabled = true; b.textContent = 'Running…';
      try {
        await api('/api/refinery/tick', { method: 'POST' });
        window.wrklUI?.toast('Refinery merge pass triggered ✓');
        await loadWorkersAndRefinery();
      } catch (err) { window.wrklUI?.toast(err.message || 'Refinery failed', 'error'); }
      paint();
    });

    host.querySelector('#v5-all-on')?.addEventListener('click', async () => {
      try {
        await Promise.all(state.workers.filter((w) => !w.enabled && w.available !== false).map((w) => api(`/api/workers/${encodeURIComponent(w.id)}/start`, { method: 'POST' }).catch(() => {})));
        window.wrklUI?.toast('Enabled available runners ✓');
        await loadWorkersAndRefinery();
        paint();
      } catch {}
    });

    host.querySelector('#v5-all-off')?.addEventListener('click', () => {
      window.wrklUI?.openConfirm({
        title: 'Turn all runners off?',
        message: 'Active builds finish cleanly; runners will stop picking up new tasks.',
        confirmLabel: 'Turn All Off',
        danger: true,
        onConfirm: async () => {
          await Promise.all(state.workers.filter((w) => w.enabled).map((w) => api(`/api/workers/${encodeURIComponent(w.id)}/stop`, { method: 'POST' }).catch(() => {})));
          window.wrklUI?.toast('All runners turned off');
          await loadWorkersAndRefinery();
          paint();
        },
      });
    });

    const logPre = host.querySelector('#v5-log-pre');
    if (logPre && state.logFollow) logPre.scrollTop = logPre.scrollHeight;
    host.querySelector('#v5-log-filter')?.addEventListener('input', (e) => {
      state.logFilter = e.target.value;
      const filt = state.logFilter.trim().toLowerCase();
      const lines = filt ? state.logLines.filter((l) => String(l).toLowerCase().includes(filt)) : state.logLines;
      if (logPre) logPre.textContent = lines.join('\n') || '(No matching log lines)';
    });
    host.querySelector('#v5-log-follow')?.addEventListener('click', () => {
      state.logFollow = !state.logFollow;
      paint();
    });
    host.querySelector('#v5-log-copy')?.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(state.logLines.join('\n')); window.wrklUI?.toast('Log copied ✓'); } catch {}
    });
    host.querySelector('#v5-log-refresh')?.addEventListener('click', async () => {
      await loadSelectedWorkerLog();
      paint();
    });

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
        state.selectedTaskDetail = await api(`/api/mcp/tasks/${encodeURIComponent(state.selectedTaskId)}/detail`).catch(() => null);
        paint();
      });
    });
    host.querySelector('#v5-task-park')?.addEventListener('click', () => {
      const t = state.selectedTaskDetail?.task;
      if (!t) return;
      window.wrklParkTodo?.({
        title: t.title,
        body: t.description || '',
        bucket: 'now',
        projectId: t.projectId || undefined,
      });
    });
    host.querySelector('#v5-task-coach')?.addEventListener('click', async () => {
      const id = state.selectedTaskId;
      if (!id) return;
      const notes = prompt('Coaching note for retry:');
      if (!notes) return;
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
      try {
        await api(`/api/mcp/tasks/${encodeURIComponent(id)}/hand-cto`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ notes: 'Escalated from Studio Runners & Queue.' }) });
        window.wrklUI?.toast(`Escalated ${id} to CTO ✓`);
        await loadQueueData();
        paint();
      } catch (err) { window.wrklUI?.toast(err.message || 'Escalate failed', 'error'); }
    });

    // PoW gallery bindings
    host.querySelectorAll('[data-pow-id]').forEach((row) => {
      row.addEventListener('click', () => { state.selectedPowId = row.dataset.powId; paint(); });
    });
    host.querySelectorAll('.v5-pow-mode').forEach((b) => {
      b.addEventListener('click', () => { state.powMode = b.dataset.mode; paint(); });
    });
    bindCompareSlider(host, 'taskpow');
    bindCompareSlider(host, 'galpow');

    // Messages bindings
    host.querySelector('#v5-msg-new')?.addEventListener('click', openNewMessageModal);
    host.querySelectorAll('[data-thread-id]').forEach((row) => {
      row.addEventListener('click', () => { state.selectedThreadId = row.dataset.threadId; paint(); });
    });
    host.querySelector('#v5-reply-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const sel = state.threads.find((t) => t.threadId === state.selectedThreadId);
      const bodyEl = host.querySelector('#v5-reply-body');
      const toEl = host.querySelector('#v5-reply-to');
      const btn = host.querySelector('#v5-reply-send');
      const body = bodyEl?.value.trim();
      if (!body || !sel || btn?.disabled) return;
      btn.disabled = true; btn.textContent = 'Sending…';
      try {
        await api('/api/mail/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: toEl?.value.trim() || 'antigravity',
            subject: sel.subject,
            threadId: sel.threadId,
            taskId: sel.taskId || null,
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
          pre.textContent = lines.join('\n') || 'Waiting for runner output…';
          if (state.logFollow) pre.scrollTop = pre.scrollHeight;
        }
      }, 3500);
    }
  }

  window.renderRunnersV5 = renderRunnersV5;
})();
