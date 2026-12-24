/* Executive & Consultant Live Call Room
 * - Real Workloom LiveKit Room Bridge (connects natively via /vendor/livekit-client.umd.js + HS256 JWT)
 * - Private External Consultant Sandbox (Consultant CPO + Consultant CTO — ZERO team wake-up!)
 * - Joint Roundtable Mode: TWO distinct Azure AI Foundry GPT-1.2 Live voices (CPO: coral, CTO: verse)
 *   on the SAME call with a Turn-Taking Floor Controller & Shared Transcript Context Bus (zero echo loops!)
 * - Clean Exit: Generates a Private Consultation Memo with explicit 1-click "Promote to My Team ->" handoff
 */
(() => {
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const SVG = {
    mic: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="margin-right:6px;vertical-align:-2px"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><line x1="12" y1="17" x2="12" y2="22"/></svg>',
    screen: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="margin-right:6px;vertical-align:-2px"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>',
    link: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="margin-right:5px;vertical-align:-2px"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
    phoneOff: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="margin-right:6px;vertical-align:-2px"><path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91"/><line x1="23" y1="1" x2="1" y2="23"/></svg>',
    back: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="margin-right:5px;vertical-align:-2px"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>',
  };

  const ROLE_META = {
    consultant_partner: { short: 'Managing Partner', voice: 'ash', badge: 'SCQA & Scoping · Sandbox', accent: '#1E293B' },
    consultant_cpo: { short: 'Consultant CPO', voice: 'coral', badge: 'Product & UX · Sandbox', accent: '#4450BE' },
    consultant_cto: { short: 'Consultant CTO', voice: 'verse', badge: 'Tech & Architecture · Sandbox', accent: '#0F766E' },
    cpo: { short: 'My CPO', voice: 'coral', badge: 'Active Team · Product', accent: '#4450BE' },
    cto: { short: 'My CTO', voice: 'verse', badge: 'Active Team · Engineering', accent: '#0F766E' },
    ui_ux_designer: { short: 'Principal Designer', voice: 'sage', badge: 'Active Team · Design', accent: '#7C3AED' },
  };

  // Live call state
  let callMode = 'consult'; // 'consult' (private sandbox) | 'team' (active team)
  let callFormat = 'roundtable'; // 'roundtable' | 'partner' | 'cpo' | 'cto'
  let attachedCaseId = null;
  let kickoffContextHint = '';
  let kickoffSelectedPersonas = null;
  let activeFloorRole = null;
  let sessions = {}; // role -> { pc, dc, audioEl, role, voice, sandbox, speaking }
  let localMicStream = null;
  let localScreenStream = null;
  let screenSnapshotTimer = null;
  let livekitRoom = null;
  let livekitInfo = null;
  let livekitLoadPromise = null;
  let transcriptLines = [];
  let sandboxNotes = [];
  let isInCall = false;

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

  function loadLiveKitScript() {
    if (window.LivekitClient) return Promise.resolve(window.LivekitClient);
    if (livekitLoadPromise) return livekitLoadPromise;
    livekitLoadPromise = new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = '/vendor/livekit-client.umd.js';
      s.async = true;
      s.onload = () => resolve(window.LivekitClient || null);
      s.onerror = () => resolve(null);
      document.head.appendChild(s);
    });
    return livekitLoadPromise;
  }

  function appendLog(line, tone = 'info', speaker = null) {
    const el = document.getElementById('live-transcript');
    const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const prefix = speaker ? `[${speaker}] ` : '';
    transcriptLines.push(`${stamp} ${prefix}${line}`);
    if (transcriptLines.length > 250) transcriptLines = transcriptLines.slice(-250);
    if (!el) return;
    const row = document.createElement('div');
    const color = tone === 'err' ? 'var(--v2-bad)'
      : tone === 'ok' ? 'var(--v2-good)'
      : tone === 'warn' ? 'var(--v2-warn)'
      : tone === 'cpo' ? '#4450BE'
      : tone === 'cto' ? '#0F766E'
      : 'var(--v2-ink-2)';
    row.style.cssText = `font-size:12.5px;line-height:1.5;margin-bottom:6px;color:${color}`;
    row.innerHTML = `<span style="opacity:.55;font-size:11px;margin-right:6px">${esc(stamp)}</span>${speaker ? `<strong style="margin-right:6px">${esc(speaker)}:</strong>` : ''}${esc(line)}`;
    el.appendChild(row);
    el.scrollTop = el.scrollHeight;
  }

  function updateFloorUI() {
    document.querySelectorAll('.v2-speaker-card').forEach((card) => {
      const r = card.dataset.role;
      const isFloor = r === activeFloorRole && isInCall;
      const sess = sessions[r];
      card.classList.toggle('is-speaking', Boolean(isFloor && sess?.speaking));
      card.classList.toggle('has-floor', Boolean(isFloor));
      const st = card.querySelector('.v2-speaker-state');
      if (st) {
        if (!isInCall) st.textContent = 'Ready to join';
        else if (sess?.speaking) st.textContent = 'Speaking live...';
        else if (isFloor) st.textContent = 'Has the floor · Listening';
        else st.textContent = 'Listening to room';
      }
    });
  }

  function setFloor(role, { triggerReply = false, prompt = '' } = {}) {
    if (!sessions[role]) return;
    activeFloorRole = role;
    // Gate peer AI sessions so only the active floor speaker responds automatically (zero cross-talk!)
    for (const [r, s] of Object.entries(sessions)) {
      const isMe = r === role;
      if (s.protocol === 'gpt-live') {
        if (s.micTrack) s.micTrack.enabled = isMe;
        continue;
      }
      if (!s.dc || s.dc.readyState !== 'open') continue;
      s.dc.send(JSON.stringify({
        type: 'session.update',
        session: {
          turn_detection: {
            type: 'server_vad',
            create_response: isMe,
            interrupt_response: true,
          },
        },
      }));
      if (!isMe) {
        try { s.dc.send(JSON.stringify({ type: 'response.cancel' })); } catch {}
      }
    }
    const target = sessions[role];
    if (triggerReply && target.dc?.readyState === 'open' && target.protocol !== 'gpt-live') {
      if (prompt) {
        target.dc.send(JSON.stringify({
          type: 'conversation.item.create',
          item: {
            type: 'message',
            role: 'user',
            content: [{ type: 'input_text', text: prompt }],
          },
        }));
      }
      target.dc.send(JSON.stringify({ type: 'response.create' }));
    }
    updateFloorUI();
  }

  function relayPeerTranscript(fromRole, text) {
    const clean = String(text || '').trim();
    if (!clean) return;
    const label = ROLE_META[fromRole]?.short || fromRole;
    for (const [r, s] of Object.entries(sessions)) {
      if (r === fromRole || !s.dc || s.dc.readyState !== 'open') continue;
      if (s.protocol === 'gpt-live') continue;
      s.dc.send(JSON.stringify({
        type: 'conversation.item.create',
        item: {
          type: 'message',
          role: 'user',
          content: [{ type: 'input_text', text: `[${label} just said on this call]: ${clean}` }],
        },
      }));
    }
  }

  function sendScreenSnapshotToAgents() {
    const vid = document.getElementById('live-screen-video');
    if (!vid || !vid.videoWidth || !vid.videoHeight) return;
    const realtimeSessions = Object.values(sessions).filter((s) => s.protocol !== 'gpt-live' && s.dc && s.dc.readyState === 'open');
    if (!realtimeSessions.length) return;
    try {
      const c = document.createElement('canvas');
      const maxW = 960;
      const scale = Math.min(1, maxW / vid.videoWidth);
      c.width = Math.round(vid.videoWidth * scale);
      c.height = Math.round(vid.videoHeight * scale);
      const ctx = c.getContext('2d');
      ctx.drawImage(vid, 0, 0, c.width, c.height);
      const dataUrl = c.toDataURL('image/jpeg', 0.65);
      for (const s of realtimeSessions) {
        s.dc.send(JSON.stringify({
          type: 'conversation.item.create',
          item: {
            type: 'message',
            role: 'user',
            content: [{ type: 'input_image', image_url: dataUrl }],
          },
        }));
      }
    } catch { /* ignore snapshot failure */ }
  }

  async function bindNativeScreenVideoTrack(videoTrack) {
    for (const s of Object.values(sessions)) {
      if (s.videoSender) {
        try { await s.videoSender.replaceTrack(videoTrack || null); } catch { /* non-fatal */ }
      }
    }
  }

  async function renderAgentStage(ref, callout = '') {
    const stage = document.getElementById('live-agent-stage');
    if (!stage) return;
    stage.innerHTML = '<div class="muted" style="padding:14px">Loading presentation...</div>';
    try {
      if (ref.startsWith('artifact:')) {
        const id = ref.slice('artifact:'.length);
        const r = await fetch(`/api/artifacts/${encodeURIComponent(id)}`).then((x) => x.json());
        const art = r.artifact || r;
        stage.innerHTML = `
          ${callout ? `<div class="v2-stage-callout">${esc(callout)}</div>` : ''}
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
            <strong style="font-size:13px">${esc(art.id || id)} · ${esc(art.title || '')}</strong>
            ${art.htmlPreviewUrl ? `<a href="${esc(art.htmlPreviewUrl)}" target="_blank" class="btn-secondary" style="font-size:11px;padding:4px 10px;text-decoration:none">Open Full Screen</a>` : ''}
          </div>
          ${art.htmlPreviewUrl
            ? `<iframe src="${esc(art.htmlPreviewUrl)}" style="width:100%;height:310px;border:1px solid var(--v2-line);border-radius:10px;background:#fff"></iframe>`
            : `<pre style="white-space:pre-wrap;font-size:12px;max-height:310px;overflow:auto;background:var(--v2-sunken);padding:12px;border-radius:10px;border:1px solid var(--v2-line)">${esc((art.body || art.summary || '').slice(0, 6000))}</pre>`}
        `;
      } else {
        const f = await fetch(`/api/org/file?ref=${encodeURIComponent(ref)}`).then((x) => x.json());
        stage.innerHTML = `
          ${callout ? `<div class="v2-stage-callout">${esc(callout)}</div>` : ''}
          <strong style="font-size:13px;display:block;margin-bottom:8px">${esc(f.title || ref)}</strong>
          <pre style="white-space:pre-wrap;font-size:12px;max-height:310px;overflow:auto;background:var(--v2-sunken);padding:12px;border-radius:10px;border:1px solid var(--v2-line)">${esc((f.content || '').slice(0, 6000))}</pre>
        `;
      }
    } catch (err) {
      stage.innerHTML = `<div style="padding:12px;color:var(--v2-bad)">Could not load ${esc(ref)}: ${esc(err.message)}</div>`;
    }
  }

  async function connectSingleAgent({ role, roundtable, goal, provider, isInitialFloor }) {
    const sandbox = role.startsWith('consultant_');
    const voice = ROLE_META[role]?.voice || 'verse';
    const lane = sandbox ? 'consultant_sandbox' : 'full_prd_design';

    const minted = await fetch('/api/live/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role, lane, goal, provider, roundtable, voice, caseId: attachedCaseId }),
    }).then((r) => r.json());
    if (!minted.ready) throw new Error(minted.reason || minted.error || 'Voice provider is not ready.');

    const pc = new RTCPeerConnection();
    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    const protocol = minted.protocol || 'realtime';
    const sessObj = {
      pc,
      dc: null,
      audioEl,
      role,
      voice: minted.voice || voice,
      sandbox,
      protocol,
      speaking: false,
      micTrack: null,
      videoSender: null,
      inBuf: '',
      outBuf: '',
    };
    sessions[role] = sessObj;

    pc.ontrack = (ev) => {
      audioEl.srcObject = ev.streams[0];
      audioEl.play().catch(() => {});
      // If connected to Workloom LiveKit room, publish AI audio track so invited humans hear it too!
      if (livekitRoom && ev.streams[0]?.getAudioTracks?.()?.[0]) {
        try {
          livekitRoom.localParticipant.publishTrack(ev.streams[0].getAudioTracks()[0], { name: `ai-${role}` }).catch(() => {});
        } catch { /* non-fatal */ }
      }
    };

    if (localMicStream) {
      localMicStream.getAudioTracks().forEach((t) => {
        const cloned = t.clone();
        if (protocol === 'gpt-live' && roundtable && !isInitialFloor) {
          cloned.enabled = false;
        }
        sessObj.micTrack = cloned;
        pc.addTrack(cloned, localMicStream);
      });
    }

    // Native full-duplex live video transceiver for GPT-Live-1.2 (streams screen share natively!)
    if (minted.supportsNativeVideo || protocol === 'gpt-live') {
      const vt = pc.addTransceiver('video', { direction: 'sendonly' });
      sessObj.videoSender = vt.sender;
      const existingScreenTrack = localScreenStream?.getVideoTracks?.()?.[0];
      if (existingScreenTrack) {
        try { await vt.sender.replaceTrack(existingScreenTrack); } catch { /* non-fatal */ }
      }
    }

    const dc = pc.createDataChannel('oai-events');
    sessObj.dc = dc;

    dc.onopen = () => {
      if (sessObj.protocol === 'gpt-live') {
        // GPT-Live-1.2 session instructions, audio.output.voice & client delegation are configured at POST /openai/v1/live/sessions
        appendLog(`${ROLE_META[role]?.short || role} ready (GPT-1.2 Live full-duplex voice + native screen vision + Deep Brain).`, 'ok');
        updateFloorUI();
        return;
      }
      dc.send(JSON.stringify({
        type: 'session.update',
        session: {
          instructions: minted.instructions,
          voice: minted.voice || voice,
          tools: minted.tools || [],
          modalities: ['audio', 'text'],
          turn_detection: {
            type: 'server_vad',
            create_response: isInitialFloor,
            interrupt_response: true,
          },
        },
      }));
      if (isInitialFloor) {
        const opener = roundtable
          ? `We just joined a Joint Roundtable call with the CEO (your peer ${role.includes('cpo') ? 'CTO' : 'CPO'} is also on the call). Greet the CEO warmly in 1-2 crisp sentences, confirm this is ${sandbox ? 'a private sandbox consultation (team stays asleep)' : 'an active executive call'}, and ask one sharp question to start.`
          : `We just joined a live voice call with the CEO. Greet them warmly in 1-2 crisp sentences and ask what they want to walk through first.`;
        dc.send(JSON.stringify({
          type: 'conversation.item.create',
          item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: opener }] },
        }));
        dc.send(JSON.stringify({ type: 'response.create' }));
      }
      updateFloorUI();
    };

    dc.onmessage = async (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        const speakerLabel = ROLE_META[role]?.short || role;
        const tone = role.includes('cpo') ? 'cpo' : 'cto';

        // --- GPT-Live-1.2 Native Events ---
        if (msg.type === 'session.started') {
          updateFloorUI();
          return;
        }
        if (msg.type === 'session.input_transcript.delta') {
          sessObj.inBuf += String(msg.delta || msg.text || '');
          return;
        }
        if (msg.type === 'session.input_transcript.done' || msg.type === 'session.input_transcript.completed') {
          const text = String(msg.transcript || msg.text || sessObj.inBuf || '').trim();
          sessObj.inBuf = '';
          if (text && role === activeFloorRole) appendLog(text, 'info', 'You');
          return;
        }
        if (msg.type === 'session.output_transcript.delta') {
          sessObj.speaking = true;
          sessObj.outBuf += String(msg.delta || msg.text || '');
          updateFloorUI();
          return;
        }
        if (msg.type === 'session.output_transcript.done' || msg.type === 'session.output_transcript.completed') {
          const text = String(msg.transcript || msg.text || sessObj.outBuf || '').trim();
          sessObj.outBuf = '';
          sessObj.speaking = false;
          updateFloorUI();
          if (text) {
            appendLog(text, tone, speakerLabel);
            if (roundtable) relayPeerTranscript(role, text);
          }
          return;
        }
        if (msg.type === 'session.delegation.created') {
          const delId = msg.delegation?.id || msg.delegation_id;
          if (!delId) return;
          try {
            dc.send(JSON.stringify({ type: 'session.thinking.append', delegation_id: delId, content: '' }));
          } catch {}
          appendLog('Consulting Deep Brain (AI Brain + Codebase + Live Web)...', 'warn', speakerLabel);
          try {
            const delRes = await fetch(minted.delegateUrl || '/api/live/delegate', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                role,
                sandbox,
                goal,
                caseId: attachedCaseId,
                transcript: transcriptLines.slice(-14).join('\n'),
                delegationContext: JSON.stringify(msg.delegation || {}),
              }),
            }).then((r) => r.json());
            const commentary = String(delRes?.commentary || 'No additional evidence found; continue advising concisely.').slice(0, 1400);
            if (delRes?.evidenceCounts) {
              const ec = delRes.evidenceCounts;
              appendLog(`Deep Brain (${delRes.backendModel || 'gpt-6.3-astra'}): ${ec.brainHits} memory · ${ec.codeFiles} code files · ${ec.webCitations} web citations`, 'ok', speakerLabel);
            }
            if (dc.readyState === 'open') {
              dc.send(JSON.stringify({ type: 'session.commentary.append', delegation_id: delId, content: commentary }));
            }
          } catch (delErr) {
            if (dc.readyState === 'open') {
              dc.send(JSON.stringify({ type: 'session.commentary.append', delegation_id: delId, content: `Lookup note: ${delErr.message}` }));
            }
          }
          return;
        }
        if (msg.type === 'error' || msg.type === 'session.error') {
          const errMsg = msg.error?.message || msg.message || JSON.stringify(msg);
          appendLog(`Voice stream notice: ${errMsg}`, 'warn', speakerLabel);
          return;
        }

        // --- Legacy Realtime Events ---
        if (msg.type === 'response.created' || msg.type === 'output_audio_buffer.started') {
          sessObj.speaking = true;
          updateFloorUI();
        } else if (msg.type === 'response.done' || msg.type === 'output_audio_buffer.stopped') {
          sessObj.speaking = false;
          updateFloorUI();
        } else if (msg.type === 'input_audio_buffer.speech_started') {
          // Human barge-in! Cancel any AI currently speaking
          for (const s of Object.values(sessions)) {
            s.speaking = false;
            if (s.protocol !== 'gpt-live') {
              try { s.dc?.send(JSON.stringify({ type: 'response.cancel' })); } catch {}
            }
          }
          updateFloorUI();
        } else if (msg.type === 'conversation.item.input_audio_transcription.completed' && msg.transcript) {
          if (role === activeFloorRole) appendLog(msg.transcript, 'info', 'You');
        } else if (msg.type === 'response.audio_transcript.done' && msg.transcript) {
          appendLog(msg.transcript, tone, speakerLabel);
          if (roundtable) relayPeerTranscript(role, msg.transcript);
        } else if (msg.type === 'response.function_call_arguments.done') {
          const args = JSON.parse(msg.arguments || '{}');
          if (msg.name === 'hand_off_floor') {
            const targetRole = sessions[args.to] ? args.to : Object.keys(sessions).find((k) => k !== role);
            appendLog(`Passing floor to ${ROLE_META[targetRole]?.short || targetRole}${args.prompt ? `: "${args.prompt}"` : ''}`, 'ok', speakerLabel);
            dc.send(JSON.stringify({
              type: 'conversation.item.create',
              item: { type: 'function_call_output', call_id: msg.call_id, output: JSON.stringify({ ok: true, handedOffTo: targetRole }) },
            }));
            if (targetRole) {
              setTimeout(() => setFloor(targetRole, {
                triggerReply: true,
                prompt: args.prompt || `${speakerLabel} just handed the floor to you. Give your concise perspective (2-4 sentences) and either challenge or build on their point.`,
              }), 250);
            }
            return;
          }

          appendLog(`Using ${msg.name}...`, 'warn', speakerLabel);
          const toolRes = await fetch('/api/live/tool-call', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: msg.name, args, sandbox }),
          }).then((r) => r.json());

          if (toolRes?.result?.stageAction === 'present_artifact') {
            renderAgentStage(toolRes.result.ref, toolRes.result.callout);
          }
          if (toolRes?.result?.noteAction === 'save_consultation_note' && toolRes.result.entry) {
            sandboxNotes.push(toolRes.result.entry);
            renderLiveNotesBox();
          }
          if (toolRes?.result?.backendModel) {
            appendLog(`Deep Brain (${toolRes.result.backendModel}): ${String(toolRes.result.answer || '').slice(0, 220)}`, 'ok', speakerLabel);
          }
          if (toolRes?.result?.deepPagesRead) {
            appendLog(`Deep Web Research: ${toolRes.result.totalCitations} citations · ${toolRes.result.deepPagesRead.length} full pages read`, 'ok', speakerLabel);
          }
          if (toolRes?.result?.diligence) {
            appendLog(`Codebase Diligence (read-only): ${(toolRes.result.diligence.matches || []).length} matching files inspected`, 'ok', speakerLabel);
          }
          dc.send(JSON.stringify({
            type: 'conversation.item.create',
            item: { type: 'function_call_output', call_id: msg.call_id, output: JSON.stringify(toolRes.result || toolRes) },
          }));
          dc.send(JSON.stringify({ type: 'response.create' }));
        }
      } catch { /* ignore malformed event */ }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    let answerSdp = '';
    if (minted.signalingMode === 'server-sdp-proxy') {
      const proxyRes = await fetch(minted.sdpProxyUrl || '/api/live/webrtc-offer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sdp: offer.sdp, role, lane, goal, provider, roundtable, voice: minted.voice || voice, caseId: attachedCaseId }),
      }).then((r) => r.json());
      if (!proxyRes.ok || !proxyRes.sdpAnswer) {
        throw new Error(proxyRes.error || 'Voice signaling failed');
      }
      if (proxyRes.protocol) sessObj.protocol = proxyRes.protocol;
      answerSdp = proxyRes.sdpAnswer;
    } else {
      const sdpRes = await fetch(minted.webrtcUrl, {
        method: 'POST',
        headers: { Authorization: `Bearer ${minted.ephemeralToken}`, 'Content-Type': 'application/sdp' },
        body: offer.sdp,
      });
      answerSdp = await sdpRes.text();
      if (!sdpRes.ok) throw new Error(`Voice provider rejected WebRTC offer (HTTP ${sdpRes.status})`);
    }
    await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });
  }

  async function shareScreen() {
    try {
      localScreenStream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: false });
      const vid = document.getElementById('live-screen-video');
      if (vid) {
        vid.srcObject = localScreenStream;
        vid.style.display = 'block';
        const empty = document.getElementById('live-screen-empty');
        if (empty) empty.style.display = 'none';
      }
      const videoTrack = localScreenStream.getVideoTracks()[0];
      if (livekitRoom && videoTrack) {
        try { await livekitRoom.localParticipant.publishTrack(videoTrack, { name: 'ceo-screen' }); } catch {}
      }
      if (videoTrack) {
        await bindNativeScreenVideoTrack(videoTrack);
      }
      if (screenSnapshotTimer) clearInterval(screenSnapshotTimer);
      if (isInCall) {
        setTimeout(sendScreenSnapshotToAgents, 600);
        screenSnapshotTimer = setInterval(sendScreenSnapshotToAgents, 4500);
      }
      if (videoTrack) {
        videoTrack.onended = () => {
          if (screenSnapshotTimer) { clearInterval(screenSnapshotTimer); screenSnapshotTimer = null; }
          bindNativeScreenVideoTrack(null);
          appendLog('Screen share stopped.', 'info');
        };
      }
      appendLog('Screen share active — your advisors can now see your screen live in full-duplex video.', 'ok');
    } catch (err) {
      appendLog(`Screen share cancelled: ${err.message}`, 'warn');
    }
  }

  async function startLiveSession() {
    if (isInCall) return;
    const startBtn = document.getElementById('live-start-btn');
    if (startBtn) { startBtn.disabled = true; startBtn.textContent = 'Connecting...'; }

    const roles = selectedRoles();
    const roundtable = roles.length > 1;
    const goal = document.getElementById('live-goal')?.value.trim() || '';
    const provider = document.getElementById('live-provider')?.value || null;

    transcriptLines = [];
    sandboxNotes = [];
    renderLiveNotesBox();
    const tEl = document.getElementById('live-transcript');
    if (tEl) tEl.innerHTML = '';

    try {
      // 1. Connect Workloom LiveKit Room (real multi-party media room!)
      const lkJoin = await fetch('/api/meet/join-room', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: callMode, roles, goal }),
      }).then((r) => r.json());
      livekitInfo = lkJoin;

      if (lkJoin.livekitReady && lkJoin.livekitUrl && lkJoin.ceoToken) {
        const LK = await loadLiveKitScript();
        if (LK?.Room) {
          try {
            livekitRoom = new LK.Room({ adaptiveStream: true, dynacast: true });
            await livekitRoom.connect(lkJoin.livekitUrl, lkJoin.ceoToken);
            appendLog(`Connected to Workloom LiveKit Room (${lkJoin.roomName}).`, 'ok');
          } catch (lkErr) {
            livekitRoom = null;
            appendLog(`LiveKit room standby (${lkErr.message}); using direct encrypted WebRTC.`, 'warn');
          }
        }
      }

      // 2. Capture CEO Microphone
      localMicStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (livekitRoom && localMicStream.getAudioTracks()[0]) {
        try { await livekitRoom.localParticipant.publishTrack(localMicStream.getAudioTracks()[0], { name: 'ceo-mic' }); } catch {}
      }

      // 3. Connect 1 or 2 AI Voice Agents (Joint Roundtable = CPO coral + CTO verse)
      isInCall = true;
      activeFloorRole = roles[0];
      for (let i = 0; i < roles.length; i++) {
        const r = roles[i];
        appendLog(`Joining ${ROLE_META[r]?.short || r} (${ROLE_META[r]?.voice})...`, 'info');
        await connectSingleAgent({ role: r, roundtable, goal, provider, isInitialFloor: i === 0 });
      }
      if (localScreenStream) {
        setTimeout(sendScreenSnapshotToAgents, 800);
        screenSnapshotTimer = setInterval(sendScreenSnapshotToAgents, 4500);
      }

      const controls = document.getElementById('live-active-controls');
      if (controls) controls.style.display = 'flex';
      const meetLinkBtn = document.getElementById('live-copy-meet-btn');
      if (meetLinkBtn && livekitInfo?.meetUrl) meetLinkBtn.style.display = 'inline-flex';
      if (startBtn) { startBtn.disabled = true; startBtn.textContent = 'Live on Call'; }
      updateFloorUI();
      appendLog(roundtable
        ? 'Joint Roundtable live! Both CPO & CTO hear you and listen to each other without overlapping.'
        : 'Call connected. Speak naturally or share your screen anytime.', 'ok');
    } catch (err) {
      appendLog(`Could not start call: ${err.message}`, 'err');
      await stopLiveSession({ skipMemo: true });
    }
  }

  async function stopLiveSession({ skipMemo = false, launchDeepResearch = false, rebakeAttachedCase = false } = {}) {
    const wasInCall = isInCall;
    const roles = selectedRoles();
    const goal = document.getElementById('live-goal')?.value.trim() || '';
    const savedTranscript = transcriptLines.join('\n');
    const savedNotes = [...sandboxNotes];
    const pid = activeProjectId();
    const linkedCase = attachedCaseId;

    isInCall = false;
    activeFloorRole = null;
    if (screenSnapshotTimer) { clearInterval(screenSnapshotTimer); screenSnapshotTimer = null; }
    for (const s of Object.values(sessions)) {
      try { s.dc?.close(); } catch {}
      try { s.pc?.close(); } catch {}
      try { s.audioEl.srcObject = null; } catch {}
    }
    sessions = {};
    if (livekitRoom) {
      try { await livekitRoom.disconnect(); } catch {}
      livekitRoom = null;
    }
    if (localMicStream) { localMicStream.getTracks().forEach((t) => t.stop()); localMicStream = null; }
    if (localScreenStream) { localScreenStream.getTracks().forEach((t) => t.stop()); localScreenStream = null; }

    const startBtn = document.getElementById('live-start-btn');
    if (startBtn) { startBtn.disabled = false; startBtn.innerHTML = `${SVG.mic}Start Live Call`; }
    const controls = document.getElementById('live-active-controls');
    if (controls) controls.style.display = 'none';
    updateFloorUI();

    if (rebakeAttachedCase && linkedCase) {
      appendLog(`Re-baking Case ${linkedCase} with your follow-up call clarifications...`, 'ok');
      try {
        const res = await fetch(`/api/consultancy/engagements/${encodeURIComponent(linkedCase)}/rebake`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clarifications: goal || 'Incorporate follow-up review call feedback and clarifications.',
            followUpTranscript: savedTranscript,
          }),
        }).then((r) => r.json());
        if (res.ok) {
          attachedCaseId = null;
          window.openConsultancyCases?.(linkedCase);
          return;
        }
      } catch (e) { appendLog(`Re-bake error: ${e.message}`, 'err'); }
    }

    if (launchDeepResearch) {
      appendLog('Handing call transcript & notes to the 7-persona MBB Deep Research Engine...', 'ok');
      try {
        const res = await fetch('/api/consultancy/engagements', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            problem: goal || 'Deep consulting research from live CEO kickoff call',
            contextHint: [kickoffContextHint, `Initiated from live Kickoff Call (${roles.join(', ')}).`].filter(Boolean).join('\n'),
            selectedPersonas: kickoffSelectedPersonas,
            projectId: pid,
            kickoffTranscript: savedTranscript,
            kickoffNotes: savedNotes,
          }),
        }).then((r) => r.json());
        if (res.ok && res.engagement) {
          window.openConsultancyCases?.(res.engagement.id);
          return;
        }
      } catch (e) { appendLog(`Deep research launch failed: ${e.message}`, 'err'); }
    }

    if (wasInCall && !skipMemo && callMode === 'consult' && (transcriptLines.length > 1 || savedNotes.length > 0)) {
      appendLog('Generating private Consultation Memo (your active team stays untouched)...', 'ok');
      try {
        const res = await fetch('/api/consultations/memo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: goal || `Consultation (${roles.map((r) => ROLE_META[r]?.short || r).join(' + ')})`,
            roles,
            goal,
            projectId: pid,
            transcript: savedTranscript,
            notes: savedNotes,
          }),
        }).then((r) => r.json());
        if (res.ok && res.memo) {
          appendLog(`Saved private Consultation Memo ${res.memo.id}. Review or promote below.`, 'ok');
          renderConsultationMemos(res.memo.id);
        }
      } catch (e) {
        appendLog(`Memo save warning: ${e.message}`, 'warn');
      }
    }
  }

  function renderLiveNotesBox() {
    const box = document.getElementById('live-sandbox-notes');
    if (!box) return;
    if (!sandboxNotes.length) {
      box.innerHTML = '<div class="muted" style="font-size:12px">Takeaways captured by your consultants during this call will appear here — completely isolated from your active team.</div>';
      return;
    }
    box.innerHTML = sandboxNotes.map((n) => `
      <div style="padding:8px 10px;border:1px solid var(--v2-line);border-radius:8px;margin-bottom:6px;background:var(--v2-sunken);font-size:12px">
        <strong style="color:var(--v2-accent-ink);text-transform:uppercase;font-size:10.5px">${esc(n.category)} · ${esc(ROLE_META[n.author]?.short || n.author)}</strong>
        <div style="margin-top:2px;color:var(--v2-ink)">${esc(n.note)}</div>
      </div>
    `).join('');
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
        el.innerHTML = '<div class="muted" style="font-size:12.5px">No private consultation memos yet. Start a Consultant call above — when you end it, a crisp summary with options & 1-click Team Handoff buttons appears right here.</div>';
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
          const prev = btn.textContent;
          btn.textContent = 'Handing off...';
          try {
            const res = await fetch(`/api/consultations/${encodeURIComponent(btn.dataset.id)}/promote`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ target: btn.dataset.target }),
            }).then((r) => r.json());
            if (!res.ok) throw new Error(res.error || 'Promotion failed');
            renderConsultationMemos(btn.dataset.id);
            if (btn.dataset.target === 'cpo_full_flow' && typeof window.wrklSwitchView === 'function') {
              window.wrklSwitchView('departments');
            }
          } catch (e) {
            btn.disabled = false;
            btn.textContent = prev;
            appendLog(`Promotion error: ${e.message}`, 'err');
          }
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
    const root = document.getElementById('live-root') || document.getElementById('view-live');
    if (!root) return;
    if (preset?.mode) callMode = preset.mode;
    if (preset?.format) callFormat = preset.format;
    if (preset?.caseId !== undefined) attachedCaseId = preset.caseId;

    const roles = selectedRoles();
    const isSandbox = callMode === 'consult';

    // 1. Instant 0ms paint — NEVER show a blank screen while fetching status/artifacts
    root.innerHTML = `
      <div class="v2-page-head">
        <div>
          <div class="eyebrow">${isSandbox ? 'PRIVATE ADVISORY SANDBOX · TEAM STAYS ASLEEP' : 'ACTIVE EXECUTIVE SYNC · CONNECTED TO YOUR TEAM'}</div>
          <h1>${isSandbox ? 'Live Advisory Call &amp; Roundtable' : 'Active Team Call Room'}</h1>
          <p class="v2-lead">${isSandbox ? 'Share your screen and talk live with Consultant CPO &amp; Consultant CTO on the same call — zero tasks created until you promote a memo.' : 'Make live product &amp; architectural decisions with your active team.'}</p>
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

      <div id="live-summons-slot"></div>

      <div class="panel" style="padding:20px;margin-bottom:16px">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:14px">
          <div>
            <span class="eyebrow">${isSandbox ? 'PRIVATE SANDBOX · ZERO TEAM WAKE-UP · READ-ONLY ADVISORS' : 'ACTIVE EXECUTIVE SYNC · DIRECTLY CONNECTED TO YOUR TEAM'}</span>
            <h2 style="margin:4px 0 6px;font-size:20px">${isSandbox ? 'Consult Privately Before Waking Your Team' : 'Live Sync With Your Active CPO / CTO'}</h2>
            <p class="muted" style="margin:0;font-size:13px">
              ${isSandbox
                ? 'Show your screen, talk through pain points, and get unfiltered options. Nothing touches your active tasks until you promote a memo.'
                : 'Make live product & technical decisions together. Disagree & Commit protocol active.'}
            </p>
          </div>
        </div>

        ${attachedCaseId ? `
          <div style="margin-bottom:14px;padding:10px 14px;border-radius:8px;background:var(--v2-soft);border:1px solid rgba(68,80,190,.25);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
            <span style="font-size:12.5px;color:var(--v2-accent-ink)"><strong>Follow-Up Review Call Attached:</strong> <span class="mono">${esc(attachedCaseId)}</span> — your consultants have the full Board Memo &amp; Red-Team Bake loaded in voice memory!</span>
            <button class="btn-secondary" id="live-detach-case" type="button" style="font-size:11.5px;padding:4px 9px">Detach</button>
          </div>
        ` : ''}

        <div class="v2-format-grid" style="margin-bottom:14px;grid-template-columns:repeat(auto-fit,minmax(210px,1fr))">
          <button class="v2-format-card ${callFormat === 'roundtable' ? 'active' : ''}" data-format="roundtable" type="button">
            <div class="v2-format-title">Joint Roundtable (CPO + CTO)</div>
            <div class="muted" style="font-size:12px">Two distinct voices on the same call — CPO covers product/UX, CTO inspects real code, and they listen to each other.</div>
          </button>
          ${isSandbox ? `
          <button class="v2-format-card ${callFormat === 'partner' ? 'active' : ''}" data-format="partner" type="button">
            <div class="v2-format-title">Managing Partner (Kickoff)</div>
            <div class="muted" style="font-size:12px">SCQA scoping, sharp clarifying interrogation, redirects &amp; deep research framing before launching the 7-persona pod.</div>
          </button>` : ''}
          <button class="v2-format-card ${callFormat === 'cpo' ? 'active' : ''}" data-format="cpo" type="button">
            <div class="v2-format-title">${isSandbox ? 'Consultant CPO' : 'My CPO'}</div>
            <div class="muted" style="font-size:12px">Product strategy, customer simplicity, UX critiques, and live deep competitor research.</div>
          </button>
          <button class="v2-format-card ${callFormat === 'cto' ? 'active' : ''}" data-format="cto" type="button">
            <div class="v2-format-title">${isSandbox ? 'Consultant CTO' : 'My CTO'}</div>
            <div class="muted" style="font-size:12px">Live read-only codebase inspection, architecture feasibility, latency, and security tradeoffs.</div>
          </button>
        </div>

        <div style="display:grid;grid-template-columns:1fr 240px;gap:10px;margin-bottom:14px" class="v2-grid-call-inputs">
          <input id="live-goal" class="v2-input" value="${esc(preset?.goal || '')}" placeholder="What do you want to discuss or show on screen? (e.g. Simplify our dashboard entry/exit flows)" />
          <select id="live-provider" class="v2-select" aria-label="Voice Provider">
            <option value="azure-foundry" selected>Azure GPT-1.2 Live (Ready)</option>
            <option value="openai-realtime">OpenAI GPT-1.2 Live</option>
            <option value="gemini-live">Gemini Live Duplex</option>
          </select>
        </div>

        <div class="v2-speakers-row" style="margin-bottom:14px">
          ${roles.map((r) => `
            <div class="v2-speaker-card" data-role="${esc(r)}">
              <div class="v2-speaker-dot" style="background:${ROLE_META[r]?.accent || '#4450BE'}"></div>
              <div style="min-width:0">
                <div style="font-weight:600;font-size:13.5px">${esc(ROLE_META[r]?.short || r)} <span class="muted" style="font-weight:400;font-size:11.5px">· voice: ${esc(ROLE_META[r]?.voice || 'verse')}</span></div>
                <div class="v2-speaker-state muted" style="font-size:12px">Ready to join</div>
              </div>
              <span class="v2-nav-pill" style="margin-left:auto">${esc(ROLE_META[r]?.badge || '')}</span>
            </div>
          `).join('')}
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <button class="btn-primary" id="live-start-btn" type="button" style="padding:10px 18px;font-size:13.5px">${SVG.mic}Start Live Call</button>
          <button class="btn-secondary" id="live-screen-btn" type="button" style="padding:10px 14px">${SVG.screen}Share My Screen</button>
          ${isSandbox && !attachedCaseId ? `<button class="btn-primary" id="live-launch-research-btn" type="button" style="padding:10px 14px;background:var(--v2-good) !important">End Call &amp; Launch Deep MBB Research →</button>` : ''}
          ${isSandbox && attachedCaseId ? `<button class="btn-primary" id="live-rebake-case-btn" type="button" style="padding:10px 14px;background:var(--v2-good) !important">End Call &amp; Re-Bake ${esc(attachedCaseId)} v2 →</button>` : ''}
          <button class="btn-secondary" id="live-stop-btn" type="button" style="padding:10px 14px;color:var(--v2-bad)">${SVG.phoneOff}${isSandbox ? 'End & Save Memo' : 'End Call'}</button>
          <button class="btn-secondary" id="live-copy-meet-btn" type="button" style="display:none;padding:10px 12px">${SVG.link}Copy Workloom Meet Link</button>
          <select id="live-stage-pick" class="v2-select" style="width:auto;min-width:210px;margin-left:auto">
            <option value="">Show an Artifact on Stage...</option>
            <option value="contract:product-bible">PRODUCT_BIBLE.md</option>
            <option value="contract:design-md">DESIGN.md</option>
          </select>
        </div>

        <div id="live-active-controls" style="display:none;gap:8px;flex-wrap:wrap;align-items:center;margin-top:12px;padding-top:12px;border-top:1px solid var(--v2-line)">
          <span class="muted" style="font-size:12px;font-weight:600">Floor Control:</span>
          ${roles.map((r) => `<button class="btn-secondary v2-floor-btn" data-floor="${esc(r)}" type="button" style="font-size:12px;padding:6px 11px">Ask ${esc(ROLE_META[r]?.short || r)}</button>`).join('')}
          ${roles.length > 1 ? `<button class="btn-secondary" id="live-debate-btn" type="button" style="font-size:12px;padding:6px 11px">Let Them Debate This</button>` : ''}
          <button class="btn-secondary" id="live-snap-btn" type="button" style="font-size:12px;padding:6px 11px;margin-left:auto">Send Fresh Screen Snapshot</button>
        </div>
      </div>

      <div class="v2-grid-2" style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px">
        <div class="panel" style="padding:14px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
            <strong style="font-size:13px">Your Shared Screen (Seen Live)</strong>
            <span class="muted" style="font-size:11.5px">Click "Share My Screen" to walk them through your dashboard</span>
          </div>
          <div id="live-screen-empty" style="height:260px;border:1px dashed var(--v2-line-strong);border-radius:10px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;color:var(--v2-muted);font-size:13px;background:var(--v2-sunken)">
            <div>No screen shared yet</div>
            <button class="btn-secondary" id="live-screen-empty-btn" type="button" style="font-size:12px">${SVG.screen}Share Window or Tab</button>
          </div>
          <video id="live-screen-video" autoplay playsinline muted style="display:none;width:100%;height:260px;object-fit:contain;background:#0f172a;border-radius:10px"></video>
        </div>

        <div class="panel" style="padding:14px">
          <strong style="font-size:13px;display:block;margin-bottom:8px">${isSandbox ? 'Live Consultation Notes (Private Sandbox)' : 'Advisor Shared Stage'}</strong>
          ${isSandbox ? `<div id="live-sandbox-notes" style="min-height:95px;max-height:130px;overflow:auto;margin-bottom:10px"></div>` : ''}
          <div id="live-agent-stage" style="min-height:${isSandbox ? '120px' : '260px'};border:1px dashed var(--v2-line-strong);border-radius:10px;padding:12px;color:var(--v2-muted);font-size:12.5px">
            Artboards, PRDs, or Bibles shared during the call render right here.
          </div>
        </div>
      </div>

      <div class="panel" style="padding:14px;margin-bottom:16px">
        <strong style="font-size:13px">Live Conversation &amp; Floor Handoffs</strong>
        <div id="live-transcript" style="margin-top:8px;height:185px;overflow:auto;padding:10px;background:var(--v2-sunken);border-radius:8px;border:1px solid var(--v2-line)"></div>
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

    root.querySelector('.v2-back-home').onclick = () => window.wrklSwitchView?.('home');
    root.querySelectorAll('[data-consult-tab]').forEach((b) => {
      b.onclick = () => {
        if (b.dataset.consultTab === 'call') return;
        if (isInCall) return appendLog('End the live call before switching tabs.', 'warn');
        window.renderConsultancyHub?.(b.dataset.consultTab);
      };
    });
    root.querySelectorAll('.v2-seg-btn[data-mode]').forEach((b) => {
      b.onclick = () => {
        if (isInCall) return appendLog('End the current call before switching between Sandbox and Active Team.', 'warn');
        callMode = b.dataset.mode;
        renderLiveRoom();
      };
    });
    root.querySelectorAll('.v2-format-card').forEach((b) => {
      b.onclick = () => {
        if (isInCall) return appendLog('End the current call before changing participants.', 'warn');
        callFormat = b.dataset.format;
        renderLiveRoom();
      };
    });

    document.getElementById('live-start-btn').onclick = () => startLiveSession();
    document.getElementById('live-screen-btn').onclick = () => shareScreen();
    const emptyScrBtn = document.getElementById('live-screen-empty-btn');
    if (emptyScrBtn) emptyScrBtn.onclick = () => shareScreen();
    document.getElementById('live-stop-btn').onclick = () => stopLiveSession();
    const launchResBtn = document.getElementById('live-launch-research-btn');
    if (launchResBtn) launchResBtn.onclick = () => stopLiveSession({ skipMemo: true, launchDeepResearch: true });
    const rebakeCallBtn = document.getElementById('live-rebake-case-btn');
    if (rebakeCallBtn) rebakeCallBtn.onclick = () => stopLiveSession({ skipMemo: true, rebakeAttachedCase: true });
    const detachBtn = document.getElementById('live-detach-case');
    if (detachBtn) detachBtn.onclick = () => { attachedCaseId = null; renderLiveRoom(); };
    document.getElementById('live-stage-pick').onchange = (e) => { if (e.target.value) renderAgentStage(e.target.value, 'Shared on Stage'); };

    const copyMeetBtn = document.getElementById('live-copy-meet-btn');
    if (copyMeetBtn) {
      copyMeetBtn.onclick = async () => {
        const u = livekitInfo?.meetUrl || location.href;
        try { await navigator.clipboard.writeText(u); copyMeetBtn.textContent = 'Copied Link'; setTimeout(() => { copyMeetBtn.innerHTML = `${SVG.link}Copy Workloom Meet Link`; }, 1500); } catch {}
      };
    }

    root.querySelectorAll('.v2-floor-btn').forEach((b) => {
      b.onclick = () => {
        const target = b.dataset.floor;
        appendLog(`You gave the floor to ${ROLE_META[target]?.short || target}.`, 'ok');
        setFloor(target, { triggerReply: true, prompt: 'The CEO just gave you the floor. Share your concise, honest take (2-4 sentences).' });
      };
    });
    const debateBtn = document.getElementById('live-debate-btn');
    if (debateBtn) {
      debateBtn.onclick = () => {
        const first = roles[0];
        const second = roles[1];
        appendLog('Roundtable debate started: CPO will open, then pass the floor directly to CTO.', 'ok');
        setFloor(first, {
          triggerReply: true,
          prompt: `The CEO wants you and ${ROLE_META[second]?.short || second} to debate the current topic briefly. Give your sharp 2-3 sentence product stance, then call hand_off_floor to pass directly to ${second} so they can challenge or refine it.`,
        });
      };
    }
    const snapBtn = document.getElementById('live-snap-btn');
    if (snapBtn) snapBtn.onclick = () => { sendScreenSnapshotToAgents(); appendLog('Sent fresh screen snapshot to advisors.', 'ok'); };

    renderLiveNotesBox();
    renderConsultationMemos();

    // 2. Async hydration for LiveKit badge, artifacts list, provider default, and summons banner
    const [status, meetSt, artData] = await Promise.all([
      fetch('/api/live/status').then((r) => r.json()).catch(() => ({ providers: {} })),
      fetch('/api/meet/status').then((r) => r.json()).catch(() => ({})),
      fetch('/api/artifacts').then((r) => r.json()).catch(() => ({ artifacts: [] })),
    ]);
    const lkBadge = document.getElementById('live-lk-badge');
    if (lkBadge) lkBadge.textContent = meetSt.livekitConfigured ? 'Workloom Meet LiveKit Ready' : 'Direct Voice Ready';
    const provSel = document.getElementById('live-provider');
    if (provSel && status.defaultProvider) provSel.value = status.defaultProvider;
    const stagePick = document.getElementById('live-stage-pick');
    if (stagePick && (artData.artifacts || []).length) {
      for (const a of (artData.artifacts || []).slice(0, 15)) {
        const opt = document.createElement('option');
        opt.value = `artifact:${a.id}`;
        opt.textContent = `${a.id} · ${String(a.title || '').slice(0, 40)}`;
        stagePick.appendChild(opt);
      }
    }
    const calls = meetSt.callRequests || [];
    const summonsSlot = document.getElementById('live-summons-slot');
    if (summonsSlot && calls.length) {
      summonsSlot.innerHTML = `
        <div class="panel" style="padding:12px 16px;margin-bottom:14px;background:var(--v2-warn-bg);border-color:rgba(180,83,9,.22)">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
            <strong style="color:var(--v2-warn);font-size:13px">Your Team Requested a Call: ${esc(calls[0].from.toUpperCase())} — ${esc(calls[0].topic)}</strong>
            <button class="btn-primary" id="live-accept-summons" type="button" style="font-size:12px;padding:6px 12px">Switch to Active Team Call</button>
          </div>
        </div>
      `;
      document.getElementById('live-accept-summons').onclick = () => {
        callMode = 'team';
        callFormat = calls[0].from === 'cto' ? 'cto' : 'cpo';
        renderLiveRoom({ mode: 'team', format: callFormat, goal: calls[0].topic });
      };
    }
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
