/* Visual Bug & UX Captures View v2 — Full Jam.dev + Agentation Parity (Direction A · Linear Precision)
 * - Numbered zero-loss ledger (#1..#N) with Element/Area/Text/Video/Replay badges
 * - Wide Apple × Linear Slide-Over Detail Drawer:
 *     • Overview (Annotated Screenshot, Video+Mic Player w/ Synced Timeline, 2-way Comment Thread)
 *     • Instant Replay (Sandboxed DOM Keyframe Player w/ Play/Speed/Scrubber + Cursor & Error Markers)
 *     • Network, GraphQL, WebSocket & 1-Click HAR 1.2 Download
 *     • Console, Click Trail, Element/React Fiber, Environment & Storage Snapshot
 *     • 1-Click "Copy Markdown for AI Agent"
 */
(() => {
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let statusFilter = 'all';
  let sevFilter = 'all';

  async function api(url, opts) {
    const r = await fetch(url, opts);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
    return d;
  }

  function sevTone(sev) {
    if (sev === 'p0') return 'is-bad';
    if (sev === 'p1') return 'is-warn';
    if (sev === 'ux') return 'is-info';
    return 'is-neutral';
  }

  function stTone(st) {
    if (st === 'resolved') return 'is-good';
    if (st === 'in_progress') return 'is-info';
    if (st === 'open') return 'is-warn';
    return 'is-neutral';
  }

  function fmtTime(iso) {
    if (!iso) return '';
    try { return new Date(iso).toLocaleString([], { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch { return String(iso).slice(0, 16); }
  }

  function fmtOffset(ms) {
    const s = Math.max(0, Math.floor(Number(ms || 0) / 1000));
    const m = Math.floor(s / 60);
    return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  function kindLabel(k) {
    return ({
      element_pin: 'Element Pin',
      area_pin: 'Area Select',
      text_pin: 'Text Quote',
      video_clip: 'Video + Mic',
      instant_replay: 'Instant Replay',
      journey: 'Multi-Step Journey',
      flow_bug: 'Flow Bug',
      ux_tweak: 'UX Tweak',
    })[k] || k || 'Capture';
  }

  function openInstallModal() {
    const origin = location.origin;
    const snippet = `<script src="${origin}/capture.js"></script>`;
    window.wrklUI?.openModal({
      title: 'Capture Bugs from Any Page (v2)',
      subtitle: 'Use the Chrome Extension on any site for full Jam.dev + Agentation parity, or embed /capture.js on dev/staging.',
      bodyHtml: `
        <div style="display:flex;flex-direction:column;gap:14px">
          <div style="padding:12px 14px;border:1px solid var(--v2-line);border-radius:10px;background:var(--v2-sunken)">
            <div class="eyebrow" style="margin-bottom:6px">Option 1 · Chrome Extension v2 (Recommended — Works on Any URL)</div>
            <ol class="v2-doc-ol" style="margin:0;font-size:13px">
              <li>Open <code>chrome://extensions</code> → enable <strong>Developer mode</strong> → <strong>Load unpacked</strong> → select <code>wrkl-extension/</code>.</li>
              <li>Click the indigo crosshair icon, set Studio URL to <code class="v2-doc-code">${esc(origin)}</code>, and click <strong>Connect</strong>.</li>
              <li>Press <span class="v2-kbd">Alt+Shift+B</span> to pin elements or quoted text, <span class="v2-kbd">Alt+Shift+A</span> for Area Select, <span class="v2-kbd">Alt+Shift+P</span> to freeze animations, or use the dock for <strong>⏪ 90s Replay</strong> &amp; <strong>● Video+Mic</strong>.</li>
            </ol>
          </div>
          <div style="padding:12px 14px;border:1px solid var(--v2-line);border-radius:10px;background:var(--v2-sunken)">
            <div class="eyebrow" style="margin-bottom:6px">Option 2 · 1-Line Embeddable Script (Mobile &amp; Dev Servers)</div>
            <pre class="v2-doc-pre" style="margin:6px 0 8px">${esc(snippet)}</pre>
            <button class="btn-secondary" id="cap-copy-snippet" type="button">Copy Script Tag</button>
          </div>
        </div>
      `,
      onMount: () => {
        document.getElementById('cap-copy-snippet')?.addEventListener('click', async () => {
          try { await navigator.clipboard.writeText(snippet); window.wrklUI?.toast('Copied script tag'); } catch {}
        });
      },
    });
  }

  function openSendBatchModal(openCount) {
    const projSel = document.getElementById('project-select');
    const pid = projSel && projSel.value && projSel.value !== 'all' ? projSel.value : null;
    window.wrklUI?.openDrawer({
      title: `Send ${openCount} Open Capture${openCount === 1 ? '' : 's'} to Lead`,
      subtitle: 'Bundles all open items into a strict numbered checklist (#1..#N) and wakes your Lead/CTO terminal via Push-on-Mail.',
      submitLabel: `Send Batch (${openCount})`,
      bodyHtml: `
        <label class="v2-field">Optional Cover Note<textarea name="note" rows="3" class="v2-textarea" placeholder="e.g. Please fix P0/P1 items first before pilot demo tomorrow."></textarea></label>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer">
          <input type="checkbox" name="createStory" value="1" />
          <span>Also create a Fast-Track Engineering Story (1 task per capture)</span>
        </label>
      `,
      onSubmit: async (fd) => {
        const res = await api('/api/captures/send-batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: pid,
            note: String(fd.get('note') || ''),
            createStory: fd.get('createStory') === '1',
          }),
        });
        renderCapturesView();
        return `Dispatched ${res.count} capture(s) (${res.batchId})`;
      },
    });
  }

  // Sandboxed DOM Keyframe Player for Instant Replay
  function mountReplayPlayer(container, captureId) {
    container.innerHTML = '<div class="muted" style="padding:18px">Loading 90s Instant Replay trace…</div>';
    api(`/api/captures/${encodeURIComponent(captureId)}/replay`).then((data) => {
      const events = Array.isArray(data.events) ? data.events : [];
      if (!events.length) {
        container.innerHTML = '<div class="muted" style="padding:18px">No replay events stored for this capture.</div>';
        return;
      }
      const t0 = events[0].t;
      const tEnd = events[events.length - 1].t;
      const totalMs = Math.max(1000, tEnd - t0);
      const errEvents = events.filter((e) => e.type === 'console_error' || e.type === 'network_error');

      // Index deduplicated CSS-in-JS / adoptedStyleSheets bundles captured in replay stream
      const cssByHash = new Map();
      let defaultCss = '';
      for (const ev of events) {
        if (ev.type === 'styles' && ev.css) {
          if (ev.cssHash) cssByHash.set(ev.cssHash, ev.css);
          defaultCss = ev.css;
        }
      }

      container.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:10px">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;border:1px solid var(--v2-line);border-radius:9px;background:var(--v2-sunken)">
            <button class="btn-primary" id="rep-play" type="button" style="padding:5px 12px;font-size:12px">▶ Play</button>
            <button class="btn-secondary" id="rep-speed" type="button" style="padding:5px 10px;font-size:12px">1×</button>
            <input id="rep-scrub" type="range" min="0" max="${totalMs}" value="0" style="flex:1;min-width:140px" />
            <span class="mono muted" id="rep-clock" style="font-size:11.5px">00:00 / ${fmtOffset(totalMs)}</span>
            <button class="btn-secondary" id="rep-expand" type="button" style="padding:5px 10px;font-size:12px">Expand ⤢</button>
          </div>
          <div id="rep-stage" style="position:relative;width:100%;height:420px;border:1px solid var(--v2-line-strong);border-radius:10px;overflow:hidden;background:#fff">
            <iframe id="rep-frame" sandbox="allow-same-origin" style="border:0;transform-origin:0 0;position:absolute;top:0;left:0;pointer-events:none"></iframe>
            <div id="rep-ripple" style="position:absolute;width:28px;height:28px;border-radius:99px;border:2.5px solid #4450BE;background:rgba(68,80,190,0.18);transform:translate(-50%,-50%) scale(0.4);opacity:0;pointer-events:none;transition:transform 260ms ease,opacity 260ms ease"></div>
            <div id="rep-cursor" style="position:absolute;width:22px;height:22px;pointer-events:none;display:none;transition:left 70ms linear,top 70ms linear;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.4))">
              <svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 2l15 10.5-6.5 1.3L9.8 20z" fill="#16181F" stroke="#FFFFFF" stroke-width="1.8" stroke-linejoin="round"/></svg>
            </div>
            <div id="rep-banner" style="position:absolute;left:10px;bottom:10px;background:rgba(22,24,31,0.9);color:#fff;font-size:11px;font-family:'IBM Plex Mono',ui-monospace,monospace;padding:5px 9px;border-radius:7px;max-width:92%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></div>
          </div>
          ${errEvents.length ? `
            <div style="border:1px solid var(--v2-line);border-radius:9px;padding:10px 12px;background:var(--v2-bad-bg)">
              <div class="eyebrow" style="margin-bottom:6px;color:var(--v2-bad)">Error Markers on Replay Timeline (Click to Jump)</div>
              <div style="display:flex;flex-wrap:wrap;gap:6px">
                ${errEvents.slice(0, 12).map((e) => `<button class="btn-secondary rep-jump" data-ms="${e.t - t0}" type="button" style="font-size:11.5px;padding:4px 8px">${fmtOffset(e.t - t0)} · ${esc(e.type === 'network_error' ? `${e.status} ${e.method}` : (e.message || 'error').slice(0, 40))}</button>`).join('')}
              </div>
            </div>
          ` : ''}
        </div>
      `;

      const stage = container.querySelector('#rep-stage');
      const frame = container.querySelector('#rep-frame');
      const cursor = container.querySelector('#rep-cursor');
      const ripple = container.querySelector('#rep-ripple');
      const banner = container.querySelector('#rep-banner');
      const scrub = container.querySelector('#rep-scrub');
      const clock = container.querySelector('#rep-clock');
      const playBtn = container.querySelector('#rep-play');
      const speedBtn = container.querySelector('#rep-speed');
      const expandBtn = container.querySelector('#rep-expand');

      let curMs = 0;
      let playing = false;
      let speed = 1;
      let expanded = false;
      let lastRenderedSnapIdx = -1;
      let lastClickTs = 0;
      let rafId = null;
      let lastTick = 0;
      let snapW = 1280;
      let snapH = 720;

      function injectCssIntoHtml(rawHtml, css) {
        if (!css || !rawHtml) return rawHtml || '';
        const tag = `<style data-wrkl-inlined="1">${css.replace(/<\/style/gi, '<\\/style')}</style>`;
        if (/<\/head>/i.test(rawHtml)) return rawHtml.replace(/<\/head>/i, `${tag}</head>`);
        return tag + rawHtml;
      }

      function computeScale() {
        const hostW = stage?.clientWidth || 720;
        const hostH = stage?.clientHeight || 420;
        return Math.min(hostW / snapW, hostH / snapH);
      }

      function renderAt(offsetMs) {
        curMs = Math.max(0, Math.min(totalMs, offsetMs));
        scrub.value = String(Math.round(curMs));
        clock.textContent = `${fmtOffset(curMs)} / ${fmtOffset(totalMs)}`;
        const targetT = t0 + curMs;

        // Find latest snapshot, scroll, cursor & label <= targetT
        let snapIdx = -1;
        let lastMove = null;
        let lastScroll = null;
        let lastEventLabel = '';
        for (let i = 0; i < events.length; i++) {
          const e = events[i];
          if (e.t > targetT) break;
          if (e.type === 'snapshot') { snapIdx = i; lastScroll = { sx: e.sx || 0, sy: e.sy || 0 }; }
          if (e.type === 'scroll') lastScroll = { sx: e.sx || 0, sy: e.sy || 0 };
          if (e.type === 'move' || e.type === 'click') lastMove = e;
          if (e.type === 'click') lastEventLabel = `Click: ${e.text || e.target}`;
          else if (e.type === 'route') lastEventLabel = `Route → ${e.url}`;
          else if (e.type === 'console_error') lastEventLabel = `Console Err: ${e.message}`;
          else if (e.type === 'network_error') lastEventLabel = `API ${e.status} ${e.method} ${e.url}`;
        }
        if (snapIdx === -1) snapIdx = events.findIndex((e) => e.type === 'snapshot');
        if (snapIdx !== -1 && snapIdx !== lastRenderedSnapIdx) {
          lastRenderedSnapIdx = snapIdx;
          const snap = events[snapIdx];
          snapW = Math.max(320, Number(snap.w || 1280));
          snapH = Math.max(240, Number(snap.h || 720));
          const scale = computeScale();
          frame.style.width = `${snapW}px`;
          frame.style.height = `${snapH}px`;
          frame.style.transform = `scale(${scale})`;
          const css = (snap.cssHash && cssByHash.get(snap.cssHash)) || defaultCss;
          const sx = lastScroll ? lastScroll.sx : (snap.sx || 0);
          const sy = lastScroll ? lastScroll.sy : (snap.sy || 0);
          frame.onload = () => { try { frame.contentWindow?.scrollTo(sx, sy); } catch {} };
          frame.srcdoc = injectCssIntoHtml(snap.html || '', css);
        } else if (lastScroll && frame.contentWindow) {
          try { frame.contentWindow.scrollTo(lastScroll.sx, lastScroll.sy); } catch {}
        }
        if (lastMove) {
          const scale = computeScale();
          const cx = Math.round(lastMove.x * scale);
          const cy = Math.round(lastMove.y * scale);
          cursor.style.display = 'block';
          cursor.style.left = `${cx}px`;
          cursor.style.top = `${cy}px`;
          if (lastMove.type === 'click' && lastMove.t !== lastClickTs) {
            lastClickTs = lastMove.t;
            ripple.style.left = `${cx}px`;
            ripple.style.top = `${cy}px`;
            ripple.style.opacity = '1';
            ripple.style.transform = 'translate(-50%,-50%) scale(1.25)';
            setTimeout(() => { ripple.style.opacity = '0'; ripple.style.transform = 'translate(-50%,-50%) scale(0.4)'; }, 260);
          }
        }
        banner.textContent = lastEventLabel || `${events.length} replay events captured`;
      }

      expandBtn.onclick = () => {
        expanded = !expanded;
        stage.style.height = expanded ? '70vh' : '420px';
        expandBtn.textContent = expanded ? 'Shrink ⤡' : 'Expand ⤢';
        const scale = computeScale();
        frame.style.transform = `scale(${scale})`;
      };

      function step(ts) {
        if (!playing) return;
        if (!lastTick) lastTick = ts;
        const dt = (ts - lastTick) * speed;
        lastTick = ts;
        if (curMs + dt >= totalMs) {
          renderAt(totalMs);
          playing = false;
          playBtn.textContent = '▶ Play';
          return;
        }
        renderAt(curMs + dt);
        rafId = requestAnimationFrame(step);
      }

      playBtn.onclick = () => {
        playing = !playing;
        playBtn.textContent = playing ? '⏸ Pause' : '▶ Play';
        if (playing) {
          if (curMs >= totalMs) curMs = 0;
          lastTick = 0;
          rafId = requestAnimationFrame(step);
        } else if (rafId) {
          cancelAnimationFrame(rafId);
        }
      };
      speedBtn.onclick = () => {
        speed = speed === 1 ? 2 : (speed === 2 ? 0.5 : 1);
        speedBtn.textContent = `${speed}×`;
      };
      scrub.oninput = () => {
        playing = false;
        playBtn.textContent = '▶ Play';
        renderAt(Number(scrub.value));
      };
      container.querySelectorAll('.rep-jump').forEach((b) => {
        b.onclick = () => { playing = false; playBtn.textContent = '▶ Play'; renderAt(Number(b.dataset.ms || 0)); };
      });
      renderAt(0);
    }).catch((err) => {
      container.innerHTML = `<div class="muted" style="padding:18px;color:var(--v2-bad)">Replay unavailable: ${esc(err.message)}</div>`;
    });
  }

  async function openCaptureDetailDrawer(captureId) {
    const res = await api(`/api/captures/${encodeURIComponent(captureId)}`).catch((e) => ({ error: e.message }));
    const c = res.capture;
    if (!c) { window.wrklUI?.toast(res.error || 'Could not load capture'); return; }

    let activeTab = 'overview';
    const netLogs = c.networkLogs || [];
    const wsLogs = c.wsLogs || [];
    const conLogs = c.consoleLogs || [];
    const crumbs = c.breadcrumbs || [];
    const comments = c.comments || [];
    const failedNet = netLogs.filter((n) => !n.ok || n.status >= 400 || n.status === 0);
    const errCon = conLogs.filter((l) => l.level === 'error' || l.level === 'unhandledrejection');

    // Synced video timeline events (sorted by tOffsetMs)
    const timelineEvents = [
      ...conLogs.filter((l) => l.tOffsetMs != null).map((l) => ({ ms: l.tOffsetMs, kind: l.level === 'warn' ? 'warn' : 'err', label: `Console ${l.level}: ${l.message.slice(0, 90)}` })),
      ...netLogs.filter((n) => n.tOffsetMs != null && (!n.ok || n.status >= 400 || n.graphqlOperation)).map((n) => ({ ms: n.tOffsetMs, kind: !n.ok ? 'err' : 'info', label: `${n.status || 'ERR'} ${n.method} ${n.graphqlOperation || n.url.slice(0, 60)}` })),
      ...crumbs.filter((b) => b.tOffsetMs != null).map((b) => ({ ms: b.tOffsetMs, kind: 'step', label: `${b.type}: ${b.text || b.target}` })),
      ...(c.transcriptSegments || []).map((s) => ({ ms: s.tOffsetMs || 0, kind: 'voice', label: `🎙 "${s.text}"` })),
    ].sort((a, b) => a.ms - b.ms);

    function renderPane() {
      if (activeTab === 'replay') {
        return '<div id="cap-replay-mount"></div>';
      }
      if (activeTab === 'network') {
        return `
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px">
            <div class="muted" style="font-size:12px">${netLogs.length} HTTP/XHR/GraphQL calls · ${wsLogs.length} WebSocket frames</div>
            <a class="btn-secondary" href="/api/captures/${encodeURIComponent(c.id)}/har" download="${esc(c.id)}.har" style="padding:4px 10px;font-size:12px;text-decoration:none">Download HAR 1.2 ↓</a>
          </div>
          ${netLogs.length ? `
            <div class="v2-doc-table-wrap" style="margin:0 0 14px">
              <table class="v2-doc-table">
                <thead><tr><th>Status</th><th>Method</th><th>Endpoint / GraphQL</th><th>Time</th></tr></thead>
                <tbody>
                  ${netLogs.slice().reverse().map((n) => {
                    const bad = !n.ok || n.status >= 400 || n.status === 0;
                    return `<tr style="${bad ? 'background:var(--v2-bad-bg)' : ''}">
                      <td><span class="v2-status-pill ${bad ? 'is-bad' : 'is-good'}">${n.status || 'ERR'}</span></td>
                      <td class="mono">${esc(n.method)}<div class="muted" style="font-size:10px">${esc(n.transport || 'fetch')}</div></td>
                      <td class="mono" style="word-break:break-all;font-size:11.5px">
                        ${n.graphqlOperation ? `<span class="v2-status-pill is-info" style="margin-right:5px">GQL: ${esc(n.graphqlOperation)}</span>` : ''}
                        ${esc(n.url)}
                        ${n.responseSnippet ? `<div class="muted" style="margin-top:4px;white-space:pre-wrap">${esc(n.responseSnippet.slice(0, 320))}</div>` : ''}
                      </td>
                      <td class="mono muted">${n.durationMs}ms</td>
                    </tr>`;
                  }).join('')}
                </tbody>
              </table>
            </div>
          ` : '<div class="muted" style="margin-bottom:12px">No HTTP calls captured in the ring buffer.</div>'}
          ${wsLogs.length ? `
            <div class="eyebrow" style="margin-bottom:6px">WebSocket Frames (${wsLogs.length})</div>
            <div class="v2-doc-table-wrap" style="margin:0">
              <table class="v2-doc-table">
                <thead><tr><th>Type</th><th>Socket URL</th><th>Payload</th></tr></thead>
                <tbody>
                  ${wsLogs.slice().reverse().map((w) => `<tr>
                    <td class="mono">${esc(w.type)}</td>
                    <td class="mono" style="font-size:11px;word-break:break-all">${esc(w.url)}</td>
                    <td class="mono muted" style="font-size:11px;word-break:break-word">${esc(w.payload || '')}</td>
                  </tr>`).join('')}
                </tbody>
              </table>
            </div>
          ` : ''}
        `;
      }
      if (activeTab === 'console') {
        if (!conLogs.length) return '<div class="muted">No console errors or warnings captured.</div>';
        return conLogs.slice().reverse().map((l) => `
          <div style="padding:10px 12px;border:1px solid var(--v2-line);border-radius:8px;margin-bottom:8px;background:${l.level === 'error' || l.level === 'unhandledrejection' ? 'var(--v2-bad-bg)' : 'var(--v2-warn-bg)'}">
            <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:4px">
              <strong class="mono">${esc(l.level.toUpperCase())}${l.tOffsetMs != null ? ` · @${fmtOffset(l.tOffsetMs)}` : ''}</strong>
              <span class="mono muted">${esc(fmtTime(l.at))}</span>
            </div>
            <div class="mono" style="font-size:12px;white-space:pre-wrap;word-break:break-word">${esc(l.message)}</div>
            ${l.stack ? `<pre class="v2-doc-pre" style="margin:6px 0 0;font-size:11px">${esc(l.stack)}</pre>` : ''}
          </div>
        `).join('');
      }
      if (activeTab === 'trail') {
        if (!crumbs.length) return '<div class="muted">No click or navigation breadcrumbs recorded.</div>';
        return `
          <div class="v2-list" style="border:1px solid var(--v2-line);border-radius:10px;overflow:hidden">
            ${crumbs.map((b, i) => `
              <div class="v2-list-row" style="cursor:default">
                <span class="v2-list-id" style="min-width:34px">#${i + 1}</span>
                <div class="v2-list-main">
                  <div class="v2-list-title" style="font-size:12.5px">${esc(b.text || b.target || b.type)}</div>
                  <div class="v2-list-meta mono">${esc(b.type)} · ${esc(b.target)}${b.url ? ` · ${esc(b.url)}` : ''}</div>
                </div>
                <span class="mono muted" style="font-size:11px">${b.tOffsetMs != null ? `@${fmtOffset(b.tOffsetMs)}` : esc(fmtTime(b.at))}</span>
              </div>
            `).join('')}
          </div>
        `;
      }
      if (activeTab === 'element') {
        const el = c.element;
        return `
          <div style="display:flex;flex-direction:column;gap:12px">
            ${el ? `
              ${el.reactComponent ? `<div><div class="eyebrow">React Component</div><div class="mono" style="font-size:13.5px;font-weight:600;margin-top:3px">&lt;${esc(el.reactComponent)}&gt;${el.sourceFile ? ` · <span class="muted">${esc(el.sourceFile)}${el.sourceLine ? `:${el.sourceLine}` : ''}</span>` : ''}</div></div>` : ''}
              ${(el.reactTree || []).length ? `<div><div class="eyebrow">Component Tree</div><div class="mono" style="font-size:12px;margin-top:3px;color:var(--v2-body)">${el.reactTree.map((x) => `&lt;${esc(x)}&gt;`).join(' → ')}</div></div>` : ''}
              <div><div class="eyebrow">CSS Selector</div><pre class="v2-doc-pre" style="margin:4px 0 0">${esc(el.selector)}</pre></div>
              ${el.computedStyles ? `<div><div class="eyebrow">Computed Styles</div><pre class="v2-doc-pre" style="margin:4px 0 0">${esc(JSON.stringify(el.computedStyles, null, 2))}</pre></div>` : ''}
              ${el.outerHtmlSnippet ? `<div><div class="eyebrow">HTML Snippet</div><pre class="v2-doc-pre" style="margin:4px 0 0">${esc(el.outerHtmlSnippet)}</pre></div>` : ''}
            ` : '<div class="muted">Flow / Area / Video capture (no single DOM element pinned).</div>'}
            ${c.env ? `<div><div class="eyebrow">Browser &amp; Environment Snapshot</div><pre class="v2-doc-pre" style="margin:4px 0 0">${esc(JSON.stringify(c.env, null, 2))}</pre></div>` : ''}
            ${c.storageSnapshot ? `<div><div class="eyebrow">Storage Snapshot (Auto-Redacted)</div><pre class="v2-doc-pre" style="margin:4px 0 0">${esc(JSON.stringify(c.storageSnapshot, null, 2))}</pre></div>` : ''}
          </div>
        `;
      }

      // Overview tab
      return `
        <div style="display:flex;flex-direction:column;gap:14px">
          <div style="padding:13px 15px;border-radius:10px;border:1px solid var(--v2-line);background:var(--v2-sunken)">
            <div class="eyebrow" style="margin-bottom:5px">Reported Issue / Note</div>
            <div style="font-size:14px;color:var(--v2-ink);line-height:1.6;white-space:pre-wrap">${esc(c.note || c.title)}</div>
            ${c.selectedText ? `<div style="margin-top:8px;padding:7px 10px;border-left:3px solid var(--v2-warn);background:var(--v2-warn-bg);border-radius:4px;font-size:12.5px">Quoted text: “${esc(c.selectedText)}”</div>` : ''}
          </div>

          ${c.videoUrl ? `
            <div style="border:1px solid var(--v2-line);border-radius:10px;overflow:hidden;background:var(--v2-sunken)">
              <div style="padding:8px 12px;border-bottom:1px solid var(--v2-line);display:flex;justify-content:space-between;align-items:center">
                <strong style="font-size:12px">Video + Mic Recording (${Math.max(1, Math.round((c.videoDurationMs || 0) / 1000))}s)</strong>
                <a class="btn-secondary" href="${esc(c.videoUrl)}" target="_blank" rel="noopener" style="padding:3px 9px;font-size:11.5px;text-decoration:none">Download WebM ↓</a>
              </div>
              <div style="padding:10px;background:#0b0f19">
                <video id="cap-video-player" src="${esc(c.videoUrl)}" controls style="width:100%;max-height:320px;border-radius:6px;display:block"></video>
              </div>
              ${timelineEvents.length ? `
                <div style="padding:10px 12px;border-top:1px solid var(--v2-line)">
                  <div class="eyebrow" style="margin-bottom:6px">Synced Event Timeline (Click any marker to seek video)</div>
                  <div style="display:flex;flex-wrap:wrap;gap:6px">
                    ${timelineEvents.slice(0, 18).map((ev) => `<button class="btn-secondary cap-vid-seek" data-sec="${(ev.ms / 1000).toFixed(2)}" type="button" style="font-size:11px;padding:4px 8px;${ev.kind === 'err' ? 'border-color:var(--v2-bad);color:var(--v2-bad)' : ''}">${fmtOffset(ev.ms)} · ${esc(ev.label.slice(0, 48))}</button>`).join('')}
                  </div>
                </div>
              ` : ''}
            </div>
          ` : ''}

          ${(c.journeySteps || []).length ? `
            <div style="border:1px solid var(--v2-line);border-radius:10px;padding:12px 14px;background:var(--v2-sunken)">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
                <div class="eyebrow">Multi-Step Journey Storyboard (${c.journeySteps.length} steps${c.journeyWaitMs ? ` · ${Math.round(c.journeyWaitMs / 1000)}s async wait` : ''})</div>
              </div>
              <div style="display:flex;flex-direction:column;gap:10px">
                ${c.journeySteps.map((s) => {
                  if (s.role === 'wait') {
                    return `
                      <div style="padding:8px 12px;border:1px dashed var(--v2-warn);border-radius:8px;background:var(--v2-warn-bg);color:var(--v2-warn);font-size:12px;display:flex;justify-content:space-between;align-items:center">
                        <strong>⏱ Step ${s.index} · Waited ${Math.round((s.waitMs || 0) / 1000)}s</strong>
                        <span>${esc(s.note || 'Async wait period')}${s.failedNetworkCount || s.consoleErrorCount ? ` · ${s.consoleErrorCount} console err, ${s.failedNetworkCount} failed API` : ''}</span>
                      </div>
                    `;
                  }
                  const tone = s.role === 'bug' ? 'is-bad' : (s.role === 'blast_radius' ? 'is-warn' : 'is-info');
                  const rlbl = s.role === 'blast_radius' ? 'BLAST RADIUS' : String(s.role || 'step').toUpperCase();
                  return `
                    <div style="border:1px solid var(--v2-line);border-radius:9px;background:var(--v2-surface);overflow:hidden">
                      <div style="padding:8px 12px;border-bottom:1px solid var(--v2-line);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                        <div style="display:flex;align-items:center;gap:7px">
                          <span class="v2-status-pill ${tone}">Step ${s.index} · ${esc(rlbl)}</span>
                          <span class="mono muted" style="font-size:11.5px">${esc(s.pathname || s.url || 'page')}</span>
                          ${s.element?.reactComponent ? `<span class="mono" style="font-size:11px">&lt;${esc(s.element.reactComponent)}&gt;</span>` : ''}
                        </div>
                        <div style="font-size:11px" class="muted">
                          ${s.failedNetworkCount ? `<span style="color:var(--v2-bad)">${s.failedNetworkCount} failed API</span> · ` : ''}
                          ${s.consoleErrorCount ? `<span style="color:var(--v2-bad)">${s.consoleErrorCount} console err</span> · ` : ''}
                          ${esc(fmtTime(s.at))}
                        </div>
                      </div>
                      <div style="padding:10px 12px;font-size:13px;line-height:1.5;white-space:pre-wrap">${esc(s.note || '(no note)')}</div>
                      ${s.videoUrl ? `
                        <div style="padding:0 12px 12px">
                          <video src="${esc(s.videoUrl)}" controls style="width:100%;max-height:280px;border-radius:7px;background:#0b0f19;display:block"></video>
                          ${(s.transcriptSegments || []).length ? `<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:5px">${s.transcriptSegments.slice(0, 10).map((t) => `<span class="v2-status-pill is-neutral" style="font-size:11px">${fmtOffset(t.tOffsetMs)} · ${esc(t.text.slice(0, 60))}</span>`).join('')}</div>` : ''}
                        </div>
                      ` : ''}
                      ${s.screenshotUrl && !s.videoUrl ? `
                        <div style="padding:0 12px 12px">
                          <a href="${esc(s.screenshotUrl)}" target="_blank" rel="noopener">
                            <img src="${esc(s.screenshotUrl)}" alt="Step ${s.index} screenshot" style="width:100%;max-height:240px;object-fit:cover;object-position:top;border-radius:7px;border:1px solid var(--v2-line);display:block" />
                          </a>
                        </div>
                      ` : ''}
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          ` : ''}

          ${c.screenshotUrl && !(c.journeySteps || []).length ? `
            <div style="border:1px solid var(--v2-line);border-radius:10px;overflow:hidden;background:var(--v2-sunken)">
              <div style="padding:8px 12px;border-bottom:1px solid var(--v2-line);display:flex;justify-content:space-between;align-items:center">
                <strong style="font-size:12px">Annotated Screenshot</strong>
                <a class="btn-secondary" href="${esc(c.screenshotUrl)}" target="_blank" rel="noopener" style="padding:3px 9px;font-size:11.5px;text-decoration:none">Full Size ↗</a>
              </div>
              <div style="padding:10px;background:var(--v2-fill)">
                <img src="${esc(c.screenshotUrl)}" alt="Capture screenshot" style="width:100%;height:auto;border-radius:7px;border:1px solid var(--v2-line-strong);display:block" />
              </div>
            </div>
          ` : ''}

          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px">
            <div class="v2-scqa-box"><span>URL</span><p class="mono" style="word-break:break-all;font-size:11.5px">${esc(c.url || c.pathname || '—')}</p></div>
            <div class="v2-scqa-box"><span>React / Target</span><p class="mono" style="font-size:11.5px">${esc(c.element?.reactComponent ? `<${c.element.reactComponent}>` : (c.regionRect ? `Area ${c.regionRect.width}×${c.regionRect.height}px` : (c.element?.selector || 'Full Page')))}</p></div>
            <div class="v2-scqa-box"><span>Viewport &amp; Env</span><p class="mono" style="font-size:11.5px">${c.viewport ? `${c.viewport.width}×${c.viewport.height} @${c.viewport.dpr}x` : '—'}${c.env?.platform ? ` · ${esc(c.env.platform)}` : ''}</p></div>
          </div>

          ${c.resolution ? `
            <div style="padding:12px 14px;border-radius:9px;background:var(--v2-good-bg);color:var(--v2-good);font-size:12.5px">
              <strong>Resolution:</strong> ${esc(c.resolution.notes || c.status)}${c.resolution.commitSha ? ` · Commit <code class="v2-doc-code">${esc(c.resolution.commitSha)}</code>` : ''}
            </div>
          ` : ''}

          <div style="border:1px solid var(--v2-line);border-radius:10px;padding:12px 14px;background:var(--v2-sunken)">
            <div class="eyebrow" style="margin-bottom:8px">Two-Way Pin Thread (${comments.length})</div>
            <div id="cap-comments-list" style="display:flex;flex-direction:column;gap:7px;margin-bottom:9px">
              ${comments.length ? comments.map((cm) => `
                <div style="padding:8px 10px;border-radius:8px;background:var(--v2-surface);border:1px solid var(--v2-line);font-size:12.5px">
                  <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:3px"><strong>${esc(cm.author)}</strong><span class="mono muted">${esc(fmtTime(cm.createdAt))}</span></div>
                  <div style="white-space:pre-wrap">${esc(cm.text)}</div>
                </div>
              `).join('') : '<div class="muted" style="font-size:12px">No replies yet — comments posted here or by agents via <code>wl_capture_comment</code> sync live to the browser pin.</div>'}
            </div>
            <div style="display:flex;gap:6px">
              <input id="cap-comment-in" class="v2-input" placeholder="Add a reply or clarification…" style="flex:1" />
              <button class="btn-secondary" id="cap-comment-send" type="button">Reply</button>
            </div>
          </div>
        </div>
      `;
    }

    const bodyHtml = `
      <div class="v2-tabs" style="margin-bottom:14px">
        <button class="v2-tab cap-dtab selected" data-tab="overview" type="button">Overview</button>
        ${c.replayUrl ? `<button class="v2-tab cap-dtab" data-tab="replay" type="button">⏪ Replay (${c.replayEventCount || 0})</button>` : ''}
        <button class="v2-tab cap-dtab" data-tab="network" type="button">Network &amp; HAR (${netLogs.length}${failedNet.length ? ` · ${failedNet.length} err` : ''})</button>
        <button class="v2-tab cap-dtab" data-tab="console" type="button">Console (${conLogs.length}${errCon.length ? ` · ${errCon.length} err` : ''})</button>
        <button class="v2-tab cap-dtab" data-tab="trail" type="button">Trail (${crumbs.length})</button>
        <button class="v2-tab cap-dtab" data-tab="element" type="button">Element &amp; Env</button>
      </div>
      <div id="cap-detail-pane">${renderPane()}</div>
    `;

    const footerHtml = `
      <button class="btn-secondary" id="cap-copy-md-btn" type="button">Copy Markdown for AI</button>
      ${c.status !== 'resolved' ? '<button class="btn-primary" id="cap-mark-resolved" type="button">Mark Resolved ✓</button>' : '<button class="btn-secondary" id="cap-mark-open" type="button">Reopen</button>'}
      ${c.status === 'open' ? '<button class="btn-secondary" id="cap-mark-prog" type="button">In Progress</button>' : ''}
      <button class="btn-secondary" id="cap-del-btn" type="button" style="margin-left:auto;color:var(--v2-bad) !important">Delete</button>
    `;

    function bindPaneEvents(bd) {
      bd.querySelectorAll('.cap-vid-seek').forEach((btn) => {
        btn.onclick = () => {
          const vid = bd.querySelector('#cap-video-player');
          if (vid) { vid.currentTime = Number(btn.dataset.sec || 0); vid.play().catch(() => {}); }
        };
      });
      const sendCmt = async () => {
        const inp = bd.querySelector('#cap-comment-in');
        const txt = inp?.value.trim();
        if (!txt) return;
        await api(`/api/captures/${encodeURIComponent(c.id)}/comments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ author: 'owner', text: txt }),
        });
        window.wrklUI?.toast('Reply posted');
        openCaptureDetailDrawer(c.id);
      };
      bd.querySelector('#cap-comment-send')?.addEventListener('click', sendCmt);
      bd.querySelector('#cap-comment-in')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); sendCmt(); } });
    }

    window.wrklUI?.openDetailDrawer({
      eyebrow: `#${c.seq} · ${c.id} · ${kindLabel(c.kind)} · ${c.severity.toUpperCase()}${c.batchId ? ` · ${c.batchId}` : ''}`,
      title: c.title,
      subtitle: `${fmtTime(c.createdAt)} · Status: ${c.status.replace(/_/g, ' ')}`,
      bodyHtml,
      footerHtml,
      wide: true,
      onMount: (bd, close) => {
        bindPaneEvents(bd);
        bd.querySelectorAll('.cap-dtab').forEach((b) => {
          b.onclick = () => {
            activeTab = b.dataset.tab;
            bd.querySelectorAll('.cap-dtab').forEach((x) => x.classList.toggle('selected', x === b));
            const p = document.getElementById('cap-detail-pane');
            if (p) {
              p.innerHTML = renderPane();
              if (activeTab === 'replay') {
                const mount = p.querySelector('#cap-replay-mount');
                if (mount) mountReplayPlayer(mount, c.id);
              } else {
                bindPaneEvents(bd);
              }
            }
          };
        });
        document.getElementById('cap-copy-md-btn')?.addEventListener('click', async () => {
          try {
            const md = await fetch(`/api/captures/${encodeURIComponent(c.id)}/markdown`).then((r) => r.text());
            await navigator.clipboard.writeText(md);
            window.wrklUI?.toast('Copied structured Markdown for AI Agent');
          } catch { window.wrklUI?.toast('Could not copy Markdown'); }
        });
        const patchStatus = async (status) => {
          await api(`/api/captures/${encodeURIComponent(c.id)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status }),
          });
          window.wrklUI?.toast(`${c.id} → ${status}`);
          close();
          renderCapturesView();
        };
        document.getElementById('cap-mark-resolved')?.addEventListener('click', () => patchStatus('resolved'));
        document.getElementById('cap-mark-open')?.addEventListener('click', () => patchStatus('open'));
        document.getElementById('cap-mark-prog')?.addEventListener('click', () => patchStatus('in_progress'));
        document.getElementById('cap-del-btn')?.addEventListener('click', () => {
          window.wrklUI?.openConfirm({
            title: `Delete capture ${c.id}?`,
            message: 'This permanently deletes the capture and its media (screenshot, video, replay).',
            confirmLabel: 'Delete',
            danger: true,
            onConfirm: async () => {
              await api(`/api/captures/${encodeURIComponent(c.id)}`, { method: 'DELETE' });
              close();
              renderCapturesView();
              window.wrklUI?.toast(`Deleted ${c.id}`);
            },
          });
        });
      },
    });
  }

  async function renderCapturesView() {
    const root = document.getElementById('captures-root');
    if (!root) return;
    const projSel = document.getElementById('project-select');
    const pid = projSel && projSel.value && projSel.value !== 'all' ? projSel.value : '';

    if (!root.querySelector('.v2-page-head')) {
      root.innerHTML = `
        <div class="v2-page-head">
          <div>
            <div class="eyebrow">Visual QA &amp; Captures</div>
            <h1>Captures &amp; Bug Ledger</h1>
            <p class="v2-lead">Atomic element &amp; area pins, annotated screenshots, 90s Instant Replays, Video+Mic clips, HAR/GraphQL/WS traces, and two-way pin threads.</p>
          </div>
        </div>
        <div class="v2-section-card"><div style="padding:20px" class="muted">Loading captures…</div></div>
      `;
    }

    try {
      const data = await api(`/api/captures?limit=120${pid ? `&projectId=${encodeURIComponent(pid)}` : ''}`);
      const counts = data.counts || { total: 0, open: 0, in_progress: 0, resolved: 0 };
      const all = data.captures || [];
      const badge = document.getElementById('nav-badge-captures');
      if (badge) badge.textContent = String(counts.open || 0);

      const filtered = all.filter((c) => {
        if (statusFilter !== 'all' && c.status !== statusFilter) return false;
        if (sevFilter !== 'all' && c.severity !== sevFilter) return false;
        return true;
      });

      root.innerHTML = `
        <div class="v2-page-head">
          <div>
            <div class="eyebrow">Visual QA &amp; Captures</div>
            <h1>Captures &amp; Bug Ledger</h1>
            <p class="v2-lead">Full Jam.dev + Agentation parity — pin elements, annotate/blur screenshots, rewind 90s replays, or record synced video clips straight to MCP.</p>
          </div>
          <div class="v2-head-actions">
            <button class="btn-secondary" id="cap-install-btn" type="button">Install Extension / Script</button>
            <button class="btn-secondary" id="cap-quick-add" type="button">+ Quick Capture</button>
            <button class="btn-primary" id="cap-send-batch" type="button" ${counts.open === 0 ? 'disabled' : ''}>Send Open Batch to Lead (${counts.open})</button>
          </div>
        </div>

        <div class="v2-overview">
          <div class="v2-stat"><p class="v2-stat-lbl">Open</p><div class="v2-stat-val">${String(counts.open).padStart(2, '0')}<span>pending</span></div><p class="v2-stat-sub">Ready to dispatch or fix</p></div>
          <div class="v2-stat"><p class="v2-stat-lbl">In Progress</p><div class="v2-stat-val">${String(counts.in_progress).padStart(2, '0')}<span>claimed</span></div><p class="v2-stat-sub">Actively being patched</p></div>
          <div class="v2-stat"><p class="v2-stat-lbl">Resolved</p><div class="v2-stat-val">${String(counts.resolved).padStart(2, '0')}<span>verified</span></div><p class="v2-stat-sub">Pins turn green in browser</p></div>
          <div class="v2-stat"><p class="v2-stat-lbl">Total Ledger</p><div class="v2-stat-val">${String(counts.total).padStart(2, '0')}<span>captures</span></div><p class="v2-stat-sub">Zero-loss numbered checklist</p></div>
        </div>

        <div class="v2-filter-strip">
          ${[['all', `All ${counts.total}`], ['open', `Open ${counts.open}`], ['in_progress', `In Progress ${counts.in_progress}`], ['resolved', `Resolved ${counts.resolved}`]].map(([k, lbl]) =>
            `<button class="v2-chip cap-st-chip ${statusFilter === k ? 'active' : ''}" data-st="${k}" type="button">${esc(lbl)}</button>`
          ).join('')}
          <span style="width:1px;background:var(--v2-line);margin:0 4px"></span>
          ${[['all', 'All Severities'], ['p0', 'P0 Blocker'], ['p1', 'P1 Bug'], ['p2', 'P2 Polish'], ['ux', 'UX']].map(([k, lbl]) =>
            `<button class="v2-chip cap-sev-chip ${sevFilter === k ? 'active' : ''}" data-sev="${k}" type="button">${esc(lbl)}</button>`
          ).join('')}
        </div>

        <div class="v2-section-card">
          <div class="v2-section-card-head">
            <h2>Captured Items (${filtered.length})</h2>
            <span class="muted" style="font-size:12px">Click any row to inspect screenshot, video, 90s replay, HAR/WS &amp; pin thread</span>
          </div>
          <div class="v2-list">
            ${filtered.length ? filtered.map((c) => `
              <button class="v2-list-row cap-row" data-id="${esc(c.id)}" type="button">
                <span class="v2-list-id">#${c.seq} · ${esc(c.id)}</span>
                <div class="v2-list-main">
                  <div class="v2-list-title">${esc(c.title)}</div>
                  <div class="v2-list-meta">
                    <span>${esc(kindLabel(c.kind))}</span> ·
                    ${c.reactComponent ? `<span class="mono">&lt;${esc(c.reactComponent)}&gt;</span> · ` : ''}
                    ${esc(c.pathname || c.url || 'page')}
                    ${c.journeyStepCount ? ` · ${c.journeyStepCount} steps${c.journeyWaitMs ? ` (${Math.round(c.journeyWaitMs / 1000)}s wait)` : ''}` : ''}
                    ${c.videoUrl ? ` · Video ${Math.max(1, Math.round((c.videoDurationMs || 0) / 1000))}s` : ''}
                    ${c.replayUrl ? ` · ⏪ Replay` : ''}
                    ${c.failedNetworkCount ? ` · <span style="color:var(--v2-bad)">${c.failedNetworkCount} failed API</span>` : ''}
                    ${c.consoleErrorCount ? ` · <span style="color:var(--v2-bad)">${c.consoleErrorCount} console err</span>` : ''}
                    ${c.commentCount ? ` · ${c.commentCount} replies` : ''}
                  </div>
                </div>
                <div class="v2-list-right">
                  <span class="v2-status-pill ${sevTone(c.severity)}">${esc(c.severity.toUpperCase())}</span>
                  <span class="v2-status-pill ${stTone(c.status)}"><i class="v2-dot"></i>${esc(c.status.replace(/_/g, ' '))}</span>
                  <span class="muted">→</span>
                </div>
              </button>
            `).join('') : '<div style="padding:26px" class="muted">No captures yet. Load the <code>wrkl-extension/</code> Chrome extension (click <strong>Install Extension / Script</strong> above) and press <span class="v2-kbd">Alt+Shift+B</span> on any page to drop your first bug pin.</div>'}
          </div>
        </div>
      `;

      document.getElementById('cap-install-btn')?.addEventListener('click', openInstallModal);
      document.getElementById('cap-send-batch')?.addEventListener('click', () => openSendBatchModal(counts.open));
      document.getElementById('cap-quick-add')?.addEventListener('click', () => {
        window.wrklUI?.openDrawer({
          title: 'Log Quick Capture',
          subtitle: 'Record a manual bug or UX note directly into the zero-loss capture ledger.',
          submitLabel: 'Save Capture',
          bodyHtml: `
            <label class="v2-field">What is broken or needs to change?<textarea name="note" required rows="3" class="v2-textarea"></textarea></label>
            <label class="v2-field">Page URL (optional)<input name="url" class="v2-input" placeholder="https://app.useworkloom.com/..." /></label>
            <label class="v2-field">Severity<select name="severity" class="v2-select"><option value="p0">P0 Blocker</option><option value="p1" selected>P1 Bug</option><option value="p2">P2 Polish</option><option value="ux">UX Improvement</option></select></label>
          `,
          onSubmit: async (fd) => {
            const r = await api('/api/captures', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ note: fd.get('note'), url: fd.get('url') || '', severity: fd.get('severity'), projectId: pid || null }),
            });
            renderCapturesView();
            return `Saved #${r.capture.seq} (${r.capture.id})`;
          },
        });
      });

      root.querySelectorAll('.cap-st-chip').forEach((b) => { b.onclick = () => { statusFilter = b.dataset.st; renderCapturesView(); }; });
      root.querySelectorAll('.cap-sev-chip').forEach((b) => { b.onclick = () => { sevFilter = b.dataset.sev; renderCapturesView(); }; });
      root.querySelectorAll('.cap-row').forEach((b) => { b.onclick = () => openCaptureDetailDrawer(b.dataset.id); });
    } catch (err) {
      root.innerHTML = `<div class="panel" style="padding:18px;color:var(--v2-bad)">Failed to load Captures: ${esc(err.message)}</div>`;
    }
  }

  window.renderCapturesView = renderCapturesView;
  window.openCaptureDetailDrawer = openCaptureDetailDrawer;
})();
