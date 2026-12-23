/* Phase 3A: Loop A Studio Live Room — WebRTC Voice + Screen Share + Live wl-mcp Tool Calling
 * Uses the unified LiveProvider adapter: defaults to OpenAI GPT-1.2 Live today,
 * 1-click switchable to Gemini Live Duplex (or custom provider) anytime!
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
    const colors = { info: '#cbd5e1', tool: '#93c5fd', ok: '#4ade80', warn: '#fbbf24', err: '#fca5a5' };
    const row = document.createElement('div');
    row.style.cssText = `font-size:12px;line-height:1.45;margin-bottom:6px;color:${colors[tone] || colors.info}`;
    row.textContent = `[${new Date().toLocaleTimeString()}] ${line}`;
    box.appendChild(row);
    box.scrollTop = box.scrollHeight;
  }

  function stopLiveSession() {
    if (dc) { try { dc.close(); } catch {} dc = null; }
    if (pc) { try { pc.close(); } catch {} pc = null; }
    if (micStream) { micStream.getTracks().forEach((t) => t.stop()); micStream = null; }
    if (screenStream) { screenStream.getTracks().forEach((t) => t.stop()); screenStream = null; }
    const vid = document.getElementById('live-screen-preview');
    if (vid) vid.srcObject = null;
    appendLog('Live session disconnected.', 'warn');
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
      appendLog('Attached live screen share video track to WebRTC session.', 'ok');
    } else {
      appendLog('Screen share preview active (ready to attach or capture keyframes).', 'ok');
    }
    track.onended = () => appendLog('Screen sharing stopped.', 'warn');
  }

  async function startLiveSession() {
    stopLiveSession();
    const role = document.getElementById('live-role')?.value || 'product_manager';
    const lane = document.getElementById('live-lane')?.value || 'full_prd_design';
    const provider = document.getElementById('live-provider')?.value || 'openai-realtime';
    const goal = document.getElementById('live-goal')?.value || '';

    appendLog(`Requesting ephemeral WebRTC token from Studio (${provider} · ${role})…`);
    const res = await fetch('/api/live/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role, lane, provider, goal }),
    });
    const minted = await res.json();
    if (!minted.ready) {
      appendLog(minted.reason || minted.error || 'Provider key not configured on host.', 'warn');
      return;
    }

    appendLog(`Ephemeral token minted (${minted.model}). Negotiating WebRTC peer connection…`, 'ok');
    pc = new RTCPeerConnection();
    audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    pc.ontrack = (e) => { audioEl.srcObject = e.streams[0]; };

    micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    micStream.getTracks().forEach((t) => pc.addTrack(t, micStream));
    if (screenStream) {
      screenStream.getVideoTracks().forEach((t) => pc.addTrack(t, screenStream));
    }

    dc = pc.createDataChannel('oai-events');
    dc.onopen = () => {
      appendLog('WebRTC DataChannel connected — pushing PRODUCT_BIBLE.md, DESIGN.md & wl-mcp tools…', 'ok');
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
          appendLog(`Live Tool Call -> ${name}(${JSON.stringify(args).slice(0, 120)})`, 'tool');
          const toolRes = await fetch('/api/live/tool-call', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, args }),
          }).then((r) => r.json());
          appendLog(`Tool Result <- ${name}: ${toolRes.ok ? 'OK' : toolRes.error}`, toolRes.ok ? 'ok' : 'err');
          if (dc && dc.readyState === 'open') {
            dc.send(JSON.stringify({
              type: 'conversation.item.create',
              item: { type: 'function_call_output', call_id: callId, output: JSON.stringify(toolRes.result || toolRes) },
            }));
            dc.send(JSON.stringify({ type: 'response.create' }));
          }
        } else if (msg.type === 'response.audio_transcript.done' && msg.transcript) {
          appendLog(`AI: ${msg.transcript}`, 'info');
        }
      } catch { /* ignore non-JSON frames */ }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    let answerSdp = '';
    if (minted.signalingMode === 'server-sdp-proxy') {
      const proxyRes = await fetch(minted.sdpProxyUrl || '/api/live/webrtc-offer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
        headers: {
          Authorization: `Bearer ${minted.ephemeralToken}`,
          'Content-Type': 'application/sdp',
        },
        body: offer.sdp,
      });
      if (!sdpRes.ok) {
        appendLog(`WebRTC SDP negotiation failed (HTTP ${sdpRes.status}).`, 'err');
        stopLiveSession();
        return;
      }
      answerSdp = await sdpRes.text();
    }
    await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });
    appendLog(`Live Room connected to ${minted.provider} (${minted.model}). Start speaking or share your screen!`, 'ok');
  }

  async function renderLiveRoom() {
    const root = document.getElementById('live-room-root');
    if (!root) return;
    const status = await fetch('/api/live/status').then((r) => r.json()).catch(() => ({ defaultProvider: 'openai-realtime', providers: {} }));
    const provs = status.providers || {};

    root.innerHTML = `
      <div class="panel" style="margin-bottom:16px">
        <span class="eyebrow">Loop A · Real-Time Multimodal Co-Design (Pluggable LiveProvider)</span>
        <h2 style="margin:4px 0 8px">Live Co-Design Room (Voice + Screen Share → wl-mcp)</h2>
        <p class="muted" style="font-size:12px;margin:0 0 14px">
          Share your screen and talk through Workloom or a competitor in real time. Master API keys stay strictly on the server (ephemeral WebRTC tokens only).
          Switch providers anytime with 1 click: default <strong>GPT-1.2 Live</strong> today, or <strong>Gemini Live Duplex</strong> later.
        </p>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;margin-bottom:12px">
          <label style="font-size:12px">Department Partner
            <select id="live-role" class="select-pill" style="width:100%;margin-top:4px">
              <option value="product_manager">Product Manager (PRD &amp; Psychology)</option>
              <option value="ui_ux_designer">UI/UX Designer (Stitch &amp; DESIGN.md)</option>
              <option value="product_qa">Product QA Critic (Nielsen 10)</option>
            </select>
          </label>
          <label style="font-size:12px">Routing Lane (Owner Choice)
            <select id="live-lane" class="select-pill" style="width:100%;margin-top:4px">
              <option value="full_prd_design">Full PRD + Design Flow</option>
              <option value="fast_track">Fast-Track Mode</option>
            </select>
          </label>
          <label style="font-size:12px">Live Provider Adapter
            <select id="live-provider" class="select-pill" style="width:100%;margin-top:4px">
              <option value="azure-foundry" ${status.defaultProvider === 'azure-foundry' ? 'selected' : ''}>Azure AI Foundry · GPT-1.2 Live ${provs['azure-foundry']?.configured ? '✓ (Entra ID)' : '(set AZURE_FOUNDRY_ENDPOINT)'}</option>
              <option value="openai-realtime" ${status.defaultProvider === 'openai-realtime' ? 'selected' : ''}>OpenAI Direct · GPT-1.2 Live ${provs['openai-realtime']?.configured ? '✓' : '(set OPENAI_API_KEY)'}</option>
              <option value="gemini-live" ${status.defaultProvider === 'gemini-live' ? 'selected' : ''}>Gemini Live Duplex ${provs['gemini-live']?.configured ? '✓' : '(set GEMINI_API_KEY)'}</option>
              <option value="custom" ${status.defaultProvider === 'custom' ? 'selected' : ''}>Custom Realtime Endpoint</option>
            </select>
          </label>
          <label style="font-size:12px">Session Goal
            <input id="live-goal" type="text" placeholder="e.g. Audit onboarding & draft PRD" style="width:100%;margin-top:4px;padding:7px 10px;border-radius:8px;border:1px solid #ffffff22;background:#0f172a;color:#fff;font-size:12px" />
          </label>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn-primary" id="live-start-btn" type="button">Start Live WebRTC Session</button>
          <button class="btn-secondary" id="live-screen-btn" type="button">Share Screen</button>
          <button class="btn-secondary" id="live-note-btn" type="button">Log Decision / Artifact Now</button>
          <button class="btn-secondary" id="live-stop-btn" type="button">Disconnect</button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1.2fr 1fr;gap:16px">
        <div class="panel">
          <strong style="font-size:13px">Shared Screen Preview</strong>
          <video id="live-screen-preview" autoplay muted playsinline style="width:100%;margin-top:10px;min-height:280px;background:#0b0d12;border-radius:8px;border:1px solid #ffffff1a"></video>
        </div>
        <div class="panel">
          <strong style="font-size:13px">Live Transcript &amp; wl-mcp Tool Calls</strong>
          <div id="live-transcript" style="margin-top:10px;height:280px;overflow:auto;padding:10px;background:#0b0d12;border-radius:8px;border:1px solid #ffffff1a;font-family:monospace"></div>
        </div>
      </div>
    `;

    document.getElementById('live-start-btn')?.addEventListener('click', () => startLiveSession().catch((e) => appendLog(`Error: ${e.message}`, 'err')));
    document.getElementById('live-screen-btn')?.addEventListener('click', () => shareScreen().catch((e) => appendLog(`Error: ${e.message}`, 'err')));
    document.getElementById('live-stop-btn')?.addEventListener('click', stopLiveSession);
    document.getElementById('live-note-btn')?.addEventListener('click', async () => {
      const title = window.prompt('Artifact or Decision title:');
      if (!title) return;
      const body = window.prompt('Notes from what you see on screen:') || '';
      const lane = document.getElementById('live-lane')?.value || 'full_prd_design';
      const out = await fetch('/api/live/tool-call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'wl_artifact_upsert', args: { kind: 'prd', title, lane, summary: body.slice(0, 180), body } }),
      }).then((r) => r.json());
      appendLog(out.ok ? `Logged artifact ${out.result?.artifact?.id || ''} directly into wl-mcp.` : `Error: ${out.error}`, out.ok ? 'ok' : 'err');
    });
  }

  window.renderLiveRoom = renderLiveRoom;
  document.addEventListener('click', (e) => {
    const tab = e.target.closest?.('[data-view="live"]');
    if (tab) setTimeout(renderLiveRoom, 40);
  });
})();
