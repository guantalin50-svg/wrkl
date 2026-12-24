/* MBB Consulting Firm UI — 7-Persona Advisory Pod, Per-Consultant Model Picker & Interactive Deck Viewer
 * Mounted cleanly inside #view-live ("Consult") alongside Live Advisory Calls so the 5-item sidebar stays calm.
 */
(() => {
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const SVG_BACK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="margin-right:5px;vertical-align:-2px"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>';

  let pollTimer = null;
  let activeSubTab = 'cases'; // 'cases' | 'models'
  let expandedCaseId = null;
  let activeCasePane = 'memo'; // 'memo' | 'deck' | 'bake' | 'workstreams' | 'evidence'

  function stopPolling() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }

  function renderConsultTopBar(mode = 'cases') {
    return `
      <div class="v2-view-bar">
        <button class="btn-secondary v2-back-home" type="button">${SVG_BACK}Back to Home</button>
        <div class="v2-seg" role="tablist" aria-label="Consult workspace">
          <button class="v2-seg-btn ${mode === 'call' ? 'active' : ''}" data-consult-tab="call" type="button">Live Advisory Call</button>
          <button class="v2-seg-btn ${mode === 'cases' ? 'active' : ''}" data-consult-tab="cases" type="button">Consulting Firm (MBB Case)</button>
          <button class="v2-seg-btn ${mode === 'models' ? 'active' : ''}" data-consult-tab="models" type="button">Firm Roster &amp; Models</button>
        </div>
        <span class="v2-pill-live" style="margin-left:auto">Private Sandbox · Team Untouched</span>
      </div>
    `;
  }

  function bindConsultTopBar(root) {
    root.querySelector('.v2-back-home')?.addEventListener('click', () => {
      stopPolling();
      window.wrklSwitchView?.('home');
    });
    root.querySelectorAll('[data-consult-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopPolling();
        const t = btn.dataset.consultTab;
        if (t === 'call') window.renderLiveRoom?.();
        else renderConsultancyHub(t);
      });
    });
  }

  async function renderConsultancyHub(tab = activeSubTab) {
    activeSubTab = tab === 'models' ? 'models' : 'cases';
    const root = document.getElementById('live-root') || document.getElementById('view-live');
    if (!root) return;
    stopPolling();

    // Instant 0ms shell paint
    root.innerHTML = `
      ${renderConsultTopBar(activeSubTab)}
      <div id="consultancy-body" class="panel" style="padding:20px"><div class="muted" style="font-size:13px">Loading your 7-persona MBB Advisory Practice...</div></div>
    `;
    bindConsultTopBar(root);

    const [roster, engData] = await Promise.all([
      fetch('/api/consultancy/roster').then((r) => r.json()).catch(() => ({ personas: [], catalog: [], presets: [] })),
      fetch('/api/consultancy/engagements').then((r) => r.json()).catch(() => ({ engagements: [] })),
    ]);

    const body = document.getElementById('consultancy-body');
    if (!body) return;

    if (activeSubTab === 'models') {
      renderModelMatrix(body, roster);
    } else {
      renderCasesWorkspace(body, roster, engData.engagements || []);
    }
  }

  function renderModelMatrix(container, roster) {
    const personas = roster.personas || [];
    const catalog = roster.catalog || [];
    const presets = roster.presets || [];
    const providers = roster.providers || {};

    const azReady = providers['azure-foundry']?.configured;
    const gmReady = providers['google-gemini']?.configured;

    container.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:16px">
        <div>
          <span class="eyebrow">PER-CONSULTANT MODEL &amp; PROVIDER MATRIX · AZURE FOUNDRY + GOOGLE GEMINI</span>
          <h2 style="margin:4px 0 6px;font-size:20px">Assign Models to Your 7-Persona Consulting Firm</h2>
          <p class="muted" style="margin:0;font-size:13px">Pick any Azure AI Foundry or Google Gemini model per consultant seat. Tip: give Red-Team Critic a different model family than Managing Partner to eliminate single-model blind spots.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <span class="v2-nav-pill" style="${azReady ? 'background:var(--v2-good-bg);color:var(--v2-good);border-color:transparent' : ''}">Azure Foundry ${azReady ? 'Connected' : 'Unset'}</span>
          <span class="v2-nav-pill" style="${gmReady ? 'background:var(--v2-good-bg);color:var(--v2-good);border-color:transparent' : ''}">Google Gemini ${gmReady ? 'Connected' : 'Unset'}</span>
        </div>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:16px;padding:12px;border-radius:10px;background:var(--v2-sunken);border:1px solid var(--v2-line)">
        <span style="font-size:12px;font-weight:600;color:var(--v2-ink)">1-Click Presets:</span>
        ${presets.map((pr) => `<button class="btn-secondary preset-btn ${roster.preset === pr.id ? 'is-selected' : ''}" data-preset="${esc(pr.id)}" type="button" style="font-size:12px;padding:6px 12px;${roster.preset === pr.id ? 'border-color:var(--v2-accent);color:var(--v2-accent-ink);background:var(--v2-surface)' : ''}">${esc(pr.label)}</button>`).join('')}
        <span id="model-save-status" class="muted" style="font-size:12px;margin-left:auto"></span>
      </div>

      <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:16px">
        ${personas.map((p) => {
          const curProv = p.assignment?.provider || p.defaultProvider;
          const curMod = p.assignment?.model || p.defaultModel;
          const enabled = p.required || p.assignment?.enabled !== false;
          return `
            <div class="v2-persona-row" data-pid="${esc(p.id)}" style="display:grid;grid-template-columns:28px 1.4fr 180px 1.2fr;gap:12px;align-items:center;padding:12px 14px;border:1px solid var(--v2-line);border-radius:11px;background:var(--v2-surface)">
              <input type="checkbox" class="p-enabled" ${enabled ? 'checked' : ''} ${p.required ? 'disabled' : ''} title="${p.required ? 'Managing Partner leads every case' : 'Include in engagements by default'}" />
              <div style="min-width:0">
                <div style="display:flex;align-items:center;gap:8px">
                  <span style="width:9px;height:9px;border-radius:50%;background:${p.accent};flex-shrink:0"></span>
                  <strong style="font-size:13.5px">${esc(p.name)}</strong>
                  <span class="muted" style="font-size:11.5px">· ${esc(p.mbbRole)}</span>
                </div>
                <div class="muted" style="font-size:12px;margin-top:3px">${esc(p.focus)}</div>
              </div>
              <select class="v2-select p-provider" aria-label="Provider for ${esc(p.name)}">
                <option value="azure-foundry" ${curProv === 'azure-foundry' ? 'selected' : ''}>Azure AI Foundry</option>
                <option value="google-gemini" ${curProv === 'google-gemini' ? 'selected' : ''}>Google Gemini / Vertex</option>
              </select>
              <select class="v2-select p-model" aria-label="Model for ${esc(p.name)}">
                ${catalog.filter((m) => m.provider === curProv).map((m) => `<option value="${esc(m.model)}" ${m.model === curMod ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}
              </select>
            </div>
          `;
        }).join('')}
      </div>

      <div style="display:flex;justify-content:flex-end;gap:10px">
        <button class="btn-primary" id="save-models-btn" type="button" style="padding:10px 18px">Save Model Assignments</button>
      </div>
    `;

    // Sync model dropdown options whenever provider changes
    container.querySelectorAll('.v2-persona-row').forEach((row) => {
      const provSel = row.querySelector('.p-provider');
      const modSel = row.querySelector('.p-model');
      provSel.onchange = () => {
        const list = catalog.filter((m) => m.provider === provSel.value);
        modSel.innerHTML = list.map((m) => `<option value="${esc(m.model)}">${esc(m.label)}</option>`).join('');
      };
    });

    const statusEl = document.getElementById('model-save-status');
    container.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.onclick = async () => {
        statusEl.textContent = 'Applying preset...';
        const r = await fetch('/api/consultancy/models', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ preset: btn.dataset.preset }),
        }).then((x) => x.json());
        if (r.ok && r.roster) renderModelMatrix(container, r.roster);
      };
    });

    document.getElementById('save-models-btn').onclick = async () => {
      const assignments = {};
      container.querySelectorAll('.v2-persona-row').forEach((row) => {
        assignments[row.dataset.pid] = {
          enabled: row.querySelector('.p-enabled').checked,
          provider: row.querySelector('.p-provider').value,
          model: row.querySelector('.p-model').value,
        };
      });
      statusEl.textContent = 'Saving...';
      const r = await fetch('/api/consultancy/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preset: 'custom', assignments }),
      }).then((x) => x.json());
      statusEl.textContent = r.ok ? 'Saved & active for all new consulting engagements' : (r.error || 'Error');
    };
  }

  function renderCasesWorkspace(container, roster, engagements) {
    const personas = roster.personas || [];
    if (!expandedCaseId && engagements.length) expandedCaseId = engagements[0].id;
    const selectedCase = engagements.find((e) => e.id === expandedCaseId) || engagements[0] || null;
    const hasRunning = engagements.some((e) => e.status === 'running');

    container.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:14px">
        <div>
          <span class="eyebrow">MCKINSEY / BCG / BAIN LIFECYCLE · STRICTLY READ-ONLY SANDBOX</span>
          <h2 style="margin:4px 0 6px;font-size:20px">Launch a Full Consulting Engagement</h2>
          <p class="muted" style="margin:0;font-size:13px">Your 7-persona advisory pod frames the problem (SCQA + MECE), runs live web research &amp; read-only codebase diligence, red-teams itself ("The Bake"), and delivers a Board Memo + Interactive Slide Deck — without waking your dev team.</p>
        </div>
        <button class="btn-secondary" id="goto-model-matrix" type="button" style="font-size:12px;padding:7px 12px">Configure Consultant Models</button>
      </div>

      <form id="case-launch-form" style="padding:16px;border-radius:12px;background:var(--v2-sunken);border:1px solid var(--v2-line);margin-bottom:18px">
        <div style="display:grid;gap:10px;margin-bottom:12px">
          <textarea id="case-problem" class="v2-textarea" rows="2" placeholder="Describe the strategic, product, pricing, or technical challenge (e.g. Audit our Workloom v2 onboarding & pricing tiers against top CRM competitors and recommend the highest-ROI path)"></textarea>
          <input id="case-context" class="v2-input" placeholder="Optional constraints or CEO context (e.g. Keep 80/20 open-source parity, focus on 30-day conversion impact)" />
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
          <span style="font-size:12px;font-weight:600;color:var(--v2-muted)">Pod Members:</span>
          ${personas.map((p) => {
            const on = p.required || p.assignment?.enabled !== false;
            return `
              <label style="display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:999px;border:1px solid var(--v2-line);background:var(--v2-surface);font-size:12px;cursor:pointer">
                <input type="checkbox" class="case-persona-cb" value="${esc(p.id)}" ${on ? 'checked' : ''} ${p.required ? 'disabled' : ''} />
                <span>${esc(p.name)}</span>
                <span class="muted" style="font-size:10.5px">(${esc(p.assignment?.model || p.defaultModel)})</span>
              </label>
            `;
          }).join('')}
        </div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <button class="btn-primary" id="case-launch-btn" type="submit" style="padding:10px 18px;font-size:13.5px">Launch MBB Consulting Engagement →</button>
          <span id="case-launch-msg" class="muted" style="font-size:12px"></span>
        </div>
      </form>

      <div style="display:grid;grid-template-columns:280px minmax(0,1fr);gap:16px" class="v2-case-layout">
        <div>
          <strong style="font-size:12.5px;display:block;margin-bottom:8px;color:var(--v2-muted);text-transform:uppercase;letter-spacing:.05em">Private Cases (${engagements.length})</strong>
          ${engagements.length ? engagements.map((e) => `
            <button class="v2-case-item ${selectedCase?.id === e.id ? 'active' : ''}" data-cid="${esc(e.id)}" type="button" style="width:100%;text-align:left;padding:11px 12px;border-radius:10px;border:1px solid ${selectedCase?.id === e.id ? 'var(--v2-accent)' : 'var(--v2-line)'};background:${selectedCase?.id === e.id ? 'var(--v2-accent-soft)' : 'var(--v2-surface)'};margin-bottom:8px;cursor:pointer">
              <div style="display:flex;justify-content:space-between;gap:6px;margin-bottom:3px">
                <span style="font-size:11px;font-family:monospace;color:var(--v2-accent-ink)">${esc(e.id)}</span>
                <span class="v2-nav-pill" style="${e.status === 'completed' ? 'background:var(--v2-good-bg);color:var(--v2-good);border-color:transparent' : e.status === 'failed' ? 'background:var(--v2-bad-bg);color:var(--v2-bad);border-color:transparent' : ''}">${esc(e.status)}</span>
              </div>
              <div style="font-size:13px;font-weight:600;color:var(--v2-ink);line-height:1.35">${esc(e.title)}</div>
              <div class="muted" style="font-size:11px;margin-top:4px">${(e.workstreams || []).length} workstreams · ${(e.citations || []).length} web citations · ${(e.codeFilesInspected || []).length} code files</div>
            </button>
          `).join('') : '<div class="muted" style="font-size:12.5px;padding:10px">No consulting cases yet. Launch your first MBB case above.</div>'}
        </div>

        <div id="case-detail-pane">
          ${selectedCase ? renderCaseDetailHtml(selectedCase) : '<div class="panel" style="padding:24px;text-align:center" class="muted">Select or launch a consulting engagement to view its SCQA Board Memo, Red-Team Bake, and Interactive Slide Deck.</div>'}
        </div>
      </div>
    `;

    document.getElementById('goto-model-matrix').onclick = () => renderConsultancyHub('models');
    document.getElementById('case-launch-form').onsubmit = async (ev) => {
      ev.preventDefault();
      const problem = document.getElementById('case-problem').value.trim();
      const contextHint = document.getElementById('case-context').value.trim();
      const msg = document.getElementById('case-launch-msg');
      if (!problem) { msg.textContent = 'Enter a problem statement first.'; return; }
      const selectedPersonas = [...container.querySelectorAll('.case-persona-cb:checked')].map((el) => el.value);
      const btn = document.getElementById('case-launch-btn');
      btn.disabled = true; btn.textContent = 'Launching 5-Stage MBB Engagement...';
      try {
        const res = await fetch('/api/consultancy/engagements', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ problem, contextHint, selectedPersonas }),
        }).then((r) => r.json());
        if (!res.ok) throw new Error(res.error || 'Launch failed');
        expandedCaseId = res.engagement.id;
        renderConsultancyHub('cases');
      } catch (e) {
        btn.disabled = false; btn.textContent = 'Launch MBB Consulting Engagement →';
        msg.textContent = e.message;
      }
    };

    container.querySelectorAll('.v2-case-item').forEach((btn) => {
      btn.onclick = () => {
        expandedCaseId = btn.dataset.cid;
        renderConsultancyHub('cases');
      };
    });

    if (selectedCase) bindCaseDetailHandlers(container, selectedCase);

    if (hasRunning) {
      pollTimer = setInterval(async () => {
        if (!document.getElementById('case-detail-pane')) { stopPolling(); return; }
        const fresh = await fetch('/api/consultancy/engagements').then((r) => r.json()).catch(() => null);
        if (fresh?.engagements) renderCasesWorkspace(container, roster, fresh.engagements);
      }, 3500);
    }
  }

  function renderCaseDetailHtml(c) {
    const stages = c.stages || [];
    return `
      <div style="border:1px solid var(--v2-line);border-radius:12px;padding:18px;background:var(--v2-surface)">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;margin-bottom:12px">
          <div>
            <span class="eyebrow">${esc(c.id)} · ${c.promotedTo ? `PROMOTED TO ${esc(c.promotedTo.target)}` : 'PRIVATE SANDBOX CASE (TEAM NOT NOTIFIED)'}</span>
            <h3 style="margin:3px 0 4px;font-size:17px">${esc(c.title)}</h3>
            <div class="muted" style="font-size:12px">Status: <strong>${esc(c.status)}</strong> · ${(c.citations || []).length} live web citations · ${(c.codeFilesInspected || []).length} real repo files audited</div>
          </div>
          ${c.deckUrl ? `<a href="${esc(c.deckUrl)}" target="_blank" class="btn-primary" style="text-decoration:none;font-size:12px;padding:7px 12px">Open Full-Screen Slide Deck ↗</a>` : ''}
        </div>

        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px">
          ${stages.map((st) => `
            <div style="padding:6px 10px;border-radius:8px;font-size:11.5px;border:1px solid var(--v2-line);background:${st.status === 'done' ? 'var(--v2-good-bg)' : st.status === 'running' ? 'var(--v2-accent-soft)' : 'var(--v2-sunken)'};color:${st.status === 'done' ? 'var(--v2-good)' : st.status === 'running' ? 'var(--v2-accent-ink)' : 'var(--v2-muted)'}">
              <strong>${esc(st.label)}</strong>${st.modelUsed ? ` · <span style="opacity:.8">${esc(st.modelUsed)}</span>` : ''}
            </div>
          `).join('')}
        </div>

        ${c.error ? `<div style="padding:10px 12px;border-radius:8px;background:var(--v2-bad-bg);color:var(--v2-bad);font-size:12.5px;margin-bottom:12px">${esc(c.error)}</div>` : ''}

        <div class="v2-seg" style="margin-bottom:12px">
          <button class="v2-seg-btn case-pane-btn ${activeCasePane === 'memo' ? 'active' : ''}" data-pane="memo" type="button">Board Memo</button>
          <button class="v2-seg-btn case-pane-btn ${activeCasePane === 'deck' ? 'active' : ''}" data-pane="deck" type="button">Interactive Deck (${(c.slides || []).length})</button>
          <button class="v2-seg-btn case-pane-btn ${activeCasePane === 'bake' ? 'active' : ''}" data-pane="bake" type="button">Red-Team "Bake"</button>
          <button class="v2-seg-btn case-pane-btn ${activeCasePane === 'workstreams' ? 'active' : ''}" data-pane="workstreams" type="button">Workstreams (${(c.workstreams || []).length})</button>
          <button class="v2-seg-btn case-pane-btn ${activeCasePane === 'evidence' ? 'active' : ''}" data-pane="evidence" type="button">Citations &amp; Files</button>
        </div>

        <div id="case-pane-content" style="margin-bottom:14px">
          ${renderCasePaneBody(c)}
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding-top:12px;border-top:1px solid var(--v2-line)">
          <button class="btn-secondary" id="case-steerco-btn" type="button" style="font-size:12px;padding:7px 12px">Discuss on SteerCo Call (CPO + CTO)</button>
          <button class="btn-primary case-promote-btn" data-target="cpo_full_flow" type="button" style="font-size:12px;padding:7px 12px">Promote to CPO Full Flow →</button>
          <button class="btn-secondary case-promote-btn" data-target="fast_track_story" type="button" style="font-size:12px;padding:7px 12px">Send to Fast-Track Build →</button>
          <button class="btn-secondary case-promote-btn" data-target="lock_decision" type="button" style="font-size:12px;padding:7px 12px">Lock as Decision</button>
          <button class="btn-secondary" id="case-del-btn" type="button" style="font-size:12px;padding:7px 10px;margin-left:auto;color:var(--v2-bad)">Discard Case</button>
        </div>
      </div>
    `;
  }

  function renderCasePaneBody(c) {
    if (activeCasePane === 'deck') {
      if (!c.deckUrl) return '<div class="muted" style="padding:18px;font-size:13px">Interactive Slide Deck is being generated in Stage 5...</div>';
      return `<iframe src="${esc(c.deckUrl)}" style="width:100%;height:540px;border:1px solid var(--v2-line);border-radius:10px;background:#fff"></iframe>`;
    }
    if (activeCasePane === 'bake') {
      if (!c.redTeamCritique) return '<div class="muted" style="padding:14px;font-size:13px">Waiting for Stage 3 Red-Team "Bake" critique...</div>';
      return `<div class="muted" style="font-size:11.5px;margin-bottom:6px">Model: ${esc(c.redTeamCritique.modelUsed)}</div><pre style="white-space:pre-wrap;font-size:12.5px;line-height:1.55;padding:14px;border-radius:10px;background:var(--v2-sunken);border:1px solid var(--v2-line);max-height:460px;overflow:auto">${esc(c.redTeamCritique.content)}</pre>`;
    }
    if (activeCasePane === 'workstreams') {
      const ws = c.workstreams || [];
      if (!ws.length) return '<div class="muted" style="padding:14px;font-size:13px">Specialist workstreams are running in parallel...</div>';
      return ws.map((w) => `
        <details open style="border:1px solid var(--v2-line);border-radius:10px;padding:12px;margin-bottom:10px;background:var(--v2-sunken)">
          <summary style="cursor:pointer;font-weight:650;font-size:13px">${esc(w.name)} <span class="muted" style="font-weight:400;font-size:11.5px">· ${esc(w.modelUsed)}</span></summary>
          <pre style="white-space:pre-wrap;font-size:12px;line-height:1.5;margin-top:8px;max-height:280px;overflow:auto">${esc(w.content)}</pre>
        </details>
      `).join('');
    }
    if (activeCasePane === 'evidence') {
      const cites = c.citations || [];
      const files = c.codeFilesInspected || [];
      return `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px" class="v2-grid-2">
          <div>
            <strong style="font-size:12.5px;display:block;margin-bottom:6px">Live Web Citations (${cites.length})</strong>
            ${cites.map((ci) => `<div style="padding:8px 10px;border:1px solid var(--v2-line);border-radius:8px;margin-bottom:6px;font-size:12px"><a href="${esc(ci.url)}" target="_blank" style="color:var(--v2-accent-ink);font-weight:600">${esc(ci.title || ci.url)}</a><div class="muted" style="font-size:11px;margin-top:2px">${esc(ci.snippet || '')}</div></div>`).join('') || '<div class="muted" style="font-size:12px">No web citations captured.</div>'}
          </div>
          <div>
            <strong style="font-size:12.5px;display:block;margin-bottom:6px">Real Repo Files Inspected Read-Only (${files.length})</strong>
            ${files.map((f) => `<div style="padding:6px 10px;border:1px solid var(--v2-line);border-radius:8px;margin-bottom:5px;font-family:monospace;font-size:11.5px">${esc(f)}</div>`).join('') || '<div class="muted" style="font-size:12px">No matching codebase files scanned.</div>'}
          </div>
        </div>
      `;
    }
    // Default: Board Memo
    if (!c.boardMemoMarkdown) {
      return '<div class="muted" style="padding:18px;font-size:13px">Managing Partner is synthesizing the Answer-First Board Memo — this updates automatically as each stage completes...</div>';
    }
    return `<div class="muted" style="font-size:11.5px;margin-bottom:6px">Synthesized by Managing Partner · ${esc(c.boardMemoModel || '')}</div><pre style="white-space:pre-wrap;font-size:12.5px;line-height:1.58;padding:16px;border-radius:10px;background:var(--v2-sunken);border:1px solid var(--v2-line);max-height:500px;overflow:auto">${esc(c.boardMemoMarkdown)}</pre>`;
  }

  function bindCaseDetailHandlers(container, c) {
    container.querySelectorAll('.case-pane-btn').forEach((b) => {
      b.onclick = () => {
        activeCasePane = b.dataset.pane;
        const pane = document.getElementById('case-detail-pane');
        if (pane) {
          pane.innerHTML = renderCaseDetailHtml(c);
          bindCaseDetailHandlers(container, c);
        }
      };
    });
    const steerBtn = document.getElementById('case-steerco-btn');
    if (steerBtn) {
      steerBtn.onclick = () => window.startConsultantCall?.({ mode: 'consult', format: 'roundtable', goal: `SteerCo Review of Case ${c.id}: ${c.title}` });
    }
    container.querySelectorAll('.case-promote-btn').forEach((btn) => {
      btn.onclick = async () => {
        btn.disabled = true; btn.textContent = 'Promoting...';
        const r = await fetch(`/api/consultancy/engagements/${encodeURIComponent(c.id)}/promote`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ target: btn.dataset.target }),
        }).then((x) => x.json());
        if (r.ok && btn.dataset.target === 'cpo_full_flow') window.wrklSwitchView?.('departments');
        else renderConsultancyHub('cases');
      };
    });
    const delBtn = document.getElementById('case-del-btn');
    if (delBtn) {
      delBtn.onclick = async () => {
        await fetch(`/api/consultancy/engagements/${encodeURIComponent(c.id)}`, { method: 'DELETE' });
        expandedCaseId = null;
        renderConsultancyHub('cases');
      };
    }
  }

  window.renderConsultancyHub = renderConsultancyHub;
  window.openConsultancyCases = () => {
    window.wrklSwitchView?.('live');
    setTimeout(() => renderConsultancyHub('cases'), 20);
  };
  window.openConsultancyModels = () => {
    window.wrklSwitchView?.('live');
    setTimeout(() => renderConsultancyHub('models'), 20);
  };
})();
