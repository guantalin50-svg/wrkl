/* Executive Call Room — 2-Way Voice + 2-Way Shared Stage + Dual-Brain (GPT-1.2 Live + gpt-6.1-sol)
 * + Disagree & Commit Anti-Sycophancy + Workloom Meet (LiveKit) Bridge + Proactive Call Summons!
 */
(() => {
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let pc = null;
  let dc = null;
  let micStream = null;
  let screenStream = null;
  let audioEl = null;

  function appendLog(line, tone = 'info') {
    const box = document.getElementById('live-transcript');
    if (!box) return;
    const colors = { info: 'var(--v2-body,#cbd5e1)', tool: 'var(--v2-accent-ink,#93c5fd)', ok: 'var(--v2-good,#4ade80)', warn: 'var(--v2-warn,#fbbf24)', err: 'var(--v2-bad,#fca5a5)' };
    const row = document.createElement('div');
    row.style.cssText = `font-size:12px;line-height:1.45;margin-bottom:6px;color:${colors[tone] || colors.info}`;
    row.textContent = `[${new Date().toLocaleTimeString()}] ${line}`;
    box.appendChild(row);
    box.scrollTop = box.scrollHeight;
  }

  async function renderAgentStage(ref, callout = '') {
    const stage = document.getElementById('live-agent-stage');
    if (!stage) return;
    stage.innerHTML = '<div class="muted" style="padding:14px">Loading agent presentation…</div>';
    try {
      const f = await fetch(`/api/org/file?ref=${encodeURIComponent(ref)}`).then((r) => r.json());
      if (!f.ok) throw new Error(f.error || 'Could not load artifact');
      stage.innerHTML = `
        ${callout ? `<div style="padding:7px 10px;border-radius:8px;background:var(--v2-accent-soft);color:var(--v2-accent-ink);font-size:12px;font-weight:600;margin-bottom:8px">${esc(callout)}</div>` : ''}
        <div style="font-size:11px;font-family:monospace;color:var(--v2-muted);margin-bottom:6px">Presenting: ${esc(f.title)}</div>
        ${f.htmlPreviewUrl
          ? `<iframe src="${esc(f.htmlPreviewUrl)}" sandbox="allow-same-origin allow-scripts" style="width:100%;height:340px;border:1px solid var(--v2-line);border-radius:8px;background:#fff"></iframe>`
          : `<pre style="margin:0;max-height:340px;overflow:auto;white-space:pre-wrap;font-size:12px;line-height:1.5;color:var(--v2-body)">${esc((f.content || '').slice(0, 4500))}</pre>`}
      `;
    } catch (err) {
      stage.innerHTML = `<div style="color:var(--v2-bad);font-size:12px">${esc(err.message)}</div>`;
    }
  }

  function stopLiveSession() {
    if (dc) { try { dc.close(); } catch {} dc = null; }
    if (pc) { try { pc.close(); } catch {} pc = null; }
    if (micStream) { micStream.getTracks().forEach((t) => t.stop()); micStream = null; }
    if (screenStream) { screenStream.getTracks().forEach((t) => t.stop()); screenStream = null; }
    const vid = document.getElementById('live-screen-preview');
    if (vid) vid.srcObject = null;
    appendLog('Executive call disconnected.', 'warn');
  }

  async function shareScreen() {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      appendLog('Browser does not support getDisplayMedia screen sharing.', 'err');
      return;
    }
    screenStream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 2 }, audio: false });
    const vid = document.getElementById('live-screen-preview');
    if (vid) vid.srcObject = screenStream;
    const track = screenStream.getVideoTracks()[0];
    if (pc && track) {
      pc.addTrack(track, screenStream);
      appendLog('Your screen share track is live in the call.', 'ok');
    } else {
      appendLog('Screen share ready — start the call to stream it to CPO/CTO.', 'ok');
    }
    track.onended = () => appendLog('Screen sharing stopped.', 'warn');
  }

  async function startLiveSession() {
    stopLiveSession();
    const role = document.getElementById('live-role')?.value || 'cpo';
    const lane = document.getElementById('live-lane')?.value || 'full_prd_design';
    const provider = document.getElementById('live-provider')?.value || 'azure-foundry';
    const goal = document.getElementById('live-goal')?.value || '';

    appendLog(`Starting Dual-Brain Executive Call (${role.toUpperCase()} · ${provider})…`);
    const minted = await fetch('/api/live/session', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role, lane, provider, goal }),
    }).then((r) => r.json());
    if (!minted.ready) {
      appendLog(minted.reason || minted.error || 'Provider not configured.', 'warn');
      return;
    }

    appendLog(`Ready (${minted.model} + Backend Brain ${minted.backendBrainModel || 'gpt-6.1-sol'}). Connecting WebRTC…`, 'ok');
    pc = new RTCPeerConnection();
    audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    pc.ontrack = (e) => { audioEl.srcObject = e.streams[0]; };

    micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    micStream.getTracks().forEach((t) => pc.addTrack(t, micStream));
    if (screenStream) screenStream.getVideoTracks().forEach((t) => pc.addTrack(t, screenStream));

    dc = pc.createDataChannel('oai-events');
    dc.onopen = () => {
      appendLog('Connected! Disagree & Commit + Active Interrogation + Dual-Brain tools active.', 'ok');
      if (minted.instructions || minted.tools) {
        dc.send(JSON.stringify({
          type: 'session.update',
          session: {
            modalities: ['audio', 'text'],
            instructions: minted.instructions || '',
            voice: minted.voice || 'verse',
            tools: minted.tools || [],
            turn_detection: { type: 'server_vad' },
          },
        }));
      }
    };
    dc.onmessage = async (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'response.function_call_arguments.done' || msg.type === 'function_call') {
          const name = msg.name || msg.functionCall?.name;
          const rawArgs = msg.arguments || msg.functionCall?.args || '{}';
          const args = typeof rawArgs === 'string' ? JSON.parse(rawArgs) : rawArgs;
          const callId = msg.call_id || msg.functionCall?.callId;
          appendLog(`Tool -> ${name}(${JSON.stringify(args).slice(0, 120)})`, 'tool');
          if (name === 'present_artifact' && args.ref) renderAgentStage(args.ref, args.callout || '');
          const toolRes = await fetch('/api/live/tool-call', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, args }),
          }).then((r) => r.json());
          appendLog(`Result <- ${name}: ${toolRes.ok ? 'OK' : toolRes.error}`, toolRes.ok ? 'ok' : 'err');
          if (dc && dc.readyState === 'open') {
            dc.send(JSON.stringify({
              type: 'conversation.item.create',
              item: { type: 'function_call_output', call_id: callId, output: JSON.stringify(toolRes.result || toolRes) },
            }));
            dc.send(JSON.stringify({ type: 'response.create' }));
          }
        } else if (msg.type === 'response.audio_transcript.done' && msg.transcript) {
          appendLog(`${role.toUpperCase()}: ${msg.transcript}`, 'info');
        }
      } catch { /* ignore */ }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    let answerSdp = '';
    if (minted.signalingMode === 'server-sdp-proxy') {
      const proxyRes = await fetch(minted.sdpProxyUrl || '/api/live/webrtc-offer', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sdp: offer.sdp, role, lane, goal, provider }),
      }).then((r) => r.json());
      if (!proxyRes.ok || !proxyRes.sdpAnswer) {
        appendLog(`Azure Foundry WebRTC signaling failed: ${proxyRes.error || 'unknown'}`, 'err');
        stopLiveSession();
        return;
      }
      answerSdp = proxyRes.sdpAnswer;
    } else {
      const sdpRes = await fetch(minted.webrtcUrl, {
        method: 'POST',
        headers: { Authorization: `Bearer ${minted.ephemeralToken}`, 'Content-Type': 'application/sdp' },
        body: offer.sdp,
      });
      if (!sdpRes.ok) { appendLog(`WebRTC SDP failed (HTTP ${sdpRes.status}).`, 'err'); stopLiveSession(); return; }
      answerSdp = await sdpRes.text();
    }
    await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });
    appendLog(`Live call active with ${role.toUpperCase()} (${minted.model}). Speak naturally or share your screen!`, 'ok');
  }

  async function renderLiveRoom() {
    const root = document.getElementById('live-room-root');
    if (!root) return;
    const [status, meet, artsRes] = await Promise.all([
      fetch('/api/live/status').then((r) => r.json()).catch(() => ({ defaultProvider: 'azure-foundry', providers: {} })),
      fetch('/api/meet/status').then((r) => r.json()).catch(() => ({ transport: 'studio-live-room', callRequests: [] })),
      fetch('/api/artifacts').then((r) => r.json()).catch(() => ({ artifacts: [] })),
    ]);
    const provs = status.providers || {};
    const calls = meet.callRequests || [];
    const arts = (artsRes.artifacts || []).slice(0, 12);

    root.innerHTML = `
      <div class="panel" style="padding:18px;margin-bottom:16px">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">
          <div>
            <span class="eyebrow">Dual-Brain Executive Call Room · Disagree &amp; Commit · Active Interrogation</span>
            <h2 style="margin:4px 0 6px">Call Your CPO or CTO (2-Way Voice + 2-Way Screen Stage)</h2>
            <div class="muted" style="font-size:12.5px">
              Fast Mouth/Eyes: <strong>GPT-1.2 Live</strong> · Async Deep Brain: <strong>gpt-6.1-sol + 4-Layer AI Brain + Searlo Web</strong> ·
              Room Bridge: <strong>${esc(meet.livekitConfigured ? 'Workloom Meet (LiveKit Live)' : 'Studio Call Room (LiveKit ready)')}</strong>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn-secondary" id="live-meet-invite" type="button">Workloom Meet Bridge</button>
          </div>
        </div>

        ${calls.length ? `
          <div style="margin-top:12px;padding:10px 12px;border-radius:10px;background:var(--v2-warn-bg);border:1px solid var(--v2-line);font-size:12px">
            <strong style="color:var(--v2-warn)">Proactive Executive Call Requests (${calls.length}):</strong>
            ${calls.slice(0, 2).map((c) => `<div style="margin-top:4px"><strong>${esc(c.from.toUpperCase())}</strong>: ${esc(c.topic)} <span class="muted">(${esc(c.transport)})</span></div>`).join('')}
          </div>` : ''}

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;margin:14px 0">
          <label class="v2-field" style="margin:0">Executive Partner
            <select id="live-role" class="v2-select">
              <option value="cpo">CPO · Chief Product Officer (Disagree &amp; Commit)</option>
              <option value="cto">CTO · Chief Technology Officer (Feasibility &amp; Arch)</option>
              <option value="ui_ux_designer">Principal Design Engineer (Stripe × Apple)</option>
              <option value="product_qa">Product QA Critic (Nielsen 10)</option>
            </select>
          </label>
          <label class="v2-field" style="margin:0">Routing Lane
            <select id="live-lane" class="v2-select">
              <option value="full_prd_design">Full PRD + Design Flow</option>
              <option value="fast_track">Fast-Track Mode</option>
            </select>
          </label>
          <label class="v2-field" style="margin:0">Live Provider
            <select id="live-provider" class="v2-select">
              <option value="azure-foundry" ${status.defaultProvider === 'azure-foundry' ? 'selected' : ''}>Azure AI Foundry · GPT-1.2 Live ${provs['azure-foundry']?.configured ? '✓ (Entra ID)' : ''}</option>
              <option value="openai-realtime" ${status.defaultProvider === 'openai-realtime' ? 'selected' : ''}>OpenAI Direct · GPT-1.2 Live</option>
              <option value="gemini-live" ${status.defaultProvider === 'gemini-live' ? 'selected' : ''}>Gemini Live Duplex (1-click switch)</option>
            </select>
          </label>
          <label class="v2-field" style="margin:0">Call Goal
            <input id="live-goal" class="v2-input" placeholder="e.g. Review Google AI Studio &amp; reconcile PRD" />
          </label>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <button class="btn-primary" id="live-start-btn" type="button"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="margin-right:6px;vertical-align:-2px"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><line x1="12" y1="17" x2="12" y2="22"/></svg>Join Live Voice Call</button>
          <button class="btn-secondary" id="live-screen-btn" type="button"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="margin-right:6px;vertical-align:-2px"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>Share My Screen</button>
          <button class="btn-secondary" id="live-stop-btn" type="button">End Call</button>
          <select id="live-stage-pick" class="v2-select" style="width:auto;min-width:220px;margin-left:auto">
            <option value="">Present Artifact on Agent Stage…</option>
            <option value="contract:product-bible">PRODUCT_BIBLE.md</option>
            <option value="contract:design-md">DESIGN.md</option>
            ${arts.map((a) => `<option value="artifact:${esc(a.id)}">${esc(a.id)} · ${esc(a.title.slice(0, 44))}</option>`).join('')}
          </select>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px">
        <div class="panel" style="padding:14px">
          <strong style="font-size:13px">Your Shared Screen (Seen Live by CPO/CTO)</strong>
          <video id="live-screen-preview" autoplay muted playsinline style="width:100%;margin-top:10px;min-height:320px;background:#0b0d12;border-radius:8px;border:1px solid var(--v2-line)"></video>
        </div>
        <div class="panel" style="padding:14px">
          <strong style="font-size:13px">CPO / CTO Shared Stage (Artboards, PRDs &amp; Feasibility)</strong>
          <div id="live-agent-stage" style="margin-top:10px;min-height:320px;border-radius:8px;border:1px dashed var(--v2-line-strong);padding:10px">
            <div class="muted" style="font-size:12.5px;padding:18px">When the CPO or CTO calls <code>present_artifact</code> during the call (or you pick one above), the live Artboard, PRD, or Feasibility Report renders right here!</div>
          </div>
        </div>
      </div>

      <div class="panel" style="padding:14px">
        <strong style="font-size:13px">Live Transcript, Deep-Brain Lookups &amp; Disagree/Commit Log</strong>
        <div id="live-transcript" style="margin-top:10px;height:210px;overflow:auto;padding:10px;background:var(--v2-sunken);border-radius:8px;border:1px solid var(--v2-line);font-family:'IBM Plex Mono',monospace"></div>
      </div>
    `;

    document.getElementById('live-start-btn').onclick = () => startLiveSession().catch((e) => appendLog(`Error: ${e.message}`, 'err'));
    document.getElementById('live-screen-btn').onclick = () => shareScreen().catch((e) => appendLog(`Error: ${e.message}`, 'err'));
    document.getElementById('live-stop-btn').onclick = stopLiveSession;
    document.getElementById('live-stage-pick').onchange = (e) => { if (e.target.value) renderAgentStage(e.target.value, 'Shared on Stage'); };
    document.getElementById('live-meet-invite').onclick = async () => {
      const role = document.getElementById('live-role')?.value || 'cpo';
      const r = await fetch('/api/meet/invite-agent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role, roomName: `wrkl-${role}-exec` }) }).then((x) => x.json());
      appendLog(r.livekitReady ? `Workloom Meet room ready: ${r.meetUrl || r.roomName} (LiveKit token minted for ${r.agentIdentity})` : r.reason, r.livekitReady ? 'ok' : 'warn');
    };
  }

  window.renderLiveRoom = renderLiveRoom;
  document.addEventListener('click', (e) => {
    const tab = e.target.closest?.('[data-view="live"]');
    if (tab) setTimeout(renderLiveRoom, 40);
  });
})();
