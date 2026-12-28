/* Workloom Studio — Embedded CXO Terminal (xterm.js + Live WebSocket PTY + Tablet Chat Composer)
 *
 * - Attaches straight into your persisted `wl-cxo` tmux session (or local shell on MacBook)
 * - Tablet-first ergonomics: touch keybar (Esc, Tab, Ctrl+C, ↑, ↓, Enter, /compact) + bottom Chat Composer
 * - Zero external CDN dependencies (uses locally vendored /vendor/xterm/)
 */
(() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const state = {
    sessions: [],
    activeSession: 'wl-cxo',
    fontSize: 13,
    ws: null,
    term: null,
    fit: null,
    connected: false,
    mounted: false,
    resizeObserver: null,
  };

  async function api(url, opts) {
    const r = await fetch(url, opts);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
    return d;
  }

  function setConnBadge(status, label) {
    const el = document.getElementById('term-conn-pill');
    if (!el) return;
    el.className = `term-conn-pill is-${status}`;
    el.innerHTML = `<i class="term-dot"></i><span>${esc(label)}</span>`;
  }

  function sendResize() {
    if (!state.term || !state.fit) return;
    try { state.fit.fit(); } catch {}
    if (state.ws && state.ws.readyState === WebSocket.OPEN) {
      state.ws.send(JSON.stringify({ __wrkl_term: 1, type: 'resize', cols: state.term.cols, rows: state.term.rows }));
    }
  }

  function disconnectWs() {
    if (state.ws) {
      try { state.ws.onclose = null; state.ws.close(); } catch {}
      state.ws = null;
    }
    state.connected = false;
  }

  function connectSession(sessionId) {
    state.activeSession = sessionId || state.activeSession || 'wl-cxo';
    disconnectWs();
    if (!state.term) return;

    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const cols = state.term.cols || 120;
    const rows = state.term.rows || 34;
    const wsUrl = `${proto}//${location.host}/ws/terminal?session=${encodeURIComponent(state.activeSession)}&cols=${cols}&rows=${rows}`;

    setConnBadge('connecting', `Connecting to ${state.activeSession}…`);
    state.term.clear();

    const ws = new WebSocket(wsUrl);
    state.ws = ws;

    ws.onopen = () => {
      state.connected = true;
      setConnBadge('live', `Live · ${state.activeSession}`);
      sendResize();
      setTimeout(() => { sendResize(); state.term?.focus(); }, 120);
    };

    ws.onmessage = (ev) => {
      if (typeof ev.data === 'string') {
        state.term?.write(ev.data);
      } else if (ev.data instanceof Blob) {
        ev.data.text().then((t) => state.term?.write(t));
      }
    };

    ws.onerror = () => {
      setConnBadge('error', 'Connection error');
    };

    ws.onclose = () => {
      state.connected = false;
      setConnBadge('offline', 'Disconnected');
    };
  }

  function sendRaw(data) {
    if (state.ws && state.ws.readyState === WebSocket.OPEN) {
      state.ws.send(data);
      state.term?.focus();
      return true;
    }
    return false;
  }

  async function sendTabletMessage(text) {
    const clean = String(text || '').trim();
    if (!clean) return;
    if (sendRaw(`${clean}\r`)) return;
    // Fallback to REST tmux send-keys if WebSocket is reconnecting
    if (state.activeSession && state.activeSession !== '__shell__') {
      try {
        await api('/api/terminal/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ session: state.activeSession, text: clean, enter: true }),
        });
        window.wrklUI?.toast(`Sent to ${state.activeSession} ✓`);
      } catch (err) {
        window.wrklUI?.toast(err.message || 'Terminal not connected', 'error');
      }
    } else {
      window.wrklUI?.toast('Terminal disconnected — click Reconnect', 'warn');
    }
  }

  async function renderTerminalView() {
    const root = document.getElementById('terminal-root');
    if (!root) return;

    let sessData = { sessions: [{ id: 'wl-cxo', label: 'wl-cxo · CXO / CTO Terminal' }], defaultSession: 'wl-cxo' };
    try {
      sessData = await api('/api/terminal/sessions');
    } catch {}
    state.sessions = sessData.sessions || [];
    if (!state.sessions.some((s) => s.id === state.activeSession)) {
      state.activeSession = sessData.defaultSession || state.sessions[0]?.id || '__shell__';
    }

    if (state.mounted && state.term && root.querySelector('#term-xterm-host')) {
      const sel = root.querySelector('#term-session-sel');
      if (sel) {
        sel.innerHTML = state.sessions.map((s) => `<option value="${esc(s.id)}" ${s.id === state.activeSession ? 'selected' : ''}>${esc(s.label)}${s.attached ? ' (attached)' : ''}</option>`).join('');
      }
      setTimeout(sendResize, 60);
      if (!state.connected) connectSession(state.activeSession);
      return;
    }

    root.innerHTML = `
      <div class="term-shell">
        <div class="term-head">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <div>
              <div class="eyebrow">Embedded Live Shell</div>
              <h1 style="margin:2px 0 0;font-size:19px;letter-spacing:-0.02em">Lead Terminal</h1>
            </div>
            <span id="term-conn-pill" class="term-conn-pill is-connecting"><i class="term-dot"></i><span>Starting…</span></span>
          </div>
          <div class="term-controls">
            <select id="term-session-sel" class="v2-input" style="min-width:210px" aria-label="Terminal session">
              ${state.sessions.map((s) => `<option value="${esc(s.id)}" ${s.id === state.activeSession ? 'selected' : ''}>${esc(s.label)}${s.attached ? ' (attached)' : ''}</option>`).join('')}
            </select>
            <button type="button" class="btn-secondary" id="term-font-down" title="Decrease font">A−</button>
            <button type="button" class="btn-secondary" id="term-font-up" title="Increase font">A+</button>
            <button type="button" class="btn-primary" id="term-reconnect-btn">Reconnect</button>
          </div>
        </div>

        <div class="term-stage-card">
          <div class="term-touch-bar" aria-label="Quick terminal keys for tablet">
            <span class="term-touch-lbl">Quick Keys:</span>
            <button type="button" class="term-key-btn" data-raw="\x1b">Esc</button>
            <button type="button" class="term-key-btn" data-raw="\t">Tab</button>
            <button type="button" class="term-key-btn is-danger" data-raw="\x03">Ctrl+C</button>
            <button type="button" class="term-key-btn" data-raw="\x1b[A">↑</button>
            <button type="button" class="term-key-btn" data-raw="\x1b[B">↓</button>
            <button type="button" class="term-key-btn" data-raw="\r">Enter ↵</button>
            <button type="button" class="term-key-btn" data-cmd="/compact">/compact</button>
            <button type="button" class="term-key-btn" data-raw="\x0c">Clear</button>
          </div>

          <div id="term-xterm-host" class="term-xterm-host"></div>

          <form id="term-composer-form" class="term-composer">
            <input id="term-composer-input" class="term-composer-input" autocomplete="off" placeholder="Tablet / Quick Chat Composer — type a message to Lead Agent and press Enter…" />
            <button type="submit" class="btn-primary" style="font-size:12.5px;padding:7px 14px">Send to Lead ↵</button>
          </form>
        </div>
      </div>
    `;

    const host = root.querySelector('#term-xterm-host');
    const XTerm = window.Terminal;
    const FitAddonCtor = window.FitAddon?.FitAddon || window.FitAddon;

    if (!XTerm) {
      host.innerHTML = '<div style="padding:20px;color:#FCA5A5;font-family:monospace">xterm.js failed to load from /vendor/xterm/xterm.min.js</div>';
      return;
    }

    const term = new XTerm({
      cursorBlink: true,
      fontSize: state.fontSize,
      fontFamily: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
      lineHeight: 1.28,
      scrollback: 5000,
      theme: {
        background: '#0E1016',
        foreground: '#E8EAF2',
        cursor: '#7C88FF',
        selectionBackground: 'rgba(68, 80, 190, 0.42)',
        black: '#1A1D28',
        red: '#F87171',
        green: '#34D399',
        yellow: '#FBBF24',
        blue: '#60A5FA',
        magenta: '#C084FC',
        cyan: '#22D3EE',
        white: '#E5E7EB',
      },
    });
    const fit = FitAddonCtor ? new FitAddonCtor() : null;
    if (fit) term.loadAddon(fit);
    term.open(host);
    state.term = term;
    state.fit = fit;
    state.mounted = true;

    term.onData((data) => {
      if (state.ws && state.ws.readyState === WebSocket.OPEN) state.ws.send(data);
    });

    if (typeof ResizeObserver !== 'undefined') {
      state.resizeObserver?.disconnect();
      state.resizeObserver = new ResizeObserver(() => sendResize());
      state.resizeObserver.observe(host);
    }
    window.addEventListener('resize', sendResize);

    root.querySelector('#term-session-sel')?.addEventListener('change', (e) => {
      connectSession(e.target.value);
    });
    root.querySelector('#term-reconnect-btn')?.addEventListener('click', () => {
      connectSession(state.activeSession);
    });
    root.querySelector('#term-font-down')?.addEventListener('click', () => {
      state.fontSize = Math.max(10, state.fontSize - 1);
      term.options.fontSize = state.fontSize;
      sendResize();
    });
    root.querySelector('#term-font-up')?.addEventListener('click', () => {
      state.fontSize = Math.min(22, state.fontSize + 1);
      term.options.fontSize = state.fontSize;
      sendResize();
    });

    root.querySelectorAll('.term-key-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.cmd) sendTabletMessage(btn.dataset.cmd);
        else if (btn.dataset.raw) sendRaw(btn.dataset.raw);
      });
    });

    root.querySelector('#term-composer-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const inp = root.querySelector('#term-composer-input');
      const txt = inp?.value || '';
      if (!txt.trim()) return;
      inp.value = '';
      await sendTabletMessage(txt);
    });

    connectSession(state.activeSession);
  }

  window.renderTerminalView = renderTerminalView;
})();
