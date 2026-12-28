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
  let intentFilter = 'all';
  let lastAutoOpenedHash = '';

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
      walkthrough: 'AI Walkthrough',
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

  function badgeColor(badge) {
    if (badge === 'BUG') return '#DC2626';
    if (badge === 'FRICTION') return '#D97706';
    if (badge === 'DELIGHT' || badge === 'TAKEAWAY') return '#0F6B48';
    return '#4450BE';
  }

  function openWalkthroughEditorDrawer(c) {
    const draft = JSON.parse(JSON.stringify(c.walkthroughReport || {
      title: c.title || 'AI Walkthrough Report',
      summary: c.note || '',
      intent: c.intent || 'bug',
      sourceProduct: c.sourceProduct || '',
      modelUsed: 'deterministic-dom-aligner',
      frames: [],
      overallDirectives: [],
      designTokensObserved: [],
    }));
    draft.frames = Array.isArray(draft.frames) ? draft.frames : [];
    draft.overallDirectives = Array.isArray(draft.overallDirectives) ? draft.overallDirectives : [];
    draft.designTokensObserved = Array.isArray(draft.designTokensObserved) ? draft.designTokensObserved : [];

    let dirty = false;
    let saving = false;
    let dispatching = false;
    let activeTab = 'storyboard';
    const BADGES = ['BUG', 'UX_PATTERN', 'DELIGHT', 'FRICTION', 'FLOW_STEP', 'ENTRY', 'TAKEAWAY'];
    const COLORS = [
      { hex: '#DC2626', name: 'Red' },
      { hex: '#4450BE', name: 'Indigo' },
      { hex: '#D97706', name: 'Amber' },
      { hex: '#0F6B48', name: 'Green' },
    ];

    function markDirty() {
      dirty = true;
      const btn = document.getElementById('wk-save-btn');
      if (btn && !saving) btn.textContent = 'Save Edits ●';
    }

    async function persistDraft(silent = false) {
      if (saving) return true;
      saving = true;
      const btn = document.getElementById('wk-save-btn');
      if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
      try {
        draft.frames.forEach((f, i) => { f.stepNumber = i + 1; });
        const out = await api(`/api/captures/${encodeURIComponent(c.id)}/walkthrough`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: draft.title,
            summary: draft.summary,
            intent: draft.intent,
            sourceProduct: draft.sourceProduct,
            walkthroughReport: draft,
          }),
        });
        dirty = false;
        if (!silent) window.wrklUI?.toast('Walkthrough edits saved ✓');
        renderCapturesView();
        return Boolean(out?.ok);
      } catch (err) {
        window.wrklUI?.toast(err.message || 'Could not save edits');
        return false;
      } finally {
        saving = false;
        if (btn) { btn.disabled = false; btn.textContent = dirty ? 'Save Edits ●' : 'Save Edits'; }
      }
    }

    function renderAnnotationsHtml(frame, fIdx) {
      const anns = Array.isArray(frame.annotations) ? frame.annotations : [];
      return anns.map((a, aIdx) => {
        const col = a.color || (draft.intent === 'reference' ? '#4450BE' : '#DC2626');
        return `
          <div class="wk-ann-box" data-fidx="${fIdx}" data-aidx="${aIdx}" style="position:absolute;left:${Number(a.xPct || 0)}%;top:${Number(a.yPct || 0)}%;width:${Number(a.wPct || 10)}%;height:${Number(a.hPct || 8)}%;border:2.5px solid ${esc(col)};background:${esc(col)}18;border-radius:4px;box-sizing:border-box;pointer-events:auto">
            <div style="position:absolute;left:-2px;top:-22px;display:inline-flex;align-items:center;gap:4px;background:${esc(col)};color:#fff;font-size:10.5px;font-weight:700;padding:2px 6px;border-radius:4px;white-space:nowrap;max-width:240px;box-shadow:0 3px 10px rgba(0,0,0,0.22)">
              <span style="overflow:hidden;text-overflow:ellipsis">${esc(a.label || `Box ${aIdx + 1}`)}</span>
              <button class="wk-ann-del" data-fidx="${fIdx}" data-aidx="${aIdx}" type="button" title="Remove annotation box" style="border:0;background:rgba(0,0,0,0.22);color:#fff;width:15px;height:15px;border-radius:99px;cursor:pointer;font-size:11px;line-height:1;padding:0;display:inline-grid;place-items:center">×</button>
            </div>
          </div>
        `;
      }).join('');
    }

    function renderStoryboardHtml() {
      if (activeTab === 'transcript') {
        const segs = Array.isArray(c.transcriptSegments) ? c.transcriptSegments : [];
        return `
          <div style="display:flex;flex-direction:column;gap:12px">
            <div style="padding:14px;border:1px solid var(--v2-line);border-radius:10px;background:var(--v2-sunken)">
              <div class="eyebrow" style="margin-bottom:6px">Full Narrated Transcript</div>
              <div style="font-size:13.5px;line-height:1.65;color:var(--v2-ink);white-space:pre-wrap">${esc(c.transcript || segs.map((s) => s.text).join(' ') || '(No voice transcript captured — visual frames only)')}</div>
            </div>
            ${segs.length ? `
              <div class="v2-list" style="border:1px solid var(--v2-line);border-radius:10px;overflow:hidden">
                ${segs.map((s) => `
                  <div class="v2-list-row" style="cursor:default">
                    <span class="v2-list-id" style="min-width:52px">${fmtOffset(s.tOffsetMs)}</span>
                    <div class="v2-list-main"><div class="v2-list-title" style="font-size:12.5px;font-weight:500">${esc(s.text)}</div></div>
                  </div>
                `).join('')}
              </div>
            ` : ''}
          </div>
        `;
      }

      if (activeTab === 'tokens') {
        return `
          <div style="display:flex;flex-direction:column;gap:12px">
            <div style="padding:14px;border:1px solid var(--v2-line);border-radius:10px;background:var(--v2-sunken)">
              <div class="eyebrow" style="margin-bottom:8px">Observed UI / CSS Design Tokens (${draft.designTokensObserved.length})</div>
              ${draft.designTokensObserved.length ? `
                <div style="display:flex;flex-direction:column;gap:6px">
                  ${draft.designTokensObserved.map((t) => `<code class="v2-doc-code" style="display:block;padding:6px 9px;font-size:11.5px">${esc(t)}</code>`).join('')}
                </div>
              ` : '<div class="muted" style="font-size:12.5px">No CSS tokens recorded on clicked elements.</div>'}
            </div>
            <div style="padding:14px;border:1px solid var(--v2-line);border-radius:10px;background:var(--v2-sunken)">
              <div class="eyebrow" style="margin-bottom:6px">Synthesis Engine &amp; Source Metadata</div>
              <div class="mono" style="font-size:12px;color:var(--v2-body)">
                Model: ${esc(draft.modelUsed || 'unknown')} · Intent: ${esc(draft.intent)} · Product: ${esc(draft.sourceProduct || 'Web App')} · URL: ${esc(c.url || '—')}
              </div>
            </div>
          </div>
        `;
      }

      return `
        <div style="display:flex;flex-direction:column;gap:16px">
          <div style="padding:14px 16px;border:1px solid var(--v2-line);border-radius:11px;background:var(--v2-sunken);display:flex;flex-direction:column;gap:10px">
            <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
              <label style="flex:2;min-width:220px;display:flex;flex-direction:column;gap:4px;font-size:11px;font-weight:600;color:var(--v2-muted);text-transform:uppercase;letter-spacing:.04em">
                Report Title
                <input id="wk-title" class="v2-input" value="${esc(draft.title || '')}" />
              </label>
              <label style="width:160px;display:flex;flex-direction:column;gap:4px;font-size:11px;font-weight:600;color:var(--v2-muted);text-transform:uppercase;letter-spacing:.04em">
                Mode
                <select id="wk-intent" class="v2-select">
                  <option value="bug" ${draft.intent !== 'reference' ? 'selected' : ''}>Bug Audit</option>
                  <option value="reference" ${draft.intent === 'reference' ? 'selected' : ''}>Competitor Reference</option>
                </select>
              </label>
              <label style="width:150px;display:flex;flex-direction:column;gap:4px;font-size:11px;font-weight:600;color:var(--v2-muted);text-transform:uppercase;letter-spacing:.04em">
                Product
                <input id="wk-product" class="v2-input" value="${esc(draft.sourceProduct || '')}" placeholder="Workloom / Attio" />
              </label>
            </div>
            <label style="display:flex;flex-direction:column;gap:4px;font-size:11px;font-weight:600;color:var(--v2-muted);text-transform:uppercase;letter-spacing:.04em">
              Executive Summary
              <textarea id="wk-summary" class="v2-textarea" rows="2">${esc(draft.summary || '')}</textarea>
            </label>
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:var(--v2-muted);flex-wrap:wrap;gap:6px">
              <span>Tip: <strong>Drag directly on any frame screenshot</strong> to draw a new highlight box, click <strong>×</strong> on a tag to remove one, or tweak any note before dispatching.</span>
              <span style="display:inline-flex;align-items:center;gap:8px">
                <span class="mono" style="font-size:11px">${esc(draft.modelUsed || '')}</span>
                <button class="btn-secondary" id="wk-resyn-btn" type="button" style="padding:3px 9px;font-size:11px">↻ Re-Synthesize AI</button>
              </span>
            </div>
            ${draft.synthesisWarning || draft.modelUsed === 'deterministic-dom-aligner' ? `
              <div style="padding:8px 11px;border-radius:8px;background:var(--v2-warn-bg);color:var(--v2-warn);font-size:12px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
                <span><strong>Note:</strong> ${esc(draft.synthesisWarning || 'Generated with deterministic aligner instead of Vision AI — click Re-Synthesize AI to run Studio GPT-6.3 Astra Vision.')}</span>
              </div>
            ` : ''}
          </div>

          <div id="wk-frames-list" style="display:flex;flex-direction:column;gap:16px">
            ${draft.frames.length ? draft.frames.map((f, fIdx) => {
              const anns = Array.isArray(f.annotations) ? f.annotations : [];
              const bCol = badgeColor(f.badge);
              return `
                <div class="wk-frame-card" data-fidx="${fIdx}" style="border:1px solid var(--v2-line-strong);border-radius:12px;background:var(--v2-surface);overflow:hidden">
                  <div style="padding:10px 14px;border-bottom:1px solid var(--v2-line);background:var(--v2-sunken);display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                    <span class="mono" style="font-weight:700;font-size:12px;color:var(--v2-ink)">Frame #${fIdx + 1}</span>
                    <select class="v2-select wk-f-badge" data-fidx="${fIdx}" style="width:auto;padding:3px 8px;font-size:11px;font-weight:700;color:${esc(bCol)};border-color:${esc(bCol)}44">
                      ${BADGES.map((b) => `<option value="${b}" ${f.badge === b ? 'selected' : ''}>${b.replace(/_/g, ' ')}</option>`).join('')}
                    </select>
                    <input class="v2-input wk-f-title" data-fidx="${fIdx}" value="${esc(f.title || '')}" placeholder="Frame title…" style="flex:1;min-width:180px;padding:4px 9px;font-size:13px;font-weight:600" />
                    <span class="mono muted" style="font-size:11px">@${fmtOffset(f.tOffsetMs)}${f.pathname ? ` · ${esc(f.pathname)}` : ''}</span>
                    <button class="btn-secondary wk-f-del" data-fidx="${fIdx}" type="button" style="padding:3px 8px;font-size:11px;color:var(--v2-bad) !important">Remove</button>
                  </div>

                  ${f.screenshotUrl ? `
                    <div style="padding:12px;background:#F3F4F6;border-bottom:1px solid var(--v2-line)">
                      <div class="wk-stage" data-fidx="${fIdx}" style="position:relative;display:block;width:100%;border-radius:8px;overflow:visible;cursor:crosshair;touch-action:none;user-select:none;border:1px solid rgba(17,24,39,0.14);background:#fff">
                        <img src="${esc(f.screenshotUrl)}" alt="Frame ${fIdx + 1}" draggable="false" style="width:100%;height:auto;display:block;border-radius:7px;pointer-events:none" />
                        <div class="wk-ann-layer" data-fidx="${fIdx}" style="position:absolute;inset:0;pointer-events:none">
                          ${renderAnnotationsHtml(f, fIdx)}
                        </div>
                        <div class="wk-draw-rect" data-fidx="${fIdx}" style="position:absolute;display:none;border:2px dashed #4450BE;background:rgba(68,80,190,0.16);border-radius:4px;pointer-events:none"></div>
                      </div>
                      <div class="wk-ann-chips" data-fidx="${fIdx}" style="display:flex;flex-direction:column;gap:6px;margin-top:9px">
                        ${anns.length ? anns.map((a, aIdx) => `
                          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;background:#fff;border:1px solid var(--v2-line);border-radius:7px;padding:4px 8px">
                            <span style="width:10px;height:10px;border-radius:99px;background:${esc(a.color || '#4450BE')};flex-shrink:0"></span>
                            <input class="v2-input wk-ann-lbl" data-fidx="${fIdx}" data-aidx="${aIdx}" value="${esc(a.label || '')}" placeholder="Box label…" style="flex:1;min-width:140px;padding:3px 7px;font-size:12px" />
                            <div style="display:inline-flex;gap:3px">
                              ${COLORS.map((col) => `<button class="wk-ann-col" data-fidx="${fIdx}" data-aidx="${aIdx}" data-col="${col.hex}" type="button" title="${col.name}" style="width:16px;height:16px;border-radius:99px;border:${(a.color || '#4450BE') === col.hex ? '2px solid #111827' : '1px solid rgba(0,0,0,0.15)'};background:${col.hex};cursor:pointer;padding:0"></button>`).join('')}
                            </div>
                            <button class="btn-secondary wk-ann-del" data-fidx="${fIdx}" data-aidx="${aIdx}" type="button" style="padding:2px 7px;font-size:11px">×</button>
                          </div>
                        `).join('') : '<div class="muted" style="font-size:11.5px">No boxes on this frame yet — drag anywhere on the screenshot above to highlight an element or pattern.</div>'}
                      </div>
                    </div>
                  ` : ''}

                  <div style="padding:12px 14px;display:grid;grid-template-columns:1fr 1fr;gap:10px">
                    <label style="display:flex;flex-direction:column;gap:4px;font-size:11px;font-weight:600;color:var(--v2-muted);text-transform:uppercase;letter-spacing:.04em">
                      Observation / Spoken Note
                      <textarea class="v2-textarea wk-f-note" data-fidx="${fIdx}" rows="2" style="font-size:12.5px">${esc(f.note || '')}</textarea>
                    </label>
                    <label style="display:flex;flex-direction:column;gap:4px;font-size:11px;font-weight:600;color:var(--v2-muted);text-transform:uppercase;letter-spacing:.04em">
                      Agent Directive (${draft.intent === 'reference' ? 'What to Build / Adopt' : 'What to Fix'})
                      <textarea class="v2-textarea wk-f-dir" data-fidx="${fIdx}" rows="2" style="font-size:12.5px">${esc(f.agentDirective || '')}</textarea>
                    </label>
                  </div>
                  ${f.target?.reactComponent || f.target?.selector || (f.consoleErrors || []).length || (f.failedRequests || []).length ? `
                    <div style="padding:7px 14px;border-top:1px solid var(--v2-line);background:var(--v2-sunken);font-size:11px;display:flex;gap:10px;flex-wrap:wrap;color:var(--v2-muted)" class="mono">
                      ${f.target?.reactComponent ? `<span>&lt;${esc(f.target.reactComponent)}&gt;${f.target.sourceFile ? ` (${esc(f.target.sourceFile)})` : ''}</span>` : ''}
                      ${f.target?.selector ? `<span>${esc(f.target.selector.slice(0, 72))}</span>` : ''}
                      ${(f.consoleErrors || []).length ? `<span style="color:var(--v2-bad)">${f.consoleErrors.length} console err</span>` : ''}
                      ${(f.failedRequests || []).length ? `<span style="color:var(--v2-bad)">${f.failedRequests.length} failed API</span>` : ''}
                    </div>
                  ` : ''}
                </div>
              `;
            }).join('') : '<div class="muted" style="padding:20px;text-align:center">All frames were removed.</div>'}
          </div>

          <div style="padding:12px 14px;border:1px solid var(--v2-line);border-radius:10px;background:var(--v2-sunken)">
            <label style="display:flex;flex-direction:column;gap:5px;font-size:11px;font-weight:600;color:var(--v2-muted);text-transform:uppercase;letter-spacing:.04em">
              Overall Agent Directives (one per line)
              <textarea id="wk-directives" class="v2-textarea" rows="3" style="font-size:12.5px">${esc(draft.overallDirectives.join('\n'))}</textarea>
            </label>
          </div>
        </div>
      `;
    }

    const bodyHtml = `
      <div class="v2-tabs" style="margin-bottom:14px">
        <button class="v2-tab wk-tab selected" data-tab="storyboard" type="button">Editable Storyboard (${draft.frames.length} frames)</button>
        <button class="v2-tab wk-tab" data-tab="transcript" type="button">Transcript</button>
        <button class="v2-tab wk-tab" data-tab="tokens" type="button">UI Tokens (${draft.designTokensObserved.length})</button>
      </div>
      <div id="wk-editor-pane">${renderStoryboardHtml()}</div>
    `;

    const footerHtml = `
      <button class="btn-primary" id="wk-save-btn" type="button">Save Edits</button>
      <button class="btn-secondary" id="wk-doc-btn" type="button">Docs &amp; PDF ↗</button>
      <button class="btn-secondary" id="wk-park-todo" type="button">Park in To-Dos</button>
      <button class="btn-secondary" id="wk-send-cxo" type="button">Send to CXO</button>
      <button class="btn-secondary" id="wk-send-plan" type="button">To Planning</button>
      <button class="btn-secondary" id="wk-del-btn" type="button" style="margin-left:auto;color:var(--v2-bad) !important">Delete</button>
    `;

    function bindStoryboardEvents(pane) {
      if (!pane) return;
      pane.querySelector('#wk-title')?.addEventListener('input', (e) => { draft.title = e.target.value; markDirty(); });
      pane.querySelector('#wk-summary')?.addEventListener('input', (e) => { draft.summary = e.target.value; markDirty(); });
      pane.querySelector('#wk-product')?.addEventListener('input', (e) => { draft.sourceProduct = e.target.value; markDirty(); });
      pane.querySelector('#wk-intent')?.addEventListener('change', (e) => { draft.intent = e.target.value; markDirty(); });
      pane.querySelector('#wk-resyn-btn')?.addEventListener('click', async (ev) => {
        const b = ev.currentTarget;
        if (b.disabled) return;
        b.disabled = true;
        b.textContent = 'Synthesizing…';
        try {
          const r = await api(`/api/captures/${encodeURIComponent(c.id)}/resynthesize`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: draft.intent }) });
          if (r?.ok && r.capture) {
            window.wrklUI?.toast(`Re-synthesized with ${r.capture.walkthroughReport?.modelUsed || 'Studio AI'} ✓`);
            renderCapturesView();
            openCaptureDetailDrawer(c.id);
          }
        } catch (err) {
          window.wrklUI?.toast(err.message || 'Re-synthesis failed');
          b.disabled = false;
          b.textContent = '↻ Re-Synthesize AI';
        }
      });
      pane.querySelector('#wk-directives')?.addEventListener('input', (e) => {
        draft.overallDirectives = e.target.value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
        markDirty();
      });

      pane.querySelectorAll('.wk-f-badge').forEach((sel) => {
        sel.onchange = () => {
          const f = draft.frames[Number(sel.dataset.fidx)];
          if (f) { f.badge = sel.value; markDirty(); }
        };
      });
      pane.querySelectorAll('.wk-f-title').forEach((inp) => {
        inp.oninput = () => {
          const f = draft.frames[Number(inp.dataset.fidx)];
          if (f) { f.title = inp.value; markDirty(); }
        };
      });
      pane.querySelectorAll('.wk-f-note').forEach((ta) => {
        ta.oninput = () => {
          const f = draft.frames[Number(ta.dataset.fidx)];
          if (f) { f.note = ta.value; markDirty(); }
        };
      });
      pane.querySelectorAll('.wk-f-dir').forEach((ta) => {
        ta.oninput = () => {
          const f = draft.frames[Number(ta.dataset.fidx)];
          if (f) { f.agentDirective = ta.value; markDirty(); }
        };
      });
      pane.querySelectorAll('.wk-f-del').forEach((btn) => {
        btn.onclick = () => {
          draft.frames.splice(Number(btn.dataset.fidx), 1);
          markDirty();
          rerenderPane(pane);
        };
      });
      pane.querySelectorAll('.wk-ann-del').forEach((btn) => {
        btn.onclick = (ev) => {
          ev.stopPropagation();
          const f = draft.frames[Number(btn.dataset.fidx)];
          if (f && Array.isArray(f.annotations)) {
            f.annotations.splice(Number(btn.dataset.aidx), 1);
            markDirty();
            rerenderPane(pane);
          }
        };
      });
      pane.querySelectorAll('.wk-ann-lbl').forEach((inp) => {
        inp.oninput = () => {
          const f = draft.frames[Number(inp.dataset.fidx)];
          const a = f?.annotations?.[Number(inp.dataset.aidx)];
          if (a) {
            a.label = inp.value;
            markDirty();
            const layer = pane.querySelector(`.wk-ann-layer[data-fidx="${inp.dataset.fidx}"]`);
            if (layer) {
              layer.innerHTML = renderAnnotationsHtml(f, Number(inp.dataset.fidx));
              layer.querySelectorAll('.wk-ann-del').forEach((b) => {
                b.onclick = (ev) => {
                  ev.stopPropagation();
                  f.annotations.splice(Number(b.dataset.aidx), 1);
                  markDirty();
                  rerenderPane(pane);
                };
              });
            }
          }
        };
      });
      pane.querySelectorAll('.wk-ann-col').forEach((btn) => {
        btn.onclick = () => {
          const f = draft.frames[Number(btn.dataset.fidx)];
          const a = f?.annotations?.[Number(btn.dataset.aidx)];
          if (a) {
            a.color = btn.dataset.col;
            markDirty();
            rerenderPane(pane);
          }
        };
      });

      // Drag-to-draw new percentage-based highlight box directly on any frame screenshot!
      pane.querySelectorAll('.wk-stage').forEach((stage) => {
        const fIdx = Number(stage.dataset.fidx);
        const drawBox = stage.querySelector('.wk-draw-rect');
        let startPt = null;
        let curRect = null;

        stage.addEventListener('pointerdown', (ev) => {
          if (ev.button !== 0) return;
          if (ev.target && ev.target.closest && ev.target.closest('.wk-ann-del, button')) return;
          const r = stage.getBoundingClientRect();
          if (!r.width || !r.height) return;
          ev.preventDefault();
          startPt = { x: ev.clientX - r.left, y: ev.clientY - r.top, w: r.width, h: r.height };
          curRect = { x: startPt.x, y: startPt.y, w: 0, h: 0 };
          drawBox.style.display = 'block';
          drawBox.style.left = `${startPt.x}px`;
          drawBox.style.top = `${startPt.y}px`;
          drawBox.style.width = '0px';
          drawBox.style.height = '0px';
          try { stage.setPointerCapture(ev.pointerId); } catch {}
        });

        stage.addEventListener('pointermove', (ev) => {
          if (!startPt) return;
          const r = stage.getBoundingClientRect();
          const cx = Math.max(0, Math.min(r.width, ev.clientX - r.left));
          const cy = Math.max(0, Math.min(r.height, ev.clientY - r.top));
          const x = Math.min(startPt.x, cx);
          const y = Math.min(startPt.y, cy);
          const w = Math.abs(cx - startPt.x);
          const h = Math.abs(cy - startPt.y);
          curRect = { x, y, w, h, sw: r.width, sh: r.height };
          drawBox.style.left = `${x}px`;
          drawBox.style.top = `${y}px`;
          drawBox.style.width = `${w}px`;
          drawBox.style.height = `${h}px`;
        });

        const finishDraw = (ev) => {
          if (!startPt) return;
          try { stage.releasePointerCapture(ev.pointerId); } catch {}
          drawBox.style.display = 'none';
          const box = curRect;
          startPt = null;
          curRect = null;
          if (!box || box.w < 12 || box.h < 12 || !box.sw || !box.sh) return;
          const f = draft.frames[fIdx];
          if (!f) return;
          f.annotations = Array.isArray(f.annotations) ? f.annotations : [];
          f.annotations.push({
            id: `ann-${Date.now().toString(36)}`,
            type: 'box',
            xPct: Number(((box.x / box.sw) * 100).toFixed(2)),
            yPct: Number(((box.y / box.sh) * 100).toFixed(2)),
            wPct: Number(((box.w / box.sw) * 100).toFixed(2)),
            hPct: Number(((box.h / box.sh) * 100).toFixed(2)),
            label: `${f.annotations.length + 1}. Highlight`,
            color: draft.intent === 'reference' ? '#4450BE' : '#DC2626',
          });
          markDirty();
          rerenderPane(pane);
          const newest = pane.querySelector(`.wk-ann-lbl[data-fidx="${fIdx}"][data-aidx="${f.annotations.length - 1}"]`);
          newest?.focus();
          newest?.select();
        };
        stage.addEventListener('pointerup', finishDraw);
        stage.addEventListener('pointercancel', finishDraw);
      });
    }

    function rerenderPane(pane) {
      pane.innerHTML = renderStoryboardHtml();
      bindStoryboardEvents(pane);
      const tabBtn = document.querySelector('.wk-tab[data-tab="storyboard"]');
      if (tabBtn) tabBtn.textContent = `Editable Storyboard (${draft.frames.length} frames)`;
    }

    window.wrklUI?.openDetailDrawer({
      eyebrow: `#${c.seq} · ${c.id} · ${draft.intent === 'reference' ? `INSPIRATION · ${(draft.sourceProduct || 'REFERENCE').toUpperCase()}` : 'AI WALKTHROUGH · BUG AUDIT'}`,
      title: draft.title || c.title,
      subtitle: `${fmtTime(c.createdAt)} · ${draft.frames.length} annotated frame${draft.frames.length === 1 ? '' : 's'} · Edit boxes & notes before dispatching`,
      bodyHtml,
      footerHtml,
      wide: true,
      onMount: (bd, close) => {
        const pane = bd.querySelector('#wk-editor-pane');
        bindStoryboardEvents(pane);

        bd.querySelectorAll('.wk-tab').forEach((b) => {
          b.onclick = () => {
            activeTab = b.dataset.tab;
            bd.querySelectorAll('.wk-tab').forEach((x) => x.classList.toggle('selected', x === b));
            rerenderPane(pane);
          };
        });

        document.getElementById('wk-save-btn')?.addEventListener('click', () => persistDraft(false));
        document.getElementById('wk-doc-btn')?.addEventListener('click', async () => {
          if (dirty) await persistDraft(true);
          window.wrklUI?.openDocArtboard({
            url: `/api/captures/${encodeURIComponent(c.id)}/doc`,
            title: draft.title || c.title,
          });
        });

        const dispatch = async (target, btnEl, idleLbl) => {
          if (dispatching) return;
          dispatching = true;
          btnEl.disabled = true;
          btnEl.textContent = target === 'planning' ? 'Saving to Planning…' : 'Sending to CXO…';
          try {
            if (dirty) await persistDraft(true);
            const r = await api(`/api/captures/${encodeURIComponent(c.id)}/dispatch-agent`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ target }),
            });
            if (r?.ok) {
              window.wrklUI?.toast(target === 'planning'
                ? 'Saved to Product Planning as a Competitor Dossier / QA Report ✓'
                : 'Dispatched annotated walkthrough brief to CXO (antigravity) ✓');
            }
          } catch (err) {
            window.wrklUI?.toast(err.message || 'Dispatch failed');
          } finally {
            dispatching = false;
            btnEl.disabled = false;
            btnEl.textContent = idleLbl;
          }
        };

        const cxoBtn = document.getElementById('wk-send-cxo');
        const planBtn = document.getElementById('wk-send-plan');
        cxoBtn?.addEventListener('click', () => dispatch('cxo', cxoBtn, 'Send to CXO'));
        planBtn?.addEventListener('click', () => dispatch('planning', planBtn, 'To Planning'));
        document.getElementById('wk-park-todo')?.addEventListener('click', () => {
          window.wrklParkTodo?.({
            title: draft.title || c.title || `Walkthrough ${c.id}`,
            body: `${draft.summary || ''}\n\nSource Walkthrough: ${c.id} (/api/captures/${c.id}/doc)`,
            bucket: 'inbox',
            priority: c.intent === 'reference' ? 'p2' : 'p1',
            projectId: c.projectId || undefined,
            sourceRef: { kind: 'capture', id: c.id },
          });
        });

        document.getElementById('wk-del-btn')?.addEventListener('click', () => {
          window.wrklUI?.openConfirm({
            title: `Delete walkthrough ${c.id}?`,
            message: 'This permanently deletes the walkthrough report and its staged keyframe screenshots.',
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

  async function openCaptureDetailDrawer(captureId) {
    const res = await api(`/api/captures/${encodeURIComponent(captureId)}`).catch((e) => ({ error: e.message }));
    const c = res.capture;
    if (!c) { window.wrklUI?.toast(res.error || 'Could not load capture'); return; }

    // Dedicated Editable Annotated Storyboard Editor for AI Narrated Walkthroughs
    if (c.walkthroughReport) {
      return openWalkthroughEditorDrawer(c);
    }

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
      <button class="btn-secondary" id="cap-open-doc-btn" type="button">Docs Artboard ↗</button>
      <button class="btn-secondary" id="cap-park-todo-btn" type="button">Park in To-Dos</button>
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
        document.getElementById('cap-open-doc-btn')?.addEventListener('click', () => {
          window.wrklUI?.openDocArtboard({ url: `/api/captures/${encodeURIComponent(c.id)}/doc`, title: c.title || c.id });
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
        document.getElementById('cap-park-todo-btn')?.addEventListener('click', () => {
          window.wrklParkTodo?.({
            title: c.title || `Fix capture ${c.id}`,
            body: `${c.note || ''}\n\nURL: ${c.url || ''}\nSource Capture: ${c.id} (/api/captures/${c.id}/doc)`,
            bucket: 'inbox',
            priority: c.severity === 'p0' ? 'p0' : c.severity === 'p1' ? 'p1' : 'p2',
            projectId: c.projectId || undefined,
            sourceRef: { kind: 'capture', id: c.id },
          });
        });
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
        if (intentFilter === 'bug' && c.intent === 'reference') return false;
        if (intentFilter === 'reference' && c.intent !== 'reference') return false;
        if (intentFilter === 'walkthrough' && c.kind !== 'walkthrough') return false;
        if (statusFilter !== 'all' && c.status !== statusFilter) return false;
        if (sevFilter !== 'all' && c.severity !== sevFilter) return false;
        return true;
      });
      const refCount = all.filter((c) => c.intent === 'reference').length;
      const walkCount = all.filter((c) => c.kind === 'walkthrough').length;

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
          ${[['all', `All ${counts.total}`], ['bug', `Bugs ${Math.max(0, all.length - refCount)}`], ['reference', `References / Inspiration ${refCount}`], ['walkthrough', `AI Walkthroughs ${walkCount}`]].map(([k, lbl]) =>
            `<button class="v2-chip cap-int-chip ${intentFilter === k ? 'active' : ''}" data-int="${k}" type="button">${esc(lbl)}</button>`
          ).join('')}
          <span style="width:1px;background:var(--v2-line);margin:0 4px"></span>
          ${[['all', 'Any Status'], ['open', `Open ${counts.open}`], ['in_progress', `In Progress ${counts.in_progress}`], ['resolved', `Resolved ${counts.resolved}`]].map(([k, lbl]) =>
            `<button class="v2-chip cap-st-chip ${statusFilter === k ? 'active' : ''}" data-st="${k}" type="button">${esc(lbl)}</button>`
          ).join('')}
          <span style="width:1px;background:var(--v2-line);margin:0 4px"></span>
          ${[['all', 'All Severities'], ['p0', 'P0 Blocker'], ['p1', 'P1 Bug'], ['p2', 'P2 Polish'], ['ux', 'UX']].map(([k, lbl]) =>
            `<button class="v2-chip cap-sev-chip ${sevFilter === k ? 'active' : ''}" data-sev="${k}" type="button">${esc(lbl)}</button>`
          ).join('')}
        </div>

        <div class="v2-section-card" style="background:transparent;border:0;box-shadow:none">
          <div class="v2-section-card-head" style="padding:0 0 12px;border:0;background:transparent">
            <h2 style="font-size:15px">Captured Items (${filtered.length})</h2>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <a href="/api/extensions/wrkl-capture.zip" class="btn-secondary" style="text-decoration:none;font-size:11.5px;padding:4px 10px">Download Chrome/Firefox Extension (.zip)</a>
              <span class="muted" style="font-size:12px">Click any card to inspect storyboard, video, 90s replay &amp; HAR</span>
            </div>
          </div>
          ${filtered.length ? `
            <div class="v5-bento-grid">
              ${filtered.map((c) => {
                const isFeatured = Boolean(c.walkthroughFrameCount || c.kind === 'walkthrough');
                const thumb = c.screenshotUrl || c.posterUrl || null;
                return `
                  <button class="v5-bento-card cap-row ${isFeatured ? 'is-featured' : ''}" data-id="${esc(c.id)}" type="button">
                    ${thumb ? `<div class="v5-bento-thumb"><img src="${esc(thumb)}" alt="" loading="lazy" /></div>` : ''}
                    <div class="v5-bento-body">
                      <div class="v5-bento-top">
                        <span class="mono muted" style="font-size:11px">#${c.seq} · ${esc(c.id)}</span>
                        <div style="display:flex;gap:5px;flex-wrap:wrap">
                          ${c.intent === 'reference' ? `<span class="v2-status-pill is-info">${esc((c.sourceProduct || 'REFERENCE').toUpperCase())}</span>` : `<span class="v2-status-pill ${sevTone(c.severity)}">${esc(c.severity.toUpperCase())}</span>`}
                          <span class="v2-status-pill ${stTone(c.status)}"><i class="v2-dot"></i>${esc(c.status.replace(/_/g, ' '))}</span>
                        </div>
                      </div>
                      <div class="v5-bento-title">${esc(c.title)}</div>
                      <div class="v5-bento-meta">
                        <span>${esc(kindLabel(c.kind))}</span>
                        ${c.reactComponent ? `<span class="mono">&lt;${esc(c.reactComponent)}&gt;</span>` : ''}
                        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.pathname || c.url || 'page')}</span>
                      </div>
                      <div class="v5-bento-pills">
                        ${c.walkthroughFrameCount ? `<span class="v5-pill is-accent">${c.walkthroughFrameCount} frames</span>` : ''}
                        ${c.journeyStepCount ? `<span class="v5-pill">${c.journeyStepCount} steps</span>` : ''}
                        ${c.videoUrl ? `<span class="v5-pill">Video ${Math.max(1, Math.round((c.videoDurationMs || 0) / 1000))}s</span>` : ''}
                        ${c.replayUrl ? `<span class="v5-pill">90s Replay</span>` : ''}
                        ${c.failedNetworkCount ? `<span class="v5-pill is-bad">${c.failedNetworkCount} failed API</span>` : ''}
                        ${c.consoleErrorCount ? `<span class="v5-pill is-bad">${c.consoleErrorCount} console err</span>` : ''}
                        ${c.commentCount ? `<span class="v5-pill">${c.commentCount} replies</span>` : ''}
                      </div>
                    </div>
                  </button>
                `;
              }).join('')}
            </div>
          ` : '<div class="v2-section-card" style="padding:26px"><div class="muted">No captures yet. Download the <code>wrkl-capture</code> extension above and press <span class="v2-kbd">Alt+B</span> on any page to drop your first bug pin or record a walkthrough.</div></div>'}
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

      root.querySelectorAll('.cap-int-chip').forEach((b) => { b.onclick = () => { intentFilter = b.dataset.int; renderCapturesView(); }; });
      root.querySelectorAll('.cap-st-chip').forEach((b) => { b.onclick = () => { statusFilter = b.dataset.st; renderCapturesView(); }; });
      root.querySelectorAll('.cap-sev-chip').forEach((b) => { b.onclick = () => { sevFilter = b.dataset.sev; renderCapturesView(); }; });
      root.querySelectorAll('.cap-row').forEach((b) => { b.onclick = () => openCaptureDetailDrawer(b.dataset.id); });

      // Deep-link support: #captures?open=CAP-xxxxxx auto-opens the Editable Storyboard immediately!
      const h = location.hash || '';
      const openMatch = h.match(/[?&]open=(CAP-[A-Za-z0-9]+)/);
      if (openMatch && h !== lastAutoOpenedHash) {
        lastAutoOpenedHash = h;
        setTimeout(() => openCaptureDetailDrawer(openMatch[1]), 60);
      }
    } catch (err) {
      root.innerHTML = `<div class="panel" style="padding:18px;color:var(--v2-bad)">Failed to load Captures: ${esc(err.message)}</div>`;
    }
  }

  window.renderCapturesView = renderCapturesView;
  window.openCaptureDetailDrawer = openCaptureDetailDrawer;
})();
