/* wrkl Capture Extension — Shadow DOM Overlay + Annotated Retina Screenshot + Live 2-Way Pins */
(() => {
  if (window.__WRKL_EXT_CONTENT) return;
  window.__WRKL_EXT_CONTENT = true;

  const host = document.createElement('div');
  host.id = 'wrkl-ext-host';
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483646';
  const shadow = host.attachShadow({ mode: 'open' });

  shadow.innerHTML = `
    <style>
      * { box-sizing: border-box; font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif; }
      .dock { position: fixed; right: 16px; bottom: 16px; pointer-events: auto; display: none; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 12px; background: rgba(17,24,39,0.93); color: #F9FAFB; border: 1px solid rgba(255,255,255,0.14); box-shadow: 0 18px 42px rgba(0,0,0,0.3); backdrop-filter: blur(10px); }
      .dock.visible { display: flex; }
      .btn { border: 0; border-radius: 8px; padding: 6px 10px; font-size: 12px; font-weight: 600; cursor: pointer; background: rgba(255,255,255,0.11); color: #F9FAFB; display: inline-flex; align-items: center; gap: 5px; }
      .btn:hover { background: rgba(255,255,255,0.19); }
      .btn.primary { background: #4450BE; color: #fff; }
      .btn.active { background: #EF4444; color: #fff; }
      .pill { font-family: ui-monospace, monospace; font-size: 11px; padding: 1px 6px; border-radius: 99px; background: rgba(255,255,255,0.18); }
      .hb { position: fixed; pointer-events: none; border: 2px solid #4450BE; background: rgba(68,80,190,0.12); border-radius: 4px; display: none; }
      .ht { position: fixed; pointer-events: none; background: #111827; color: #fff; font-size: 11px; font-family: ui-monospace, monospace; padding: 3px 7px; border-radius: 5px; display: none; max-width: 340px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .pop { position: fixed; right: 16px; bottom: 64px; width: min(380px, calc(100vw - 32px)); pointer-events: auto; background: #fff; color: #111827; border: 1px solid rgba(17,24,39,0.14); border-radius: 12px; box-shadow: 0 24px 64px rgba(17,24,39,0.24); padding: 14px; display: none; flex-direction: column; gap: 10px; }
      .pop.open { display: flex; }
      .pop-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
      .pop-sub { font-size: 11px; color: #6B7280; font-family: ui-monospace, monospace; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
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
      .toast { position: fixed; right: 16px; bottom: 64px; pointer-events: auto; background: #111827; color: #fff; padding: 8px 12px; border-radius: 8px; font-size: 12px; display: none; }
      .pin { position: fixed; pointer-events: auto; width: 22px; height: 22px; border-radius: 99px; background: #4450BE; color: #fff; font-size: 10.5px; font-weight: 700; display: grid; place-items: center; border: 2px solid #fff; box-shadow: 0 3px 10px rgba(0,0,0,0.28); cursor: pointer; transform: translate(-50%, -50%); }
      .pin.resolved { background: #0F6B48; }
    </style>
    <div id="pins-layer"></div>
    <div class="hb" id="hb"></div>
    <div class="ht" id="ht"></div>
    <div class="pop" id="pop">
      <div class="pop-head"><strong id="pop-title" style="font-size:13.5px">Pin Bug</strong><button class="lbtn" id="pop-close" type="button" style="padding:3px 8px">Esc</button></div>
      <div class="pop-sub" id="pop-target"></div>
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
      <button class="btn" id="btn-hide" type="button" title="Hide bar (Alt+B to toggle)">×</button>
    </div>
  `;
  document.documentElement.appendChild(host);

  const dock = shadow.getElementById('dock');
  const hb = shadow.getElementById('hb');
  const ht = shadow.getElementById('ht');
  const pop = shadow.getElementById('pop');
  const noteEl = shadow.getElementById('pop-note');
  const targetEl = shadow.getElementById('pop-target');
  const metaEl = shadow.getElementById('pop-meta');
  const openCnt = shadow.getElementById('open-cnt');
  const toastEl = shadow.getElementById('toast');
  const btnPin = shadow.getElementById('btn-pin');
  const pinsLayer = shadow.getElementById('pins-layer');

  let picking = false;
  let pendingEl = null;
  let pendingTelemetry = null;
  let pendingShotDataUrl = null;
  let selectedSev = 'p1';
  let recognition = null;

  const showToast = (msg) => {
    toastEl.textContent = msg;
    toastEl.style.display = 'block';
    setTimeout(() => { toastEl.style.display = 'none'; }, 2600);
  };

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
      const timer = setTimeout(() => { window.removeEventListener('message', onMsg); resolve({ consoleLogs: [], networkLogs: [], breadcrumbs: [], reactInfo: null }); }, 600);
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
          // Pin circle badge at top-left of element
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
    // Hide our own overlay momentarily so the screenshot is 100% clean!
    host.style.visibility = 'hidden';
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const resp = await chrome.runtime.sendMessage({ type: 'CAPTURE_SCREENSHOT' }).catch(() => null);
    host.style.visibility = 'visible';
    if (!resp?.ok || !resp.dataUrl) return null;
    return rect ? annotateScreenshot(resp.dataUrl, rect) : resp.dataUrl;
  }

  async function syncCountAndPins() {
    const res = await chrome.runtime.sendMessage({ type: 'API_REQUEST', path: `/api/captures?limit=40` }).catch(() => null);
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
      pinsLayer.appendChild(p);
    }
  }

  function stopPicking() {
    picking = false;
    btnPin.classList.remove('active');
    btnPin.textContent = 'Pin Element';
    hb.style.display = 'none';
    ht.style.display = 'none';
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

    const [tel, shot] = await Promise.all([
      requestPageTelemetry(clickX, clickY),
      captureNativeScreenshot(rect),
    ]);
    if (elInfo && tel.reactInfo) Object.assign(elInfo, tel.reactInfo);
    pendingEl = elInfo;
    pendingTelemetry = tel;
    pendingShotDataUrl = shot;

    shadow.getElementById('pop-title').textContent = elInfo ? 'Pin Element Capture' : 'Flow Bug Capture';
    targetEl.textContent = elInfo
      ? `${elInfo.reactComponent ? `<${elInfo.reactComponent}> · ` : ''}${elInfo.selector}${elInfo.sourceFile ? ` (${elInfo.sourceFile.split('/').slice(-2).join('/')})` : ''}`
      : `${location.pathname}${location.hash}`;
    const errC = (tel.consoleLogs || []).filter((c) => c.level === 'error' || c.level === 'unhandledrejection').length;
    const failN = (tel.networkLogs || []).filter((n) => !n.ok || n.status >= 400).length;
    metaEl.textContent = `${shot ? 'Retina PNG ready · ' : ''}${errC} console err · ${failN} failed API · ${(tel.breadcrumbs || []).length} clicks`;
    noteEl.value = '';
    pop.classList.add('open');
    noteEl.focus();
  }

  btnPin.onclick = () => {
    if (picking) return stopPicking();
    pop.classList.remove('open');
    picking = true;
    btnPin.classList.add('active');
    btnPin.textContent = 'Click Element…';
  };

  shadow.getElementById('btn-flow').onclick = () => { stopPicking(); beginCapture(null); };
  shadow.getElementById('btn-hide').onclick = () => { stopPicking(); pop.classList.remove('open'); dock.classList.remove('visible'); pinsLayer.innerHTML = ''; };

  shadow.getElementById('btn-send').onclick = async () => {
    const b = shadow.getElementById('btn-send');
    b.disabled = true;
    const res = await chrome.runtime.sendMessage({ type: 'API_REQUEST', method: 'POST', path: '/api/captures/send-batch', body: {} }).catch(() => null);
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
    const res = await chrome.runtime.sendMessage({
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
    }).catch((e) => ({ ok: false, error: e.message }));
    saveBtn.disabled = false;
    saveBtn.textContent = 'Drop Capture';
    if (res?.ok && res.data?.ok) {
      closePop();
      showToast(`Dropped #${res.data.capture.seq} (${res.data.capture.id})`);
      syncCountAndPins();
    } else {
      showToast(res?.data?.error || res?.error || 'Failed to save capture');
    }
  };

  document.addEventListener('mousemove', (e) => {
    if (!picking || e.target === host) return;
    const r = e.target.getBoundingClientRect();
    hb.style.display = 'block';
    hb.style.left = `${r.left}px`;
    hb.style.top = `${r.top}px`;
    hb.style.width = `${r.width}px`;
    hb.style.height = `${r.height}px`;
    ht.textContent = buildSelector(e.target);
    ht.style.display = 'block';
    ht.style.left = `${Math.max(8, Math.min(window.innerWidth - 350, r.left))}px`;
    ht.style.top = `${Math.max(8, r.top - 26)}px`;
  }, true);

  document.addEventListener('click', (e) => {
    if (!picking || e.target === host) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.target;
    const x = e.clientX;
    const y = e.clientY;
    stopPicking();
    beginCapture(target, x, y);
  }, true);

  function toggleOverlay(forceShow = null) {
    const next = forceShow != null ? forceShow : !dock.classList.contains('visible');
    dock.classList.toggle('visible', next);
    if (next) syncCountAndPins();
    else { stopPicking(); closePop(); pinsLayer.innerHTML = ''; }
  }

  document.addEventListener('keydown', (e) => {
    if (e.altKey && (e.code === 'KeyB' || e.key.toLowerCase() === 'b')) {
      e.preventDefault();
      toggleOverlay(true);
      btnPin.click();
    } else if (e.key === 'Escape') {
      stopPicking();
      closePop();
    }
  }, true);

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === 'PING') {
      sendResponse({ ok: true });
    }
    if (msg.type === 'TOGGLE_OVERLAY') {
      toggleOverlay(msg.show ?? null);
      sendResponse({ ok: true, visible: dock.classList.contains('visible') });
    }
    if (msg.type === 'START_PIN') {
      toggleOverlay(true);
      btnPin.click();
      sendResponse({ ok: true });
    }
  });
})();
