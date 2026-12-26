/* wrkl Capture Extension — MAIN-World Telemetry & React Fiber Hook
 * Runs at document_start in the real page JS world so it can inspect React Fiber (__reactFiber$),
 * intercept console.error/warn, window.onerror, unhandledrejection, window.fetch, and XMLHttpRequest cleanly.
 */
(() => {
  if (window.__WRKL_PAGE_HOOK) return;
  window.__WRKL_PAGE_HOOK = true;

  const REDACT = /pass(word)?|token|secret|auth(orization)?|cookie|api[-_]?key|session|bearer/i;
  const redact = (s, max = 900) => String(s ?? '')
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, '[REDACTED_JWT]')
    .slice(0, max);

  const consoleLogs = [];
  const networkLogs = [];
  const breadcrumbs = [];
  const pushCap = (arr, item, max) => { arr.push(item); if (arr.length > max) arr.shift(); };

  for (const level of ['error', 'warn']) {
    const orig = console[level];
    console[level] = function (...args) {
      try {
        const msg = args.map((a) => (a instanceof Error ? `${a.message}\n${a.stack || ''}` : typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
        pushCap(consoleLogs, { at: new Date().toISOString(), level, message: redact(msg, 1000) }, 50);
      } catch {}
      return orig.apply(this, args);
    };
  }
  window.addEventListener('error', (e) => {
    pushCap(consoleLogs, { at: new Date().toISOString(), level: 'error', message: redact(e.message || 'Uncaught error', 800), stack: redact(e.error?.stack || `${e.filename}:${e.lineno}`, 1200) }, 50);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    pushCap(consoleLogs, { at: new Date().toISOString(), level: 'unhandledrejection', message: redact(r?.message || String(r || 'Unhandled rejection'), 800), stack: redact(r?.stack || '', 1200) }, 50);
  });

  // Intercept window.fetch
  const origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = async function (input, init) {
      const url = typeof input === 'string' ? input : (input?.url || '');
      const method = (init?.method || input?.method || 'GET').toUpperCase();
      const t0 = performance.now();
      try {
        const res = await origFetch.apply(this, arguments);
        let resSnippet = null;
        if (!res.ok) {
          try { resSnippet = redact(await res.clone().text(), 900); } catch {}
        }
        pushCap(networkLogs, {
          at: new Date().toISOString(),
          transport: 'fetch',
          method,
          url: redact(url, 500),
          status: res.status,
          ok: res.ok,
          durationMs: Math.round(performance.now() - t0),
          requestSnippet: init?.body && typeof init.body === 'string' && !REDACT.test(init.body) ? redact(init.body, 500) : null,
          responseSnippet: resSnippet,
        }, 40);
        return res;
      } catch (err) {
        pushCap(networkLogs, {
          at: new Date().toISOString(),
          transport: 'fetch',
          method,
          url: redact(url, 500),
          status: 0,
          ok: false,
          durationMs: Math.round(performance.now() - t0),
          responseSnippet: redact(err?.message || 'Network error', 400),
        }, 40);
        throw err;
      }
    };
  }

  // Intercept XMLHttpRequest (Axios / legacy XHR clients)
  if (typeof XMLHttpRequest !== 'undefined' && XMLHttpRequest.prototype) {
    const origOpen = XMLHttpRequest.prototype.open;
    const origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, url) {
      this.__wrklMeta = { method: String(method || 'GET').toUpperCase(), url: String(url || '') };
      return origOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function (body) {
      const meta = this.__wrklMeta || { method: 'GET', url: '' };
      const t0 = performance.now();
      const reqSnippet = typeof body === 'string' && !REDACT.test(body) ? redact(body, 500) : null;
      const record = () => {
        const status = Number(this.status || 0);
        const ok = status >= 200 && status < 400;
        let resSnippet = null;
        if (!ok) {
          try { resSnippet = redact(typeof this.responseText === 'string' ? this.responseText : '', 900); } catch {}
        }
        pushCap(networkLogs, {
          at: new Date().toISOString(),
          transport: 'xhr',
          method: meta.method,
          url: redact(meta.url, 500),
          status,
          ok,
          durationMs: Math.round(performance.now() - t0),
          requestSnippet: reqSnippet,
          responseSnippet: resSnippet,
        }, 40);
      };
      this.addEventListener('loadend', record, { once: true });
      return origSend.apply(this, arguments);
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

  document.addEventListener('click', (e) => {
    const el = e.target;
    if (!el || el.id === 'wrkl-ext-host') return;
    pushCap(breadcrumbs, {
      at: new Date().toISOString(),
      type: 'click',
      target: el.id ? `#${el.id}` : `${(el.tagName || '').toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}`,
      text: redact((el.innerText || el.getAttribute?.('aria-label') || '').trim(), 120),
      url: location.pathname + location.hash,
    }, 30);
  }, true);

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.source !== 'wrkl-ext-content') return;
    if (ev.data.type === 'GET_TELEMETRY') {
      const reactInfo = (ev.data.x != null && ev.data.y != null) ? inspectReactAtPoint(ev.data.x, ev.data.y) : null;
      window.postMessage({
        source: 'wrkl-ext-page',
        reqId: ev.data.reqId,
        consoleLogs: consoleLogs.slice(-50),
        networkLogs: networkLogs.slice(-40),
        breadcrumbs: breadcrumbs.slice(-30),
        reactInfo,
      }, '*');
    }
  });
})();
