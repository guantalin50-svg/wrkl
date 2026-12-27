/* wrkl Capture Extension v2 — MAIN-World Telemetry, WebSocket, HAR Headers, GraphQL & 90s Rolling Instant Replay
 * Runs at document_start in the real page JS world so it can inspect React Fiber (__reactFiber$),
 * intercept console, fetch, XHR, WebSocket, and maintain a lightweight 90s rolling DOM+interaction replay buffer.
 */
(() => {
  if (window.__WRKL_PAGE_HOOK_V2) return;
  window.__WRKL_PAGE_HOOK_V2 = true;
  window.__WRKL_PAGE_HOOK = true;

  const REDACT_KEY = /pass(word)?|token|secret|auth(orization)?|cookie|api[-_]?key|session|bearer|credit|cvv|ssn/i;
  const redact = (s, max = 900) => String(s ?? '')
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, '[REDACTED_JWT]')
    .replace(/\b(?:sk|pk|ghp|gho|xoxb|xoxp|AIza)[-_A-Za-z0-9]{16,}\b/g, '[REDACTED_KEY]')
    .slice(0, max);

  function sanitizeHeaders(headersObj) {
    const out = {};
    if (!headersObj) return out;
    try {
      const entries = headersObj instanceof Headers
        ? [...headersObj.entries()]
        : Array.isArray(headersObj)
          ? headersObj
          : Object.entries(headersObj);
      for (const [k, v] of entries.slice(0, 30)) {
        out[String(k).toLowerCase()] = REDACT_KEY.test(String(k)) ? '[REDACTED]' : redact(v, 240);
      }
    } catch {}
    return out;
  }

  function parseGraphqlOp(bodyStr) {
    if (!bodyStr || typeof bodyStr !== 'string' || bodyStr.length > 50000) return null;
    try {
      if (bodyStr.trim().startsWith('{')) {
        const j = JSON.parse(bodyStr);
        if (typeof j.operationName === 'string' && j.operationName) return j.operationName.slice(0, 100);
        if (typeof j.query === 'string') {
          const m = j.query.match(/\b(?:query|mutation|subscription)\s+([A-Za-z0-9_]+)/);
          if (m) return m[1].slice(0, 100);
          return 'anonymous_graphql';
        }
      }
    } catch {}
    return null;
  }

  const consoleLogs = [];
  const networkLogs = [];
  const wsLogs = [];
  const breadcrumbs = [];
  const replayEvents = [];
  const REPLAY_WINDOW_MS = 90 * 1000;
  let lastSnapshotTs = 0;
  let lastMoveTs = 0;
  let lastScrollTs = 0;
  let lastUrl = location.href;

  const pushCap = (arr, item, max) => { arr.push(item); if (arr.length > max) arr.shift(); };

  function pruneReplay(now = Date.now()) {
    const cutoff = now - REPLAY_WINDOW_MS;
    while (replayEvents.length > 1 && replayEvents[0].t < cutoff) replayEvents.shift();
    // Cap total full DOM snapshots to 16 to keep memory tiny (<2MB)
    let snaps = 0;
    for (let i = replayEvents.length - 1; i >= 0; i--) {
      if (replayEvents[i].type === 'snapshot') {
        snaps++;
        if (snaps > 16) replayEvents.splice(i, 1);
      }
    }
    if (replayEvents.length > 380) replayEvents.splice(0, replayEvents.length - 380);
  }

  function pushReplay(ev) {
    const now = Date.now();
    replayEvents.push({ t: now, ...ev });
    pruneReplay(now);
  }

  const SKIP_TAGS = new Set(['SCRIPT', 'NOSCRIPT', 'IFRAME', 'OBJECT', 'EMBED']);
  let lastCssHash = '';
  let lastCssBundle = '';

  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36) + ':' + s.length;
  }

  // Serialize ALL live CSS rules including CSS-in-JS (styled-components/emotion speedy insertRule) + adoptedStyleSheets!
  function extractLiveStylesCss() {
    const chunks = [];
    const readSheet = (sheet) => {
      try {
        const rules = sheet.cssRules || sheet.rules;
        if (!rules || !rules.length) return;
        const lines = [];
        for (let i = 0; i < rules.length; i++) {
          lines.push(rules[i].cssText);
        }
        if (lines.length) chunks.push(lines.join('\n'));
      } catch { /* cross-origin stylesheet stays linked via <link href> + <base href> */ }
    };
    try {
      for (const sh of document.styleSheets || []) {
        if (sh.ownerNode && sh.ownerNode.id === 'wrkl-ext-freeze-style') continue;
        readSheet(sh);
      }
      if (Array.isArray(document.adoptedStyleSheets)) {
        for (const sh of document.adoptedStyleSheets) readSheet(sh);
      }
    } catch {}
    const joined = chunks.join('\n').slice(0, 260000);
    return joined;
  }

  function safeCloneForReplay(node, depth = 0) {
    if (!node || depth > 42) return null;
    if (node.nodeType === 3) return document.createTextNode(node.nodeValue || '');
    if (node.nodeType !== 1) return null;
    const tag = node.tagName;
    if (SKIP_TAGS.has(tag)) {
      if (tag === 'IFRAME') {
        const ph = document.createElement('div');
        ph.setAttribute('data-wrkl-iframe', '1');
        ph.style.cssText = 'background:#f3f4f6;border:1px dashed #cbd5e1;min-height:40px;';
        return ph;
      }
      return null;
    }
    // Empty <style> tags are already extracted via extractLiveStylesCss() — skip duplicates
    if (tag === 'STYLE') return null;
    if (node.id === 'wrkl-ext-host' || node.id === 'wrkl-ext-cursor-style' || node.id === 'wrkl-ext-freeze-style') return null;
    const clone = node.namespaceURI && node.namespaceURI !== 'http://www.w3.org/1999/xhtml'
      ? document.createElementNS(node.namespaceURI, node.localName || tag)
      : document.createElement(tag);
    for (const attr of node.attributes || []) {
      const an = attr.name.toLowerCase();
      if (an.startsWith('on') || an === 'allow') continue;
      // Avoid bloated inline base64 images blowing the snapshot budget
      if ((an === 'src' || an === 'href') && attr.value && attr.value.startsWith('data:') && attr.value.length > 10000) continue;
      clone.setAttribute(attr.name, attr.value);
    }
    if (tag === 'INPUT' || tag === 'TEXTAREA') {
      const type = (node.getAttribute('type') || '').toLowerCase();
      const name = (node.getAttribute('name') || node.id || '').toLowerCase();
      if (type === 'password' || REDACT_KEY.test(name)) {
        clone.setAttribute('value', '••••••');
        if (tag === 'TEXTAREA') clone.textContent = '••••••';
        return clone;
      }
      // Preserve live user-typed values (not just initial HTML attribute)
      if (tag === 'INPUT' && node.value != null && type !== 'file') clone.setAttribute('value', String(node.value).slice(0, 200));
      if (tag === 'TEXTAREA' && node.value != null) { clone.textContent = String(node.value).slice(0, 400); return clone; }
    }
    for (let child = node.firstChild; child; child = child.nextSibling) {
      const c = safeCloneForReplay(child, depth + 1);
      if (c) clone.appendChild(c);
    }
    return clone;
  }

  function captureDomSnapshot(reason = 'tick') {
    const now = Date.now();
    if (reason === 'tick' && now - lastSnapshotTs < 3000) return;
    if (!document.documentElement) return;
    lastSnapshotTs = now;
    try {
      const css = extractLiveStylesCss();
      const cssHash = hashStr(css);
      if (css && cssHash !== lastCssHash) {
        lastCssHash = cssHash;
        lastCssBundle = css;
        pushReplay({ type: 'styles', cssHash, css });
      }
      const clone = safeCloneForReplay(document.documentElement);
      if (!clone) return;
      // Resolve relative stylesheet/asset hrefs so sandboxed iframe renders exact CSS & icons cleanly
      const base = document.createElement('base');
      base.href = location.href;
      const head = clone.querySelector('head');
      if (head) head.insertBefore(base, head.firstChild);
      let html = clone.outerHTML;
      // Never blindly slice HTML mid-tag (breaks </body>); allow up to 340KB cleanly
      if (html.length > 340000) {
        const bodyEnd = html.lastIndexOf('</div>', 330000);
        html = (bodyEnd > 1000 ? html.slice(0, bodyEnd + 6) : html.slice(0, 330000)) + '</body></html>';
      }
      pushReplay({
        type: 'snapshot',
        reason,
        cssHash: lastCssHash,
        url: location.pathname + location.hash,
        w: window.innerWidth,
        h: window.innerHeight,
        sx: Math.round(window.scrollX),
        sy: Math.round(window.scrollY),
        html,
      });
    } catch {}
  }

  // Rolling 90s snapshot heartbeat (lightweight; pauses when tab hidden)
  setInterval(() => {
    if (document.visibilityState === 'visible') captureDomSnapshot('tick');
  }, 3000);

  // MAIN-world Hover Freeze: intercepts mouseleave/mouseout/pointerleave/pointerout/blur BEFORE React sees them!
  let hoverFrozen = false;
  const blockLeaveInMain = (ev) => {
    if (!hoverFrozen) return;
    // Allow interactions inside wrkl Capture's own Shadow DOM host
    if (ev.target && ev.target.id === 'wrkl-ext-host') return;
    ev.stopImmediatePropagation();
    ev.stopPropagation();
  };
  for (const evtName of ['mouseleave', 'mouseout', 'pointerleave', 'pointerout', 'blur', 'focusout']) {
    window.addEventListener(evtName, blockLeaveInMain, true);
    document.addEventListener(evtName, blockLeaveInMain, true);
  }
  window.addEventListener('wrkl:hover-freeze', (ev) => {
    hoverFrozen = Boolean(ev?.detail?.on);
  });
  if (document.readyState === 'complete') setTimeout(() => captureDomSnapshot('init'), 500);
  else window.addEventListener('load', () => setTimeout(() => captureDomSnapshot('load'), 500), { once: true });

  // Console error/warn interception
  for (const level of ['error', 'warn']) {
    const orig = console[level];
    console[level] = function (...args) {
      try {
        const msg = args.map((a) => (a instanceof Error ? `${a.message}\n${a.stack || ''}` : typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
        const clean = redact(msg, 1000);
        const now = Date.now();
        pushCap(consoleLogs, { ts: now, at: new Date(now).toISOString(), level, message: clean }, 60);
        if (level === 'error') pushReplay({ type: 'console_error', message: clean.slice(0, 220) });
      } catch {}
      return orig.apply(this, args);
    };
  }
  window.addEventListener('error', (e) => {
    const now = Date.now();
    const clean = redact(e.message || 'Uncaught error', 800);
    pushCap(consoleLogs, { ts: now, at: new Date(now).toISOString(), level: 'error', message: clean, stack: redact(e.error?.stack || `${e.filename}:${e.lineno}`, 1200) }, 60);
    pushReplay({ type: 'console_error', message: clean.slice(0, 220) });
  });
  window.addEventListener('unhandledrejection', (e) => {
    const now = Date.now();
    const r = e.reason;
    const clean = redact(r?.message || String(r || 'Unhandled rejection'), 800);
    pushCap(consoleLogs, { ts: now, at: new Date(now).toISOString(), level: 'unhandledrejection', message: clean, stack: redact(r?.stack || '', 1200) }, 60);
    pushReplay({ type: 'console_error', message: clean.slice(0, 220) });
  });

  // Intercept window.fetch (with headers + GraphQL detection)
  const origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = async function (input, init) {
      const url = typeof input === 'string' ? input : (input?.url || '');
      const method = (init?.method || input?.method || 'GET').toUpperCase();
      const reqHeaders = sanitizeHeaders(init?.headers || input?.headers);
      const bodyStr = typeof init?.body === 'string' ? init.body : null;
      const graphqlOperation = parseGraphqlOp(bodyStr);
      const t0 = performance.now();
      const ts = Date.now();
      try {
        const res = await origFetch.apply(this, arguments);
        const resHeaders = sanitizeHeaders(res.headers);
        let resSnippet = null;
        if (!res.ok || graphqlOperation) {
          try { resSnippet = redact(await res.clone().text(), 1100); } catch {}
        }
        const entry = {
          ts,
          at: new Date(ts).toISOString(),
          transport: 'fetch',
          method,
          url: redact(url, 500),
          status: res.status,
          ok: res.ok,
          durationMs: Math.round(performance.now() - t0),
          graphqlOperation,
          requestHeaders: reqHeaders,
          responseHeaders: resHeaders,
          requestSnippet: bodyStr && !REDACT_KEY.test(bodyStr) ? redact(bodyStr, 700) : null,
          responseSnippet: resSnippet,
        };
        pushCap(networkLogs, entry, 50);
        if (!res.ok) pushReplay({ type: 'network_error', status: res.status, method, url: entry.url.slice(0, 160) });
        return res;
      } catch (err) {
        const entry = {
          ts,
          at: new Date(ts).toISOString(),
          transport: 'fetch',
          method,
          url: redact(url, 500),
          status: 0,
          ok: false,
          durationMs: Math.round(performance.now() - t0),
          graphqlOperation,
          requestHeaders: reqHeaders,
          responseHeaders: {},
          requestSnippet: bodyStr && !REDACT_KEY.test(bodyStr) ? redact(bodyStr, 700) : null,
          responseSnippet: redact(err?.message || 'Network error', 400),
        };
        pushCap(networkLogs, entry, 50);
        pushReplay({ type: 'network_error', status: 0, method, url: entry.url.slice(0, 160) });
        throw err;
      }
    };
  }

  // Intercept XMLHttpRequest (with headers + GraphQL detection)
  if (typeof XMLHttpRequest !== 'undefined' && XMLHttpRequest.prototype) {
    const origOpen = XMLHttpRequest.prototype.open;
    const origSetHeader = XMLHttpRequest.prototype.setRequestHeader;
    const origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, url) {
      this.__wrklMeta = { method: String(method || 'GET').toUpperCase(), url: String(url || ''), reqHeaders: {} };
      return origOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.setRequestHeader = function (k, v) {
      if (this.__wrklMeta) {
        this.__wrklMeta.reqHeaders[String(k).toLowerCase()] = REDACT_KEY.test(String(k)) ? '[REDACTED]' : redact(v, 240);
      }
      return origSetHeader.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function (body) {
      const meta = this.__wrklMeta || { method: 'GET', url: '', reqHeaders: {} };
      const bodyStr = typeof body === 'string' ? body : null;
      const graphqlOperation = parseGraphqlOp(bodyStr);
      const t0 = performance.now();
      const ts = Date.now();
      const reqSnippet = bodyStr && !REDACT_KEY.test(bodyStr) ? redact(bodyStr, 700) : null;
      const record = () => {
        const status = Number(this.status || 0);
        const ok = status >= 200 && status < 400;
        const resHeaders = {};
        try {
          const rawH = this.getAllResponseHeaders() || '';
          for (const line of rawH.trim().split(/[\r\n]+/).slice(0, 30)) {
            const idx = line.indexOf(':');
            if (idx > 0) {
              const hk = line.slice(0, idx).trim().toLowerCase();
              const hv = line.slice(idx + 1).trim();
              resHeaders[hk] = REDACT_KEY.test(hk) ? '[REDACTED]' : redact(hv, 240);
            }
          }
        } catch {}
        let resSnippet = null;
        if (!ok || graphqlOperation) {
          try { resSnippet = redact(typeof this.responseText === 'string' ? this.responseText : '', 1100); } catch {}
        }
        const entry = {
          ts,
          at: new Date(ts).toISOString(),
          transport: 'xhr',
          method: meta.method,
          url: redact(meta.url, 500),
          status,
          ok,
          durationMs: Math.round(performance.now() - t0),
          graphqlOperation,
          requestHeaders: meta.reqHeaders,
          responseHeaders: resHeaders,
          requestSnippet: reqSnippet,
          responseSnippet: resSnippet,
        };
        pushCap(networkLogs, entry, 50);
        if (!ok) pushReplay({ type: 'network_error', status, method: meta.method, url: entry.url.slice(0, 160) });
      };
      this.addEventListener('loadend', record, { once: true });
      return origSend.apply(this, arguments);
    };
  }

  // Intercept WebSocket frames cleanly
  const OrigWS = window.WebSocket;
  if (typeof OrigWS === 'function') {
    const WrappedWS = function (url, protocols) {
      const ws = protocols !== undefined ? new OrigWS(url, protocols) : new OrigWS(url);
      const cleanUrl = redact(String(url || ''), 360);
      const logWs = (type, extra = {}) => {
        const ts = Date.now();
        pushCap(wsLogs, { ts, at: new Date(ts).toISOString(), type, url: cleanUrl, ...extra }, 50);
      };
      ws.addEventListener('open', () => logWs('open'));
      ws.addEventListener('error', () => logWs('error', { payload: 'WebSocket error' }));
      ws.addEventListener('close', (ev) => logWs('close', { code: ev.code, payload: redact(ev.reason || '', 200) }));
      ws.addEventListener('message', (ev) => {
        const data = typeof ev.data === 'string' ? redact(ev.data, 360) : `[binary ${ev.data?.byteLength || ev.data?.size || 0}B]`;
        logWs('message', { payload: data });
      });
      const origSend = ws.send.bind(ws);
      ws.send = function (data) {
        const preview = typeof data === 'string' ? redact(data, 360) : `[binary ${data?.byteLength || data?.size || 0}B]`;
        logWs('send', { payload: preview });
        return origSend(data);
      };
      return ws;
    };
    WrappedWS.prototype = OrigWS.prototype;
    WrappedWS.CONNECTING = OrigWS.CONNECTING;
    WrappedWS.OPEN = OrigWS.OPEN;
    WrappedWS.CLOSING = OrigWS.CLOSING;
    WrappedWS.CLOSED = OrigWS.CLOSED;
    window.WebSocket = WrappedWS;
  }

  // Track SPA route changes for replay & breadcrumbs
  const checkRouteChange = () => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      const ts = Date.now();
      pushCap(breadcrumbs, { ts, at: new Date(ts).toISOString(), type: 'navigate', target: location.pathname + location.hash, text: document.title || '', url: location.pathname + location.hash }, 40);
      pushReplay({ type: 'route', url: location.pathname + location.hash });
      setTimeout(() => captureDomSnapshot('route'), 350);
    }
  };
  for (const fn of ['pushState', 'replaceState']) {
    const orig = history[fn];
    if (typeof orig === 'function') {
      history[fn] = function () {
        const ret = orig.apply(this, arguments);
        checkRouteChange();
        return ret;
      };
    }
  }
  window.addEventListener('popstate', checkRouteChange);

  // Mouse, click, scroll interaction recording (high-resolution 75ms cursor tracking)
  document.addEventListener('mousemove', (e) => {
    const now = Date.now();
    if (now - lastMoveTs < 75) return;
    lastMoveTs = now;
    pushReplay({ type: 'move', x: Math.round(e.clientX), y: Math.round(e.clientY) });
  }, { passive: true, capture: true });

  window.addEventListener('scroll', () => {
    const now = Date.now();
    if (now - lastScrollTs < 120) return;
    lastScrollTs = now;
    pushReplay({ type: 'scroll', sx: Math.round(window.scrollX), sy: Math.round(window.scrollY) });
  }, { passive: true, capture: true });

  document.addEventListener('click', (e) => {
    const el = e.target;
    if (!el || el.id === 'wrkl-ext-host') return;
    const ts = Date.now();
    const target = el.id ? `#${el.id}` : `${(el.tagName || '').toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}`;
    const text = redact((el.innerText || el.getAttribute?.('aria-label') || '').trim(), 120);
    pushCap(breadcrumbs, { ts, at: new Date(ts).toISOString(), type: 'click', target, text, url: location.pathname + location.hash }, 40);
    pushReplay({ type: 'click', x: Math.round(e.clientX), y: Math.round(e.clientY), target: target.slice(0, 120), text: text.slice(0, 80) });
    setTimeout(() => captureDomSnapshot('click'), 180);
  }, true);

  function collectEnvAndStorage() {
    const env = {
      platform: navigator.userAgentData?.platform || navigator.platform || '',
      language: navigator.language || '',
      timezone: (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return ''; } })(),
      online: navigator.onLine,
      screen: { width: screen.width, height: screen.height },
      viewport: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1 },
      memoryMB: performance.memory ? {
        used: Math.round(performance.memory.usedJSHeapSize / 1048576),
        total: Math.round(performance.memory.totalJSHeapSize / 1048576),
      } : null,
      navTiming: (() => {
        try {
          const n = performance.getEntriesByType('navigation')[0];
          if (!n) return null;
          return {
            ttfbMs: Math.round(n.responseStart - n.requestStart),
            domContentLoadedMs: Math.round(n.domContentLoadedEventEnd),
            loadMs: Math.round(n.loadEventEnd),
          };
        } catch { return null; }
      })(),
    };
    const snapStore = (store) => {
      const out = {};
      try {
        for (let i = 0; i < Math.min(store.length, 40); i++) {
          const k = store.key(i);
          if (!k) continue;
          out[k] = REDACT_KEY.test(k) ? '[REDACTED]' : redact(store.getItem(k), 180);
        }
      } catch {}
      return out;
    };
    const cookieNames = (() => {
      try {
        return (document.cookie || '').split(';').map((c) => c.trim().split('=')[0]).filter(Boolean).slice(0, 40);
      } catch { return []; }
    })();
    return {
      env,
      storageSnapshot: {
        localStorage: snapStore(window.localStorage),
        sessionStorage: snapStore(window.sessionStorage),
        cookieNames,
      },
    };
  }

  function inspectReactAtPoint(x, y) {
    const el = document.elementFromPoint(x, y);
    if (!el) return { reactComponent: null, reactTree: [], sourceFile: null, sourceLine: null };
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

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.source !== 'wrkl-ext-content') return;
    if (ev.data.type === 'GET_TELEMETRY') {
      const reactInfo = (ev.data.x != null && ev.data.y != null) ? inspectReactAtPoint(ev.data.x, ev.data.y) : null;
      const sinceTs = Number(ev.data.sinceTs || 0);
      const withOffset = (arr) => arr.map((item) => (sinceTs && item.ts ? { ...item, tOffsetMs: Math.max(0, item.ts - sinceTs) } : item));
      if (ev.data.includeReplay) captureDomSnapshot('capture');
      pruneReplay();
      const { env, storageSnapshot } = collectEnvAndStorage();
      window.postMessage({
        source: 'wrkl-ext-page',
        reqId: ev.data.reqId,
        consoleLogs: withOffset(consoleLogs.slice(-60)),
        networkLogs: withOffset(networkLogs.slice(-50)),
        wsLogs: withOffset(wsLogs.slice(-50)),
        breadcrumbs: withOffset(breadcrumbs.slice(-40)),
        env,
        storageSnapshot,
        reactInfo,
        replayEvents: ev.data.includeReplay ? replayEvents.slice() : null,
      }, '*');
    }
  });
})();
