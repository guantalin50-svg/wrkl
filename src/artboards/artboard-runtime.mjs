/**
 * wrkl Artboards Runtime (v1) — Standalone, Zero-Coupling Interactive React + Tailwind + Lucide Multi-Screen Canvas.
 *
 * Designed for dual use:
 *  1. Inside wrkl & Workloom Studio (Claude Artifacts / v0-grade multi-screen UI prototypes built directly by AI agents)
 *  2. Embeddable inside Workloom CRM Builders (Help Center, Frontdesk Widget, Form Builder, Newsletter Designer, Landing Pages)
 *
 * Zero Studio dependencies. Pure ES module that compiles any ArtboardDocument JSON into:
 *  - Isolated live React 18 + Tailwind CSS + full Lucide Icons (1,500+ icons) screen frames (with offline fallback)
 *  - Multi-screen Board View (side-by-side states) + Focused Interactive View + Live JSX Hot-Editor + postMessage bridge
 */

export const ARTBOARD_DOMAINS = [
  'ui_design',
  'help_center',
  'frontdesk',
  'form',
  'newsletter',
  'landing_page',
];

export const VIEWPORT_PRESETS = {
  desktop: { label: 'Desktop', width: 1280, height: 800 },
  tablet: { label: 'Tablet', width: 820, height: 860 },
  mobile: { label: 'Mobile', width: 390, height: 780 },
  email: { label: 'Email (600px)', width: 600, height: 780 },
  widget: { label: 'Widget (400px)', width: 400, height: 640 },
};

