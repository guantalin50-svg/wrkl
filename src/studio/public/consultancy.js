/* Reports & Audits UI — Direction A · Linear Precision
 * - Plain, professional terminology (Lead Synthesis, Market Research, Product & UX Review, Codebase Audit, Economics & Pricing, Critical Review, Slide Deck)
 * - Rich Publication-Grade Markdown-to-HTML Renderer (`window.renderExecutiveDoc`)
 * - Centered Slide Deck Modal, Printable Board PDF, Clean Follow-Up Q&A, Single-Flight Poller
 * - Full Read-Only Viewer Mode compatibility (`WRKL_STUDIO_READ_ONLY=1`)
 */
(() => {
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // Map internal persona IDs & legacy role labels to calm, timeless functional names
  const ROLE_DISPLAY = {
    managing_partner: { name: 'Lead Synthesis', role: 'Executive Summary & Framing' },
    strategy_associate: { name: 'Market Research', role: 'Competitor & Industry Analysis' },
    consultant_cpo: { name: 'Product & UX Review', role: 'Customer Experience & Scope' },
    consultant_cto: { name: 'Codebase Audit', role: 'Architecture & Technical Feasibility' },
    economics_analyst: { name: 'Economics & Pricing', role: 'Unit Economics & ROI Modeling' },
    red_team_critic: { name: 'Critical Review', role: 'Risk Audit & Counter-Arguments' },
    deck_architect: { name: 'Slide Deck', role: 'Presentation Layout & Storyboard' },
  };

  function displayRoleName(idOrName) {
    if (ROLE_DISPLAY[idOrName]) return ROLE_DISPLAY[idOrName].name;
    const raw = String(idOrName || '');
    const mapByName = {
      'Managing Partner': 'Lead Synthesis',
      'Strategy & Market Associate': 'Market Research',
      'Consultant CPO': 'Product & UX Review',
      'Consultant CTO': 'Codebase Audit',
      'Growth & Economics Analyst': 'Economics & Pricing',
      'Economics Analyst': 'Economics & Pricing',
      'Red-Team Critic': 'Critical Review',
      "Red-Team Devil's Advocate": 'Critical Review',
      'Deck & Storyboard Architect': 'Slide Deck',
    };
    return mapByName[raw] || raw;
  }

  function displayRoleSubtitle(p) {
    if (ROLE_DISPLAY[p.id]) return ROLE_DISPLAY[p.id].role;
    return p.mbbRole || p.focus || '';
  }

  function cleanStageLabel(label) {
    return String(label || '')
      .replace(/Partner Framing/i, 'Problem Framing')
      .replace(/["“]The Bake["”]\s*\(Red-Team Critique\)/i, 'Critical Review')
      .replace(/Red-Team\s*["“]?Bake["”]?/i, 'Critical Review')
      .replace(/Partner Synthesis/i, 'Lead Synthesis')
      .replace(/Interactive Consulting Slide Deck/i, 'Slide Deck')
      .replace(/MBB\s*/gi, '')
      .replace(/Board Memo/i, 'Executive Summary');
  }

  let pollTimer = null;
  let pollGeneration = 0;
  let lastCasesFingerprint = '';
  let activeSubTab = 'cases'; // 'cases' | 'models'
  let expandedCaseId = null;
  let activeCasePane = 'memo'; // 'memo' | 'deck' | 'bake' | 'workstreams' | 'evidence' | 'qa'
  let cachedGlobalReports = 0;

  function stopPolling() {
    pollGeneration += 1;
    if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
  }

  function computeCasesFingerprint(engagements = []) {
    return (engagements || []).map((e) => [
      e.id,
      e.status,
      e.version || 1,
      e.updatedAt || '',
      e.deckUrl || '',
      (e.stages || []).map((s) => `${s.id}:${s.status}`).join(','),
      (e.workstreams || []).length,
      (e.citations || []).length,
      (e.followUps || []).length,
      e.promotedTo?.target || '',
    ].join('|')).join('||');
  }

  function renderInline(raw) {
    let s = esc(raw);
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" class="v2-doc-link">$1</a>');
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer" class="v2-doc-link">$2</a>');
    s = s.replace(/`([^`]+)`/g, '<code class="v2-doc-code">$1</code>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
    return s;
  }

  function renderExecutiveDoc(md) {
    const src = String(md || '').replace(/\r\n/g, '\n').trim();
    if (!src) return '<p class="muted">Report content is empty.</p>';
    const lines = src.split('\n');
    const html = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();
      if (!trimmed) { i++; continue; }

      if (trimmed.startsWith('```')) {
        const codeLines = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith('```')) { codeLines.push(lines[i]); i++; }
        i++;
        html.push(`<pre class="v2-doc-pre">${esc(codeLines.join('\n'))}</pre>`);
        continue;
      }

      if (/^([-*_]){3,}$/.test(trimmed)) { html.push('<hr class="v2-doc-hr" />'); i++; continue; }

      const hm = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (hm) {
        const lvl = hm[1].length;
        html.push(`<h${lvl} class="v2-doc-h${lvl}">${renderInline(hm[2])}</h${lvl}>`);
        i++;
        continue;
      }

      if (trimmed.includes('|') && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(lines[i + 1])) {
        const splitRow = (r) => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
        const headers = splitRow(trimmed);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
          rows.push(splitRow(lines[i]));
          i++;
        }
        html.push(`
          <div class="v2-doc-table-wrap">
            <table class="v2-doc-table">
              <thead><tr>${headers.map((h) => `<th>${renderInline(h)}</th>`).join('')}</tr></thead>
              <tbody>${rows.map((r) => `<tr>${headers.map((_, ci) => `<td>${renderInline(r[ci] || '')}</td>`).join('')}</tr>`).join('')}</tbody>
            </table>
          </div>
        `);
        continue;
      }

      if (trimmed.startsWith('>')) {
        const qLines = [];
        while (i < lines.length && lines[i].trim().startsWith('>')) { qLines.push(lines[i].trim().replace(/^>\s?/, '')); i++; }
        html.push(`<blockquote class="v2-doc-quote">${qLines.map((q) => renderInline(q)).join('<br/>')}</blockquote>`);
        continue;
      }

      if (/^[-*•]\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) { items.push(lines[i].trim().replace(/^[-*•]\s+/, '')); i++; }
        html.push(`<ul class="v2-doc-ul">${items.map((it) => `<li>${renderInline(it)}</li>`).join('')}</ul>`);
        continue;
      }

      if (/^\d+\.\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) { items.push(lines[i].trim().replace(/^\d+\.\s+/, '')); i++; }
        html.push(`<ol class="v2-doc-ol">${items.map((it) => `<li>${renderInline(it)}</li>`).join('')}</ol>`);
        continue;
      }

      const pLines = [trimmed];
      i++;
      while (
        i < lines.length
        && lines[i].trim() !== ''
        && !/^(#{1,4}\s|[-*•]\s|\d+\.\s|>|```|[-*_]{3,}$)/.test(lines[i].trim())
        && !(lines[i].includes('|') && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1]))
      ) {
        pLines.push(lines[i].trim());
        i++;
      }
      html.push(`<p class="v2-doc-p">${renderInline(pLines.join(' '))}</p>`);
    }
    return `<div class="v2-exec-doc">${html.join('\n')}</div>`;
  }

  function renderConsultTopBar(mode = 'cases') {
    return `
      <div class="v2-page-head">
        <div>
          <div class="eyebrow">Reports &amp; Audits · Isolated Drafts</div>
          <h1>${mode === 'models' ? 'Model Routing Matrix' : 'Reports & Audits'}</h1>
          <p class="v2-lead">Deep codebase diligence, market research, critical review, printable PDFs, and interactive slide decks — isolated until explicitly approved.</p>
        </div>
        <div class="v2-head-actions">
          <span class="v2-status-pill is-good"><i class="v2-dot"></i>Drafts Isolated</span>
        </div>
      </div>
      <div class="v2-tabs" role="tablist" aria-label="Reports workspace">
        <button class="v2-tab ${mode === 'cases' ? 'selected' : ''}" data-consult-tab="cases" type="button">Reports &amp; Audits</button>
        <button class="v2-tab ${mode === 'models' ? 'selected' : ''}" data-consult-tab="models" type="button">Model Routing</button>
        <button class="v2-tab ${mode === 'call' ? 'selected' : ''}" data-consult-tab="call" type="button">Live Sessions</button>
      </div>
    `;
  }

  function bindConsultTopBar(root) {
    root.querySelectorAll('[data-consult-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopPolling();
        const t = btn.dataset.consultTab;
        if (t === 'call') window.renderLiveRoom?.();
        else renderConsultancyHub(t);
      });
    });
  }

  function activeProjectId() {
    const sel = document.getElementById('project-select');
    const v = sel?.value || 'all';
    return v === 'all' ? null : v;
  }

  async function renderConsultancyHub(tab = activeSubTab) {
    activeSubTab = tab === 'models' ? 'models' : 'cases';
    const root = document.getElementById('live-root') || document.getElementById('view-live');
    if (!root) return;
    stopPolling();

    root.innerHTML = `
      ${renderConsultTopBar(activeSubTab)}
      <div id="consultancy-body"><div class="panel" style="padding:20px"><div class="muted">Loading reports…</div></div></div>
    `;
    bindConsultTopBar(root);

    const pid = activeProjectId();
    const pq = pid ? `?projectId=${encodeURIComponent(pid)}&includeGlobal=1` : '?includeGlobal=1';
    const [roster, engData] = await Promise.all([
      fetch('/api/consultancy/roster').then((r) => r.json()).catch(() => ({ personas: [], catalog: [], presets: [] })),
      fetch(`/api/consultancy/engagements${pq}`).then((r) => r.json()).catch(() => ({ engagements: [] })),
    ]);

    const body = document.getElementById('consultancy-body');
    if (!body) return;
    const engs = engData.engagements || [];
    const rBadge = document.getElementById('nav-badge-reports');
    if (rBadge) rBadge.textContent = String(engs.length);
    if (!pid) cachedGlobalReports = engs.length;
    let globalReportCount = pid ? cachedGlobalReports : engs.length;
    if (pid && engs.length === 0 && globalReportCount === 0) {
      const allEng = await fetch('/api/consultancy/engagements').then((r) => r.json()).catch(() => ({ engagements: [] }));
      globalReportCount = (allEng.engagements || []).length;
      cachedGlobalReports = globalReportCount;
    }

    if (activeSubTab === 'models') {
      renderModelMatrix(body, roster);
    } else {
      renderCasesWorkspace(body, roster, engs, globalReportCount);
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
      <div class="v2-section-card">
        <div class="v2-section-card-head">
          <div>
            <h2>Analysis Stage Model Routing</h2>
            <p>Flagship: GPT-6.3 Astra / Gemini 4 Neon · Standard: GPT-6.2 Sol / Gemini 4 Helium · Fast &amp; Code: Kimi K3.1 Pro / DeepSeek V4.1 Flash</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <span class="v2-status-pill ${azReady ? 'is-good' : 'is-warn'}"><i class="v2-dot"></i>Azure Foundry ${azReady ? 'Connected' : 'Unset'}</span>
            <span class="v2-status-pill ${gmReady ? 'is-good' : 'is-warn'}"><i class="v2-dot"></i>Google Gemini ${gmReady ? 'Connected' : 'Unset'}</span>
          </div>
        </div>

        <div style="padding:12px 18px;border-bottom:1px solid var(--v2-line);background:var(--v2-sunken);display:flex;gap:8px;flex-wrap:wrap;align-items:center" class="v2-write-only">
          <span style="font-size:12px;font-weight:600;color:var(--v2-ink)">Presets:</span>
          ${presets.map((pr) => `<button class="btn-secondary preset-btn" data-preset="${esc(pr.id)}" type="button" style="font-size:12px;padding:5px 11px;${roster.preset === pr.id ? 'border-color:var(--v2-accent) !important;color:var(--v2-accent-ink) !important;background:var(--v2-soft) !important' : ''}">${esc(pr.label)}</button>`).join('')}
          <span id="model-save-status" class="muted" style="font-size:12px;margin-left:auto"></span>
        </div>

        <table class="v2-clean-table">
          <thead>
            <tr>
              <th style="width:44px">On</th>
              <th>Analysis Stage</th>
              <th style="width:200px">Provider</th>
              <th style="width:280px">Assigned Model</th>
            </tr>
          </thead>
          <tbody>
            ${personas.map((p) => {
              const curProv = p.assignment?.provider || p.defaultProvider;
              const curMod = p.assignment?.model || p.defaultModel;
              const enabled = p.required || p.assignment?.enabled !== false;
              return `
                <tr class="v2-persona-row" data-pid="${esc(p.id)}">
                  <td><input type="checkbox" class="p-enabled" ${enabled ? 'checked' : ''} ${p.required ? 'disabled' : ''} /></td>
                  <td>
                    <div style="display:flex;align-items:center;gap:8px">
                      <span style="width:8px;height:8px;border-radius:50%;background:${p.accent};flex-shrink:0"></span>
                      <strong>${esc(displayRoleName(p.id))}</strong>
                      <span class="muted" style="font-size:12px">· ${esc(displayRoleSubtitle(p))}</span>
                    </div>
                    <div class="muted" style="font-size:12px;margin-top:2px">${esc(p.focus)}</div>
                  </td>
                  <td>
                    <select class="v2-select p-provider" aria-label="Provider for ${esc(displayRoleName(p.id))}">
                      <option value="azure-foundry" ${curProv === 'azure-foundry' ? 'selected' : ''}>Azure AI Foundry</option>
                      <option value="google-gemini" ${curProv === 'google-gemini' ? 'selected' : ''}>Google Gemini</option>
                    </select>
                  </td>
                  <td>
                    <select class="v2-select p-model" aria-label="Model for ${esc(displayRoleName(p.id))}">
                      ${catalog.filter((m) => m.provider === curProv).map((m) => `<option value="${esc(m.model)}" ${m.model === curMod ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}
                    </select>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>

        <div style="padding:14px 18px;border-top:1px solid var(--v2-line);display:flex;justify-content:flex-end" class="v2-write-only">
          <button class="btn-primary" id="save-models-btn" type="button">Save Routing</button>
        </div>
      </div>
    `;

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
        if (statusEl) statusEl.textContent = 'Applying preset…';
        const r = await fetch('/api/consultancy/models', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ preset: btn.dataset.preset }),
        }).then((x) => x.json());
        if (r.ok && r.roster) renderModelMatrix(container, r.roster);
      };
    });

    document.getElementById('save-models-btn')?.addEventListener('click', async () => {
      const assignments = {};
      container.querySelectorAll('.v2-persona-row').forEach((row) => {
        assignments[row.dataset.pid] = {
          enabled: row.querySelector('.p-enabled').checked,
          provider: row.querySelector('.p-provider').value,
          model: row.querySelector('.p-model').value,
        };
      });
      if (statusEl) statusEl.textContent = 'Saving…';
      const r = await fetch('/api/consultancy/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preset: 'custom', assignments }),
      }).then((x) => x.json());
      if (r.ok) {
        if (statusEl) statusEl.textContent = 'Saved';
        window.wrklUI?.toast('Model routing saved');
      } else if (statusEl) {
        statusEl.textContent = r.error || 'Error';
      }
    });
  }

  function renderCasesListHtml(engagements, selectedCase) {
    return `
      <div class="v2-section-card" style="margin-bottom:0">
        <div class="v2-section-card-head" style="padding:11px 14px">
          <h2>Reports (${engagements.length})</h2>
        </div>
        <div class="v2-list">
          ${engagements.length ? engagements.map((e) => {
            const active = selectedCase?.id === e.id;
            const st = e.promotedTo ? 'Promoted' : e.status === 'approved' ? 'Approved' : e.status;
            const tone = ['completed', 'approved', 'Promoted'].includes(st) ? 'is-good' : st === 'failed' ? 'is-bad' : 'is-warn';
            const isGlobal = e.scope === 'GLOBAL' || !e.projectId || e.projectId === 'default' || e.projectId === 'all';
            return `
              <button class="v2-list-row v2-case-item ${active ? 'active' : ''}" data-cid="${esc(e.id)}" type="button" style="flex-direction:column;align-items:stretch;gap:4px;padding:12px 14px;background:${active ? 'var(--v2-soft)' : 'var(--v2-surface)'};border-left:2px solid ${active ? 'var(--v2-accent)' : 'transparent'}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                  <span class="mono" style="font-size:11px;color:var(--v2-accent-ink)">${esc(e.id)} · v${e.version || 1}</span>
                  <div style="display:flex;align-items:center;gap:5px">
                    <span class="v4-scope-tag ${isGlobal ? 'is-global' : 'is-proj'}">${isGlobal ? 'GLOBAL' : esc(e.projectId)}</span>
                    <span class="v2-status-pill ${tone}"><i class="v2-dot"></i>${esc(st)}</span>
                  </div>
                </div>
                <div style="font-size:13px;font-weight:600;color:var(--v2-ink);line-height:1.38">${esc(e.title)}</div>
                <div class="muted" style="font-size:11.5px">${(e.workstreams || []).length} sections · ${(e.citations || []).length} citations · ${(e.codeFilesInspected || []).length} files</div>
              </button>
            `;
          }).join('') : '<div class="muted" style="font-size:12.5px;padding:16px">No reports yet.</div>'}
        </div>
      </div>
    `;
  }

  function scheduleCasesPoll(container, roster) {
    const myGen = pollGeneration;
    pollTimer = setTimeout(async () => {
      if (myGen !== pollGeneration) return;
      if (!document.getElementById('case-detail-pane')) { stopPolling(); return; }
      const pid = activeProjectId();
      const pq = pid ? `?projectId=${encodeURIComponent(pid)}&includeGlobal=1` : '?includeGlobal=1';
      const fresh = await fetch(`/api/consultancy/engagements${pq}`).then((r) => r.json()).catch(() => null);
      if (myGen !== pollGeneration) return;
      if (fresh?.engagements) {
        const nextFp = computeCasesFingerprint(fresh.engagements);
        const stillRunning = fresh.engagements.some((e) => e.status === 'running');
        if (nextFp !== lastCasesFingerprint) {
          lastCasesFingerprint = nextFp;
          const selected = fresh.engagements.find((e) => e.id === expandedCaseId) || fresh.engagements[0] || null;
          const listEl = document.getElementById('case-list-pane');
          if (listEl) {
            listEl.innerHTML = renderCasesListHtml(fresh.engagements, selected);
            listEl.querySelectorAll('.v2-case-item').forEach((btn) => {
              btn.onclick = () => { expandedCaseId = btn.dataset.cid; renderConsultancyHub('cases'); };
            });
          }
          const detailEl = document.getElementById('case-detail-pane');
          const activeEl = document.activeElement;
          const userTypingInDetail = detailEl && activeEl && detailEl.contains(activeEl) && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA');
          const existingDeck = detailEl?.querySelector('iframe[data-deck-url]');
          const deckUnchanged = activeCasePane === 'deck' && existingDeck && selected?.deckUrl && existingDeck.getAttribute('data-deck-url') === `${selected.deckUrl}#v${selected.version || 1}`;
          if (detailEl && selected && !userTypingInDetail && !deckUnchanged) {
            detailEl.innerHTML = renderCaseDetailHtml(selected, roster.personas || []);
            bindCaseDetailHandlers(container, selected, roster.personas || []);
          }
        }
        if (stillRunning) scheduleCasesPoll(container, roster);
        else pollTimer = null;
      } else {
        scheduleCasesPoll(container, roster);
      }
    }, 4000);
  }

  function renderCasesWorkspace(container, roster, engagements, globalReportCount = engagements.length) {
    stopPolling();
    const personas = roster.personas || [];
    if (!expandedCaseId && engagements.length) expandedCaseId = engagements[0].id;
    const selectedCase = engagements.find((e) => e.id === expandedCaseId) || engagements[0] || null;
    const hasRunning = engagements.some((e) => e.status === 'running');
    lastCasesFingerprint = computeCasesFingerprint(engagements);
    const pid = activeProjectId();
    const projSel = document.getElementById('project-select');
    const projLabel = projSel?.selectedOptions?.[0]?.textContent || pid;

    container.innerHTML = `
      <form id="case-launch-form" class="v2-section-card" style="padding:18px;margin-bottom:18px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;flex-wrap:wrap">
          <div>
            <strong style="font-size:14px">New Report &amp; Deep Audit</strong>
            <span class="muted" style="font-size:12px;margin-left:8px">Problem Framing → Live Web &amp; Codebase Diligence → Critical Review → Summary &amp; Slide Deck</span>
          </div>
          <button class="btn-secondary" id="goto-model-matrix" type="button" style="font-size:12px">Edit Model Routing</button>
        </div>
        <div style="display:grid;gap:9px;margin-bottom:12px">
          <textarea id="case-problem" class="v2-textarea" rows="2" placeholder="What strategic, product, pricing, or architectural question should this audit investigate?"></textarea>
          <div style="display:grid;grid-template-columns:1fr 240px;gap:8px" class="v2-grid-2">
            <input id="case-context" class="v2-input" placeholder="Optional constraints, hypotheses, or focus paths" />
            <select id="case-depth" class="v2-input" aria-label="Codebase Audit Depth">
              <option value="standard">Depth: Standard (28 files + Truth Map)</option>
              <option value="deep">Depth: Deep (48 files + 10 drill reads)</option>
              <option value="exhaustive" selected>Depth: Exhaustive (120–250+ files · 4 Sol investigators)</option>
              <option value="quick">Depth: Quick (16 files)</option>
            </select>
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
          ${personas.map((p) => {
            const on = p.required || p.assignment?.enabled !== false;
            return `
              <label style="display:inline-flex;align-items:center;gap:6px;padding:4px 9px;border-radius:6px;border:1px solid var(--v2-line);background:var(--v2-sunken);font-size:12px;cursor:pointer">
                <input type="checkbox" class="case-persona-cb" value="${esc(p.id)}" ${on ? 'checked' : ''} ${p.required ? 'disabled' : ''} />
                <span style="font-weight:500">${esc(displayRoleName(p.id))}</span>
                <span class="mono muted" style="font-size:10.5px">${esc(p.assignment?.model || p.defaultModel)}</span>
              </label>
            `;
          }).join('')}
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <button class="btn-primary" id="case-launch-btn" type="submit">Run Deep Audit →</button>
          <button class="btn-secondary" id="case-kickoff-call-btn" type="button">Start Live Kickoff Session</button>
          <span id="case-launch-msg" class="muted" style="font-size:12px"></span>
        </div>
      </form>

      <!-- Deep Audits Card Grid (Click any card to inspect full audit in Modal) -->
      ${engagements.length ? `
        <div class="v5-audit-grid" id="case-card-grid">
          ${engagements.map((e) => {
            const st = e.promotedTo ? 'Promoted' : e.status === 'approved' ? 'Approved' : e.status;
            const tone = ['completed', 'approved', 'Promoted'].includes(st) ? 'is-good' : st === 'failed' ? 'is-bad' : 'is-warn';
            const isGlobal = !e.projectId || e.projectId === 'default' || e.projectId === 'all';
            return `
              <div class="v5-art-card v5-audit-card" data-cid="${esc(e.id)}" role="button" tabindex="0">
                <div class="v5-bento-top">
                  <span class="mono muted" style="font-size:11px">${esc(e.id)} · v${e.version || 1}</span>
                  <span class="v2-status-pill ${tone}"><i class="v2-dot"></i>${esc(st)}</span>
                </div>
                <div class="v5-bento-title">${esc(e.title)}</div>
                <div class="v5-bento-pills" style="margin-top:4px">
                  <span class="v5-pill ${isGlobal ? 'is-accent' : ''}">${isGlobal ? 'GLOBAL' : esc(e.projectId)}</span>
                  <span class="v5-pill">${(e.codeFilesInspected || []).length} files audited</span>
                  <span class="v5-pill">${(e.citations || []).length} citations</span>
                </div>
                <div class="v5-art-foot" style="margin-top:auto;padding-top:10px">
                  <button type="button" class="btn-secondary v5-audit-pdf-btn" data-pdf-cid="${esc(e.id)}" style="font-size:11.5px;padding:4px 9px">Docs &amp; PDF ↗</button>
                  <span class="mono" style="font-size:11.5px;color:var(--v2-accent);font-weight:600">Inspect Audit →</span>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      ` : (pid && globalReportCount > 0
        ? `<div class="panel" style="padding:26px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
            <div class="muted">No deep audits scoped to <strong>${esc(projLabel)}</strong> yet — <strong>${globalReportCount}</strong> exist across all projects.</div>
            <button class="btn-primary" id="cases-show-all-projects" type="button">Show All Projects (${globalReportCount})</button>
          </div>`
        : '<div class="panel" style="padding:28px;text-align:center"><p class="muted">No deep audits yet. Start one above or via MCP (<code>wl_consult_start</code>).</p></div>')}
      <div id="case-list-pane" style="display:none"></div>
      <div id="case-detail-pane" style="display:none"></div>
    `;

    // Bind Audit Card Grid -> Open full Audit inside crisp Wide Modal Drawer!
    const openAuditModal = (c) => {
      if (!c) return;
      activeCaseId = c.id;
      if (window.wrklUI?.openDetailDrawer) {
        window.wrklUI.openDetailDrawer({
          eyebrow: `DEEP AUDIT · ${c.id} · v${c.version || 1}`,
          title: c.title,
          subtitle: `${(c.codeFilesInspected || []).length} codebase files audited · ${(c.citations || []).length} live web citations`,
          bodyHtml: `<div id="v5-audit-modal-host">${renderCaseDetailHtml(c, personas)}</div>`,
          onMount: () => {
            const modalHost = document.getElementById('v5-audit-modal-host');
            if (modalHost) bindCaseDetailEvents(modalHost, c, personas);
          },
        });
      }
    };
    container.querySelectorAll('.v5-audit-pdf-btn').forEach((b) => {
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const c = engagements.find((x) => x.id === b.dataset.pdfCid);
        if (c) window.wrklUI?.openDocArtboard?.({ title: `${c.id} · ${c.title}`, url: `/api/consultancy/engagements/${encodeURIComponent(c.id)}/doc` });
      });
    });
    container.querySelectorAll('.v5-audit-card').forEach((card) => {
      card.addEventListener('click', () => {
        const c = engagements.find((x) => x.id === card.dataset.cid);
        openAuditModal(c);
      });
    });

    document.getElementById('cases-show-all-projects')?.addEventListener('click', () => {
      if (projSel) {
        projSel.value = 'all';
        projSel.dispatchEvent(new Event('change'));
      }
    });
    document.getElementById('goto-model-matrix')?.addEventListener('click', () => renderConsultancyHub('models'));
    document.getElementById('case-kickoff-call-btn')?.addEventListener('click', () => {
      const problem = document.getElementById('case-problem').value.trim();
      const contextHint = document.getElementById('case-context').value.trim();
      const msg = document.getElementById('case-launch-msg');
      if (!problem) {
        msg.textContent = 'Enter a problem statement above first.';
        document.getElementById('case-problem').focus();
        return;
      }
      const selectedPersonas = [...container.querySelectorAll('.case-persona-cb:checked')].map((el) => el.value);
      window.startConsultantCall?.({ mode: 'consult', format: 'roundtable', goal: problem, contextHint, selectedPersonas, autoStartHint: true });
    });

    document.getElementById('case-launch-form')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const problem = document.getElementById('case-problem').value.trim();
      const contextHint = document.getElementById('case-context').value.trim();
      const msg = document.getElementById('case-launch-msg');
      if (!problem) { msg.textContent = 'Enter a problem statement first.'; return; }
      const selectedPersonas = [...container.querySelectorAll('.case-persona-cb:checked')].map((el) => el.value);
      const depth = document.getElementById('case-depth')?.value || 'exhaustive';
      const btn = document.getElementById('case-launch-btn');
      btn.disabled = true; btn.textContent = 'Starting…';
      try {
        const res = await fetch('/api/consultancy/engagements', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ problem, contextHint, selectedPersonas, depth, projectId: activeProjectId() }),
        }).then((r) => r.json());
        if (!res.ok) throw new Error(res.error || 'Launch failed');
        expandedCaseId = res.engagement.id;
        renderConsultancyHub('cases');
      } catch (e) {
        btn.disabled = false; btn.textContent = 'Run Deep Audit →';
        msg.textContent = e.message;
      }
    });

    container.querySelectorAll('.v2-case-item').forEach((btn) => {
      btn.onclick = () => {
        expandedCaseId = btn.dataset.cid;
        renderConsultancyHub('cases');
      };
    });

    if (selectedCase) bindCaseDetailHandlers(container, selectedCase, personas);
    if (hasRunning) scheduleCasesPoll(container, roster);
  }

  function renderCaseDetailHtml(c, personas = []) {
    const stages = c.stages || [];
    const scqa = c.framing?.scqa;
    const mece = c.framing?.meceBranches || [];
    const statusLabel = c.status === 'approved'
      ? 'Approved · Ready for Engineering'
      : c.promotedTo
        ? `Promoted to ${c.promotedTo.target}`
        : 'Isolated Draft · Not Yet Approved';

    return `
      <div class="v2-section-card" style="margin-bottom:0">
        <div style="padding:18px 22px;border-bottom:1px solid var(--v2-line);display:flex;justify-content:space-between;align-items:flex-start;gap:14px;flex-wrap:wrap">
          <div style="min-width:0;flex:1">
            <div class="eyebrow">${esc(c.id)} · v${c.version || 1} · ${esc(statusLabel)}</div>
            <h2 style="margin:4px 0 6px;font-size:18.5px;line-height:1.3;letter-spacing:-0.02em">${esc(c.title)}</h2>
            <div class="muted" style="font-size:12.5px">
              Status: <strong>${esc(c.status)}</strong> · ${(c.citations || []).length} web citations${c.deepPagesReadCount ? ` (${c.deepPagesReadCount} full pages read)` : ''} · ${(c.codeFilesInspected || []).length} codebase files audited
            </div>
          </div>
          <div style="display:flex;gap:7px;flex-wrap:wrap">
            <button class="btn-secondary" id="case-park-todo-btn" type="button">Park in To-Dos</button>
            ${c.boardMemoMarkdown ? '<button class="btn-secondary" id="case-copy-btn" type="button">Copy Markdown</button>' : ''}
            ${c.status !== 'approved' && c.boardMemoMarkdown ? '<button class="btn-secondary" id="case-approve-btn" type="button" style="color:var(--v2-good) !important">Approve Advisory</button>' : ''}
            ${c.boardMemoMarkdown ? '<button class="btn-primary" id="case-doc-artboard-btn" type="button">Docs &amp; PDF Artboard</button>' : ''}
            ${c.deckUrl ? '<button class="btn-secondary" id="case-deck-modal-btn" type="button">Slide Deck</button>' : ''}
          </div>
        </div>

        <div style="padding:11px 22px;background:var(--v2-sunken);border-bottom:1px solid var(--v2-line);display:flex;gap:7px;flex-wrap:wrap">
          ${stages.map((st) => `
            <span class="v2-tag" style="background:${st.status === 'done' ? 'var(--v2-good-bg)' : st.status === 'running' ? 'var(--v2-soft)' : 'var(--v2-surface)'};color:${st.status === 'done' ? 'var(--v2-good)' : st.status === 'running' ? 'var(--v2-accent-ink)' : 'var(--v2-muted)'};border-color:var(--v2-line)">
              <strong>${esc(cleanStageLabel(st.label))}</strong>${st.modelUsed ? ` · <span class="mono" style="font-size:10.5px;opacity:.85">${esc(st.modelUsed)}</span>` : ''}
            </span>
          `).join('')}
        </div>

        ${scqa ? `
          <div style="padding:15px 22px;border-bottom:1px solid var(--v2-line);background:var(--v2-surface)">
            <div class="eyebrow" style="margin-bottom:9px">Problem Framing &amp; Initial Hypothesis</div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(195px,1fr));gap:9px">
              <div class="v2-scqa-box"><span>Situation</span><p>${esc(scqa.situation)}</p></div>
              <div class="v2-scqa-box"><span>Complication</span><p>${esc(scqa.complication)}</p></div>
              <div class="v2-scqa-box"><span>Core Question</span><p>${esc(scqa.question)}</p></div>
              <div class="v2-scqa-box is-hyp"><span>Initial Hypothesis</span><p>${esc(scqa.day1Hypothesis)}</p></div>
            </div>
            ${mece.length ? `
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:9px">
                ${mece.map((b, idx) => `<div style="flex:1 1 180px;padding:8px 11px;border-radius:8px;border:1px solid var(--v2-line);background:var(--v2-sunken);font-size:12px"><strong style="color:var(--v2-accent-ink)">Track ${idx + 1}: ${esc(b.branch)}</strong><div class="muted" style="font-size:11.5px;margin-top:2px">${esc(b.keyQuestion)}</div></div>`).join('')}
              </div>
            ` : ''}
          </div>
        ` : ''}

        ${c.error ? `<div style="margin:14px 22px 0;padding:10px 14px;border-radius:8px;background:var(--v2-bad-bg);color:var(--v2-bad);font-size:12.5px">${esc(c.error)}</div>` : ''}

        <div style="padding:14px 22px 0">
          <div class="v2-tabs" style="margin-bottom:16px">
            <button class="v2-tab case-pane-btn ${activeCasePane === 'memo' ? 'selected' : ''}" data-pane="memo" type="button">Executive Summary</button>
            <button class="v2-tab case-pane-btn ${activeCasePane === 'deck' ? 'selected' : ''}" data-pane="deck" type="button">Slide Deck (${(c.slides || []).length})</button>
            <button class="v2-tab case-pane-btn ${activeCasePane === 'bake' ? 'selected' : ''}" data-pane="bake" type="button">Critical Review</button>
            <button class="v2-tab case-pane-btn ${activeCasePane === 'workstreams' ? 'selected' : ''}" data-pane="workstreams" type="button">Analysis Sections (${(c.workstreams || []).length})</button>
            <button class="v2-tab case-pane-btn ${activeCasePane === 'evidence' ? 'selected' : ''}" data-pane="evidence" type="button">Sources &amp; Files</button>
            <button class="v2-tab case-pane-btn ${activeCasePane === 'qa' ? 'selected' : ''}" data-pane="qa" type="button">Follow-Up Q&amp;A (${(c.followUps || []).length})</button>
          </div>
        </div>

        <div id="case-pane-content" style="padding:0 22px 22px">
          ${renderCasePaneBody(c, personas)}
        </div>

        <div class="v2-write-only" style="padding:14px 22px;border-top:1px solid var(--v2-line);background:var(--v2-sunken);display:flex;flex-direction:column;gap:10px">
          <form id="case-rebake-form" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <input id="case-rebake-input" class="v2-input" style="flex:1;min-width:240px" placeholder="Add clarifications or new constraints to revise into v${(c.version || 1) + 1}…" />
            <button class="btn-secondary" id="case-rebake-btn" type="submit">Revise Report (v${(c.version || 1) + 1})</button>
          </form>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <button class="btn-primary case-promote-btn" data-target="generate_artboard" type="button">Generate Interactive Artboard →</button>
            <button class="btn-secondary case-promote-btn" data-target="fast_track_story" type="button">Send to Build Waves →</button>
            <button class="btn-secondary case-promote-btn" data-target="lock_decision" type="button">Lock as Decision</button>
            <button class="btn-secondary" id="case-steerco-btn" type="button">Follow-Up Live Session</button>
            <button class="btn-secondary" id="case-del-btn" type="button" style="margin-left:auto;color:var(--v2-bad) !important">Delete Audit</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderCasePaneBody(c, personas = []) {
    if (activeCasePane === 'deck') {
      if (!c.deckUrl) return '<div class="muted" style="padding:18px">Interactive Slide Deck is being generated…</div>';
      const deckKey = `${c.deckUrl}#v${c.version || 1}`;
      return `
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-bottom:10px">
          <a href="${esc(c.deckUrl)}" target="_blank" rel="noopener" class="btn-secondary" style="text-decoration:none;font-size:12px">Open in New Tab ↗</a>
        </div>
        <iframe src="${esc(c.deckUrl)}" data-deck-url="${esc(deckKey)}" style="width:100%;height:560px;border:1px solid var(--v2-line);border-radius:10px;background:#fff"></iframe>
      `;
    }
    if (activeCasePane === 'bake') {
      if (!c.redTeamCritique) return '<div class="muted" style="padding:16px">Waiting for Critical Review pass…</div>';
      return `
        <div style="margin-bottom:12px;padding:10px 14px;border-radius:8px;background:var(--v2-warn-bg);color:var(--v2-warn);font-size:12.5px">
          <strong>Independent Critical Review</strong> · Model: <span class="mono">${esc(c.redTeamCritique.modelUsed)}</span>
        </div>
        ${renderExecutiveDoc(c.redTeamCritique.content)}
      `;
    }
    if (activeCasePane === 'workstreams') {
      const ws = c.workstreams || [];
      if (!ws.length) return '<div class="muted" style="padding:16px">Analysis sections are running in parallel…</div>';
      return ws.map((w) => `
        <details open style="border:1px solid var(--v2-line);border-radius:10px;margin-bottom:12px;background:var(--v2-surface);overflow:hidden">
          <summary style="cursor:pointer;padding:12px 16px;background:var(--v2-sunken);border-bottom:1px solid var(--v2-line);font-weight:600;font-size:13.5px;display:flex;justify-content:space-between;align-items:center">
            <span>${esc(displayRoleName(w.personaId || w.name))}</span>
            <span class="mono muted" style="font-size:11.5px;font-weight:400">${esc(w.modelUsed)}</span>
          </summary>
          <div style="padding:16px 20px">${renderExecutiveDoc(w.content)}</div>
        </details>
      `).join('');
    }
    if (activeCasePane === 'evidence') {
      const cites = c.citations || [];
      const files = c.codeFilesInspected || [];
      return `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px" class="v2-grid-2">
          <div>
            <h3 style="margin:0 0 10px;font-size:13.5px">Web Citations (${cites.length})</h3>
            ${cites.map((ci) => `<div style="padding:10px 12px;border:1px solid var(--v2-line);border-radius:8px;margin-bottom:8px;background:var(--v2-sunken)"><a href="${esc(ci.url)}" target="_blank" rel="noopener noreferrer" class="v2-doc-link" style="font-size:12.5px;font-weight:600">${esc(ci.title || ci.url)}</a><div class="muted" style="font-size:12px;margin-top:3px;line-height:1.45">${esc(ci.snippet || '')}</div></div>`).join('') || '<p class="muted">No web citations captured.</p>'}
          </div>
          <div>
            <h3 style="margin:0 0 10px;font-size:13.5px">Codebase Files Audited (${files.length})</h3>
            ${files.map((f) => `<div style="padding:7px 11px;border:1px solid var(--v2-line);border-radius:7px;margin-bottom:6px;background:var(--v2-sunken)" class="mono small">${esc(f)}</div>`).join('') || '<p class="muted">No matching codebase files scanned.</p>'}
          </div>
        </div>
      `;
    }
    if (activeCasePane === 'qa') {
      const qas = c.followUps || [];
      const listPersonas = personas.length
        ? personas
        : Object.keys(ROLE_DISPLAY).map((id) => ({ id, name: ROLE_DISPLAY[id].name }));
      return `
        <form id="case-qa-form" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;padding:12px;border-radius:9px;background:var(--v2-sunken);border:1px solid var(--v2-line)">
          <select id="case-qa-persona" class="v2-select" style="width:auto;min-width:190px">
            ${listPersonas.map((p) => `<option value="${esc(p.id)}">${esc(displayRoleName(p.id))}</option>`).join('')}
          </select>
          <input id="case-qa-input" class="v2-input" style="flex:1;min-width:240px" placeholder="Ask a follow-up question grounded in this report's citations and codebase audit…" />
          <button class="btn-primary" id="case-qa-btn" type="submit">Ask</button>
        </form>
        <div id="case-qa-thread">
          ${qas.length ? qas.slice().reverse().map((q) => `
            <div style="border:1px solid var(--v2-line);border-radius:10px;padding:14px 16px;margin-bottom:10px;background:var(--v2-surface)">
              <div style="font-size:13.5px;font-weight:600;margin-bottom:5px;color:var(--v2-ink)">Q: ${esc(q.question)}</div>
              <div class="muted" style="font-size:11.5px;margin-bottom:10px">Answered by <strong>${esc(displayRoleName(q.personaId || q.personaName))}</strong> · <span class="mono">${esc(q.modelUsed)}</span></div>
              ${renderExecutiveDoc(q.answerMarkdown)}
            </div>
          `).join('') : '<p class="muted" style="font-size:13px">No follow-up questions yet.</p>'}
        </div>
      `;
    }

    if (!c.boardMemoMarkdown) {
      return '<div class="muted" style="padding:18px">Principal Advisory Lead is compiling the Builder Advisory — updates automatically as each stage completes…</div>';
    }
    const docUrl = `/api/consultancy/engagements/${encodeURIComponent(c.id)}/doc?embed=1&v=${c.version || 1}`;
    return `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap">
        <div class="muted" style="font-size:12px">Compiled by <strong>Builder Advisory Pod</strong> · <span class="mono">${esc(c.boardMemoModel || '')}</span></div>
        <div style="display:flex;gap:6px">
          <a href="/api/consultancy/engagements/${encodeURIComponent(c.id)}/doc" target="_blank" rel="noopener" class="btn-secondary" style="text-decoration:none;font-size:11.5px;padding:4px 9px">Open Full Tab ↗</a>
          <a href="/api/consultancy/engagements/${encodeURIComponent(c.id)}/doc?print=1" target="_blank" rel="noopener" class="btn-secondary" style="text-decoration:none;font-size:11.5px;padding:4px 9px">Print / PDF</a>
        </div>
      </div>
      <iframe src="${esc(docUrl)}" style="width:100%;height:680px;border:1px solid var(--v2-line);border-radius:12px;background:var(--v2-bg)" title="Builder Advisory Docs Artboard"></iframe>
    `;
  }

  function bindCaseDetailHandlers(container, c, personas = []) {
    container.querySelectorAll('.case-pane-btn').forEach((b) => {
      b.onclick = () => {
        activeCasePane = b.dataset.pane;
        const pane = document.getElementById('case-detail-pane');
        if (pane) {
          pane.innerHTML = renderCaseDetailHtml(c, personas);
          bindCaseDetailHandlers(container, c, personas);
        }
      };
    });

    document.getElementById('case-doc-artboard-btn')?.addEventListener('click', () => {
      window.wrklUI?.openDocArtboard({
        url: `/api/consultancy/engagements/${encodeURIComponent(c.id)}/doc`,
        title: `${c.id} · ${c.title}`,
      });
    });

    document.getElementById('case-deck-modal-btn')?.addEventListener('click', () => {
      if (!c.deckUrl) return;
      if (window.wrklUI?.openModal) {
        window.wrklUI.openModal({
          title: `Slide Deck · ${c.id}`,
          subtitle: c.title,
          wide: true,
          bodyHtml: `<iframe src="${esc(c.deckUrl)}" style="width:100%;height:68vh;border:1px solid var(--v2-line);border-radius:10px;background:#fff"></iframe>`,
          footerHtml: `<a class="btn-primary" href="${esc(c.deckUrl)}" target="_blank" rel="noopener" style="text-decoration:none">Open Full Screen ↗</a>`,
        });
      } else {
        window.open(c.deckUrl, '_blank', 'noopener');
      }
    });

    document.getElementById('case-park-todo-btn')?.addEventListener('click', () => {
      window.wrklParkTodo?.({
        title: c.title || `Advisory ${c.id}`,
        body: `Advisory ${c.id} (v${c.version || 1})\n\nDocs Artboard: /api/consultancy/engagements/${c.id}/doc`,
        bucket: 'later',
        priority: 'p2',
        projectId: c.projectId && c.projectId !== 'default' ? c.projectId : undefined,
        sourceRef: { kind: 'advisory', id: c.id },
      });
    });
    const copyBtn = document.getElementById('case-copy-btn');
    if (copyBtn) {
      copyBtn.onclick = async () => {
        try {
          await navigator.clipboard.writeText(c.boardMemoMarkdown || '');
          copyBtn.textContent = 'Copied';
          window.wrklUI?.toast('Report Markdown copied');
          setTimeout(() => { copyBtn.textContent = 'Copy Markdown'; }, 1400);
        } catch {}
      };
    }

    const qaForm = document.getElementById('case-qa-form');
    if (qaForm) {
      qaForm.onsubmit = async (ev) => {
        ev.preventDefault();
        const q = document.getElementById('case-qa-input').value.trim();
        const personaId = document.getElementById('case-qa-persona').value;
        if (!q) return;
        const btn = document.getElementById('case-qa-btn');
        btn.disabled = true; btn.textContent = 'Answering…';
        const r = await fetch(`/api/consultancy/engagements/${encodeURIComponent(c.id)}/ask`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: q, personaId }),
        }).then((x) => x.json());
        if (r.ok && r.engagement) {
          const pane = document.getElementById('case-detail-pane');
          if (pane) {
            pane.innerHTML = renderCaseDetailHtml(r.engagement, personas);
            bindCaseDetailHandlers(container, r.engagement, personas);
          }
        } else {
          btn.disabled = false; btn.textContent = 'Ask';
        }
      };
    }

    document.getElementById('case-approve-btn')?.addEventListener('click', async (ev) => {
      const btn = ev.currentTarget;
      btn.disabled = true; btn.textContent = 'Approving…';
      await fetch(`/api/consultancy/engagements/${encodeURIComponent(c.id)}/approve`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ selectedOption: 'Approved Report' }),
      });
      window.wrklUI?.toast(`Approved ${c.id}`);
      renderConsultancyHub('cases');
    });

    document.getElementById('case-rebake-form')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const txt = document.getElementById('case-rebake-input').value.trim();
      if (!txt) return;
      const btn = document.getElementById('case-rebake-btn');
      btn.disabled = true; btn.textContent = `Revising v${(c.version || 1) + 1}…`;
      const r = await fetch(`/api/consultancy/engagements/${encodeURIComponent(c.id)}/rebake`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clarifications: txt }),
      }).then((x) => x.json());
      if (r.ok && r.engagement) renderConsultancyHub('cases');
      else { btn.disabled = false; btn.textContent = 'Revise Failed'; }
    });

    document.getElementById('case-steerco-btn')?.addEventListener('click', () => {
      window.startConsultantCall?.({ mode: 'consult', format: 'roundtable', caseId: c.id, goal: `Follow-Up Review of ${c.id}: ${c.title}` });
    });

    container.querySelectorAll('.case-promote-btn').forEach((btn) => {
      btn.onclick = async () => {
        btn.disabled = true; btn.textContent = 'Promoting…';
        const r = await fetch(`/api/consultancy/engagements/${encodeURIComponent(c.id)}/promote`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ target: btn.dataset.target }),
        }).then((x) => x.json());
        if (r.ok && btn.dataset.target === 'cpo_full_flow') window.wrklSwitchView?.('departments');
        else renderConsultancyHub('cases');
      };
    });

    document.getElementById('case-del-btn')?.addEventListener('click', () => {
      const doDel = async () => {
        await fetch(`/api/consultancy/engagements/${encodeURIComponent(c.id)}`, { method: 'DELETE' });
        expandedCaseId = null;
        window.wrklUI?.toast(`Deleted ${c.id}`);
        renderConsultancyHub('cases');
      };
      if (window.wrklUI?.openConfirm) {
        window.wrklUI.openConfirm({
          title: `Delete report ${c.id}?`,
          message: 'This removes the draft report and its slide deck permanently from this workspace.',
          confirmLabel: 'Delete Report',
          danger: true,
          onConfirm: doDel,
        });
      } else {
        doDel();
      }
    });
  }

  window.renderExecutiveDoc = renderExecutiveDoc;
  window.renderConsultancyHub = renderConsultancyHub;
  window.openConsultancyCases = (caseId = null) => {
    if (caseId) expandedCaseId = caseId;
    window.wrklSwitchView?.('live');
    setTimeout(() => renderConsultancyHub('cases'), 20);
  };
  window.openConsultancyModels = () => {
    window.wrklSwitchView?.('live');
    setTimeout(() => renderConsultancyHub('models'), 20);
  };
})();
