/* Executive & Consultant Workloom Meet Control Pane
 * - Studio Dashboard acts as a clean Executive Control Pane while the live voice/video meeting
 *   runs inside Workloom Meet (either your real `meet.useworkloom.com/<code>` call OR Studio's
 *   full-screen `/meet/<code>` room on `wss://live.useworkloom.com`).
 * - Each AI advisor (Consultant CPO · Coral, Consultant CTO · Verse, Managing Partner · Ash) joins
 *   LiveKit on the server as its OWN REAL participant, hears both CEO & peer AIs, auto-mutes after
 *   speaking, honors host Mute & "stay quiet", and uses native Workloom Meet tools (Polls, Q&A,
 *   Shared PDFs / Slide Decks, Chat, Breakout Rooms).
 */
(() => {
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const SVG = {
    meet: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="margin-right:6px;vertical-align:-2px"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>',
    back: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="margin-right:5px;vertical-align:-2px"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>',
    ext: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="margin-left:5px;vertical-align:-2px"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
  };

  const ROLE_META = {
    consultant_partner: { short: 'Managing Partner', voice: 'ash', badge: 'SCQA & Scoping · Sandbox', accent: '#1E293B' },
    consultant_cpo: { short: 'Consultant CPO', voice: 'coral', badge: 'Product & UX · Sandbox', accent: '#4450BE' },
    consultant_cto: { short: 'Consultant CTO', voice: 'verse', badge: 'Tech & Architecture · Sandbox', accent: '#0F766E' },
    cpo: { short: 'My CPO', voice: 'coral', badge: 'Active Team · Product', accent: '#4450BE' },
    cto: { short: 'My CTO', voice: 'verse', badge: 'Active Team · Engineering', accent: '#0F766E' },
  };

  let callMode = 'consult'; // 'consult' | 'team'
  let callFormat = 'roundtable'; // 'roundtable' | 'partner' | 'cpo' | 'cto'
  let attachedCaseId = null;
  let kickoffContextHint = '';
  let kickoffSelectedPersonas = null;
  let activeRoomCode = null;
  let activeRoomState = null;
  let panePollTimer = null;
  let panePollGen = 0;

  function stopPanePoll() {
    panePollGen += 1;
    if (panePollTimer) { clearTimeout(panePollTimer); panePollTimer = null; }
  }

  function activeProjectId() {
    const sel = document.getElementById('project-select');
    const v = sel?.value || 'all';
    return v === 'all' ? null : v;
  }

  function selectedRoles() {
    if (callMode === 'consult') {
      if (callFormat === 'roundtable') return ['consultant_cpo', 'consultant_cto'];
      if (callFormat === 'partner') return ['consultant_partner'];
      return [callFormat === 'cto' ? 'consultant_cto' : 'consultant_cpo'];
    }
    if (callFormat === 'roundtable') return ['cpo', 'cto'];
    return [callFormat === 'cto' ? 'cto' : 'cpo'];
  }

  async function apiPost(path, body) {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
    return res.json();
  }

  function setStatusMsg(text, tone = 'info') {
    const el = document.getElementById('live-control-status');
    if (!el) return;
    el.textContent = text;
    el.style.color = tone === 'err' ? 'var(--v2-bad)' : tone === 'ok' ? 'var(--v2-good)' : 'var(--v2-muted)';
  }

  function renderActiveRoomPanel() {
    const slot = document.getElementById('live-active-pane');
    if (!slot) return;
    const s = activeRoomState;
    if (!s || !activeRoomCode) {
      slot.style.display = 'none';
      slot.innerHTML = '';
      return;
    }

    const meetHref = s.isExternalMeet ? s.externalMeetUrl : `/meet/${encodeURIComponent(s.roomCode)}`;
    const quiet = Boolean(s.roomQuiet);
    slot.style.display = 'block';
    slot.innerHTML = `
      <div class="panel" style="padding:18px;margin-bottom:16px;border-color:var(--v2-accent)">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px">
          <div>
            <span class="eyebrow" style="color:var(--v2-good)">LIVE IN WORKLOOM MEET · ROOM ${esc(s.roomCode)}</span>
            <h2 style="margin:3px 0 0;font-size:18px">Executive Meeting Control Pane</h2>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <a class="btn-primary" href="${esc(meetHref)}" target="_blank" rel="noopener" style="text-decoration:none;padding:9px 16px">${SVG.meet}Open Meeting Room${SVG.ext}</a>
            <button class="btn-secondary" id="ctrl-copy-url" type="button" style="font-size:12px;padding:8px 12px">Copy Invite Link</button>
          </div>
        </div>

        <div class="v2-speakers-row" style="margin-bottom:14px">
          ${(s.agents || []).map((a) => `
            <div class="v2-speaker-card ${a.speaking ? 'is-speaking' : ''} ${a.hasFloor ? 'has-floor' : ''}" style="flex:1 1 240px">
              <div class="v2-speaker-dot" style="background:${esc(a.accent || '#4450BE')}"></div>
              <div style="min-width:0;flex:1">
                <div style="font-weight:600;font-size:13.5px">${esc(a.name)}</div>
                <div class="muted" style="font-size:11.5px">
                  ${a.speaking ? 'Speaking live' : (a.mutedByHost || quiet) ? 'Muted by Host' : a.muted ? 'Self-Muted · Listening' : 'Listening'}${a.hasFloor ? ' · Has Floor' : ''}
                </div>
              </div>
              <div style="display:flex;gap:6px">
                <button class="btn-secondary ctrl-agent-btn" data-act="${(a.mutedByHost || quiet) ? 'unmute_agent' : 'mute_agent'}" data-role="${esc(a.role)}" type="button" style="font-size:11.5px;padding:5px 9px">${(a.mutedByHost || quiet) ? 'Unmute' : 'Mute'}</button>
                <button class="btn-secondary ctrl-agent-btn" data-act="give_floor" data-role="${esc(a.role)}" type="button" style="font-size:11.5px;padding:5px 9px">Give Floor</button>
              </div>
            </div>
          `).join('')}
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding:12px 0;border-top:1px solid var(--v2-line);border-bottom:1px solid var(--v2-line);margin-bottom:14px">
          <button class="btn-secondary" id="ctrl-quiet-btn" type="button" style="font-size:12px;padding:7px 12px;${quiet ? 'border-color:var(--v2-accent);color:var(--v2-accent-ink)' : 'color:var(--v2-warn)'}">${quiet ? 'Resume AI Advisors' : 'Stay Quiet (Mute All AI)'}</button>
          ${(s.agents || []).length > 1 ? `<button class="btn-secondary" id="ctrl-debate-btn" type="button" style="font-size:12px;padding:7px 12px">CPO ↔ CTO Orderly Debate</button>` : ''}
          <button class="btn-secondary" id="ctrl-poll-btn" type="button" style="font-size:12px;padding:7px 12px">+ Launch Poll in Meet</button>
          <button class="btn-secondary" id="ctrl-pdf-btn" type="button" style="font-size:12px;padding:7px 12px">Share PDF / Brief in Meet</button>
          <button class="btn-secondary" id="ctrl-bo-btn" type="button" style="font-size:12px;padding:7px 12px">+ Create Breakout Room</button>
          <div style="margin-left:auto;display:flex;gap:8px;flex-wrap:wrap">
            ${s.sandbox && !attachedCaseId ? `<button class="btn-primary" id="ctrl-stop-research" type="button" style="font-size:12px;padding:7px 12px;background:var(--v2-good) !important">End &amp; Launch MBB Research →</button>` : ''}
            ${s.sandbox && attachedCaseId ? `<button class="btn-primary" id="ctrl-stop-rebake" type="button" style="font-size:12px;padding:7px 12px;background:var(--v2-good) !important">End &amp; Re-Bake ${esc(attachedCaseId)} →</button>` : ''}
            <button class="btn-secondary" id="ctrl-stop-memo" type="button" style="font-size:12px;padding:7px 12px;color:var(--v2-bad)">End Call &amp; Save Memo</button>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1.35fr 1fr;gap:14px" class="v2-grid-2">
          <div>
            <strong style="font-size:12.5px;display:block;margin-bottom:6px">Real-Time Speaker-Attributed Transcript (${(s.transcript || []).length})</strong>
            <div style="height:210px;overflow:auto;padding:10px;border-radius:8px;background:var(--v2-sunken);border:1px solid var(--v2-line);font-size:12.5px;line-height:1.5">
              ${(s.transcript || []).length ? s.transcript.map((t) => `
                <div style="margin-bottom:6px;color:${t.kind === 'system' ? 'var(--v2-warn)' : t.kind === 'tool' ? 'var(--v2-good)' : 'var(--v2-ink)'}">
                  <strong style="margin-right:6px">${esc(t.speaker)}:</strong>${esc(t.text)}
                </div>
              `).join('') : '<div class="muted">Join the Workloom Meet tab above and speak — live speaker-labeled transcripts appear here automatically.</div>'}
            </div>
          </div>
          <div>
            <strong style="font-size:12.5px;display:block;margin-bottom:6px">Native Meet Polls, Shared PDFs &amp; Breakouts</strong>
            <div style="height:210px;overflow:auto;padding:10px;border-radius:8px;background:var(--v2-sunken);border:1px solid var(--v2-line);font-size:12px">
              ${(s.polls || []).map((p) => `<div style="margin-bottom:8px;padding:7px 9px;background:var(--v2-surface);border:1px solid var(--v2-line);border-radius:7px"><strong>Poll:</strong> ${esc(p.question)}<div class="muted" style="margin-top:2px">${p.options.map((o, i) => `${esc(o)} (${p.votes[i] || 0})`).join(' · ')}</div></div>`).join('')}
              ${(s.sharedPages || []).map((pg) => `<div style="margin-bottom:8px;padding:7px 9px;background:var(--v2-surface);border:1px solid var(--v2-line);border-radius:7px"><strong>Doc:</strong> <a href="${esc(pg.url)}" target="_blank" class="v2-doc-link">${esc(pg.title)}</a></div>`).join('')}
              ${(s.breakouts || []).map((b) => `<div style="margin-bottom:8px;padding:7px 9px;background:var(--v2-surface);border:1px solid var(--v2-line);border-radius:7px"><strong>Breakout:</strong> <a href="${esc(b.studioMeetUrl)}" target="_blank" class="v2-doc-link">${esc(b.name)} (${esc(b.roomCode)})</a></div>`).join('')}
              ${!(s.polls?.length || s.sharedPages?.length || s.breakouts?.length) ? '<div class="muted">Use the buttons above (or ask Coral/Verse aloud) to launch Polls, share PDFs/Slide Decks, or create Breakout Rooms directly inside Workloom Meet.</div>' : ''}
            </div>
          </div>
        </div>
      </div>
    `;

    const ctrl = async (payload) => {
      const r = await apiPost(`/api/meet/orchestrator/room/${encodeURIComponent(s.roomCode)}/control`, payload);
      if (r?.state) { activeRoomState = r.state; renderActiveRoomPanel(); }
    };

    slot.querySelectorAll('.ctrl-agent-btn').forEach((b) => {
      b.onclick = () => ctrl({ action: b.dataset.act, role: b.dataset.role });
    });
    document.getElementById('ctrl-copy-url').onclick = async () => {
      const fullUrl = new URL(meetHref, location.origin).href;
      try { await navigator.clipboard.writeText(fullUrl); setStatusMsg(`Copied Meet link: ${fullUrl}`, 'ok'); } catch {}
    };
    document.getElementById('ctrl-quiet-btn').onclick = () => ctrl({ action: quiet ? 'unmute_all' : 'quiet_all' });
    document.getElementById('ctrl-debate-btn')?.addEventListener('click', () => ctrl({ action: 'debate' }));
    document.getElementById('ctrl-poll-btn').onclick = () => {
      const q = prompt('Poll question to launch in Workloom Meet:', 'Which option should we prioritize first?');
      if (!q) return;
      const opts = (prompt('Options (comma-separated):', 'Option A (Focused 80/20), Option B (Full Redesign), Option C (Defer)') || '').split(',').map((x) => x.trim()).filter(Boolean);
      ctrl({ action: 'create_poll', question: q, options: opts.length >= 2 ? opts : undefined });
    };
    document.getElementById('ctrl-pdf-btn').onclick = () => ctrl({ action: 'share_doc' });
    document.getElementById('ctrl-bo-btn').onclick = () => {
      const name = prompt('Breakout room name:', 'CTO Architecture Deep-Dive');
      if (name) ctrl({ action: 'create_breakout', name });
    };
    document.getElementById('ctrl-stop-memo').onclick = () => endOrchestratedRoom({ skipMemo: false });
    document.getElementById('ctrl-stop-research')?.addEventListener('click', () => endOrchestratedRoom({ skipMemo: true, launchDeepResearch: true }));
    document.getElementById('ctrl-stop-rebake')?.addEventListener('click', () => endOrchestratedRoom({ skipMemo: true, rebakeCase: true }));
  }

  function schedulePanePoll() {
    stopPanePoll();
    if (!activeRoomCode) return;
    const myGen = panePollGen;
    panePollTimer = setTimeout(async () => {
      if (myGen !== panePollGen || !activeRoomCode || !document.getElementById('live-active-pane')) return;
      try {
        const r = await fetch(`/api/meet/orchestrator/room/${encodeURIComponent(activeRoomCode)}`).then((x) => x.json());
        if (myGen !== panePollGen) return;
        if (r?.ok && r.state) {
          activeRoomState = r.state;
          renderActiveRoomPanel();
          schedulePanePoll();
        } else {
          activeRoomCode = null;
          activeRoomState = null;
          renderActiveRoomPanel();
        }
      } catch {
        schedulePanePoll();
      }
    }, 2500);
  }

  async function launchWorkloomMeet() {
    const btn = document.getElementById('live-start-btn');
    if (btn) { btn.disabled = true; btn.textContent = 'Connecting AI Advisors to Workloom Meet...'; }
    setStatusMsg('Connecting each AI advisor as a real LiveKit participant on Workloom Meet...', 'info');

    const roles = selectedRoles();
    const goal = document.getElementById('live-goal')?.value.trim() || '';
    const externalInput = document.getElementById('live-external-meet')?.value.trim() || '';

    try {
      const res = await apiPost('/api/meet/orchestrator/spawn', {
        meetUrl: externalInput || null,
        roles,
        mode: callMode,
        goal,
        caseId: attachedCaseId,
        projectId: activeProjectId(),
      });
      if (!res?.ok) throw new Error(res?.error || 'Could not launch Workloom Meet room.');
      activeRoomCode = res.roomCode;
      activeRoomState = res.state;
      renderActiveRoomPanel();
      schedulePanePoll();

      const targetUrl = res.isExternalMeet ? res.externalMeetUrl : `/meet/${encodeURIComponent(res.roomCode)}`;
      setStatusMsg(`AI advisors are LIVE inside Workloom Meet (${res.roomCode}). Opening your meeting room...`, 'ok');
      window.open(targetUrl, '_blank', 'noopener');
    } catch (err) {
      setStatusMsg(`Launch failed: ${err.message}`, 'err');
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = `${SVG.meet}Launch &amp; Open Workloom Meet${SVG.ext}`; }
    }
  }

  async function endOrchestratedRoom({ skipMemo = false, launchDeepResearch = false, rebakeCase = false } = {}) {
    if (!activeRoomCode) return;
    const code = activeRoomCode;
    const linkedCase = attachedCaseId;
    const goal = activeRoomState?.goal || '';
    const transcriptText = (activeRoomState?.transcript || []).map((t) => `[${t.speaker}]: ${t.text}`).join('\n');
    stopPanePoll();
    setStatusMsg('Ending Workloom Meet call and saving records...', 'info');
    try {
      const res = await apiPost(`/api/meet/orchestrator/room/${encodeURIComponent(code)}/stop`, { skipMemo, launchDeepResearch });
      activeRoomCode = null;
      activeRoomState = null;
      renderActiveRoomPanel();
      if (rebakeCase && linkedCase) {
        await apiPost(`/api/consultancy/engagements/${encodeURIComponent(linkedCase)}/rebake`, {
          clarifications: goal || 'Incorporate follow-up Workloom Meet call feedback.',
          followUpTranscript: transcriptText,
        });
        attachedCaseId = null;
        window.openConsultancyCases?.(linkedCase);
        return;
      }
      if (launchDeepResearch && res?.engagement?.id) {
        window.openConsultancyCases?.(res.engagement.id);
        return;
      }
      setStatusMsg(res?.memo ? `Call ended. Saved private Consultation Memo ${res.memo.id}.` : 'Call ended cleanly.', 'ok');
      renderConsultationMemos(res?.memo?.id || null);
    } catch (e) {
      setStatusMsg(`End call warning: ${e.message}`, 'err');
    }
  }

  async function renderConsultationMemos(highlightId = null) {
    const el = document.getElementById('live-memos-list');
    if (!el) return;
    try {
      const pid = activeProjectId();
      const q = pid ? `?projectId=${encodeURIComponent(pid)}` : '';
      const data = await fetch(`/api/consultations${q}`).then((r) => r.json());
      const list = data.consultations || [];
      if (!list.length) {
        el.innerHTML = '<div class="muted" style="font-size:12.5px">No private consultation memos yet. Launch a Workloom Meet call above — when you end it, a crisp Consultation Memo with 1-click Team Handoff buttons appears right here.</div>';
        return;
      }
      el.innerHTML = list.slice(0, 8).map((m) => `
        <details ${m.id === highlightId ? 'open' : ''} style="border:1px solid ${m.id === highlightId ? 'var(--v2-accent)' : 'var(--v2-line)'};border-radius:10px;padding:12px;margin-bottom:8px;background:var(--v2-surface)">
          <summary style="cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:8px;list-style:none">
            <div>
              <strong style="font-size:13.5px">${esc(m.title)}</strong>
              <div class="muted" style="font-size:11.5px;margin-top:2px">${esc(m.id)} · ${esc((m.roles || []).map((r) => ROLE_META[r]?.short || r).join(' + '))} · ${m.status === 'promoted' ? `Promoted to ${esc(m.promotedTo?.target || 'team')}` : 'Private Sandbox (Team Untouched)'}</div>
            </div>
            <span class="v2-nav-pill" style="${m.status === 'promoted' ? 'background:var(--v2-good-bg);color:var(--v2-good);border-color:transparent' : ''}">${m.status === 'promoted' ? 'Promoted' : 'Private'}</span>
          </summary>
          <div style="margin:12px 0;padding:16px 18px;background:var(--v2-sunken);border-radius:8px;border:1px solid var(--v2-line);max-height:360px;overflow:auto">${window.renderExecutiveDoc ? window.renderExecutiveDoc(m.markdown || '') : `<pre style="white-space:pre-wrap;font-size:12.5px">${esc(m.markdown || '')}</pre>`}</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <button class="btn-primary memo-promote-btn" data-id="${esc(m.id)}" data-target="cpo_full_flow" type="button" style="font-size:12px;padding:7px 12px">Promote to CPO Full Flow →</button>
            <button class="btn-secondary memo-promote-btn" data-id="${esc(m.id)}" data-target="fast_track_story" type="button" style="font-size:12px;padding:7px 12px">Send to Fast-Track Build →</button>
            <button class="btn-secondary memo-promote-btn" data-id="${esc(m.id)}" data-target="lock_decision" type="button" style="font-size:12px;padding:7px 12px">Lock as Decision</button>
            <button class="btn-secondary memo-del-btn" data-id="${esc(m.id)}" type="button" style="font-size:12px;padding:7px 10px;margin-left:auto;color:var(--v2-bad)">Discard</button>
          </div>
        </details>
      `).join('');

      el.querySelectorAll('.memo-promote-btn').forEach((btn) => {
        btn.onclick = async () => {
          btn.disabled = true;
          btn.textContent = 'Handing off...';
          const res = await apiPost(`/api/consultations/${encodeURIComponent(btn.dataset.id)}/promote`, { target: btn.dataset.target });
          if (res?.ok && btn.dataset.target === 'cpo_full_flow') window.wrklSwitchView?.('departments');
          else renderConsultationMemos(btn.dataset.id);
        };
      });
      el.querySelectorAll('.memo-del-btn').forEach((btn) => {
        btn.onclick = async () => {
          await fetch(`/api/consultations/${encodeURIComponent(btn.dataset.id)}`, { method: 'DELETE' });
          renderConsultationMemos();
        };
      });
    } catch { /* ignore */ }
  }

  async function renderLiveRoom(preset = null) {
    stopPanePoll();
    const root = document.getElementById('live-root') || document.getElementById('view-live');
    if (!root) return;
    if (preset?.mode) callMode = preset.mode;
    if (preset?.format) callFormat = preset.format;
    if (preset?.caseId !== undefined) attachedCaseId = preset.caseId;

    const roles = selectedRoles();
    const isSandbox = callMode === 'consult';

    root.innerHTML = `
      <div class="v2-page-head">
        <div>
          <div class="eyebrow">${isSandbox ? 'WORKLOOM MEET CONTROL PANE · PRIVATE SANDBOX' : 'WORKLOOM MEET CONTROL PANE · ACTIVE TEAM'}</div>
          <h1>${isSandbox ? 'Executive Workloom Meet &amp; Roundtable' : 'Active Team Workloom Meet'}</h1>
          <p class="v2-lead">Studio stays your clean Control Pane while the live voice/video call happens inside <strong>Workloom Meet</strong> — with separate participant tiles, self-muting, live transcripts, Polls, Q&amp;A, PDF sharing, and Breakout Rooms.</p>
        </div>
        <div class="v2-head-actions">
          <button class="btn-secondary v2-back-home" type="button">${SVG.back}Back to Home</button>
          <span class="v2-status-pill is-good" id="live-lk-badge"><i class="v2-dot"></i>Workloom Meet LiveKit Ready</span>
        </div>
      </div>

      <div class="v2-tabs" role="tablist" aria-label="Consult workspace">
        <button class="v2-tab selected" data-consult-tab="call" type="button">Live Advisory Call</button>
        <button class="v2-tab" data-consult-tab="cases" type="button">Consulting Cases (MBB)</button>
        <button class="v2-tab" data-consult-tab="models" type="button">Firm Roster &amp; Models</button>
      </div>

      <div style="display:flex;align-items:center;gap:10px;margin-bottom:14px;flex-wrap:wrap">
        <div class="v2-seg" role="tablist" aria-label="Call mode">
          <button class="v2-seg-btn ${isSandbox ? 'active' : ''}" data-mode="consult" type="button">Private Consultant (Sandbox)</button>
          <button class="v2-seg-btn ${!isSandbox ? 'active' : ''}" data-mode="team" type="button">Active Team Call</button>
        </div>
        <span class="muted" style="font-size:12px">${isSandbox ? 'Strictly read-only · active team stays asleep' : 'Connected to your active CPO / CTO team'}</span>
      </div>

      <div id="live-active-pane" style="display:none"></div>

      <div class="panel" style="padding:20px;margin-bottom:16px">
        ${attachedCaseId ? `
          <div style="margin-bottom:14px;padding:10px 14px;border-radius:8px;background:var(--v2-soft);border:1px solid rgba(68,80,190,.25);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
            <span style="font-size:12.5px;color:var(--v2-accent-ink)"><strong>Attached Consulting Case:</strong> <span class="mono">${esc(attachedCaseId)}</span> — loaded into your advisors' memory &amp; ready to share as a PDF inside Workloom Meet.</span>
            <button class="btn-secondary" id="live-detach-case" type="button" style="font-size:11.5px;padding:4px 9px">Detach</button>
          </div>
        ` : ''}

        <div class="v2-format-grid" style="margin-bottom:14px;grid-template-columns:repeat(auto-fit,minmax(210px,1fr))">
          <button class="v2-format-card ${callFormat === 'roundtable' ? 'active' : ''}" data-format="roundtable" type="button">
            <div class="v2-format-title">Joint Roundtable (CPO + CTO)</div>
            <div class="muted" style="font-size:12px">Separate LiveKit tiles for Coral &amp; Verse — both hear you AND each other, self-mute after speaking, never talk over each other.</div>
          </button>
          ${isSandbox ? `
          <button class="v2-format-card ${callFormat === 'partner' ? 'active' : ''}" data-format="partner" type="button">
            <div class="v2-format-title">Managing Partner (Ash)</div>
            <div class="muted" style="font-size:12px">SCQA scoping, sharp clarifying questions &amp; deep research kickoff before running the 7-persona MBB pod.</div>
          </button>` : ''}
          <button class="v2-format-card ${callFormat === 'cpo' ? 'active' : ''}" data-format="cpo" type="button">
            <div class="v2-format-title">${isSandbox ? 'Consultant CPO (Coral)' : 'My CPO (Coral)'}</div>
            <div class="muted" style="font-size:12px">Product strategy, customer simplicity, UX critiques &amp; live competitor research.</div>
          </button>
          <button class="v2-format-card ${callFormat === 'cto' ? 'active' : ''}" data-format="cto" type="button">
            <div class="v2-format-title">${isSandbox ? 'Consultant CTO (Verse)' : 'My CTO (Verse)'}</div>
            <div class="muted" style="font-size:12px">Read-only codebase inspection, architecture feasibility, latency &amp; security tradeoffs.</div>
          </button>
        </div>

        <div style="display:grid;gap:10px;margin-bottom:14px">
          <input id="live-goal" class="v2-input" value="${esc(preset?.goal || '')}" placeholder="Meeting agenda or problem statement (e.g. Simplify dashboard entry/exit & review CASE-29b996)" />
          <input id="live-external-meet" class="v2-input" placeholder="Optional: paste an existing Workloom Meet URL/code (e.g. https://meet.useworkloom.com/kite-4827) to summon advisors into that call — or leave blank to open a new Meet room" />
        </div>

        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
          <button class="btn-primary" id="live-start-btn" type="button" style="padding:10px 18px;font-size:13.5px">${SVG.meet}Launch &amp; Open Workloom Meet${SVG.ext}</button>
          <a class="btn-secondary" href="https://meet.useworkloom.com" target="_blank" rel="noopener" style="text-decoration:none;padding:9px 13px;font-size:12.5px">Open meet.useworkloom.com${SVG.ext}</a>
          <span id="live-control-status" class="muted" style="font-size:12px">Participants: ${esc(roles.map((r) => ROLE_META[r]?.short || r).join(' + '))}</span>
        </div>
      </div>

      <div class="panel" style="padding:16px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
          <div>
            <span class="eyebrow">PRIVATE SANDBOX EXIT · HAND OFF ONLY WHEN YOU DECIDE</span>
            <h3 style="margin:3px 0 0;font-size:16px">Saved Consultation Memos</h3>
          </div>
        </div>
        <div id="live-memos-list"></div>
      </div>
    `;

    root.querySelector('.v2-back-home').onclick = () => { stopPanePoll(); window.wrklSwitchView?.('home'); };
    root.querySelectorAll('[data-consult-tab]').forEach((b) => {
      b.onclick = () => {
        if (b.dataset.consultTab === 'call') return;
        stopPanePoll();
        window.renderConsultancyHub?.(b.dataset.consultTab);
      };
    });
    root.querySelectorAll('.v2-seg-btn[data-mode]').forEach((b) => {
      b.onclick = () => { callMode = b.dataset.mode; renderLiveRoom(); };
    });
    root.querySelectorAll('.v2-format-card').forEach((b) => {
      b.onclick = () => { callFormat = b.dataset.format; renderLiveRoom(); };
    });
    document.getElementById('live-start-btn').onclick = () => launchWorkloomMeet();
    document.getElementById('live-detach-case')?.addEventListener('click', () => { attachedCaseId = null; renderLiveRoom(); });

    renderConsultationMemos();

    // Hydrate any already-running Workloom Meet orchestrated room so page refresh lands right back on your live Control Pane!
    try {
      const roomsRes = await fetch('/api/meet/orchestrator/rooms').then((r) => r.json());
      if (roomsRes?.ok && Array.isArray(roomsRes.rooms) && roomsRes.rooms.length) {
        activeRoomState = roomsRes.rooms[0];
        activeRoomCode = activeRoomState.roomCode;
        renderActiveRoomPanel();
        schedulePanePoll();
      }
    } catch { /* ignore */ }
  }

  window.renderLiveRoom = renderLiveRoom;
  window.startConsultantCall = ({ mode = 'consult', format = 'roundtable', goal = '', caseId = null, contextHint = '', selectedPersonas = null } = {}) => {
    callMode = mode;
    callFormat = format;
    attachedCaseId = caseId;
    kickoffContextHint = contextHint || '';
    kickoffSelectedPersonas = Array.isArray(selectedPersonas) && selectedPersonas.length ? selectedPersonas : null;
    window.wrklSwitchView?.('live');
    setTimeout(() => {
      renderLiveRoom({ mode, format, goal, caseId });
      const g = document.getElementById('live-goal');
      if (g && goal) g.value = goal;
    }, 30);
  };
})();
