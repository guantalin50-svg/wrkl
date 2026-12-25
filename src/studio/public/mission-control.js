/**
 * Mission Control — Human-first Founder Dashboard for Workloom Studio.
 * Talks to a human in plain English: Executive Pulse, Visual Factory Flowchart,
 * Stuck Radar, Clickable Team Org + Slide-Over Agent Dossier, 15-Min Timeline,
 * 2-Pane Agent Mailroom, and Feature Story Progress Bars.
 */
(function () {
  let briefData = null;
  let fleetData = null;
  let userPickedProject = false;
  window.__activeProjectId = window.__activeProjectId || (typeof localStorage !== 'undefined' && localStorage.getItem('wl-active-project')) || 'default';
  let selectedMailAgent = 'agy-vp';
  let drawerAgentKey = null;
  let drawerTab = 'overview';

  const MAIL_TYPE_LABELS = {
    SPRINT_READY: { text: 'Sprint Ready', cls: 'mc-tag-ok' },
    COACH: { text: 'VP Coaching', cls: 'mc-tag-accent' },
    CTO_DIRECTIVE: { text: 'CTO Directive', cls: 'mc-tag-accent' },
    OWNER_NOTE: { text: 'From You', cls: 'mc-tag-accent' },
    REVIEW_FEEDBACK: { text: 'Review Notes', cls: 'mc-tag-warn' },
    MERGE_CONFLICT: { text: 'Merge Conflict', cls: 'mc-tag-warn' },
    ESCALATE_LEAD: { text: 'Escalated to VP', cls: 'mc-tag-warn' },
    ESCALATE_CTO: { text: 'Escalated to CTO', cls: 'mc-tag-accent' },
    INTEGRATION_FAIL: { text: 'Verify Failed', cls: 'mc-tag-warn' },
    WATCHDOG_HEAL: { text: 'Auto-Healed', cls: 'mc-tag-ok' },
    WATCHDOG_ALERT: { text: 'Watchdog Alert', cls: 'mc-tag-warn' },
    MAIL: { text: 'Team Note', cls: 'mc-tag-muted' },
  };

  function h(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, String(v));
    }
    for (const c of children.flat()) {
      if (c === undefined || c === null || c === false) continue;
      node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    }
    return node;
  }

  function fmtTime(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return iso.slice(11, 16);
    }
  }

  async function reqJson(url, opts = {}) {
    const r = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...opts });
    if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
    return r.json();
  }

  async function sendMail({ to, body, taskId = null, type = 'OWNER_NOTE' }) {
    await reqJson('/api/mail/send', {
      method: 'POST',
      body: JSON.stringify({ from: 'owner', to, taskId, type: 'OWNER_NOTE', body, projectId: window.__activeProjectId || undefined }),
    });
    await refreshBrief(true);
  }

  function jumpToCodeRoom(filterKey) {
    const tab = document.querySelector('.tab[data-view="stories"]');
    if (tab) tab.click();
    if (typeof window.__setStudioTaskFilter === 'function' && filterKey) {
      window.__setStudioTaskFilter(filterKey);
    }
  }

  function renderExecutivePulse(data) {
    const el = document.getElementById('mc-pulse');
    if (!el) return;
    const ex = data.executive || {};
    const healthClass = ex.health === 'ready' ? 'is-ready' : ex.health === 'attention' ? 'is-attention' : 'is-smooth';
    const healthBadge = ex.health === 'ready' ? 'Ready to Ship' : ex.health === 'attention' ? 'Needs Your Eyes' : 'Running Smoothly';

    const toSel = h('select', { class: 'select-pill', 'aria-label': 'Recipient' },
      h('option', { value: 'antigravity' }, 'Message CTO (Antigravity)'),
      h('option', { value: 'agy-vp' }, 'Message VP-1 Builder (Antigravity)'),
      h('option', { value: 'agy-vp-2' }, 'Message VP-2 Review & Refinery'),
    );
    const msgInput = h('input', {
      type: 'text',
      class: 'mc-input',
      placeholder: 'Ask CTO to check something, clarify a goal, or nudge the VP…',
    });
    const sendBtn = h('button', { type: 'submit', class: 'btn-primary', style: 'padding:8px 14px;font-size:13px' }, 'Send Note');
    const feedback = h('span', { class: 'muted', style: 'font-size:12px' });

    const form = h('form', {
      class: 'mc-quick-msg',
      onsubmit: async (ev) => {
        ev.preventDefault();
        const text = msgInput.value.trim();
        if (!text) return;
        const targetLabel = toSel.options[toSel.selectedIndex]?.text || toSel.value;
        if (typeof window.__confirmAction === 'function') {
          const ok = await window.__confirmAction({
            title: `Send note to ${targetLabel}?`,
            detail: text.slice(0, 180),
            confirmText: 'Send Note',
          });
          if (!ok) return;
        }
        sendBtn.disabled = true;
        sendBtn.textContent = 'Sending…';
        try {
          await sendMail({ to: toSel.value, body: text, type: toSel.value === 'antigravity' ? 'OWNER_NOTE' : 'CTO_DIRECTIVE' });
          msgInput.value = '';
          feedback.textContent = `Sent to ${toSel.value === 'antigravity' ? 'CTO' : 'VP Lead'} at ${fmtTime(new Date().toISOString())}.`;
        } catch (err) {
          feedback.textContent = `Could not send: ${err.message}`;
        } finally {
          sendBtn.disabled = false;
          sendBtn.textContent = 'Send Note';
        }
      },
    }, toSel, msgInput, sendBtn);

    el.innerHTML = '';
    el.appendChild(
      h('div', { class: `mc-pulse-card ${healthClass}` },
        h('div', { class: 'mc-pulse-head' },
          h('div', {},
            h('span', { class: 'eyebrow' }, 'Founder Briefing · Live'),
            h('h1', { class: 'mc-headline' }, ex.headline || 'Connecting to your engineering team…'),
          ),
          h('div', { style: 'display:flex;align-items:center;gap:8px;flex-shrink:0;flex-wrap:wrap' },
            data.deacon ? h('span', { class: 'pill ok', title: 'Self-healing watchdog patrols every 60s' }, `Watchdog Active${data.deacon.diskPct != null ? ` · Disk ${data.deacon.diskPct}%` : ''}${data.deacon.totalHeals ? ` · ${data.deacon.totalHeals} healed` : ''}`) : null,
            h('span', { class: `pill ${ex.health === 'attention' ? 'warn' : 'ok'}` }, healthBadge),
            h('span', { class: 'muted', style: 'font-size:12px' }, `Updated ${fmtTime(data.generatedAt)}`),
          ),
        ),
        h('ul', { class: 'mc-bullets' }, ...(ex.bullets || []).map((b) => h('li', {}, b))),
        form,
        feedback,
      ),
    );

    if (fleetData && fleetData.fleet) {
      const fl = fleetData.fleet;
      const pid = window.__activeProjectId && window.__activeProjectId !== 'all' ? window.__activeProjectId : (fl.focusProjectId || 'default');
      const isFocus = fl.mode === 'focus';
      const activeWave = fl.activeWaveByProject ? fl.activeWaveByProject[pid] : null;
      const ws = fleetData.waveSummary || {};
      const hh = fleetData.hostHealth || {};
      const fleetNote = h('span', { class: 'muted', style: 'font-size:12px;margin-left:auto' },
        hh.cpus ? `Host: ${hh.cpus} vCPU · ${hh.ramFreeGb}/${hh.ramTotalGb} GiB RAM free${hh.diskFreeGb != null ? ` · ${hh.diskFreeGb} GB disk free` : ''}` : '',
      );

      async function updateFleet(patch, confirmMeta) {
        if (confirmMeta && typeof window.__confirmAction === 'function') {
          const ok = await window.__confirmAction(confirmMeta);
          if (!ok) return;
        }
        fleetNote.textContent = 'Updating fleet…';
        try {
          await reqJson('/api/fleet', { method: 'POST', body: JSON.stringify({ projectId: pid, ...patch }) });
          await refresh(true);
        } catch (err) {
          fleetNote.textContent = `Error: ${err.message}`;
        }
      }

      const waveBtn = (num, label) => {
        const info = num != null ? ws[String(num)] : null;
        const countTxt = info ? ` (${info.closed}/${info.total})` : '';
        const isActive = (num == null && !activeWave) || (num != null && Number(activeWave) === num);
        return h('button', {
          type: 'button',
          class: isActive ? 'btn-primary' : 'btn-ghost',
          style: 'padding:4px 10px;font-size:12px;border-radius:999px',
          onclick: () => updateFleet({ activeWave: num }, {
            title: num != null ? `Open Wave ${num} Gate?` : 'Remove Wave Gate (Open All Waves)?',
            detail: num != null ? `Workers on ${pid} will be allowed to claim tasks up to Wave ${num}.` : `All waves on ${pid} will become claimable simultaneously.`,
            confirmText: num != null ? `Set Wave ${num}` : 'Open All',
            tone: num == null ? 'warn' : 'primary',
          }),
        }, `${label}${countTxt}`);
      };

      const stepper = (label, val, min, max, field) => h('span', {
        style: 'display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border:1px solid var(--border,#e2e8f0);border-radius:999px;font-size:12px;background:var(--surface,#fff)',
      },
        h('span', { class: 'muted' }, label),
        h('button', {
          type: 'button',
          class: 'btn-ghost',
          style: 'padding:0 6px;font-size:12px;min-width:22px',
          disabled: val <= min,
          onclick: () => updateFleet({ [field]: Math.max(min, val - 1) }, {
            title: `Reduce ${label} to ${Math.max(min, val - 1)}?`,
            detail: `Updates wl-mcp fleet configuration for ${pid}. Active in-flight tasks finish gracefully.`,
            confirmText: `Set ${label} to ${Math.max(min, val - 1)}`,
            tone: 'warn',
          }),
        }, '−'),
        h('strong', {}, String(val)),
        h('button', {
          type: 'button',
          class: 'btn-ghost',
          style: 'padding:0 6px;font-size:12px;min-width:22px',
          disabled: val >= max,
          onclick: () => updateFleet({ [field]: Math.min(max, val + 1) }, {
            title: `Increase ${label} to ${Math.min(max, val + 1)}?`,
            detail: `Updates wl-mcp fleet configuration and automatically starts the added ${label} slot on ${pid}.`,
            confirmText: `Set ${label} to ${Math.min(max, val + 1)}`,
          }),
        }, '+'),
      );

      el.appendChild(
        h('div', {
          class: 'mc-pulse-card',
          style: 'margin-top:10px;padding:12px 16px;display:flex;flex-wrap:wrap;align-items:center;gap:10px',
        },
          h('strong', { style: 'font-size:12px;letter-spacing:.04em;text-transform:uppercase' }, 'Fleet & Waves'),
          h('button', {
            type: 'button',
            class: isFocus ? 'btn-primary' : 'btn-ghost',
            style: 'padding:4px 12px;font-size:12px;border-radius:999px',
            onclick: () => updateFleet(
              isFocus ? { mode: 'split' } : { mode: 'focus', focusProjectId: pid, vpCount: fl.vpCount >= 2 ? fl.vpCount : 2 },
              {
                title: isFocus ? 'Switch Fleet to Split (Multi-Project) Mode?' : `Switch Fleet to Focus Mode on ${pid}?`,
                detail: isFocus ? 'Workers will resume pulling from all active projects.' : `Dedicates 2 VPs + Sonnet + all Codex slots exclusively to ${pid}.`,
                confirmText: isFocus ? 'Switch to Split Mode' : 'Enable Focus Mode',
                tone: isFocus ? 'warn' : 'primary',
              },
            ),
          }, isFocus ? `Focus Mode (${fl.focusProjectId})` : 'Split Mode · Switch to Focus'),
          h('span', { style: 'display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap' },
            h('span', { class: 'muted', style: 'font-size:12px' }, 'Wave Gate:'),
            ...(() => {
              const nums = Object.keys(ws).map(Number).filter((n) => Number.isInteger(n) && n > 0).sort((a, b) => a - b);
              const list = nums.length ? nums : [1, 2, 3];
              return list.map((n) => waveBtn(n, 'W' + n));
            })(),
            waveBtn(null, 'All'),
          ),
          stepper('VPs', fl.vpCount || 1, 1, 4, 'vpCount'),
          stepper('Critic/Extra', fl.sonnetCount ?? 1, 0, 2, 'sonnetCount'),
          stepper('Worker Cap', fl.maxConcurrentWorkers || 6, 1, 8, 'maxConcurrentWorkers'),
          fleetNote,
        ),
        (() => {
          const roles = fl.roles || {};
          const polishOn = roles.requireWaveVisualPolish !== false;
          const criticId = roles.visualCriticAgentId || 'agy-sonnet-1';
          const workerProv = roles.providers?.workers || 'codex';
          const ctoId = roles.ctoAgentId || 'antigravity';
          const provSel = h('select', {
            class: 'select-pill',
            style: 'font-size:11.5px;padding:3px 8px',
            onchange: (ev) => updateFleet(
              { roles: { providers: { workers: ev.target.value } } },
              { title: `Switch Worker Provider to ${ev.target.value}?`, detail: 'New worker spawns will dispatch using this CLI provider adapter.', confirmText: 'Switch Provider' },
            ),
          },
            ...['codex', 'claude-code', 'opencode', 'antigravity'].map((p) =>
              h('option', { value: p, selected: p === workerProv ? 'selected' : null }, `Workers: ${p}`),
            ),
          );
          const criticSel = h('select', {
            class: 'select-pill',
            style: 'font-size:11.5px;padding:3px 8px',
            onchange: (ev) => updateFleet(
              { roles: { visualCriticAgentId: ev.target.value || null } },
              { title: `Assign Visual Polish Critic to ${ev.target.value || 'Auto (Free VP)'}?`, detail: 'UI waves will reserve their Last-20% Visual Polish pass for this agent first.', confirmText: 'Update Critic' },
            ),
          },
            ...[
              ['agy-sonnet-1', 'Polish Critic: agy-sonnet-1'],
              ['agy-vp-2', 'Polish Critic: agy-vp-2'],
              ['claude-code', 'Polish Critic: claude-code'],
              ['opencode', 'Polish Critic: opencode'],
              ['', 'Polish Critic: Auto (Any Free VP)'],
            ].map(([val, lbl]) => h('option', { value: val, selected: val === (roles.visualCriticAgentId ?? 'agy-sonnet-1') ? 'selected' : null }, lbl)),
          );
          return h('div', { style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px;padding-top:8px;border-top:1px solid var(--border,rgba(255,255,255,0.08))' },
            h('span', { class: 'muted', style: 'font-size:11.5px;font-weight:600;text-transform:uppercase;letter-spacing:.04em' }, 'Roles & Polish'),
            h('button', {
              type: 'button',
              class: polishOn ? 'btn-primary' : 'btn-ghost',
              style: 'padding:3px 10px;font-size:11.5px;border-radius:999px',
              onclick: () => updateFleet(
                { requireWaveVisualPolish: !polishOn },
                { title: polishOn ? 'Disable Auto Wave Visual Polish?' : 'Enable Auto Wave Visual Polish?', detail: polishOn ? 'UI waves will fire WAVE_COMPLETE without an automatic Last-20% Visual Polish Critic pass.' : 'Every UI wave will automatically spawn a Last-20% Visual Polish Critic pass before closing.', confirmText: polishOn ? 'Disable' : 'Enable' },
              ),
            }, polishOn ? 'UI Wave Polish Critic: ON' : 'UI Wave Polish Critic: OFF'),
            criticSel,
            provSel,
            h('button', {
              type: 'button',
              class: 'btn-ghost v2-write-only',
              style: 'padding:3px 9px;font-size:11.5px',
              onclick: () => {
                window.wrklUI?.openDrawer({
                  title: 'Configure Lead Agent Routing',
                  subtitle: 'All escalations and wave completion notifications route to this agent ID.',
                  submitLabel: 'Update Lead Agent',
                  bodyHtml: `<label class="v2-field">Lead Agent ID<input name="agentId" required class="v2-input" value="${ctoId.replace(/"/g, '&quot;')}" placeholder="e.g. antigravity, claude-code, opencode" /></label>`,
                  onSubmit: async (fd) => {
                    const nextId = String(fd.get('agentId') || '').trim();
                    if (!nextId || nextId === ctoId) return 'No change';
                    await updateFleet(
                      { roles: { ctoAgentId: nextId } },
                      { title: `Route escalations to ${nextId}?`, detail: 'Escalations and wave completion notifications will route to this agent ID.', confirmText: 'Update' },
                    );
                    return `Routed to ${nextId}`;
                  },
                });
              },
            }, `Lead: ${ctoId}`),
          );
        })(),
      );
    }
  }

  function renderCharter(data) {
    const el = document.getElementById('mc-charter');
    if (!el) return;
    const proj = data.activeProject;
    if (!proj) { el.innerHTML = ''; return; }
    const ch = proj.charter || {};
    const hasContent = ch.thesis || ch.goal || ch.plan || (ch.artifacts && ch.artifacts.length);

    const editBtn = h('button', {
      type: 'button',
      class: 'btn-secondary v2-write-only',
      style: 'padding:4px 10px;font-size:12px',
      onclick: () => {
        const escAttr = (v) => String(v || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        window.wrklUI?.openDrawer({
          title: hasContent ? 'Edit Project Brief' : 'Write Project Brief',
          subtitle: 'Shared problem statement, goal, locked decisions, and non-goals for engineering waves.',
          submitLabel: 'Save Project Brief',
          bodyHtml: `
            <label class="v2-field">Thesis &amp; Problem<textarea name="thesis" rows="3" class="v2-textarea">${escAttr(ch.thesis)}</textarea></label>
            <label class="v2-field">End-Product Goal<textarea name="goal" rows="3" class="v2-textarea">${escAttr(ch.goal)}</textarea></label>
            <label class="v2-field">Plan &amp; Locked Decisions<textarea name="plan" rows="3" class="v2-textarea">${escAttr(ch.plan)}</textarea></label>
            <label class="v2-field">Explicit Non-Goals<textarea name="nonGoals" rows="2" class="v2-textarea">${escAttr(ch.nonGoals)}</textarea></label>
          `,
          onSubmit: async (fd) => {
            await reqJson(`/api/projects/${encodeURIComponent(proj.id)}/charter`, {
              method: 'POST',
              body: JSON.stringify({
                thesis: fd.get('thesis'),
                goal: fd.get('goal'),
                plan: fd.get('plan'),
                nonGoals: fd.get('nonGoals'),
                updatedBy: 'owner',
              }),
            });
            await refreshBrief(true);
            return 'Project brief saved';
          },
        });
      },
    }, hasContent ? 'Edit Brief' : '+ Write Brief');

    const grid = h('div', { class: 'health-kv-grid', style: 'margin-top:8px' });
    const sections = [
      ['Thesis & Problem', ch.thesis || 'No project thesis recorded yet.'],
      ['End-Product Vision', ch.goal || 'Not set yet.'],
      ['Plan & Decisions', ch.plan || 'Not set yet.'],
      ['Out of Scope (Guardrails)', ch.nonGoals || 'Not set yet.'],
    ];
    for (const [k, v] of sections) {
      grid.appendChild(
        h('div', { class: 'health-kv' },
          h('div', { class: 'muted', style: 'font-size:11px;text-transform:uppercase;letter-spacing:.05em;font-weight:700' }, k),
          h('div', { style: 'font-size:13px;line-height:1.45;margin-top:4px;white-space:pre-wrap' }, v),
        ),
      );
    }

    const arts = Array.isArray(ch.artifacts) ? ch.artifacts : [];
    const artWrap = arts.length
      ? h('div', { style: 'margin-top:12px' },
          h('div', { class: 'muted', style: 'font-size:11px;text-transform:uppercase;letter-spacing:.05em;font-weight:700;margin-bottom:6px' }, `Attached Research & Artifacts (${arts.length})`),
          h('div', { style: 'display:flex;flex-direction:column;gap:6px' },
            ...arts.map((a) =>
              h('div', { class: 'health-kv', style: 'padding:8px 11px' },
                h('strong', { style: 'font-size:13px' }, a.title),
                a.path ? h('span', { class: 'muted', style: 'font-size:11px;font-family:monospace;margin-left:8px' }, a.path) : null,
                a.summary ? h('div', { class: 'muted', style: 'font-size:12px;margin-top:2px' }, a.summary) : null,
              ),
            ),
          ),
        )
      : null;

    el.innerHTML = '';
    el.appendChild(
      h('details', { class: 'mc-card', open: hasContent ? 'open' : null },
        h('summary', { style: 'cursor:pointer;list-style:none;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap' },
          h('div', {},
            h('strong', { style: 'font-size:15px' }, `Project Charter & Context · ${proj.name}`),
            h('span', { class: 'muted', style: 'font-size:12px;margin-left:8px' },
              ch.updatedAt ? `Updated by ${ch.updatedBy || 'CTO'} · Auto-injected into every VP & Engineer run` : 'Grounding doc for CTO, VP & Engineers',
            ),
          ),
          editBtn,
        ),
        grid,
        artWrap,
      ),
    );
  }

  function renderFlowchart(data) {
    const el = document.getElementById('mc-flow');
    if (!el) return;
    const c = data.counts || {};
    const ref = data.refinery || {};
    const verified = ref.verifyStatus === 'passed' && ref.verifiedHead === ref.head;

    const stages = [
      { key: 'ready', label: 'Queued', count: c.queued || 0, sub: c.blocked ? `${c.blocked} waiting on deps` : 'Ready to pick', tone: c.queued ? 'accent' : 'neutral' },
      { key: 'in_progress', label: 'Building', count: c.inProgress || 0, sub: 'Isolated worktrees', tone: c.inProgress ? 'ok' : 'neutral' },
      { key: 'awaiting_review', label: 'Peer Review', count: c.inReview || 0, sub: 'Independent check', tone: c.inReview ? 'accent' : 'neutral' },
      { key: 'needs_lead', label: 'VP Triage', count: c.needsLead || 0, sub: 'Coach / split / rebase', tone: c.needsLead ? 'warn' : 'neutral' },
      { key: 'closed', label: 'Merged', count: c.merged || 0, sub: ref.head ? `wrkl/integration @ ${ref.head}` : 'Refinery queue', tone: c.merged ? 'ok' : 'neutral' },
      { key: 'closed', label: 'Prod Gate', count: verified ? 'GREEN' : ref.verifyStatus === 'running' ? 'TESTING' : ref.verifyStatus === 'failed' ? 'FIXING' : 'PENDING', sub: verified ? 'Ready for CTO & you' : 'Auto pnpm verify', tone: verified ? 'ok' : ref.verifyStatus === 'failed' ? 'warn' : 'neutral' },
    ];

    const arrow = () => h('div', { class: 'mc-flow-arrow', 'aria-hidden': 'true' }, '→');

    const row = h('div', { class: 'mc-flow-row' });
    stages.forEach((st, idx) => {
      if (idx > 0) row.appendChild(arrow());
      row.appendChild(
        h('button', {
          type: 'button',
          class: `mc-flow-node tone-${st.tone}`,
          onclick: () => jumpToCodeRoom(st.key),
          title: `Click to view ${st.label} tasks`,
        },
          h('div', { class: 'mc-flow-count' }, st.count),
          h('div', { class: 'mc-flow-label' }, st.label),
          h('div', { class: 'mc-flow-sub' }, st.sub),
        ),
      );
    });

    const sideCallouts = h('div', { class: 'mc-flow-side' });
    if (c.needsCto > 0) {
      sideCallouts.appendChild(
        h('button', { type: 'button', class: 'mc-side-pill', style: 'border-color:var(--accent);background:var(--accent-soft);color:var(--accent)', onclick: () => jumpToCodeRoom('needs_cto') },
          `⚡ ${c.needsCto} Handed to CTO`,
        ),
      );
    }
    if (c.needsHuman > 0) {
      sideCallouts.appendChild(
        h('button', { type: 'button', class: 'mc-side-pill warn', onclick: () => jumpToCodeRoom('needs_human') },
          `⚑ ${c.needsHuman} Waiting on Your Decision`,
        ),
      );
    }
    if (c.conflicts > 0) {
      sideCallouts.appendChild(
        h('button', { type: 'button', class: 'mc-side-pill warn', onclick: () => jumpToCodeRoom('all') },
          `⚠ ${c.conflicts} Merge Conflict(s) Being Resolved`,
        ),
      );
    }

    el.innerHTML = '';
    el.appendChild(
      h('div', { class: 'mc-card' },
        h('div', { class: 'mc-card-head' },
          h('div', {},
            h('h2', {}, 'How Your Code Moves to Production'),
            h('span', { class: 'muted', style: 'font-size:12px' }, 'Click any stage to inspect the tasks inside it.'),
          ),
          sideCallouts,
        ),
        row,
      ),
    );

    // Live Merge Queue (Refinery) transparency panel
    const fmtDur = (sec) => {
      if (sec == null) return '';
      const s = Number(sec) || 0;
      return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
    };
    const active = ref.activeJob || null;
    const activePid = window.__activeProjectId && window.__activeProjectId !== 'all' ? window.__activeProjectId : null;
    const queued = (ref.queue || []).filter((q) => !activePid || q.projectId === activePid);
    const waitingBehind = active ? queued.filter((q) => q.id !== active.taskId) : queued;
    const history = (ref.history || []).slice(0, 6);
    const phaseLabel = active
      ? (active.phase === 'typechecking' ? 'Running affected typecheck' : active.phase === 'merging' ? 'Merging into trunk' : active.phase === 'verifying' ? 'Running full verify' : 'Checking commit')
      : null;

    const mqBtn = h('button', {
      type: 'button',
      class: 'btn-ghost',
      style: 'padding:4px 10px;font-size:12px;border-radius:999px',
      disabled: Boolean(ref.running),
      onclick: async () => {
        if (typeof window.__confirmAction === 'function') {
          const ok = await window.__confirmAction({
            title: 'Trigger Refinery Merge Pass Now?',
            detail: 'Checks accepted PRs and runs git merge + affected typecheck on wrkl/integration.',
            confirmText: 'Run Merge Pass',
          });
          if (!ok) return;
        }
        mqBtn.disabled = true;
        mqBtn.textContent = 'Running…';
        try { await reqJson('/api/refinery/tick', { method: 'POST' }); await refreshBrief(true); } catch { /* ignore */ }
      },
    }, ref.running ? 'Running…' : 'Check Queue Now');

    const mqBody = [];
    if (active) {
      mqBody.push(
        h('div', { style: 'padding:10px 12px;border-radius:10px;background:rgba(37,99,235,0.06);border:1px solid rgba(37,99,235,0.22);margin-top:10px' },
          h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap' },
            h('strong', { style: 'font-size:13px' }, `Now: ${active.taskId} (${active.sha}) · ${phaseLabel}`),
            h('span', { class: 'pill ok' }, `Active · ${fmtDur(active.elapsedSec)} elapsed`),
          ),
          active.title ? h('div', { class: 'muted', style: 'font-size:12px;margin-top:3px' }, active.title) : null,
          h('div', { class: 'wl-mq-bar' }),
          active.lastOutputLine ? h('div', { style: 'font-family:monospace;font-size:11px;margin-top:6px;opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis' }, `↳ ${active.lastOutputLine}`) : null,
        ),
      );
    } else {
      mqBody.push(
        h('div', { class: 'muted', style: 'font-size:13px;margin-top:8px' },
          ref.lastMessage || `Idle — trunk ${ref.branch || 'wrkl/integration'} @ ${ref.head || 'HEAD'}.`,
        ),
      );
    }

    if (waitingBehind.length) {
      mqBody.push(
        h('div', { style: 'margin-top:10px' },
          h('div', { class: 'muted', style: 'font-size:11px;text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px' }, `Waiting in Merge Queue (${waitingBehind.length})`),
          ...waitingBehind.map((q, idx) => h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 8px;border-radius:8px;background:var(--surface-2,#f8fafc);margin-top:4px;font-size:12px' },
            h('span', {}, h('strong', {}, `#${idx + 1} ${q.id}`), ` · ${(q.title || '').slice(0, 72)}`),
            h('span', { class: 'muted', style: 'font-family:monospace;font-size:11px;flex-shrink:0' }, `${q.sha} · ${q.author}`),
          )),
        ),
      );
    }

    if (history.length) {
      mqBody.push(
        h('div', { style: 'margin-top:10px' },
          h('div', { class: 'muted', style: 'font-size:11px;text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px' }, 'Recent Merges & Gates'),
          ...history.map((ev) => {
            const ok = ev.outcome === 'merged';
            return h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px solid var(--border,#eef2f7);font-size:12px' },
              h('span', {},
                h('span', { class: `pill ${ok ? 'ok' : 'warn'}`, style: 'margin-right:6px;font-size:11px;padding:1px 7px' }, ok ? 'Merged' : ev.outcome === 'rolled_back' ? 'Rolled Back' : 'Conflict'),
                h('strong', {}, ev.taskId),
                ` · ${ev.summary || ''}`,
              ),
              h('span', { class: 'muted', style: 'font-family:monospace;font-size:11px;flex-shrink:0' }, `${ev.sha || ''} · ${fmtDur(ev.durationSec)} · ${fmtTime(ev.at)}`),
            );
          }),
        ),
      );
    }

    el.appendChild(
      h('div', { class: 'mc-card', style: 'margin-top:12px' },
        h('div', { class: 'mc-card-head' },
          h('div', {},
            h('h2', {}, 'Merge Queue (Refinery) · Live'),
            h('span', { class: 'muted', style: 'font-size:12px' }, `Branch ${ref.branch || 'wrkl/integration'} @ ${ref.head || 'HEAD'} · ${ref.pending || 0} waiting · ${ref.merged || 0} merged`),
          ),
          h('div', { style: 'display:flex;align-items:center;gap:8px' },
            h('span', { class: `pill ${active ? 'ok' : ''}` }, active ? 'Merging Now' : 'Idle'),
            mqBtn,
          ),
        ),
        ...mqBody,
      ),
    );

    // Watchdog (Deacon) Live Logs & Actions card
    const dec = data.deacon || null;
    if (dec) {
      const evs = (dec.recentEvents || []).slice(0, 8);
      const testAlertBtn = h('button', {
        type: 'button',
        class: 'btn-ghost',
        style: 'padding:4px 10px;font-size:12px;border-radius:999px',
        onclick: async () => {
          if (typeof window.__confirmAction === 'function') {
            const ok = await window.__confirmAction({
              title: 'Send Test Phone Alert?',
              detail: 'Fires an urgent test notification to your configured ntfy and Better Stack channels.',
              confirmText: 'Send Test Alert',
            });
            if (!ok) return;
          }
          testAlertBtn.disabled = true;
          testAlertBtn.textContent = 'Sending…';
          try {
            await reqJson('/api/alerts/test', { method: 'POST', body: JSON.stringify({ severity: 'urgent', title: 'Workloom Watchdog Test', body: 'Manual test alert triggered from Mission Control.' }) });
            testAlertBtn.textContent = 'Alert Sent ✓';
            setTimeout(() => { testAlertBtn.textContent = 'Test Phone Alert'; testAlertBtn.disabled = false; }, 2500);
          } catch {
            testAlertBtn.textContent = 'Failed';
            setTimeout(() => { testAlertBtn.textContent = 'Test Phone Alert'; testAlertBtn.disabled = false; }, 2500);
          }
        },
      }, 'Test Phone Alert');

      el.appendChild(
        h('div', { class: 'mc-card', style: 'margin-top:12px' },
          h('div', { class: 'mc-card-head' },
            h('div', {},
              h('h2', {}, 'Watchdog (Deacon) · Live Logs & Actions'),
              h('span', { class: 'muted', style: 'font-size:12px' },
                `Patrol ${dec.lastPatrolAt ? fmtTime(dec.lastPatrolAt) : '—'} · Hygiene ${dec.lastHygieneAt ? fmtTime(dec.lastHygieneAt) : '—'} · Disk ${dec.diskPct != null ? dec.diskPct + '%' : '—'}`,
              ),
            ),
            h('div', { style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap' },
              h('span', { class: `pill ${dec.active ? 'ok' : 'warn'}` }, dec.active ? 'Patrolling (60s)' : 'Paused'),
              testAlertBtn,
            ),
          ),
          evs.length
            ? h('div', { class: 'wl-log', style: 'margin-top:10px;max-height:220px;overflow:auto' },
                ...evs.map((ev) => {
                  const isAlert = ev.severity === 'alert' || ev.severity === 'error';
                  return h('div', { class: `wl-log-line ${isAlert ? 'is-warn' : 'is-ok'}`, style: 'display:flex;justify-content:space-between;gap:10px;padding:5px 8px;border-bottom:1px solid rgba(255,255,255,0.04)' },
                    h('span', {},
                      h('strong', { style: 'margin-right:6px' }, `[${String(ev.severity || 'info').toUpperCase()}]`),
                      ev.workerId ? h('span', { style: 'color:#7DD3FC;margin-right:6px' }, `${ev.workerId}${ev.taskId ? ' · ' + ev.taskId : ''}`) : null,
                      ev.summary || '',
                    ),
                    h('span', { class: 'muted', style: 'flex-shrink:0;font-size:11px' }, fmtTime(ev.at)),
                  );
                }),
              )
            : h('div', { class: 'muted', style: 'font-size:12.5px;margin-top:8px' }, 'No Watchdog interventions recorded yet — all agents running cleanly.'),
        ),
      );
    }
  }

  function renderStuckRadar(data) {
    const el = document.getElementById('mc-stuck');
    if (!el) return;
    const items = data.stuck || [];
    el.innerHTML = '';

    if (!items.length) {
      el.appendChild(
        h('div', { class: 'mc-card mc-calm-ok' },
          h('strong', {}, '✓ Nothing is stuck right now'),
          h('span', { class: 'muted', style: 'font-size:13px;margin-left:8px' }, 'Every active task and agent is moving cleanly.'),
        ),
      );
      return;
    }

    const list = h('div', { class: 'mc-stuck-grid' });
    for (const item of items) {
      const actions = h('div', { style: 'display:flex;gap:8px;margin-top:10px;flex-wrap:wrap' });
      const askBtn = h('button', {
        type: 'button',
        class: 'btn-primary',
        style: 'padding:5px 11px;font-size:12px',
        onclick: async () => {
          askBtn.disabled = true;
          askBtn.textContent = 'Notifying CTO…';
          try {
            if (item.taskId) {
              await reqJson(`/api/mcp/tasks/${encodeURIComponent(item.taskId)}/hand-cto`, {
                method: 'POST',
                body: JSON.stringify({ notes: `Owner handed ${item.taskId} to CTO (${item.kind}): ${item.summary}` }),
              });
            } else {
              await sendMail({
                to: 'antigravity',
                taskId: null,
                type: 'OWNER_NOTE',
                body: `[OWNER_REQUEST] Please check ${item.title} (${item.kind}): ${item.summary}`,
              });
            }
            askBtn.textContent = 'Handed to CTO ✓';
            await refreshBrief(true);
          } catch {
            askBtn.textContent = 'Retry Ask CTO';
            askBtn.disabled = false;
          }
        },
      }, 'Ask CTO to Handle');
      actions.appendChild(askBtn);

      if (item.taskId && item.suggestedAction === 'coach') {
        const retryBtn = h('button', {
          type: 'button',
          class: 'btn-secondary',
          style: 'padding:5px 11px;font-size:12px',
          onclick: async () => {
            retryBtn.disabled = true;
            retryBtn.textContent = 'Sending…';
            try {
              await reqJson(`/api/mcp/tasks/${encodeURIComponent(item.taskId)}/coach`, {
                method: 'POST',
                body: JSON.stringify({ notes: 'Founder requested one more focused pass to resolve remaining feedback.', extraRetries: 2 }),
              });
              await refreshBrief(true);
            } finally {
              retryBtn.disabled = false;
            }
          },
        }, 'Give +2 Retries');
        actions.appendChild(retryBtn);
      }

      list.appendChild(
        h('div', { class: `mc-stuck-card sev-${item.severity}` },
          h('div', { style: 'display:flex;justify-content:space-between;gap:8px;align-items:center' },
            h('span', { class: 'pill warn' }, item.kind),
            item.taskId ? h('span', { class: 'muted', style: 'font-size:11px;font-family:monospace' }, item.taskId) : null,
          ),
          h('strong', { style: 'display:block;margin-top:6px;font-size:14px' }, item.title),
          h('p', { class: 'muted', style: 'margin:4px 0 0;font-size:12.5px' }, item.summary),
          actions,
        ),
      );
    }

    el.appendChild(
      h('div', { class: 'mc-card' },
        h('div', { class: 'mc-card-head' },
          h('div', {},
            h('h2', {}, `Attention & Stuck Radar (${items.length})`),
            h('span', { class: 'muted', style: 'font-size:12px' }, 'Anything waiting on a human decision, conflicted, or running unusually long.'),
          ),
        ),
        list,
      ),
    );
  }

  function renderTeamOrg(data) {
    const el = document.getElementById('mc-team');
    if (!el) return;
    const agents = data.agents || [];
    el.innerHTML = '';

    const groups = [
      { title: 'Leadership (Strategy & Triage)', keys: ['cto', 'vp'] },
      { title: 'Engineering Crew (Parallel Builders & Reviewers)', keys: ['primary', 'bravo', 'charlie', 'delta', 'echo'] },
      { title: 'Integration & Release Gate', keys: ['refinery'] },
    ];

    const wrap = h('div', { class: 'mc-card' },
      h('div', { class: 'mc-card-head' },
        h('div', {},
          h('h2', {}, 'Your AI Engineering Organization'),
          h('span', { class: 'muted', style: 'font-size:12px' }, 'Click any team member to read their live commentary, action stream, and personal inbox.'),
        ),
      ),
    );

    for (const grp of groups) {
      const members = grp.keys.map((k) => agents.find((a) => a.key === k)).filter(Boolean);
      if (!members.length) continue;
      wrap.appendChild(h('div', { class: 'mc-org-group-label' }, grp.title));
      const grid = h('div', { class: 'mc-org-grid' });
      for (const a of members) {
        const dotCls = a.status === 'working' || a.status === 'ready' ? 'dot-ok' : a.status === 'attention' || a.status === 'backoff' ? 'dot-warn' : a.status === 'stopped' ? 'dot-off' : 'dot-idle';
        grid.appendChild(
          h('button', {
            type: 'button',
            class: `mc-agent-card tier-${a.tier.toLowerCase()}`,
            onclick: () => openAgentDrawer(a.key),
          },
            h('div', { class: 'mc-agent-top' },
              h('div', { style: 'display:flex;align-items:center;gap:8px' },
                h('span', { class: `mc-dot ${dotCls}` }),
                h('strong', { style: 'font-size:14px' }, a.name),
              ),
              h('div', { style: 'display:flex;gap:5px;align-items:center' },
                a.unreadCount > 0 ? h('span', { class: 'mc-unread-badge' }, `${a.unreadCount} mail`) : null,
                h('span', { class: 'pill', style: 'font-size:11px' }, a.statusLabel),
              ),
            ),
            h('div', { class: 'muted', style: 'font-size:11px;margin-top:2px' }, `${a.subtitle} · ${a.model}`),
            h('p', { class: 'mc-agent-commentary' }, a.commentary),
            h('div', { class: 'mc-agent-foot' },
              a.activeTask
                ? h('span', { class: `pill ${a.activeTask.mode === 'reviewing' ? 'warn' : 'ok'}`, style: 'font-size:11px' },
                    a.activeTask.mode === 'cto' ? `Handed to CTO · ${a.activeTask.id}` : a.activeTask.mode === 'reviewing' ? `Reviewing ${a.activeTask.id}` : `Building ${a.activeTask.id}`,
                  )
                : h('span', { class: 'muted', style: 'font-size:11px' }, `Merged: ${a.stats.mergedCount} · Reviewed: ${a.stats.reviewedCount}`),
              h('span', { class: 'mc-link-hint' }, 'Open dossier →'),
            ),
          ),
        );
      }
      wrap.appendChild(grid);
    }

    el.appendChild(wrap);
  }

  function renderTimelineAndMailroom(data) {
    const el = document.getElementById('mc-timeline-mail');
    if (!el) return;
    el.innerHTML = '';

    // Left: 15-Minute Commentary Timeline
    const digests = data.digests || [];
    const capBtn = h('button', {
      type: 'button',
      class: 'btn-secondary',
      style: 'padding:4px 10px;font-size:12px',
      onclick: async () => {
        capBtn.disabled = true;
        capBtn.textContent = 'Capturing…';
        try {
          await reqJson('/api/brief/digest', { method: 'POST' });
          await refreshBrief(true);
        } finally {
          capBtn.disabled = false;
          capBtn.textContent = 'Capture Update Now';
        }
      },
    }, 'Capture Update Now');

    const tlList = h('div', { class: 'mc-timeline' });
    if (!digests.length) {
      tlList.appendChild(h('p', { class: 'muted', style: 'font-size:13px' }, 'First 15-minute update will appear shortly.'));
    } else {
      for (const d of digests) {
        tlList.appendChild(
          h('div', { class: 'mc-tl-item' },
            h('div', { class: 'mc-tl-time' }, fmtTime(d.at)),
            h('div', { class: 'mc-tl-body' },
              h('ul', { class: 'mc-tl-bullets' }, ...(d.notes || []).map((n) => h('li', {}, n))),
            ),
          ),
        );
      }
    }

    const timelineCard = h('div', { class: 'mc-card' },
      h('div', { class: 'mc-card-head' },
        h('div', {},
          h('h2', {}, '15-Minute Factory Updates'),
          h('span', { class: 'muted', style: 'font-size:12px' }, 'Plain-English narrative snapshots recorded every 15 minutes.'),
        ),
        capBtn,
      ),
      tlList,
    );

    // Right: 2-Pane Agent Mailroom
    const agents = data.agents || [];
    const currentAgent = agents.find((a) => a.agentId === selectedMailAgent) || agents[1] || agents[0];
    const rail = h('div', { class: 'mc-mail-rail' });
    for (const a of agents) {
      const totalMsgs = (a.inbox?.length || 0) + (a.sent?.length || 0);
      rail.appendChild(
        h('button', {
          type: 'button',
          class: `mc-mail-rail-btn ${currentAgent && a.agentId === currentAgent.agentId ? 'active' : ''}`,
          onclick: () => { selectedMailAgent = a.agentId; renderTimelineAndMailroom(briefData); },
        },
          h('span', {}, a.name),
          a.unreadCount > 0
            ? h('span', { class: 'mc-unread-badge' }, a.unreadCount)
            : h('span', { class: 'muted', style: 'font-size:11px' }, totalMsgs),
        ),
      );
    }

    const pane = h('div', { class: 'mc-mail-pane' });
    if (currentAgent) {
      const combined = [
        ...(currentAgent.inbox || []).map((m) => ({ ...m, _dir: 'in' })),
        ...(currentAgent.sent || []).map((m) => ({ ...m, _dir: 'out' })),
      ].sort((a, b) => Date.parse(b.at || 0) - Date.parse(a.at || 0)).slice(0, 20);

      pane.appendChild(
        h('div', { style: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:8px' },
          h('strong', { style: 'font-size:13px' }, `${currentAgent.name}’s Inbox & Sent`),
          h('span', { class: 'muted', style: 'font-size:11px' }, `${currentAgent.inbox.length} received · ${currentAgent.sent.length} sent`),
        ),
      );
      if (!combined.length) {
        pane.appendChild(h('p', { class: 'muted', style: 'font-size:12.5px' }, `No messages for ${currentAgent.name} yet.`));
      } else {
        for (const m of combined) {
          const tag = MAIL_TYPE_LABELS[m.type] || MAIL_TYPE_LABELS.MAIL;
          pane.appendChild(
            h('div', { class: `mc-mail-msg dir-${m._dir}` },
              h('div', { class: 'mc-mail-msg-head' },
                h('span', { class: `mc-tag ${tag.cls}` }, tag.text),
                h('strong', { style: 'font-size:12px' }, m._dir === 'in' ? `From ${m.from}` : `To ${m.to}`),
                m.taskId ? h('span', { class: 'muted', style: 'font-size:11px;font-family:monospace' }, m.taskId) : null,
                h('span', { class: 'muted', style: 'font-size:11px;margin-left:auto' }, fmtTime(m.at)),
              ),
              h('div', { class: 'mc-mail-msg-body' }, typeof window.__renderMarkdown === 'function' ? window.__renderMarkdown(m.body || '') : (m.body || '')),
            ),
          );
        }
      }
    }

    const mailroomCard = h('div', { class: 'mc-card' },
      h('div', { class: 'mc-card-head' },
        h('div', {},
          h('h2', {}, 'Agent Mailroom'),
          h('span', { class: 'muted', style: 'font-size:12px' }, 'Every agent’s personal inbox and sent messages.'),
        ),
      ),
      h('div', { class: 'mc-mailroom' }, rail, pane),
    );

    el.appendChild(h('div', { class: 'mc-two-col' }, timelineCard, mailroomCard));
  }

  function renderStoryProgress(data) {
    const el = document.getElementById('mc-stories');
    if (!el) return;
    const stories = data.stories || [];
    el.innerHTML = '';

    const list = h('div', { class: 'mc-story-grid' });
    for (const s of stories) {
      list.appendChild(
        h('div', { class: 'mc-story-card' },
          h('div', { style: 'display:flex;justify-content:space-between;gap:8px;align-items:flex-start' },
            h('strong', { style: 'font-size:14px' }, s.title),
            h('span', { class: `pill ${s.percent === 100 ? 'ok' : 'warn'}`, style: 'flex-shrink:0' }, `${s.closed}/${s.total} · ${s.percent}%`),
          ),
          h('div', { class: 'mc-progress-track' },
            h('div', { class: 'mc-progress-fill', style: `width:${s.percent}%` }),
          ),
          h('div', { class: 'muted', style: 'font-size:12px;margin-top:6px' },
            `${s.merged} merged into integration${s.active ? ` · ${s.active} active now` : ''}`,
          ),
        ),
      );
    }

    el.appendChild(
      h('div', { class: 'mc-card' },
        h('div', { class: 'mc-card-head' },
          h('div', {},
            h('h2', {}, 'Feature Story Progress'),
            h('span', { class: 'muted', style: 'font-size:12px' }, 'High-level completion across every epic on the board.'),
          ),
        ),
        list,
      ),
    );
  }

  function openAgentDrawer(key) {
    drawerAgentKey = key;
    drawerTab = 'overview';
    renderAgentDrawer();
  }

  function closeAgentDrawer() {
    drawerAgentKey = null;
    const d = document.getElementById('mc-drawer-backdrop');
    if (d) d.style.display = 'none';
  }

  async function renderAgentDrawer() {
    const backdrop = document.getElementById('mc-drawer-backdrop');
    const panel = document.getElementById('mc-drawer-panel');
    if (!backdrop || !panel || !drawerAgentKey || !briefData) return;
    const a = (briefData.agents || []).find((x) => x.key === drawerAgentKey);
    if (!a) return;

    backdrop.style.display = 'flex';
    panel.innerHTML = '';

    const closeBtn = h('button', { type: 'button', class: 'icon-btn', onclick: closeAgentDrawer, 'aria-label': 'Close drawer' }, '✕');
    const header = h('div', { class: 'mc-drawer-head' },
      h('div', {},
        h('div', { style: 'display:flex;align-items:center;gap:8px' },
          h('h2', { style: 'margin:0;font-size:18px' }, a.name),
          h('span', { class: 'pill ok' }, a.statusLabel),
        ),
        h('div', { class: 'muted', style: 'font-size:12px;margin-top:2px' }, `${a.subtitle} · ${a.model} · Last seen ${a.lastSeenAge}`),
      ),
      closeBtn,
    );

    const tabs = h('div', { class: 'tabs', style: 'margin:12px 0' },
      h('button', { type: 'button', class: `tab ${drawerTab === 'overview' ? 'active' : ''}`, onclick: () => { drawerTab = 'overview'; renderAgentDrawer(); } }, 'Commentary'),
      h('button', { type: 'button', class: `tab ${drawerTab === 'mail' ? 'active' : ''}`, onclick: () => { drawerTab = 'mail'; renderAgentDrawer(); } }, `Mailbox (${(a.inbox?.length || 0) + (a.sent?.length || 0)})`),
      a.workerId ? h('button', { type: 'button', class: `tab ${drawerTab === 'logs' ? 'active' : ''}`, onclick: () => { drawerTab = 'logs'; renderAgentDrawer(); } }, 'Technical Logs') : null,
    );

    const body = h('div', { class: 'mc-drawer-body' });

    if (drawerTab === 'overview') {
      body.appendChild(
        h('div', { class: 'mc-commentary-box' },
          h('span', { class: 'eyebrow' }, 'What they are doing right now'),
          h('p', { style: 'margin:6px 0 0;font-size:14px;line-height:1.55' }, a.commentary),
        ),
      );

      if (a.steps?.length) {
        body.appendChild(h('h3', { style: 'font-size:13px;margin:16px 0 8px' }, 'Recent Step-by-Step Activity'));
        body.appendChild(h('ol', { class: 'mc-step-list' }, ...a.steps.map((s) => h('li', {}, s))));
      }

      body.appendChild(
        h('div', { class: 'mc-stat-row' },
          h('div', { class: 'mc-stat-box' }, h('strong', {}, a.stats.authoredCount), h('span', { class: 'muted' }, 'Tasks Built')),
          h('div', { class: 'mc-stat-box' }, h('strong', {}, a.stats.mergedCount), h('span', { class: 'muted' }, 'Merged')),
          h('div', { class: 'mc-stat-box' }, h('strong', {}, a.stats.reviewedCount), h('span', { class: 'muted' }, 'PRs Reviewed')),
        ),
      );

      if (a.workerId) {
        const ctrlBtn = h('button', {
          type: 'button',
          class: a.enabled ? 'btn-secondary' : 'btn-primary',
          style: 'margin-top:14px',
          onclick: async () => {
            const _act = a.enabled ? 'OFF' : 'ON';
            const _warn = a.enabled && a.state === 'working' ? '\n\nWARNING: This agent is currently in the middle of a task!' : '';
            if (!window.confirm(`Do you really want to turn ${a.name} ${_act}?${_warn}`)) return;
            ctrlBtn.disabled = true;
            await reqJson(`/api/workers/${encodeURIComponent(a.workerId)}/${a.enabled ? 'stop' : 'start'}`, { method: 'POST' });
            await refreshBrief(true);
          },
        }, a.enabled ? `Turn ${a.name} Off` : `Turn ${a.name} On`);
        body.appendChild(ctrlBtn);
      }
    } else if (drawerTab === 'mail') {
      const inp = h('input', { type: 'text', class: 'mc-input', placeholder: `Send a direct note or clarification to ${a.name}…` });
      const btn = h('button', { type: 'submit', class: 'btn-primary', style: 'padding:7px 12px;font-size:12px' }, 'Send');
      const form = h('form', {
        style: 'display:flex;gap:8px;margin-bottom:14px',
        onsubmit: async (ev) => {
          ev.preventDefault();
          if (!inp.value.trim()) return;
          btn.disabled = true;
          try {
            await sendMail({ to: a.agentId, body: inp.value.trim(), type: 'OWNER_NOTE' });
            inp.value = '';
          } finally {
            btn.disabled = false;
          }
        },
      }, inp, btn);
      body.appendChild(form);

      const combined = [
        ...(a.inbox || []).map((m) => ({ ...m, _dir: 'in' })),
        ...(a.sent || []).map((m) => ({ ...m, _dir: 'out' })),
      ].sort((x, y) => Date.parse(y.at || 0) - Date.parse(x.at || 0));

      if (!combined.length) {
        body.appendChild(h('p', { class: 'muted', style: 'font-size:13px' }, `No messages in ${a.name}’s mailbox yet.`));
      } else {
        for (const m of combined) {
          const tag = MAIL_TYPE_LABELS[m.type] || MAIL_TYPE_LABELS.MAIL;
          body.appendChild(
            h('div', { class: `mc-mail-msg dir-${m._dir}` },
              h('div', { class: 'mc-mail-msg-head' },
                h('span', { class: `mc-tag ${tag.cls}` }, tag.text),
                h('strong', { style: 'font-size:12px' }, m._dir === 'in' ? `From ${m.from}` : `To ${m.to}`),
                m.taskId ? h('span', { class: 'muted', style: 'font-size:11px;font-family:monospace' }, m.taskId) : null,
                h('span', { class: 'muted', style: 'font-size:11px;margin-left:auto' }, fmtTime(m.at)),
              ),
              h('div', { class: 'mc-mail-msg-body' }, typeof window.__renderMarkdown === 'function' ? window.__renderMarkdown(m.body || '') : (m.body || '')),
            ),
          );
        }
      }
    } else if (drawerTab === 'logs' && a.workerId) {
      const pre = h('pre', { class: 'mc-raw-log' }, 'Loading technical logs…');
      body.appendChild(pre);
      try {
        const res = await reqJson(`/api/workers/${encodeURIComponent(a.workerId)}/log?lines=120`);
        pre.textContent = (res.lines || []).join('\n') || '(No log lines yet)';
        pre.scrollTop = pre.scrollHeight;
      } catch (err) {
        pre.textContent = `Could not load logs: ${err.message}`;
      }
    }

    panel.appendChild(header);
    panel.appendChild(tabs);
    panel.appendChild(body);
  }

  function isTypingIn(id) {
    const el = document.getElementById(id);
    if (!el) return false;
    const ae = document.activeElement;
    if (ae && el.contains(ae) && ["INPUT", "TEXTAREA", "SELECT"].includes(ae.tagName)) return true;
    for (const inp of el.querySelectorAll("input, textarea")) {
      if (inp.value && inp.value.trim().length > 0) return true;
    }
    return false;
  }
  async function refreshBrief(force = false) {
    try {
      const pid = window.__activeProjectId || 'all';
      const [briefRes, fleetRes] = await Promise.all([
        reqJson(`/api/brief?projectId=${encodeURIComponent(pid)}`),
        reqJson(`/api/fleet?projectId=${encodeURIComponent(pid)}`).catch(() => null),
      ]);
      briefData = briefRes;
      fleetData = fleetRes;
      if (!userPickedProject && fleetData?.fleet?.mode === 'focus' && fleetData.fleet.focusProjectId && window.__activeProjectId !== fleetData.fleet.focusProjectId) {
        window.__activeProjectId = fleetData.fleet.focusProjectId;
        try { localStorage.setItem('wl-active-project', window.__activeProjectId); } catch {}
        const [b2, f2] = await Promise.all([
          reqJson(`/api/brief?projectId=${encodeURIComponent(window.__activeProjectId)}`),
          reqJson(`/api/fleet?projectId=${encodeURIComponent(window.__activeProjectId)}`).catch(() => fleetData),
        ]);
        briefData = b2;
        fleetData = f2;
        if (typeof window.__refreshStudioWorkers === 'function') window.__refreshStudioWorkers();
        if (typeof window.__refreshInbox === 'function') window.__refreshInbox();
      }
      syncProjectSelector(briefData.projects || []);
      if (force || !isTypingIn('mc-pulse')) renderExecutivePulse(briefData);
      renderCharter(briefData);
      renderFlowchart(briefData);
      renderStuckRadar(briefData);
      renderTeamOrg(briefData);
      renderTimelineAndMailroom(briefData);
      renderStoryProgress(briefData);
      if (drawerAgentKey && (force || !isTypingIn('mc-drawer-panel'))) renderAgentDrawer();
    } catch { /* retry on next poll */ }
  }

  function syncProjectSelector(projects) {
    const sel = document.getElementById('project-select');
    if (!sel || !Array.isArray(projects) || !projects.length) return;
    const cur = window.__activeProjectId || 'all';
    const sig = projects.map((p) => p.id).join(',');
    if (sel.dataset.sig === sig) { sel.value = cur; return; }
    sel.dataset.sig = sig;
    sel.innerHTML = '';
    sel.appendChild(h('option', { value: 'all' }, 'All Projects'));
    for (const p of projects) {
      sel.appendChild(h('option', { value: p.id }, p.name));
    }
    sel.value = cur;
  }

  window.__refreshBrief = () => { try { refreshBrief(false); } catch {} };
  document.addEventListener('DOMContentLoaded', () => {
    const pSel = document.getElementById('project-select');
    if (pSel) {
      pSel.addEventListener('change', () => {
        userPickedProject = true;
        window.__activeProjectId = pSel.value;
        try { localStorage.setItem('wl-active-project', pSel.value); } catch {}
        refreshBrief(true);
        if (typeof window.__refreshStudioWorkers === 'function') window.__refreshStudioWorkers();
        if (typeof window.__refreshInbox === 'function') window.__refreshInbox();
      });
    }
    const newProjBtn = document.getElementById('new-project-btn');
    if (newProjBtn) {
      newProjBtn.addEventListener('click', () => {
        window.wrklUI?.openDrawer({
          title: 'Create Project Workspace',
          subtitle: 'Isolate reports, product specs, and engineering tasks under a dedicated project.',
          submitLabel: 'Create Project',
          bodyHtml: `
            <label class="v2-field">Project Name<input name="name" required class="v2-input" placeholder="e.g. Growth Engine, Mobile App" /></label>
            <label class="v2-field">Allowed Repo Paths (comma-separated)<input name="paths" class="v2-input" placeholder="e.g. app-packages/billing/, apps/mobile/" /></label>
          `,
          onSubmit: async (fd) => {
            const res = await reqJson('/api/projects', {
              method: 'POST',
              body: JSON.stringify({ name: String(fd.get('name') || '').trim(), allowedPaths: String(fd.get('paths') || '') }),
            });
            window.__activeProjectId = res.project.id;
            await refreshBrief(true);
            if (typeof window.__refreshStudioWorkers === 'function') window.__refreshStudioWorkers();
            return `Created project "${res.project.name}"`;
          },
        });
      });
    }
    const bd = document.getElementById('mc-drawer-backdrop');
    if (bd) bd.addEventListener('click', (e) => { if (e.target === bd) closeAgentDrawer(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAgentDrawer(); });
    refreshBrief();
    setInterval(refreshBrief, 10_000);
  });
})();
