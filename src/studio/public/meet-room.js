/* Full-Screen Workloom Meet Room UI (/meet/<code>)
 * - Connects CEO directly to LiveKit (`LIVEKIT_URL`) alongside separate real AI LiveKit participants
 *   (Consultant CPO · Coral, Consultant CTO · Verse, Managing Partner · Ash)
 * - Individual Mute / Unmute & Give Floor buttons right on every AI tile
 * - Native Workloom Meet `wl.*` DataChannel protocol: Live Captions, Polls (click to vote), Q&A,
 *   Shared PDFs / Board Reports / Slide Decks, Chat, Screen Share, and Breakout Rooms
 */
(() => {
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const roomCode = decodeURIComponent(location.pathname.replace(/^\/meet\//, '').split('/')[0] || '');

  let lkRoom = null;
  let roomState = null;
  let activeTab = 'transcript';
  let micOn = true;
  let camOn = false;
  let screenOn = false;
  let pollTimer = null;
  const audioEls = new Map();

  const $ = (id) => document.getElementById(id);

  async function api(path, body = null) {
    const res = await fetch(path, body === null ? undefined : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return res.json();
  }

  async function sendControl(payload) {
    const r = await api(`/api/meet/orchestrator/room/${encodeURIComponent(roomCode)}/control`, payload);
    if (r?.state) { roomState = r.state; renderAll(); }
    return r;
  }

  async function publishMeetData(obj) {
    if (!lkRoom?.localParticipant) return;
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    await lkRoom.localParticipant.publishData(bytes, { reliable: true, topic: `wl.${obj.type}` });
  }

  function showCaption(who, text) {
    $('cap-who').textContent = who;
    $('cap-text').textContent = text;
    $('cap-text').style.color = '#f8fafc';
  }

  function showPageBanner(title, url) {
    $('page-banner-text').textContent = `Shared in Meet: ${title}`;
    $('page-banner-open').href = url;
    $('page-banner').classList.add('show');
  }

  function renderTiles() {
    const grid = $('tiles-grid');
    if (!grid) return;
    const agents = roomState?.agents || [];
    const quiet = Boolean(roomState?.roomQuiet);

    const ceoTile = `
      <div class="tile ${roomState?.humanSpeaking ? 'is-speaking' : ''}" id="tile-ceo">
        <span class="tile-badge ${micOn ? '' : 'muted'}">${micOn ? (roomState?.humanSpeaking ? 'Speaking' : 'Mic On') : 'Muted'}</span>
        <div class="avatar" style="background:#0284c7">CEO</div>
        <div class="tile-name">You (CEO · Host)</div>
        <div class="tile-sub">${screenOn ? 'Sharing screen live' : 'Host controls active'}</div>
      </div>
    `;

    const aiTiles = agents.map((a) => {
      const badgeCls = a.speaking ? 'speaking' : (a.muted || a.mutedByHost || quiet) ? 'muted' : '';
      const badgeTxt = a.speaking
        ? 'Speaking'
        : (a.mutedByHost || quiet)
          ? 'Muted by Host'
          : a.muted
            ? 'Self-Muted · Listening'
            : 'Listening';
      const initials = a.short.split(/\s+/).map((w) => w[0]).join('').slice(0, 3).toUpperCase();
      return `
        <div class="tile ${a.speaking ? 'is-speaking' : ''} ${a.hasFloor ? 'has-floor' : ''} ${(a.mutedByHost || quiet) ? 'is-muted-host' : ''}" data-role="${esc(a.role)}">
          <span class="tile-badge ${badgeCls}">${esc(badgeTxt)}</span>
          <div class="avatar" style="background:${esc(a.accent || '#4450BE')}">${esc(initials)}</div>
          <div class="tile-name">${esc(a.name)}</div>
          <div class="tile-sub">${esc(a.title || a.voice)}${a.hasFloor ? ' · Has Floor' : ''}</div>
          <div class="tile-controls">
            <button class="btn btn-sm ${(a.mutedByHost || quiet) ? 'btn-primary' : 'btn-danger'}" data-act="${(a.mutedByHost || quiet) ? 'unmute_agent' : 'mute_agent'}" data-role="${esc(a.role)}" type="button">${(a.mutedByHost || quiet) ? 'Unmute' : 'Mute'}</button>
            <button class="btn btn-sm ${a.hasFloor ? 'btn-primary' : ''}" data-act="give_floor" data-role="${esc(a.role)}" type="button">Give Floor</button>
          </div>
        </div>
      `;
    }).join('');

    grid.innerHTML = ceoTile + aiTiles;
    grid.querySelectorAll('[data-act]').forEach((btn) => {
      btn.onclick = () => sendControl({ action: btn.dataset.act, role: btn.dataset.role });
    });

    const qBtn = $('btn-quiet-all');
    if (qBtn) {
      qBtn.textContent = quiet ? 'Resume AI Advisors' : 'Stay Quiet (Mute All AI)';
      qBtn.className = quiet ? 'btn btn-primary' : 'btn btn-warn';
    }
  }

  function renderDock() {
    const body = $('dock-body');
    if (!body) return;
    if (activeTab === 'transcript') {
      const lines = roomState?.transcript || [];
      body.innerHTML = lines.length
        ? lines.map((l) => `
          <div class="tr-item ${esc(l.role === 'ceo' ? 'ceo' : l.kind === 'system' ? 'system' : l.kind === 'tool' ? 'tool' : '')}">
            <div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:3px">
              <strong>${esc(l.speaker)}</strong>
              <span style="opacity:.6;font-size:11px">${new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
            </div>
            <div>${esc(l.text)}</div>
          </div>
        `).join('')
        : '<div style="color:var(--muted);font-size:12.5px">Live speaker-attributed transcript will stream here as you and your advisors speak.</div>';
      body.scrollTop = body.scrollHeight;
      return;
    }

    if (activeTab === 'polls') {
      const polls = roomState?.polls || [];
      body.innerHTML = `
        <button class="btn btn-primary btn-sm" id="dock-new-poll" type="button">+ Launch Quick Executive Poll</button>
        ${polls.length ? polls.slice().reverse().map((p) => {
          const total = (p.votes || []).reduce((a, b) => a + b, 0);
          return `
            <div class="card">
              <div style="font-weight:700;margin-bottom:4px">${esc(p.question)}</div>
              <div style="font-size:11px;color:var(--muted);margin-bottom:6px">By ${esc(p.by)} · ${total} vote(s)</div>
              ${(p.options || []).map((opt, idx) => `
                <button class="poll-opt" data-poll="${esc(p.id)}" data-opt="${idx}" type="button">
                  <span>${esc(opt)}</span>
                  <span style="color:#a5b4fc;font-weight:700">${(p.votes || [])[idx] || 0}</span>
                </button>
              `).join('')}
            </div>
          `;
        }).join('') : '<div style="color:var(--muted);font-size:12.5px">No polls yet. Click above or ask Coral/Verse to launch a poll.</div>'}
      `;
      $('dock-new-poll')?.addEventListener('click', () => {
        const q = prompt('Poll question:', 'Which strategic option should we build first?');
        if (!q) return;
        const optsRaw = prompt('Options separated by commas:', 'Option A (Fast 80/20), Option B (Full Redesign), Option C (Defer)');
        const options = (optsRaw || '').split(',').map((x) => x.trim()).filter(Boolean);
        sendControl({ action: 'create_poll', question: q, options: options.length >= 2 ? options : undefined });
      });
      body.querySelectorAll('.poll-opt').forEach((btn) => {
        btn.onclick = async () => {
          await publishMeetData({ type: 'vote', poll: btn.dataset.poll, option: Number(btn.dataset.opt) });
          setTimeout(refreshState, 300);
        };
      });
      return;
    }

    if (activeTab === 'qa') {
      const qs = roomState?.questions || [];
      body.innerHTML = `
        <button class="btn btn-primary btn-sm" id="dock-new-q" type="button">+ Post Strategic Question</button>
        ${qs.length ? qs.slice().reverse().map((q) => `
          <div class="card">
            <div style="font-weight:600">${esc(q.text)}</div>
            <div style="font-size:11px;color:var(--muted);margin-top:4px">Asked by ${esc(q.by)}</div>
          </div>
        `).join('') : '<div style="color:var(--muted);font-size:12.5px">No Q&amp;A questions yet.</div>'}
      `;
      $('dock-new-q')?.addEventListener('click', () => {
        const txt = prompt('Question to pin in Q&A:');
        if (txt) sendControl({ action: 'ask_question', text: txt });
      });
      return;
    }

    if (activeTab === 'docs') {
      const docs = roomState?.sharedPages || [];
      body.innerHTML = `
        <button class="btn btn-primary btn-sm" id="dock-share-doc" type="button">Share Case PDF / Call Brief</button>
        ${docs.length ? docs.slice().reverse().map((d) => `
          <div class="card">
            <div style="font-weight:600;margin-bottom:4px">${esc(d.title)}</div>
            <div style="font-size:11px;color:var(--muted);margin-bottom:8px">Shared by ${esc(d.by)}</div>
            <a class="btn btn-sm btn-primary" href="${esc(d.url)}" target="_blank" rel="noopener">Open / Print PDF ↗</a>
          </div>
        `).join('') : '<div style="color:var(--muted);font-size:12.5px">No documents shared yet. Click above to share a printable PDF report or slide deck with everyone in the room.</div>'}
      `;
      $('dock-share-doc')?.addEventListener('click', () => sendControl({ action: 'share_doc' }));
      return;
    }

    if (activeTab === 'breakouts') {
      const bos = roomState?.breakouts || [];
      body.innerHTML = `
        <button class="btn btn-primary btn-sm" id="dock-new-bo" type="button">+ Create Breakout Room</button>
        ${bos.length ? bos.map((b) => `
          <div class="card">
            <div style="font-weight:700">${esc(b.name)}</div>
            <div style="font-size:11.5px;color:var(--muted);margin:4px 0 8px">Room: <code>${esc(b.roomCode)}</code></div>
            <a class="btn btn-sm btn-primary" href="${esc(b.studioMeetUrl)}" target="_blank">Open Breakout Room ↗</a>
          </div>
        `).join('') : '<div style="color:var(--muted);font-size:12.5px">Create breakout rooms (e.g. "CTO Architecture Deep-Dive") directly from this call.</div>'}
      `;
      $('dock-new-bo')?.addEventListener('click', () => {
        const name = prompt('Breakout room name:', 'Architecture Deep Dive');
        if (name) sendControl({ action: 'create_breakout', name });
      });
    }
  }

  function renderAll() {
    $('room-code-pill').textContent = roomCode;
    $('room-goal-label').textContent = roomState?.goal || '';
    renderTiles();
    renderDock();
    const lastPage = roomState?.sharedPages?.[roomState.sharedPages.length - 1];
    if (lastPage) showPageBanner(lastPage.title, lastPage.url);
  }

  async function refreshState() {
    try {
      const r = await api(`/api/meet/orchestrator/room/${encodeURIComponent(roomCode)}`);
      if (r?.ok && r.state) {
        roomState = r.state;
        renderAll();
      }
    } catch { /* ignore */ }
  }

  async function boot() {
    if (!roomCode) {
      $('room-code-pill').textContent = 'missing room code';
      return;
    }
    const pass = await api(`/api/meet/orchestrator/room/${encodeURIComponent(roomCode)}/join`, { name: 'You (CEO)' });
    if (!pass?.ok || !pass.token || !pass.livekitUrl) {
      showCaption('Error', pass?.error || 'Could not join LiveKit room.');
      return;
    }
    if (pass.state) { roomState = pass.state; renderAll(); }

    const LK = window.LivekitClient;
    lkRoom = new LK.Room({ adaptiveStream: true, dynacast: true });

    lkRoom.on(LK.RoomEvent.TrackSubscribed, (track, _pub, participant) => {
      if (track.kind === LK.Track.Kind.Audio) {
        const el = track.attach();
        el.autoplay = true;
        document.body.appendChild(el);
        audioEls.set(track.sid, el);
      } else if (track.kind === LK.Track.Kind.Video && track.source === LK.Track.Source.ScreenShare) {
        const sv = $('screen-video');
        track.attach(sv);
        $('screen-stage').classList.add('show');
      }
      refreshState();
    });

    lkRoom.on(LK.RoomEvent.TrackUnsubscribed, (track) => {
      track.detach().forEach((el) => el.remove());
      audioEls.delete(track.sid);
      if (track.source === LK.Track.Source.ScreenShare) $('screen-stage').classList.remove('show');
    });

    lkRoom.on(LK.RoomEvent.DataReceived, (bytes, participant) => {
      try {
        const msg = JSON.parse(new TextDecoder().decode(bytes));
        const who = participant?.name || participant?.identity || 'Advisor';
        if (msg.type === 'caption' && msg.text) showCaption(who, msg.text);
        else if (msg.type === 'page' && msg.url) showPageBanner(msg.title || msg.url, msg.url);
        else if (msg.type === 'poll' || msg.type === 'ask' || msg.type === 'chat' || msg.type === 'vote') refreshState();
      } catch { /* ignore */ }
    });

    lkRoom.on(LK.RoomEvent.ParticipantConnected, refreshState);
    lkRoom.on(LK.RoomEvent.ParticipantDisconnected, refreshState);
    lkRoom.on(LK.RoomEvent.TrackMuted, refreshState);
    lkRoom.on(LK.RoomEvent.TrackUnmuted, refreshState);

    await lkRoom.connect(pass.livekitUrl, pass.token);
    await lkRoom.localParticipant.setMicrophoneEnabled(true);
    micOn = true;
    showCaption('Connected', `Joined Workloom Meet room ${roomCode}. Speak naturally — AI advisors listen to each other & auto-mute when done.`);
    renderAll();

    pollTimer = setInterval(refreshState, 2200);
  }

  document.querySelectorAll('.dock-tab').forEach((btn) => {
    btn.onclick = () => {
      activeTab = btn.dataset.tab;
      document.querySelectorAll('.dock-tab').forEach((b) => b.classList.toggle('active', b === btn));
      renderDock();
    };
  });

  $('dock-form').onsubmit = async (ev) => {
    ev.preventDefault();
    const inp = $('dock-input');
    const txt = inp.value.trim();
    if (!txt) return;
    inp.value = '';
    await publishMeetData({ type: 'chat', text: txt });
    setTimeout(refreshState, 300);
  };

  $('btn-mic').onclick = async () => {
    if (!lkRoom) return;
    micOn = !micOn;
    await lkRoom.localParticipant.setMicrophoneEnabled(micOn);
    $('btn-mic').textContent = micOn ? 'Mic: On' : 'Mic: Muted';
    $('btn-mic').className = micOn ? 'btn' : 'btn btn-danger';
    renderTiles();
  };

  $('btn-cam').onclick = async () => {
    if (!lkRoom) return;
    camOn = !camOn;
    await lkRoom.localParticipant.setCameraEnabled(camOn);
    $('btn-cam').textContent = camOn ? 'Camera: On' : 'Camera: Off';
  };

  $('btn-screen').onclick = async () => {
    if (!lkRoom) return;
    screenOn = !screenOn;
    try {
      await lkRoom.localParticipant.setScreenShareEnabled(screenOn);
      $('btn-screen').textContent = screenOn ? 'Stop Sharing' : 'Share Screen';
      $('btn-screen').className = screenOn ? 'btn btn-primary' : 'btn';
    } catch { screenOn = false; }
    renderTiles();
  };

  $('btn-quiet-all').onclick = () => sendControl({ action: roomState?.roomQuiet ? 'unmute_all' : 'quiet_all' });
  $('btn-debate').onclick = () => sendControl({ action: 'debate' });
  $('btn-quick-poll').onclick = () => {
    activeTab = 'polls';
    document.querySelectorAll('.dock-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === 'polls'));
    sendControl({ action: 'create_poll' });
  };
  $('btn-share-pdf').onclick = () => {
    activeTab = 'docs';
    document.querySelectorAll('.dock-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === 'docs'));
    sendControl({ action: 'share_doc' });
  };

  $('btn-copy-link').onclick = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      $('btn-copy-link').textContent = 'Copied!';
      setTimeout(() => { $('btn-copy-link').textContent = 'Copy Invite Link'; }, 1500);
    } catch {}
  };

  $('btn-leave').onclick = async () => {
    if (pollTimer) clearInterval(pollTimer);
    $('btn-leave').disabled = true;
    $('btn-leave').textContent = 'Saving Memo...';
    try { await lkRoom?.disconnect(); } catch {}
    await api(`/api/meet/orchestrator/room/${encodeURIComponent(roomCode)}/stop`, { skipMemo: false });
    location.href = '/#live';
  };

  boot().catch((e) => showCaption('Connection Error', e.message));
})();
