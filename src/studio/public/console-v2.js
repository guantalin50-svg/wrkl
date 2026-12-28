/* Workloom Studio & wrkl v3.0 — Direction A · Linear Precision Console Shell
 * - 6 Calm Product-Engineering Views: Overview, Reports & Audits, Product Planning, Engineering, Knowledge, System
 * - Global Apple × Linear Primitives (`window.wrklUI`): Frosted Modal, Confirm Dialog, Slide-Over Form Drawer, Wide Reader Drawer, Toast
 * - 0ms Instant Cmd+K Command Palette (Keyboard Navigation: ↑ ↓ Enter Esc)
 * - Full Read-Only Viewer Mode compatibility (`WRKL_STUDIO_READ_ONLY=1`) without deleting interactive capabilities
 */
(() => {
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function applySavedTheme() {
    const saved = localStorage.getItem('wrkl_theme') || 'light';
    document.documentElement.dataset.theme = saved;
  }

  async function apiJson(url, opts) {
    const r = await fetch(url, opts);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
    return d;
  }

  const GROUP_FOR_VIEW = {
    home: 'home',
    todos: 'todos',
    terminal: 'terminal',
    live: 'live',
    departments: 'departments',
    captures: 'captures',
    briefing: 'briefing',
    stories: 'briefing',
    inbox: 'briefing',
    brain: 'brain',
    org: 'brain',
    health: 'health',
  };

  const VIEW_LABELS = {
    home: 'Overview',
    todos: 'To-Dos & Notes',
    terminal: 'Lead Terminal',
    live: 'Deep Audits',
    departments: 'Artboards & Specs',
    captures: 'Captures & QA',
    briefing: 'Agents & Queue',
    stories: 'Agents & Queue · Tasks',
    inbox: 'Agents & Queue · Messages',
    brain: 'Knowledge',
    org: 'Knowledge · Files',
    health: 'System',
  };

  const KIND_LABELS = {
    competitor_dossier: 'Competitor Research',
    opportunity_tree: 'Opportunity Tree',
    prd: 'PRD',
    design_pack: 'UI Prototype',
    asset_manifest: 'Visual Assets',
    feasibility_report: 'Feasibility',
    product_qa_report: 'UX QA',
    release_docs: 'Release Docs',
  };

  // ─── Reusable Apple × Linear UI Primitives (window.wrklUI) ───
  function toast(message, durationMs = 2600) {
    let stack = document.getElementById('v2-toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'v2-toast-stack';
      stack.className = 'v2-toast-stack';
      document.body.appendChild(stack);
    }
    const el = document.createElement('div');
    el.className = 'v2-toast';
    el.textContent = message;
    stack.appendChild(el);
    setTimeout(() => { el.remove(); }, durationMs);
  }

  function closeAllOverlays() {
    document.getElementById('v2-cmd-backdrop')?.classList.remove('open');
    document.getElementById('v2-modal-backdrop')?.classList.remove('open');
    document.getElementById('v2-drawer-backdrop')?.classList.remove('open');
    document.getElementById('v4-doc-backdrop')?.classList.remove('open');
    document.querySelector('.v2-create-menu')?.classList.remove('open');
  }

  // ─── Reusable Claude-Style Docs & PDF Artboard Modal (wrklUI.openDocArtboard) ───
  async function openDocArtboard({ url = '', doc = null, title = 'Document Reader' } = {}) {
    const bd = document.getElementById('v4-doc-backdrop');
    const iframe = document.getElementById('v4-doc-iframe');
    const titleEl = document.getElementById('v4-doc-modal-title');
    const tabLink = document.getElementById('v4-doc-open-tab');
    if (!bd || !iframe) return;
    if (titleEl) titleEl.textContent = title || doc?.title || 'Docs Artboard';
    bd.classList.add('open');
    bd.setAttribute('aria-hidden', 'false');

    if (url) {
      if (tabLink) { tabLink.href = url; tabLink.style.display = ''; }
      iframe.removeAttribute('srcdoc');
      iframe.src = url + (url.includes('?') ? '&' : '?') + 'embed=1';
    } else if (doc) {
      if (tabLink) tabLink.style.display = 'none';
      iframe.removeAttribute('src');
      iframe.srcdoc = '<!doctype html><html><body style="font-family:Archivo,sans-serif;padding:28px;color:#5D6172">Rendering Docs Artboard…</body></html>';
      try {
        const res = await fetch('/api/doc-artboards/render', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ doc, embed: true }),
        });
        const html = await res.text();
        iframe.srcdoc = html;
      } catch (err) {
        iframe.srcdoc = `<!doctype html><html><body style="font-family:sans-serif;padding:24px;color:#B91C1C">Failed to render document: ${esc(err.message)}</body></html>`;
      }
    }
  }

  function openModal({ title, subtitle = '', bodyHtml = '', footerHtml = '', wide = false, onMount = null }) {
    let bd = document.getElementById('v2-modal-backdrop');
    if (!bd) {
      bd = document.createElement('div');
      bd.id = 'v2-modal-backdrop';
      bd.className = 'v2-modal-backdrop';
      bd.addEventListener('click', (e) => { if (e.target === bd) bd.classList.remove('open'); });
      document.body.appendChild(bd);
    }
    bd.innerHTML = `
      <div class="v2-modal ${wide ? 'is-wide' : ''}" role="dialog" aria-modal="true">
        <div class="v2-modal-head">
          <div style="min-width:0">
            <h3>${esc(title)}</h3>
            ${subtitle ? `<div class="muted" style="font-size:12px;margin-top:2px">${esc(subtitle)}</div>` : ''}
          </div>
          <button id="v2-modal-close" class="btn-secondary" type="button" style="padding:4px 10px;font-size:12px">Close</button>
        </div>
        <div class="v2-modal-body">${bodyHtml}</div>
        ${footerHtml ? `<div class="v2-modal-foot">${footerHtml}</div>` : ''}
      </div>
    `;
    const close = () => bd.classList.remove('open');
    document.getElementById('v2-modal-close').onclick = close;
    requestAnimationFrame(() => bd.classList.add('open'));
    if (typeof onMount === 'function') onMount(bd, close);
    return { close, el: bd };
  }

  function openConfirm({ title, message, confirmLabel = 'Confirm', danger = false, onConfirm }) {
    return openModal({
      title,
      bodyHtml: `<p style="margin:0;color:var(--v2-body);font-size:13.5px;line-height:1.55">${esc(message)}</p>`,
      footerHtml: `
        <button id="v2-confirm-cancel" class="btn-secondary" type="button">Cancel</button>
        <button id="v2-confirm-ok" class="btn-primary" type="button" style="${danger ? 'background:var(--v2-bad) !important;color:#fff !important' : ''}">${esc(confirmLabel)}</button>
      `,
      onMount: (_bd, close) => {
        document.getElementById('v2-confirm-cancel').onclick = close;
        const okBtn = document.getElementById('v2-confirm-ok');
        okBtn.onclick = async () => {
          if (okBtn.disabled) return;
          okBtn.disabled = true;
          okBtn.textContent = 'Working…';
          try {
            await onConfirm?.();
            close();
          } catch (err) {
            okBtn.disabled = false;
            okBtn.textContent = confirmLabel;
            toast(err.message || 'Action failed');
          }
        };
      },
    });
  }

  function openDetailDrawer({ title, subtitle = '', eyebrow = '', bodyHtml = '', footerHtml = '', wide = true, onMount = null }) {
    let bd = document.getElementById('v2-drawer-backdrop');
    if (!bd) {
      bd = document.createElement('div');
      bd.id = 'v2-drawer-backdrop';
      bd.className = 'v2-drawer-backdrop';
      bd.addEventListener('click', (e) => { if (e.target === bd) bd.classList.remove('open'); });
      document.body.appendChild(bd);
    }
    bd.innerHTML = `
      <aside class="v2-drawer ${wide ? 'is-wide' : ''}" role="dialog" aria-modal="true">
        <div class="v2-drawer-head">
          <div style="min-width:0;flex:1">
            ${eyebrow ? `<div class="eyebrow" style="margin-bottom:4px">${esc(eyebrow)}</div>` : ''}
            <strong style="font-size:16px;letter-spacing:-0.02em;display:block">${esc(title)}</strong>
            ${subtitle ? `<div class="muted" style="font-size:12px;margin-top:3px">${esc(subtitle)}</div>` : ''}
          </div>
          <button id="v2-drawer-close" class="btn-secondary" type="button" style="padding:4px 10px;font-size:12px">Close</button>
        </div>
        <div class="v2-drawer-body">${bodyHtml}</div>
        ${footerHtml ? `<div class="v2-drawer-foot">${footerHtml}</div>` : ''}
      </aside>
    `;
    const close = () => bd.classList.remove('open');
    document.getElementById('v2-drawer-close').onclick = close;
    requestAnimationFrame(() => bd.classList.add('open'));
    if (typeof onMount === 'function') onMount(bd, close);
    return { close, el: bd };
  }

  function openDrawer({ title, subtitle = '', bodyHtml, submitLabel = 'Save', onSubmit }) {
    let bd = document.getElementById('v2-drawer-backdrop');
    if (!bd) {
      bd = document.createElement('div');
      bd.id = 'v2-drawer-backdrop';
      bd.className = 'v2-drawer-backdrop';
      bd.addEventListener('click', (e) => { if (e.target === bd) bd.classList.remove('open'); });
      document.body.appendChild(bd);
    }
    bd.innerHTML = `
      <aside class="v2-drawer" role="dialog" aria-modal="true">
        <div class="v2-drawer-head">
          <div style="min-width:0">
            <strong style="font-size:15.5px;letter-spacing:-0.02em;display:block">${esc(title)}</strong>
            ${subtitle ? `<div class="muted" style="font-size:12px;margin-top:3px">${esc(subtitle)}</div>` : ''}
          </div>
          <button id="v2-drawer-close" class="btn-secondary" type="button" style="padding:4px 10px;font-size:12px">Close</button>
        </div>
        <form id="v2-drawer-form" style="display:flex;flex-direction:column;flex:1;min-height:0">
          <div class="v2-drawer-body">
            ${bodyHtml}
            <div id="v2-drawer-status" style="font-size:12px;min-height:18px" class="muted"></div>
          </div>
          <div class="v2-drawer-foot">
            <button id="v2-drawer-cancel" class="btn-secondary" type="button">Cancel</button>
            <button id="v2-drawer-submit" class="btn-primary" type="submit">${esc(submitLabel)}</button>
          </div>
        </form>
      </aside>
    `;
    const close = () => bd.classList.remove('open');
    document.getElementById('v2-drawer-close').onclick = close;
    document.getElementById('v2-drawer-cancel').onclick = close;
    requestAnimationFrame(() => bd.classList.add('open'));

    const form = document.getElementById('v2-drawer-form');
    const submitBtn = document.getElementById('v2-drawer-submit');
    const statusEl = document.getElementById('v2-drawer-status');
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (submitBtn.disabled) return;
      submitBtn.disabled = true;
      const origTxt = submitBtn.textContent;
      submitBtn.textContent = 'Saving…';
      statusEl.style.color = 'var(--v2-muted)';
      statusEl.textContent = 'Running operation…';
      try {
        const msg = await onSubmit(new FormData(form), form);
        statusEl.style.color = 'var(--v2-good)';
        statusEl.textContent = msg || 'Saved';
        toast(msg || 'Saved');
        setTimeout(close, 500);
      } catch (err) {
        statusEl.style.color = 'var(--v2-bad)';
        statusEl.textContent = err.message || 'Operation failed';
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = origTxt;
      }
    };
  }

  function ensureSectionBar(viewId) {
    const sec = document.getElementById(`view-${viewId}`);
    if (!sec || ['home', 'live', 'health', 'todos', 'terminal', 'briefing', 'brain'].includes(viewId)) return;
    if (sec.querySelector('.v2-auto-bar')) return;

    const bar = document.createElement('div');
    bar.className = 'v2-auto-bar';
    let tabsHtml = '';
    if (['briefing', 'stories', 'inbox'].includes(viewId)) {
      tabsHtml = `
        <div class="v2-page-head" style="margin-bottom:14px">
          <div>
            <div class="eyebrow">Engineering</div>
            <h1>${viewId === 'briefing' ? 'Delivery Overview' : viewId === 'stories' ? 'Queue & Runners' : 'Messages'}</h1>
            <p class="v2-lead">Active implementation waves, automated runners, integration queue, and team threads.</p>
          </div>
          <div class="v2-head-actions">
            <button class="btn-primary v2-bar-ft v2-write-only" type="button">+ Fast-Track Task</button>
          </div>
        </div>
        <div class="v2-tabs" role="tablist">
          <button class="v2-tab ${viewId === 'briefing' ? 'selected' : ''}" data-sub="briefing" type="button">Overview</button>
          <button class="v2-tab ${viewId === 'stories' ? 'selected' : ''}" data-sub="stories" type="button">Queue &amp; Runners</button>
          <button class="v2-tab ${viewId === 'inbox' ? 'selected' : ''}" data-sub="inbox" type="button">Messages</button>
        </div>
      `;
    } else if (['brain', 'org'].includes(viewId)) {
      tabsHtml = `
        <div class="v2-page-head" style="margin-bottom:14px">
          <div>
            <div class="eyebrow">Knowledge</div>
            <h1>${viewId === 'brain' ? 'Active Decisions & Index' : 'Workspace Map & Documents'}</h1>
            <p class="v2-lead">Searchable project decisions, founding specs, lineage links, and verified architecture docs.</p>
          </div>
        </div>
        <div class="v2-tabs" role="tablist">
          <button class="v2-tab ${viewId === 'brain' ? 'selected' : ''}" data-sub="brain" type="button">Active Decisions &amp; Search</button>
          <button class="v2-tab ${viewId === 'org' ? 'selected' : ''}" data-sub="org" type="button">Workspace Map &amp; Documents</button>
        </div>
      `;
    }
    if (!tabsHtml) return;
    bar.innerHTML = tabsHtml;
    sec.prepend(bar);
    bar.querySelectorAll('.v2-tab[data-sub]').forEach((b) => { b.onclick = () => switchView(b.dataset.sub); });
    const ft = bar.querySelector('.v2-bar-ft');
    if (ft) ft.onclick = () => openActionDrawer('fast-track-story');
  }

  function switchView(viewId) {
    const target = document.getElementById(`view-${viewId}`) ? viewId : 'home';
    document.querySelectorAll('main.stage > section.view').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `view-${target}`);
    });
    const navGroup = GROUP_FOR_VIEW[target] || target;
    document.querySelectorAll('.v2-nav-btn, .tab, .m-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === navGroup || btn.dataset.view === target);
    });
    const crumb = document.getElementById('v2-crumb-current');
    if (crumb) crumb.textContent = VIEW_LABELS[target] || target;
    document.body.classList.remove('v2-mobile-rail-open');
    ensureSectionBar(target);
    const curHash = location.hash || '';
    const keepQuery = curHash.startsWith(`#${target}?`) ? curHash.slice(target.length + 1) : '';
    try { history.replaceState(null, '', `#${target}${keepQuery}`); } catch {}
    if (target === 'home') renderHomeView();
    if (target === 'todos' && typeof window.renderTodosView === 'function') window.renderTodosView();
    if (target === 'terminal' && typeof window.renderTerminalView === 'function') window.renderTerminalView();
    if (target === 'org' && typeof window.renderOrgMapView === 'function') window.renderOrgMapView();
    if (target === 'departments' && typeof window.renderDepartmentsView === 'function') window.renderDepartmentsView();
    if (target === 'captures' && typeof window.renderCapturesView === 'function') window.renderCapturesView();
    if (target === 'briefing') {
      if (typeof window.renderRunnersV5 === 'function') window.renderRunnersV5('runners');
      else if (typeof window.__refreshBrief === 'function') window.__refreshBrief();
    }
    if (target === 'inbox') {
      if (typeof window.renderRunnersV5 === 'function') { switchView('briefing'); window.renderRunnersV5('messages'); return; }
      if (typeof window.__refreshInbox === 'function') window.__refreshInbox(true);
    }
    if (target === 'stories') {
      if (typeof window.renderRunnersV5 === 'function') { switchView('briefing'); window.renderRunnersV5('queue'); return; }
      if (typeof window.__refreshStudioWorkers === 'function') window.__refreshStudioWorkers();
    }
    if (target === 'health') {
      if (typeof window.renderSystemV5 === 'function') window.renderSystemV5();
      else if (typeof window.__refreshStudioWorkers === 'function') window.__refreshStudioWorkers();
    }
    if (target === 'live') {
      if (typeof window.renderConsultancyHub === 'function') window.renderConsultancyHub('cases');
      else if (typeof window.renderLiveRoom === 'function') window.renderLiveRoom();
    }
    if (target === 'brain') {
      if (typeof window.renderKnowledgeV5 === 'function') window.renderKnowledgeV5();
      else renderBrainView();
    }
  }

  function statusTone(st) {
    const s = String(st || '').toLowerCase();
    if (['approved', 'completed', 'done', 'promoted', 'clean', 'green'].includes(s)) return 'is-good';
    if (['failed', 'error', 'changes_requested', 'blocked'].includes(s)) return 'is-bad';
    if (['running', 'in_review', 'in_progress', 'pending'].includes(s)) return 'is-warn';
    return 'is-neutral';
  }

  // ─── Central Reactive Project Store (0ms Switch Across All 9 Views) ───
  const projectListeners = new Set();
  let cachedProjects = [];
  let cachedWorkers = [];
  let wbActiveWorker = 'summary';
  let wbReplEntries = [];

  function getActiveProjectId() {
    const sel = document.getElementById('project-select');
    const v = window.__activeProjectId || sel?.value || 'all';
    return v === 'default' ? 'all' : v;
  }

  function renderProjectPills() {
    const host = document.getElementById('v4-project-pills');
    const cur = getActiveProjectId();
    const curObj = cachedProjects.find((p) => p.id === cur);
    const curLabel = cur === 'all' ? `All Projects (${cachedProjects.length})` : (curObj?.name || cur);
    if (host) {
      host.innerHTML = `
        <button type="button" class="v5-proj-trigger" id="v5-proj-trigger" title="Switch workspace scope">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(curLabel)}</span>
          <span class="muted" style="flex-shrink:0">▾</span>
        </button>
        <div class="v5-proj-popover" id="v5-proj-popover" style="display:none">
          <input id="v5-proj-search" class="v2-input" placeholder="Search ${cachedProjects.length} projects…" autocomplete="off" />
          <div id="v5-proj-list" class="v5-proj-list"></div>
        </div>
      `;
      const trig = host.querySelector('#v5-proj-trigger');
      const pop = host.querySelector('#v5-proj-popover');
      const srch = host.querySelector('#v5-proj-search');
      const listEl = host.querySelector('#v5-proj-list');
      const items = [{ id: 'all', name: 'All Projects', sub: 'Workspace-wide view' }, ...[...cachedProjects].reverse().filter((p) => p.id !== 'all')];
      const paintOpts = (q = '') => {
        const ql = q.trim().toLowerCase();
        const hits = items.filter((p) => !ql || `${p.id} ${p.name || ''}`.toLowerCase().includes(ql));
        listEl.innerHTML = hits.map((p) => `
          <button type="button" class="v5-proj-opt ${cur === p.id ? 'active' : ''}" data-proj="${esc(p.id)}">
            <strong>${esc(p.name || p.id)}</strong>
            <span class="mono muted">${esc(p.id)}</span>
          </button>
        `).join('') || '<div class="muted" style="padding:10px;font-size:12px">No matching projects.</div>';
        listEl.querySelectorAll('.v5-proj-opt').forEach((b) => {
          b.onclick = () => { pop.style.display = 'none'; setProject(b.dataset.proj); };
        });
      };
      paintOpts();
      trig.onclick = (e) => {
        e.stopPropagation();
        const open = pop.style.display !== 'block';
        pop.style.display = open ? 'block' : 'none';
        if (open) { paintOpts(); setTimeout(() => srch?.focus(), 20); }
      };
      srch.oninput = () => paintOpts(srch.value);
      if (!window.__wrklProjDocClick) {
        window.__wrklProjDocClick = true;
        document.addEventListener('click', (e) => {
          const p = document.getElementById('v5-proj-popover');
          if (p && p.style.display === 'block' && !e.target.closest('#v4-project-pills')) p.style.display = 'none';
        });
      }
    }
    const crumbProj = document.getElementById('v2-crumb-proj');
    if (crumbProj) crumbProj.textContent = cur === 'all' ? 'all' : cur;
    const capScope = document.getElementById('v4-cap-scope-chip');
    if (capScope) capScope.textContent = cur === 'all' ? 'all' : cur;
  }

  function refreshActiveViewNow() {
    const activeSec = document.querySelector('main.stage > section.view.active');
    const id = activeSec?.id || 'view-home';
    if (id === 'view-home') renderHomeView();
    else if (id === 'view-todos') window.renderTodosView?.();
    else if (id === 'view-terminal') window.renderTerminalView?.();
    else if (id === 'view-live') window.renderConsultancyHub?.();
    else if (id === 'view-departments') window.renderDepartmentsView?.();
    else if (id === 'view-captures') window.renderCapturesView?.();
    else if (id === 'view-briefing') window.renderRunnersV5 ? window.renderRunnersV5() : window.__refreshBrief?.();
    else if (id === 'view-health') window.renderSystemV5 ? window.renderSystemV5() : window.__refreshStudioWorkers?.();
    else if (id === 'view-stories') window.__refreshStudioWorkers?.();
    else if (id === 'view-inbox') window.__refreshInbox?.(true);
    else if (id === 'view-brain') window.renderKnowledgeV5 ? window.renderKnowledgeV5() : renderBrainView();
    else if (id === 'view-org') window.renderOrgMapView?.();
  }

  function setProject(nextId) {
    const clean = (!nextId || nextId === 'default') ? 'all' : String(nextId);
    const t0 = performance.now();
    window.__activeProjectId = clean;
    try { localStorage.setItem('wl-user-project-filter', clean); } catch {}
    const sel = document.getElementById('project-select');
    if (sel && sel.value !== clean) sel.value = clean;
    renderProjectPills();
    refreshActiveViewNow();
    projectListeners.forEach((fn) => { try { fn(clean); } catch {} });
    const dt = Math.max(0.1, performance.now() - t0).toFixed(1);
    const msEl = document.getElementById('v4-scope-ms');
    if (msEl) msEl.textContent = `${dt}ms`;
    const geekEl = document.getElementById('v4-geek-stats');
    if (geekEl) geekEl.textContent = `EASTER EGG · SHELL_FOUC=0ms · STORE_SYNC=${dt}ms · SCOPE=${clean} · ARTBOARDS=DESIGN+DOCS · MCP=LIVE`;
  }

  function greetingWord() {
    const hr = new Date().getHours();
    if (hr < 12) return 'Good morning';
    if (hr < 17) return 'Good afternoon';
    return 'Good evening';
  }

  // ─── Direction 2 Dockable Dark Live Stream & Interactive REPL Workbench ───
  function appendReplEntry(tag, text, tone = '') {
    wbReplEntries.unshift({ tag, text, tone, at: new Date().toTimeString().slice(0, 8) });
    if (wbReplEntries.length > 25) wbReplEntries.pop();
    renderWorkbenchBody();
  }

  async function renderWorkbenchBody() {
    const body = document.getElementById('v4-wb-log');
    const label = document.getElementById('v4-wb-stream-label');
    if (!body) return;
    if (wbActiveWorker !== 'summary') {
      if (label) label.textContent = `LIVE STREAM · ${wbActiveWorker.toUpperCase()}`;
      body.innerHTML = '<div class="v4-wb-entry">Streaming agent log…</div>';
      try {
        const res = await apiJson(`/api/workers/${encodeURIComponent(wbActiveWorker)}/log?lines=140`);
        const raw = Array.isArray(res.lines) ? res.lines.join('\n') : (res.log || res.output || '(no log lines yet)');
        body.innerHTML = `<div class="v4-wb-entry is-ok"><div class="v4-wb-entry-tag"><span>${esc(res.label || wbActiveWorker)} · LIVE TAIL</span><span>${esc(res.state || 'live')}${res.pid ? ` · PID ${res.pid}` : ''}</span></div>${esc(raw)}</div>`;
        body.scrollTop = body.scrollHeight;
      } catch (err) {
        body.innerHTML = `<div class="v4-wb-entry is-warn">${esc(err.message)}</div>`;
      }
      return;
    }
    if (label) label.textContent = `LIVE TELEMETRY · ${getActiveProjectId().toUpperCase()}`;
    const [tel, brief] = await Promise.all([
      apiJson('/api/system/telemetry').catch(() => null),
      apiJson(`/api/brief${getActiveProjectId() !== 'all' ? `?projectId=${encodeURIComponent(getActiveProjectId())}` : ''}`).catch(() => null),
    ]);
    const h = tel?.host || {};
    const t = tel?.proxy?.totals || {};
    const d = tel?.delivery || {};
    const b = tel?.baselines || {};
    const wd = tel?.watchdog?.events || [];
    const cachePct = t.inTokensToday > 0 ? Math.round((t.cachedTokensToday / t.inTokensToday) * 100) : 0;

    const metricsHtml = `
      <div class="v4-wb-entry is-ok">
        <div class="v4-wb-entry-tag"><span>HOST &amp; BUDGET PULSE</span><span>${esc(tel?.proxy?.utcDay || 'LIVE')}</span></div>
        <div>RAM: <strong>${esc(h.usedMemGb ?? '--')}/${esc(h.totalMemGb ?? '--')} GiB</strong> · Load: <strong>${esc(h.load1m ?? '--')}</strong> · Disk free: <strong>${esc(h.disk?.freeGb ?? '--')} GiB</strong></div>
        <div>Spend Today: <strong>$${Number(t.spentTodayUsd || 0).toFixed(2)}</strong> · Cache Hit: <strong>${cachePct}%</strong> (saved $${Number(t.cachedSavingsTodayUsd || 0).toFixed(2)})</div>
        <div>Delivery: <strong>${d.mergedToday ?? 0}</strong> merged today · <strong>${d.mergedAll ?? 0}</strong> all-time · Build P50: <strong>${b.build?.p50Min ?? 0}m</strong> · Review P50: <strong>${b.review?.p50Min ?? 0}m</strong></div>
      </div>
    `;

    const refHtml = brief?.refinery ? `
      <div class="v4-wb-entry">
        <div class="v4-wb-entry-tag"><span>MERGE QUEUE</span><span>${esc(brief.refinery.branch || 'integration')} @ ${esc(brief.refinery.head || 'HEAD')}</span></div>
        <div>${esc(brief.refinery.lastMessage || 'Idle — watching for accepted tasks.')}</div>
      </div>
    ` : '';

    const wdHtml = wd.slice(0, 3).map((ev) => `
      <div class="v4-wb-entry is-warn">
        <div class="v4-wb-entry-tag"><span>WATCHDOG · ${esc(ev.type)}</span><span>${esc(String(ev.at || '').slice(11, 19))}</span></div>
        <div>${esc(ev.summary)}</div>
      </div>
    `).join('');

    const workerCards = cachedWorkers.filter((w) => w.pid || w.running || w.state === 'working' || w.enabled).slice(0, 6).map((w) => `
      <div class="v4-wb-entry ${w.pid || w.state === 'working' ? 'is-ok' : ''}" style="cursor:pointer" data-wb-open="${esc(w.key || w.id)}">
        <div class="v4-wb-entry-tag"><span>${esc(w.label || w.key || w.id)}</span><span>${esc(w.state || 'watching')}${w.runs ? ` · ${w.runs} runs` : ''}</span></div>
        <div>${esc(String(w.lastLine || w.currentTaskTitle || 'Standing by on wl-mcp queue').slice(0, 140))}</div>
      </div>
    `).join('');
    const replHtml = wbReplEntries.map((e) => `
      <div class="v4-wb-entry ${e.tone ? `is-${e.tone}` : ''}">
        <div class="v4-wb-entry-tag"><span>${esc(e.tag)}</span><span>${esc(e.at)}</span></div>
        <div>${esc(e.text)}</div>
      </div>
    `).join('');
    body.innerHTML = (replHtml || '') + metricsHtml + refHtml + wdHtml + (workerCards || '<div class="v4-wb-entry">Type <strong>:help</strong>, <strong>:geek</strong>, or <strong>:audit</strong> below — or click any agent tab above.</div>');
    body.querySelectorAll('[data-wb-open]').forEach((el) => {
      el.onclick = () => { wbActiveWorker = el.dataset.wbOpen; renderWorkbenchTabs(); renderWorkbenchBody(); };
    });
  }

  function renderWorkbenchTabs() {
    const tabs = document.getElementById('v4-wb-worker-tabs');
    if (!tabs) return;
    const activeFirst = [
      ...cachedWorkers.filter((w) => w.pid || w.running || w.state === 'running' || w.state === 'working'),
      ...cachedWorkers.filter((w) => !(w.pid || w.running || w.state === 'running' || w.state === 'working') && !/^vp-/.test(w.id || '')),
    ];
    const list = [{ key: 'summary', label: 'Fleet & REPL' }, ...activeFirst.slice(0, 8).map((w) => ({ key: w.key || w.id, label: (w.key || w.id) }))];
    tabs.innerHTML = list.map((t) => `<button type="button" class="v4-wb-tab ${wbActiveWorker === t.key ? 'on' : ''}" data-wbt="${esc(t.key)}">${esc(t.label)}</button>`).join('');
    tabs.querySelectorAll('.v4-wb-tab').forEach((b) => {
      b.onclick = () => { wbActiveWorker = b.dataset.wbt; renderWorkbenchTabs(); renderWorkbenchBody(); };
    });
  }

  function toggleWorkbench(forceOrWorker) {
    const drawer = document.getElementById('v4-workbench-drawer');
    const btn = document.getElementById('v4-workbench-btn');
    if (!drawer) return;
    if (typeof forceOrWorker === 'string') {
      wbActiveWorker = forceOrWorker;
      drawer.classList.add('open');
    } else if (typeof forceOrWorker === 'boolean') {
      drawer.classList.toggle('open', forceOrWorker);
    } else {
      drawer.classList.toggle('open');
    }
    const isOpen = drawer.classList.contains('open');
    if (btn) btn.classList.toggle('on', isOpen);
    if (isOpen) {
      apiJson('/api/workers').then((r) => {
        cachedWorkers = r.workers || [];
        renderWorkbenchTabs();
        renderWorkbenchBody();
      }).catch(() => { renderWorkbenchTabs(); renderWorkbenchBody(); });
      setTimeout(() => document.getElementById('v4-wb-repl-input')?.focus(), 180);
    }
  }

  async function refreshGeekHud() {
    const el = document.getElementById('v4-geek-stats');
    if (!el) return;
    try {
      const tel = await apiJson('/api/system/telemetry');
      const h = tel.host || {};
      const t = tel.proxy?.totals || {};
      const d = tel.delivery || {};
      const b = tel.baselines || {};
      const cachePct = t.inTokensToday > 0 ? Math.round((t.cachedTokensToday / t.inTokensToday) * 100) : 0;
      el.textContent = `wrkl v1.0 · MERGED=${d.mergedToday || 0} today (${d.mergedAll || 0} all) · BUILD_P50=${b.build?.p50Min || 0}m · CACHE=${cachePct}% · SPEND=$${Number(t.spentTodayUsd || 0).toFixed(2)} · RAM=${h.usedMemGb}/${h.totalMemGb}G · LOAD=${h.load1m} · WATCHDOG=${tel.watchdog?.incidentCount || 0} events`;
    } catch {}
  }

  function toggleGeekHud(force) {
    const hud = document.getElementById('v4-geek-hud');
    const btn = document.getElementById('v4-geek-toggle');
    if (!hud) return;
    const next = typeof force === 'boolean' ? force : hud.style.display === 'none';
    hud.style.display = next ? 'flex' : 'none';
    if (btn) btn.classList.toggle('on', next);
    if (next) refreshGeekHud();
    try { localStorage.setItem('wrkl_geek_hud', next ? '1' : '0'); } catch {}
  }

  function openShortcutsModal() {
    openModal({
      title: 'Developer Keyboard Chords & REPL Commands',
      subtitle: 'Zero-mouse navigation across Workloom Studio v4',
      bodyHtml: `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;font-size:12.5px">
          <div>
            <div class="eyebrow" style="margin-bottom:8px">Navigation Chords</div>
            <div class="mono" style="display:grid;gap:6px">
              <div style="display:flex;justify-content:space-between"><span>Overview</span><kbd class="v2-kbd">g o</kbd></div>
              <div style="display:flex;justify-content:space-between"><span>Builder Advisories</span><kbd class="v2-kbd">g a</kbd></div>
              <div style="display:flex;justify-content:space-between"><span>Specs &amp; Artboards</span><kbd class="v2-kbd">g p</kbd></div>
              <div style="display:flex;justify-content:space-between"><span>Visual Captures</span><kbd class="v2-kbd">g c</kbd></div>
              <div style="display:flex;justify-content:space-between"><span>Runners &amp; Queue</span><kbd class="v2-kbd">g e</kbd></div>
              <div style="display:flex;justify-content:space-between"><span>Knowledge &amp; Docs</span><kbd class="v2-kbd">g k</kbd></div>
              <div style="display:flex;justify-content:space-between"><span>System Capacity</span><kbd class="v2-kbd">g s</kbd></div>
            </div>
          </div>
          <div>
            <div class="eyebrow" style="margin-bottom:8px">Power Controls &amp; Easter Eggs</div>
            <div class="mono" style="display:grid;gap:6px">
              <div style="display:flex;justify-content:space-between"><span>Command Palette</span><kbd class="v2-kbd">⌘K</kbd></div>
              <div style="display:flex;justify-content:space-between"><span>Live Stream &amp; REPL</span><kbd class="v2-kbd">\`</kbd></div>
              <div style="display:flex;justify-content:space-between"><span>Geek Telemetry HUD</span><kbd class="v2-kbd">Alt+G</kbd></div>
              <div style="display:flex;justify-content:space-between"><span>REPL: A/B Sol vs Astra</span><kbd class="v2-kbd">:sol</kbd></div>
              <div style="display:flex;justify-content:space-between"><span>REPL: Switch Project</span><kbd class="v2-kbd">:proj id</kbd></div>
              <div style="display:flex;justify-content:space-between"><span>REPL: Easter Egg</span><kbd class="v2-kbd">:geek</kbd></div>
            </div>
          </div>
        </div>
      `,
    });
  }

  async function renderHomeView() {
    const root = document.getElementById('home-root') || document.getElementById('view-home');
    if (!root) return;
    const isRo = Boolean(window.WRKL_READ_ONLY);
    const selPid = getActiveProjectId();
    const pq = selPid && selPid !== 'all' ? `?projectId=${encodeURIComponent(selPid)}` : '';

    root.innerHTML = `
      <div class="v4-hero-head">
        <div>
          <h1 class="v4-hero-h1">${greetingWord()}, <span class="v4-hi-chip">Workloom</span></h1>
          <p class="v2-lead" id="home-status-line" style="margin:4px 0 0">Scoped to <span class="mono" style="color:var(--v2-ink);font-weight:600">${esc(selPid)}</span> · switching projects updates every view instantaneously.</p>
        </div>
        <div class="v2-head-actions">
          <button class="btn-secondary" id="home-open-wb" type="button">Live Stream &amp; REPL <span class="v2-kbd" style="margin-left:5px">\`</span></button>
          <button class="btn-secondary" id="home-cmd-btn" type="button">Quick Search <span class="v2-kbd" style="margin-left:5px">⌘K</span></button>
          <button class="btn-primary v2-write-only" id="home-primary-case" type="button">+ New Advisory</button>
        </div>
      </div>

      <div id="home-summons-slot"></div>
      <div id="home-softcap-slot"></div>
      <div id="home-pulses-slot"></div>

      <div class="v4-hybrid-grid">
        <!-- Left Column: Woad Blue Wave Focus Card + Sol/Astra A/B Gauge + Wave Execution Train + Specs -->
        <div style="min-width:0">
          <div class="v4-focus-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
              <strong style="font-size:15px" id="home-wave-title">Active Engineering Wave · ${esc(selPid)}</strong>
              <span class="mono muted" style="font-size:11.5px" id="home-wave-progress-lbl">Syncing queue…</span>
            </div>
            <div class="v4-progress-track"><div class="v4-progress-fill" id="home-wave-progress-bar" style="width:24%"></div></div>

            <div class="v4-ab-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">
              <div class="v4-ab-card is-sol">
                <div class="v4-ab-kicker" style="color:var(--v2-good)">DONE / MERGED</div>
                <div class="v4-ab-val" id="home-del-done">--</div>
                <div class="v4-ab-sub" id="home-del-done-sub">Merged to integration</div>
              </div>
              <div class="v4-ab-card is-astra">
                <div class="v4-ab-kicker" style="color:var(--v2-accent)">ACTIVE / REVIEW</div>
                <div class="v4-ab-val" id="home-del-active">--</div>
                <div class="v4-ab-sub" id="home-del-active-sub">In progress right now</div>
              </div>
              <div class="v4-ab-card">
                <div class="v4-ab-kicker">PENDING QUEUE</div>
                <div class="v4-ab-val" id="home-del-pending">--</div>
                <div class="v4-ab-sub" id="home-del-pending-sub">Ready for pickup</div>
              </div>
              <div class="v4-ab-card">
                <div class="v4-ab-kicker">SPEND TODAY · P50</div>
                <div class="v4-ab-val" id="home-del-spend">--</div>
                <div class="v4-ab-sub" id="home-del-spend-sub">Build &amp; review speed</div>
              </div>
            </div>

            <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
              <button class="btn-primary" id="home-open-eng-btn" type="button">Inspect Agents &amp; Queue</button>
              <button class="btn-secondary" id="home-open-reports" type="button">All Deep Audits →</button>
              <span class="mono muted" style="font-size:11.5px;margin-left:auto" id="home-stat-eng-sub">Loading wave…</span>
            </div>
          </div>

          <div class="v4-train-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;flex-wrap:wrap">
              <strong style="font-size:14px">Live Fleet &amp; Wave Execution Train</strong>
              <span class="mono muted" style="font-size:11px">Click any runner to stream live logs in Workbench</span>
            </div>
            <div id="home-train-list"><div class="muted" style="font-size:12.5px">Loading active runners…</div></div>
          </div>

          <div class="v4-train-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;flex-wrap:wrap">
              <div>
                <strong style="font-size:14px">Product Specs &amp; Interactive Artboards</strong>
                <div class="muted" style="font-size:12px">Click any design pack for Design Artboards or any spec for Docs &amp; PDF Artboard.</div>
              </div>
              <button class="btn-secondary" id="home-open-planning" type="button" style="font-size:12px;padding:5px 10px">All Specs →</button>
            </div>
            <div id="home-specs-list" class="v2-list"><div style="padding:12px" class="muted">Loading specs &amp; artboards…</div></div>
          </div>
        </div>

        <!-- Right Companion Rail: Pinned Builder Advisories (Global + Project Always Visible) + Knowledge & Captures -->
        <div style="min-width:0">
          <div class="v4-rail-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px">
              <strong style="font-size:13.5px">Builder Advisories</strong>
              <span class="mono muted" style="font-size:11px" id="home-adv-count">Global + Project</span>
            </div>
            <div id="home-reports-list"><div class="muted" style="font-size:12.5px">Loading advisories…</div></div>
          </div>

          <div class="v4-rail-card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
              <strong style="font-size:13.5px">Knowledge &amp; Captures</strong>
              <span class="mono muted" style="font-size:11px" id="home-stat-brain-sub">Clean</span>
            </div>
            <p style="margin:0 0 12px;font-size:12.5px;color:var(--v2-muted);line-height:1.6">
              Active decisions: <span class="v4-hi-chip mono" id="home-stat-brain">--</span> ·
              Open captures: <span class="v4-hi-chip mono" id="home-stat-caps">--</span>
            </p>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn-secondary" id="door-open-knowledge" type="button" style="flex:1;justify-content:center;font-size:12px">Knowledge →</button>
              <button class="btn-secondary" id="home-open-caps-btn" type="button" style="flex:1;justify-content:center;font-size:12px">Captures →</button>
            </div>
          </div>
        </div>
      </div>
    `;

    document.getElementById('home-cmd-btn').onclick = openCommandPalette;
    document.getElementById('home-open-wb').onclick = () => toggleWorkbench(true);
    document.getElementById('home-primary-case')?.addEventListener('click', () => window.openConsultancyCases?.());
    document.getElementById('home-open-reports').onclick = () => window.openConsultancyCases?.();
    document.getElementById('home-open-planning').onclick = () => switchView('departments');
    document.getElementById('home-open-eng-btn').onclick = () => switchView('briefing');
    document.getElementById('door-open-knowledge').onclick = () => switchView('brain');
    document.getElementById('home-open-caps-btn').onclick = () => switchView('captures');

    // 0. Soft-Limit Budget Banner + Project Health Pulses Strip + Live To-Do badge
    window.renderSoftLimitBanner?.('home-softcap-slot');
    window.renderProjectPulsesStrip?.('home-pulses-slot', selPid);

    // 1. Advisories (always includes GLOBAL + project scoped!)
    apiJson(`/api/consultancy/engagements${pq}${pq ? '&' : '?'}includeGlobal=1`).catch(() => ({ engagements: [] })).then((engData) => {
      const cases = engData.engagements || [];
      const rBadge = document.getElementById('nav-badge-reports');
      if (rBadge) rBadge.textContent = String(cases.length);
      const cntEl = document.getElementById('home-adv-count');
      if (cntEl) cntEl.textContent = `${cases.length} visible`;

      const repBox = document.getElementById('home-reports-list');
      if (!repBox) return;
      const topCases = cases.slice(0, 6);
      if (!topCases.length) {
        repBox.innerHTML = '<div class="muted" style="font-size:12.5px">No advisories yet. Start one via <code>wl_consult_start</code>.</div>';
        return;
      }
      repBox.innerHTML = topCases.map((c) => {
        const isGlobal = c.scope === 'GLOBAL' || !c.projectId || c.projectId === 'default' || c.projectId === 'all';
        return `
          <button class="v4-adv-card home-case-row" data-cid="${esc(c.id)}" type="button">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:5px">
              <span class="v4-scope-tag ${isGlobal ? 'is-global' : 'is-proj'}">${isGlobal ? 'GLOBAL' : esc(c.projectId)}</span>
              <span class="mono muted" style="font-size:10.5px">${(c.codeFilesInspected || []).length} files · v${c.version || 1}</span>
            </div>
            <div style="font-size:13px;font-weight:700;color:var(--v2-ink);line-height:1.35;margin-bottom:4px">${esc(c.title)}</div>
            <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--v2-muted)">
              <span>${esc(c.status)} · ${(c.citations || []).length} citations</span>
              <span class="mono" style="color:var(--v2-accent);font-weight:600">Docs Artboard ↗</span>
            </div>
          </button>
        `;
      }).join('');
      repBox.querySelectorAll('.home-case-row').forEach((btn) => {
        btn.onclick = () => {
          const c = cases.find((x) => x.id === btn.dataset.cid);
          if (!c) return;
          openDocArtboard({
            url: `/api/consultancy/engagements/${encodeURIComponent(c.id)}/doc`,
            title: `${c.id} · ${c.title}`,
          });
        };
      });
    });

    // 2. Specs & Design Artboards
    apiJson(`/api/artifacts${pq}`).catch(() => ({ artifacts: [] })).then((artsData) => {
      const arts = artsData.artifacts || [];
      const sBadge = document.getElementById('nav-badge-specs');
      if (sBadge) sBadge.textContent = String(arts.length);
      const spBox = document.getElementById('home-specs-list');
      if (!spBox) return;
      const topArts = arts.slice(0, 6);
      if (!topArts.length) {
        spBox.innerHTML = '<div style="padding:12px" class="muted">No product specs or visual artboards in this scope yet.</div>';
        return;
      }
      spBox.innerHTML = topArts.map((a) => `
        <button class="v2-list-row home-art-row" data-aid="${esc(a.id)}" type="button">
          <span class="v2-list-id">${esc(a.id)}</span>
          <div class="v2-list-main">
            <div class="v2-list-title">${esc(a.title)}</div>
            <div class="v2-list-meta">${esc(KIND_LABELS[a.kind] || a.kind)} · v${a.version || 1}${a.hasHtmlPreview ? ' · Interactive Artboard' : ' · Docs Artboard'}</div>
          </div>
          <div class="v2-list-right">
            <span class="v2-status-pill ${statusTone(a.status)}"><i class="v2-dot"></i>${esc(String(a.status || 'draft').replace(/_/g, ' '))}</span>
            <span class="muted">→</span>
          </div>
        </button>
      `).join('');
      spBox.querySelectorAll('.home-art-row').forEach((btn) => {
        btn.onclick = () => {
          const a = topArts.find((x) => x.id === btn.dataset.aid);
          if (a && !a.hasHtmlPreview) {
            openDocArtboard({ url: `/api/artifacts/${encodeURIComponent(a.id)}/doc`, title: `${a.id} · ${a.title}` });
          } else if (typeof window.openArtifactDetailDrawer === 'function') {
            window.openArtifactDetailDrawer(btn.dataset.aid);
          } else {
            switchView('departments');
          }
        };
      });
    });

    // 3. Wave Progress, Delivery Counts & Spend Telemetry
    apiJson(`/api/brief${pq}`).catch(() => ({})).then((brief) => {
      const totalTasks = brief.counts?.total ?? brief.tasks?.length ?? 0;
      const inProg = brief.counts?.inProgress || 0;
      const inRev = brief.counts?.inReview || brief.counts?.review || 0;
      const activeTasks = inProg + inRev;
      const mergedTasks = brief.counts?.merged || brief.counts?.closed || 0;
      const pendingTasks = Math.max(0, totalTasks - mergedTasks - activeTasks);
      const pct = totalTasks ? Math.min(100, Math.round((mergedTasks / totalTasks) * 100)) : 0;
      const bar = document.getElementById('home-wave-progress-bar');
      if (bar) bar.style.width = `${Math.max(4, pct)}%`;
      const lbl = document.getElementById('home-wave-progress-lbl');
      if (lbl) lbl.textContent = `${mergedTasks} of ${totalTasks} done (${pct}%)`;
      const doneEl = document.getElementById('home-del-done');
      if (doneEl) doneEl.textContent = String(mergedTasks);
      const doneSub = document.getElementById('home-del-done-sub');
      if (doneSub) doneSub.textContent = `of ${totalTasks} total (${pct}%)`;
      const actEl = document.getElementById('home-del-active');
      if (actEl) actEl.textContent = String(activeTasks);
      const actSub = document.getElementById('home-del-active-sub');
      if (actSub) actSub.textContent = `${inProg} building · ${inRev} in review`;
      const penEl = document.getElementById('home-del-pending');
      if (penEl) penEl.textContent = String(pendingTasks);
      const penSub = document.getElementById('home-del-pending-sub');
      if (penSub) penSub.textContent = (brief.counts?.blocked || brief.counts?.needsLead) ? `${brief.counts.blocked || brief.counts.needsLead} needs attention` : 'Ready in queue';
      const sub = document.getElementById('home-stat-eng-sub');
      if (sub) sub.textContent = activeTasks ? `${activeTasks} active · ${pendingTasks} pending · ${mergedTasks} done` : `${mergedTasks} done · ${pendingTasks} pending`;
    });
    apiJson('/api/system/telemetry').catch(() => null).then((tel) => {
      if (!tel) return;
      const sp = document.getElementById('home-del-spend');
      const spSub = document.getElementById('home-del-spend-sub');
      if (sp) sp.textContent = `$${Number(tel.proxy?.totals?.spentTodayUsd || 0).toFixed(2)}`;
      if (spSub) spSub.textContent = `Build P50 ${tel.baselines?.build?.p50Min || 0}m · Rev ${tel.baselines?.review?.p50Min || 0}m`;
      const podSpend = document.getElementById('v4-pod-spend');
      if (podSpend) podSpend.textContent = `$${Number(tel.proxy?.totals?.spentTodayUsd || 0).toFixed(0)} today`;
    });

    // 4. Live Workers & Sol vs Astra Telemetry (active/running workers sorted first + 0ms paint from cache!)
    const isWorkerActive = (w) => Boolean(w.pid || w.running || w.state === 'running' || w.state === 'working');
    const paintWorkersUI = (workersList) => {
      const running = workersList.filter(isWorkerActive);
      const enabled = workersList.filter((w) => w.enabled);
      const solSlots = workersList.filter((w) => /foxtrot|golf|hotel|\bsol\b/i.test(`${w.id || ''} ${w.key || ''} ${w.model || ''} ${w.label || ''}`));
      const astraSlots = workersList.filter((w) => /^(?:primary|bravo|charlie|delta|echo)$/i.test(w.id || w.key || '') || /astra/i.test(`${w.model || ''}`));
      const solVal = document.getElementById('home-ab-sol-val');
      if (solVal) solVal.textContent = `${solSlots.filter(isWorkerActive).length} / ${solSlots.length || 3} active`;
      const astraVal = document.getElementById('home-ab-astra-val');
      if (astraVal) astraVal.textContent = `${astraSlots.filter(isWorkerActive).length} / ${astraSlots.length || 5} active`;
      const capTxt = document.getElementById('v4-cap-text');
      if (capTxt) capTxt.innerHTML = `<strong>${running.length}</strong> running · ${enabled.length}/${workersList.length} on · 0ms sync`;
      const podSplit = document.getElementById('v4-pod-split');
      if (podSplit) podSplit.textContent = `${running.length} active · ${enabled.length} on`;

      const train = document.getElementById('home-train-list');
      if (!train) return;
      const ordered = [
        ...running,
        ...workersList.filter((w) => !isWorkerActive(w) && w.enabled && !/^vp-/.test(w.id || '')),
        ...workersList.filter((w) => !isWorkerActive(w) && w.enabled && /^vp-/.test(w.id || '')),
      ].slice(0, 6);
      if (!ordered.length) {
        train.innerHTML = '<div class="muted" style="font-size:12.5px">All runners are currently paused. Click Inspect Runners to view queue.</div>';
        return;
      }
      train.innerHTML = ordered.map((w) => {
        const key = w.key || w.id;
        const active = isWorkerActive(w);
        const isSol = /foxtrot|golf|hotel|\bsol\b/i.test(`${key} ${w.model || ''}`);
        const badgeModel = isSol ? '6.2-sol' : (/^vp/i.test(key) ? 'vp-lead' : (w.model || '6.3-astra'));
        return `
          <button type="button" class="v4-train-row" data-train-worker="${esc(key)}">
            <div style="display:flex;align-items:center;gap:10px;min-width:0">
              <span class="v2-dot" style="width:8px;height:8px;border-radius:99px;background:${active ? 'var(--v2-good)' : 'var(--v2-accent)'};flex-shrink:0"></span>
              <div style="min-width:0">
                <div style="font-size:13px;font-weight:600;color:var(--v2-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(w.label || key)}</div>
                <div class="mono muted" style="font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(w.currentTaskTitle || w.detail || w.statusText || 'Watching wl-mcp queue')}</div>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-shrink:0">
              <span class="v4-scope-tag ${isSol ? 'is-proj' : 'is-global'}">${esc(badgeModel)}</span>
              <span class="v2-status-pill ${active ? 'is-good' : 'is-neutral'}">${active ? 'Working' : (w.state || 'Watching')}</span>
            </div>
          </button>
        `;
      }).join('');
      train.querySelectorAll('.v4-train-row').forEach((btn) => {
        btn.onclick = () => toggleWorkbench(btn.dataset.trainWorker);
      });
    };
    if (cachedWorkers.length) paintWorkersUI(cachedWorkers);
    apiJson('/api/workers').catch(() => ({ workers: [] })).then((wRes) => {
      cachedWorkers = wRes.workers || [];
      paintWorkersUI(cachedWorkers);
    });

    // 5. Knowledge & Captures counts
    apiJson('/api/brain/status').catch(() => ({ stats: {} })).then((brainSt) => {
      const bStat = document.getElementById('home-stat-brain');
      if (bStat) bStat.textContent = String(brainSt.stats?.activeNodes || 0);
      const bSub = document.getElementById('home-stat-brain-sub');
      if (bSub) bSub.textContent = `Hygiene: ${brainSt.hygieneStatus || 'clean'}`;
    });

    apiJson('/api/captures?status=open&limit=1').catch(() => ({})).then((capRes) => {
      const openCnt = capRes?.counts?.open || 0;
      const cb = document.getElementById('nav-badge-captures');
      if (cb) cb.textContent = String(openCnt);
      const hc = document.getElementById('home-stat-caps');
      if (hc) hc.textContent = String(openCnt);
    });
  }

  function openActionDrawer(action) {
    const pid = document.getElementById('project-select')?.value;
    const projectId = pid && pid !== 'all' ? pid : undefined;

    if (action === 'cpo-flow') {
      return openDrawer({
        title: 'Start Full Planning Flow',
        subtitle: 'Runs competitor research, PRD drafting, visual prototype generation, and technical feasibility check.',
        submitLabel: 'Launch Planning Flow',
        bodyHtml: `
          <label class="v2-field">Initiative Goal<textarea name="goal" required rows="3" class="v2-textarea" placeholder="Describe the product or UX outcome to research, design, and validate."></textarea></label>
          <label class="v2-field">Visual &amp; Quality Bar<input name="designBar" class="v2-input" value="Linear precision + Apple clarity + zero clutter" /></label>
          <label class="v2-field">Optional Search Queries (one per line)<textarea name="queries" rows="2" class="v2-textarea" placeholder="Leave blank for automatic web research"></textarea></label>
        `,
        onSubmit: async (fd) => {
          const queries = String(fd.get('queries') || '').split('\n').map((s) => s.trim()).filter(Boolean);
          const r = await apiJson('/api/cpo/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, goal: fd.get('goal'), designBar: fd.get('designBar'), searchQueries: queries }) });
          switchView('departments');
          return `Planning run ${r.run.id} started`;
        },
      });
    }

    if (action === 'fast-track-story') {
      return openDrawer({
        title: 'Create Fast-Track Engineering Story',
        subtitle: 'Queues a scoped task directly into the Engineering pipeline.',
        submitLabel: 'Create Story',
        bodyHtml: `
          <label class="v2-field">Story Title<input name="title" required class="v2-input" placeholder="e.g. Add keyboard shortcut for quick filter" /></label>
          <label class="v2-field">Customer Outcome<textarea name="why" rows="2" class="v2-textarea" placeholder="Short plain-language reason"></textarea></label>
          <label class="v2-field">First Task Title<input name="taskTitle" required class="v2-input" placeholder="e.g. Implement shortcut handler + test" /></label>
          <label class="v2-field">Target File Paths (comma-separated)<input name="paths" required class="v2-input" placeholder="apps/web/src/..., apps/web/test/..." /></label>
        `,
        onSubmit: async (fd) => {
          const paths = String(fd.get('paths') || '').split(',').map((s) => s.trim()).filter(Boolean);
          const r = await apiJson('/api/mcp/stories', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ projectId, title: fd.get('title'), why: fd.get('why'), lane: 'fast_track', tasks: [{ title: fd.get('taskTitle'), paths }] }),
          });
          return `Created story ${r.story?.id || ''}`;
        },
      });
    }

    if (action === 'decision') {
      return openDrawer({
        title: 'Lock Active Decision',
        subtitle: 'Stored as an Evergreen rule in the Knowledge Index so all future work respects it.',
        submitLabel: 'Lock Decision',
        bodyHtml: `
          <label class="v2-field">Title<input name="title" required class="v2-input" placeholder="e.g. Never expose raw internal IDs in customer tables" /></label>
          <label class="v2-field">Decision Rule<textarea name="decision" required rows="3" class="v2-textarea"></textarea></label>
          <label class="v2-field">Rationale<textarea name="rationale" rows="2" class="v2-textarea"></textarea></label>
          <label class="v2-field">Scope<input name="scope" class="v2-input" value="global" /></label>
        `,
        onSubmit: async (fd) => {
          const r = await apiJson('/api/memory/decisions', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: fd.get('title'), decision: fd.get('decision'), rationale: fd.get('rationale'), scope: fd.get('scope'), neverReverse: true }),
          });
          if (document.getElementById('view-brain')?.classList.contains('active')) renderBrainView();
          return `Locked decision ${r.entry?.id || ''}`;
        },
      });
    }

    if (action === 'fleet-policy') {
      return openDrawer({
        title: 'Runner Pipeline Policy',
        subtitle: 'Configure concurrent execution slots and wave overlap window.',
        submitLabel: 'Apply Policy',
        bodyHtml: `
          <label class="v2-field">Max Concurrent Runners (1–8)<input name="maxConcurrentCodex" type="number" min="1" max="8" value="8" class="v2-input" /></label>
          <label class="v2-field">Wave Lookahead Window (1–3)<input name="waveWindow" type="number" min="1" max="3" value="2" class="v2-input" /></label>
          <label class="v2-field">Active Wave (optional)<input name="activeWave" type="number" min="1" placeholder="Leave blank to keep current" class="v2-input" /></label>
        `,
        onSubmit: async (fd) => {
          const payload = { maxConcurrentCodex: Number(fd.get('maxConcurrentCodex')), waveWindow: Number(fd.get('waveWindow')) };
          if (fd.get('activeWave')) payload.activeWave = Number(fd.get('activeWave'));
          await apiJson('/api/fleet', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
          return 'Runner policy updated';
        },
      });
    }
  }

  // ─── 0ms Instant Cmd+K Command Palette (Keyboard-First) ───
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
        <div style="display:flex;align-items:center;gap:10px;padding:12px 15px;border-bottom:1px solid var(--v2-line)">
          <svg class="v2-ico" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>
          <input id="v2-cmd-input" type="text" placeholder="Search decisions, reports, specs, or jump to any view…" style="flex:1;border:0;outline:0;background:transparent;color:var(--v2-ink);font-size:13.5px" />
          <span class="v2-kbd">ESC</span>
        </div>
        <div id="v2-cmd-results" style="max-height:380px;overflow:auto;padding:6px"></div>
      </div>
    `;
    bd.classList.add('open');
    const inp = document.getElementById('v2-cmd-input');
    const resBox = document.getElementById('v2-cmd-results');
    inp.focus();

    const isRo = Boolean(window.WRKL_READ_ONLY);
    const quickItems = [
      { label: 'Overview', sub: 'Workspace status, project health pulses, reports & product specs', run: () => switchView('home') },
      { label: 'To-Dos & Notes', sub: 'Inbox triage, Now (AI-injected), Later parking lot & private notes (g t)', run: () => switchView('todos') },
      { label: 'CXO Terminal', sub: 'Live embedded shell attached to wl-cxo tmux + tablet chat composer (g x)', run: () => switchView('terminal') },
      { label: '+ Quick Capture To-Do / Note', sub: 'Add a short-lived, long-lived, or private item (shortcut: C)', run: () => window.openQuickTodoModal?.() },
      { label: 'Reports & Audits', sub: 'Deep research, codebase audits, PDFs & slide decks', run: () => window.openConsultancyCases?.() },
      { label: 'Model Routing Matrix', sub: 'Inspect or configure model assignments per analysis stage', run: () => window.openConsultancyModels?.() },
      { label: 'Product Planning', sub: 'Research dossiers, PRDs, UI prototypes & feasibility reviews', run: () => switchView('departments') },
      { label: 'Captures & QA', sub: 'Visual bug pins, screenshots, React components & network/console traces', run: () => switchView('captures') },
      { label: 'Engineering · Overview', sub: 'Active delivery waves, charter & progress', run: () => switchView('briefing') },
      { label: 'Engineering · Queue & Runners', sub: 'Task queue, automated runners & merge queue', run: () => switchView('stories') },
      { label: 'Engineering · Messages', sub: 'Structured engineering threads & updates', run: () => switchView('inbox') },
      { label: 'Knowledge · Active Decisions', sub: 'Search evergreen decisions and context graph', run: () => switchView('brain') },
      { label: 'Knowledge · Workspace Map & Documents', sub: 'Browse contracts, specs, assets & lineage', run: () => switchView('org') },
      { label: 'System · Capacity & Portability', sub: 'Quotas, runtime health & backup snapshots', run: () => switchView('health') },
      ...(!isRo ? [
        { label: '+ Start Full Planning Flow', sub: 'Research → PRD → Prototype → Feasibility', run: () => openActionDrawer('cpo-flow') },
        { label: '+ Create Fast-Track Engineering Story', sub: 'Queue a scoped task directly', run: () => openActionDrawer('fast-track-story') },
        { label: '+ Lock Active Decision', sub: 'Add an Evergreen rule to Knowledge', run: () => openActionDrawer('decision') },
        { label: 'Configure Runner Policy', sub: 'Concurrency & wave lookahead window', run: () => openActionDrawer('fleet-policy') },
      ] : []),
    ];

    let activeItems = quickItems;
    let selectedIdx = 0;

    const renderList = (items) => {
      activeItems = items;
      selectedIdx = 0;
      resBox.innerHTML = items.map((it, i) => `
        <button class="v2-create-item v2-cmd-hit ${i === 0 ? 'is-selected' : ''}" data-idx="${i}" type="button">
          <strong>${esc(it.label)}</strong>
          ${it.sub ? `<span>${esc(it.sub)}</span>` : ''}
        </button>`).join('') || '<div class="muted" style="padding:14px;font-size:12.5px">No matching items.</div>';
      resBox.querySelectorAll('.v2-cmd-hit').forEach((b) => {
        b.onclick = () => {
          bd.classList.remove('open');
          items[Number(b.dataset.idx)].run();
        };
      });
    };
    renderList(quickItems);

    inp.onkeydown = (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!activeItems.length) return;
        selectedIdx = (selectedIdx + (e.key === 'ArrowDown' ? 1 : -1) + activeItems.length) % activeItems.length;
        resBox.querySelectorAll('.v2-cmd-hit').forEach((el, idx) => el.classList.toggle('is-selected', idx === selectedIdx));
        resBox.querySelector('.v2-cmd-hit.is-selected')?.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter' && activeItems[selectedIdx]) {
        e.preventDefault();
        bd.classList.remove('open');
        activeItems[selectedIdx].run();
      }
    };

    let timer = null;
    inp.oninput = () => {
      const q = inp.value.trim();
      if (!q) return renderList(quickItems);
      const ql = q.toLowerCase();
      const todoMatch = q.match(/^(?:todo|t|note)\s*:\s*(.+)$/i);
      if (todoMatch) {
        const cleanTitle = todoMatch[1].trim();
        const isNote = /^note\s*:/i.test(q);
        return renderList([
          {
            label: `+ Add to ${isNote ? 'Personal & Notes' : 'Inbox / Triage'}: "${cleanTitle}"`,
            sub: 'Press Enter to save immediately without leaving your current view',
            run: async () => {
              try {
                await apiJson('/api/todos', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ title: cleanTitle, bucket: isNote ? 'personal' : 'inbox', projectId: getActiveProjectId() }),
                });
                toast(`Captured to ${isNote ? 'Personal & Notes' : 'Inbox'} ✓`);
                if (document.getElementById('view-todos')?.classList.contains('active')) window.renderTodosView?.();
              } catch (err) {
                toast(err.message || 'Capture failed', 'error');
              }
            },
          },
          {
            label: `+ Add to Now (AI-Injected): "${cleanTitle}"`,
            sub: 'Active focus item — shared with AI across /compact',
            run: async () => {
              try {
                await apiJson('/api/todos', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ title: cleanTitle, bucket: 'now', projectId: getActiveProjectId() }),
                });
                toast('Captured to Now (AI Active) ✓');
                if (document.getElementById('view-todos')?.classList.contains('active')) window.renderTodosView?.();
              } catch (err) {
                toast(err.message || 'Capture failed', 'error');
              }
            },
          },
        ]);
      }
      const localHits = quickItems.filter((x) => `${x.label} ${x.sub || ''}`.toLowerCase().includes(ql));
      renderList(localHits);
      clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          const brain = await apiJson('/api/brain/query', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: q, topK: 6 }) });
          const bHits = (brain.hits || []).map((h) => ({
            label: `${h.title}`,
            sub: `${h.kind}${h.evergreen ? ' · Evergreen' : ''} · ${String(h.excerpt || '').slice(0, 100)}`,
            run: () => openDetailDrawer({
              eyebrow: `${h.id} · ${h.kind}`,
              title: h.title,
              subtitle: h.evergreen ? 'Evergreen Decision / Contract' : 'Indexed Context Record',
              bodyHtml: typeof window.renderExecutiveDoc === 'function' ? window.renderExecutiveDoc(h.excerpt || '') : `<p>${esc(h.excerpt || '')}</p>`,
              footerHtml: '<button class="btn-secondary" id="cmd-open-knowledge" type="button">Open Knowledge Index</button>',
              onMount: (_el, close) => {
                document.getElementById('cmd-open-knowledge').onclick = () => { close(); switchView('brain'); };
              },
            }),
          }));
          renderList([...bHits, ...localHits]);
        } catch {}
      }, 200);
    };
  }

  // ─── Knowledge Index View (`#view-brain`) ───
  async function renderBrainView() {
    const root = document.getElementById('brain-root') || document.getElementById('view-brain');
    if (!root) return;

    // 1. Instant 0ms shell paint (never blank while waiting for /api/brain/status)
    root.innerHTML = `
      <div class="v2-overview" style="margin-bottom:18px">
        <div class="v2-stat">
          <p class="v2-stat-lbl">Active Records</p>
          <div class="v2-stat-val" id="brain-st-active">--</div>
          <p class="v2-stat-sub">Indexed decisions, specs &amp; briefs</p>
        </div>
        <div class="v2-stat">
          <p class="v2-stat-lbl">Superseded</p>
          <div class="v2-stat-val" id="brain-st-sup">--</div>
          <p class="v2-stat-sub">Excluded from active context</p>
        </div>
        <div class="v2-stat">
          <p class="v2-stat-lbl">Context Links</p>
          <div class="v2-stat-val" id="brain-st-edges">--</div>
          <p class="v2-stat-sub" id="brain-st-emb">Vector embeddings</p>
        </div>
        <div class="v2-stat">
          <p class="v2-stat-lbl">Index Hygiene</p>
          <div class="v2-stat-val" id="brain-st-hygiene" style="font-size:17px;color:var(--v2-good)">Checking…</div>
          <p class="v2-stat-sub">Approved records only</p>
        </div>
      </div>

      <div id="brain-warn-slot"></div>

      <div class="v2-section-card">
        <div class="v2-section-card-head">
          <div>
            <h2>Search Knowledge &amp; Active Decisions</h2>
            <p>Hybrid full-text, semantic, and dependency graph search across locked project context.</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap" class="v2-write-only">
            <button class="btn-secondary" id="brain-embed-btn" type="button">Sync Embeddings</button>
            <button class="btn-primary" id="brain-add-dec-btn" type="button">+ Lock Decision</button>
          </div>
        </div>
        <div style="padding:14px 18px">
          <form id="brain-search-form" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <input id="brain-q" class="v2-input" style="flex:1;min-width:240px" placeholder="Search decisions, architecture rules, pricing or past audits…" />
            <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--v2-muted);cursor:pointer"><input id="brain-inc-sup" type="checkbox" /> Include superseded</label>
            <button class="btn-primary" type="submit">Search</button>
          </form>
        </div>
        <div id="brain-results" style="border-top:1px solid var(--v2-line);padding:16px 18px">
          <div class="muted" style="font-size:13px">Loading active decisions…</div>
        </div>
      </div>
    `;

    document.getElementById('brain-add-dec-btn')?.addEventListener('click', () => openActionDrawer('decision'));
    document.getElementById('brain-embed-btn')?.addEventListener('click', async (e) => {
      e.target.disabled = true; e.target.textContent = 'Syncing…';
      try {
        const r = await apiJson('/api/brain/embed', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ limit: 40 }) });
        toast(`Synced ${r.embedded} embeddings`);
        setTimeout(renderBrainView, 600);
      } catch (err) {
        e.target.disabled = false;
        e.target.textContent = 'Sync Embeddings';
        toast(err.message);
      }
    });

    // Hydrate status stats independently
    apiJson('/api/brain/status').then((audit) => {
      const st = audit.stats || {};
      const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
      set('brain-st-active', st.activeNodes || 0);
      set('brain-st-sup', st.supersededNodes || 0);
      set('brain-st-edges', st.totalEdges || 0);
      set('brain-st-emb', `${st.embeddedNodes || 0} vector embeddings`);
      set('brain-st-hygiene', audit.hygieneStatus || 'clean');
      const warnSlot = document.getElementById('brain-warn-slot');
      if (warnSlot && (audit.warnings || []).length) {
        warnSlot.innerHTML = `<div style="margin-bottom:14px;padding:10px 14px;border-radius:9px;background:var(--v2-warn-bg);color:var(--v2-warn);font-size:12.5px">${audit.warnings.map((w) => esc(w)).join('<br/>')}</div>`;
      }
    }).catch(() => {});

    // Auto-load locked Active Decisions immediately so the page is rich and useful on first paint!
    apiJson('/api/memory').then((mem) => {
      const box = document.getElementById('brain-results');
      if (!box || document.getElementById('brain-q')?.value.trim()) return;
      const decisions = (mem.decisions || []).filter((d) => d.status !== 'superseded');
      const pitfalls = mem.pitfalls || [];
      if (!decisions.length && !pitfalls.length) {
        box.innerHTML = '<div class="muted" style="font-size:13px">Enter a query above to search indexed decisions, approved briefs, and 2-hop related records.</div>';
        return;
      }
      box.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
          <div class="eyebrow">Locked Active Decisions (${decisions.length})</div>
          <span class="muted" style="font-size:12px">Click any decision to read full rationale</span>
        </div>
        <div class="v2-list" style="border:1px solid var(--v2-line);border-radius:10px;overflow:hidden;margin-bottom:${pitfalls.length ? '16px' : '0'}">
          ${decisions.slice(0, 15).map((d, i) => `
            <button class="v2-list-row brain-dec-row" data-idx="${i}" type="button">
              <span class="v2-list-id">${esc(d.id || `DEC-${i + 1}`)}</span>
              <div class="v2-list-main">
                <div class="v2-list-title">${esc(d.title || d.decision)}</div>
                <div class="v2-list-meta">${esc((d.decision || '').slice(0, 110))}</div>
              </div>
              <div class="v2-list-right">
                <span class="v2-status-pill is-good">Evergreen</span>
                <span class="muted">→</span>
              </div>
            </button>
          `).join('')}
        </div>
      `;
      box.querySelectorAll('.brain-dec-row').forEach((btn) => {
        btn.onclick = () => {
          const d = decisions[Number(btn.dataset.idx)];
          if (!d) return;
          const md = [
            `## Locked Rule\n\n${d.decision || ''}`,
            d.rationale ? `## Rationale\n\n${d.rationale}` : '',
            d.owner ? `## Metadata\n\n- **Owner:** ${d.owner}\n- **Scope:** ${d.scope || 'global'}\n- **Evergreen:** ${d.neverReverse ? 'Yes (never reverse)' : 'Active'}` : '',
          ].filter(Boolean).join('\n\n');
          openDocArtboard({
            title: `${d.id || 'DEC'} · ${d.title || 'Active Decision'}`,
            doc: {
              id: d.id || 'DEC',
              title: d.title || 'Active Decision',
              subtitle: d.neverReverse ? 'Locked Evergreen Rule' : 'Active Workspace Decision',
              kind: 'knowledge',
              badge: d.neverReverse ? 'EVERGREEN DECISION' : 'ACTIVE DECISION',
              scope: d.scope && d.scope !== 'global' ? d.scope : 'GLOBAL',
              author: d.owner || 'Knowledge Index',
              verdict: d.decision || '',
              markdown: md,
            },
          });
        };
      });
    }).catch(() => {});

    document.getElementById('brain-search-form').onsubmit = async (e) => {
      e.preventDefault();
      const q = document.getElementById('brain-q').value.trim();
      if (!q) return renderBrainView();
      const inc = document.getElementById('brain-inc-sup').checked;
      const box = document.getElementById('brain-results');
      box.innerHTML = '<div class="muted">Searching index…</div>';
      try {
        const res = await apiJson('/api/brain/query', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: q, includeSuperseded: inc, topK: 10 }) });
        const hits = res.hits || [];
        const links = res.graphConnections || [];
        box.innerHTML = `
          <div style="font-size:12px;margin-bottom:12px" class="muted">
            Found <strong>${res.count}</strong> matches (${res.semanticUsed ? 'Hybrid text + vector search' : 'Full-text + graph'}) · <strong>${links.length}</strong> related records
          </div>
          <div style="display:grid;grid-template-columns:1.55fr 1fr;gap:16px" class="v2-grid-2">
            <div class="v2-list" style="border:1px solid var(--v2-line);border-radius:10px;overflow:hidden">
              ${hits.map((h, i) => `
                <button class="v2-list-row brain-hit-row" data-idx="${i}" type="button" style="align-items:flex-start;flex-direction:column;gap:4px">
                  <div style="display:flex;justify-content:space-between;width:100%;gap:8px;align-items:center">
                    <span class="mono" style="font-size:11px;color:var(--v2-accent-ink)">${esc(h.id)} · ${esc(h.kind)}</span>
                    <span class="v2-status-pill ${h.evergreen ? 'is-good' : 'is-neutral'}">${h.evergreen ? 'Evergreen' : 'Context'}</span>
                  </div>
                  <div style="font-size:13.5px;font-weight:600;color:var(--v2-ink)">${esc(h.title)}</div>
                  <div class="muted" style="font-size:12px;line-height:1.45">${esc(h.excerpt)}</div>
                  ${h.supersededBy ? `<div style="font-size:11px;color:var(--v2-bad)">Superseded by <span class="mono">${esc(h.supersededBy)}</span></div>` : ''}
                </button>`).join('') || '<div style="padding:16px" class="muted">No matching records.</div>'}
            </div>
            <div>
              <div class="eyebrow" style="margin-bottom:8px">Related Context (2-Hop)</div>
              ${links.map((g) => `
                <div style="padding:9px 11px;border:1px solid var(--v2-line);border-radius:8px;margin-bottom:6px;background:var(--v2-sunken);font-size:12px">
                  <div class="mono" style="font-size:10.5px;color:var(--v2-accent-ink)">${esc(g.relation)} · via ${esc(g.via)}</div>
                  <strong style="display:block;margin-top:2px;color:var(--v2-ink)">${esc(g.title)}</strong>
                </div>`).join('') || '<div class="muted" style="font-size:12px">No extra linked records for these results.</div>'}
            </div>
          </div>
        `;
        box.querySelectorAll('.brain-hit-row').forEach((btn) => {
          btn.onclick = () => {
            const h = hits[Number(btn.dataset.idx)];
            if (!h) return;
            openDocArtboard({
              title: `${h.id} · ${h.title}`,
              doc: {
                id: h.id,
                title: h.title,
                subtitle: `${h.evergreen ? 'Evergreen Decision' : 'Indexed Knowledge Record'} · Relevance ${h.score}`,
                kind: 'knowledge',
                badge: String(h.kind || 'KNOWLEDGE').toUpperCase(),
                scope: 'GLOBAL',
                author: 'Knowledge Graph',
                markdown: h.content || h.excerpt || '',
                citations: h.sourcePath ? [{ label: h.sourcePath, kind: 'file' }] : [],
              },
            });
          };
        });
      } catch (err) {
        box.innerHTML = `<div style="color:var(--v2-bad)">Search error: ${esc(err.message)}</div>`;
      }
    };
  }

  function mountConsoleV2Shell() {
    applySavedTheme();
    document.body.classList.add('v2-console', 'v4-hybrid');

    const rail = document.getElementById('v2-left-rail');
    if (!rail) return;

    // 1. Bind Topbar controls (already statically rendered on Frame 0 — zero FOUC!)
    const cmdTrigger = document.getElementById('v4-cmd-trigger');
    if (cmdTrigger) cmdTrigger.onclick = openCommandPalette;

    const mobBtn = document.getElementById('v4-mobile-menu-btn');
    if (mobBtn) mobBtn.onclick = () => document.body.classList.toggle('v2-mobile-rail-open');

    const chordsBtn = document.getElementById('v4-chords-btn');
    if (chordsBtn) chordsBtn.onclick = openShortcutsModal;

    const geekBtn = document.getElementById('v4-geek-toggle');
    if (geekBtn) geekBtn.onclick = () => toggleGeekHud();
    if (localStorage.getItem('wrkl_geek_hud') === '1') toggleGeekHud(true);

    const wbBtn = document.getElementById('v4-workbench-btn');
    if (wbBtn) wbBtn.onclick = () => toggleWorkbench();
    const pod = document.getElementById('v4-rail-pod');
    if (pod) pod.onclick = () => toggleWorkbench(true);
    const wbClose = document.getElementById('v4-wb-close');
    if (wbClose) wbClose.onclick = () => toggleWorkbench(false);
    const wbRefresh = document.getElementById('v4-wb-refresh');
    if (wbRefresh) wbRefresh.onclick = () => renderWorkbenchBody();

    // Direction 2 Interactive Developer REPL
    const replForm = document.getElementById('v4-wb-repl-form');
    const replInput = document.getElementById('v4-wb-repl-input');
    if (replForm && replInput) {
      replForm.onsubmit = (e) => {
        e.preventDefault();
        const raw = replInput.value.trim();
        if (!raw) return;
        replInput.value = '';
        wbActiveWorker = 'summary';
        renderWorkbenchTabs();
        const [cmd, ...rest] = raw.split(/\s+/);
        const arg = rest.join(' ');
        const c = cmd.toLowerCase();
        if (c === ':clear') { wbReplEntries = []; renderWorkbenchBody(); return; }
        if (c === ':sol') {
          appendReplEntry('A/B BENCH · SOL VS ASTRA', 'gpt-6.2-sol (foxtrot/golf/hotel): Microsoft-published, Azure Startup Credits covered, ~78% lower cost/turn vs gpt-6.3-astra. Both scaled to 10M TPM (0 429s).', 'ok');
        } else if (c === ':geek') {
          toggleGeekHud(true);
          appendReplEntry('EASTER EGG UNLOCKED', 'Geek Telemetry HUD enabled! Frame-0 FOUC=0ms · Reactive wrklStore · Standalone Design + Docs Artboards · 63 MCP tools.', 'ok');
        } else if (c === ':audit') {
          appendReplEntry('ADVISORY MODE', 'Builder-Grade Staff Product & Principal Architect advisories active (0% corporate boardroom fluff, global + project scoped, Claude-style Docs & A4 PDF Artboard).', 'ok');
        } else if (c === ':proj') {
          setProject(arg || 'all');
          appendReplEntry('SCOPE SWITCH (0ms)', `Switched active workspace to "${getActiveProjectId()}" across all 9 views without reload.`, 'ok');
        } else if (c === ':go') {
          const map = { home: 'home', o: 'home', advisories: 'live', a: 'live', specs: 'departments', p: 'departments', captures: 'captures', c: 'captures', eng: 'briefing', e: 'briefing', brain: 'brain', k: 'brain', sys: 'health', s: 'health' };
          const target = map[arg.toLowerCase()] || arg || 'home';
          switchView(target);
          appendReplEntry('NAVIGATE', `Switched view -> ${target}`, 'ok');
        } else if (c === ':help') {
          appendReplEntry('WRKL REPL COMMANDS', ':sol — Sol vs Astra A/B economics\n:geek — Toggle Geek Telemetry HUD\n:audit — Builder Advisory contract\n:proj <slug|all> — 0ms project switch\n:go <home|advisories|specs|captures|eng|brain|sys>\n:clear — Clear REPL buffer', 'ok');
        } else {
          appendReplEntry('REPL', `Unknown command "${raw}". Type :help for available commands.`, 'warn');
        }
      };
    }

    // Bind Docs Artboard Modal Controls
    const docBd = document.getElementById('v4-doc-backdrop');
    const docClose = document.getElementById('v4-doc-close-btn');
    const docPrint = document.getElementById('v4-doc-print-btn');
    const closeDocModal = () => {
      if (!docBd) return;
      docBd.classList.remove('open');
      docBd.setAttribute('aria-hidden', 'true');
    };
    if (docClose) docClose.onclick = closeDocModal;
    if (docBd) docBd.onclick = (e) => { if (e.target === docBd) closeDocModal(); };
    if (docPrint) {
      docPrint.onclick = () => {
        const fr = document.getElementById('v4-doc-iframe');
        try { fr?.contentWindow?.postMessage({ type: 'wrkl-doc:print' }, '*'); } catch {}
      };
    }

    // Create Menu (+ New)
    const createBtn = document.getElementById('v2-create-btn');
    if (createBtn) {
      const menu = document.createElement('div');
      menu.className = 'v2-create-menu';
      menu.innerHTML = `
        <button class="v2-create-item" data-act="report" type="button"><strong>New Builder Advisory</strong><span>File-anchored codebase + web diligence &amp; PDF</span></button>
        <button class="v2-create-item" data-act="cpo-flow" type="button"><strong>Start Full Planning Flow</strong><span>Research → PRD → Artboards → Feasibility</span></button>
        <button class="v2-create-item" data-act="fast-track-story" type="button"><strong>Fast-Track Engineering Task</strong><span>Queue a scoped story directly</span></button>
        <button class="v2-create-item" data-act="decision" type="button"><strong>Lock Decision</strong><span>Add an Evergreen rule to Knowledge</span></button>
        <button class="v2-create-item" data-act="fleet-policy" type="button"><strong>Runner Policy</strong><span>Concurrency &amp; wave lookahead window</span></button>
      `;
      document.body.appendChild(menu);
      createBtn.onclick = (e) => { e.stopPropagation(); menu.classList.toggle('open'); };
      document.addEventListener('click', () => menu.classList.remove('open'));
      menu.querySelectorAll('.v2-create-item').forEach((it) => {
        it.onclick = () => {
          menu.classList.remove('open');
          if (it.dataset.act === 'report') window.openConsultancyCases?.();
          else openActionDrawer(it.dataset.act);
        };
      });
    }

    function syncThemeIcon() {
      const tb = document.getElementById('theme-btn');
      if (!tb) return;
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      tb.innerHTML = isDark
        ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>'
        : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
    }
    const themeBtn = document.getElementById('theme-btn');
    if (themeBtn) {
      const clone = themeBtn.cloneNode(true);
      themeBtn.replaceWith(clone);
      clone.onclick = () => {
        const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset.theme = next;
        localStorage.setItem('wrkl_theme', next);
        syncThemeIcon();
      };
    }
    syncThemeIcon();

    // 2. Wire 0ms Reactive Project Switcher (Rail Pills + Hidden <select> compatibility)
    const projSel = document.getElementById('project-select');
    if (projSel) {
      projSel.addEventListener('change', () => setProject(projSel.value));
      apiJson('/api/projects').then((res) => {
        const projects = res.projects || [];
        cachedProjects = projects;
        const prev = getActiveProjectId();
        projSel.innerHTML = '<option value="all">All Projects</option>'
          + projects.map((p) => `<option value="${esc(p.id)}">${esc(p.name || p.id)}</option>`).join('');
        projSel.value = projects.some((p) => p.id === prev) ? prev : 'all';
        renderProjectPills();
      }).catch(() => renderProjectPills());
    }

    rail.querySelectorAll('.v2-nav-btn').forEach((btn) => { btn.onclick = () => switchView(btn.dataset.view); });
    document.querySelectorAll('.mobile-nav .m-tab').forEach((btn) => { btn.onclick = () => switchView(btn.dataset.view); });
    document.getElementById('v5-cap-term-btn')?.addEventListener('click', () => switchView('terminal'));

    // 3. Global Keyboard Shortcuts & Vim/Linear Chords (g o / g a / g p / g c / g e / g k / g s / ` / ? / Alt+G / ⌘K)
    let chordPrefix = '';
    let chordTimer = null;
    document.addEventListener('keydown', (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      const inInput = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openCommandPalette();
        return;
      }
      if (e.key === 'Escape') {
        closeAllOverlays();
        if (document.getElementById('v4-workbench-drawer')?.classList.contains('open')) toggleWorkbench(false);
        return;
      }
      if (e.altKey && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        toggleGeekHud();
        return;
      }
      if (inInput || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '`') {
        e.preventDefault();
        toggleWorkbench();
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        openShortcutsModal();
        return;
      }
      const k = e.key.toLowerCase();
      if (chordPrefix === 'g') {
        clearTimeout(chordTimer);
        chordPrefix = '';
        const map = { o: 'home', t: 'todos', x: 'terminal', a: 'live', p: 'departments', c: 'captures', e: 'briefing', k: 'brain', s: 'health' };
        if (map[k]) { e.preventDefault(); switchView(map[k]); }
        return;
      }
      if (k === 'g') {
        chordPrefix = 'g';
        clearTimeout(chordTimer);
        chordTimer = setTimeout(() => { chordPrefix = ''; }, 900);
      }
    });

    // 4. Morphing Sticky Dynamic Island Capsule on scroll
    const topbar = document.getElementById('v4-topbar');
    const capScopeChip = document.getElementById('v4-cap-scope-chip');
    const onScrollMorph = () => {
      const scrolled = window.scrollY > 44;
      topbar?.classList.toggle('is-morphed', scrolled);
      if (capScopeChip) capScopeChip.style.display = scrolled ? 'inline-flex' : 'none';
    };
    window.addEventListener('scroll', onScrollMorph, { passive: true });
    onScrollMorph();

    const hashView = (location.hash || '').replace(/^#/, '').split('?')[0];
    if (hashView && document.getElementById(`view-${hashView}`)) switchView(hashView);
    else switchView('home');

    // Read-Only Viewer Mode (WRKL_STUDIO_READ_ONLY=1)
    function applyReadOnlyUI(isRo) {
      document.body.classList.toggle('wrkl-readonly', isRo);
      document.documentElement.classList.toggle('wrkl-ro-boot', isRo);
      window.WRKL_READ_ONLY = isRo;
      try { sessionStorage.setItem('wrkl_ro', isRo ? '1' : '0'); } catch {}
      const modeLbl = document.getElementById('v2-rail-mode-label');
      if (modeLbl) modeLbl.textContent = isRo ? 'Viewer · MCP' : 'wrkl Studio';
    }
    try { if (sessionStorage.getItem('wrkl_ro') === '1') applyReadOnlyUI(true); } catch {}
    fetch('/api/departments/status').then((r) => r.json()).then((st) => {
      window.__wrklDeptStatus = st;
      applyReadOnlyUI(Boolean(st?.readOnlyViewer));
      if (st?.readOnlyViewer && (location.hash || '').replace(/^#/, '') === 'live' && typeof window.renderConsultancyHub === 'function') {
        window.renderConsultancyHub('cases');
      }
    }).catch(() => {});
  }

  window.wrklStore = {
    getProjectId: getActiveProjectId,
    setProject,
    subscribe: (fn) => { projectListeners.add(fn); return () => projectListeners.delete(fn); },
    toggleWorkbench,
    toggleGeekHud,
    openDocArtboard,
  };
  window.wrklUI = { openModal, openConfirm, openDrawer, openDetailDrawer, openDocArtboard, closeAll: closeAllOverlays, toast };
  window.wrklSwitchView = switchView;
  window.wrklOpenDrawer = openActionDrawer;
  window.renderBrainView = renderBrainView;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountConsoleV2Shell);
  else mountConsoleV2Shell();
})();