const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function safeScriptJson(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

export function normalizeArtboardDocument(input = {}) {
  const theme = {
    mode: input.theme?.mode === 'dark' ? 'dark' : 'light',
    accent: String(input.theme?.accent || '#4450BE'),
    ground: String(input.theme?.ground || '#F5F5F7'),
    surface: String(input.theme?.surface || '#FFFFFF'),
    ink: String(input.theme?.ink || '#16181F'),
    font: String(input.theme?.font || "Archivo, Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"),
    mono: String(input.theme?.mono || "'IBM Plex Mono', ui-monospace, monospace"),
    radius: String(input.theme?.radius || '10px'),
  };
  const domain = ARTBOARD_DOMAINS.includes(input.domain) ? input.domain : 'ui_design';
  const rawScreens = Array.isArray(input.screens) ? input.screens : [];
  const screens = rawScreens.slice(0, 12).map((s, idx) => ({
    id: String(s.id || `screen-${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, ''),
    title: String(s.title || `Screen ${idx + 1}`),
    viewport: VIEWPORT_PRESETS[s.viewport] ? s.viewport : (domain === 'newsletter' ? 'email' : (domain === 'frontdesk' ? 'widget' : 'desktop')),
    stateTag: String(s.stateTag || 'default'),
    format: s.format === 'html' ? 'html' : 'react',
    code: String(s.code || ''),
  }));

  return {
    version: 1,
    title: String(input.title || 'Interactive Artboard'),
    summary: String(input.summary || ''),
    domain,
    theme,
    externalLink: input.externalLink ? String(input.externalLink) : null,
    externalLabel: input.externalLabel ? String(input.externalLabel) : null,
    screens,
  };
}

/**
 * Generates an isolated, live-compiling HTML document for a SINGLE Artboard screen.
 * Supports:
 *  - format === 'react': real React 18 + Tailwind CSS + full Lucide Icons (1,500+ via Icons Proxy) + Babel JSX/TSX
 *  - format === 'html': standalone HTML/CSS rendered cleanly with theme tokens
 *  - Live postMessage hooks: 'wrkl-artboard:set-theme', 'wrkl-artboard:update-tokens', 'wrkl-artboard:update-code'
 */
export function renderScreenFrameHtml(screen, theme = {}, { vendorBaseUrl = null } = {}) {
  const t = {
    mode: theme.mode === 'dark' ? 'dark' : 'light',
    accent: theme.accent || '#4450BE',
    ground: theme.ground || '#F5F5F7',
    surface: theme.surface || '#FFFFFF',
    ink: theme.ink || '#16181F',
    font: theme.font || "Archivo, Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    mono: theme.mono || "'IBM Plex Mono', ui-monospace, monospace",
    radius: theme.radius || '10px',
  };
  const vBase = vendorBaseUrl ? String(vendorBaseUrl).replace(/\/+$/, '') : null;
  const srcReact = vBase ? `${vBase}/react.min.js` : 'https://unpkg.com/react@18/umd/react.production.min.js';
  const srcReactDom = vBase ? `${vBase}/react-dom.min.js` : 'https://unpkg.com/react-dom@18/umd/react-dom.production.min.js';
  const srcBabel = vBase ? `${vBase}/babel.min.js` : 'https://unpkg.com/@babel/standalone/babel.min.js';
  const srcLucide = vBase ? `${vBase}/lucide.min.js` : 'https://unpkg.com/lucide@latest/dist/umd/lucide.min.js';

  if (screen.format === 'html') {
    const raw = String(screen.code || '');
    if (/<html[\s>]/i.test(raw)) return raw;
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<style>:root{--wl-accent:${esc(t.accent)};--wl-ground:${esc(t.ground)};--wl-surface:${esc(t.surface)};--wl-ink:${esc(t.ink)};--wl-radius:${esc(t.radius)};}*{box-sizing:border-box}body{margin:0;font-family:${esc(t.font)};background:var(--wl-ground);color:var(--wl-ink);}</style>
</head><body>${raw}</body></html>`;
  }

  const initialPayload = safeScriptJson({ code: screen.code || '', theme: t, screenId: screen.id || 'screen-1' });

  return `<!doctype html>
<html lang="en" class="${t.mode === 'dark' ? 'dark' : ''}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${esc(screen.title || 'Screen')}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap" />
  <script src="https://cdn.tailwindcss.com"></script>
  <script>
    if (window.tailwind) {
      tailwind.config = {
        darkMode: 'class',
        theme: {
          extend: {
            colors: {
              accent: 'var(--wl-accent)',
              ground: 'var(--wl-ground)',
              surface: 'var(--wl-surface)',
              ink: 'var(--wl-ink)',
            },
            fontFamily: {
              sans: ['Archivo', 'Inter', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
              mono: ['IBM Plex Mono', 'ui-monospace', 'monospace'],
            },
            borderRadius: { brand: 'var(--wl-radius)' },
          },
        },
      };
    }
  </script>
  <script crossorigin src="${esc(srcReact)}"></script>
  <script crossorigin src="${esc(srcReactDom)}"></script>
  <script crossorigin src="${esc(srcBabel)}"></script>
  <script crossorigin src="${esc(srcLucide)}"></script>
  <style>
    :root {
      --wl-accent: ${esc(t.accent)};
      --wl-ground: ${esc(t.ground)};
      --wl-surface: ${esc(t.surface)};
      --wl-ink: ${esc(t.ink)};
      --wl-font: ${esc(t.font)};
      --wl-mono: ${esc(t.mono)};
      --wl-radius: ${esc(t.radius)};
    }
    html.dark {
      --wl-ground: #0E1016;
      --wl-surface: #161922;
      --wl-ink: #F3F4F6;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: ${esc(t.font)};
      background: var(--wl-ground);
      color: var(--wl-ink);
      -webkit-font-smoothing: antialiased;
      min-height: 100vh;
    }
    #wrkl-err {
      display: none;
      margin: 20px;
      padding: 16px 18px;
      border-radius: 10px;
      border: 1px solid #FCA5A5;
      background: #FEF2F2;
      color: #991B1B;
      font-family: ui-monospace, monospace;
      font-size: 12.5px;
      white-space: pre-wrap;
    }
  </style>
</head>
<body>
  <div id="root"></div>
  <pre id="wrkl-err"></pre>
  <script>
    (function () {
      const INIT = ${initialPayload};
      const errEl = document.getElementById('wrkl-err');
      const rootEl = document.getElementById('root');
      let reactRoot = null;

      function showErr(err) {
        errEl.style.display = 'block';
        errEl.textContent = 'Artboard Render Error:\\n' + (err && err.stack ? err.stack : String(err));
      }
      function clearErr() {
        errEl.style.display = 'none';
        errEl.textContent = '';
      }

      // Build universal React component Proxy over the full Lucide icon library (~1,500+ icons!)
      function makeLucideProxy() {
        const R = window.React;
        const lucideIcons = (window.lucide && window.lucide.icons) || {};
        const cache = new Map();

        function findIconNodes(propName) {
          if (lucideIcons[propName]) return lucideIcons[propName];
          const clean = String(propName || '').replace(/Icon$/, '');
          if (lucideIcons[clean]) return lucideIcons[clean];
          // Try kebab -> Pascal or lowercase fuzzy match
          const lower = clean.toLowerCase();
          for (const k of Object.keys(lucideIcons)) {
            if (k.toLowerCase() === lower) return lucideIcons[k];
          }
          return null;
        }

        function createIconComp(name) {
          if (cache.has(name)) return cache.get(name);
          const Comp = function LucideIcon(props) {
            const { size = 18, color = 'currentColor', strokeWidth = 1.85, className = '', style = {}, ...rest } = props || {};
            const def = findIconNodes(name);
            const children = Array.isArray(def)
              ? def.map((node, i) => {
                  if (Array.isArray(node) && typeof node[0] === 'string') {
                    return R.createElement(node[0], { ...(node[1] || {}), key: i });
                  }
                  return null;
                }).filter(Boolean)
              : [
                  R.createElement('rect', { key: 'a', x: 3, y: 3, width: 18, height: 18, rx: 4 }),
                  R.createElement('circle', { key: 'b', cx: 12, cy: 12, r: 3 }),
                ];
            return R.createElement('svg', {
              xmlns: 'http://www.w3.org/2000/svg',
              width: size,
              height: size,
              viewBox: '0 0 24 24',
              fill: 'none',
              stroke: color,
              strokeWidth,
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
              className: 'lucide ' + className,
              style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0, ...style },
              'aria-hidden': 'true',
              ...rest,
            }, children);
          };
          Comp.displayName = name;
          cache.set(name, Comp);
          return Comp;
        }

        return new Proxy({}, {
          get(_target, prop) {
            if (typeof prop !== 'string' || prop === '__esModule' || prop === 'default') return undefined;
            return createIconComp(prop);
          },
        });
      }

      // Extract named Lucide imports & rewrite ES module syntax cleanly for in-browser execution
      function prepareUserSource(rawCode) {
        let src = String(rawCode || '').trim();

        // Capture: import { Home, Search as SearchIcon } from 'lucide-react'
        src = src.replace(/import\\s+\\{([^}]+)\\}\\s+from\\s+['"]lucide-react['"];?/g, (_m, list) => {
          const decls = [];
          for (const part of list.split(',')) {
            const p = part.trim();
            if (!p) continue;
            const asM = p.match(/^([A-Za-z0-9_]+)\\s+as\\s+([A-Za-z0-9_]+)$/);
            if (asM) {
              decls.push('const ' + asM[2] + ' = __Icons[' + JSON.stringify(asM[1]) + '];');
            } else {
              decls.push('const ' + p + ' = __Icons[' + JSON.stringify(p) + '];');
            }
          }
          return decls.join('\\n');
        });

        // Strip other standard ES imports (React, hooks, etc. are already injected in scope)
        src = src.replace(/^\\s*import\\s+[\\s\\S]*?from\\s+['"][^'"]+['"];?\\s*$/gm, '');
        src = src.replace(/^\\s*import\\s+['"][^'"]+['"];?\\s*$/gm, '');

        // Rewrite export default function Name(...) or export default (...)
        let hasExportDefault = false;
        if (/export\\s+default\\s+function\\s+([A-Za-z0-9_]+)/.test(src)) {
          hasExportDefault = true;
          const m = src.match(/export\\s+default\\s+function\\s+([A-Za-z0-9_]+)/);
          src = src.replace(/export\\s+default\\s+function\\s+([A-Za-z0-9_]+)/, 'function $1');
          if (m) src += '\\nconst __DefaultExport = ' + m[1] + ';';
        } else if (/export\\s+default\\s+/.test(src)) {
          hasExportDefault = true;
          src = src.replace(/export\\s+default\\s+/, 'const __DefaultExport = ');
        }
        src = src.replace(/export\\s+(const|let|var|function|class)\\s+/g, '$1 ');

        if (!hasExportDefault) {
          src += '\\nconst __DefaultExport = typeof Screen !== "undefined" ? Screen : (typeof App !== "undefined" ? App : (typeof Component !== "undefined" ? Component : null));';
        }
        return src + '\\nreturn __DefaultExport;';
      }

      class ArtboardErrorBoundary extends window.React.Component {
        constructor(props) { super(props); this.state = { err: null }; }
        static getDerivedStateFromError(err) { return { err }; }
        render() {
          if (this.state.err) {
            return window.React.createElement('pre', {
              style: { margin: 20, padding: 16, borderRadius: 10, border: '1px solid #FCA5A5', background: '#FEF2F2', color: '#991B1B', fontSize: 12, whiteSpace: 'pre-wrap' }
            }, 'Component Runtime Error:\\n' + (this.state.err.stack || String(this.state.err)));
          }
          return this.props.children;
        }
      }

      function mountCode(code) {
        clearErr();
        if (!window.React || !window.ReactDOM || !window.Babel) {
          // Graceful offline fallback if CDN scripts couldn't load
          rootEl.innerHTML = '<div style="padding:24px;font-size:13px"><strong>Offline Artboard Preview</strong><p style="color:#6B7280">React/Tailwind CDN unavailable offline. Raw JSX source:</p><pre style="background:#f3f4f6;padding:12px;border-radius:8px;overflow:auto">' +
            String(code || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])) + '</pre></div>';
          return;
        }
        try {
          const R = window.React;
          const Icons = makeLucideProxy();
          const cn = (...xs) => xs.flat().filter(Boolean).join(' ');
          const wrapped = prepareUserSource(code);
          const compiled = window.Babel.transform(wrapped, {
            presets: [['react', { runtime: 'classic' }], 'typescript'],
            parserOpts: { allowReturnOutsideFunction: true },
            filename: 'ArtboardScreen.tsx',
          }).code;

          const factory = new Function(
            'React', 'useState', 'useEffect', 'useMemo', 'useRef', 'useCallback', 'useReducer', 'Fragment', 'Icons', '__Icons', 'cn',
            compiled
          );
          const Comp = factory(
            R, R.useState, R.useEffect, R.useMemo, R.useRef, R.useCallback, R.useReducer, R.Fragment, Icons, Icons, cn
          );
          if (typeof Comp !== 'function') {
            throw new Error('Artboard screen must export default a React component (e.g. export default function Screen() { ... }).');
          }
          if (!reactRoot) reactRoot = window.ReactDOM.createRoot(rootEl);
          reactRoot.render(R.createElement(ArtboardErrorBoundary, null, R.createElement(Comp, { theme: INIT.theme })));
          window.parent?.postMessage({ type: 'wrkl-artboard:screen-ready', screenId: INIT.screenId }, '*');
        } catch (err) {
          showErr(err);
          window.parent?.postMessage({ type: 'wrkl-artboard:screen-error', screenId: INIT.screenId, error: String(err?.message || err) }, '*');
        }
      }

      window.addEventListener('message', (ev) => {
        const msg = ev.data;
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'wrkl-artboard:set-theme') {
          document.documentElement.classList.toggle('dark', msg.mode === 'dark');
        } else if (msg.type === 'wrkl-artboard:update-tokens' && msg.tokens) {
          for (const [k, v] of Object.entries(msg.tokens)) {
            document.documentElement.style.setProperty('--wl-' + k, String(v));
          }
        } else if (msg.type === 'wrkl-artboard:update-code' && typeof msg.code === 'string') {
          mountCode(msg.code);
        }
      });

      mountCode(INIT.code);
    })();
  </script>
</body>
</html>`;
}

/**
 * Builds the full Claude Artifacts / Figma-style Multi-Screen Artboard Studio Canvas HTML.
 * - Board View (side-by-side screens with zoom) <-> Focused Interactive View
 * - Viewport switcher (Desktop 1280 / Tablet 820 / Mobile 390 / Email 600 / Widget 400)
 * - Light / Dark live switcher + Live JSX Code Hot-Editor + Copy JSX
 * - Embed mode (`embed: true`) hides top toolbar for seamless mounting inside Workloom CRM builders!
 */
export function renderArtboardCanvasHtml(rawDoc, { embed = false, vendorBaseUrl = null } = {}) {
  const doc = normalizeArtboardDocument(rawDoc);
  const preRenderedScreens = doc.screens.map((s) => ({
    ...s,
    frameHtml: renderScreenFrameHtml(s, doc.theme, { vendorBaseUrl }),
  }));
  const stateJson = safeScriptJson({ doc, screens: preRenderedScreens, presets: VIEWPORT_PRESETS, embed });

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${esc(doc.title)} — wrkl Artboards</title>
  <style>
    :root {
      --bg: #F3F4F6;
      --surface: #FFFFFF;
      --ink: #111827;
      --muted: #6B7280;
      --line: rgba(17,24,39,0.10);
      --accent: ${esc(doc.theme.accent)};
    }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif; background: var(--bg); color: var(--ink); height: 100vh; display: flex; flex-direction: column; overflow: hidden; }
    .topbar { display: ${embed ? 'none' : 'flex'}; align-items: center; justify-content: space-between; gap: 12px; padding: 9px 16px; background: var(--surface); border-bottom: 1px solid var(--line); flex-shrink: 0; flex-wrap: wrap; }
    .left { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .title { font-weight: 650; font-size: 13.5px; letter-spacing: -0.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 280px; }
    .pill { font-family: ui-monospace, monospace; font-size: 10.5px; padding: 2px 7px; border-radius: 99px; background: #EEF0FC; color: #3742A8; font-weight: 600; text-transform: uppercase; }
    .controls { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .seg { display: inline-flex; background: #F3F4F6; border-radius: 8px; padding: 2px; border: 1px solid var(--line); }
    .sbtn { border: 0; background: transparent; color: var(--muted); padding: 4px 9px; font-size: 12px; font-weight: 600; border-radius: 6px; cursor: pointer; }
    .sbtn.on { background: #fff; color: var(--ink); box-shadow: 0 1px 2px rgba(0,0,0,0.08); }
    .btn { border: 1px solid var(--line); background: #fff; color: var(--ink); border-radius: 7px; padding: 5px 10px; font-size: 12px; font-weight: 600; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; gap: 5px; }
    .btn:hover { background: #F9FAFB; }
    .btn.primary { background: var(--accent); color: #fff; border-color: transparent; }

    .workspace { flex: 1; display: flex; min-height: 0; overflow: hidden; }
    .canvas { flex: 1; overflow: auto; padding: 24px; background-image: radial-gradient(rgba(17,24,39,0.09) 1px, transparent 1px); background-size: 18px 18px; }
    .board { display: flex; flex-wrap: wrap; gap: 28px; align-items: flex-start; justify-content: center; }
    .board.focused { flex-direction: column; align-items: center; }
    .screen-card { display: flex; flex-direction: column; gap: 8px; }
    .screen-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; font-size: 12px; }
    .screen-name { font-weight: 600; color: var(--ink); display: inline-flex; align-items: center; gap: 6px; }
    .state-tag { font-family: ui-monospace, monospace; font-size: 10px; padding: 1px 6px; border-radius: 99px; background: #E5E7EB; color: #374151; }
    .dim-tag { font-family: ui-monospace, monospace; font-size: 11px; color: var(--muted); }
    .frame-shell { border-radius: 12px; overflow: hidden; border: 1px solid rgba(17,24,39,0.14); background: #fff; box-shadow: 0 18px 46px rgba(17,24,39,0.12); transform-origin: top left; }
    .frame-shell iframe { border: 0; display: block; width: 100%; height: 100%; background: #fff; }

    .code-pane { width: 460px; max-width: 48vw; border-left: 1px solid var(--line); background: #0E1016; color: #F3F4F6; display: none; flex-direction: column; flex-shrink: 0; }
    .code-pane.open { display: flex; }
    .code-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px; border-bottom: 1px solid rgba(255,255,255,0.12); font-size: 12px; }
    .code-ta { flex: 1; width: 100%; border: 0; outline: none; resize: none; background: #0E1016; color: #E5E7EB; padding: 14px; font-family: 'IBM Plex Mono', ui-monospace, monospace; font-size: 12px; line-height: 1.55; }
    .code-foot { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 8px 12px; border-top: 1px solid rgba(255,255,255,0.12); }
    .tabs-bar { display: flex; gap: 6px; margin-bottom: 14px; justify-content: center; flex-wrap: wrap; }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="left">
      <span class="pill">${esc(doc.domain.replace(/_/g, ' '))}</span>
      <span class="title">${esc(doc.title)}</span>
    </div>
    <div class="controls">
      <div class="seg" id="view-seg">
        <button class="sbtn on" data-view="focused" type="button">Interactive</button>
        <button class="sbtn" data-view="board" type="button">All Screens (${doc.screens.length})</button>
      </div>
      <div class="seg" id="vp-seg">
        <button class="sbtn on" data-vp="auto" type="button">Auto</button>
        <button class="sbtn" data-vp="desktop" type="button">Desktop</button>
        <button class="sbtn" data-vp="mobile" type="button">Mobile</button>
        <button class="sbtn" data-vp="email" type="button">Email</button>
        <button class="sbtn" data-vp="widget" type="button">Widget</button>
      </div>
      <button class="btn" id="btn-theme" type="button">Dark</button>
      <button class="btn" id="btn-code" type="button">&lt;/&gt; JSX</button>
      ${doc.externalLink ? `<a class="btn primary" href="${esc(doc.externalLink)}" target="_blank" rel="noopener">${esc(doc.externalLabel || 'Open External ↗')}</a>` : ''}
    </div>
  </header>

  <div class="workspace">
    <main class="canvas" id="canvas">
      <div class="tabs-bar" id="screen-tabs"></div>
      <div class="board focused" id="board"></div>
    </main>
    <aside class="code-pane" id="code-pane">
      <div class="code-head">
        <strong id="code-screen-title">Screen JSX</strong>
        <div style="display:flex;gap:6px">
          <button class="btn" id="btn-copy-code" type="button" style="background:#1F2937;color:#fff;border-color:rgba(255,255,255,0.18)">Copy JSX</button>
          <button class="btn" id="btn-close-code" type="button" style="background:#1F2937;color:#fff;border-color:rgba(255,255,255,0.18)">×</button>
        </div>
      </div>
      <textarea class="code-ta" id="code-ta" spellcheck="false"></textarea>
      <div class="code-foot">
        <span style="font-size:11px;color:#9CA3AF">Live hot-reload in &lt;40ms</span>
        <button class="btn primary" id="btn-apply-code" type="button">Run JSX ▶</button>
      </div>
    </aside>
  </div>

  <script>
    (function () {
      const DATA = ${stateJson};
      const screens = DATA.screens || [];
      const presets = DATA.presets;
      let viewMode = screens.length > 1 ? 'focused' : 'focused';
      let vpOverride = 'auto';
      let themeMode = DATA.doc.theme.mode || 'light';
      let activeIdx = 0;

      const boardEl = document.getElementById('board');
      const tabsEl = document.getElementById('screen-tabs');
      const codePane = document.getElementById('code-pane');
      const codeTa = document.getElementById('code-ta');
      const codeTitle = document.getElementById('code-screen-title');
      const themeBtn = document.getElementById('btn-theme');

      function getDims(s) {
        const k = vpOverride !== 'auto' ? vpOverride : (s.viewport || 'desktop');
        return presets[k] || presets.desktop;
      }

      function renderTabs() {
        if (viewMode === 'board' || screens.length <= 1) {
          tabsEl.style.display = 'none';
          return;
        }
        tabsEl.style.display = 'flex';
        tabsEl.innerHTML = screens.map((s, i) =>
          '<button class="btn ' + (i === activeIdx ? 'primary' : '') + '" data-idx="' + i + '" type="button">' +
            s.title.replace(/[<>&"]/g, '') + (s.stateTag && s.stateTag !== 'default' ? ' · ' + s.stateTag : '') +
          '</button>'
        ).join('');
        tabsEl.querySelectorAll('button').forEach((b) => {
          b.onclick = () => { activeIdx = Number(b.dataset.idx); renderBoard(); syncCodeEditor(); };
        });
      }

      function renderBoard() {
        renderTabs();
        boardEl.className = 'board ' + viewMode;
        boardEl.innerHTML = '';
        const list = viewMode === 'board' ? screens : [screens[activeIdx]].filter(Boolean);
        const canvasW = Math.max(360, document.getElementById('canvas').clientWidth - 48);

        for (const s of list) {
          const d = getDims(s);
          const scale = viewMode === 'board'
            ? Math.min(0.62, (canvasW / 2 - 24) / d.width)
            : Math.min(1, canvasW / d.width);
          const card = document.createElement('div');
          card.className = 'screen-card';
          card.style.width = Math.round(d.width * scale) + 'px';

          const head = document.createElement('div');
          head.className = 'screen-head';
          head.innerHTML = '<span class="screen-name">' + s.title.replace(/[<>&"]/g, '') +
            '<span class="state-tag">' + (s.stateTag || 'default') + '</span></span>' +
            '<span class="dim-tag">' + d.width + '×' + d.height + (scale < 0.99 ? ' · ' + Math.round(scale * 100) + '%' : '') + '</span>';

          const wrap = document.createElement('div');
          wrap.style.width = Math.round(d.width * scale) + 'px';
          wrap.style.height = Math.round(d.height * scale) + 'px';
          wrap.style.overflow = 'hidden';

          const shell = document.createElement('div');
          shell.className = 'frame-shell';
          shell.style.width = d.width + 'px';
          shell.style.height = d.height + 'px';
          shell.style.transform = 'scale(' + scale + ')';

          const iframe = document.createElement('iframe');
          iframe.dataset.screenId = s.id;
          iframe.setAttribute('sandbox', 'allow-scripts allow-forms');
          iframe.srcdoc = s.frameHtml;
          iframe.onload = () => {
            if (themeMode === 'dark') iframe.contentWindow?.postMessage({ type: 'wrkl-artboard:set-theme', mode: 'dark' }, '*');
            if (s._dirty) iframe.contentWindow?.postMessage({ type: 'wrkl-artboard:update-code', code: s.code }, '*');
          };
          shell.appendChild(iframe);
          wrap.appendChild(shell);
          card.appendChild(head);
          card.appendChild(wrap);
          boardEl.appendChild(card);
        }
      }

      function syncCodeEditor() {
        const s = screens[activeIdx];
        if (!s) return;
        codeTitle.textContent = s.title + ' (' + s.format.toUpperCase() + ')';
        codeTa.value = s.code || '';
      }

      function broadcastToFrames(msg) {
        boardEl.querySelectorAll('iframe').forEach((f) => {
          try { f.contentWindow?.postMessage(msg, '*'); } catch {}
        });
      }

      document.querySelectorAll('#view-seg .sbtn').forEach((b) => {
        b.onclick = () => {
          viewMode = b.dataset.view;
          document.querySelectorAll('#view-seg .sbtn').forEach((x) => x.classList.toggle('on', x === b));
          renderBoard();
        };
      });
      document.querySelectorAll('#vp-seg .sbtn').forEach((b) => {
        b.onclick = () => {
          vpOverride = b.dataset.vp;
          document.querySelectorAll('#vp-seg .sbtn').forEach((x) => x.classList.toggle('on', x === b));
          renderBoard();
        };
      });
      themeBtn.onclick = () => {
        themeMode = themeMode === 'light' ? 'dark' : 'light';
        themeBtn.textContent = themeMode === 'light' ? 'Dark' : 'Light';
        broadcastToFrames({ type: 'wrkl-artboard:set-theme', mode: themeMode });
      };
      document.getElementById('btn-code').onclick = () => {
        codePane.classList.toggle('open');
        syncCodeEditor();
        setTimeout(renderBoard, 20);
      };
      document.getElementById('btn-close-code').onclick = () => {
        codePane.classList.remove('open');
        setTimeout(renderBoard, 20);
      };
      document.getElementById('btn-copy-code').onclick = async () => {
        try { await navigator.clipboard.writeText(codeTa.value); document.getElementById('btn-copy-code').textContent = 'Copied ✓'; setTimeout(() => { document.getElementById('btn-copy-code').textContent = 'Copy JSX'; }, 1500); } catch {}
      };
      document.getElementById('btn-apply-code').onclick = () => {
        const s = screens[activeIdx];
        if (!s) return;
        s.code = codeTa.value;
        s._dirty = true;
        const iframe = boardEl.querySelector('iframe[data-screen-id="' + s.id + '"]');
        if (iframe) iframe.contentWindow?.postMessage({ type: 'wrkl-artboard:update-code', code: s.code }, '*');
        window.parent?.postMessage({ type: 'wrkl-artboard:code-changed', screenId: s.id, code: s.code }, '*');
      };

      // Parent postMessage bridge for Workloom CRM Builders (Help Center, Frontdesk, Forms, Newsletters)
      window.addEventListener('message', (ev) => {
        const m = ev.data;
        if (!m || typeof m !== 'object') return;
        if (m.type === 'wrkl-artboard:set-theme') {
          themeMode = m.mode === 'dark' ? 'dark' : 'light';
          broadcastToFrames(m);
        } else if (m.type === 'wrkl-artboard:update-tokens') {
          broadcastToFrames(m);
        } else if (m.type === 'wrkl-artboard:select-screen' && typeof m.screenId === 'string') {
          const idx = screens.findIndex((x) => x.id === m.screenId);
          if (idx !== -1) { activeIdx = idx; renderBoard(); syncCodeEditor(); }
        }
      });

      window.addEventListener('resize', () => renderBoard());
      renderBoard();
      syncCodeEditor();
      window.parent?.postMessage({ type: 'wrkl-artboard:ready', title: DATA.doc.title, screenCount: screens.length }, '*');
    })();
  </script>
</body>
</html>`;
}
