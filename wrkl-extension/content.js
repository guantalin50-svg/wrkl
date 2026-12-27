/* wrkl Capture Extension v2 — Full Jam.dev + Agentation Parity
 * Features:
 *  - Element Pin (CSS selector, React Fiber, computed styles) + Highlighted Text Quote Pin
 *  - Area / Marquee Drag-Select Pin (region crop/outline)
 *  - Screenshot Annotation Editor (Arrows, Boxes, Freehand, Text Callouts, Pixel Blur/Redact, Undo)
 *  - Instant Replay (90s rolling DOM/click/error ring buffer)
 *  - Video + Mic Clip Recording (up to 60s WebM + live speech transcript + synced telemetry offsets)
 *  - Animation Freeze / Pause (freezes CSS animations, transitions & <video> elements)
 *  - Interactive Multi-Pin Threads on Page (hover highlight, click for thread/reply/edit/resolve/delete)
 *  - 1-Click "Copy Markdown for AI Agent" (works even without MCP!)
 *  - Reload-safe teardown & error recovery
 */
(() => {
  const INSTANCE_ID = `wrkl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  try { window.dispatchEvent(new CustomEvent('wrkl-ext-teardown', { detail: { next: INSTANCE_ID } })); } catch {}
  document.querySelectorAll('#wrkl-ext-host, #wrkl-ext-cursor-style, #wrkl-ext-freeze-style').forEach((n) => n.remove());

  const host = document.createElement('div');
  host.id = 'wrkl-ext-host';
  host.dataset.instance = INSTANCE_ID;
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647';
  const shadow = host.attachShadow({ mode: 'open' });

  shadow.innerHTML = `
    <style>
      * { box-sizing: border-box; font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif; }
      :host { --ease-out: cubic-bezier(0.23, 1, 0.32, 1); }

      /* ==================== UNIFIED MORPHING DYNAMIC ISLAND ==================== */
      .island {
        position: fixed;
        right: 16px;
        bottom: 16px;
        pointer-events: auto;
        display: none;
        flex-direction: column;
        align-items: stretch;
        background: rgba(15, 18, 26, 0.90);
        color: #F9FAFB;
        border: 1px solid rgba(255, 255, 255, 0.14);
        border-radius: 20px;
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.09), 0 14px 36px rgba(0, 0, 0, 0.34), 0 2px 6px rgba(0, 0, 0, 0.22);
        backdrop-filter: blur(22px) saturate(185%);
        -webkit-backdrop-filter: blur(22px) saturate(185%);
        padding: 4px;
        z-index: 24;
        max-width: calc(100vw - 24px);
        opacity: 0.84;
        cursor: grab;
        user-select: none;
        will-change: transform, opacity;
        transition:
          opacity 160ms var(--ease-out),
          border-radius 200ms var(--ease-out),
          box-shadow 200ms var(--ease-out),
          background-color 160ms var(--ease-out);
      }
      .island.visible { display: flex; }
      .island:hover,
      .island.expanded,
      .island[data-state="walkthrough"],
      .island[data-state="journey"],
      .island[data-state="recording"],
      .island[data-state="mode"] { opacity: 1; }
      .island.expanded {
        border-radius: 16px;
        padding: 7px 8px;
        background: rgba(15, 18, 26, 0.95);
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.11), 0 22px 54px rgba(0, 0, 0, 0.44), 0 4px 12px rgba(0, 0, 0, 0.26);
      }
      .island.dragging { cursor: grabbing !important; transition: none !important; opacity: 1; }
      .island.gliding { transition: left 240ms var(--ease-out), right 240ms var(--ease-out), top 240ms var(--ease-out), bottom 240ms var(--ease-out), opacity 160ms var(--ease-out), border-radius 200ms var(--ease-out) !important; }

      .isl-head {
        display: flex;
        align-items: center;
        gap: 7px;
        min-height: 28px;
        padding: 1px 6px 1px 4px;
        white-space: nowrap;
        font-size: 12px;
        font-weight: 600;
      }
      .isl-mark {
        width: 22px;
        height: 22px;
        border-radius: 99px;
        background: linear-gradient(135deg, #353f93 0%, #4450BE 100%);
        color: #fff;
        display: inline-grid;
        place-items: center;
        font-size: 11.5px;
        font-weight: 800;
        position: relative;
        flex-shrink: 0;
        box-shadow: inset 0 1px 0 rgba(255,255,255,0.22);
      }
      .isl-mark.hover-on::after {
        content: '';
        position: absolute;
        top: -1px;
        right: -1px;
        width: 7px;
        height: 7px;
        border-radius: 99px;
        background: #F59E0B;
        border: 1.5px solid #0F121A;
      }
      .isl-dot {
        width: 8px;
        height: 8px;
        border-radius: 99px;
        background: #4450BE;
        box-shadow: 0 0 0 3px rgba(68, 80, 190, 0.34);
        flex-shrink: 0;
        display: none;
      }
      .isl-dot.show { display: inline-block; }
      .isl-dot.red { background: #EF4444; box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.34); animation: wrklPulse 1.6s ease-in-out infinite; }
      .isl-dot.amber { background: #F59E0B; box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.34); }
      @keyframes wrklPulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.42; } }

      .isl-title { font-variant-numeric: tabular-nums; letter-spacing: -0.01em; color: #F9FAFB; }
      .isl-tag {
        font-family: ui-monospace, monospace;
        font-size: 10px;
        font-weight: 700;
        padding: 1px 6px;
        border-radius: 99px;
        background: rgba(255, 255, 255, 0.14);
        color: #E5E7EB;
        letter-spacing: 0.03em;
      }
      .isl-tag.ref { background: rgba(68, 80, 190, 0.42); color: #E0E7FF; }
      .isl-tag.bug { background: rgba(220, 38, 38, 0.38); color: #FEE2E2; }
      .isl-quick {
        border: 0;
        border-radius: 99px;
        padding: 3px 8px;
        font-size: 11px;
        font-weight: 700;
        cursor: pointer;
        background: rgba(255, 255, 255, 0.16);
        color: #fff;
        display: none;
        transition: transform 90ms ease-out, background-color 120ms ease;
      }
      .isl-quick.show { display: inline-flex; align-items: center; gap: 4px; }
      .isl-quick.stop { background: #DC2626; }
      .isl-quick:hover { background: rgba(255, 255, 255, 0.26); }
      .isl-quick.stop:hover { background: #B91C1C; }
      .isl-quick:active { transform: scale(0.95); }

      /* Smooth 2D 0fr -> 1fr morphing tray (shrinks BOTH width & height to tiny pill at rest!) */
      .isl-tray-wrap {
        display: grid;
        grid-template-rows: 0fr;
        grid-template-columns: 0fr;
        opacity: 0;
        transition: grid-template-rows 190ms var(--ease-out), grid-template-columns 190ms var(--ease-out), opacity 140ms var(--ease-out);
      }
      .island.expanded .isl-tray-wrap {
        grid-template-rows: 1fr;
        grid-template-columns: 1fr;
        opacity: 1;
      }
      .isl-tray-inner { overflow: hidden; min-width: 0; min-height: 0; }
      .isl-pane { display: none; flex-direction: column; gap: 5px; padding-top: 7px; margin-top: 5px; border-top: 1px solid rgba(255, 255, 255, 0.10); }
      .island[data-state="idle"] .isl-pane[data-pane="idle"],
      .island[data-state="walkthrough"] .isl-pane[data-pane="walkthrough"],
      .island[data-state="journey"] .isl-pane[data-pane="journey"],
      .island[data-state="recording"] .isl-pane[data-pane="recording"] { display: flex; }

      .isl-row { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
      .isl-row.sub { padding-top: 4px; border-top: 1px solid rgba(255, 255, 255, 0.07); }

      .btn, .jbtn, .wbtn {
        border: 0;
        border-radius: 9px;
        padding: 5px 9px;
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
        background: rgba(255, 255, 255, 0.10);
        color: #F9FAFB;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        white-space: nowrap;
        transition: transform 90ms ease-out, background-color 120ms ease;
      }
      .btn:hover, .jbtn:hover, .wbtn:hover { background: rgba(255, 255, 255, 0.20); }
      .btn:active, .jbtn:active, .wbtn:active { transform: scale(0.96); }
      .btn.ghost, .jbtn.ghost, .wbtn.ghost { background: transparent; color: rgba(249, 250, 251, 0.78); padding: 4px 7px; font-size: 11px; }
      .btn.ghost:hover, .jbtn.ghost:hover, .wbtn.ghost:hover { background: rgba(255, 255, 255, 0.12); color: #fff; }
      .btn.primary { background: #4450BE; color: #fff; }
      .btn.primary:hover { background: #3742A8; }
      .btn.walk { background: linear-gradient(135deg, #2d357e 0%, #4450BE 100%); color: #fff; }
      .btn.walk:hover { filter: brightness(1.1); }
      .btn.active, .jbtn.bug { background: #DC2626; color: #fff; }
      .btn.frozen, .jbtn.wait { background: #D97706; color: #fff; }
      .jbtn.blast { background: #7C3AED; color: #fff; }
      .jbtn.vid { background: #E11D48; color: #fff; }
      .jbtn.finish, .wbtn.finish { background: #10B981; color: #fff; }
      .jbtn.finish:hover, .wbtn.finish:hover { background: #059669; }
      .wbtn.finish:disabled { opacity: 0.65; cursor: wait; }
      .pill { font-family: ui-monospace, monospace; font-size: 10px; padding: 1px 5px; border-radius: 99px; background: rgba(255, 255, 255, 0.20); }

      .wseg { display: inline-flex; background: rgba(255, 255, 255, 0.10); border-radius: 99px; padding: 2px; gap: 2px; }
      .wseg-btn { border: 0; border-radius: 99px; padding: 3px 8px; font-size: 11px; font-weight: 600; cursor: pointer; background: transparent; color: rgba(255, 255, 255, 0.72); transition: background-color 140ms ease, color 140ms ease; }
      .wseg-btn.on { background: #4450BE; color: #fff; }
      .wseg-btn.on.bug { background: #DC2626; }
      .w-flash { position: fixed; inset: 0; pointer-events: none; border: 3px solid rgba(68, 80, 190, 0.65); opacity: 0; transition: opacity 220ms ease; z-index: 19; }
      .w-flash.on { opacity: 1; }

      .pop-head { cursor: grab; user-select: none; }
      .dragging .pop-head { cursor: grabbing !important; }

      /* Nested Journey Step Preview inside Island */
      .j-drawer { margin-top: 6px; width: min(350px, calc(100vw - 40px)); background: rgba(255, 255, 255, 0.98); color: #111827; border: 1px solid rgba(17, 24, 39, 0.14); border-radius: 10px; padding: 8px; display: none; flex-direction: column; gap: 6px; }
      .j-drawer.open { display: flex; }
      .j-del-btn { border: 0; background: transparent; color: #9CA3AF; cursor: pointer; font-weight: 700; padding: 2px 5px; border-radius: 4px; }
      .j-del-btn:hover { background: #FEF2F2; color: #B91C1C; }
      .j-role.video { background: #FFF1F2; color: #BE123C; }
      .j-steps-list { display: flex; flex-direction: column; gap: 6px; max-height: 180px; overflow-y: auto; border: 1px solid rgba(17, 24, 39, 0.10); border-radius: 8px; padding: 6px; background: #F9FAFB; }
      .j-step-row { display: flex; align-items: center; gap: 7px; font-size: 11.5px; padding: 4px 6px; border-radius: 6px; background: #fff; border: 1px solid rgba(17, 24, 39, 0.08); }
      .j-role { font-family: ui-monospace, monospace; font-size: 10px; font-weight: 700; padding: 1px 5px; border-radius: 4px; text-transform: uppercase; background: #EEF0FC; color: #3742A8; }
      .j-role.bug { background: #FEF2F2; color: #B91C1C; }
      .j-role.blast_radius { background: #F5F3FF; color: #6D28D9; }
      .j-role.wait { background: #FFFBEB; color: #B45309; }

      .hb { position: fixed; pointer-events: none; border: 2px solid #4450BE; background: rgba(68,80,190,0.12); border-radius: 4px; display: none; z-index: 5; }
      .ht { position: fixed; pointer-events: none; background: #111827; color: #fff; font-size: 11px; font-family: ui-monospace, monospace; padding: 3px 7px; border-radius: 5px; display: none; max-width: 360px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; box-shadow: 0 6px 18px rgba(0,0,0,0.28); z-index: 6; }
      .marquee { position: fixed; pointer-events: none; border: 2px dashed #4450BE; background: rgba(68,80,190,0.14); border-radius: 4px; display: none; z-index: 12; }
      .marquee-dim { position: absolute; right: 4px; bottom: -24px; background: #111827; color: #fff; font-size: 10.5px; font-family: ui-monospace, monospace; padding: 2px 6px; border-radius: 4px; white-space: nowrap; }

      .pop { position: fixed; right: 16px; bottom: 64px; width: min(410px, calc(100vw - 32px)); max-height: calc(100vh - 96px); overflow-y: auto; pointer-events: auto; background: #fff; color: #111827; border: 1px solid rgba(17,24,39,0.14); border-radius: 12px; box-shadow: 0 24px 64px rgba(17,24,39,0.28); padding: 14px; display: none; flex-direction: column; gap: 9px; z-index: 18; }
      .pop.open { display: flex; }
      .pop-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
      .pop-sub { font-size: 11px; color: #6B7280; font-family: ui-monospace, monospace; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .pop-quote { font-size: 12px; background: #FEFCE8; border-left: 3px solid #CA8A04; padding: 6px 9px; border-radius: 4px; color: #713F12; display: none; }
      .preview-wrap { position: relative; display: none; border-radius: 8px; overflow: hidden; border: 1px solid rgba(17,24,39,0.14); background: #F3F4F6; }
      .preview-wrap.show { display: block; }
      .pop-preview { width: 100%; max-height: 138px; object-fit: cover; object-position: top; display: block; cursor: pointer; }
      .pop-video { width: 100%; max-height: 160px; display: none; border-radius: 8px; background: #000; }
      .preview-edit-btn { position: absolute; right: 7px; bottom: 7px; border: 0; border-radius: 6px; padding: 4px 8px; font-size: 11px; font-weight: 600; background: rgba(17,24,39,0.86); color: #fff; cursor: pointer; }
      .preview-edit-btn:hover { background: #111827; }
      textarea, .tinput { width: 100%; border: 1px solid rgba(17,24,39,0.18); border-radius: 8px; padding: 8px 10px; font-size: 13px; color: #111827; font-family: inherit; }
      textarea { resize: vertical; min-height: 74px; }
      textarea:focus, .tinput:focus { outline: none; border-color: #4450BE; box-shadow: 0 0 0 3px #EEF0FC; }
      .sev-row { display: flex; gap: 5px; }
      .sev { flex: 1; border: 1px solid rgba(17,24,39,0.12); background: #F9FAFB; color: #374151; border-radius: 6px; padding: 5px; font-size: 11px; font-weight: 600; cursor: pointer; }
      .sev.on { background: #EEF0FC; border-color: #4450BE; color: #3742A8; }
      .meta { font-size: 11px; color: #6B7280; line-height: 1.4; }
      .foot { display: flex; gap: 6px; justify-content: flex-end; align-items: center; flex-wrap: wrap; }
      .lbtn { border: 1px solid rgba(17,24,39,0.16); background: #fff; color: #111827; border-radius: 7px; padding: 5px 10px; font-size: 11.5px; font-weight: 600; cursor: pointer; }
      .lbtn:hover { background: #F3F4F6; }
      .lbtn.primary { background: #4450BE; color: #fff; border-color: transparent; }
      .lbtn.primary:hover { background: #3742A8; }
      .lbtn.rec { background: #FEF2F2; color: #B91C1C; border-color: #FCA5A5; }
      .lbtn.danger { color: #B91C1C; border-color: #FECACA; }
      .toast { position: fixed; left: 50%; bottom: 20px; transform: translateX(-50%); pointer-events: none; background: rgba(15, 18, 26, 0.92); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px); color: #F9FAFB; border: 1px solid rgba(255,255,255,0.14); padding: 8px 14px; border-radius: 999px; font-size: 12px; font-weight: 500; display: none; box-shadow: 0 12px 30px rgba(0,0,0,0.32); max-width: min(460px, calc(100vw - 32px)); text-align: center; z-index: 26; }

      /* Interactive Multi-Pin Markers & Thread Popover */
      .pin { position: fixed; pointer-events: auto; width: 24px; height: 24px; border-radius: 99px; background: #4450BE; color: #fff; font-size: 10.5px; font-weight: 700; display: grid; place-items: center; border: 2px solid #fff; box-shadow: 0 3px 10px rgba(0,0,0,0.28); cursor: pointer; transform: translate(-50%, -50%); z-index: 10; transition: transform 120ms ease; }
      .pin:hover { transform: translate(-50%, -50%) scale(1.14); }
      .pin.resolved { background: #0F6B48; }
      .pin-card { position: fixed; pointer-events: auto; width: 320px; max-height: 410px; overflow-y: auto; background: #fff; color: #111827; border: 1px solid rgba(17,24,39,0.16); border-radius: 11px; box-shadow: 0 20px 50px rgba(17,24,39,0.28); padding: 12px; display: none; flex-direction: column; gap: 8px; z-index: 22; }
      .pin-card.open { display: flex; }
      .pc-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; font-size: 12px; }
      .pc-tag { font-family: ui-monospace, monospace; font-size: 10.5px; padding: 2px 6px; border-radius: 99px; background: #EEF0FC; color: #3742A8; font-weight: 600; }
      .pc-tag.res { background: #ECFDF5; color: #0F6B48; }
      .pc-comments { display: flex; flex-direction: column; gap: 6px; max-height: 150px; overflow-y: auto; border-top: 1px solid rgba(17,24,39,0.08); padding-top: 7px; }
      .pc-cmt { font-size: 12px; background: #F9FAFB; padding: 6px 8px; border-radius: 7px; }
      .pc-cmt strong { font-size: 11px; color: #374151; }

      /* Fullscreen Canvas Annotation Editor */
      .ed-backdrop { position: fixed; inset: 0; pointer-events: auto; background: rgba(11,15,25,0.88); backdrop-filter: blur(6px); display: none; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 18px; z-index: 30; }
      .ed-backdrop.open { display: flex; }
      .ed-bar { display: flex; align-items: center; gap: 6px; background: #111827; border: 1px solid rgba(255,255,255,0.16); padding: 7px 10px; border-radius: 10px; color: #fff; flex-wrap: wrap; }
      .ed-tool { border: 0; border-radius: 7px; padding: 5px 10px; font-size: 12px; font-weight: 600; cursor: pointer; background: rgba(255,255,255,0.10); color: #F9FAFB; }
      .ed-tool.on { background: #4450BE; color: #fff; }
      .ed-color { width: 20px; height: 20px; border-radius: 99px; border: 2px solid transparent; cursor: pointer; padding: 0; }
      .ed-color.on { border-color: #fff; transform: scale(1.12); }
      .ed-canvas-wrap { position: relative; max-width: calc(100vw - 48px); max-height: calc(100vh - 130px); overflow: hidden; border-radius: 10px; border: 1px solid rgba(255,255,255,0.2); box-shadow: 0 24px 64px rgba(0,0,0,0.5); }
      .ed-canvas { display: block; max-width: calc(100vw - 48px); max-height: calc(100vh - 130px); cursor: crosshair; }
    </style>

    <div id="pins-layer"></div>
    <div class="pin-card" id="pin-card"></div>
    <div class="w-flash" id="w-flash"></div>

    <div class="hb" id="hb"></div>
    <div class="ht" id="ht"></div>
    <div class="marquee" id="marquee"><span class="marquee-dim" id="marquee-dim"></span></div>

    <div class="pop" id="pop">
      <div class="pop-head"><strong id="pop-title" style="font-size:13.5px">Pin Bug</strong><button class="lbtn" id="pop-close" type="button" style="padding:3px 8px">Esc</button></div>
      <div class="pop-sub" id="pop-target"></div>
      <div class="pop-quote" id="pop-quote"></div>
      <div id="j-summary-list" class="j-steps-list" style="display:none"></div>
      <div class="preview-wrap" id="preview-wrap">
        <img class="pop-preview" id="pop-preview" alt="Captured screenshot preview" />
        <button class="preview-edit-btn" id="btn-annotate" type="button">✏️ Annotate / Blur</button>
      </div>
      <video class="pop-video" id="pop-video" controls muted></video>
      <textarea id="pop-note" placeholder="Click Mic and speak for 10s, or type what is broken…"></textarea>
      <div class="sev-row">
        <button class="sev" data-sev="p0" type="button">P0 Blocker</button>
        <button class="sev on" data-sev="p1" type="button">P1 Bug</button>
        <button class="sev" data-sev="p2" type="button">P2 Polish</button>
        <button class="sev" data-sev="ux" type="button">UX</button>
      </div>
      <div class="meta" id="pop-meta"></div>
      <div class="foot">
        <button class="lbtn" id="pop-mic" type="button" style="margin-right:auto">Mic</button>
        <button class="lbtn" id="pop-copy-md" type="button" title="Copy structured Markdown for Cursor/Claude/Codex">Copy MD</button>
        <button class="lbtn" id="pop-cancel" type="button">Cancel</button>
        <button class="lbtn primary" id="pop-save" type="button">Drop Capture</button>
      </div>
    </div>

    <div class="ed-backdrop" id="ed-backdrop">
      <div class="ed-bar">
        <button class="ed-tool on" data-tool="arrow" type="button">↗ Arrow</button>
        <button class="ed-tool" data-tool="rect" type="button">▭ Box</button>
        <button class="ed-tool" data-tool="pen" type="button">✎ Draw</button>
        <button class="ed-tool" data-tool="text" type="button">T Text</button>
        <input id="ed-text-in" placeholder="Callout text…" style="display:none;width:140px;padding:4px 7px;border-radius:6px;border:1px solid rgba(255,255,255,0.28);background:#1F2937;color:#fff;font-size:12px" />
        <button class="ed-tool" data-tool="blur" type="button">▓ Blur PII</button>
        <span style="width:1px;height:18px;background:rgba(255,255,255,0.2);margin:0 3px"></span>
        <button class="ed-color on" data-color="#EF4444" style="background:#EF4444" type="button" title="Red"></button>
        <button class="ed-color" data-color="#4450BE" style="background:#4450BE" type="button" title="Indigo"></button>
        <button class="ed-color" data-color="#F59E0B" style="background:#F59E0B" type="button" title="Amber"></button>
        <button class="ed-color" data-color="#10B981" style="background:#10B981" type="button" title="Green"></button>
        <span style="width:1px;height:18px;background:rgba(255,255,255,0.2);margin:0 3px"></span>
        <button class="ed-tool" id="ed-undo" type="button">↶ Undo</button>
        <button class="ed-tool" id="ed-clear" type="button">Clear</button>
        <button class="ed-tool" id="ed-cancel" type="button">Cancel</button>
        <button class="ed-tool on" id="ed-apply" style="background:#10B981" type="button">Apply ✓</button>
      </div>
      <div class="ed-canvas-wrap"><canvas class="ed-canvas" id="ed-canvas"></canvas></div>
    </div>

    <div class="toast" id="toast"></div>

    <div class="island" id="island" data-state="idle" title="Hover to expand · Drag to snap to any edge · Double-click to reset">
      <div class="isl-head" id="isl-head">
        <span class="isl-mark" id="isl-mark">w</span>
        <span class="isl-dot" id="isl-dot"></span>
        <span class="isl-title" id="isl-title">wrkl</span>
        <span class="isl-tag" id="isl-tag">0</span>
        <button class="isl-quick" id="isl-quick" type="button">Cancel</button>
      </div>
      <div class="isl-tray-wrap">
        <div class="isl-tray-inner">
          <div class="isl-pane" data-pane="idle">
            <div class="isl-row">
              <button class="btn walk" id="btn-walkthrough" type="button" title="AI Narrated Walkthrough — speak & browse, auto-frames & annotates (Alt+Shift+W)">🎙 Walk</button>
              <button class="btn primary" id="btn-pin" type="button" title="Pin DOM element or highlighted text (Alt+Shift+B)">Pin</button>
              <button class="btn" id="btn-journey" type="button" title="Multi-step cross-page Journey with pause/wait & blast radius">▶ Journey</button>
              <button class="btn" id="btn-send" type="button" title="Dispatch open captures to Lead">Send <span class="pill" id="open-cnt">0</span></button>
              <button class="btn ghost" id="btn-hide" type="button" title="Hide island (Alt+Shift+B to reopen)" style="margin-left:auto">×</button>
            </div>
            <div class="isl-row sub">
              <button class="btn ghost" id="btn-area" type="button" title="Drag a marquee box over any region (Alt+Shift+A)">▭ Area</button>
              <button class="btn ghost" id="btn-replay" type="button" title="Capture last 90s DOM, clicks & errors">⏪ Replay</button>
              <button class="btn ghost" id="btn-video" type="button" title="Record up to 60s Video + Mic clip">● Video</button>
              <button class="btn ghost" id="btn-delay" type="button" title="3s countdown capture for hover menus & tooltips">⏱ 3s</button>
              <button class="btn ghost" id="btn-freeze" type="button" title="Lock hover popovers & freeze animations (Alt+H)">🔒 Hover</button>
            </div>
          </div>

          <div class="isl-pane" data-pane="walkthrough">
            <div class="isl-row">
              <span class="wseg" title="Auto-selected from domain — switch any time">
                <button class="wseg-btn bug" id="w-mode-bug" type="button">Bug Audit</button>
                <button class="wseg-btn" id="w-mode-ref" type="button">Competitor Ref</button>
              </span>
              <button class="wbtn finish" id="w-finish" type="button">■ Finish &amp; AI Report</button>
            </div>
            <div class="isl-row sub">
              <button class="wbtn ghost" id="w-snap" type="button" title="Capture a keyframe right now">📸 Snap</button>
              <button class="wbtn ghost" id="w-hover" type="button" title="Lock hover popover & snap frame (Alt+H)">🔒 Hover</button>
              <button class="wbtn ghost" id="w-cancel" type="button" title="Cancel walkthrough" style="margin-left:auto">× Cancel</button>
            </div>
          </div>

          <div class="isl-pane" data-pane="journey">
            <div class="isl-row">
              <button class="jbtn" id="j-add-step" type="button" title="Snap full screen as next step">+ Step</button>
              <button class="jbtn bug" id="j-add-bug" type="button" title="Mark the exact bug moment (+ 90s Replay)">+ Bug</button>
              <button class="jbtn finish" id="j-finish" type="button">■ Finish</button>
              <button class="jbtn ghost" id="jbar-label" type="button" title="Preview or delete captured steps" style="margin-left:auto">Steps ▾</button>
            </div>
            <div class="isl-row sub">
              <button class="jbtn ghost" id="j-add-pin" type="button" title="Pin a specific DOM/React element">+ Pin</button>
              <button class="jbtn ghost" id="j-add-area" type="button" title="Drag a marquee region">+ Area</button>
              <button class="jbtn ghost" id="j-delay-3s" type="button" title="3s countdown for hover menus">⏱ 3s</button>
              <button class="jbtn vid" id="j-add-video" type="button" title="Record Video + Mic inside this Journey">● Video</button>
              <button class="jbtn blast" id="j-add-blast" type="button" title="Mark downstream blast radius">+ Blast</button>
              <button class="jbtn ghost" id="j-pause" type="button" title="Pause while waiting 60-90s for async job">⏸ Wait</button>
              <button class="jbtn ghost" id="j-cancel" type="button" title="Cancel journey">×</button>
            </div>
            <div class="j-drawer" id="j-drawer"></div>
          </div>

          <div class="isl-pane" data-pane="recording">
            <div class="isl-row">
              <span id="rec-sub-label" style="font-size:11.5px;color:#E5E7EB;padding:0 4px">Recording tab…</span>
              <button class="jbtn bug" id="rec-stop-btn" type="button" style="margin-left:auto">■ Stop &amp; Attach</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
  (document.documentElement || document.body).appendChild(host);

  const island = shadow.getElementById('island');
  const islMark = shadow.getElementById('isl-mark');
  const islDot = shadow.getElementById('isl-dot');
  const islTitle = shadow.getElementById('isl-title');
  const islTag = shadow.getElementById('isl-tag');
  const islQuick = shadow.getElementById('isl-quick');
  const recSubLabel = shadow.getElementById('rec-sub-label');
  const recStopBtn = shadow.getElementById('rec-stop-btn');
  const jbarLabel = shadow.getElementById('jbar-label');
  const jDrawer = shadow.getElementById('j-drawer');
  const jPauseBtn = shadow.getElementById('j-pause');
  const jSummaryList = shadow.getElementById('j-summary-list');
  const wModeBug = shadow.getElementById('w-mode-bug');
  const wModeRef = shadow.getElementById('w-mode-ref');
  const wFinishBtn = shadow.getElementById('w-finish');
  const wFlash = shadow.getElementById('w-flash');
  const hb = shadow.getElementById('hb');
  const ht = shadow.getElementById('ht');
  const marqueeEl = shadow.getElementById('marquee');
  const marqueeDim = shadow.getElementById('marquee-dim');
  const pop = shadow.getElementById('pop');
  const popQuote = shadow.getElementById('pop-quote');
  const previewWrap = shadow.getElementById('preview-wrap');
  const popPreview = shadow.getElementById('pop-preview');
  const popVideo = shadow.getElementById('pop-video');
  const noteEl = shadow.getElementById('pop-note');
  const targetEl = shadow.getElementById('pop-target');
  const metaEl = shadow.getElementById('pop-meta');
  const openCnt = shadow.getElementById('open-cnt');
  const toastEl = shadow.getElementById('toast');
  const btnPin = shadow.getElementById('btn-pin');
  const btnArea = shadow.getElementById('btn-area');
  const btnVideo = shadow.getElementById('btn-video');
  const btnFreeze = shadow.getElementById('btn-freeze');
  const pinsLayer = shadow.getElementById('pins-layer');
  const pinCard = shadow.getElementById('pin-card');

  let islandUserVisible = false;
  let islandCollapseTimer = null;
  let islandModeLabel = '';
  let islandRecLabel = '';
  let islandRecSub = '';
  let islandOpenCount = 0;

  function collapseIslandNow() {
    clearTimeout(islandCollapseTimer);
    island.classList.remove('expanded');
  }

  function expandIslandNow() {
    clearTimeout(islandCollapseTimer);
    if (island.dataset.state === 'mode' || walkFinishing) return;
    island.classList.add('expanded');
  }

  island.addEventListener('pointerenter', () => {
    if (!island.classList.contains('dragging')) expandIslandNow();
  });
  island.addEventListener('pointerleave', () => {
    clearTimeout(islandCollapseTimer);
    if (jDrawer.classList.contains('open')) return;
    islandCollapseTimer = setTimeout(() => {
      if (!island.matches(':hover') && !jDrawer.classList.contains('open')) {
        island.classList.remove('expanded');
      }
    }, 280);
  });

  function syncIslandUi() {
    const show = Boolean(islandUserVisible || activeWalkthrough || activeJourney || mode !== 'idle' || delayTimer);
    island.classList.toggle('visible', show);
    if (!show) return;

    islMark.classList.toggle('hover-on', Boolean(hoverLocked));
    islDot.className = 'isl-dot';
    islTag.className = 'isl-tag';
    islTag.style.display = 'none';
    islQuick.className = 'isl-quick';
    islMark.style.display = 'none';

    if (mode === 'recording') {
      island.dataset.state = 'recording';
      islDot.classList.add('show', 'red');
      islTitle.textContent = islandRecLabel || 'REC 00:00';
      recSubLabel.textContent = islandRecSub || 'Recording tab…';
      islQuick.textContent = '■ Stop';
      islQuick.classList.add('show', 'stop');
      return;
    }

    if (delayTimer || mode === 'pin' || mode === 'area') {
      island.dataset.state = 'mode';
      collapseIslandNow();
      islDot.classList.add('show', delayTimer ? 'amber' : 'red');
      islTitle.textContent = islandModeLabel || (mode === 'area' ? 'Drag area · Esc' : 'Click element · Esc');
      islQuick.textContent = 'Cancel';
      islQuick.classList.add('show');
      return;
    }

    if (activeWalkthrough) {
      island.dataset.state = 'walkthrough';
      const isRef = activeWalkthrough.mode === 'reference';
      wModeBug.classList.toggle('on', !isRef);
      wModeRef.classList.toggle('on', isRef);
      islDot.classList.add('show', 'red');
      if (walkFinishing) {
        collapseIslandNow();
        islTitle.textContent = 'Synthesizing AI Report…';
        return;
      }
      const s = Math.max(0, Math.floor((Date.now() - Number(activeWalkthrough.startedAt || Date.now())) / 1000));
      const mm = String(Math.floor(s / 60)).padStart(2, '0');
      const ss = String(s % 60).padStart(2, '0');
      const fc = (activeWalkthrough.keyframes || []).length;
      const micTag = activeWalkthrough.micActive || walkSpeech ? '🎙' : '👁';
      islTitle.textContent = `${micTag} ${mm}:${ss} · ${fc}`;
      islTag.style.display = 'inline-block';
      islTag.classList.add(isRef ? 'ref' : 'bug');
      islTag.textContent = isRef ? 'REF' : 'BUG';
      return;
    }

    if (activeJourney) {
      island.dataset.state = 'journey';
      const cnt = (activeJourney.steps || []).length;
      if (activeJourney.paused && activeJourney.pauseStartedAt) {
        const s = Math.max(0, Math.floor((Date.now() - activeJourney.pauseStartedAt) / 1000));
        const mm = String(Math.floor(s / 60)).padStart(2, '0');
        const ss = String(s % 60).padStart(2, '0');
        islDot.classList.add('show', 'amber');
        islTitle.textContent = `⏸ ${mm}:${ss}`;
        islTag.style.display = 'inline-block';
        islTag.textContent = `${cnt} step${cnt === 1 ? '' : 's'}`;
        jPauseBtn.textContent = '▶ Resume';
        jPauseBtn.classList.add('wait');
      } else {
        islDot.classList.add('show');
        islTitle.textContent = 'Journey';
        islTag.style.display = 'inline-block';
        islTag.textContent = `${cnt}`;
        jPauseBtn.textContent = '⏸ Wait';
        jPauseBtn.classList.remove('wait');
      }
      jbarLabel.textContent = `Steps (${cnt}) ▾`;
      return;
    }

    // Idle ultra-compact pill (< 0.2% of viewport)
    island.dataset.state = 'idle';
    islMark.style.display = 'inline-grid';
    islTitle.textContent = hoverLocked ? 'Locked' : '';
    if (islandOpenCount > 0) {
      islTag.style.display = 'inline-block';
      islTag.textContent = String(islandOpenCount);
    }
  }

  let alive = true;
  let mode = 'idle'; // 'idle' | 'pin' | 'area' | 'recording'
  let frozen = false;
  let pausedVideos = [];
  let dragStart = null;
  let dragRect = null;

  let pendingKind = 'element_pin';
  let pendingEl = null;
  let pendingRegionRect = null;
  let pendingSelectedText = null;
  let pendingTelemetry = null;
  let pendingShotDataUrl = null;
  let pendingVideoDataUrl = null;
  let pendingVideoDurationMs = 0;
  let pendingTranscriptSegments = [];
  let pendingReplayEvents = null;
  let selectedSev = 'p1';
  let recognition = null;
  let toastTimer = null;
  let activeCapturesOnPage = [];
  let activeJourney = null;
  let journeyWaitInterval = null;
  let pendingJourneyRole = null; // null | 'trigger' | 'step' | 'bug' | 'blast_radius' | 'video' | 'finish'
  let journeyPickRole = null;    // set when picking an element/area/video specifically for a Journey step

  // AI Narrated Walkthrough state (persists cross-page via chrome.storage.local)
  let activeWalkthrough = null;
  let walkTimerInterval = null;
  let walkUrlInterval = null;
  let walkLastHref = location.href;
  let walkLastSnapTs = 0;
  let walkFinishing = false;
  let walkSpeech = null;
  let walkSnapInFlight = false;

  // Video recording state
  let mediaRecorder = null;
  let recAudioRecorder = null;
  let recAudioChunks = [];
  let recStreams = [];
  let recChunks = [];
  let recStartMs = 0;
  let recTimerInterval = null;
  let recSpeech = null;
  let recUseElevenLabs = false;

  // Popover mic recording state (for ElevenLabs BYOK mode)
  let micRecorder = null;
  let micStream = null;
  let micChunks = [];

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onloadend = () => resolve(fr.result);
      fr.onerror = reject;
      fr.readAsDataURL(blob);
    });
  }

  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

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
      st.textContent = '* { cursor: crosshair !important; user-select: none !important; }';
      (document.head || document.documentElement).appendChild(st);
    } else if (!on && st) {
      st.remove();
    }
  }

  function toggleAnimationFreeze(forceState = null) {
    frozen = forceState != null ? forceState : !frozen;
    let st = document.getElementById('wrkl-ext-freeze-style');
    if (frozen) {
      if (!st) {
        st = document.createElement('style');
        st.id = 'wrkl-ext-freeze-style';
        st.textContent = '*, *::before, *::after { animation-play-state: paused !important; transition-duration: 0.001ms !important; }';
        (document.head || document.documentElement).appendChild(st);
      }
      pausedVideos = [];
      document.querySelectorAll('video').forEach((v) => {
        if (!v.paused) { try { v.pause(); pausedVideos.push(v); } catch {} }
      });
      btnFreeze.classList.add('frozen');
      btnFreeze.textContent = '▶ Resume';
      islandUserVisible = true;
      syncIslandUi();
      showToast('Animations & videos frozen — pin or snap the exact frame!');
    } else {
      if (st) st.remove();
      for (const v of pausedVideos) { try { v.play(); } catch {} }
      pausedVideos = [];
      btnFreeze.classList.remove('frozen');
      btnFreeze.textContent = '🔒 Hover';
      syncIslandUi();
      showToast('Animations resumed');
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

  function requestPageTelemetry({ x = null, y = null, includeReplay = false, sinceTs = 0 } = {}) {
    return new Promise((resolve) => {
      const reqId = Math.random().toString(36).slice(2);
      const timer = setTimeout(() => {
        window.removeEventListener('message', onMsg);
        resolve({ consoleLogs: [], networkLogs: [], wsLogs: [], breadcrumbs: [], env: null, storageSnapshot: null, reactInfo: null, replayEvents: null });
      }, 900);
      function onMsg(ev) {
        if (ev.source !== window || ev.data?.source !== 'wrkl-ext-page' || ev.data?.reqId !== reqId) return;
        clearTimeout(timer);
        window.removeEventListener('message', onMsg);
        resolve(ev.data);
      }
      window.addEventListener('message', onMsg);
      window.postMessage({ source: 'wrkl-ext-content', type: 'GET_TELEMETRY', reqId, x, y, includeReplay, sinceTs }, '*');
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
          ctx.fillStyle = 'rgba(239, 68, 68, 0.08)';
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

  async function compressScreenshotForStep(dataUrl) {
    if (!dataUrl) return null;
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const maxW = 1440;
          const scale = img.width > maxW ? (maxW / img.width) : 1;
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL('image/webp', 0.82));
        } catch { resolve(dataUrl); }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  function renderJourneyBar() {
    clearInterval(journeyWaitInterval);
    if (!activeJourney) {
      jDrawer.classList.remove('open');
      syncIslandUi();
      return;
    }
    syncIslandUi();
    if (activeJourney.paused) journeyWaitInterval = setInterval(syncIslandUi, 1000);
    if (jDrawer.classList.contains('open')) renderJourneyPeekDrawer();
  }

  function renderJourneyPeekDrawer() {
    if (!activeJourney) { jDrawer.classList.remove('open'); return; }
    const steps = activeJourney.steps || [];
    jDrawer.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px">
        <strong>Captured Journey Steps (${steps.length})</strong>
        <button class="lbtn" id="jd-close" type="button" style="padding:2px 7px">×</button>
      </div>
      ${steps.length ? `<div class="j-steps-list">${steps.map((s, i) => `
        <div class="j-step-row">
          <span class="j-role ${esc(s.role)}">${esc(s.role === 'blast_radius' ? 'Blast' : s.role)}</span>
          <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(s.note || s.pathname || s.url)}</span>
          ${s.videoUrl ? '<span style="font-size:10px;color:#BE123C;font-weight:600">VID</span>' : ''}
          <button class="j-del-btn" data-idx="${i}" type="button" title="Remove this step">×</button>
        </div>
      `).join('')}</div>` : '<div style="font-size:12px;color:#6B7280;padding:6px 2px">No steps yet — use + Pin, + Area, + Step, ● Video, or + Bug.</div>'}
    `;
    shadow.getElementById('jd-close').onclick = () => jDrawer.classList.remove('open');
    jDrawer.querySelectorAll('.j-del-btn').forEach((b) => {
      b.onclick = async () => {
        const r = await safeSendMessage({ type: 'JOURNEY_DELETE_STEP', index: Number(b.dataset.idx) });
        if (r?.ok) { activeJourney = r.journey; renderJourneyBar(); renderJourneyPeekDrawer(); }
      };
    });
  }

  function inferDefaultWalkMode() {
    const h = String(location.hostname || '').toLowerCase();
    if (h.includes('workloom') || h === 'localhost' || h === '127.0.0.1') return 'bug';
    return 'reference';
  }

  function inferProductName() {
    const h = String(location.hostname || '').replace(/^www\./i, '').toLowerCase();
    if (h.includes('workloom') || h === 'localhost' || h === '127.0.0.1') return 'Workloom';
    const core = h.replace(/^(app|studio|dashboard|console|my)\./, '').split('.')[0] || h;
    return core ? core.charAt(0).toUpperCase() + core.slice(1) : 'Web App';
  }

  function extractLightTarget(el) {
    if (!el || el.nodeType !== 1 || el === host) return null;
    try {
      const r = el.getBoundingClientRect();
      if (!r || (r.width < 2 && r.height < 2)) return null;
      const cs = getComputedStyle(el);
      return {
        selector: buildSelector(el),
        tagName: el.tagName.toLowerCase(),
        textSnippet: (el.innerText || el.getAttribute?.('aria-label') || el.getAttribute?.('placeholder') || '').trim().slice(0, 160),
        rect: { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) },
        computedStyles: { display: cs.display, position: cs.position, fontSize: cs.fontSize, color: cs.color, backgroundColor: cs.backgroundColor, borderRadius: cs.borderRadius },
      };
    } catch { return null; }
  }

  function flashWalkFrame() {
    wFlash.classList.add('on');
    setTimeout(() => wFlash.classList.remove('on'), 220);
  }

  function stopWalkFallbackSpeech() {
    if (walkSpeech) {
      const ref = walkSpeech;
      walkSpeech = null;
      try { ref.onend = null; ref.stop(); } catch {}
    }
  }

  async function startWalkFallbackSpeech() {
    stopWalkFallbackSpeech();
    if (!activeWalkthrough) return;
    const sttCfg = await safeSendMessage({ type: 'GET_STT_CONFIG' }).catch(() => null);
    // If ElevenLabs is active AND offscreen mic is recording, let ElevenLabs Scribe handle full audio cleanly
    if (sttCfg?.ok && sttCfg.provider === 'elevenlabs' && sttCfg.hasApiKey && activeWalkthrough.micActive) return;
    const SRClass = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SRClass) return;
    try {
      const sr = new SRClass();
      sr.lang = 'en-US';
      sr.continuous = true;
      sr.interimResults = false;
      sr.onresult = (ev) => {
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          if (ev.results[i].isFinal) {
            const txt = String(ev.results[i][0]?.transcript || '').trim();
            if (txt && activeWalkthrough) {
              safeSendMessage({
                type: 'WALKTHROUGH_APPEND_TRANSCRIPT',
                text: txt,
                tOffsetMs: Math.max(0, Date.now() - Number(activeWalkthrough.startedAt || Date.now())),
              });
            }
          }
        }
      };
      sr.onend = () => {
        // Auto-restart while walkthrough is active (Chrome stops SpeechRecognition after ~60s silence)
        if (alive && activeWalkthrough && !walkFinishing && walkSpeech === sr) {
          try { sr.start(); } catch {}
        }
      };
      sr.onerror = () => {};
      walkSpeech = sr;
      sr.start();
    } catch {}
  }

  function renderWalkthroughBar() {
    clearInterval(walkTimerInterval);
    clearInterval(walkUrlInterval);
    if (!activeWalkthrough) {
      stopWalkFallbackSpeech();
      syncIslandUi();
      return;
    }
    syncIslandUi();
    walkTimerInterval = setInterval(syncIslandUi, 1000);
    walkLastHref = location.href;
    walkUrlInterval = setInterval(() => {
      if (!alive || !activeWalkthrough || walkFinishing) return;
      if (location.href !== walkLastHref) {
        walkLastHref = location.href;
        setTimeout(() => {
          if (activeWalkthrough && !walkFinishing) captureWalkthroughKeyframe('route');
        }, 520);
      }
    }, 700);
  }

  async function captureWalkthroughKeyframe(reason = 'click', elOrTarget = null, clickPt = null) {
    if (!activeWalkthrough || walkFinishing || walkSnapInFlight) return;
    const now = Date.now();
    if (reason === 'click' && now - walkLastSnapTs < 1100) return;
    if ((activeWalkthrough.keyframes || []).length >= 20) return;
    const walkStartedAt = Number(activeWalkthrough.startedAt || now);
    walkLastSnapTs = now;
    walkSnapInFlight = true;
    try {
      const target = elOrTarget && elOrTarget.nodeType === 1
        ? extractLightTarget(elOrTarget)
        : (elOrTarget && typeof elOrTarget === 'object' ? elOrTarget : null);
      const pt = clickPt || (target?.rect ? { x: target.rect.x + Math.round(target.rect.width / 2), y: target.rect.y + Math.round(target.rect.height / 2) } : { x: lastMouseX, y: lastMouseY });

      const [tel, rawShot] = await Promise.all([
        requestPageTelemetry({ x: pt.x, y: pt.y, sinceTs: walkStartedAt }),
        captureNativeScreenshot(null), // Clean un-baked Retina PNG so Studio renders editable SVG boxes on top!
      ]);
      if (!activeWalkthrough || walkFinishing) return;
      if (target && tel?.reactInfo) Object.assign(target, tel.reactInfo);
      const consoleErrors = (tel?.consoleLogs || []).filter((l) => l.level === 'error' || l.level === 'unhandledrejection').slice(-4).map((l) => l.message);
      const failedRequests = (tel?.networkLogs || []).filter((n) => !n.ok || n.status >= 400 || n.status === 0).slice(-4).map((n) => ({ status: n.status, method: n.method, url: n.url }));

      const res = await safeSendMessage({
        type: 'WALKTHROUGH_ADD_KEYFRAME',
        screenshotDataUrl: rawShot,
        tOffsetMs: Math.max(0, Date.now() - walkStartedAt),
        url: location.href,
        pathname: location.pathname,
        reason,
        viewport: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1 },
        target,
        consoleErrors,
        failedRequests,
      });
      if (res?.ok && res.walkthrough) {
        activeWalkthrough = res.walkthrough;
        flashWalkFrame();
        renderWalkthroughBar();
      } else if (res?.limit) {
        showToast('Reached 20 frames — click Finish & AI Report to generate your storyboard!');
      }
    } finally {
      walkSnapInFlight = false;
    }
  }

  async function syncActiveWalkthrough() {
    const r = await safeSendMessage({ type: 'WALKTHROUGH_GET' });
    activeWalkthrough = r?.ok ? (r.walkthrough || null) : null;
    renderWalkthroughBar();
    if (activeWalkthrough) {
      startWalkFallbackSpeech();
      // If user just navigated to a new page during a walkthrough, auto-snap arrival frame after settle
      const lastKf = (activeWalkthrough.keyframes || []).slice(-1)[0];
      if (!lastKf || lastKf.url !== location.href) {
        setTimeout(() => { if (activeWalkthrough && !walkFinishing) captureWalkthroughKeyframe('route'); }, 650);
      }
    }
  }

  async function startWalkthroughMode() {
    if (activeWalkthrough) {
      showToast('Walkthrough already running — talk & browse, then click ■ Finish & AI Report!');
      return;
    }
    resetModes();
    closePop();
    closePinCard();
    const defaultMode = inferDefaultWalkMode();
    const product = inferProductName();
    const r = await safeSendMessage({
      type: 'WALKTHROUGH_START',
      mode: defaultMode,
      sourceProduct: product,
      url: location.href,
    });
    if (r?.ok && r.walkthrough) {
      activeWalkthrough = r.walkthrough;
      walkFinishing = false;
      wFinishBtn.disabled = false;
      wFinishBtn.textContent = '■ Finish & AI Report';
      renderWalkthroughBar();
      await startWalkFallbackSpeech();
      showToast(`AI Walkthrough started (${defaultMode === 'reference' ? `Competitor Ref · ${product}` : 'Bug Audit'}) — speak & browse naturally!`);
      setTimeout(() => captureWalkthroughKeyframe('start'), 250);
    } else {
      showToast(r?.error || 'Could not start AI Walkthrough');
    }
  }

  async function finishWalkthroughMode() {
    if (!activeWalkthrough || walkFinishing) return;
    walkFinishing = true;
    stopWalkFallbackSpeech();
    wFinishBtn.disabled = true;
    wFinishBtn.textContent = 'Synthesizing AI Report…';
    showToast('Transcribing & auto-annotating your walkthrough frames — Studio will open automatically…', 8000);
    try {
      // Ensure at least 1 frame was captured
      if (!(activeWalkthrough.keyframes || []).length) {
        walkFinishing = false;
        await captureWalkthroughKeyframe('final');
        walkFinishing = true;
      }
      const res = await safeSendMessage({
        type: 'WALKTHROUGH_FINISH',
        userAgent: navigator.userAgent,
      });
      if (res?.ok) {
        activeWalkthrough = null;
        renderWalkthroughBar();
        showToast(`AI Walkthrough Report ready (#${res.capture?.seq || ''}) — opened in Studio!`, 5000);
        syncCountAndPins();
      } else {
        showToast(res?.error || 'AI Walkthrough synthesis failed — check Studio connection.', 6000);
      }
    } finally {
      walkFinishing = false;
      wFinishBtn.disabled = false;
      wFinishBtn.textContent = '■ Finish & AI Report';
    }
  }

  async function syncActiveJourney() {
    const r = await safeSendMessage({ type: 'JOURNEY_GET' });
    activeJourney = r?.ok ? (r.journey || null) : null;
    renderJourneyBar();
  }

  async function startJourneyMode() {
    resetModes();
    closePop();
    closePinCard();
    const r = await safeSendMessage({ type: 'JOURNEY_START' });
    if (r?.ok) {
      activeJourney = r.journey;
      renderJourneyBar();
      showToast('Journey started — persists across page navigations & waits! Click + Step, + Bug, or ⏸ Wait.');
    }
  }

  async function captureJourneyStep(role, { includeReplay = false } = {}) {
    resetModes();
    jDrawer.classList.remove('open');
    if (!activeJourney) await startJourneyMode();
    const effectiveRole = role === 'step' && !(activeJourney?.steps?.length) ? 'trigger' : role;
    pendingJourneyRole = effectiveRole;
    await beginCapture({ kind: 'journey', journeyRole: effectiveRole, includeReplay });
  }

  async function openFinishJourneyPopover() {
    await syncActiveJourney();
    if (!activeJourney || !activeJourney.steps.length) {
      showToast('Capture at least 1 step (+ Step / + Bug) before finishing.');
      return;
    }
    resetModes();
    pendingJourneyRole = 'finish';
    pendingKind = 'journey';
    pendingEl = null;
    pendingRegionRect = null;
    pendingSelectedText = null;
    pendingShotDataUrl = null;
    pendingVideoDataUrl = null;
    pendingReplayEvents = null;
    pendingTelemetry = await requestPageTelemetry();

    shadow.getElementById('pop-title').textContent = `Finish Multi-Step Journey (${activeJourney.steps.length} steps)`;
    targetEl.textContent = `Cross-page storyboard · ${Math.round((activeJourney.totalWaitMs || 0) / 1000)}s recorded wait`;
    popQuote.style.display = 'none';
    previewWrap.classList.remove('show');
    popVideo.style.display = 'none';
    jSummaryList.style.display = 'flex';
    jSummaryList.innerHTML = activeJourney.steps.map((s) => `
      <div class="j-step-row">
        <span class="j-role ${esc(s.role)}">${esc(s.role === 'blast_radius' ? 'Blast' : s.role)}</span>
        <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(s.note || s.pathname || s.url)}</span>
        <span style="font-size:10px;color:#6B7280;font-family:ui-monospace,monospace">${s.role === 'wait' ? `${Math.round((s.waitMs || 0) / 1000)}s` : esc(s.pathname || '')}</span>
      </div>
    `).join('');
    metaEl.textContent = 'Saves ONE unified Capture with every step screenshot, cross-page HAR, console errors & wait timeline.';
    noteEl.placeholder = 'Overall summary of the bug flow & blast radius…';
    noteEl.value = '';
    shadow.getElementById('pop-save').textContent = 'Save Journey';
    pop.classList.add('open');
    noteEl.focus();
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

  // Build crisp Copy-for-AI-Agent Markdown right in the browser!
  function buildLocalMarkdown(captureObj) {
    const c = captureObj;
    const failedNet = (c.networkLogs || []).filter((n) => !n.ok || n.status >= 400 || n.status === 0);
    const errCon = (c.consoleLogs || []).filter((l) => l.level === 'error' || l.level === 'unhandledrejection');
    const lines = [
      `## [${String(c.severity || 'p1').toUpperCase()}] ${c.id ? `${c.id} — ` : ''}${c.title || (c.note || '').split('\n')[0] || 'Visual Bug Capture'}`,
      `- **URL:** ${c.url || location.href}`,
      `- **Viewport:** ${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio || 1}x`,
      c.element?.reactComponent ? `- **React Component:** \`<${c.element.reactComponent}>\`${c.element.sourceFile ? ` (\`${c.element.sourceFile}${c.element.sourceLine ? `:${c.element.sourceLine}` : ''}\`)` : ''}` : null,
      c.element?.reactTree?.length ? `- **Component Tree:** ${c.element.reactTree.map((x) => `\`<${x}>\``).join(' → ')}` : null,
      c.element?.selector ? `- **CSS Selector:** \`${c.element.selector}\`` : null,
      c.regionRect ? `- **Area Selection:** x=${c.regionRect.x}, y=${c.regionRect.y}, ${c.regionRect.width}×${c.regionRect.height}px` : null,
      c.selectedText ? `- **Highlighted Text:** "${c.selectedText}"` : null,
      '',
      '### Issue Description',
      c.note || '(see target above)',
    ].filter((x) => x !== null);
    if (c.element?.computedStyles) {
      lines.push('', '### Computed Styles', '```json', JSON.stringify(c.element.computedStyles, null, 2), '```');
    }
    if (errCon.length) {
      lines.push('', `### Console Errors (${errCon.length})`, ...errCon.slice(-6).map((e) => `- [${e.level}] \`${String(e.message).slice(0, 240)}\``));
    }
    if (failedNet.length) {
      lines.push('', `### Failed API / GraphQL Calls (${failedNet.length})`, ...failedNet.slice(-6).map((n) => `- **${n.status || 'ERR'} ${n.method}** \`${n.url}\`${n.graphqlOperation ? ` (GraphQL: \`${n.graphqlOperation}\`)` : ''} — ${n.durationMs}ms${n.responseSnippet ? `\n  > ${n.responseSnippet.slice(0, 200)}` : ''}`));
    }
    if ((c.breadcrumbs || []).length) {
      lines.push('', '### Recent User Steps', ...c.breadcrumbs.slice(-8).map((b) => `- ${b.type}: \`${b.target}\`${b.text ? ` ("${b.text.slice(0, 70)}")` : ''}`));
    }
    return lines.join('\n');
  }

  async function copyText(text, okMsg = 'Copied Markdown for AI Agent!') {
    try {
      await navigator.clipboard.writeText(text);
      showToast(okMsg);
    } catch {
      showToast('Could not write to clipboard');
    }
  }

  // Interactive Multi-Pin Thread Card
  function closePinCard() {
    pinCard.classList.remove('open');
    hb.style.display = 'none';
  }

  async function openPinThreadCard(capSummary, anchorX, anchorY) {
    const left = Math.max(12, Math.min(window.innerWidth - 336, anchorX + 16));
    const top = Math.max(12, Math.min(window.innerHeight - 360, anchorY - 12));
    pinCard.style.left = `${left}px`;
    pinCard.style.top = `${top}px`;
    pinCard.innerHTML = `<div style="font-size:12px;color:#6B7280">Loading #${capSummary.seq}…</div>`;
    pinCard.classList.add('open');

    const fullRes = await safeSendMessage({ type: 'API_REQUEST', path: `/api/captures/${encodeURIComponent(capSummary.id)}` });
    const c = fullRes?.ok && fullRes.data?.capture ? fullRes.data.capture : capSummary;
    const comments = c.comments || [];

    pinCard.innerHTML = `
      <div class="pc-head">
        <div style="display:flex;align-items:center;gap:6px">
          <strong>#${c.seq}</strong>
          <span class="pc-tag">${esc(String(c.severity || 'p1').toUpperCase())}</span>
          <span class="pc-tag ${c.status === 'resolved' ? 'res' : ''}">${esc(c.status)}</span>
        </div>
        <button class="lbtn" id="pc-close" type="button" style="padding:2px 7px">×</button>
      </div>
      <div class="pop-sub">${esc(c.element?.reactComponent ? `<${c.element.reactComponent}> · ` : '')}${esc(c.element?.selector || c.selector || c.pathname)}</div>
      <div id="pc-note-view" style="font-size:12.5px;line-height:1.45;white-space:pre-wrap">${esc(c.note || c.title)}</div>
      ${c.resolution?.commitSha ? `<div style="font-size:11px;color:#0F6B48;background:#ECFDF5;padding:5px 7px;border-radius:6px">Fixed in <code>${esc(c.resolution.commitSha)}</code>${c.resolution.notes ? ` · ${esc(c.resolution.notes)}` : ''}</div>` : ''}
      <div class="pc-comments">
        ${comments.length ? comments.map((cm) => `<div class="pc-cmt"><strong>${esc(cm.author)}</strong><div>${esc(cm.text)}</div></div>`).join('') : '<div style="font-size:11.5px;color:#9CA3AF">No replies yet — add a comment or clarification below.</div>'}
      </div>
      <div style="display:flex;gap:5px">
        <input class="tinput" id="pc-reply-in" placeholder="Reply to thread…" style="padding:6px 8px;font-size:12px" />
        <button class="lbtn primary" id="pc-reply-send" type="button">Send</button>
      </div>
      <div style="display:flex;gap:5px;flex-wrap:wrap;border-top:1px solid rgba(17,24,39,0.08);padding-top:7px">
        <button class="lbtn" id="pc-resolve" type="button">${c.status === 'resolved' ? 'Reopen' : 'Resolve ✓'}</button>
        <button class="lbtn" id="pc-edit" type="button">Edit</button>
        <button class="lbtn" id="pc-copy-md" type="button">Copy MD</button>
        <button class="lbtn danger" id="pc-delete" type="button" style="margin-left:auto">Delete</button>
      </div>
    `;

    shadow.getElementById('pc-close').onclick = closePinCard;
    shadow.getElementById('pc-copy-md').onclick = () => copyText(buildLocalMarkdown(c));

    const sendReply = async () => {
      const inp = shadow.getElementById('pc-reply-in');
      const txt = inp.value.trim();
      if (!txt) return;
      const r = await safeSendMessage({ type: 'API_REQUEST', method: 'POST', path: `/api/captures/${encodeURIComponent(c.id)}/comments`, body: { author: 'owner', text: txt } });
      if (r?.ok) {
        openPinThreadCard(capSummary, anchorX, anchorY);
        syncCountAndPins();
      } else showToast(r?.error || 'Could not post reply');
    };
    shadow.getElementById('pc-reply-send').onclick = sendReply;
    shadow.getElementById('pc-reply-in').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); sendReply(); } };

    shadow.getElementById('pc-resolve').onclick = async () => {
      const nextStatus = c.status === 'resolved' ? 'open' : 'resolved';
      const r = await safeSendMessage({ type: 'API_REQUEST', method: 'PATCH', path: `/api/captures/${encodeURIComponent(c.id)}`, body: { status: nextStatus } });
      if (r?.ok) {
        showToast(`#${c.seq} → ${nextStatus}`);
        closePinCard();
        syncCountAndPins();
      }
    };

    shadow.getElementById('pc-edit').onclick = () => {
      const box = shadow.getElementById('pc-note-view');
      box.innerHTML = `<textarea id="pc-edit-ta" style="min-height:60px">${esc(c.note || c.title)}</textarea><div style="display:flex;gap:5px;margin-top:5px"><button class="lbtn primary" id="pc-edit-save" type="button">Save</button><button class="lbtn" id="pc-edit-cancel" type="button">Cancel</button></div>`;
      shadow.getElementById('pc-edit-cancel').onclick = () => openPinThreadCard(capSummary, anchorX, anchorY);
      shadow.getElementById('pc-edit-save').onclick = async () => {
        const newNote = shadow.getElementById('pc-edit-ta').value.trim();
        if (!newNote) return;
        const r = await safeSendMessage({ type: 'API_REQUEST', method: 'PATCH', path: `/api/captures/${encodeURIComponent(c.id)}`, body: { note: newNote } });
        if (r?.ok) { showToast(`Updated #${c.seq}`); openPinThreadCard(capSummary, anchorX, anchorY); syncCountAndPins(); }
      };
    };

    shadow.getElementById('pc-delete').onclick = async () => {
      const r = await safeSendMessage({ type: 'API_REQUEST', method: 'DELETE', path: `/api/captures/${encodeURIComponent(c.id)}` });
      if (r?.ok) { showToast(`Deleted #${c.seq}`); closePinCard(); syncCountAndPins(); }
    };
  }

  async function syncCountAndPins() {
    const res = await safeSendMessage({ type: 'API_REQUEST', path: '/api/captures?limit=50' });
    if (!res?.ok || !res.data?.counts) return;
    islandOpenCount = Number(res.data.counts.open || 0);
    openCnt.textContent = String(islandOpenCount);
    syncIslandUi();
    pinsLayer.innerHTML = '';
    if (!island.classList.contains('visible')) return;
    const onThisPath = (res.data.captures || []).filter((c) => c.pathname === location.pathname && c.elementRect && (c.status === 'open' || c.status === 'in_progress' || c.status === 'resolved')).slice(0, 16);
    activeCapturesOnPage = onThisPath;
    for (const c of onThisPath) {
      const p = document.createElement('div');
      p.className = `pin ${c.status === 'resolved' ? 'resolved' : ''}`;
      p.textContent = c.status === 'resolved' ? '✓' : String(c.seq);
      p.title = `#${c.seq} [${c.status}] ${c.title}${c.commentCount ? ` (${c.commentCount} comments)` : ''}`;
      p.style.left = `${c.elementRect.x}px`;
      p.style.top = `${c.elementRect.y}px`;
      p.onmouseenter = () => {
        if (mode !== 'idle') return;
        let r = c.elementRect;
        if (c.selector) {
          try { const el = document.querySelector(c.selector); if (el) r = el.getBoundingClientRect(); } catch {}
        }
        hb.style.display = 'block';
        hb.style.left = `${r.left ?? r.x}px`;
        hb.style.top = `${r.top ?? r.y}px`;
        hb.style.width = `${r.width}px`;
        hb.style.height = `${r.height}px`;
      };
      p.onmouseleave = () => { if (mode === 'idle') hb.style.display = 'none'; };
      p.onclick = (ev) => {
        ev.stopPropagation();
        openPinThreadCard(c, c.elementRect.x, c.elementRect.y);
      };
      pinsLayer.appendChild(p);
    }
  }

  function resetModes() {
    mode = 'idle';
    dragStart = null;
    dragRect = null;
    islandModeLabel = '';
    islandRecLabel = '';
    islandRecSub = '';
    btnPin.classList.remove('active');
    btnPin.textContent = 'Pin';
    btnArea.classList.remove('active');
    btnArea.textContent = '▭ Area';
    btnVideo.classList.remove('active');
    btnVideo.textContent = '● Video';
    hb.style.display = 'none';
    ht.style.display = 'none';
    marqueeEl.style.display = 'none';
    setCrosshairCursor(false);
    syncIslandUi();
  }

  function startPicking() {
    // Auto-detect highlighted text for Text-Quote Pin (Agentation parity!)
    const sel = window.getSelection?.();
    const selText = sel && !sel.isCollapsed ? sel.toString().trim() : '';
    if (selText && selText.length >= 2 && selText.length <= 600) {
      const range = sel.getRangeAt(0);
      const r = range.getBoundingClientRect();
      const anchorEl = range.commonAncestorContainer?.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer?.parentElement;
      resetModes();
      beginCapture({
        kind: 'text_pin',
        el: anchorEl,
        clickX: Math.round(r.left + r.width / 2),
        clickY: Math.round(r.top + r.height / 2),
        selectedText: selText,
        highlightRect: { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) },
      });
      return;
    }

    resetModes();
    pop.classList.remove('open');
    closePinCard();
    islandUserVisible = true;
    mode = 'pin';
    btnPin.classList.add('active');
    btnPin.textContent = 'Click El…';
    islandModeLabel = 'Click element · Esc';
    setCrosshairCursor(true);
    syncIslandUi();
    syncCountAndPins();
  }

  function startAreaSelect() {
    resetModes();
    pop.classList.remove('open');
    closePinCard();
    islandUserVisible = true;
    mode = 'area';
    btnArea.classList.add('active');
    btnArea.textContent = 'Dragging…';
    islandModeLabel = 'Drag area · Esc';
    setCrosshairCursor(true);
    syncIslandUi();
    syncCountAndPins();
  }

  async function startInstantReplay() {
    resetModes();
    pop.classList.remove('open');
    closePinCard();
    islandUserVisible = true;
    syncIslandUi();
    showToast('Capturing last 90s Instant Replay buffer…', 2000);
    await beginCapture({ kind: 'instant_replay', includeReplay: true });
  }

  let recUseOffscreen = false;
  let recUsingFallback = false;
  let activeVideoObjectUrl = null;
  let hoverLocked = false;
  let delayTimer = null;
  let lastMouseX = Math.round(window.innerWidth / 2);
  let lastMouseY = Math.round(window.innerHeight / 2);

  function dataUrlToBlob(dataUrl, fallbackMime = 'video/webm') {
    const m = String(dataUrl || '').match(/^data:([^;,]+)(?:;[^,]*)?;base64,(.+)$/i);
    if (!m) return null;
    const bin = atob(m[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: m[1] || fallbackMime });
  }

  function setHoverLock(on) {
    hoverLocked = typeof on === 'boolean' ? on : !hoverLocked;
    try { window.dispatchEvent(new CustomEvent('wrkl:hover-freeze', { detail: { on: hoverLocked } })); } catch {}
    if (hoverLocked && !frozen) toggleAnimationFreeze(true);
    else if (!hoverLocked && frozen) toggleAnimationFreeze(false);
    btnFreeze.classList.toggle('active', hoverLocked);
    btnFreeze.textContent = hoverLocked ? '🔓 Unlock' : '🔒 Hover';
    syncIslandUi();
    showToast(hoverLocked ? 'Hover & popovers locked — move mouse freely to click Pin / Area / Step (Alt+H to release)' : 'Hover lock released', 3200);
    if (hoverLocked && activeWalkthrough && !walkFinishing) {
      const hovered = document.elementFromPoint(lastMouseX, lastMouseY);
      setTimeout(() => captureWalkthroughKeyframe('hover', hovered && hovered !== host ? hovered : null, { x: lastMouseX, y: lastMouseY }), 120);
    }
  }

  function startDelayedCapture(targetMode = 'step') {
    if (delayTimer) { clearInterval(delayTimer); delayTimer = null; }
    let left = 3;
    islandUserVisible = true;
    islandModeLabel = `Hover target · ${left}s…`;
    delayTimer = setInterval(() => {
      left--;
      if (left > 0) {
        islandModeLabel = `Hover target · ${left}s…`;
        syncIslandUi();
        return;
      }
      clearInterval(delayTimer);
      delayTimer = null;
      islandModeLabel = '';
      syncIslandUi();
      snapUnderCursorNow(targetMode === 'journey_step');
    }, 1000);
    syncIslandUi();
  }

  function snapUnderCursorNow(asJourneyStep = false) {
    if (!hoverLocked) setHoverLock(true);
    const el = document.elementFromPoint(lastMouseX, lastMouseY);
    const target = el && el !== host ? el : null;
    if (asJourneyStep || activeJourney) {
      captureJourneyStep((activeJourney?.steps?.length || 0) === 0 ? 'trigger' : 'step');
      return;
    }
    resetModes();
    beginCapture({ kind: target ? 'element_pin' : 'flow_bug', el: target, clickX: lastMouseX, clickY: lastMouseY });
  }

  async function finishRecordedVideoPayload({ videoDataUrl, audioDataUrl = null, durationMs = 0 }) {
    if (recSpeech) { try { recSpeech.stop(); } catch {} recSpeech = null; }
    let segments = pendingTranscriptSegments.slice();
    if (audioDataUrl && recUseElevenLabs) {
      showToast('Transcribing audio with ElevenLabs Scribe…', 6000);
      try {
        const tr = await safeSendMessage({ type: 'TRANSCRIBE_AUDIO', audioDataUrl });
        if (tr?.ok && (tr.text || tr.segments?.length)) {
          segments = tr.segments?.length ? tr.segments : [{ tOffsetMs: 0, text: tr.text }];
          showToast('ElevenLabs transcript ready ✓');
        } else if (tr?.error) {
          showToast(tr.error, 4500);
        }
      } catch {}
    }
    const jRole = journeyPickRole;
    journeyPickRole = null;
    await beginCapture({
      kind: jRole ? 'journey' : 'video_clip',
      journeyRole: jRole || null,
      videoDataUrl,
      videoDurationMs: durationMs,
      sinceTs: recStartMs,
      transcriptSegments: segments,
    });
  }

  // Video + Mic Clip Recording (MV3 native chrome.tabCapture offscreen first — immune to Wayland/CSP black screens!)
  async function startVideoRecording() {
    if (mode === 'recording') { stopVideoRecording(); return; }
    resetModes();
    pop.classList.remove('open');
    closePinCard();
    islandUserVisible = true;
    syncIslandUi();

    try {
      const sttCfg = await safeSendMessage({ type: 'GET_STT_CONFIG' });
      recUseElevenLabs = Boolean(sttCfg?.ok && sttCfg.provider === 'elevenlabs' && sttCfg.hasApiKey);
      pendingTranscriptSegments = [];
      recStartMs = Date.now();
      recUseOffscreen = false;
      recUsingFallback = false;

      // 1. Preferred path: MV3 Offscreen Tab Capture (zero picker popup, zero black screen, bypasses Attio CSP!)
      const tabRec = await safeSendMessage({
        type: 'START_TAB_RECORDING',
        captureMic: true,
        wantSeparateAudio: recUseElevenLabs,
      });

      if (tabRec?.ok) {
        recUseOffscreen = true;
        const micActive = Boolean(tabRec.micActive);
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (micActive && !recUseElevenLabs && SR) {
          try {
            recSpeech = new SR();
            recSpeech.lang = 'en-US';
            recSpeech.continuous = true;
            recSpeech.interimResults = false;
            recSpeech.onresult = (ev) => {
              for (let i = ev.resultIndex; i < ev.results.length; i++) {
                if (ev.results[i].isFinal) {
                  pendingTranscriptSegments.push({ tOffsetMs: Date.now() - recStartMs, text: ev.results[i][0].transcript.trim() });
                }
              }
            };
            recSpeech.start();
          } catch {}
        }
        mode = 'recording';
        btnVideo.classList.add('active');
        btnVideo.textContent = '■ Stop';
        const updateTimer = () => {
          const sec = Math.floor((Date.now() - recStartMs) / 1000);
          const micLbl = micActive ? (recUseElevenLabs ? 'Mic ON · ElevenLabs' : 'Mic ON · Browser') : 'Video only';
          islandRecLabel = `REC 00:${String(sec).padStart(2, '0')}`;
          islandRecSub = `${micLbl} · max 01:00`;
          syncIslandUi();
          if (sec >= 60) stopVideoRecording();
        };
        updateTimer();
        recTimerInterval = setInterval(updateTimer, 500);
        return;
      }

      // 2. Fallback path: getDisplayMedia with reliable VP8 codec (+ Opus ONLY when mic track exists!)
      recUsingFallback = true;
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: 'browser' },
        audio: false,
        preferCurrentTab: true,
      });
      const tracks = [...displayStream.getVideoTracks()];
      recStreams = [displayStream];
      let micActive = false;
      let micTrackStream = null;
      try {
        micTrackStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        recStreams.push(micTrackStream);
        tracks.push(...micTrackStream.getAudioTracks());
        micActive = micTrackStream.getAudioTracks().length > 0;
      } catch {}

      const combined = new MediaStream(tracks);
      const candidates = micActive
        ? ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm']
        : ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm'];
      const mime = candidates.find((c) => MediaRecorder.isTypeSupported(c)) || '';
      recChunks = [];
      recAudioChunks = [];
      recAudioRecorder = null;
      mediaRecorder = mime ? new MediaRecorder(combined, { mimeType: mime, videoBitsPerSecond: 1600000 }) : new MediaRecorder(combined);
      mediaRecorder.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) recChunks.push(ev.data); };

      let audioBlobPromise = null;
      if (micActive && recUseElevenLabs && micTrackStream) {
        try {
          const aMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
          recAudioRecorder = new MediaRecorder(micTrackStream, { mimeType: aMime });
          recAudioRecorder.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) recAudioChunks.push(ev.data); };
          audioBlobPromise = new Promise((resolve) => {
            recAudioRecorder.onstop = () => resolve(new Blob(recAudioChunks, { type: aMime }));
          });
          recAudioRecorder.start(500);
        } catch { recAudioRecorder = null; audioBlobPromise = null; }
      }

      mediaRecorder.onstop = async () => {
        clearInterval(recTimerInterval);
        if (recAudioRecorder && recAudioRecorder.state !== 'inactive') { try { recAudioRecorder.stop(); } catch {} }
        const audioBlob = audioBlobPromise ? await audioBlobPromise.catch(() => null) : null;
        for (const s of recStreams) s.getTracks().forEach((t) => { try { t.stop(); } catch {} });
        recStreams = [];
        const durationMs = Date.now() - recStartMs;
        const blob = new Blob(recChunks, { type: 'video/webm' });
        recChunks = [];
        recAudioChunks = [];
        resetModes();
        if (!blob.size) { showToast('Empty video clip discarded.'); return; }
        const videoDataUrl = await blobToDataUrl(blob);
        const audioDataUrl = audioBlob && audioBlob.size > 200 ? await blobToDataUrl(audioBlob) : null;
        await finishRecordedVideoPayload({ videoDataUrl, audioDataUrl, durationMs });
      };

      displayStream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (mediaRecorder && mediaRecorder.state !== 'inactive') mediaRecorder.stop();
      });

      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (micActive && !recUseElevenLabs && SR) {
        try {
          recSpeech = new SR();
          recSpeech.lang = 'en-US';
          recSpeech.continuous = true;
          recSpeech.interimResults = false;
          recSpeech.onresult = (ev) => {
            for (let i = ev.resultIndex; i < ev.results.length; i++) {
              if (ev.results[i].isFinal) {
                pendingTranscriptSegments.push({ tOffsetMs: Date.now() - recStartMs, text: ev.results[i][0].transcript.trim() });
              }
            }
          };
          recSpeech.start();
        } catch {}
      }

      mode = 'recording';
      btnVideo.classList.add('active');
      btnVideo.textContent = '■ Stop';
      mediaRecorder.start(500);

      const updateTimer = () => {
        const sec = Math.floor((Date.now() - recStartMs) / 1000);
        const micLbl = micActive ? (recUseElevenLabs ? 'Mic ON · ElevenLabs' : 'Mic ON · Browser') : 'Video only';
        islandRecLabel = `REC 00:${String(sec).padStart(2, '0')}`;
        islandRecSub = `${micLbl} · max 01:00`;
        syncIslandUi();
        if (sec >= 60) stopVideoRecording();
      };
      updateTimer();
      recTimerInterval = setInterval(updateTimer, 500);
    } catch (err) {
      resetModes();
      showToast(err?.name === 'NotAllowedError' ? 'Screen recording cancelled.' : `Recording failed: ${err?.message || err}`);
    }
  }

  async function stopVideoRecording() {
    clearInterval(recTimerInterval);
    if (recUseOffscreen) {
      recUseOffscreen = false;
      resetModes();
      showToast('Finalizing tab video…', 2000);
      const res = await safeSendMessage({ type: 'STOP_TAB_RECORDING' });
      if (!res?.ok || !res.videoDataUrl) {
        showToast(res?.error || 'Could not finalize tab video.');
        return;
      }
      await finishRecordedVideoPayload({
        videoDataUrl: res.videoDataUrl,
        audioDataUrl: res.audioDataUrl || null,
        durationMs: res.durationMs || (Date.now() - recStartMs),
      });
      return;
    }
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      try { mediaRecorder.stop(); } catch {}
    } else {
      resetModes();
    }
  }

  async function beginCapture({
    kind = 'element_pin',
    journeyRole = null,
    el = null,
    clickX = null,
    clickY = null,
    regionRect = null,
    selectedText = null,
    highlightRect = null,
    includeReplay = false,
    videoDataUrl = null,
    videoDurationMs = 0,
    sinceTs = 0,
    transcriptSegments = [],
  } = {}) {
    pendingJourneyRole = journeyRole;
    jSummaryList.style.display = 'none';
    let elInfo = null;
    let rect = highlightRect || regionRect || null;
    if (el && el.nodeType === 1) {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const elRect = { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height), pageX: Math.round(r.x + window.scrollX), pageY: Math.round(r.y + window.scrollY) };
      if (!rect) rect = elRect;
      elInfo = {
        selector: buildSelector(el),
        tagName: el.tagName.toLowerCase(),
        id: el.id || '',
        className: typeof el.className === 'string' ? el.className.slice(0, 240) : '',
        textSnippet: (el.innerText || '').trim().slice(0, 220),
        outerHtmlSnippet: (el.outerHTML || '').slice(0, 1200),
        rect: elRect,
        computedStyles: { display: cs.display, position: cs.position, fontSize: cs.fontSize, color: cs.color, backgroundColor: cs.backgroundColor, zIndex: cs.zIndex, overflow: cs.overflow },
      };
    }

    let tel = { consoleLogs: [], networkLogs: [], wsLogs: [], breadcrumbs: [], env: null, storageSnapshot: null, reactInfo: null, replayEvents: null };
    let shot = null;
    try {
      [tel, shot] = await Promise.all([
        requestPageTelemetry({ x: clickX, y: clickY, includeReplay, sinceTs }),
        captureNativeScreenshot(rect),
      ]);
    } catch {}

    if (elInfo && tel?.reactInfo) Object.assign(elInfo, tel.reactInfo);
    pendingKind = kind;
    pendingEl = elInfo;
    pendingRegionRect = regionRect;
    pendingSelectedText = selectedText;
    pendingTelemetry = tel;
    pendingShotDataUrl = shot;
    pendingVideoDataUrl = videoDataUrl;
    pendingVideoDurationMs = videoDurationMs;
    pendingTranscriptSegments = transcriptSegments;
    pendingReplayEvents = includeReplay ? (tel?.replayEvents || []) : null;

    const titleMap = {
      element_pin: 'Pin Element Capture',
      area_pin: 'Area Selection Capture',
      text_pin: 'Text Quote Capture',
      instant_replay: '⏪ Instant Replay (Last 90s)',
      video_clip: `● Video + Mic Clip (${Math.max(1, Math.round(videoDurationMs / 1000))}s)`,
      flow_bug: 'Flow Bug Capture',
      journey: journeyRole === 'bug'
        ? `Journey Step #${(activeJourney?.steps?.length || 0) + 1} · Bug Moment (+ 90s Replay)`
        : (journeyRole === 'blast_radius'
          ? `Journey Step #${(activeJourney?.steps?.length || 0) + 1} · Blast Radius`
          : (journeyRole === 'video'
            ? `Journey Step #${(activeJourney?.steps?.length || 0) + 1} · Video Clip (${Math.max(1, Math.round(videoDurationMs / 1000))}s)`
            : (journeyRole === 'trigger' ? 'Journey Step #1 · Trigger' : `Journey Step #${(activeJourney?.steps?.length || 0) + 1}`))),
    };
    shadow.getElementById('pop-title').textContent = titleMap[kind] || 'Capture';
    shadow.getElementById('pop-save').textContent = journeyRole ? `Add Step #${(activeJourney?.steps?.length || 0) + 1}` : 'Drop Capture';
    targetEl.textContent = elInfo
      ? `${elInfo.reactComponent ? `<${elInfo.reactComponent}> · ` : ''}${elInfo.selector}${elInfo.sourceFile ? ` (${elInfo.sourceFile.split('/').slice(-2).join('/')})` : ''}`
      : (regionRect ? `Region ${regionRect.width}×${regionRect.height}px at (${regionRect.x}, ${regionRect.y})` : `${location.pathname}${location.hash}`);

    if (selectedText) {
      popQuote.textContent = `“${selectedText.slice(0, 220)}”`;
      popQuote.style.display = 'block';
    } else {
      popQuote.style.display = 'none';
    }

    if (shot) {
      popPreview.src = shot;
      previewWrap.classList.add('show');
    } else {
      previewWrap.classList.remove('show');
    }

    if (activeVideoObjectUrl) {
      try { URL.revokeObjectURL(activeVideoObjectUrl); } catch {}
      activeVideoObjectUrl = null;
    }
    if (videoDataUrl) {
      const vBlob = dataUrlToBlob(videoDataUrl, 'video/webm');
      if (vBlob) {
        activeVideoObjectUrl = URL.createObjectURL(vBlob);
        popVideo.src = activeVideoObjectUrl;
      } else {
        popVideo.src = videoDataUrl;
      }
      popVideo.style.display = 'block';
    } else {
      popVideo.removeAttribute('src');
      popVideo.style.display = 'none';
    }

    const errC = (tel?.consoleLogs || []).filter((c) => c.level === 'error' || c.level === 'unhandledrejection').length;
    const failN = (tel?.networkLogs || []).filter((n) => !n.ok || n.status >= 400).length;
    const wsC = (tel?.wsLogs || []).length;
    const repC = pendingReplayEvents ? pendingReplayEvents.length : 0;
    metaEl.textContent = [
      shot ? 'Retina PNG' : null,
      videoDataUrl ? `WebM ${Math.max(1, Math.round(videoDurationMs / 1000))}s` : null,
      repC ? `${repC} replay frames` : null,
      `${errC} console err`,
      `${failN} failed API`,
      wsC ? `${wsC} WS` : null,
      `${(tel?.breadcrumbs || []).length} steps`,
    ].filter(Boolean).join(' · ');

    const spokenText = transcriptSegments.map((s) => s.text).join(' ').trim();
    noteEl.value = spokenText || (selectedText ? `Copy issue on "${selectedText.slice(0, 90)}": ` : '');
    islandUserVisible = true;
    collapseIslandNow();
    syncIslandUi();
    pop.classList.add('open');
    noteEl.focus();
  }

  // ==================== SCREENSHOT ANNOTATION EDITOR (Arrows, Boxes, Freehand, Text, Blur) ====================
  const edBackdrop = shadow.getElementById('ed-backdrop');
  const edCanvas = shadow.getElementById('ed-canvas');
  const edCtx = edCanvas.getContext('2d');
  let edBaseImg = null;
  let edTool = 'arrow';
  let edColor = '#EF4444';
  let edOps = [];
  let edDraft = null;

  function drawArrow(ctx, x1, y1, x2, y2, color, lw) {
    const head = Math.max(14, lw * 4);
    const angle = Math.atan2(y2 - y1, x2 - x1);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - head * Math.cos(angle - Math.PI / 6), y2 - head * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(x2 - head * Math.cos(angle + Math.PI / 6), y2 - head * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function applyPixelBlur(ctx, x, y, w, h) {
    const rx = Math.max(0, Math.round(Math.min(x, x + w)));
    const ry = Math.max(0, Math.round(Math.min(y, y + h)));
    const rw = Math.min(edCanvas.width - rx, Math.round(Math.abs(w)));
    const rh = Math.min(edCanvas.height - ry, Math.round(Math.abs(h)));
    if (rw < 4 || rh < 4) return;
    const block = Math.max(10, Math.round(Math.min(edCanvas.width, edCanvas.height) / 90));
    const imgData = ctx.getImageData(rx, ry, rw, rh);
    const d = imgData.data;
    for (let py = 0; py < rh; py += block) {
      for (let px = 0; px < rw; px += block) {
        const idx = (py * rw + px) * 4;
        const r = d[idx], g = d[idx + 1], b = d[idx + 2], a = d[idx + 3];
        for (let by = 0; by < block && py + by < rh; by++) {
          for (let bx = 0; bx < block && px + bx < rw; bx++) {
            const bi = ((py + by) * rw + (px + bx)) * 4;
            d[bi] = r; d[bi + 1] = g; d[bi + 2] = b; d[bi + 3] = a;
          }
        }
      }
    }
    ctx.putImageData(imgData, rx, ry);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(rx, ry, rw, rh);
  }

  function redrawEditor() {
    if (!edBaseImg) return;
    edCtx.clearRect(0, 0, edCanvas.width, edCanvas.height);
    edCtx.drawImage(edBaseImg, 0, 0);
    const lw = Math.max(3, Math.round(edCanvas.width / 380));
    const allOps = edDraft ? [...edOps, edDraft] : edOps;
    for (const op of allOps) {
      if (op.type === 'blur') {
        applyPixelBlur(edCtx, op.x1, op.y1, op.x2 - op.x1, op.y2 - op.y1);
      } else if (op.type === 'rect') {
        edCtx.save();
        edCtx.strokeStyle = op.color;
        edCtx.lineWidth = lw;
        edCtx.strokeRect(op.x1, op.y1, op.x2 - op.x1, op.y2 - op.y1);
        edCtx.restore();
      } else if (op.type === 'arrow') {
        drawArrow(edCtx, op.x1, op.y1, op.x2, op.y2, op.color, lw);
      } else if (op.type === 'pen' && op.points.length > 1) {
        edCtx.save();
        edCtx.strokeStyle = op.color;
        edCtx.lineWidth = lw;
        edCtx.lineCap = 'round';
        edCtx.lineJoin = 'round';
        edCtx.beginPath();
        edCtx.moveTo(op.points[0].x, op.points[0].y);
        for (let i = 1; i < op.points.length; i++) edCtx.lineTo(op.points[i].x, op.points[i].y);
        edCtx.stroke();
        edCtx.restore();
      } else if (op.type === 'text' && op.text) {
        const fs = Math.max(18, Math.round(edCanvas.width / 62));
        edCtx.save();
        edCtx.font = `700 ${fs}px Inter, -apple-system, sans-serif`;
        const tw = edCtx.measureText(op.text).width;
        edCtx.fillStyle = op.color;
        edCtx.fillRect(op.x1 - 8, op.y1 - fs - 4, tw + 16, fs + 12);
        edCtx.fillStyle = '#FFFFFF';
        edCtx.fillText(op.text, op.x1, op.y1);
        edCtx.restore();
      }
    }
  }

  function openAnnotationEditor() {
    if (!pendingShotDataUrl) return;
    const img = new Image();
    img.onload = () => {
      edBaseImg = img;
      edCanvas.width = img.width;
      edCanvas.height = img.height;
      edOps = [];
      edDraft = null;
      redrawEditor();
      edBackdrop.classList.add('open');
    };
    img.src = pendingShotDataUrl;
  }

  function canvasCoords(ev) {
    const r = edCanvas.getBoundingClientRect();
    return {
      x: (ev.clientX - r.left) * (edCanvas.width / r.width),
      y: (ev.clientY - r.top) * (edCanvas.height / r.height),
    };
  }

  const edTextIn = shadow.getElementById('ed-text-in');
  edCanvas.addEventListener('mousedown', (ev) => {
    const pt = canvasCoords(ev);
    if (edTool === 'text') {
      const txt = (edTextIn.value || '').trim() || 'Fix this';
      edOps.push({ type: 'text', x1: pt.x, y1: pt.y, text: txt.slice(0, 80), color: edColor });
      redrawEditor();
      return;
    }
    edDraft = edTool === 'pen'
      ? { type: 'pen', points: [pt], color: edColor }
      : { type: edTool, x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y, color: edColor };
    redrawEditor();
  });
  edCanvas.addEventListener('mousemove', (ev) => {
    if (!edDraft) return;
    const pt = canvasCoords(ev);
    if (edDraft.type === 'pen') edDraft.points.push(pt);
    else { edDraft.x2 = pt.x; edDraft.y2 = pt.y; }
    redrawEditor();
  });
  const finishEdStroke = () => {
    if (!edDraft) return;
    edOps.push(edDraft);
    edDraft = null;
    redrawEditor();
  };
  edCanvas.addEventListener('mouseup', finishEdStroke);
  edCanvas.addEventListener('mouseleave', finishEdStroke);

  shadow.querySelectorAll('.ed-tool[data-tool]').forEach((b) => {
    b.onclick = () => {
      edTool = b.dataset.tool;
      shadow.querySelectorAll('.ed-tool[data-tool]').forEach((x) => x.classList.toggle('on', x === b));
      edTextIn.style.display = edTool === 'text' ? 'inline-block' : 'none';
      if (edTool === 'text') edTextIn.focus();
    };
  });
  shadow.querySelectorAll('.ed-color').forEach((b) => {
    b.onclick = () => {
      edColor = b.dataset.color;
      shadow.querySelectorAll('.ed-color').forEach((x) => x.classList.toggle('on', x === b));
    };
  });
  shadow.getElementById('ed-undo').onclick = () => { edOps.pop(); redrawEditor(); };
  shadow.getElementById('ed-clear').onclick = () => { edOps = []; redrawEditor(); };
  shadow.getElementById('ed-cancel').onclick = () => { edBackdrop.classList.remove('open'); };
  shadow.getElementById('ed-apply').onclick = () => {
    pendingShotDataUrl = edCanvas.toDataURL('image/png');
    popPreview.src = pendingShotDataUrl;
    edBackdrop.classList.remove('open');
    showToast('Annotations applied to Retina PNG ✓');
  };
  shadow.getElementById('btn-annotate').onclick = openAnnotationEditor;
  popPreview.onclick = openAnnotationEditor;

  // ==================== DOCK & POPOVER CONTROLS ====================
  shadow.getElementById('btn-walkthrough').onclick = () => startWalkthroughMode();
  wModeBug.onclick = async () => {
    const r = await safeSendMessage({ type: 'WALKTHROUGH_SET_MODE', mode: 'bug' });
    if (r?.ok) { activeWalkthrough = r.walkthrough; renderWalkthroughBar(); showToast('Switched to Bug Audit mode'); }
  };
  wModeRef.onclick = async () => {
    const r = await safeSendMessage({ type: 'WALKTHROUGH_SET_MODE', mode: 'reference' });
    if (r?.ok) { activeWalkthrough = r.walkthrough; renderWalkthroughBar(); showToast('Switched to Competitor Reference mode'); }
  };
  shadow.getElementById('w-snap').onclick = () => {
    const el = document.elementFromPoint(lastMouseX, lastMouseY);
    captureWalkthroughKeyframe('manual', el && el !== host ? el : null, { x: lastMouseX, y: lastMouseY });
  };
  shadow.getElementById('w-hover').onclick = () => setHoverLock();
  wFinishBtn.onclick = () => finishWalkthroughMode();
  shadow.getElementById('w-cancel').onclick = async () => {
    await safeSendMessage({ type: 'WALKTHROUGH_CANCEL' });
    activeWalkthrough = null;
    renderWalkthroughBar();
    showToast('Walkthrough cancelled');
  };

  btnPin.onclick = () => (mode === 'pin' ? resetModes() : startPicking());
  btnArea.onclick = () => (mode === 'area' ? resetModes() : startAreaSelect());
  shadow.getElementById('btn-journey').onclick = () => { collapseIslandNow(); startJourneyMode(); };
  shadow.getElementById('btn-replay').onclick = () => { collapseIslandNow(); startInstantReplay(); };
  btnVideo.onclick = () => { collapseIslandNow(); startVideoRecording(); };
  shadow.getElementById('btn-delay')?.addEventListener('click', () => { collapseIslandNow(); startDelayedCapture('pin'); });
  btnFreeze.onclick = () => { collapseIslandNow(); setHoverLock(); };
  recStopBtn.onclick = () => stopVideoRecording();
  islQuick.onclick = (ev) => {
    ev.stopPropagation();
    if (delayTimer) { clearInterval(delayTimer); delayTimer = null; islandModeLabel = ''; syncIslandUi(); return; }
    if (mode === 'recording') stopVideoRecording();
    else resetModes();
  };

  // Journey island handlers
  jbarLabel.onclick = (ev) => {
    ev.stopPropagation();
    jDrawer.classList.toggle('open');
    if (jDrawer.classList.contains('open')) renderJourneyPeekDrawer();
  };
  shadow.getElementById('j-add-pin').onclick = () => {
    jDrawer.classList.remove('open');
    journeyPickRole = (activeJourney?.steps?.length || 0) === 0 ? 'trigger' : 'step';
    startPicking();
    islandModeLabel = `Step #${(activeJourney?.steps?.length || 0) + 1} · Click element`;
    syncIslandUi();
  };
  shadow.getElementById('j-add-area').onclick = () => {
    jDrawer.classList.remove('open');
    journeyPickRole = (activeJourney?.steps?.length || 0) === 0 ? 'trigger' : 'step';
    startAreaSelect();
    islandModeLabel = `Step #${(activeJourney?.steps?.length || 0) + 1} · Drag area`;
    syncIslandUi();
  };
  shadow.getElementById('j-add-step').onclick = () => { collapseIslandNow(); captureJourneyStep('step'); };
  shadow.getElementById('j-delay-3s')?.addEventListener('click', () => { collapseIslandNow(); startDelayedCapture('journey_step'); });
  shadow.getElementById('j-add-video').onclick = () => {
    jDrawer.classList.remove('open');
    collapseIslandNow();
    journeyPickRole = 'video';
    startVideoRecording();
  };
  shadow.getElementById('j-add-bug').onclick = () => { collapseIslandNow(); captureJourneyStep('bug', { includeReplay: true }); };
  shadow.getElementById('j-add-blast').onclick = () => { collapseIslandNow(); captureJourneyStep('blast_radius'); };
  jPauseBtn.onclick = async () => {
    const tel = activeJourney?.paused ? await requestPageTelemetry() : null;
    const r = await safeSendMessage({
      type: 'JOURNEY_TOGGLE_PAUSE',
      url: location.href,
      pathname: location.pathname,
      consoleLogs: tel?.consoleLogs || [],
      networkLogs: tel?.networkLogs || [],
      wsLogs: tel?.wsLogs || [],
      breadcrumbs: tel?.breadcrumbs || [],
    });
    if (r?.ok) {
      activeJourney = r.journey;
      renderJourneyBar();
      showToast(activeJourney.paused ? 'Wait timer running — background API/console errors still logging!' : 'Resumed Journey — wait duration logged.');
    }
  };
  shadow.getElementById('j-finish').onclick = () => { collapseIslandNow(); openFinishJourneyPopover(); };
  shadow.getElementById('j-cancel').onclick = async () => {
    await safeSendMessage({ type: 'JOURNEY_CANCEL' });
    activeJourney = null;
    renderJourneyBar();
    closePop();
    showToast('Journey cancelled');
  };
  shadow.getElementById('btn-hide').onclick = () => {
    if (mode === 'recording') stopVideoRecording();
    resetModes();
    closePop();
    closePinCard();
    islandUserVisible = false;
    collapseIslandNow();
    syncIslandUi();
    pinsLayer.innerHTML = '';
  };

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

  const stopPopoverMic = () => {
    if (recognition) { try { recognition.stop(); } catch {} recognition = null; }
    if (micRecorder && micRecorder.state !== 'inactive') { try { micRecorder.stop(); } catch {} }
    if (micStream) { micStream.getTracks().forEach((t) => { try { t.stop(); } catch {} }); micStream = null; }
  };
  const closePop = () => { pop.classList.remove('open'); stopPopoverMic(); };
  shadow.getElementById('pop-close').onclick = closePop;
  shadow.getElementById('pop-cancel').onclick = closePop;

  shadow.getElementById('pop-copy-md').onclick = () => {
    const md = buildLocalMarkdown({
      severity: selectedSev,
      note: noteEl.value.trim(),
      url: location.href,
      element: pendingEl,
      regionRect: pendingRegionRect,
      selectedText: pendingSelectedText,
      consoleLogs: pendingTelemetry?.consoleLogs || [],
      networkLogs: pendingTelemetry?.networkLogs || [],
      breadcrumbs: pendingTelemetry?.breadcrumbs || [],
    });
    copyText(md);
  };

  const micBtn = shadow.getElementById('pop-mic');
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  micBtn.onclick = async () => {
    // Stop active recording (either native browser or ElevenLabs MediaRecorder)
    if (recognition) {
      try { recognition.stop(); } catch {}
      recognition = null;
      micBtn.classList.remove('rec');
      micBtn.textContent = 'Mic';
      return;
    }
    if (micRecorder && micRecorder.state !== 'inactive') {
      micRecorder.stop();
      return;
    }

    const sttCfg = await safeSendMessage({ type: 'GET_STT_CONFIG' });
    const useElevenLabs = Boolean(sttCfg?.ok && sttCfg.provider === 'elevenlabs' && sttCfg.hasApiKey);

    if (useElevenLabs) {
      try {
        micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const aMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
        micChunks = [];
        micRecorder = new MediaRecorder(micStream, { mimeType: aMime });
        micRecorder.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) micChunks.push(ev.data); };
        micRecorder.onstop = async () => {
          if (micStream) { micStream.getTracks().forEach((t) => { try { t.stop(); } catch {} }); micStream = null; }
          const blob = new Blob(micChunks, { type: aMime });
          micChunks = [];
          micRecorder = null;
          micBtn.classList.remove('rec');
          if (!blob.size) { micBtn.textContent = 'Mic'; return; }
          micBtn.disabled = true;
          micBtn.textContent = 'Transcribing…';
          try {
            const audioDataUrl = await blobToDataUrl(blob);
            const tr = await safeSendMessage({ type: 'TRANSCRIBE_AUDIO', audioDataUrl });
            if (tr?.ok && tr.text) {
              noteEl.value = `${noteEl.value}${noteEl.value && !noteEl.value.endsWith(' ') ? ' ' : ''}${tr.text.trim()}`;
              showToast('Transcribed via ElevenLabs Scribe ✓');
            } else {
              showToast(tr?.error || 'ElevenLabs transcription failed', 4500);
            }
          } catch (err) {
            showToast(err?.message || 'Transcription failed', 4000);
          } finally {
            micBtn.disabled = false;
            micBtn.textContent = 'Mic';
            noteEl.focus();
          }
        };
        micRecorder.start(250);
        micBtn.classList.add('rec');
        micBtn.textContent = '■ Stop (11Labs)';
      } catch (err) {
        showToast(err?.name === 'NotAllowedError' ? 'Mic permission denied.' : `Mic error: ${err?.message || err}`);
      }
      return;
    }

    // Default: Native Browser SpeechRecognition (free, instant)
    if (!SR) {
      showToast('Browser SpeechRecognition unavailable — add an ElevenLabs API key in the extension popup for mic STT.', 4500);
      return;
    }
    recognition = new SR();
    recognition.lang = 'en-US';
    recognition.continuous = true;
    recognition.interimResults = false;
    micBtn.classList.add('rec');
    micBtn.textContent = 'Stop Mic';
    recognition.onresult = (ev) => {
      let chunk = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) if (ev.results[i].isFinal) chunk += ev.results[i][0].transcript + ' ';
      if (chunk) noteEl.value = `${noteEl.value}${noteEl.value && !noteEl.value.endsWith(' ') ? ' ' : ''}${chunk.trim()}`;
    };
    recognition.onerror = (ev) => {
      showToast(`Mic error: ${ev.error || 'unavailable'}`);
    };
    recognition.onend = () => { recognition = null; micBtn.classList.remove('rec'); micBtn.textContent = 'Mic'; };
    recognition.start();
  };

  shadow.getElementById('pop-save').onclick = async () => {
    const note = noteEl.value.trim();
    if (!note) { noteEl.focus(); return; }
    const saveBtn = shadow.getElementById('pop-save');
    saveBtn.disabled = true;

    // Journey Mode: either adding a step OR finishing the unified Journey!
    if (pendingJourneyRole === 'finish') {
      saveBtn.textContent = 'Saving Journey…';
      const res = await safeSendMessage({
        type: 'JOURNEY_FINISH',
        title: note.split(/\r?\n/)[0].slice(0, 110),
        note,
        severity: selectedSev,
        url: location.href,
        pathname: location.pathname,
        viewport: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1 },
        userAgent: navigator.userAgent,
        env: pendingTelemetry?.env || null,
        storageSnapshot: pendingTelemetry?.storageSnapshot || null,
      });
      saveBtn.disabled = false;
      saveBtn.textContent = 'Drop Capture';
      if (res?.ok && res.data?.ok) {
        activeJourney = null;
        pendingJourneyRole = null;
        renderJourneyBar();
        closePop();
        showToast(`Saved Journey #${res.data.capture.seq} (${res.data.capture.id})`);
        syncCountAndPins();
      } else {
        showToast(res?.data?.error || res?.error || 'Failed to save journey');
      }
      return;
    }

    if (pendingJourneyRole) {
      saveBtn.textContent = pendingVideoDataUrl ? 'Uploading Step Video…' : 'Adding Step…';
      const compactShot = pendingVideoDataUrl ? null : await compressScreenshotForStep(pendingShotDataUrl);
      const res = await safeSendMessage({
        type: 'JOURNEY_ADD_STEP',
        step: {
          role: pendingJourneyRole,
          url: location.href,
          pathname: location.pathname,
          note,
          element: pendingEl,
          regionRect: pendingRegionRect,
          screenshotDataUrl: compactShot,
          videoDataUrl: pendingVideoDataUrl,
          videoDurationMs: pendingVideoDurationMs,
          transcriptSegments: pendingTranscriptSegments,
          replayEvents: pendingReplayEvents,
          consoleLogs: pendingTelemetry?.consoleLogs || [],
          networkLogs: pendingTelemetry?.networkLogs || [],
          wsLogs: pendingTelemetry?.wsLogs || [],
          breadcrumbs: pendingTelemetry?.breadcrumbs || [],
        },
      });
      saveBtn.disabled = false;
      saveBtn.textContent = 'Drop Capture';
      if (res?.ok) {
        activeJourney = res.journey;
        pendingJourneyRole = null;
        renderJourneyBar();
        closePop();
        showToast(`Added Step #${res.step.index} (${res.step.role}) — navigate, ● Video, or ⏸ Wait next!`);
      } else {
        showToast(res?.error || 'Could not add journey step');
      }
      return;
    }

    saveBtn.textContent = 'Uploading…';
    const res = await safeSendMessage({
      type: 'API_REQUEST',
      method: 'POST',
      path: '/api/captures',
      body: {
        note,
        severity: selectedSev,
        kind: pendingKind,
        url: location.href,
        pathname: location.pathname,
        viewport: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1 },
        userAgent: navigator.userAgent,
        env: pendingTelemetry?.env || null,
        storageSnapshot: pendingTelemetry?.storageSnapshot || null,
        element: pendingEl,
        regionRect: pendingRegionRect,
        selectedText: pendingSelectedText,
        consoleLogs: pendingTelemetry?.consoleLogs || [],
        networkLogs: pendingTelemetry?.networkLogs || [],
        wsLogs: pendingTelemetry?.wsLogs || [],
        breadcrumbs: pendingTelemetry?.breadcrumbs || [],
        screenshotDataUrl: pendingShotDataUrl,
        videoDataUrl: pendingVideoDataUrl,
        videoDurationMs: pendingVideoDurationMs,
        transcriptSegments: pendingTranscriptSegments,
        replayEvents: pendingReplayEvents,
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
    const next = forceShow != null ? forceShow : !island.classList.contains('visible');
    islandUserVisible = next;
    syncIslandUi();
    if (next) syncCountAndPins();
    else { resetModes(); closePop(); closePinCard(); collapseIslandNow(); pinsLayer.innerHTML = ''; }
  }

  // ==================== DOCUMENT INTERACTION LISTENERS ====================
  const onMouseDown = (e) => {
    if (!alive || mode !== 'area' || e.target === host) return;
    e.preventDefault();
    e.stopPropagation();
    dragStart = { x: e.clientX, y: e.clientY };
    dragRect = { x: e.clientX, y: e.clientY, width: 0, height: 0 };
    marqueeEl.style.display = 'block';
    marqueeEl.style.left = `${e.clientX}px`;
    marqueeEl.style.top = `${e.clientY}px`;
    marqueeEl.style.width = '0px';
    marqueeEl.style.height = '0px';
  };

  const onMouseMove = (e) => {
    if (!alive || e.target === host) return;
    lastMouseX = Math.round(e.clientX);
    lastMouseY = Math.round(e.clientY);
    if (mode === 'pin') {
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
    } else if (mode === 'area' && dragStart) {
      const x = Math.min(dragStart.x, e.clientX);
      const y = Math.min(dragStart.y, e.clientY);
      const w = Math.abs(e.clientX - dragStart.x);
      const h = Math.abs(e.clientY - dragStart.y);
      dragRect = { x: Math.round(x), y: Math.round(y), width: Math.round(w), height: Math.round(h), pageX: Math.round(x + window.scrollX), pageY: Math.round(y + window.scrollY) };
      marqueeEl.style.left = `${x}px`;
      marqueeEl.style.top = `${y}px`;
      marqueeEl.style.width = `${w}px`;
      marqueeEl.style.height = `${h}px`;
      marqueeDim.textContent = `${dragRect.width} × ${dragRect.height}px`;
    }
  };

  const onMouseUp = (e) => {
    if (!alive || mode !== 'area' || !dragStart) return;
    e.preventDefault();
    e.stopPropagation();
    const r = dragRect;
    resetModes();
    if (!r || r.width < 12 || r.height < 12) {
      showToast('Drag a larger box to capture an area.');
      return;
    }
    const centerEl = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    const jRole = journeyPickRole;
    journeyPickRole = null;
    beginCapture({
      kind: jRole ? 'journey' : 'area_pin',
      journeyRole: jRole || null,
      el: centerEl && centerEl !== host ? centerEl : null,
      clickX: Math.round(r.x + r.width / 2),
      clickY: Math.round(r.y + r.height / 2),
      regionRect: r,
    });
  };

  const onClick = (e) => {
    if (!alive || e.target === host) return;
    if (mode === 'idle' && activeWalkthrough && !walkFinishing) {
      // Passive zero-interruption auto-keyframe on user clicks while walking!
      const clickedTarget = extractLightTarget(e.target);
      const clickPt = { x: Math.round(e.clientX), y: Math.round(e.clientY) };
      setTimeout(() => {
        if (alive && activeWalkthrough && !walkFinishing) {
          captureWalkthroughKeyframe('click', clickedTarget, clickPt);
        }
      }, 240);
      return;
    }
    if (mode !== 'pin') return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.target;
    const x = e.clientX;
    const y = e.clientY;
    const jRole = journeyPickRole;
    journeyPickRole = null;
    resetModes();
    beginCapture({ kind: jRole ? 'journey' : 'element_pin', journeyRole: jRole || null, el: target, clickX: x, clickY: y });
  };

  const onKeyDown = (e) => {
    if (!alive) return;
    if (e.altKey && e.shiftKey && (e.code === 'KeyW' || String(e.key || '').toLowerCase() === 'w')) {
      e.preventDefault();
      if (activeWalkthrough) finishWalkthroughMode();
      else startWalkthroughMode();
    } else if (e.altKey && (e.code === 'KeyB' || String(e.key || '').toLowerCase() === 'b')) {
      e.preventDefault();
      startPicking();
    } else if (e.altKey && e.shiftKey && (e.code === 'KeyA' || String(e.key || '').toLowerCase() === 'a')) {
      e.preventDefault();
      startAreaSelect();
    } else if (e.altKey && (e.code === 'KeyH' || String(e.key || '').toLowerCase() === 'h')) {
      e.preventDefault();
      setHoverLock();
    } else if (e.altKey && e.shiftKey && (e.code === 'KeyS' || String(e.key || '').toLowerCase() === 's')) {
      e.preventDefault();
      snapUnderCursorNow(Boolean(activeJourney));
    } else if (e.altKey && e.shiftKey && (e.code === 'KeyP' || String(e.key || '').toLowerCase() === 'p')) {
      e.preventDefault();
      setHoverLock();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && edBackdrop.classList.contains('open')) {
      e.preventDefault();
      edOps.pop();
      redrawEditor();
    } else if (e.key === 'Escape') {
      if (edBackdrop.classList.contains('open')) { edBackdrop.classList.remove('open'); return; }
      if (pinCard.classList.contains('open')) { closePinCard(); return; }
      if (mode === 'recording') { stopVideoRecording(); return; }
      if (mode !== 'idle' || pop.classList.contains('open')) {
        resetModes();
        closePop();
      }
    }
  };

  const onTeardown = (ev) => {
    if (ev?.detail?.next === INSTANCE_ID) return;
    alive = false;
    if (frozen) toggleAnimationFreeze(false);
    resetModes();
    closePop();
    closePinCard();
    document.removeEventListener('mousedown', onMouseDown, true);
    document.removeEventListener('mousemove', onMouseMove, true);
    document.removeEventListener('mouseup', onMouseUp, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('wrkl-ext-teardown', onTeardown);
    host.remove();
  };

  document.addEventListener('mousedown', onMouseDown, true);
  document.addEventListener('mousemove', onMouseMove, true);
  document.addEventListener('mouseup', onMouseUp, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('wrkl-ext-teardown', onTeardown);

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!alive) return;
    if (msg.type === 'PING') sendResponse({ ok: true, instance: INSTANCE_ID });
    else if (msg.type === 'TOGGLE_OVERLAY') { toggleOverlay(msg.show ?? null); sendResponse({ ok: true, visible: island.classList.contains('visible') }); }
    else if (msg.type === 'START_PIN') { startPicking(); sendResponse({ ok: true, mode }); }
    else if (msg.type === 'START_AREA') { startAreaSelect(); sendResponse({ ok: true, mode }); }
    else if (msg.type === 'START_REPLAY') { startInstantReplay(); sendResponse({ ok: true }); }
    else if (msg.type === 'START_VIDEO') { startVideoRecording(); sendResponse({ ok: true }); }
    else if (msg.type === 'START_JOURNEY') { startJourneyMode(); sendResponse({ ok: true }); }
    else if (msg.type === 'START_WALKTHROUGH') { startWalkthroughMode(); sendResponse({ ok: true }); }
    else if (msg.type === 'TOGGLE_FREEZE') { toggleAnimationFreeze(); sendResponse({ ok: true, frozen }); }
    else if (msg.type === 'START_FLOW') { resetModes(); toggleOverlay(true); beginCapture({ kind: 'flow_bug' }); sendResponse({ ok: true }); }
  });

  // Make floating bars & popover freely draggable anywhere on screen, with persistent position across reloads
  function makeDraggable(el, handleEl, storageKey) {
    if (!el || !handleEl) return;
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let origLeft = 0;
    let origTop = 0;

    function clampAndApply(left, top) {
      const rect = el.getBoundingClientRect();
      const w = rect.width || 240;
      const h = rect.height || 40;
      const clampedL = Math.max(8, Math.min(window.innerWidth - Math.min(w, window.innerWidth - 16) - 8, left));
      const clampedT = Math.max(8, Math.min(window.innerHeight - Math.min(h, window.innerHeight - 16) - 8, top));
      el.style.left = `${Math.round(clampedL)}px`;
      el.style.top = `${Math.round(clampedT)}px`;
      el.style.right = 'auto';
      el.style.bottom = 'auto';
      el.style.transform = 'none';
      return { left: Math.round(clampedL), top: Math.round(clampedT) };
    }

    function resetPos() {
      el.style.left = '';
      el.style.top = '';
      el.style.right = '';
      el.style.bottom = '';
      el.style.transform = '';
      try { chrome?.storage?.local?.remove?.([storageKey]); } catch {}
    }

    // Restore saved position (clamped to current viewport)
    try {
      chrome?.storage?.local?.get?.([storageKey], (res) => {
        const pos = res?.[storageKey];
        if (pos && typeof pos.left === 'number' && typeof pos.top === 'number') {
          clampAndApply(pos.left, pos.top);
        }
      });
    } catch {}

    const startDrag = (ev) => {
      if (ev.button !== 0) return;
      if (ev.target && ev.target.closest && ev.target.closest('button, input, textarea, select, a')) return;
      ev.preventDefault();
      ev.stopPropagation();
      const r = el.getBoundingClientRect();
      dragging = true;
      startX = ev.clientX;
      startY = ev.clientY;
      origLeft = r.left;
      origTop = r.top;
      el.classList.add('dragging');
      try { handleEl.setPointerCapture(ev.pointerId); } catch {}
    };

    const moveDrag = (ev) => {
      if (!dragging) return;
      ev.preventDefault();
      ev.stopPropagation();
      clampAndApply(origLeft + (ev.clientX - startX), origTop + (ev.clientY - startY));
    };

    const endDrag = (ev) => {
      if (!dragging) return;
      ev.preventDefault();
      ev.stopPropagation();
      dragging = false;
      el.classList.remove('dragging');
      try { handleEl.releasePointerCapture(ev.pointerId); } catch {}
      const pos = clampAndApply(origLeft + (ev.clientX - startX), origTop + (ev.clientY - startY));
      try { chrome?.storage?.local?.set?.({ [storageKey]: pos }); } catch {}
    };

    handleEl.addEventListener('pointerdown', startDrag);
    handleEl.addEventListener('pointermove', moveDrag);
    handleEl.addEventListener('pointerup', endDrag);
    handleEl.addEventListener('pointercancel', endDrag);
    handleEl.addEventListener('dblclick', (ev) => {
      if (ev.target && ev.target.closest && ev.target.closest('button')) return;
      ev.stopPropagation();
      resetPos();
      showToast('Bar position reset');
    });

    window.addEventListener('resize', () => {
      if (el.style.left && el.style.top) {
        clampAndApply(parseFloat(el.style.left) || 8, parseFloat(el.style.top) || 8);
      }
    });
  }

  // Apple-style 1:1 Pointer Drag + Velocity-Projected Magnetic Edge Snap for Dynamic Island
  // Anchors to right/left & bottom/top so hover-expansion ALWAYS grows inward and never clips!
  function setupIslandDrag(el, storageKey) {
    if (!el) return;
    const MARGIN = 16;
    let dragging = false;
    let moved = false;
    let startX = 0;
    let startY = 0;
    let origLeft = 0;
    let origTop = 0;
    let samples = [];

    function applyAnchor(anchor) {
      el.style.left = anchor.anchorX === 'left' ? `${Math.round(anchor.offsetX)}px` : 'auto';
      el.style.right = anchor.anchorX === 'right' ? `${Math.round(anchor.offsetX)}px` : 'auto';
      el.style.top = anchor.anchorY === 'top' ? `${Math.round(anchor.offsetY)}px` : 'auto';
      el.style.bottom = anchor.anchorY === 'bottom' ? `${Math.round(anchor.offsetY)}px` : 'auto';
      el.style.transform = 'none';
    }

    function clampRaw(left, top) {
      const r = el.getBoundingClientRect();
      const w = r.width || 72;
      const h = r.height || 36;
      const cl = Math.max(MARGIN, Math.min(window.innerWidth - w - MARGIN, left));
      const ct = Math.max(MARGIN, Math.min(window.innerHeight - h - MARGIN, top));
      el.style.left = `${Math.round(cl)}px`;
      el.style.top = `${Math.round(ct)}px`;
      el.style.right = 'auto';
      el.style.bottom = 'auto';
      return { left: cl, top: ct, w, h };
    }

    // Apple Designing Fluid Interfaces exponential deceleration projection
    function projectVel(velPxPerSec, decel = 0.992) {
      return (velPxPerSec / 1000) * decel / (1 - decel);
    }

    function snapToEdge(left, top, vx, vy) {
      const r = el.getBoundingClientRect();
      const w = r.width || 72;
      const h = r.height || 36;
      const projX = left + projectVel(vx);
      const projY = top + projectVel(vy);
      const centerX = projX + w / 2;
      const centerY = projY + h / 2;

      const anchorX = centerX < window.innerWidth / 2 ? 'left' : 'right';
      const anchorY = centerY < window.innerHeight / 2 ? 'top' : 'bottom';
      const clampedTop = Math.max(MARGIN, Math.min(window.innerHeight - h - MARGIN, projY));
      const offsetY = anchorY === 'top'
        ? Math.max(MARGIN, Math.min(window.innerHeight - h - MARGIN, clampedTop))
        : Math.max(MARGIN, Math.min(window.innerHeight - h - MARGIN, window.innerHeight - (clampedTop + h)));

      const offsetX = MARGIN;
      const finalOffsetY = offsetY < 56 ? MARGIN : offsetY;
      const anchor = { anchorX, anchorY, offsetX, offsetY: Math.round(finalOffsetY) };

      const targetLeft = anchorX === 'left' ? offsetX : (window.innerWidth - w - offsetX);
      const targetTop = anchorY === 'top' ? finalOffsetY : (window.innerHeight - h - finalOffsetY);
      el.classList.add('gliding');
      el.style.left = `${Math.round(targetLeft)}px`;
      el.style.top = `${Math.round(targetTop)}px`;
      el.style.right = 'auto';
      el.style.bottom = 'auto';
      setTimeout(() => {
        el.classList.remove('gliding');
        applyAnchor(anchor);
      }, 245);
      try { chrome?.storage?.local?.set?.({ [storageKey]: anchor }); } catch {}
    }

    function resetPos() {
      const def = { anchorX: 'right', anchorY: 'bottom', offsetX: MARGIN, offsetY: MARGIN };
      applyAnchor(def);
      try { chrome?.storage?.local?.remove?.([storageKey]); } catch {}
    }

    try {
      chrome?.storage?.local?.get?.([storageKey], (res) => {
        const a = res?.[storageKey];
        if (a && (a.anchorX === 'left' || a.anchorX === 'right') && (a.anchorY === 'top' || a.anchorY === 'bottom')) {
          applyAnchor({
            anchorX: a.anchorX,
            anchorY: a.anchorY,
            offsetX: Math.max(MARGIN, Math.min(window.innerWidth - 96, Number(a.offsetX || MARGIN))),
            offsetY: Math.max(MARGIN, Math.min(window.innerHeight - 64, Number(a.offsetY || MARGIN))),
          });
        }
      });
    } catch {}

    let grabOffsetX = 24;
    let grabOffsetY = 18;

    const onWinMove = (ev) => {
      if (!dragging) return;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!moved && Math.hypot(dx, dy) < 6) return;
      if (!moved) {
        moved = true;
        el.classList.add('dragging');
        collapseIslandNow();
        const cr = el.getBoundingClientRect();
        grabOffsetX = Math.max(8, Math.min((cr.width || 72) - 8, ev.clientX - cr.left));
        grabOffsetY = Math.max(8, Math.min((cr.height || 36) - 8, ev.clientY - cr.top));
      }
      ev.preventDefault();
      clampRaw(ev.clientX - grabOffsetX, ev.clientY - grabOffsetY);
      const now = performance.now();
      samples.push({ x: ev.clientX, y: ev.clientY, t: now });
      if (samples.length > 6) samples.shift();
    };

    const endDrag = (ev) => {
      if (!dragging) return;
      dragging = false;
      window.removeEventListener('pointermove', onWinMove, true);
      window.removeEventListener('pointerup', endDrag, true);
      window.removeEventListener('pointercancel', endDrag, true);
      if (!moved) {
        if (el.classList.contains('expanded')) collapseIslandNow();
        else expandIslandNow();
        return;
      }
      el.classList.remove('dragging');
      let vx = 0;
      let vy = 0;
      if (samples.length >= 2) {
        const first = samples[0];
        const last = samples[samples.length - 1];
        const dt = Math.max(16, last.t - first.t) / 1000;
        vx = Math.max(-1800, Math.min(1800, (last.x - first.x) / dt));
        vy = Math.max(-1800, Math.min(1800, (last.y - first.y) / dt));
      }
      const pos = clampRaw(ev.clientX - grabOffsetX, ev.clientY - grabOffsetY);
      snapToEdge(pos.left, pos.top, vx, vy);
    };

    el.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      if (ev.target && ev.target.closest && ev.target.closest('button, input, textarea, select, a')) return;
      const r = el.getBoundingClientRect();
      dragging = true;
      moved = false;
      startX = ev.clientX;
      startY = ev.clientY;
      origLeft = r.left;
      origTop = r.top;
      samples = [{ x: ev.clientX, y: ev.clientY, t: performance.now() }];
      window.addEventListener('pointermove', onWinMove, true);
      window.addEventListener('pointerup', endDrag, true);
      window.addEventListener('pointercancel', endDrag, true);
    });
    el.addEventListener('dblclick', (ev) => {
      if (ev.target && ev.target.closest && ev.target.closest('button')) return;
      ev.stopPropagation();
      resetPos();
      showToast('Island snapped back to corner');
    });
  }

  setupIslandDrag(island, 'wrklIslandPos');
  makeDraggable(pop, shadow.querySelector('.pop-head'), 'wrklBarPos_pop');

  // Restore any active multi-page Journey or AI Walkthrough live pill immediately on page load!
  syncActiveJourney();
  syncActiveWalkthrough();
  syncIslandUi();
})();
