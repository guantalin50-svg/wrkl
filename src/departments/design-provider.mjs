/**
 * Dept 2: Pluggable UI/UX & Graphics DesignProvider Adapter (Shared 80/20 Core).
 *
 * Open-source BYOK + Internal Parity:
 *  - Google Stitch MCP (`https://stitch.googleapis.com/mcp`, X-Goog-Api-Key):
 *    Auto-resolves/creates Stitch project, uploads DESIGN.md, calls generate_screen_from_text,
 *    extracts real Stitch HTML code & screenshot URL, and returns a direct Stitch project link.
 *  - Figma BYOK (`https://api.figma.com/v1`, FIGMA_ACCESS_TOKEN + File Key):
 *    Connects user's Figma file, pulls live frame metadata, and embeds Figma link + DESIGN.md artboard.
 *  - Built-in Studio (`local-html`):
 *    Zero-key interactive HTML/CSS artboards with built-in crisp inline Lucide-style SVG icons.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { normalizeArtboardDocument, renderArtboardCanvasHtml } from '../artboards/artboard-runtime.mjs';

// Built-in crisp 18px stroke SVG icon library (zero CDN dependencies, works offline & behind strict CSP!)
const ICON_PATHS = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/><path d="M9 21v-6h6v6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  'check-circle': '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
  alert: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
  warning: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  bolt: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  chart: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/>',
  'external-link': '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
  eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
  filter: '<polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>',
  folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
  globe: '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
  layout: '<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  menu: '<line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>',
  message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  mic: '<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/>',
  play: '<polygon points="5 3 19 12 5 21 5 3"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
  send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  sparkles: '<path d="m12 3-1.9 5.8L4 11l6.1 2.2L12 19l1.9-5.8L20 11l-6.1-2.2Z"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  video: '<polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/>',
  x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  'arrow-right': '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
  'chevron-right': '<polyline points="9 18 15 12 9 6"/>',
  activity: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
  database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>',
};

const ICON_ALIASES = {
  dashboard: 'layout', grid: 'layout', overview: 'layout',
  add: 'plus', add_circle: 'plus', create: 'plus',
  close: 'x', cancel: 'x', clear: 'x',
  delete: 'trash', remove: 'trash',
  notifications: 'bell', notification: 'bell',
  person: 'user', account_circle: 'user', group: 'users', people: 'users', contacts: 'users',
  analytics: 'chart', bar_chart: 'chart', trending_up: 'activity', monitoring: 'activity',
  email: 'mail', chat: 'message', forum: 'message', comment: 'message',
  schedule: 'clock', history: 'clock', timer: 'clock',
  auto_awesome: 'sparkles', smart_toy: 'sparkles', magic: 'sparkles', ai: 'sparkles',
  check_circle: 'check-circle', done: 'check', verified: 'shield', security: 'shield',
  error: 'alert', info: 'alert', warning_amber: 'warning', report_problem: 'warning',
  open_in_new: 'external-link', launch: 'external-link',
  tune: 'settings', build: 'settings', cog: 'settings',
  sync: 'refresh', autorenew: 'refresh',
  description: 'file', article: 'file', docs: 'file',
  folder_open: 'folder', work: 'folder',
  arrow_forward: 'arrow-right', chevron_right: 'chevron-right', navigate_next: 'chevron-right',
  flash_on: 'bolt', zap: 'bolt',
  visibility: 'eye', preview: 'eye',
  videocam: 'video', call: 'mic',
  storage: 'database',
};

export function renderInlineSvgIcon(rawName, size = 16, cls = '') {
  const norm = String(rawName || 'layers').trim().toLowerCase().replace(/[\s-]+/g, '_');
  const key = ICON_PATHS[norm] ? norm : (ICON_PATHS[norm.replace(/_/g, '-')] ? norm.replace(/_/g, '-') : (ICON_ALIASES[norm] || ICON_ALIASES[norm.replace(/_/g, '')] || 'layers'));
  const paths = ICON_PATHS[key] || ICON_PATHS.layers;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0" class="wrkl-ico ${cls}">${paths}</svg>`;
}

/**
 * Hydrates icon placeholders inside ANY generated HTML artboard (Google Stitch, LLM, or Local)
 * so Material Symbols (`material-symbols-outlined`), Lucide (`data-lucide`), and `data-icon`
 * render as crisp inline SVGs offline & behind strict CSP without broken glyph boxes!
 */
