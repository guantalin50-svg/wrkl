/* wrkl Capture v1 — Embeddable Zero-Dependency Visual QA & Bug Capture Overlay
 * Drop into any dev/staging app: <script src="http://127.0.0.1:4310/capture.js"></script>
 * Features: Agentation-style React Fiber & CSS selector pin + Jam-style Console/Network/Breadcrumb ring buffer + Voice dictation + 2-way resolved pins.
 */
(() => {
  if (window.__WRKL_CAPTURE_MOUNTED) return;
  window.__WRKL_CAPTURE_MOUNTED = true;

  const scriptEl = document.currentScript;
  const STUDIO_URL = (
    window.__WRKL_CAPTURE_URL
    || (scriptEl?.src ? new URL(scriptEl.src).origin : location.origin)
  ).replace(/\/+$/, '');

  const REDACT = /pass(word)?|token|secret|auth(orization)?|cookie|api[-_]?key|session|bearer/i;
  const redactText = (s, max = 900) => String(s ?? '')
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, '[REDACTED_JWT]')
    .slice(0, max);

  // ─── Always-On Lightweight Ring Buffers (Jam.dev Telemetry Parity) ───
  const consoleBuf = [];
  const networkBuf = [];
  const breadcrumbBuf = [];
  const pushCap = (arr, item, max) => { arr.push(item); if (arr.length > max) arr.shift(); };

  for (const level of ['error', 'warn']) {
    const orig = console[level];
    console[level] = function (...args) {
      try {
        const msg = args.map((a) => (a instanceof Error ? `${a.message}\n${a.stack || ''}` : typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
        pushCap(consoleBuf, { at: new Date().toISOString(), level, message: redactText(msg, 1000) }, 50);
      } catch {}
      return orig.apply(this, args);
    };
  }
  window.addEventListener('error', (e) => {
    pushCap(consoleBuf, { at: new Date().toISOString(), level: 'error', message: redactText(e.message || 'Uncaught error', 800), stack: redactText(e.error?.stack || `${e.filename}:${e.lineno}`, 1200) }, 50);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    pushCap(consoleBuf, { at: new Date().toISOString(), level: 'unhandledrejection', message: redactText(r?.message || String(r || 'Unhandled rejection'), 800), stack: redactText(r?.stack || '', 1200) }, 50);
  });

  // Wrap fetch cleanly (passthrough, never breaks host requests)
  const origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = async function (input, init) {
      const url = typeof input === 'string' ? input : (input?.url || '');
      if (url.startsWith(`${STUDIO_URL}/api/captures`)) return origFetch.apply(this, arguments);
      const method = (init?.method || input?.method || 'GET').toUpperCase();
      const t0 = performance.now();
      try {
        const res = await origFetch.apply(this, arguments);
        const dur = Math.round(performance.now() - t0);
        let resSnippet = null;
        if (!res.ok) {
          try { resSnippet = redactText(await res.clone().text(), 900); } catch {}
        }
        pushCap(networkBuf, {
          at: new Date().toISOString(),
          method,
          url: redactText(url, 500),
          status: res.status,
          ok: res.ok,
          durationMs: dur,
          requestSnippet: init?.body && typeof init.body === 'string' && !REDACT.test(init.body) ? redactText(init.body, 500) : null,
          responseSnippet: resSnippet,
        }, 40);
        return res;
      } catch (err) {
        pushCap(networkBuf, {
          at: new Date().toISOString(),
          method,
          url: redactText(url, 500),
          status: 0,
          ok: false,
          durationMs: Math.round(performance.now() - t0),
          responseSnippet: redactText(err?.message || 'Network error', 400),
        }, 40);
        throw err;
      }
    };
  }

  // Click breadcrumbs
  const buildSelector = (el) => {
    if (!el || el.nodeType !== 1) return '';
    if (el.id) return `#${CSS.escape(el.id)}`;
    const dt = el.getAttribute('data-testid') || el.getAttribute('data-test');
    if (dt) return `[data-testid="${dt}"]`;
    const parts = [];
    let cur = el;
    for (let i = 0; i < 4 && cur && cur.nodeType === 1 && cur !== document.body; i++) {
      let part = cur.tagName.toLowerCase();
      if (cur.id) { parts.unshift(`#${CSS.escape(cur.id)}`); break; }
      const cls = [...(cur.classList || [])].filter((c) => c && !/^(hover|focus|active|js-)/.test(c)).slice(0, 2);
      if (cls.length) part += `.${cls.map((c) => CSS.escape(c)).join('.')}`;
      parts.unshift(part);
      cur = cur.parentElement;
    }
    return parts.join(' > ');
  };

  document.addEventListener('click', (e) => {
    if (e.target?.closest?.('#wrkl-capture-host')) return;
    pushCap(breadcrumbBuf, {
      at: new Date().toISOString(),
      type: 'click',
      target: buildSelector(e.target),
      text: redactText((e.target?.innerText || e.target?.getAttribute?.('aria-label') || '').trim(), 120),
      url: location.pathname + location.hash,
    }, 30);
  }, true);

  // ─── React Fiber Inspector (Agentation Parity) ───
  function inspectReactFiber(el) {
    try {
      const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'));
      if (!key) return { reactComponent: null, reactTree: [], sourceFile: null, sourceLine: null };
      let fiber = el[key];
      const names = [];
      let sourceFile = null;
      let sourceLine = null;
      for (let i = 0; i < 40 && fiber; i++, fiber = fiber.return) {
        if (!sourceFile && fiber._debugSource?.fileName) {
          sourceFile = fiber._debugSource.fileName;
          sourceLine = fiber._debugSource.lineNumber || null;
        }
        const t = fiber.type;
        const name = typeof t === 'function' ? (t.displayName || t.name) : (typeof t === 'object' && t ? (t.displayName || t.render?.displayName || t.render?.name) : null);
        if (name && name.length > 2 && !/^(Fragment|Provider|Consumer|Context|InnerLayoutRouter|OuterLayoutRouter|RenderFromTemplateContext|ScrollAndFocusHandler|RedirectBoundary|NotFoundBoundary)$/.test(name)) {
          if (!names.includes(name)) names.push(name);
        }
      }
      return { reactComponent: names[0] || null, reactTree: names.slice(0, 12), sourceFile, sourceLine };
    } catch {
      return { reactComponent: null, reactTree: [], sourceFile: null, sourceLine: null };
    }
  }

  function extractElementInfo(el) {
    if (!el || el.nodeType !== 1) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const rf = inspectReactFiber(el);
    return {
      selector: buildSelector(el),
      tagName: el.tagName.toLowerCase(),
      id: el.id || '',
      className: typeof el.className === 'string' ? el.className.slice(0, 240) : '',
      textSnippet: redactText((el.innerText || '').trim(), 220),
      outerHtmlSnippet: redactText(el.outerHTML || '', 1200),
      rect: { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height), pageX: Math.round(r.x + window.scrollX), pageY: Math.round(r.y + window.scrollY) },
      computedStyles: { display: cs.display, position: cs.position, fontSize: cs.fontSize, color: cs.color, backgroundColor: cs.backgroundColor, zIndex: cs.zIndex, overflow: cs.overflow },
      ...rf,
    };
  }

  // ─── Isolated Shadow DOM Apple × Linear Capture UI ───
  const host = document.createElement('div');
  host.id = 'wrkl-capture-host';
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483645';
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      * { box-sizing: border-box; font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif; }
      .dock { position: fixed; right: 18px; bottom: 18px; pointer-events: auto; display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 12px; background: rgba(17,24,39,0.92); color: #F9FAFB; border: 1px solid rgba(255,255,255,0.14); box-shadow: 0 16px 40px rgba(0,0,0,0.28); backdrop-filter: blur(10px); font-size: 12px; }
      .btn { border: 0; border-radius: 8px; padding: 6px 10px; font-size: 12px; font-weight: 600; cursor: pointer; background: rgba(255,255,255,0.1); color: #F9FAFB; display: inline-flex; align-items: center; gap: 5px; transition: background 120ms, transform 120ms; }
      .btn:hover { background: rgba(255,255,255,0.18); }
      .btn:active { transform: scale(0.97); }
      .btn.primary { background: #4450BE; color: #fff; }
      .btn.primary:hover { background: #525FD0; }
      .btn.active { background: #EF4444; color: #fff; }
      .pill { font-family: ui-monospace, monospace; font-size: 11px; padding: 2px 6px; border-radius: 99px; background: rgba(255,255,255,0.16); }
      .hover-box { position: fixed; pointer-events: none; border: 2px solid #4450BE; background: rgba(68,80,190,0.12); border-radius: 4px; display: none; z-index: 10; }
      .hover-tag { position: fixed; pointer-events: none; background: #111827; color: #fff; font-size: 11px; font-family: ui-monospace, monospace; padding: 3px 7px; border-radius: 5px; display: none; z-index: 11; max-width: 320px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .popover { position: fixed; right: 18px; bottom: 68px; width: min(370px, calc(100vw - 36px)); pointer-events: auto; background: #fff; color: #111827; border: 1px solid rgba(17,24,39,0.14); border-radius: 12px; box-shadow: 0 24px 64px rgba(17,24,39,0.22); padding: 14px; display: none; flex-direction: column; gap: 10px; }
      .popover.open { display: flex; }
      .pop-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
      .pop-head strong { font-size: 13.5px; }
      .pop-sub { font-size: 11.5px; color: #6B7280; font-family: ui-monospace, monospace; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      textarea { width: 100%; border: 1px solid rgba(17,24,39,0.16); border-radius: 8px; padding: 8px 10px; font-size: 13px; resize: vertical; min-height: 76px; font-family: inherit; color: #111827; }
      textarea:focus { outline: none; border-color: #4450BE; box-shadow: 0 0 0 3px #EEF0FC; }
      .sev-row { display: flex; gap: 5px; }
      .sev { flex: 1; border: 1px solid rgba(17,24,39,0.12); background: #F9FAFB; color: #374151; border-radius: 6px; padding: 5px; font-size: 11.5px; font-weight: 600; cursor: pointer; }
      .sev.on { background: #EEF0FC; border-color: #4450BE; color: #3742A8; }
      .meta-bar { font-size: 11px; color: #6B7280; display: flex; gap: 8px; flex-wrap: wrap; }
      .pop-foot { display: flex; gap: 7px; justify-content: flex-end; align-items: center; }
      .lbtn { border: 1px solid rgba(17,24,39,0.16); background: #fff; color: #111827; border-radius: 7px; padding: 6px 11px; font-size: 12px; font-weight: 550; cursor: pointer; }
      .lbtn.primary { background: #4450BE; color: #fff; border-color: transparent; }
      .lbtn.rec { background: #FEF2F2; color: #B91C1C; border-color: #FCA5A5; }
      .toast { position: fixed; right: 18px; bottom: 68px; pointer-events: auto; background: #111827; color: #fff; padding: 8px 12px; border-radius: 8px; font-size: 12px; display: none; }
    </style>
    <div class="hover-box" id="hb"></div>
    <div class="hover-tag" id="ht"></div>
    <div class="popover" id="pop">
      <div class="pop-head"><strong id="pop-title">Pin Bug / UX Note</strong><button class="lbtn" id="pop-close" type="button" style="padding:3px 8px">Esc</button></div>
      <div class="pop-sub" id="pop-target"></div>
      <textarea id="pop-note" placeholder="Speak (click Mic) or type what's broken or what should change…"></textarea>
      <div class="sev-row">
        <button class="sev" data-sev="p0" type="button">P0 Blocker</button>
        <button class="sev on" data-sev="p1" type="button">P1 Bug</button>
        <button class="sev" data-sev="p2" type="button">P2 Polish</button>
        <button class="sev" data-sev="ux" type="button">UX</button>
      </div>
      <div class="meta-bar" id="pop-meta"></div>
      <div class="pop-foot">
        <button class="lbtn" id="pop-mic" type="button" style="margin-right:auto">Mic (Speak)</button>
        <button class="lbtn" id="pop-cancel" type="button">Cancel</button>
        <button class="lbtn primary" id="pop-save" type="button">Drop Capture</button>
      </div>
    </div>
    <div class="toast" id="toast"></div>
    <div class="dock" id="dock">
      <button class="btn primary" id="btn-pin" type="button" title="Click any UI element (Alt+B)">Pin Element</button>
      <button class="btn" id="btn-flow" type="button" title="Capture current screen + console/network/click trail">Flow Bug</button>
      <button class="btn" id="btn-send" type="button" title="Send open captures to Lead/CTO">Send <span class="pill" id="open-cnt">0</span></button>
    </div>
  `;
  document.documentElement.appendChild(host);

  const hb = shadow.getElementById('hb');
  const ht = shadow.getElementById('ht');
  const pop = shadow.getElementById('pop');
  const noteEl = shadow.getElementById('pop-note');
  const targetEl = shadow.getElementById('pop-target');
  const metaEl = shadow.getElementById('pop-meta');
  const openCntEl = shadow.getElementById('open-cnt');
  const toastEl = shadow.getElementById('toast');
  const btnPin = shadow.getElementById('btn-pin');

  let picking = false;
  let selectedElement = null;
  let selectedSev = 'p1';
  let recognition = null;

  const showToast = (msg) => {
    toastEl.textContent = msg;
    toastEl.style.display = 'block';
    setTimeout(() => { toastEl.style.display = 'none'; }, 2400);
  };

  async function refreshOpenCount() {
    try {
      const r = await origFetch(`${STUDIO_URL}/api/captures?status=open&limit=1`).then((x) => x.json());
      if (r?.counts) openCntEl.textContent = String(r.counts.open || 0);
    } catch {}
  }
  refreshOpenCount();

  function stopPicking() {
    picking = false;
    btnPin.classList.remove('active');
    btnPin.textContent = 'Pin Element';
    hb.style.display = 'none';
    ht.style.display = 'none';
  }

  function openCapturePopover(elInfo) {
    selectedElement = elInfo;
    shadow.getElementById('pop-title').textContent = elInfo ? 'Pin Element Capture' : 'Flow & Runtime Capture';
    targetEl.textContent = elInfo
      ? `${elInfo.reactComponent ? `<${elInfo.reactComponent}> · ` : ''}${elInfo.selector}${elInfo.sourceFile ? ` (${elInfo.sourceFile.split('/').slice(-2).join('/')})` : ''}`
      : `${location.pathname}${location.hash} · full page telemetry`;
    const errC = consoleBuf.filter((c) => c.level === 'error' || c.level === 'unhandledrejection').length;
    const failN = networkBuf.filter((n) => !n.ok || n.status >= 400).length;
    metaEl.textContent = `${errC} console error(s) · ${failN} failed API call(s) · ${breadcrumbBuf.length} recent clicks`;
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

  shadow.getElementById('btn-flow').onclick = () => {
    stopPicking();
    openCapturePopover(null);
  };

  shadow.getElementById('btn-send').onclick = async () => {
    const btn = shadow.getElementById('btn-send');
    btn.disabled = true;
    try {
      const r = await origFetch(`${STUDIO_URL}/api/captures/send-batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }).then((x) => x.json());
      if (r.ok) {
        showToast(`Sent ${r.count} capture(s) (${r.batchId}) to Lead`);
        refreshOpenCount();
      } else {
        showToast(r.error || 'No open captures');
      }
    } catch (e) {
      showToast(e.message || 'Send failed');
    } finally {
      btn.disabled = false;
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

  // Live Voice Dictation (SpeechRecognition — zero typing!)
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
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        if (ev.results[i].isFinal) chunk += ev.results[i][0].transcript + ' ';
      }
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
    try {
      const payload = {
        note,
        severity: selectedSev,
        kind: selectedElement ? 'element_pin' : 'flow_bug',
        url: location.href,
        pathname: location.pathname,
        viewport: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1 },
        userAgent: navigator.userAgent,
        element: selectedElement,
        consoleLogs: consoleBuf.slice(-50),
        networkLogs: networkBuf.slice(-40),
        breadcrumbs: breadcrumbBuf.slice(-30),
      };
      const res = await origFetch(`${STUDIO_URL}/api/captures`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).then((x) => x.json());
      if (!res.ok) throw new Error(res.error || 'Capture failed');
      closePop();
      showToast(`Captured #${res.capture.seq} (${res.capture.id})`);
      refreshOpenCount();
    } catch (e) {
      showToast(e.message || 'Capture failed');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Drop Capture';
    }
  };

  document.addEventListener('mousemove', (e) => {
    if (!picking) return;
    if (e.target?.closest?.('#wrkl-capture-host')) return;
    const r = e.target.getBoundingClientRect();
    hb.style.display = 'block';
    hb.style.left = `${r.left}px`;
    hb.style.top = `${r.top}px`;
    hb.style.width = `${r.width}px`;
    hb.style.height = `${r.height}px`;
    const rf = inspectReactFiber(e.target);
    ht.textContent = `${rf.reactComponent ? `<${rf.reactComponent}> · ` : ''}${buildSelector(e.target)}`;
    ht.style.display = 'block';
    ht.style.left = `${Math.max(8, Math.min(window.innerWidth - 330, r.left))}px`;
    ht.style.top = `${Math.max(8, r.top - 26)}px`;
  }, true);

  document.addEventListener('click', (e) => {
    if (!picking) return;
    if (e.target?.closest?.('#wrkl-capture-host')) return;
    e.preventDefault();
    e.stopPropagation();
    const info = extractElementInfo(e.target);
    stopPicking();
    openCapturePopover(info);
  }, true);

  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      btnPin.click();
    } else if (e.key === 'Escape') {
      stopPicking();
      closePop();
    }
  });
})();
