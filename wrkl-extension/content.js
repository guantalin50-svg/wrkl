/* wrkl Capture Extension — Shadow DOM Overlay + Annotated Retina Screenshot + Live 2-Way Pins
 * Reload-safe: tears down any previous invalidated instance via CustomEvent('wrkl-ext-teardown'),
 * wraps every chrome.runtime.sendMessage call safely, and guarantees overlay/cursor recovery.
 */
(() => {
  const INSTANCE_ID = `wrkl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  // Tear down any older instance (including invalidated worlds after clicking Reload in chrome://extensions)
  try { window.dispatchEvent(new CustomEvent('wrkl-ext-teardown', { detail: { next: INSTANCE_ID } })); } catch {}
  document.querySelectorAll('#wrkl-ext-host, #wrkl-ext-cursor-style').forEach((n) => n.remove());

  const host = document.createElement('div');
  host.id = 'wrkl-ext-host';
  host.dataset.instance = INSTANCE_ID;
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647';
  const shadow = host.attachShadow({ mode: 'open' });

  shadow.innerHTML = `
    <style>
      * { box-sizing: border-box; font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif; }
      .hud { position: fixed; top: 14px; left: 50%; transform: translateX(-50%); pointer-events: auto; display: none; align-items: center; gap: 10px; padding: 8px 14px; border-radius: 999px; background: rgba(17,24,39,0.95); color: #F9FAFB; border: 1px solid rgba(255,255,255,0.18); box-shadow: 0 14px 36px rgba(0,0,0,0.34); backdrop-filter: blur(10px); font-size: 12.5px; font-weight: 600; }
      .hud.visible { display: flex; }
      .hud-dot { width: 8px; height: 8px; border-radius: 99px; background: #EF4444; box-shadow: 0 0 0 3px rgba(239,68,68,0.28); }
      .hud kbd { font-family: ui-monospace, monospace; font-size: 11px; background: rgba(255,255,255,0.14); padding: 1px 6px; border-radius: 5px; }
      .hud-cancel { border: 0; border-radius: 99px; padding: 3px 9px; font-size: 11.5px; font-weight: 600; cursor: pointer; background: rgba(255,255,255,0.16); color: #fff; }
      .hud-cancel:hover { background: rgba(255,255,255,0.26); }
      .dock { position: fixed; right: 16px; bottom: 16px; pointer-events: auto; display: none; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 12px; background: rgba(17,24,39,0.94); color: #F9FAFB; border: 1px solid rgba(255,255,255,0.14); box-shadow: 0 18px 42px rgba(0,0,0,0.32); backdrop-filter: blur(10px); }
      .dock.visible { display: flex; }
      .btn { border: 0; border-radius: 8px; padding: 6px 10px; font-size: 12px; font-weight: 600; cursor: pointer; background: rgba(255,255,255,0.11); color: #F9FAFB; display: inline-flex; align-items: center; gap: 5px; }
      .btn:hover { background: rgba(255,255,255,0.19); }
      .btn.primary { background: #4450BE; color: #fff; }
      .btn.active { background: #EF4444; color: #fff; }
      .pill { font-family: ui-monospace, monospace; font-size: 11px; padding: 1px 6px; border-radius: 99px; background: rgba(255,255,255,0.18); }
      .hb { position: fixed; pointer-events: none; border: 2px solid #4450BE; background: rgba(68,80,190,0.12); border-radius: 4px; display: none; }
      .ht { position: fixed; pointer-events: none; background: #111827; color: #fff; font-size: 11px; font-family: ui-monospace, monospace; padding: 3px 7px; border-radius: 5px; display: none; max-width: 360px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; box-shadow: 0 6px 18px rgba(0,0,0,0.28); }
      .pop { position: fixed; right: 16px; bottom: 64px; width: min(390px, calc(100vw - 32px)); pointer-events: auto; background: #fff; color: #111827; border: 1px solid rgba(17,24,39,0.14); border-radius: 12px; box-shadow: 0 24px 64px rgba(17,24,39,0.26); padding: 14px; display: none; flex-direction: column; gap: 10px; }
      .pop.open { display: flex; }
      .pop-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
      .pop-sub { font-size: 11px; color: #6B7280; font-family: ui-monospace, monospace; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .pop-preview { width: 100%; max-height: 128px; object-fit: cover; object-position: top; border-radius: 7px; border: 1px solid rgba(17,24,39,0.12); display: none; }
      textarea { width: 100%; border: 1px solid rgba(17,24,39,0.18); border-radius: 8px; padding: 8px 10px; font-size: 13px; resize: vertical; min-height: 78px; color: #111827; font-family: inherit; }
      textarea:focus { outline: none; border-color: #4450BE; box-shadow: 0 0 0 3px #EEF0FC; }
      .sev-row { display: flex; gap: 5px; }
      .sev { flex: 1; border: 1px solid rgba(17,24,39,0.12); background: #F9FAFB; color: #374151; border-radius: 6px; padding: 5px; font-size: 11.5px; font-weight: 600; cursor: pointer; }
      .sev.on { background: #EEF0FC; border-color: #4450BE; color: #3742A8; }
      .meta { font-size: 11px; color: #6B7280; }
      .foot { display: flex; gap: 7px; justify-content: flex-end; align-items: center; }
      .lbtn { border: 1px solid rgba(17,24,39,0.16); background: #fff; color: #111827; border-radius: 7px; padding: 6px 11px; font-size: 12px; font-weight: 600; cursor: pointer; }
      .lbtn.primary { background: #4450BE; color: #fff; border-color: transparent; }
      .lbtn.rec { background: #FEF2F2; color: #B91C1C; border-color: #FCA5A5; }
      .toast { position: fixed; right: 16px; bottom: 64px; pointer-events: auto; background: #111827; color: #fff; padding: 8px 12px; border-radius: 8px; font-size: 12px; display: none; box-shadow: 0 12px 28px rgba(0,0,0,0.28); max-width: 360px; }
      .pin { position: fixed; pointer-events: auto; width: 22px; height: 22px; border-radius: 99px; background: #4450BE; color: #fff; font-size: 10.5px; font-weight: 700; display: grid; place-items: center; border: 2px solid #fff; box-shadow: 0 3px 10px rgba(0,0,0,0.28); cursor: pointer; transform: translate(-50%, -50%); }
      .pin.resolved { background: #0F6B48; }
    </style>
    <div id="pins-layer"></div>
    <div class="hud" id="hud">
      <span class="hud-dot"></span>
      <span>wrkl Pin Mode — Click any element to capture</span>
      <kbd>Esc</kbd>
      <button class="hud-cancel" id="hud-cancel" type="button">Cancel</button>
    </div>
    <div class="hb" id="hb"></div>
    <div class="ht" id="ht"></div>
    <div class="pop" id="pop">
      <div class="pop-head"><strong id="pop-title" style="font-size:13.5px">Pin Bug</strong><button class="lbtn" id="pop-close" type="button" style="padding:3px 8px">Esc</button></div>
      <div class="pop-sub" id="pop-target"></div>
      <img class="pop-preview" id="pop-preview" alt="Captured screenshot preview" />
      <textarea id="pop-note" placeholder="Click Mic and speak for 10s, or type what is broken…"></textarea>
      <div class="sev-row">
        <button class="sev" data-sev="p0" type="button">P0 Blocker</button>
        <button class="sev on" data-sev="p1" type="button">P1 Bug</button>
        <button class="sev" data-sev="p2" type="button">P2 Polish</button>
        <button class="sev" data-sev="ux" type="button">UX</button>
      </div>
      <div class="meta" id="pop-meta"></div>
      <div class="foot">
        <button class="lbtn" id="pop-mic" type="button" style="margin-right:auto">Mic (Speak)</button>
        <button class="lbtn" id="pop-cancel" type="button">Cancel</button>
        <button class="lbtn primary" id="pop-save" type="button">Drop Capture</button>
      </div>
    </div>
    <div class="toast" id="toast"></div>
    <div class="dock" id="dock">
      <button class="btn primary" id="btn-pin" type="button">Pin Element</button>
      <button class="btn" id="btn-flow" type="button">Flow Bug</button>
      <button class="btn" id="btn-send" type="button">Send <span class="pill" id="open-cnt">0</span></button>
      <button class="btn" id="btn-hide" type="button" title="Hide bar (Alt+Shift+B to reopen)">×</button>
    </div>
  `;
  (document.documentElement || document.body).appendChild(host);

  const hud = shadow.getElementById('hud');
  const dock = shadow.getElementById('dock');
  const hb = shadow.getElementById('hb');
  const ht = shadow.getElementById('ht');
  const pop = shadow.getElementById('pop');
  const popPreview = shadow.getElementById('pop-preview');
  const noteEl = shadow.getElementById('pop-note');
  const targetEl = shadow.getElementById('pop-target');
  const metaEl = shadow.getElementById('pop-meta');
  const openCnt = shadow.getElementById('open-cnt');
  const toastEl = shadow.getElementById('toast');
  const btnPin = shadow.getElementById('btn-pin');
  const pinsLayer = shadow.getElementById('pins-layer');

  let alive = true;
  let picking = false;
  let pendingEl = null;
  let pendingTelemetry = null;
  let pendingShotDataUrl = null;
  let selectedSev = 'p1';
  let recognition = null;
  let toastTimer = null;

  const showToast = (msg, ms = 3200) => {
    toastEl.textContent = msg;
    toastEl.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.style.display = 'none'; }, ms);
  };

  async function safeSendMessage(payload) {
    try {
      if (!chrome?.runtime?.id) {
        return { ok: false, invalidated: true, error: 'Extension was reloaded — refresh this tab once to reconnect.' };
      }
      return await chrome.runtime.sendMessage(payload);
    } catch (err) {
      const m = err?.message || String(err);
      const invalidated = /context invalidated|receiving end does not exist/i.test(m);
      return { ok: false, invalidated, error: invalidated ? 'Extension was reloaded — refresh this tab once to reconnect.' : m };
    }
  }

  function setCrosshairCursor(on) {
    let st = document.getElementById('wrkl-ext-cursor-style');
    if (on && !st) {
      st = document.createElement('style');
      st.id = 'wrkl-ext-cursor-style';
      st.textContent = '* { cursor: crosshair !important; }';
      (document.head || document.documentElement).appendChild(st);
    } else if (!on && st) {
      st.remove();
    }
  }

  function buildSelector(el) {
    if (!el || el.nodeType !== 1) return '';
    if (el.id) return `#${CSS.escape(el.id)}`;
    const dt = el.getAttribute('data-testid') || el.getAttribute('data-test');
    if (dt) return `[data-testid="${dt}"]`;
    const parts = [];
    let cur = el;
    for (let i = 0; i < 4 && cur && cur.nodeType === 1 && cur !== document.body; i++) {
      let part = cur.tagName.toLowerCase();
      if (cur.id) { parts.unshift(`#${CSS.escape(cur.id)}`); break; }
      const cls = [...(cur.classList || [])].filter(Boolean).slice(0, 2);
      if (cls.length) part += `.${cls.map((c) => CSS.escape(c)).join('.')}`;
      parts.unshift(part);
      cur = cur.parentElement;
    }
    return parts.join(' > ');
  }

  function requestPageTelemetry(x = null, y = null) {
    return new Promise((resolve) => {
      const reqId = Math.random().toString(36).slice(2);
      const timer = setTimeout(() => {
        window.removeEventListener('message', onMsg);
        resolve({ consoleLogs: [], networkLogs: [], breadcrumbs: [], reactInfo: null });
      }, 650);
      function onMsg(ev) {
        if (ev.source !== window || ev.data?.source !== 'wrkl-ext-page' || ev.data?.reqId !== reqId) return;
        clearTimeout(timer);
        window.removeEventListener('message', onMsg);
        resolve(ev.data);
      }
      window.addEventListener('message', onMsg);
      window.postMessage({ source: 'wrkl-ext-content', type: 'GET_TELEMETRY', reqId, x, y }, '*');
    });
  }

  async function annotateScreenshot(rawDataUrl, rect) {
    if (!rawDataUrl || !rect) return rawDataUrl;
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0);
          const sx = img.width / window.innerWidth;
          const sy = img.height / window.innerHeight;
          const rx = rect.x * sx;
          const ry = rect.y * sy;
          const rw = Math.max(12, rect.width * sx);
          const rh = Math.max(12, rect.height * sy);
          ctx.strokeStyle = '#EF4444';
          ctx.lineWidth = Math.max(3, 2.5 * sx);
          ctx.fillStyle = 'rgba(239, 68, 68, 0.10)';
          ctx.fillRect(rx, ry, rw, rh);
          ctx.strokeRect(rx, ry, rw, rh);
          ctx.beginPath();
          ctx.arc(rx, ry, Math.max(10, 9 * sx), 0, Math.PI * 2);
          ctx.fillStyle = '#EF4444';
          ctx.fill();
          ctx.lineWidth = Math.max(2, 2 * sx);
          ctx.strokeStyle = '#FFFFFF';
          ctx.stroke();
          resolve(canvas.toDataURL('image/png'));
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.onerror = () => resolve(rawDataUrl);
      img.src = rawDataUrl;
    });
  }

  async function captureNativeScreenshot(rect) {
    host.style.visibility = 'hidden';
    try {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const resp = await safeSendMessage({ type: 'CAPTURE_SCREENSHOT' });
      if (!resp?.ok || !resp.dataUrl) return null;
      return rect ? annotateScreenshot(resp.dataUrl, rect) : resp.dataUrl;
    } catch {
      return null;
    } finally {
      host.style.visibility = 'visible';
    }
  }

  async function syncCountAndPins() {
    const res = await safeSendMessage({ type: 'API_REQUEST', path: '/api/captures?limit=40' });
    if (!res?.ok || !res.data?.counts) return;
    openCnt.textContent = String(res.data.counts.open || 0);
    pinsLayer.innerHTML = '';
    if (!dock.classList.contains('visible')) return;
    const onThisPath = (res.data.captures || []).filter((c) => c.pathname === location.pathname && c.elementRect && (c.status === 'open' || c.status === 'resolved')).slice(0, 12);
    for (const c of onThisPath) {
      const p = document.createElement('div');
      p.className = `pin ${c.status === 'resolved' ? 'resolved' : ''}`;
      p.textContent = c.status === 'resolved' ? '✓' : String(c.seq);
      p.title = `#${c.seq} [${c.status}] ${c.title}${c.resolution?.commitSha ? ` (${c.resolution.commitSha})` : ''}`;
      p.style.left = `${c.elementRect.x}px`;
      p.style.top = `${c.elementRect.y}px`;
      p.onclick = (ev) => {
        ev.stopPropagation();
        showToast(`#${c.seq} [${c.status}] ${c.title}${c.resolution?.commitSha ? ` · Fixed ${c.resolution.commitSha}` : ''}`, 4200);
      };
      pinsLayer.appendChild(p);
    }
  }

  function startPicking() {
    pop.classList.remove('open');
    dock.classList.add('visible');
    picking = true;
    btnPin.classList.add('active');
    btnPin.textContent = 'Click Element…';
    hud.classList.add('visible');
    setCrosshairCursor(true);
    syncCountAndPins();
  }

  function stopPicking() {
    picking = false;
    btnPin.classList.remove('active');
    btnPin.textContent = 'Pin Element';
    hud.classList.remove('visible');
    hb.style.display = 'none';
    ht.style.display = 'none';
    setCrosshairCursor(false);
  }

  async function beginCapture(el, clickX = null, clickY = null) {
    let elInfo = null;
    let rect = null;
    if (el && el.nodeType === 1) {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      rect = { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height), pageX: Math.round(r.x + window.scrollX), pageY: Math.round(r.y + window.scrollY) };
      elInfo = {
        selector: buildSelector(el),
        tagName: el.tagName.toLowerCase(),
        id: el.id || '',
        className: typeof el.className === 'string' ? el.className.slice(0, 240) : '',
        textSnippet: (el.innerText || '').trim().slice(0, 220),
        outerHtmlSnippet: (el.outerHTML || '').slice(0, 1200),
        rect,
        computedStyles: { display: cs.display, position: cs.position, fontSize: cs.fontSize, color: cs.color, backgroundColor: cs.backgroundColor, zIndex: cs.zIndex, overflow: cs.overflow },
      };
    }

    let tel = { consoleLogs: [], networkLogs: [], breadcrumbs: [], reactInfo: null };
    let shot = null;
    try {
      [tel, shot] = await Promise.all([
        requestPageTelemetry(clickX, clickY),
        captureNativeScreenshot(rect),
      ]);
    } catch {}

    if (elInfo && tel?.reactInfo) Object.assign(elInfo, tel.reactInfo);
    pendingEl = elInfo;
    pendingTelemetry = tel;
    pendingShotDataUrl = shot;

    shadow.getElementById('pop-title').textContent = elInfo ? 'Pin Element Capture' : 'Flow Bug Capture';
    targetEl.textContent = elInfo
      ? `${elInfo.reactComponent ? `<${elInfo.reactComponent}> · ` : ''}${elInfo.selector}${elInfo.sourceFile ? ` (${elInfo.sourceFile.split('/').slice(-2).join('/')})` : ''}`
      : `${location.pathname}${location.hash}`;
    if (shot) {
      popPreview.src = shot;
      popPreview.style.display = 'block';
    } else {
      popPreview.style.display = 'none';
    }
    const errC = (tel?.consoleLogs || []).filter((c) => c.level === 'error' || c.level === 'unhandledrejection').length;
    const failN = (tel?.networkLogs || []).filter((n) => !n.ok || n.status >= 400).length;
    metaEl.textContent = `${shot ? 'Retina PNG ready · ' : 'No PNG · '}${errC} console err · ${failN} failed API · ${(tel?.breadcrumbs || []).length} clicks`;
    noteEl.value = '';
    dock.classList.add('visible');
    pop.classList.add('open');
    noteEl.focus();
  }

  btnPin.onclick = () => (picking ? stopPicking() : startPicking());
  shadow.getElementById('hud-cancel').onclick = () => stopPicking();
  shadow.getElementById('btn-flow').onclick = () => { stopPicking(); beginCapture(null); };
  shadow.getElementById('btn-hide').onclick = () => { stopPicking(); closePop(); dock.classList.remove('visible'); pinsLayer.innerHTML = ''; };

  shadow.getElementById('btn-send').onclick = async () => {
    const b = shadow.getElementById('btn-send');
    b.disabled = true;
    const res = await safeSendMessage({ type: 'API_REQUEST', method: 'POST', path: '/api/captures/send-batch', body: {} });
    b.disabled = false;
    if (res?.ok && res.data?.ok) {
      showToast(`Sent ${res.data.count} item(s) (${res.data.batchId}) to Lead`);
      syncCountAndPins();
    } else {
      showToast(res?.data?.error || res?.error || 'No open captures');
    }
  };

  shadow.querySelectorAll('.sev').forEach((b) => {
    b.onclick = () => {
      selectedSev = b.dataset.sev;
      shadow.querySelectorAll('.sev').forEach((x) => x.classList.toggle('on', x === b));
    };
  });

  const closePop = () => { pop.classList.remove('open'); if (recognition) { try { recognition.stop(); } catch {} } };
  shadow.getElementById('pop-close').onclick = closePop;
  shadow.getElementById('pop-cancel').onclick = closePop;

  const micBtn = shadow.getElementById('pop-mic');
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) micBtn.style.display = 'none';
  micBtn.onclick = () => {
    if (!SR) return;
    if (recognition) { try { recognition.stop(); } catch {} recognition = null; micBtn.classList.remove('rec'); micBtn.textContent = 'Mic (Speak)'; return; }
    recognition = new SR();
    recognition.lang = 'en-US';
    recognition.continuous = true;
    recognition.interimResults = false;
    micBtn.classList.add('rec');
    micBtn.textContent = 'Listening… (Stop)';
    recognition.onresult = (ev) => {
      let chunk = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) if (ev.results[i].isFinal) chunk += ev.results[i][0].transcript + ' ';
      if (chunk) noteEl.value = `${noteEl.value}${noteEl.value && !noteEl.value.endsWith(' ') ? ' ' : ''}${chunk.trim()}`;
    };
    recognition.onend = () => { recognition = null; micBtn.classList.remove('rec'); micBtn.textContent = 'Mic (Speak)'; };
    recognition.start();
  };

  shadow.getElementById('pop-save').onclick = async () => {
    const note = noteEl.value.trim();
    if (!note) { noteEl.focus(); return; }
    const saveBtn = shadow.getElementById('pop-save');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';
    const res = await safeSendMessage({
      type: 'API_REQUEST',
      method: 'POST',
      path: '/api/captures',
      body: {
        note,
        severity: selectedSev,
        kind: pendingEl ? 'element_pin' : 'flow_bug',
        url: location.href,
        pathname: location.pathname,
        viewport: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1 },
        userAgent: navigator.userAgent,
        element: pendingEl,
        consoleLogs: pendingTelemetry?.consoleLogs || [],
        networkLogs: pendingTelemetry?.networkLogs || [],
        breadcrumbs: pendingTelemetry?.breadcrumbs || [],
        screenshotDataUrl: pendingShotDataUrl,
      },
    });
    saveBtn.disabled = false;
    saveBtn.textContent = 'Drop Capture';
    if (res?.ok && res.data?.ok) {
      closePop();
      showToast(`Dropped #${res.data.capture.seq} (${res.data.capture.id})`);
      syncCountAndPins();
    } else {
      showToast(res?.data?.error || res?.error || 'Failed to save capture — check Studio URL in extension popup.');
    }
  };

  function toggleOverlay(forceShow = null) {
    const next = forceShow != null ? forceShow : !dock.classList.contains('visible');
    dock.classList.toggle('visible', next);
    if (next) syncCountAndPins();
    else { stopPicking(); closePop(); pinsLayer.innerHTML = ''; }
  }

  const onMouseMove = (e) => {
    if (!alive || !picking || e.target === host) return;
    const r = e.target.getBoundingClientRect();
    hb.style.display = 'block';
    hb.style.left = `${r.left}px`;
    hb.style.top = `${r.top}px`;
    hb.style.width = `${r.width}px`;
    hb.style.height = `${r.height}px`;
    ht.textContent = buildSelector(e.target);
    ht.style.display = 'block';
    ht.style.left = `${Math.max(8, Math.min(window.innerWidth - 360, r.left))}px`;
    ht.style.top = `${Math.max(8, r.top - 26)}px`;
  };

  const onClick = (e) => {
    if (!alive || !picking || e.target === host) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.target;
    const x = e.clientX;
    const y = e.clientY;
    stopPicking();
    beginCapture(target, x, y);
  };

  const onKeyDown = (e) => {
    if (!alive) return;
    if (e.altKey && (e.code === 'KeyB' || String(e.key || '').toLowerCase() === 'b')) {
      e.preventDefault();
      startPicking();
    } else if (e.key === 'Escape' && (picking || pop.classList.contains('open'))) {
      stopPicking();
      closePop();
    }
  };

  const onTeardown = (ev) => {
    if (ev?.detail?.next === INSTANCE_ID) return;
    alive = false;
    stopPicking();
    closePop();
    document.removeEventListener('mousemove', onMouseMove, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('wrkl-ext-teardown', onTeardown);
    host.remove();
  };

  document.addEventListener('mousemove', onMouseMove, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('wrkl-ext-teardown', onTeardown);

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!alive) return;
    if (msg.type === 'PING') {
      sendResponse({ ok: true, instance: INSTANCE_ID });
    } else if (msg.type === 'TOGGLE_OVERLAY') {
      toggleOverlay(msg.show ?? null);
      sendResponse({ ok: true, visible: dock.classList.contains('visible') });
    } else if (msg.type === 'START_PIN') {
      startPicking();
      sendResponse({ ok: true, picking: true });
    } else if (msg.type === 'START_FLOW') {
      stopPicking();
      toggleOverlay(true);
      beginCapture(null);
      sendResponse({ ok: true });
    }
  });
})();