export function injectIconsIntoArtboardHtml(html) {
  if (!html || typeof html !== 'string') return html;
  let out = html;
  // 1. Replace <span class="material-symbols-outlined ...">icon_name</span> & material-icons
  out = out.replace(/<span\b([^>]*class="[^"]*(?:material-symbols(?:-[a-z]+)?|material-icons(?:-[a-z]+)?)[^"]*"[^>]*)>\s*([a-z0-9_-]+)\s*<\/span>/gi, (_m, _attrs, name) => renderInlineSvgIcon(name, 18));
  // 2. Replace <i data-lucide="name"></i> or <span data-lucide="name"></span>
  out = out.replace(/<(?:i|span)\b[^>]*data-lucide=["']([a-z0-9_-]+)["'][^>]*>\s*<\/(?:i|span)>/gi, (_m, name) => renderInlineSvgIcon(name, 16));
  // 3. Replace <svg data-icon="name"></svg>
  out = out.replace(/<svg\b[^>]*data-icon=["']([a-z0-9_-]+)["'][^>]*>\s*<\/svg>/gi, (_m, name) => renderInlineSvgIcon(name, 16));
  return out;
}

export function sanitizeSvg(rawSvg) {
  if (!rawSvg || typeof rawSvg !== 'string') return '';
  return rawSvg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .trim();
}

export function extractDesignTokensFromMd(designMdPath) {
  const defaults = {
    font: "Archivo, Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    mono: "'IBM Plex Mono', ui-monospace, monospace",
    ground: '#F5F5F7',
    panel: '#FFFFFF',
    rail: '#ECECEF',
    ink: '#16181F',
    body: '#3C3F4B',
    dim: '#5D6172',
    action: '#4450BE',
    good: '#0A7950',
    slow: '#B26B00',
    bad: '#BF3932',
  };
  if (!designMdPath || !existsSync(designMdPath)) return defaults;
  try {
    const raw = readFileSync(designMdPath, 'utf8');
    const hexFor = (name, fallback) => {
      const m = raw.match(new RegExp(`${name}[^\\n#]*(#[0-9A-Fa-f]{6,8})`, 'i'));
      return m ? m[1] : fallback;
    };
    return {
      ...defaults,
      ground: hexFor('--wl-ground|Ground|Background', defaults.ground),
      panel: hexFor('--wl-panel|Panel|Surface', defaults.panel),
      ink: hexFor('--wl-ink|Primary Ink|Text', defaults.ink),
      action: hexFor('--wl-action|Primary Action|Accent', defaults.action),
    };
  } catch {
    return defaults;
  }
}

export function buildLocalArtboardHtml({ title, summary = '', sections = [], tokens = {}, designMdNote = '', externalLink = null, externalLabel = null, previewImageUrl = null }) {
  const t = { ...extractDesignTokensFromMd(null), ...tokens };
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const secIcons = ['layout', 'sparkles', 'shield', 'chart', 'users', 'bolt'];
  const cards = (sections.length ? sections : [
    { heading: 'Primary User Flow', copy: summary || 'Interactive artboard bound to DESIGN.md tokens.', icon: 'layout', cta: 'Primary Action' },
    { heading: 'Empty & Loading States', copy: 'Explicit loading skeleton, clear empty state copy, and one primary CTA.', icon: 'sparkles' },
    { heading: 'Error & Recovery', copy: 'Plain-language error banner with single-click retry (never raw JSON or stack traces).', icon: 'shield' },
  ]).map((sec, idx) => `
    <article class="card">
      <div class="card-head">${renderInlineSvgIcon(sec.icon || secIcons[idx % secIcons.length], 17)}<h3>${esc(sec.heading || sec.title || 'Section')}</h3></div>
      <p>${esc(sec.copy || sec.body || '')}</p>
      ${sec.cta ? `<button class="btn" type="button">${renderInlineSvgIcon('arrow-right', 14)} ${esc(sec.cta)}</button>` : ''}
    </article>`).join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${esc(title)} — wrkl Interactive Artboard</title>
<style>
  :root {
    --ground: ${t.ground}; --panel: ${t.panel}; --rail: ${t.rail};
    --ink: ${t.ink}; --body: ${t.body}; --dim: ${t.dim}; --action: ${t.action};
  }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: ${t.font}; background: var(--ground); color: var(--ink); line-height: 1.45; }
  .frame { display: grid; grid-template-columns: 232px 1fr; min-height: 100vh; }
  .rail { background: var(--rail); padding: 20px 14px; border-right: 1px solid #1A1C2414; }
  .rail h2 { font-size: 11px; text-transform: uppercase; letter-spacing: .07em; color: var(--dim); margin: 0 0 12px 8px; }
  .nav-item { padding: 8px 10px; border-radius: 8px; font-size: 13.5px; margin-bottom: 4px; color: var(--body); display: flex; align-items: center; gap: 8px; }
  .nav-item.active { background: var(--panel); color: var(--action); font-weight: 600; box-shadow: 0 1px 2px #0000000d; }
  .main { padding: 28px 32px; max-width: 1080px; }
  .top-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }
  .eyebrow { font-family: ${t.mono}; font-size: 11px; text-transform: uppercase; color: var(--action); letter-spacing: .08em; display: inline-flex; align-items: center; gap: 6px; }
  h1 { font-size: 24px; margin: 6px 0 8px; letter-spacing: -0.02em; }
  .lead { color: var(--body); font-size: 14px; margin: 0 0 22px; }
  .ext-link { display: inline-flex; align-items: center; gap: 6px; padding: 8px 13px; border-radius: 8px; background: var(--action); color: #fff; text-decoration: none; font-size: 13px; font-weight: 600; }
  .ext-link:hover { opacity: 0.92; }
  .stitch-shot { margin-bottom: 22px; border-radius: 12px; overflow: hidden; border: 1px solid #1A1C2418; background: var(--panel); box-shadow: 0 10px 30px #00000010; }
  .stitch-shot img { width: 100%; height: auto; display: block; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; }
  .card { background: var(--panel); border: 1px solid #1A1C2414; border-radius: 12px; padding: 18px; }
  .card-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; color: var(--action); }
  .card h3 { font-size: 15.5px; margin: 0; color: var(--ink); }
  .card p { font-size: 13px; color: var(--body); margin: 0 0 12px; }
  .btn { background: var(--action); color: #fff; border: 0; border-radius: 8px; padding: 8px 14px; font-size: 13px; font-weight: 500; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
  .meta { margin-top: 24px; font-family: ${t.mono}; font-size: 11px; color: var(--dim); }
  @media (max-width: 720px) { .frame { grid-template-columns: 1fr; } .rail { border-right: 0; border-bottom: 1px solid #1A1C2414; } }
</style>
</head>
<body>
  <div class="frame">
    <aside class="rail">
      <h2>Design System Preview</h2>
      <div class="nav-item active">${renderInlineSvgIcon('layout', 15)} ${esc(title)}</div>
      <div class="nav-item">${renderInlineSvgIcon('sparkles', 15)} Empty State</div>
      <div class="nav-item">${renderInlineSvgIcon('eye', 15)} Mobile View</div>
      <div class="nav-item">${renderInlineSvgIcon('shield', 15)} Error Recovery</div>
    </aside>
    <main class="main">
      <div class="top-row">
        <div>
          <div class="eyebrow">${renderInlineSvgIcon('layers', 13)} DESIGN.md Bound Artboard</div>
          <h1>${esc(title)}</h1>
        </div>
        ${externalLink ? `<a class="ext-link" href="${esc(externalLink)}" target="_blank" rel="noopener">${renderInlineSvgIcon('external-link', 14)} ${esc(externalLabel || 'Open Design ↗')}</a>` : ''}
      </div>
      <p class="lead">${esc(summary)}</p>
      ${previewImageUrl ? `<div class="stitch-shot"><img src="${esc(previewImageUrl)}" alt="${esc(title)} Stitch Preview" /></div>` : ''}
      <section class="grid">${cards}</section>
      <div class="meta">${esc(designMdNote || 'Generated by wrkl DesignProvider · Responsive Desktop + Mobile')}</div>
    </main>
  </div>
</body>
</html>`;
}

function parseStitchMcpResult(rawResult) {
  if (!rawResult) return {};
  if (Array.isArray(rawResult.content)) {
    for (const part of rawResult.content) {
      if (part?.type === 'text' && typeof part.text === 'string') {
        try { return JSON.parse(part.text); } catch { return { rawText: part.text }; }
      }
    }
  }
  return rawResult;
}

export function createDesignProvider({ config, repoDir, artifactsDir, dataDir } = {}) {
  const dpCfg = config?.designProvider || { provider: 'artboards' };
  const stitchCfg = dpCfg.stitch || { endpoint: 'https://stitch.googleapis.com/mcp', apiKeyEnv: 'STITCH_API_KEY', projectIdEnv: 'STITCH_PROJECT_ID' };
  const figmaCfg = dpCfg.figma || { endpoint: 'https://mcp.figma.com/mcp', apiKeyEnv: 'FIGMA_ACCESS_TOKEN' };
  const designMdPath = repoDir ? join(repoDir, config?.contracts?.designSystemPath || 'DESIGN.md') : null;
  const runtimeCfgPath = join(dataDir || artifactsDir || join(process.cwd(), '.wrkl'), 'design-provider.json');
  const uploadedDesignMdProjects = new Set();

  function loadRuntimeConfig() {
    if (!existsSync(runtimeCfgPath)) return {};
    try { return JSON.parse(readFileSync(runtimeCfgPath, 'utf8')) || {}; } catch { return {}; }
  }

  function buildStarterReactArtboard({ title, summary = '', domain = 'ui_design', sections = [], tokens = {} }) {
    const safeTitle = JSON.stringify(title || 'Interactive Artboard');
    const safeSummary = JSON.stringify(summary || 'Interactive React + Tailwind + Lucide prototype bound to DESIGN.md.');
    const safeCards = JSON.stringify((sections.length ? sections : [
      { title: 'Primary Flow', copy: summary || 'Clean, clear action hierarchy with instant feedback.', icon: 'Sparkles', status: 'Ready' },
      { title: 'Live States', copy: 'Switch between Desktop, Mobile, Empty, and Error states on the board.', icon: 'Layers', status: 'Interactive' },
      { title: '1-to-1 React Code', copy: 'Inspect or hot-edit JSX right in the canvas and copy straight into your app.', icon: 'Code2', status: 'Exportable' },
    ]).slice(0, 6));
    const desktopCode = `import React, { useState } from 'react';
import { Search, Sparkles, Layers, Code2, CheckCircle2, ArrowRight, Plus, Bell, Settings } from 'lucide-react';

export default function Screen() {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const cards = ${safeCards};
  const filtered = cards.filter((c) => (c.title + ' ' + c.copy).toLowerCase().includes(query.toLowerCase()));
  return (
    <div className="min-h-screen bg-[var(--wl-ground)] text-[var(--wl-ink)] flex flex-col">
      <header className="h-14 px-6 bg-[var(--wl-surface)] border-b border-black/10 dark:border-white/10 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 font-semibold text-sm">
          <span className="w-7 h-7 rounded-lg bg-[var(--wl-accent)] text-white grid place-items-center"><Sparkles size={15} /></span>
          <span>${title ? title.replace(/[`$\\]/g, '') : 'Interactive Artboard'}</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-2.5 text-slate-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search…" className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-black/15 dark:border-white/15 bg-transparent focus:outline-none focus:ring-2 focus:ring-[var(--wl-accent)]" />
          </div>
          <button className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--wl-accent)] text-white inline-flex items-center gap-1.5 hover:opacity-90"><Plus size={14} /> New Item</button>
        </div>
      </header>
      <main className="p-8 max-w-5xl w-full mx-auto flex-1">
        <div className="mb-6">
          <p className="text-xs font-mono uppercase tracking-wider text-[var(--wl-accent)] mb-1">wrkl Artboards · Live React + Tailwind + Lucide</p>
          <h1 className="text-2xl font-semibold tracking-tight">${title ? title.replace(/[`$\\]/g, '') : 'Interactive Artboard'}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">${summary ? summary.replace(/[`$\\]/g, '') : 'Interactive multi-screen prototype.'}</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {filtered.map((c, i) => (
            <button key={i} onClick={() => setSelected(i)} className={'text-left p-5 rounded-xl bg-[var(--wl-surface)] border transition ' + (selected === i ? 'border-[var(--wl-accent)] ring-2 ring-[var(--wl-accent)]/20' : 'border-black/10 dark:border-white/10 hover:border-black/25')}>
              <div className="flex items-center justify-between mb-2">
                <span className="w-8 h-8 rounded-lg bg-[var(--wl-accent)]/10 text-[var(--wl-accent)] grid place-items-center"><Layers size={16} /></span>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 inline-flex items-center gap-1"><CheckCircle2 size={11} /> {c.status || 'Active'}</span>
              </div>
              <h3 className="font-semibold text-sm mb-1">{c.title || c.heading}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{c.copy || c.body}</p>
            </button>
          ))}
        </div>
      </main>
    </div>
  );
}`;
    const emptyCode = `import React from 'react';
import { Sparkles, Plus } from 'lucide-react';

export default function Screen() {
  return (
    <div className="min-h-screen bg-[var(--wl-ground)] text-[var(--wl-ink)] grid place-items-center p-6">
      <div className="max-w-sm w-full p-7 rounded-2xl bg-[var(--wl-surface)] border border-black/10 dark:border-white/10 text-center shadow-sm">
        <div className="w-11 h-11 rounded-xl bg-[var(--wl-accent)]/10 text-[var(--wl-accent)] grid place-items-center mx-auto mb-3"><Sparkles size={20} /></div>
        <h2 className="font-semibold text-base mb-1">Nothing here yet</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 leading-relaxed">Clear empty-state onboarding with one obvious primary action.</p>
        <button className="w-full py-2 px-4 rounded-lg bg-[var(--wl-accent)] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"><Plus size={14} /> Create First Item</button>
      </div>
    </div>
  );
}`;
    return normalizeArtboardDocument({
      title: title || 'Interactive Artboard',
      summary,
      domain,
      theme: { mode: 'light', accent: tokens.action || '#4450BE', ground: tokens.ground || '#F5F5F7', surface: tokens.panel || '#FFFFFF', ink: tokens.ink || '#16181F', font: tokens.font, mono: tokens.mono },
      screens: [
        { id: 'desktop', title: 'Desktop · Main Flow', viewport: domain === 'newsletter' ? 'email' : (domain === 'frontdesk' ? 'widget' : 'desktop'), stateTag: 'default', format: 'react', code: desktopCode },
        { id: 'mobile', title: 'Mobile · Responsive', viewport: 'mobile', stateTag: 'responsive', format: 'react', code: desktopCode },
        { id: 'empty', title: 'Empty State', viewport: 'mobile', stateTag: 'empty', format: 'react', code: emptyCode },
      ],
    });
  }

  function saveRuntimeConfig(patch = {}) {
    const cur = loadRuntimeConfig();
    const next = { ...cur };
    if (['artboards', 'stitch', 'figma', 'penpot', 'local-html'].includes(String(patch.provider || '').toLowerCase())) {
      next.provider = String(patch.provider).toLowerCase();
    }
    if (typeof patch.stitchApiKey === 'string') next.stitchApiKey = patch.stitchApiKey.trim();
    if (typeof patch.stitchProjectId === 'string') next.stitchProjectId = patch.stitchProjectId.trim().replace(/^projects\//, '');
    if (typeof patch.figmaToken === 'string') next.figmaToken = patch.figmaToken.trim();
    if (typeof patch.figmaFileKey === 'string') next.figmaFileKey = patch.figmaFileKey.trim();
    mkdirSync(join(runtimeCfgPath, '..'), { recursive: true });
    const tmp = `${runtimeCfgPath}.tmp`;
    writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
    renameSync(tmp, runtimeCfgPath);
    return next;
  }

  function getActiveProvider() {
    const rt = loadRuntimeConfig();
    return String(rt.provider || dpCfg.provider || 'artboards').toLowerCase();
  }

  function getStitchApiKey() {
    const rt = loadRuntimeConfig();
    return rt.stitchApiKey || process.env[stitchCfg.apiKeyEnv || 'STITCH_API_KEY'] || '';
  }

  function getStitchProjectId() {
    const rt = loadRuntimeConfig();
    return (rt.stitchProjectId || process.env[stitchCfg.projectIdEnv || 'STITCH_PROJECT_ID'] || '').replace(/^projects\//, '');
  }

  function getFigmaToken() {
    const rt = loadRuntimeConfig();
    return rt.figmaToken || process.env[figmaCfg.apiKeyEnv || 'FIGMA_ACCESS_TOKEN'] || '';
  }

  function getFigmaFileKey() {
    const rt = loadRuntimeConfig();
    return rt.figmaFileKey || process.env.FIGMA_FILE_KEY || '';
  }

  async function callStitchTool(toolName, args = {}) {
    const apiKey = getStitchApiKey();
    if (!apiKey) {
      return {
        ok: false,
        fallbackAvailable: true,
        provider: 'stitch',
        reason: `Set ${stitchCfg.apiKeyEnv || 'STITCH_API_KEY'} (or configure your own Stitch API key in Studio → Design Provider) to sync live with Google Stitch.`,
      };
    }
    const payload = {
      jsonrpc: '2.0',
      id: Date.now(),
      method: 'tools/call',
      params: { name: toolName, arguments: args },
    };
    const res = await fetch(stitchCfg.endpoint || 'https://stitch.googleapis.com/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json, text/event-stream',
        'X-Goog-Api-Key': apiKey,
      },
      body: JSON.stringify(payload),
    });
    const text = await res.text();
    let parsed;
    try { parsed = JSON.parse(text); } catch { parsed = { raw: text }; }
    if (!res.ok || parsed.error || parsed.result?.isError) {
      return { ok: false, provider: 'stitch', httpStatus: res.status, error: parsed.error || parsed.result || parsed };
    }
    return { ok: true, provider: 'stitch', result: parsed.result || parsed, data: parseStitchMcpResult(parsed.result || parsed) };
  }

  async function ensureStitchProjectId(preferredTitle = null) {
    const explicit = getStitchProjectId();
    if (explicit) return { ok: true, projectId: explicit, source: 'configured' };

    const listed = await callStitchTool('list_projects', {});
    if (listed.ok && Array.isArray(listed.data?.projects) && listed.data.projects.length) {
      const repoName = repoDir ? basename(repoDir).toLowerCase() : '';
      const matched = listed.data.projects.find((p) => {
        const pt = String(p.title || '').toLowerCase();
        return (preferredTitle && pt === preferredTitle.toLowerCase()) || (repoName && (pt.includes(repoName) || repoName.includes(pt)));
      }) || listed.data.projects[0];
      const pid = String(matched.name || '').replace(/^projects\//, '');
      if (pid) {
        saveRuntimeConfig({ stitchProjectId: pid });
        return { ok: true, projectId: pid, projectTitle: matched.title, source: 'existing' };
      }
    }

    const created = await callStitchTool('create_project', { title: preferredTitle || (repoDir ? basename(repoDir) : 'wrkl Design Workspace') });
    if (created.ok) {
      const pid = String(created.data?.name || created.data?.projectId || '').replace(/^projects\//, '');
      if (pid) {
        saveRuntimeConfig({ stitchProjectId: pid });
        return { ok: true, projectId: pid, source: 'created' };
      }
    }
    return { ok: false, error: created.error || listed.error || 'Could not resolve or create Stitch project' };
  }

  async function fetchStitchScreenAssets(projectId, stitchData) {
    let html = null;
    let screenshotUrl = null;
    let screenId = null;

    // Inspect outputComponents or screens array returned by generate_screen_from_text
    const candidates = [];
    if (Array.isArray(stitchData?.outputComponents)) {
      for (const comp of stitchData.outputComponents) {
        if (Array.isArray(comp?.design?.screens)) candidates.push(...comp.design.screens);
        if (comp?.screen) candidates.push(comp.screen);
      }
    }
    if (Array.isArray(stitchData?.screens)) candidates.push(...stitchData.screens);
    if (stitchData?.screen) candidates.push(stitchData.screen);

    const screen = candidates[0] || null;
    if (screen) {
      screenId = String(screen.id || screen.name || '').split('/').pop() || null;
      screenshotUrl = screen.screenshot?.downloadUrl || screen.thumbnailScreenshot?.downloadUrl || null;
      const htmlUrl = screen.htmlCode?.downloadUrl || null;
      if (htmlUrl && /^https:\/\//i.test(htmlUrl)) {
        try {
          const r = await fetch(htmlUrl);
          if (r.ok) html = await r.text();
        } catch {}
      } else if (typeof screen.htmlCode === 'string' && screen.htmlCode.includes('<')) {
        html = screen.htmlCode;
      }
    }
    return { screenId, screenshotUrl, html, stitchProjectUrl: `https://stitch.withgoogle.com/projects/${projectId}` };
  }

  return {
    getStatus() {
      const stitchKeySet = Boolean(getStitchApiKey());
      const figmaKeySet = Boolean(getFigmaToken());
      const pid = getStitchProjectId();
      const figmaFileKey = getFigmaFileKey();
      return {
        activeProvider: getActiveProvider(),
        supportedProviders: ['artboards', 'stitch', 'figma', 'penpot', 'local-html'],
        designMdPresent: Boolean(designMdPath && existsSync(designMdPath)),
        designMdPath: designMdPath || 'DESIGN.md',
        stitch: {
          endpoint: stitchCfg.endpoint,
          apiKeyEnv: stitchCfg.apiKeyEnv,
          configured: stitchKeySet,
          projectId: pid || null,
          projectUrl: pid ? `https://stitch.withgoogle.com/projects/${pid}` : null,
        },
        figma: {
          endpoint: figmaCfg.endpoint,
          apiKeyEnv: figmaCfg.apiKeyEnv,
          configured: figmaKeySet,
          fileKey: figmaFileKey || null,
          fileUrl: figmaFileKey ? `https://www.figma.com/design/${figmaFileKey}` : null,
          phase: figmaKeySet ? 'connected' : 'byok-ready',
        },
      };
    },

    saveConfig(patch = {}) {
      saveRuntimeConfig(patch);
      return this.getStatus();
    },

    async listStitchProjects() {
      const res = await callStitchTool('list_projects', {});
      if (!res.ok) return { ok: false, error: res.reason || res.error || 'Stitch unavailable', projects: [] };
      const projects = (res.data?.projects || []).map((p) => ({
        id: String(p.name || '').replace(/^projects\//, ''),
        name: p.name,
        title: p.title || 'Untitled Project',
        url: `https://stitch.withgoogle.com/projects/${String(p.name || '').replace(/^projects\//, '')}`,
        thumbnailUrl: p.thumbnailScreenshot?.downloadUrl || null,
        updateTime: p.updateTime || null,
      }));
      return { ok: true, projects };
    },

    async callStitch(toolName, args = {}) {
      return callStitchTool(toolName, args);
    },

    async generateArtboard({ title, prompt, summary = '', domain = 'ui_design', sections = [], artboardDoc = null, providerOverride = null, stitchProjectId = null, deviceType = 'DESKTOP' } = {}) {
      const chosen = String(providerOverride || getActiveProvider()).toLowerCase();
      const tokens = extractDesignTokensFromMd(designMdPath);
      const designRaw = designMdPath && existsSync(designMdPath) ? readFileSync(designMdPath, 'utf8') : '';
      const designExcerpt = designRaw.slice(0, 2200);

      if (chosen === 'artboards' || artboardDoc) {
        const doc = artboardDoc
          ? normalizeArtboardDocument({ title, summary, domain, ...artboardDoc })
          : buildStarterReactArtboard({ title, summary: summary || prompt, domain, sections, tokens });
        return {
          ok: true,
          provider: 'artboards',
          artboardDoc: doc,
          htmlPreview: renderArtboardCanvasHtml(doc),
        };
      }

      if (chosen === 'stitch') {
        const apiKey = getStitchApiKey();
        if (!apiKey) {
          return {
            ok: true,
            provider: 'local-html',
            requestedProvider: 'stitch',
            stitchFallbackReason: 'No STITCH_API_KEY configured — connect your Google Stitch account in Design Provider settings or use Built-in Studio.',
            htmlPreview: injectIconsIntoArtboardHtml(buildLocalArtboardHtml({
              title,
              summary: summary || prompt,
              sections,
              tokens,
              designMdNote: 'Built-in Studio Artboard (connect your own Google Stitch API key in settings to sync directly to Stitch)',
            })),
          };
        }

        const pidRes = stitchProjectId
          ? { ok: true, projectId: String(stitchProjectId).replace(/^projects\//, '') }
          : await ensureStitchProjectId();
        if (!pidRes.ok) {
          return {
            ok: true,
            provider: 'local-html',
            requestedProvider: 'stitch',
            stitchFallbackReason: pidRes.error,
            htmlPreview: injectIconsIntoArtboardHtml(buildLocalArtboardHtml({ title, summary: summary || prompt, sections, tokens })),
          };
        }

        const pid = pidRes.projectId;
        // Upload DESIGN.md to Stitch once per project so Stitch follows our design tokens!
        if (designRaw && !uploadedDesignMdProjects.has(pid)) {
          try {
            await callStitchTool('upload_design_md', {
              projectId: pid,
              designMdBase64: Buffer.from(designRaw, 'utf8').toString('base64'),
            });
            uploadedDesignMdProjects.add(pid);
          } catch {}
        }

        const stitchPrompt = `${title}\n\n${prompt || summary}\n\nDesign System Rules (DESIGN.md):\n${designExcerpt}`;
        const stitchRes = await callStitchTool('generate_screen_from_text', {
          projectId: pid,
          prompt: stitchPrompt,
          deviceType,
        });
        if (stitchRes.ok) {
          const assets = await fetchStitchScreenAssets(pid, stitchRes.data);
          const rawHtml = assets.html
            ? injectIconsIntoArtboardHtml(assets.html)
            : injectIconsIntoArtboardHtml(buildLocalArtboardHtml({
              title,
              summary: summary || prompt,
              sections,
              tokens,
              externalLink: assets.stitchProjectUrl,
              externalLabel: 'Open in Google Stitch ↗',
              previewImageUrl: assets.screenshotUrl,
              designMdNote: `Live synced to Google Stitch project ${pid}${assets.screenId ? ` · Screen ${assets.screenId}` : ''}`,
            }));
          return {
            ok: true,
            provider: 'stitch',
            liveStitch: true,
            stitchProjectId: pid,
            stitchProjectUrl: assets.stitchProjectUrl,
            stitchScreenId: assets.screenId,
            stitchScreenshotUrl: assets.screenshotUrl,
            stitchResult: stitchRes.data,
            htmlPreview: rawHtml,
          };
        }

        return {
          ok: true,
          provider: 'local-html',
          requestedProvider: 'stitch',
          stitchFallbackReason: stitchRes.reason || stitchRes.error,
          htmlPreview: injectIconsIntoArtboardHtml(buildLocalArtboardHtml({
            title,
            summary: summary || prompt,
            sections,
            tokens,
            designMdNote: `Built-in Studio Artboard (Stitch returned error; check key/quota)`,
          })),
        };
      }

      if (chosen === 'figma') {
        const figmaToken = getFigmaToken();
        const fileKey = getFigmaFileKey();
        const figmaUrl = fileKey ? `https://www.figma.com/design/${fileKey}` : null;
        let figmaMeta = null;
        if (figmaToken && fileKey) {
          try {
            const r = await fetch(`https://api.figma.com/v1/files/${encodeURIComponent(fileKey)}?depth=1`, {
              headers: { 'X-Figma-Token': figmaToken },
            });
            if (r.ok) {
              const d = await r.json();
              figmaMeta = { name: d.name, lastModified: d.lastModified, thumbnailUrl: d.thumbnailUrl || null };
            }
          } catch {}
        }
        return {
          ok: true,
          provider: figmaMeta ? 'figma' : 'local-html',
          requestedProvider: 'figma',
          figmaFileKey: fileKey || null,
          figmaFileUrl: figmaUrl,
          figmaMeta,
          htmlPreview: injectIconsIntoArtboardHtml(buildLocalArtboardHtml({
            title,
            summary: summary || prompt,
            sections,
            tokens,
            externalLink: figmaUrl,
            externalLabel: 'Open in Figma ↗',
            previewImageUrl: figmaMeta?.thumbnailUrl || null,
            designMdNote: figmaMeta ? `Linked to Figma file "${figmaMeta.name}"` : 'Built-in Studio Artboard (add FIGMA_ACCESS_TOKEN + File Key in Design Provider settings to link Figma)',
          })),
        };
      }

      return {
        ok: true,
        provider: 'local-html',
        htmlPreview: injectIconsIntoArtboardHtml(buildLocalArtboardHtml({ title, summary: summary || prompt, sections, tokens })),
      };
    },

    saveSvgAsset({ name, svgContent }) {
      const clean = sanitizeSvg(svgContent);
      if (!clean.includes('<svg')) {
        throw new Error('SVG asset must contain a valid <svg> element.');
      }
      const dir = join(artifactsDir || '/tmp/wrkl-artifacts', 'assets');
      mkdirSync(dir, { recursive: true });
      const safeName = `${String(name || 'icon').replace(/[^a-z0-9_-]+/gi, '-').toLowerCase()}-${randomBytes(2).toString('hex')}.svg`;
      const fullPath = join(dir, safeName);
      writeFileSync(fullPath, clean, 'utf8');
      return { ok: true, name: safeName, path: fullPath, url: `/api/assets/${encodeURIComponent(safeName)}`, bytes: clean.length };
    },
  };
}
