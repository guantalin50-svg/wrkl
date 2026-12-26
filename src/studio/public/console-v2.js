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
    live: 'Reports & Audits',
    departments: 'Product Planning',
    captures: 'Captures & QA',
    briefing: 'Engineering',
    stories: 'Engineering · Queue & Runners',
    inbox: 'Engineering · Messages',
    brain: 'Knowledge · Active Decisions',
    org: 'Knowledge · Documents',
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
    document.querySelector('.v2-create-menu')?.classList.remove('open');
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
    if (!sec || viewId === 'home' || viewId === 'live' || viewId === 'health') return;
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
    try { history.replaceState(null, '', `#${target}`); } catch {}
    if (target === 'home') renderHomeView();
    if (target === 'org' && typeof window.renderOrgMapView === 'function') window.renderOrgMapView();
    if (target === 'departments' && typeof window.renderDepartmentsView === 'function') window.renderDepartmentsView();
    if (target === 'captures' && typeof window.renderCapturesView === 'function') window.renderCapturesView();
    if (target === 'briefing' && typeof window.__refreshBrief === 'function') window.__refreshBrief();
    if (target === 'inbox' && typeof window.__refreshInbox === 'function') window.__refreshInbox(true);
    if ((target === 'stories' || target === 'health') && typeof window.__refreshStudioWorkers === 'function') window.__refreshStudioWorkers();
    if (target === 'live') {
      if (typeof window.renderConsultancyHub === 'function') window.renderConsultancyHub('cases');
      else if (typeof window.renderLiveRoom === 'function') window.renderLiveRoom();
    }
    if (target === 'brain') renderBrainView();
  }

  function statusTone(st) {
    const s = String(st || '').toLowerCase();
    if (['approved', 'completed', 'done', 'promoted', 'clean', 'green'].includes(s)) return 'is-good';
    if (['failed', 'error', 'changes_requested', 'blocked'].includes(s)) return 'is-bad';
    if (['running', 'in_review', 'in_progress', 'pending'].includes(s)) return 'is-warn';
    return 'is-neutral';
  }

  async function renderHomeView() {
    const root = document.getElementById('home-root') || document.getElementById('view-home');
    if (!root) return;
    const isRo = Boolean(window.WRKL_READ_ONLY);

    root.innerHTML = `
      <div class="v2-page-head">
        <div>
          <div class="eyebrow">Workspace Overview</div>
          <h1>Workloom Studio</h1>
          <p class="v2-lead" id="home-status-line">Reports, product planning specs, active engineering waves, and locked decisions in one place.</p>
        </div>
        <div class="v2-head-actions">
          <button class="btn-secondary" id="home-cmd-btn" type="button">Quick Search <span class="v2-kbd" style="margin-left:4px">⌘K</span></button>
          <button class="btn-primary v2-write-only" id="home-primary-case" type="button">+ New Report</button>
        </div>
      </div>

      <div id="home-summons-slot"></div>

      <div class="v2-overview">
        <div class="v2-stat">
          <p class="v2-stat-lbl">Reports &amp; Audits</p>
          <div class="v2-stat-val" id="home-stat-reports">--<span>total</span></div>
          <p class="v2-stat-sub" id="home-stat-reports-sub">Board PDFs &amp; slide decks</p>
        </div>
        <div class="v2-stat">
          <p class="v2-stat-lbl">Product Planning</p>
          <div class="v2-stat-val" id="home-stat-specs">--<span>specs</span></div>
          <p class="v2-stat-sub" id="home-stat-specs-sub">PRDs, research &amp; prototypes</p>
        </div>
        <div class="v2-stat">
          <p class="v2-stat-lbl">Engineering Queue</p>
          <div class="v2-stat-val" id="home-stat-eng">--<span>tasks</span></div>
          <p class="v2-stat-sub" id="home-stat-eng-sub">Active wave &amp; integration</p>
        </div>
        <div class="v2-stat">
          <p class="v2-stat-lbl">Knowledge Index</p>
          <div class="v2-stat-val" id="home-stat-brain">--<span>records</span></div>
          <p class="v2-stat-sub" id="home-stat-brain-sub">Active decisions &amp; contracts</p>
        </div>
      </div>

      <div class="v2-section-card">
        <div class="v2-section-card-head">
          <div>
            <h2>Recent Reports &amp; Audits</h2>
            <p>Click any report to read the summary, inspect the slide deck, or open the printable PDF.</p>
          </div>
          <button class="btn-secondary" id="home-open-reports" type="button" style="font-size:12px;padding:5px 11px">All Reports →</button>
        </div>
        <div id="home-reports-list" class="v2-list">
          <div style="padding:18px" class="muted">Loading recent reports…</div>
        </div>
      </div>

      <div class="v2-section-card">
        <div class="v2-section-card-head">
          <div>
            <h2>Recent Product Specs &amp; Prototypes</h2>
            <p>Research dossiers, PRDs, interactive artboards, and technical feasibility reviews.</p>
          </div>
          <button class="btn-secondary" id="home-open-planning" type="button" style="font-size:12px;padding:5px 11px">All Specs →</button>
        </div>
        <div id="home-specs-list" class="v2-list">
          <div style="padding:18px" class="muted">Loading product artifacts…</div>
        </div>
      </div>

      <div class="v2-doors-grid">
        <div class="v2-door-card is-primary">
          <span class="v2-door-badge">Research &amp; Diligence</span>
          <h2 class="v2-door-title">Reports &amp; Audits</h2>
          <p class="v2-door-desc">Deep market research, codebase audits, critical reviews, printable PDFs, and interactive slide decks.</p>
          <div class="v2-door-actions">
            <button class="btn-primary" id="door-reports" type="button" style="width:100%">Open Reports &amp; Audits →</button>
            <button class="btn-secondary" id="door-models" type="button" style="width:100%;font-size:12px">Model Routing Matrix</button>
          </div>
        </div>

        <div class="v2-door-card">
          <span class="v2-door-badge">Specs &amp; Prototypes</span>
          <h2 class="v2-door-title">Product Planning</h2>
          <p class="v2-door-desc">Review competitor dossiers, EARS PRDs, visual prototypes, and technical feasibility checks.</p>
          <div class="v2-door-actions">
            <button class="btn-secondary" id="door-open-plan" type="button" style="width:100%">Open Product Planning →</button>
            ${isRo ? '' : '<button class="btn-primary v2-write-only" id="door-full-flow" type="button" style="width:100%;font-size:12px">+ Start Full Planning Flow</button>'}
          </div>
        </div>

        <div class="v2-door-card">
          <span class="v2-door-badge">Delivery &amp; Memory</span>
          <h2 class="v2-door-title">Engineering &amp; Knowledge</h2>
          <p class="v2-door-desc">Inspect active waves, runner logs, merge queue status, and evergreen project decisions.</p>
          <div class="v2-door-actions">
            <button class="btn-secondary" id="door-open-build" type="button" style="width:100%">Open Engineering →</button>
            <button class="btn-secondary" id="door-open-knowledge" type="button" style="width:100%;font-size:12px">Search Knowledge &amp; Decisions</button>
          </div>
        </div>
      </div>
    `;

    document.getElementById('home-cmd-btn').onclick = openCommandPalette;
    document.getElementById('home-primary-case')?.addEventListener('click', () => window.openConsultancyCases?.());
    document.getElementById('home-open-reports').onclick = () => window.openConsultancyCases?.();
    document.getElementById('home-open-planning').onclick = () => switchView('departments');
    document.getElementById('door-reports').onclick = () => window.openConsultancyCases?.();
    document.getElementById('door-models').onclick = () => window.openConsultancyModels?.();
    document.getElementById('door-open-plan').onclick = () => switchView('departments');
    document.getElementById('door-full-flow')?.addEventListener('click', () => openActionDrawer('cpo-flow'));
    document.getElementById('door-open-build').onclick = () => switchView('briefing');
    document.getElementById('door-open-knowledge').onclick = () => switchView('brain');

    const selPid = document.getElementById('project-select')?.value || 'all';
    const pq = selPid && selPid !== 'all' ? `?projectId=${encodeURIComponent(selPid)}` : '';

    // Hydrate each section independently so fast endpoints paint immediately without waiting on slower ones
    apiJson(`/api/consultancy/engagements${pq}`).catch(() => ({ engagements: [] })).then((engData) => {
      const cases = engData.engagements || [];
      const rStat = document.getElementById('home-stat-reports');
      if (rStat) rStat.innerHTML = `${String(cases.length).padStart(2, '0')}<span>reports</span>`;
      const rSub = document.getElementById('home-stat-reports-sub');
      if (rSub) {
        const approved = cases.filter((c) => c.status === 'approved' || c.promotedTo).length;
        rSub.textContent = approved ? `${approved} approved · ready for engineering` : 'Isolated until approved';
      }
      const rBadge = document.getElementById('nav-badge-reports');
      if (rBadge) rBadge.textContent = String(cases.length);

      const repBox = document.getElementById('home-reports-list');
      if (!repBox) return;
      const topCases = cases.slice(0, 6);
      if (!topCases.length) {
        repBox.innerHTML = '<div style="padding:18px" class="muted">No reports generated yet. Run a report via MCP (<code>wl_consult_start</code>) or the Reports view.</div>';
        return;
      }
      repBox.innerHTML = topCases.map((c) => {
        const stLabel = c.promotedTo ? 'Promoted' : c.status === 'approved' ? 'Approved' : c.status;
        return `
          <button class="v2-list-row home-case-row" data-cid="${esc(c.id)}" type="button">
            <span class="v2-list-id">${esc(c.id)}</span>
            <div class="v2-list-main">
              <div class="v2-list-title">${esc(c.title)}</div>
              <div class="v2-list-meta">v${c.version || 1} · ${(c.citations || []).length} citations · ${(c.codeFilesInspected || []).length} code files audited</div>
            </div>
            <div class="v2-list-right">
              <span class="v2-status-pill ${statusTone(stLabel)}"><i class="v2-dot"></i>${esc(stLabel)}</span>
              <span class="muted">→</span>
            </div>
          </button>
        `;
      }).join('');
      repBox.querySelectorAll('.home-case-row').forEach((btn) => {
        btn.onclick = () => {
          const c = cases.find((x) => x.id === btn.dataset.cid);
          if (!c) return;
          openDetailDrawer({
            eyebrow: `${c.id} · v${c.version || 1} · Report`,
            title: c.title,
            subtitle: `${(c.citations || []).length} citations · ${(c.codeFilesInspected || []).length} files audited · Status: ${c.status}`,
            bodyHtml: c.boardMemoMarkdown && typeof window.renderExecutiveDoc === 'function'
              ? window.renderExecutiveDoc(c.boardMemoMarkdown)
              : '<p class="muted">Report synthesis is still running or empty. Open the full report view to inspect stage progress.</p>',
            footerHtml: `
              ${c.boardMemoMarkdown ? `<a class="btn-secondary" href="/api/consultancy/engagements/${encodeURIComponent(c.id)}/pdf" target="_blank" rel="noopener" style="text-decoration:none">Board PDF ↗</a>` : ''}
              ${c.deckUrl ? `<a class="btn-secondary" href="${esc(c.deckUrl)}" target="_blank" rel="noopener" style="text-decoration:none">Slide Deck ↗</a>` : ''}
              <button class="btn-primary" id="home-drawer-open-full" type="button">Open Full Report →</button>
            `,
            onMount: (_el, close) => {
              document.getElementById('home-drawer-open-full').onclick = () => {
                close();
                window.openConsultancyCases?.(c.id);
              };
            },
          });
        };
      });
    });

    apiJson(`/api/artifacts${pq}`).catch(() => ({ artifacts: [] })).then((artsData) => {
      const arts = artsData.artifacts || [];
      const sStat = document.getElementById('home-stat-specs');
      if (sStat) sStat.innerHTML = `${String(arts.length).padStart(2, '0')}<span>artifacts</span>`;
      const sSub = document.getElementById('home-stat-specs-sub');
      if (sSub) {
        const decks = arts.filter((a) => a.hasHtmlPreview).length;
        sSub.textContent = `${decks} interactive prototype${decks === 1 ? '' : 's'}`;
      }
      const sBadge = document.getElementById('nav-badge-specs');
      if (sBadge) sBadge.textContent = String(arts.length);

      const spBox = document.getElementById('home-specs-list');
      if (!spBox) return;
      const topArts = arts.slice(0, 6);
      if (!topArts.length) {
        spBox.innerHTML = '<div style="padding:18px" class="muted">No product specs or UI prototypes yet.</div>';
        return;
      }
      spBox.innerHTML = topArts.map((a) => `
        <button class="v2-list-row home-art-row" data-aid="${esc(a.id)}" type="button">
          <span class="v2-list-id">${esc(a.id)}</span>
          <div class="v2-list-main">
            <div class="v2-list-title">${esc(a.title)}</div>
            <div class="v2-list-meta">${esc(KIND_LABELS[a.kind] || a.kind)} · v${a.version || 1}${a.hasHtmlPreview ? ' · Interactive Preview' : ''}</div>
          </div>
          <div class="v2-list-right">
            <span class="v2-status-pill ${statusTone(a.status)}"><i class="v2-dot"></i>${esc(String(a.status || 'draft').replace(/_/g, ' '))}</span>
            <span class="muted">→</span>
          </div>
        </button>
      `).join('');
      spBox.querySelectorAll('.home-art-row').forEach((btn) => {
        btn.onclick = () => {
          if (typeof window.openArtifactDetailDrawer === 'function') window.openArtifactDetailDrawer(btn.dataset.aid);
          else switchView('departments');
        };
      });
    });

    apiJson(`/api/brief${pq}`).catch(() => ({})).then((brief) => {
      const totalTasks = brief.counts?.total ?? brief.tasks?.length ?? 0;
      const activeTasks = (brief.counts?.inProgress || 0) + (brief.counts?.inReview || brief.counts?.review || 0);
      const mergedTasks = brief.counts?.merged || 0;
      const statusLine = document.getElementById('home-status-line');
      const headline = brief.executive?.headline || brief.headline;
      if (statusLine && headline) statusLine.textContent = headline;
      const eStat = document.getElementById('home-stat-eng');
      if (eStat) eStat.innerHTML = `${String(totalTasks).padStart(2, '0')}<span>tracked</span>`;
      const eSub = document.getElementById('home-stat-eng-sub');
      if (eSub) eSub.textContent = activeTasks ? `${activeTasks} in progress · ${mergedTasks} merged` : `${mergedTasks} merged · standing by`;
    });

    apiJson('/api/brain/status').catch(() => ({ stats: {} })).then((brainSt) => {
      const brainNodes = brainSt.stats?.activeNodes || 0;
      const bStat = document.getElementById('home-stat-brain');
      if (bStat) bStat.innerHTML = `${String(brainNodes).padStart(2, '0')}<span>active</span>`;
      const bSub = document.getElementById('home-stat-brain-sub');
      if (bSub) bSub.textContent = `Hygiene: ${brainSt.hygieneStatus || 'clean'}`;
    });

    apiJson('/api/captures?status=open&limit=1').catch(() => ({})).then((capRes) => {
      const cb = document.getElementById('nav-badge-captures');
      if (cb && capRes?.counts) cb.textContent = String(capRes.counts.open || 0);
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
      { label: 'Overview', sub: 'Workspace status, recent reports & product specs', run: () => switchView('home') },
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
          openDetailDrawer({
            eyebrow: `${d.id || 'Decision'} · Scope: ${d.scope || 'global'}`,
            title: d.title || 'Active Decision',
            subtitle: d.neverReverse ? 'Locked Evergreen Rule' : 'Active Project Decision',
            bodyHtml: `
              <div><div class="eyebrow" style="margin-bottom:5px">Rule</div><p style="margin:0;color:var(--v2-ink);font-size:14px;line-height:1.6">${esc(d.decision || '')}</p></div>
              ${d.rationale ? `<div><div class="eyebrow" style="margin-bottom:5px">Rationale</div><p style="margin:0;color:var(--v2-body);font-size:13.5px;line-height:1.6">${esc(d.rationale)}</p></div>` : ''}
            `,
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
            openDetailDrawer({
              eyebrow: `${h.id} · ${h.kind}`,
              title: h.title,
              subtitle: `${h.evergreen ? 'Evergreen Decision' : 'Indexed Context'} · Relevance score ${h.score}`,
              bodyHtml: typeof window.renderExecutiveDoc === 'function' ? window.renderExecutiveDoc(h.excerpt || '') : `<p>${esc(h.excerpt || '')}</p>`,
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
    document.body.classList.add('v2-console');

    const topbar = document.querySelector('header.topbar');
    const main = document.querySelector('main.stage');
    if (!topbar || !main || document.getElementById('v2-left-rail')) return;

    // 1. Hairline Sticky Topbar: Left Breadcrumb + Right Quick Search, Create Menu, Theme Toggle
    const crumbWrap = document.createElement('div');
    crumbWrap.className = 'v2-crumb-wrap';
    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'v2-rail-toggle';
    toggleBtn.type = 'button';
    toggleBtn.title = 'Toggle Sidebar';
    toggleBtn.innerHTML = '<svg class="v2-ico" viewBox="0 0 24 24"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/></svg>';
    toggleBtn.onclick = () => {
      if (window.innerWidth <= 960) document.body.classList.toggle('v2-mobile-rail-open');
      else document.body.classList.toggle('v2-rail-collapsed');
    };
    crumbWrap.appendChild(toggleBtn);
    crumbWrap.insertAdjacentHTML('beforeend', '<span class="muted">Workloom</span><span class="muted">/</span><strong id="v2-crumb-current" style="font-weight:600">Overview</strong>');
    topbar.prepend(crumbWrap);

    const topActions = topbar.querySelector('.top-actions');
    const cmdBtn = document.createElement('button');
    cmdBtn.className = 'v2-cmd-trigger';
    cmdBtn.type = 'button';
    cmdBtn.innerHTML = '<svg class="v2-ico" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><span>Search workspace…</span><span class="v2-kbd">⌘K</span>';
    cmdBtn.onclick = openCommandPalette;
    if (topActions) {
      topActions.prepend(cmdBtn);

      const createBtn = document.createElement('button');
      createBtn.id = 'v2-create-btn';
      createBtn.className = 'btn-primary v2-write-only';
      createBtn.type = 'button';
      createBtn.innerHTML = '+ New<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg>';
      topActions.insertBefore(createBtn, topActions.querySelector('#theme-btn'));

      const menu = document.createElement('div');
      menu.className = 'v2-create-menu';
      menu.innerHTML = `
        <button class="v2-create-item" data-act="report" type="button"><strong>New Report &amp; Audit</strong><span>Deep research, codebase review &amp; slide deck</span></button>
        <button class="v2-create-item" data-act="cpo-flow" type="button"><strong>Start Full Planning Flow</strong><span>Research → PRD → Prototype → Feasibility</span></button>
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

    function syncThemeIcon() {
      const tb = document.getElementById('theme-btn');
      if (!tb) return;
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      tb.innerHTML = isDark
        ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>'
        : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
    }
    syncThemeIcon();

    // 2. Ensure core view containers exist
    for (const [id, innerId] of [['home', 'home-root'], ['live', 'live-root'], ['departments', 'departments-root'], ['captures', 'captures-root'], ['brain', 'brain-root'], ['org', 'org-map-root']]) {
      if (!document.getElementById(`view-${id}`)) {
        const s = document.createElement('section');
        s.id = `view-${id}`;
        s.className = 'view';
        s.innerHTML = `<div class="mc-stack"><div id="${innerId}"></div></div>`;
        main.appendChild(s);
      }
    }

    // 3. Build Clean Direction A 228px Left Rail (with subtle woven edge per Decision 17)
    const shell = document.createElement('div');
    shell.className = 'v2-shell';
    const rail = document.createElement('aside');
    rail.id = 'v2-left-rail';
    rail.className = 'v2-left-rail';
    rail.innerHTML = `
      <div class="v2-rail-brand"><div class="v2-rail-mark">w</div>Workloom<small>Studio</small></div>
      <div class="v2-rail-ws-wrap" id="v2-rail-ws-slot"></div>
      <div class="v2-rail-group">Workspace</div>
      <button class="v2-nav-btn active" data-view="home" type="button">
        <svg class="v2-ico" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>
        <span>Overview</span>
      </button>
      <button class="v2-nav-btn" data-view="live" type="button">
        <svg class="v2-ico" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>
        <span>Reports &amp; Audits</span><span class="v2-nav-pill" id="nav-badge-reports">·</span>
      </button>
      <button class="v2-nav-btn" data-view="departments" type="button">
        <svg class="v2-ico" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="9" y1="10" x2="9" y2="20"/></svg>
        <span>Product Planning</span><span class="v2-nav-pill" id="nav-badge-specs">·</span>
      </button>
      <button class="v2-nav-btn" data-view="captures" type="button">
        <svg class="v2-ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><line x1="12" y1="3" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="21"/><line x1="3" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="21" y2="12"/></svg>
        <span>Captures &amp; QA</span><span class="v2-nav-pill" id="nav-badge-captures">0</span>
      </button>
      <button class="v2-nav-btn" data-view="briefing" type="button">
        <svg class="v2-ico" viewBox="0 0 24 24"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>
        <span>Engineering</span>
      </button>
      <button class="v2-nav-btn" data-view="brain" type="button">
        <svg class="v2-ico" viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
        <span>Knowledge</span>
      </button>

      <div class="v2-rail-bottom">
        <div class="v2-rail-group">Operations</div>
        <button class="v2-nav-btn" data-view="health" type="button">
          <svg class="v2-ico" viewBox="0 0 24 24"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
          <span>System</span>
        </button>
        <div class="v2-rail-profile">
          <span class="v2-avatar">WL</span>
          <div style="min-width:0">
            <div style="font-size:12.5px;font-weight:600;color:var(--v2-ink)">Workloom</div>
            <div class="small muted" id="v2-rail-mode-label">wrkl Studio</div>
          </div>
        </div>
      </div>
    `;
    main.parentNode.insertBefore(shell, main);
    shell.appendChild(rail);
    shell.appendChild(main);

    const projSel = document.getElementById('project-select');
    const wsSlot = document.getElementById('v2-rail-ws-slot');
    if (projSel && wsSlot) {
      wsSlot.appendChild(projSel);
      const addProjBtn = document.createElement('button');
      addProjBtn.type = 'button';
      addProjBtn.id = 'v2-new-project-btn';
      addProjBtn.className = 'btn-secondary v2-write-only';
      addProjBtn.style.cssText = 'width:100%;margin-top:6px;padding:5px 10px;font-size:12px;justify-content:center';
      addProjBtn.textContent = '+ New Project';
      addProjBtn.onclick = () => openDrawer({
        title: 'Create Project Workspace',
        subtitle: 'Each project scopes its own reports, product specs, and engineering waves.',
        submitLabel: 'Create Project',
        bodyHtml: `
          <label class="v2-field">Project Name<input name="name" required class="v2-input" placeholder="e.g. Go-Live Release Sprint" /></label>
          <label class="v2-field">Short Slug (optional)<input name="id" class="v2-input" placeholder="Auto-generated if left blank" /></label>
        `,
        onSubmit: async (fd) => {
          const name = String(fd.get('name') || '').trim();
          const slug = String(fd.get('id') || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'proj');
          const res = await apiJson('/api/projects', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: slug, name, allowedPaths: ['*'] }),
          });
          if (res.project && projSel) {
            const opt = document.createElement('option');
            opt.value = res.project.id;
            opt.textContent = res.project.name || res.project.id;
            projSel.appendChild(opt);
            projSel.value = res.project.id;
            projSel.dispatchEvent(new Event('change'));
          }
          return `Created workspace "${name}"`;
        },
      });
      wsSlot.appendChild(addProjBtn);
      projSel.addEventListener('change', () => {
        const activeSec = document.querySelector('main.stage > section.view.active');
        if (activeSec?.id === 'view-home') renderHomeView();
        else if (activeSec?.id === 'view-live') window.renderConsultancyHub?.();
        else if (activeSec?.id === 'view-departments') window.renderDepartmentsView?.();
        else if (activeSec?.id === 'view-captures') window.renderCapturesView?.();
      });
      // Fast-populate project selector immediately from /api/projects instead of waiting for /api/brief
      apiJson('/api/projects').then((res) => {
        const projects = res.projects || [];
        if (!projects.length) return;
        const sig = projects.map((p) => p.id).join(',');
        if (projSel.dataset.sig === sig) return;
        const prev = window.__activeProjectId || projSel.value || 'all';
        projSel.dataset.sig = sig;
        projSel.innerHTML = '<option value="all">All Projects</option>'
          + projects.map((p) => `<option value="${esc(p.id)}">${esc(p.name || p.id)}</option>`).join('');
        projSel.value = projects.some((p) => p.id === prev) ? prev : 'all';
      }).catch(() => {});
    }

    rail.querySelectorAll('.v2-nav-btn').forEach((btn) => { btn.onclick = () => switchView(btn.dataset.view); });
    document.querySelectorAll('.mobile-nav .m-tab').forEach((btn) => { btn.onclick = () => switchView(btn.dataset.view); });

    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openCommandPalette();
      } else if (e.key === 'Escape') {
        closeAllOverlays();
      }
    });

    const hashView = (location.hash || '').replace(/^#/, '').split('?')[0];
    if (hashView && document.getElementById(`view-${hashView}`)) switchView(hashView);
    else switchView('home');

    // Read-Only Viewer Mode (when WRKL_STUDIO_READ_ONLY=1): restore instantly from sessionStorage then confirm via API
    function applyReadOnlyUI(isRo) {
      document.body.classList.toggle('wrkl-readonly', isRo);
      window.WRKL_READ_ONLY = isRo;
      try { sessionStorage.setItem('wrkl_ro', isRo ? '1' : '0'); } catch {}
      const modeLbl = document.getElementById('v2-rail-mode-label');
      if (modeLbl) modeLbl.textContent = isRo ? 'Read-Only Viewer' : 'wrkl Studio';
      const existing = document.getElementById('wrkl-ro-badge');
      if (isRo && !existing) {
        const topRight = document.querySelector('header.topbar .top-actions');
        if (topRight) {
          const pill = document.createElement('span');
          pill.id = 'wrkl-ro-badge';
          pill.className = 'v2-status-pill is-info';
          pill.innerHTML = '<i class="v2-dot"></i>Viewer Mode · MCP Controlled';
          topRight.prepend(pill);
        }
      } else if (!isRo && existing) {
        existing.remove();
      }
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

  window.wrklUI = { openModal, openConfirm, openDrawer, openDetailDrawer, closeAll: closeAllOverlays, toast };
  window.wrklSwitchView = switchView;
  window.wrklOpenDrawer = openActionDrawer;
  window.renderBrainView = renderBrainView;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountConsoleV2Shell);
  else mountConsoleV2Shell();
})();
