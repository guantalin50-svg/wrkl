/* MBB Executive Consulting Platform UI (Grounded in DES-9af39c Visual System)
 * - Rich Executive Markdown-to-HTML Renderer (zero raw <pre> dumps: crisp H1-H3, bold, bullets, tables, callouts, citations)
 * - Visual SCQA + MECE Issue Tree Strip
 * - Interactive BCG Deckster Slide Deck + Print/PDF + SteerCo Follow-Up Q&A
 * - Late-2026 Frontier Model Matrix (GPT-6.3 Astra, Gemini 4 Neon/Helium, GPT-6.2 Sol, Kimi K3.1 Pro, DeepSeek V4.1 Flash)
 */
(() => {
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const SVG_BACK = '<svg class="v2-ico" viewBox="0 0 24 24"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>';

  let pollTimer = null;
  let pollGeneration = 0;
  let lastCasesFingerprint = '';
  let activeSubTab = 'cases'; // 'cases' | 'models'
  let expandedCaseId = null;
  let activeCasePane = 'memo'; // 'memo' | 'deck' | 'bake' | 'workstreams' | 'evidence' | 'qa'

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

  /**
   * Rich Zero-Dependency Executive Markdown-to-HTML Renderer.
   * Turns raw Markdown reports into publication-grade McKinsey/Stripe typography:
   *  - H1 / H2 / H3 / H4 headings with crisp visual hierarchy
   *  - Bold (**text**), Italic (*text*), inline code (`code`), clickable URLs ([label](https://...))
   *  - Full GFM Tables (| Col | Col |) rendered as clean executive data tables
   *  - Blockquote callouts (> text), bulleted lists (- / *), numbered lists (1. / 2.)
   */
  function renderInline(raw) {
    let s = esc(raw);
    // Links [text](https://...)
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" class="v2-doc-link">$1</a>');
    // Bare https URLs
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer" class="v2-doc-link">$2</a>');
    // Inline code
    s = s.replace(/`([^`]+)`/g, '<code class="v2-doc-code">$1</code>');
    // Bold (**...** or __...__)
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
    // Italic (*...*)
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

      // Fenced code blocks
      if (trimmed.startsWith('```')) {
        const codeLines = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith('```')) {
          codeLines.push(lines[i]);
          i++;
        }
        i++;
        html.push(`<pre class="v2-doc-pre">${esc(codeLines.join('\n'))}</pre>`);
        continue;
      }

      // Horizontal rule
      if (/^([-*_]){3,}$/.test(trimmed)) {
        html.push('<hr class="v2-doc-hr" />');
        i++;
        continue;
      }

      // Headings
      const hm = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (hm) {
        const lvl = hm[1].length;
        html.push(`<h${lvl} class="v2-doc-h${lvl}">${renderInline(hm[2])}</h${lvl}>`);
        i++;
        continue;
      }

      // GFM Table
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

      // Blockquote callouts
      if (trimmed.startsWith('>')) {
        const qLines = [];
        while (i < lines.length && lines[i].trim().startsWith('>')) {
          qLines.push(lines[i].trim().replace(/^>\s?/, ''));
          i++;
        }
        html.push(`<blockquote class="v2-doc-quote">${qLines.map((q) => renderInline(q)).join('<br/>')}</blockquote>`);
        continue;
      }

      // Unordered list
      if (/^[-*•]\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
          items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
          i++;
        }
        html.push(`<ul class="v2-doc-ul">${items.map((it) => `<li>${renderInline(it)}</li>`).join('')}</ul>`);
        continue;
      }

      // Ordered list
      if (/^\d+\.\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
          i++;
        }
        html.push(`<ol class="v2-doc-ol">${items.map((it) => `<li>${renderInline(it)}</li>`).join('')}</ol>`);
        continue;
      }

      // Paragraph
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
          <div class="eyebrow">PRIVATE ADVISORY SANDBOX · TEAM STAYS ASLEEP</div>
          <h1>${mode === 'models' ? 'Consulting Firm Roster & Models' : 'Executive Consulting Practice'}</h1>
          <p class="v2-lead">McKinsey / BCG / Bain-grade strategy, codebase diligence, and formatted Board Reports — strictly isolated until you promote a recommendation.</p>
        </div>
        <div class="v2-head-actions">
          <button class="btn-secondary v2-back-home" type="button">${SVG_BACK}Back to Home</button>
          <span class="v2-status-pill is-good"><i class="v2-dot"></i>Sandbox Active</span>
        </div>
      </div>
      <div class="v2-tabs" role="tablist" aria-label="Consult workspace">
        <button class="v2-tab ${mode === 'call' ? 'selected' : ''}" data-consult-tab="call" type="button">Live Advisory Call</button>
        <button class="v2-tab ${mode === 'cases' ? 'selected' : ''}" data-consult-tab="cases" type="button">Consulting Cases (MBB)</button>
        <button class="v2-tab ${mode === 'models' ? 'selected' : ''}" data-consult-tab="models" type="button">Firm Roster &amp; Models</button>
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
      <div id="consultancy-body" class="panel" style="padding:22px"><div class="muted" style="font-size:13px">Loading your 7-persona MBB Advisory Practice...</div></div>
    `;
    bindConsultTopBar(root);

    const pid = activeProjectId();
    const pq = pid ? `?projectId=${encodeURIComponent(pid)}` : '';
    const [roster, engData] = await Promise.all([
      fetch('/api/consultancy/roster').then((r) => r.json()).catch(() => ({ personas: [], catalog: [], presets: [] })),
      fetch(`/api/consultancy/engagements${pq}`).then((r) => r.json()).catch(() => ({ engagements: [] })),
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
          <h2 style="margin:0 0 4px">Late-2026 Frontier Model Matrix</h2>
          <p class="muted" style="margin:0;font-size:13px">Tier 1 Flagship: <strong>GPT-6.3 Astra</strong> ⇔ <strong>Gemini 4 Neon</strong> · Tier 2 Executive: <strong>GPT-6.2 Sol</strong> ⇔ <strong>Gemini 4 Helium</strong> · Tier 3 Fast/Code: <strong>Kimi K3.1 Pro</strong> &amp; <strong>DeepSeek V4.1 Flash</strong>.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <span class="v2-status-pill ${azReady ? 'is-good' : 'is-warn'}"><i class="v2-dot"></i>Azure Foundry ${azReady ? 'Connected' : 'Unset'}</span>
          <span class="v2-status-pill ${gmReady ? 'is-good' : 'is-warn'}"><i class="v2-dot"></i>Google Gemini ${gmReady ? 'Connected' : 'Unset'}</span>
        </div>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:18px;padding:12px 14px;border-radius:10px;background:var(--v2-sunken);border:1px solid var(--v2-line)">
        <span style="font-size:12px;font-weight:600;color:var(--v2-ink)">Presets:</span>
        ${presets.map((pr) => `<button class="btn-secondary preset-btn" data-preset="${esc(pr.id)}" type="button" style="font-size:12px;padding:6px 12px;${roster.preset === pr.id ? 'border-color:var(--v2-accent);color:var(--v2-accent-ink);background:var(--v2-surface)' : ''}">${esc(pr.label)}</button>`).join('')}
        <span id="model-save-status" class="muted" style="font-size:12px;margin-left:auto"></span>
      </div>

      <div style="border:1px solid var(--v2-line);border-radius:10px;overflow:hidden;margin-bottom:18px">
        <table class="v2-clean-table">
          <thead>
            <tr>
              <th style="width:40px">On</th>
              <th>Consultant Persona</th>
              <th style="width:200px">Provider</th>
              <th style="width:290px">Assigned Model</th>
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
                      <strong>${esc(p.name)}</strong>
                      <span class="muted" style="font-size:11.5px">· ${esc(p.mbbRole)}</span>
                    </div>
                    <div class="muted" style="font-size:12px;margin-top:3px">${esc(p.focus)}</div>
                  </td>
                  <td>
                    <select class="v2-select p-provider" aria-label="Provider for ${esc(p.name)}">
                      <option value="azure-foundry" ${curProv === 'azure-foundry' ? 'selected' : ''}>Azure AI Foundry</option>
                      <option value="google-gemini" ${curProv === 'google-gemini' ? 'selected' : ''}>Google Gemini (Neon / Helium)</option>
                    </select>
                  </td>
                  <td>
                    <select class="v2-select p-model" aria-label="Model for ${esc(p.name)}">
                      ${catalog.filter((m) => m.provider === curProv).map((m) => `<option value="${esc(m.model)}" ${m.model === curMod ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}
                    </select>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>

      <div style="display:flex;justify-content:flex-end;gap:10px">
        <button class="btn-primary" id="save-models-btn" type="button" style="padding:9px 18px">Save Model Assignments</button>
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

  function renderCasesListHtml(engagements, selectedCase) {
    return `
      <div style="font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--v2-muted);margin-bottom:10px">Private Cases (${engagements.length})</div>
      ${engagements.length ? engagements.map((e) => `
        <button class="v2-case-item ${selectedCase?.id === e.id ? 'active' : ''}" data-cid="${esc(e.id)}" type="button" style="width:100%;text-align:left;padding:12px 13px;border-radius:10px;border:1px solid ${selectedCase?.id === e.id ? 'var(--v2-accent)' : 'var(--v2-line)'};background:${selectedCase?.id === e.id ? 'var(--v2-soft)' : 'var(--v2-surface)'};margin-bottom:8px;cursor:pointer;display:block">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px">
            <span class="mono" style="font-size:11px;color:var(--v2-accent-ink)">${esc(e.id)}</span>
            <span class="v2-status-pill ${e.status === 'completed' || e.status === 'approved' ? 'is-good' : e.status === 'failed' ? 'is-bad' : 'is-warn'}" style="font-size:10.5px;padding:2px 7px"><i class="v2-dot"></i>${esc(e.status)}</span>
          </div>
          <div style="font-size:13px;font-weight:600;color:var(--v2-ink);line-height:1.38">${esc(e.title)}</div>
          <div class="muted" style="font-size:11.5px;margin-top:5px">${(e.workstreams || []).length} workstreams · ${(e.citations || []).length} citations · ${(e.codeFilesInspected || []).length} files</div>
        </button>
      `).join('') : '<div class="muted" style="font-size:12.5px;padding:10px">No consulting cases yet.</div>'}
    `;
  }

  function scheduleCasesPoll(container, roster) {
    const myGen = pollGeneration;
    pollTimer = setTimeout(async () => {
      if (myGen !== pollGeneration) return;
      if (!document.getElementById('case-detail-pane')) { stopPolling(); return; }
      const pid = activeProjectId();
      const pq = pid ? `?projectId=${encodeURIComponent(pid)}` : '';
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

  function renderCasesWorkspace(container, roster, engagements) {
    stopPolling();
    const personas = roster.personas || [];
    if (!expandedCaseId && engagements.length) expandedCaseId = engagements[0].id;
    const selectedCase = engagements.find((e) => e.id === expandedCaseId) || engagements[0] || null;
    const hasRunning = engagements.some((e) => e.status === 'running');
    lastCasesFingerprint = computeCasesFingerprint(engagements);

    container.innerHTML = `
      <form id="case-launch-form" style="padding:18px;border-radius:10px;background:var(--v2-sunken);border:1px solid var(--v2-line);margin-bottom:20px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;flex-wrap:wrap">
          <div>
            <strong style="font-size:14.5px">New Executive Consulting Brief</strong>
            <span class="muted" style="font-size:12px;margin-left:8px">SCQA Framing → Live Web &amp; Codebase Diligence → Red-Team "Bake" → Board Memo &amp; Slide Deck</span>
          </div>
          <button class="btn-secondary" id="goto-model-matrix" type="button" style="font-size:12px;padding:6px 12px">Edit Model Assignments</button>
        </div>
        <div style="display:grid;gap:10px;margin-bottom:12px">
          <textarea id="case-problem" class="v2-textarea" rows="2" placeholder="What strategic, product, pricing, or architectural problem should the consulting pod solve?"></textarea>
          <input id="case-context" class="v2-input" placeholder="Optional constraints or CEO hypotheses to test (e.g. Target 30-day activation lift without adding latency)" />
        </div>
        <div style="display:flex;gap:7px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
          ${personas.map((p) => {
            const on = p.required || p.assignment?.enabled !== false;
            return `
              <label style="display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:7px;border:1px solid var(--v2-line);background:var(--v2-surface);font-size:12px;cursor:pointer">
                <input type="checkbox" class="case-persona-cb" value="${esc(p.id)}" ${on ? 'checked' : ''} ${p.required ? 'disabled' : ''} />
                <span style="font-weight:500">${esc(p.name)}</span>
                <span class="mono muted" style="font-size:10.5px">${esc(p.assignment?.model || p.defaultModel)}</span>
              </label>
            `;
          }).join('')}
        </div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <button class="btn-primary" id="case-kickoff-call-btn" type="button" style="padding:10px 18px">Start Live Kickoff Call First →</button>
          <button class="btn-secondary" id="case-launch-btn" type="submit" style="padding:10px 16px">Skip Call · Run Deep Research Now</button>
          <span id="case-launch-msg" class="muted" style="font-size:12px">Start with a voice + screen-share call so consultants interrogate you first, or launch autonomous research directly.</span>
        </div>
      </form>

      <div style="display:grid;grid-template-columns:270px minmax(0,1fr);gap:20px" class="v2-case-layout">
        <div id="case-list-pane">
          ${renderCasesListHtml(engagements, selectedCase)}
        </div>

        <div id="case-detail-pane">
          ${selectedCase ? renderCaseDetailHtml(selectedCase, personas) : '<div class="panel" style="padding:28px;text-align:center"><p class="muted">Launch a consulting engagement above to generate a formatted Executive Board Memo, Red-Team Bake, and Interactive Slide Deck.</p></div>'}
        </div>
      </div>
    `;

    document.getElementById('goto-model-matrix').onclick = () => renderConsultancyHub('models');
    document.getElementById('case-kickoff-call-btn').onclick = () => {
      const problem = document.getElementById('case-problem').value.trim();
      const contextHint = document.getElementById('case-context').value.trim();
      const msg = document.getElementById('case-launch-msg');
      if (!problem) {
        msg.textContent = 'Write your problem statement above first, then click Start Live Kickoff Call.';
        document.getElementById('case-problem').focus();
        return;
      }
      const selectedPersonas = [...container.querySelectorAll('.case-persona-cb:checked')].map((el) => el.value);
      window.startConsultantCall?.({
        mode: 'consult',
        format: 'roundtable',
        goal: problem,
        contextHint,
        selectedPersonas,
        autoStartHint: true,
      });
    };
    document.getElementById('case-launch-form').onsubmit = async (ev) => {
      ev.preventDefault();
      const problem = document.getElementById('case-problem').value.trim();
      const contextHint = document.getElementById('case-context').value.trim();
      const msg = document.getElementById('case-launch-msg');
      if (!problem) { msg.textContent = 'Enter a problem statement first.'; return; }
      const selectedPersonas = [...container.querySelectorAll('.case-persona-cb:checked')].map((el) => el.value);
      const btn = document.getElementById('case-launch-btn');
      btn.disabled = true; btn.textContent = 'Launching Engagement...';
      try {
        const res = await fetch('/api/consultancy/engagements', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ problem, contextHint, selectedPersonas, projectId: activeProjectId() }),
        }).then((r) => r.json());
        if (!res.ok) throw new Error(res.error || 'Launch failed');
        expandedCaseId = res.engagement.id;
        renderConsultancyHub('cases');
      } catch (e) {
        btn.disabled = false; btn.textContent = 'Launch Consulting Engagement →';
        msg.textContent = e.message;
      }
    };

    container.querySelectorAll('.v2-case-item').forEach((btn) => {
      btn.onclick = () => {
        expandedCaseId = btn.dataset.cid;
        renderConsultancyHub('cases');
      };
    });

    if (selectedCase) bindCaseDetailHandlers(container, selectedCase, personas);

    if (hasRunning) {
      scheduleCasesPoll(container, roster);
    }
  }

  function renderCaseDetailHtml(c, personas = []) {
    const stages = c.stages || [];
    const scqa = c.framing?.scqa;
    const mece = c.framing?.meceBranches || [];
    return `
      <div style="border:1px solid var(--v2-line);border-radius:10px;background:var(--v2-surface);overflow:hidden">
        <div style="padding:20px 24px;border-bottom:1px solid var(--v2-line);display:flex;justify-content:space-between;align-items:flex-start;gap:14px;flex-wrap:wrap">
          <div style="min-width:0;flex:1">
            <div class="eyebrow">${esc(c.id)} · v${c.version || 1} · ${c.status === 'approved' ? 'APPROVED BRIEF (READY FOR TEAM HANDOFF)' : c.promotedTo ? `PROMOTED TO ${esc(c.promotedTo.target)}` : 'PRIVATE SANDBOX CASE · TEAM NOT NOTIFIED'}</div>
            <h2 style="margin:4px 0 6px;font-size:20px;line-height:1.28;letter-spacing:-0.02em">${esc(c.title)}</h2>
            <div class="muted" style="font-size:12.5px">Status: <strong>${esc(c.status)}</strong> · ${(c.citations || []).length} live web citations${c.deepPagesReadCount ? ` (${c.deepPagesReadCount} full pages read)` : ''} · ${(c.codeFilesInspected || []).length} real codebase files audited</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${c.boardMemoMarkdown ? `<button class="btn-secondary" id="case-copy-btn" type="button" style="font-size:12px;padding:7px 12px">Copy Brief</button>` : ''}
            ${c.status !== 'approved' && c.boardMemoMarkdown ? `<button class="btn-secondary" id="case-approve-btn" type="button" style="font-size:12px;padding:7px 12px;color:var(--v2-good);border-color:var(--v2-good) !important">Approve Brief ✓</button>` : ''}
            ${c.boardMemoMarkdown ? `<a href="/api/consultancy/engagements/${encodeURIComponent(c.id)}/pdf" target="_blank" class="btn-secondary" style="text-decoration:none;font-size:12px;padding:7px 12px">Board Report PDF ↗</a>` : ''}
            ${c.deckUrl ? `<a href="${esc(c.deckUrl)}" target="_blank" class="btn-primary" style="text-decoration:none;font-size:12px;padding:7px 13px">Full-Screen Slide Deck ↗</a>` : ''}
          </div>
        </div>

        <div style="padding:14px 24px;background:var(--v2-sunken);border-bottom:1px solid var(--v2-line);display:flex;gap:8px;flex-wrap:wrap">
          ${stages.map((st) => `
            <div style="padding:5px 10px;border-radius:7px;font-size:11.5px;border:1px solid var(--v2-line);background:${st.status === 'done' ? 'var(--v2-good-bg)' : st.status === 'running' ? 'var(--v2-soft)' : 'var(--v2-surface)'};color:${st.status === 'done' ? 'var(--v2-good)' : st.status === 'running' ? 'var(--v2-accent-ink)' : 'var(--v2-muted)'}">
              <strong>${esc(st.label)}</strong>${st.modelUsed ? ` · <span class="mono" style="font-size:10.5px;opacity:.85">${esc(st.modelUsed)}</span>` : ''}
            </div>
          `).join('')}
        </div>

        ${scqa ? `
          <div style="padding:16px 24px;border-bottom:1px solid var(--v2-line);background:var(--v2-surface)">
            <div style="font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--v2-muted);margin-bottom:10px">Partner SCQA Framing &amp; Day-1 Hypothesis</div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px">
              <div class="v2-scqa-box"><span>Situation</span><p>${esc(scqa.situation)}</p></div>
              <div class="v2-scqa-box"><span>Complication</span><p>${esc(scqa.complication)}</p></div>
              <div class="v2-scqa-box"><span>Core Question</span><p>${esc(scqa.question)}</p></div>
              <div class="v2-scqa-box is-hyp"><span>Day-1 Hypothesis</span><p>${esc(scqa.day1Hypothesis)}</p></div>
            </div>
            ${mece.length ? `
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
                ${mece.map((b, idx) => `<div style="flex:1 1 180px;padding:8px 11px;border-radius:8px;border:1px solid var(--v2-line);background:var(--v2-sunken);font-size:12px"><strong style="color:var(--v2-accent-ink)">MECE ${idx + 1}: ${esc(b.branch)}</strong><div class="muted" style="font-size:11.5px;margin-top:2px">${esc(b.keyQuestion)}</div></div>`).join('')}
              </div>
            ` : ''}
          </div>
        ` : ''}

        ${c.error ? `<div style="margin:14px 24px 0;padding:10px 14px;border-radius:8px;background:var(--v2-bad-bg);color:var(--v2-bad);font-size:12.5px">${esc(c.error)}</div>` : ''}

        <div style="padding:14px 24px 0">
          <div class="v2-tabs" style="margin-bottom:18px">
            <button class="v2-tab case-pane-btn ${activeCasePane === 'memo' ? 'selected' : ''}" data-pane="memo" type="button">Executive Board Memo</button>
            <button class="v2-tab case-pane-btn ${activeCasePane === 'deck' ? 'selected' : ''}" data-pane="deck" type="button">Slide Deck (${(c.slides || []).length})</button>
            <button class="v2-tab case-pane-btn ${activeCasePane === 'bake' ? 'selected' : ''}" data-pane="bake" type="button">Red-Team "Bake"</button>
            <button class="v2-tab case-pane-btn ${activeCasePane === 'workstreams' ? 'selected' : ''}" data-pane="workstreams" type="button">Workstreams (${(c.workstreams || []).length})</button>
            <button class="v2-tab case-pane-btn ${activeCasePane === 'evidence' ? 'selected' : ''}" data-pane="evidence" type="button">Citations &amp; Files</button>
            <button class="v2-tab case-pane-btn ${activeCasePane === 'qa' ? 'selected' : ''}" data-pane="qa" type="button">SteerCo Q&amp;A (${(c.followUps || []).length})</button>
          </div>
        </div>

        <div id="case-pane-content" style="padding:0 24px 24px">
          ${renderCasePaneBody(c, personas)}
        </div>

        <div style="padding:14px 24px;border-top:1px solid var(--v2-line);background:var(--v2-sunken);display:flex;flex-direction:column;gap:10px">
          <form id="case-rebake-form" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <input id="case-rebake-input" class="v2-input" style="flex:1;min-width:240px;background:var(--v2-surface)" placeholder="Add clarifications or extra CEO constraints to re-bake into v${(c.version || 1) + 1} Board Memo &amp; Slide Deck..." />
            <button class="btn-secondary" id="case-rebake-btn" type="submit" style="font-size:12px;padding:8px 13px">Re-Bake Report (v${(c.version || 1) + 1})</button>
          </form>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <button class="btn-secondary" id="case-steerco-btn" type="button" style="font-size:12px;padding:7px 12px">Follow-Up Review Call (Case Pre-Loaded)</button>
            <button class="btn-primary case-promote-btn" data-target="cpo_full_flow" type="button" style="font-size:12px;padding:7px 12px">Promote to CPO Full Flow →</button>
            <button class="btn-secondary case-promote-btn" data-target="fast_track_story" type="button" style="font-size:12px;padding:7px 12px">Send to Fast-Track Build →</button>
            <button class="btn-secondary case-promote-btn" data-target="lock_decision" type="button" style="font-size:12px;padding:7px 12px">Lock as Decision</button>
            <button class="btn-secondary" id="case-del-btn" type="button" style="font-size:12px;padding:7px 10px;margin-left:auto;color:var(--v2-bad)">Discard Case</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderCasePaneBody(c, personas = []) {
    if (activeCasePane === 'deck') {
      if (!c.deckUrl) return '<div class="muted" style="padding:18px;font-size:13.5px">Interactive Slide Deck is being generated in Stage 5...</div>';
      const deckKey = `${c.deckUrl}#v${c.version || 1}`;
      return `<iframe src="${esc(c.deckUrl)}" data-deck-url="${esc(deckKey)}" style="width:100%;height:580px;border:1px solid var(--v2-line);border-radius:10px;background:#fff"></iframe>`;
    }
    if (activeCasePane === 'bake') {
      if (!c.redTeamCritique) return '<div class="muted" style="padding:16px;font-size:13.5px">Waiting for Stage 3 Cross-Provider Red-Team "Bake" critique...</div>';
      return `
        <div style="margin-bottom:12px;padding:10px 14px;border-radius:8px;background:var(--v2-warn-bg);color:var(--v2-warn);font-size:12.5px">
          <strong>Independent Red-Team Audit ("The Bake")</strong> · Model: <span class="mono">${esc(c.redTeamCritique.modelUsed)}</span>
        </div>
        ${renderExecutiveDoc(c.redTeamCritique.content)}
      `;
    }
    if (activeCasePane === 'workstreams') {
      const ws = c.workstreams || [];
      if (!ws.length) return '<div class="muted" style="padding:16px;font-size:13.5px">Specialist workstreams are running in parallel...</div>';
      return ws.map((w) => `
        <details open style="border:1px solid var(--v2-line);border-radius:10px;margin-bottom:14px;background:var(--v2-surface);overflow:hidden">
          <summary style="cursor:pointer;padding:13px 16px;background:var(--v2-sunken);border-bottom:1px solid var(--v2-line);font-weight:650;font-size:14px;display:flex;justify-content:space-between;align-items:center">
            <span>${esc(w.name)}</span>
            <span class="mono muted" style="font-size:11.5px;font-weight:400">${esc(w.modelUsed)}</span>
          </summary>
          <div style="padding:18px 20px">${renderExecutiveDoc(w.content)}</div>
        </details>
      `).join('');
    }
    if (activeCasePane === 'evidence') {
      const cites = c.citations || [];
      const files = c.codeFilesInspected || [];
      return `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px" class="v2-grid-2">
          <div>
            <h3 style="margin:0 0 10px;font-size:14px">Live Web Citations (${cites.length})</h3>
            ${cites.map((ci) => `<div style="padding:10px 12px;border:1px solid var(--v2-line);border-radius:8px;margin-bottom:8px;background:var(--v2-sunken)"><a href="${esc(ci.url)}" target="_blank" rel="noopener noreferrer" class="v2-doc-link" style="font-size:13px;font-weight:600">${esc(ci.title || ci.url)}</a><div class="muted" style="font-size:12px;margin-top:4px;line-height:1.45">${esc(ci.snippet || '')}</div></div>`).join('') || '<p class="muted">No web citations captured.</p>'}
          </div>
          <div>
            <h3 style="margin:0 0 10px;font-size:14px">Real Codebase Files Audited Read-Only (${files.length})</h3>
            ${files.map((f) => `<div style="padding:8px 12px;border:1px solid var(--v2-line);border-radius:8px;margin-bottom:6px;background:var(--v2-sunken)" class="mono small">${esc(f)}</div>`).join('') || '<p class="muted">No matching codebase files scanned.</p>'}
          </div>
        </div>
      `;
    }
    if (activeCasePane === 'qa') {
      const qas = c.followUps || [];
      return `
        <form id="case-qa-form" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;padding:12px;border-radius:10px;background:var(--v2-sunken);border:1px solid var(--v2-line)">
          <select id="case-qa-persona" class="v2-select" style="width:auto;min-width:190px">
            ${(personas.length ? personas : [{ id: 'managing_partner', name: 'Managing Partner' }, { id: 'consultant_cto', name: 'Consultant CTO' }, { id: 'consultant_cpo', name: 'Consultant CPO' }, { id: 'economics_analyst', name: 'Economics Analyst' }, { id: 'red_team_critic', name: 'Red-Team Critic' }]).map((p) => `<option value="${esc(p.id)}">Ask ${esc(p.name)}</option>`).join('')}
          </select>
          <input id="case-qa-input" class="v2-input" style="flex:1;min-width:240px" placeholder="Ask a follow-up question or push back on an option (e.g. 'Stress-test Option A payback period')" />
          <button class="btn-primary" id="case-qa-btn" type="submit" style="padding:8px 16px">Ask Advisor</button>
        </form>
        <div id="case-qa-thread">
          ${qas.length ? qas.slice().reverse().map((q) => `
            <div style="border:1px solid var(--v2-line);border-radius:10px;padding:16px 18px;margin-bottom:12px;background:var(--v2-surface)">
              <div style="font-size:13.5px;font-weight:650;margin-bottom:6px;color:var(--v2-ink)">Q: ${esc(q.question)}</div>
              <div class="muted" style="font-size:11.5px;margin-bottom:10px">Answered by <strong>${esc(q.personaName)}</strong> · <span class="mono">${esc(q.modelUsed)}</span></div>
              ${renderExecutiveDoc(q.answerMarkdown)}
            </div>
          `).join('') : '<p class="muted" style="font-size:13px">Ask any consultant a follow-up question above — they answer directly from this case\'s Fact Base, Codebase Diligence, and AI Brain.</p>'}
        </div>
      `;
    }
    // Default: Executive Board Memo (Formatted HTML!)
    if (!c.boardMemoMarkdown) {
      return '<div class="muted" style="padding:20px;font-size:13.5px">Managing Partner is synthesizing the Answer-First Executive Board Memo — updates automatically as each stage completes...</div>';
    }
    return `
      <div class="muted" style="font-size:12px;margin-bottom:14px">Prepared by <strong>Managing Partner</strong> · <span class="mono">${esc(c.boardMemoModel || '')}</span></div>
      ${renderExecutiveDoc(c.boardMemoMarkdown)}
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
    const copyBtn = document.getElementById('case-copy-btn');
    if (copyBtn) {
      copyBtn.onclick = async () => {
        try { await navigator.clipboard.writeText(c.boardMemoMarkdown || ''); copyBtn.textContent = 'Copied'; setTimeout(() => { copyBtn.textContent = 'Copy Brief'; }, 1400); } catch {}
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
        btn.disabled = true; btn.textContent = 'Thinking...';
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
          btn.disabled = false; btn.textContent = 'Ask Advisor';
        }
      };
    }
    const approveBtn = document.getElementById('case-approve-btn');
    if (approveBtn) {
      approveBtn.onclick = async () => {
        approveBtn.disabled = true; approveBtn.textContent = 'Approving...';
        await fetch(`/api/consultancy/engagements/${encodeURIComponent(c.id)}/approve`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ selectedOption: 'CEO Approved Brief' }),
        });
        renderConsultancyHub('cases');
      };
    }
    const rebakeForm = document.getElementById('case-rebake-form');
    if (rebakeForm) {
      rebakeForm.onsubmit = async (ev) => {
        ev.preventDefault();
        const txt = document.getElementById('case-rebake-input').value.trim();
        if (!txt) return;
        const btn = document.getElementById('case-rebake-btn');
        btn.disabled = true; btn.textContent = 'Re-Baking v' + ((c.version || 1) + 1) + '...';
        const r = await fetch(`/api/consultancy/engagements/${encodeURIComponent(c.id)}/rebake`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clarifications: txt }),
        }).then((x) => x.json());
        if (r.ok && r.engagement) renderConsultancyHub('cases');
        else { btn.disabled = false; btn.textContent = 'Re-Bake Failed'; }
      };
    }
    const steerBtn = document.getElementById('case-steerco-btn');
    if (steerBtn) {
      steerBtn.onclick = () => window.startConsultantCall?.({ mode: 'consult', format: 'roundtable', caseId: c.id, goal: `Follow-Up Review of ${c.id}: ${c.title}` });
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
