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

  const GROUP_FOR_VIEW = {
    home: 'home',
    live: 'live',
    departments: 'departments',
    briefing: 'briefing',
    stories: 'briefing',
    inbox: 'briefing',
    brain: 'brain',
    org: 'brain',
    health: 'brain',
  };

  const VIEW_LABELS = {
    home: 'Home',
    live: 'Consult & Advisory',
    departments: 'Plan & Design',
    briefing: 'Build & Ship',
    stories: 'Tasks & Crew',
    inbox: 'Inbox & Mail',
    brain: 'AI Brain',
    org: 'Organization & Files',
    health: 'Budgets & Health',
  };

  function ensureSectionBar(viewId) {
    const sec = document.getElementById(`view-${viewId}`);
    if (!sec || viewId === 'home' || viewId === 'live') return;
    if (sec.querySelector('.v2-auto-bar')) return;

    const bar = document.createElement('div');
    bar.className = 'v2-auto-bar';
    const backSvg = '<svg class="v2-ico" viewBox="0 0 24 24"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>';
    let tabsHtml = '';
    if (['briefing', 'stories', 'inbox'].includes(viewId)) {
      tabsHtml = `
        <div class="v2-view-bar">
          <button class="btn-secondary v2-back-home" type="button">${backSvg}Back to Home</button>
          <button class="btn-primary v2-bar-ft" type="button" style="margin-left:auto;font-size:12.5px;padding:7px 13px">+ Fast-Track Task</button>
        </div>
        <div class="v2-tabs" role="tablist">
          <button class="v2-tab ${viewId === 'briefing' ? 'selected' : ''}" data-sub="briefing" type="button">Overview</button>
          <button class="v2-tab ${viewId === 'stories' ? 'selected' : ''}" data-sub="stories" type="button">Tasks &amp; Crew</button>
          <button class="v2-tab ${viewId === 'inbox' ? 'selected' : ''}" data-sub="inbox" type="button">Inbox &amp; Mail</button>
        </div>
      `;
    } else if (['brain', 'org', 'health'].includes(viewId)) {
      tabsHtml = `
        <div class="v2-view-bar">
          <button class="btn-secondary v2-back-home" type="button">${backSvg}Back to Home</button>
        </div>
        <div class="v2-tabs" role="tablist">
          <button class="v2-tab ${viewId === 'brain' ? 'selected' : ''}" data-sub="brain" type="button">AI Brain</button>
          <button class="v2-tab ${viewId === 'org' ? 'selected' : ''}" data-sub="org" type="button">Organization &amp; Files</button>
          <button class="v2-tab ${viewId === 'health' ? 'selected' : ''}" data-sub="health" type="button">Budgets &amp; Health</button>
        </div>
      `;
    } else if (viewId === 'departments') {
      tabsHtml = `
        <div class="v2-view-bar">
          <button class="btn-secondary v2-back-home" type="button">${backSvg}Back to Home</button>
          <button class="btn-primary v2-bar-cpo" type="button" style="margin-left:auto;font-size:12.5px;padding:7px 13px">+ Start New Full Flow</button>
        </div>
      `;
    }
    bar.innerHTML = tabsHtml;
    sec.prepend(bar);
    bar.querySelector('.v2-back-home')?.addEventListener('click', () => switchView('home'));
    bar.querySelectorAll('.v2-tab[data-sub]').forEach((b) => { b.onclick = () => switchView(b.dataset.sub); });
    const ft = bar.querySelector('.v2-bar-ft');
    if (ft) ft.onclick = () => openActionDrawer('fast-track-story');
    const cpoBtn = bar.querySelector('.v2-bar-cpo');
    if (cpoBtn) cpoBtn.onclick = () => openActionDrawer('cpo-flow');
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
    if (target === 'live') {
      if (window.WRKL_READ_ONLY && typeof window.renderConsultancyHub === 'function') window.renderConsultancyHub('cases');
      else if (typeof window.renderLiveRoom === 'function') window.renderLiveRoom();
    }
    if (target === 'brain') renderBrainView();
  }

  async function renderHomeView() {
    const root = document.getElementById('home-root') || document.getElementById('view-home');
    if (!root) return;

    // 1. Instant 0ms paint in exact DES-9af39c visual hierarchy
    root.innerHTML = `
      <div class="v2-page-head">
        <div>
          <div class="eyebrow">WORKSPACE / SHARED OPERATING CONTEXT</div>
          <h1>Workloom Studio, in sync.</h1>
          <p class="v2-lead" id="home-status-line">Consult privately with your 7-persona advisory firm, plan &amp; design features, or ship with your engineering team.</p>
        </div>
        <div class="v2-head-actions">
          <button class="btn-secondary" id="home-cmd-btn" type="button">Search (⌘K)</button>
          <button class="btn-primary" id="home-primary-case" type="button">+ New Consulting Case</button>
        </div>
      </div>

      <div id="home-summons-slot"></div>

      <div class="v2-overview">
        <div class="v2-stat">
          <p class="v2-stat-lbl">Advisory Practice (Sandbox)</p>
          <div class="v2-stat-val">07<span>MBB consultants ready</span></div>
          <p class="v2-stat-sub">Astra · Neon · Helium · Kimi K3.1</p>
        </div>
        <div class="v2-stat">
          <p class="v2-stat-lbl">Active Engineering</p>
          <div class="v2-stat-val" id="home-stat-eng">--<span>standing by</span></div>
          <p class="v2-stat-sub" id="home-stat-eng-sub">Reporting to CEO</p>
        </div>
        <div class="v2-stat">
          <p class="v2-stat-lbl">Governing Knowledge &amp; Voice</p>
          <div class="v2-stat-val" id="home-stat-brain">--<span>AI Brain memories</span></div>
          <span class="v2-status-pill is-good" id="home-lk-pill"><i class="v2-dot"></i>Workloom Meet LiveKit Ready</span>
        </div>
      </div>

      <div class="v2-doors-grid">
        <div class="v2-door-card is-primary">
          <span class="v2-door-badge">Private Sandbox · Team Stays Asleep</span>
          <h2 class="v2-door-title">1. Consult Privately</h2>
          <p class="v2-door-desc">Think out loud on a live voice + screen-share Roundtable (CPO + CTO), or run a full 7-persona McKinsey/BCG-grade case study with formatted Board Reports and Slide Decks.</p>
          <div class="v2-door-actions">
            <button class="btn-primary" id="door-roundtable" type="button" style="width:100%;padding:10px 14px">Joint Roundtable Call (CPO + CTO) →</button>
            <div class="v2-door-row">
              <button class="btn-secondary" id="door-mbb-case" type="button" style="font-size:12px;padding:8px">MBB Consulting Case</button>
              <button class="btn-secondary" id="door-mbb-models" type="button" style="font-size:12px;padding:8px">Firm Roster &amp; Models</button>
            </div>
          </div>
        </div>

        <div class="v2-door-card">
          <span class="v2-door-badge">Active CPO Team</span>
          <h2 class="v2-door-title">2. Plan &amp; Design a Feature</h2>
          <p class="v2-door-desc">Run live competitor web research, write an EARS PRD, generate interactive UI artboards, and pass an independent CTO feasibility gate before engineering starts.</p>
          <div class="v2-door-actions">
            <button class="btn-primary" id="door-full-flow" type="button" style="width:100%;padding:10px 14px">Start Full PRD + Design Flow →</button>
            <button class="btn-secondary" id="door-open-plan" type="button" style="width:100%;font-size:12px;padding:8px">View Active PRDs &amp; Artboards</button>
          </div>
        </div>

        <div class="v2-door-card">
          <span class="v2-door-badge">Active CTO Engineering</span>
          <h2 class="v2-door-title">3. Build &amp; Ship Now</h2>
          <p class="v2-door-desc">Already know what to build? Queue a Fast-Track task straight to Engineering, monitor active crew &amp; merges, or message your CTO.</p>
          <div class="v2-door-actions">
            <button class="btn-primary" id="door-fast-track" type="button" style="width:100%;padding:10px 14px">Fast-Track Engineering Task →</button>
            <button class="btn-secondary" id="door-open-build" type="button" style="width:100%;font-size:12px;padding:8px">Open Mission Control &amp; Crew</button>
          </div>
        </div>
      </div>

      <section class="panel" style="overflow:hidden">
        <div style="padding:18px 20px;border-bottom:1px solid var(--v2-line);display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
          <div>
            <h2 style="margin:0;font-size:16px">Recent Private Consulting Cases &amp; Memos</h2>
            <p class="small muted" style="margin:3px 0 0">Strictly sandboxed until you explicitly promote an option to your team</p>
          </div>
          <button class="btn-secondary" id="home-open-memos" type="button" style="font-size:12px;padding:6px 12px">View All Cases →</button>
        </div>
        <div id="home-memos-slot" style="padding:18px 20px" class="muted">Loading recent cases...</div>
      </section>
    `;

    document.getElementById('home-cmd-btn').onclick = openCommandPalette;
    document.getElementById('home-primary-case').onclick = () => window.openConsultancyCases?.();
    document.getElementById('door-roundtable').onclick = () => window.startConsultantCall?.({ mode: 'consult', format: 'roundtable' });
    document.getElementById('door-mbb-case').onclick = () => window.openConsultancyCases?.();
    document.getElementById('door-mbb-models').onclick = () => window.openConsultancyModels?.();
    document.getElementById('door-full-flow').onclick = () => openActionDrawer('cpo-flow');
    document.getElementById('door-open-plan').onclick = () => switchView('departments');
    document.getElementById('door-fast-track').onclick = () => openActionDrawer('fast-track-story');
    document.getElementById('door-open-build').onclick = () => switchView('briefing');
    document.getElementById('home-open-memos').onclick = () => window.openConsultancyCases?.();

    // 2. Async live data hydration (scoped cleanly to active project!)
    const selPid = document.getElementById('project-select')?.value || 'all';
    const pq = selPid && selPid !== 'all' ? `?projectId=${encodeURIComponent(selPid)}` : '';
    const [brief, meetSt, consultData, engData, brainSt] = await Promise.all([
      apiJson(`/api/brief${pq}`).catch(() => ({})),
      apiJson('/api/meet/status').catch(() => ({ callRequests: [] })),
      apiJson(`/api/consultations${pq}`).catch(() => ({ consultations: [] })),
      apiJson(`/api/consultancy/engagements${pq}`).catch(() => ({ engagements: [] })),
      apiJson('/api/brain/status').catch(() => ({ stats: {} })),
    ]);
    const calls = meetSt.callRequests || [];
    const cases = (engData.engagements || []).slice(0, 4);
    const memos = (consultData.consultations || []).slice(0, 3);
    const brainNodes = brainSt.stats?.activeNodes || 0;

    const statusLine = document.getElementById('home-status-line');
    if (statusLine && brief.headline) statusLine.textContent = brief.headline;
    const statBrain = document.getElementById('home-stat-brain');
    if (statBrain) statBrain.innerHTML = `${String(brainNodes).padStart(2, '0')}<span>AI Brain memories</span>`;
    const statEng = document.getElementById('home-stat-eng');
    if (statEng) statEng.innerHTML = `${String(cases.length).padStart(2, '0')}<span>consulting cases</span>`;
    const lkPill = document.getElementById('home-lk-pill');
    if (lkPill) lkPill.innerHTML = `<i class="v2-dot"></i>${meetSt.livekitConfigured ? 'Workloom Meet LiveKit Ready' : 'Voice Ready'}`;

    const summonsSlot = document.getElementById('home-summons-slot');
    if (summonsSlot && calls.length) {
      summonsSlot.innerHTML = `
        <div class="panel" style="padding:14px 18px;margin-bottom:18px;background:var(--v2-warn-bg) !important;border-color:rgba(122,74,0,.22) !important;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
          <div>
            <strong style="color:var(--v2-warn);font-size:13.5px">Incoming Call Request from ${esc(calls[0].from.toUpperCase())}:</strong>
            <span style="font-size:13px;color:var(--v2-ink);margin-left:6px">${esc(calls[0].topic)}</span>
          </div>
          <button class="btn-primary" id="home-join-summons" type="button" style="font-size:12.5px;padding:7px 14px">Join Call Now →</button>
        </div>
      `;
      document.getElementById('home-join-summons').onclick = () => window.startConsultantCall?.({ mode: 'team', format: calls[0].from === 'cto' ? 'cto' : 'cpo', goal: calls[0].topic });
    }

    const memosSlot = document.getElementById('home-memos-slot');
    if (memosSlot) {
      const rows = [
        ...cases.map((c) => ({ id: c.id, kind: 'MBB Case', title: c.title, meta: `${(c.citations || []).length} citations · ${(c.codeFilesInspected || []).length} code files`, status: c.promotedTo ? 'Promoted' : c.status, open: 'case' })),
        ...memos.map((m) => ({ id: m.id, kind: 'Call Memo', title: m.title, meta: (m.roles || []).join(', '), status: m.status === 'promoted' ? 'Promoted' : 'Private', open: 'memo' })),
      ];
      if (!rows.length) {
        memosSlot.innerHTML = '<p class="muted" style="margin:0;font-size:13px">No private consulting cases or memos yet. Click <strong>MBB Consulting Case</strong> or <strong>Joint Roundtable Call</strong> above to begin.</p>';
      } else {
        memosSlot.style.padding = '0';
        memosSlot.innerHTML = `
          <table class="v2-clean-table">
            <thead><tr><th>Advisory Item</th><th>Type</th><th>Evidence</th><th>Status</th><th></th></tr></thead>
            <tbody>
              ${rows.map((r) => `
                <tr class="home-advisory-row" data-open="${r.open}" style="cursor:pointer">
                  <td><strong>${esc(r.title)}</strong><div class="mono small muted">${esc(r.id)}</div></td>
                  <td><span class="v2-nav-pill">${esc(r.kind)}</span></td>
                  <td class="muted">${esc(r.meta)}</td>
                  <td><span class="v2-status-pill ${r.status === 'completed' || r.status === 'Promoted' ? 'is-good' : 'is-warn'}"><i class="v2-dot"></i>${esc(r.status)}</span></td>
                  <td style="text-align:right;color:var(--v2-muted)">→</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `;
        memosSlot.querySelectorAll('.home-advisory-row').forEach((tr) => {
          tr.onclick = () => { if (tr.dataset.open === 'case') window.openConsultancyCases?.(); else switchView('live'); };
        });
      }
    }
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

    // 1. DES-9af39c Airy 64px Sticky Topbar: Left Breadcrumb + Right Search/Create/Theme
    const crumbWrap = document.createElement('div');
    crumbWrap.className = 'v2-crumb-wrap';
    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'v2-rail-toggle';
    toggleBtn.type = 'button';
    toggleBtn.title = 'Toggle Navigation Rail';
    toggleBtn.innerHTML = '<svg class="v2-ico" viewBox="0 0 24 24"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/></svg>';
    toggleBtn.onclick = () => {
      if (window.innerWidth <= 960) document.body.classList.toggle('v2-mobile-rail-open');
      else document.body.classList.toggle('v2-rail-collapsed');
    };
    crumbWrap.appendChild(toggleBtn);
    crumbWrap.insertAdjacentHTML('beforeend', '<span class="muted">Workloom</span><span class="muted">/</span><strong id="v2-crumb-current" style="font-weight:600">Home</strong>');
    topbar.prepend(crumbWrap);

    const topActions = topbar.querySelector('.top-actions');
    const cmdBtn = document.createElement('button');
    cmdBtn.className = 'v2-cmd-trigger';
    cmdBtn.type = 'button';
    cmdBtn.innerHTML = '<svg class="v2-ico" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><span>Search or take action</span><span class="v2-kbd">⌘ K</span>';
    cmdBtn.onclick = openCommandPalette;
    if (topActions) {
      topActions.prepend(cmdBtn);

      const createBtn = document.createElement('button');
      createBtn.className = 'btn-primary';
      createBtn.type = 'button';
      createBtn.style.cssText = 'padding:7px 12px;font-size:12.5px';
      createBtn.innerHTML = '+ Create<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg>';
      topActions.insertBefore(createBtn, topActions.querySelector('#theme-btn'));

      const menu = document.createElement('div');
      menu.className = 'v2-create-menu';
      menu.innerHTML = `
        <button class="v2-create-item" data-act="mbb-case" type="button"><strong>New MBB Consulting Case</strong><span>7-persona private sandbox engagement</span></button>
        <button class="v2-create-item" data-act="cpo-flow" type="button"><strong>Start CPO Full Flow</strong><span>Research → PRD → Design → CTO Feasibility</span></button>
        <button class="v2-create-item" data-act="fast-track-story" type="button"><strong>Fast-Track Engineering Story</strong><span>Direct to Engineering (CEO lane)</span></button>
        <button class="v2-create-item" data-act="decision" type="button"><strong>Lock Decision</strong><span>Evergreen rule in Bi-Temporal AI Brain</span></button>
        <button class="v2-create-item" data-act="fleet-policy" type="button"><strong>Fleet Policy</strong><span>Codex concurrency &amp; wave pipeline window</span></button>
      `;
      document.body.appendChild(menu);
      createBtn.onclick = (e) => { e.stopPropagation(); menu.classList.toggle('open'); };
      document.addEventListener('click', () => menu.classList.remove('open'));
      menu.querySelectorAll('.v2-create-item').forEach((it) => {
        it.onclick = () => {
          menu.classList.remove('open');
          if (it.dataset.act === 'mbb-case') window.openConsultancyCases?.();
          else openActionDrawer(it.dataset.act);
        };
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

    // 2. Ensure Home, Live Call Room, and AI Brain view sections exist inside <main class="stage">
    if (!document.getElementById('view-home')) {
      const hSec = document.createElement('section');
      hSec.id = 'view-home';
      hSec.className = 'view active';
      hSec.innerHTML = '<div class="mc-stack"><div id="home-root"></div></div>';
      main.prepend(hSec);
    }
    if (!document.getElementById('view-live')) {
      const lSec = document.createElement('section');
      lSec.id = 'view-live';
      lSec.className = 'view';
      lSec.innerHTML = '<div class="mc-stack"><div id="live-root"></div></div>';
      main.appendChild(lSec);
    }
    if (!document.getElementById('view-brain')) {
      const sec = document.createElement('section');
      sec.id = 'view-brain';
      sec.className = 'view';
      sec.innerHTML = '<div class="mc-stack"><div id="brain-root"></div></div>';
      main.appendChild(sec);
    }

    // 3. Build Exact DES-9af39c Full-Height 224px Left Rail with Woven Edge & Workspace Switcher
    const shell = document.createElement('div');
    shell.className = 'v2-shell';
    const rail = document.createElement('aside');
    rail.id = 'v2-left-rail';
    rail.className = 'v2-left-rail';
    rail.innerHTML = `
      <div class="v2-rail-brand"><div class="v2-rail-mark">w</div>workloom<small>Studio</small></div>
      <div class="v2-rail-ws-wrap" id="v2-rail-ws-slot"></div>
      <div class="v2-rail-group">Workspace</div>
      <button class="v2-nav-btn active" data-view="home" type="button">
        <svg class="v2-ico" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>
        <span>Home</span>
      </button>
      <button class="v2-nav-btn" data-view="live" type="button" title="Private MBB Consulting Firm &amp; Live Roundtable">
        <svg class="v2-ico" viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><line x1="12" y1="17" x2="12" y2="22"/></svg>
        <span>Consult</span><span class="v2-nav-pill">7</span>
      </button>
      <button class="v2-nav-btn" data-view="departments" type="button" title="Active CPO Research, PRD, Artboard &amp; Feasibility">
        <svg class="v2-ico" viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="5" rx="1"/><path d="M12 8v5M5 16v-3h14v3"/><rect x="2" y="16" width="6" height="5" rx="1"/><rect x="16" y="16" width="6" height="5" rx="1"/></svg>
        <span>Plan &amp; Design</span>
      </button>
      <button class="v2-nav-btn" data-view="briefing" type="button" title="Active CTO Mission Control, Tasks, Crew &amp; Inbox">
        <svg class="v2-ico" viewBox="0 0 24 24"><path d="m7 6-5 6 5 6M17 6l5 6-5 6M14 3l-4 18"/></svg>
        <span>Build &amp; Ship</span>
      </button>
      <button class="v2-nav-btn" data-view="brain" type="button" title="4-Layer AI Brain, Org &amp; Files, Budgets &amp; Health">
        <svg class="v2-ico" viewBox="0 0 24 24"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5"/></svg>
        <span>Memory &amp; Files</span>
      </button>

      <div class="v2-rail-bottom">
        <div class="v2-rail-group">Administration</div>
        <button class="v2-nav-btn" data-view="health" type="button">
          <svg class="v2-ico" viewBox="0 0 24 24"><path d="M2 12h5l3-7 4 14 3-7h5"/></svg>
          <span>Health &amp; Quotas</span>
        </button>
        <div class="v2-rail-profile">
          <span class="v2-avatar">CEO</span>
          <div style="min-width:0">
            <div style="font-size:12.5px;font-weight:650;color:var(--v2-ink)">Founder Console</div>
            <div class="small muted">wrkl v2.1 · Live</div>
          </div>
        </div>
      </div>
    `;
    main.parentNode.insertBefore(shell, main);
    shell.appendChild(rail);
    shell.appendChild(main);

    // Move project selector cleanly into the DES-9af39c left rail workspace switcher slot + add "+ New Project" drawer trigger!
    const projSel = document.getElementById('project-select');
    const wsSlot = document.getElementById('v2-rail-ws-slot');
    if (projSel && wsSlot) {
      wsSlot.appendChild(projSel);
      const addProjBtn = document.createElement('button');
      addProjBtn.type = 'button';
      addProjBtn.id = 'v2-new-project-btn';
      addProjBtn.className = 'btn-secondary';
      addProjBtn.style.cssText = 'width:100%;margin-top:6px;padding:6px 10px;font-size:12px;justify-content:center';
      addProjBtn.textContent = '+ New Project';
      addProjBtn.onclick = () => openDrawer({
        title: 'Create Project Workspace',
        subtitle: 'Each project scopes its own Consulting Cases, Call Memos, PRDs, and Engineering Waves.',
        submitLabel: 'Create Project',
        bodyHtml: `
          <label class="v2-field">Project Name<input name="name" required class="v2-input" placeholder="e.g. Dashboard Go Live Sprint" /></label>
          <label class="v2-field">Short ID (slug)<input name="id" class="v2-input" placeholder="e.g. dashboard-go-live (auto-generated if blank)" /></label>
        `,
        onSubmit: async (fd) => {
          const name = String(fd.name || '').trim();
          const slug = String(fd.id || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'proj');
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
          return `Created workspace "${name}" — scoped cleanly!`;
        },
      });
      wsSlot.appendChild(addProjBtn);
      projSel.addEventListener('change', () => {
        const activeSec = document.querySelector('main.stage > section.view.active');
        if (activeSec?.id === 'view-home') renderHomeView();
        else if (activeSec?.id === 'view-live') {
          if (document.getElementById('consultancy-body')) window.renderConsultancyHub?.();
          else window.renderLiveRoom?.();
        }
      });
    }

    rail.querySelectorAll('.v2-nav-btn').forEach((btn) => {
      btn.onclick = () => switchView(btn.dataset.view);
    });
    document.querySelectorAll('.mobile-nav .m-tab').forEach((btn) => {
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
    } else {
      switchView('home');
    }

    // Read-Only Viewer Mode (when WRKL_STUDIO_READ_ONLY=1): keeps all code intact while making Dashboard a clean viewer
    fetch('/api/departments/status').then((r) => r.json()).then((st) => {
      if (!st?.readOnlyViewer) return;
      document.body.classList.add('wrkl-readonly');
      window.WRKL_READ_ONLY = true;
      const topRight = document.querySelector('.top-actions, .topbar-right, header.topbar');
      if (topRight && !document.getElementById('wrkl-ro-badge')) {
        const pill = document.createElement('span');
        pill.id = 'wrkl-ro-badge';
        pill.className = 'v2-status-pill is-good';
        pill.style.cssText = 'font-size:11.5px;margin-right:8px';
        pill.innerHTML = '<i class="v2-dot"></i>Read-Only Viewer · Drive via MCP';
        topRight.prepend(pill);
      }
      // If currently on the Live view, jump directly to readable Consulting Cases (PDFs, Memos, Decks)
      if ((location.hash || '').replace(/^#/, '') === 'live' && typeof window.renderConsultancyHub === 'function') {
        window.renderConsultancyHub('cases');
      }
    }).catch(() => {});
  }

  window.wrklSwitchView = switchView;
  window.wrklOpenDrawer = openActionDrawer;
  window.renderBrainView = renderBrainView;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountConsoleV2Shell);
  else mountConsoleV2Shell();
})();
