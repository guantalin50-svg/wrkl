/**
 * wrkl Docs Artboard v1 — Zero-Dependency Embeddable Publication Reader & PDF Export Runtime.
 *
 * Architectural twin of `artboard-runtime.mjs` (Design Artboards):
 * - Zero dependency on wrkl Studio or external CDNs (renders in <15ms offline).
 * - Designed for BOTH:
 *     1) wrkl / Workloom Studio (Builder Advisories, Knowledge Brain, Product Specs/PRDs)
 *     2) Workloom CRM & Wren (`apps/web`): Wren opens generated plans, customer briefs,
 *        meeting notes, proposals, and reports directly in an interactive Doc Artboard
 *        with live streaming updates via `postMessage` and 1-click A4/Letter Print-to-PDF.
 *
 * postMessage Bridge:
 *   Host -> Artboard:
 *     { type: 'wrkl-doc:update', doc: { title?, subtitle?, markdown?, verdict?, citations?, ... } }
 *     { type: 'wrkl-doc:set-theme', mode: 'light' | 'dark' }
 *     { type: 'wrkl-doc:set-font', font: 'sans' | 'mono' }
 *     { type: 'wrkl-doc:toggle-pdf-preview', on?: boolean }
 *     { type: 'wrkl-doc:print' }
 *   Artboard -> Host:
 *     { type: 'wrkl-doc:ready', id }
 *     { type: 'wrkl-doc:citation-click', citation }
 *     { type: 'wrkl-doc:copy-md', id }
 *     { type: 'wrkl-doc:action', action, id }
 */

const escHtml = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const safeJsonForScript = (obj) => JSON.stringify(obj)
  .replace(/</g, '\\u003c')
  .replace(/>/g, '\\u003e')
  .replace(/&/g, '\\u0026')
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029');

/**
 * Normalize arbitrary doc inputs (raw Markdown string, Studio advisory, Brain node,
 * PRD artifact, or Wren CRM doc) into a canonical `DocArtboardDocument v1`.
 */
export function normalizeDocArtboard(input = {}) {
  const raw = typeof input === 'string' ? { markdown: input } : (input || {});
  const markdown = String(raw.markdown ?? raw.content ?? raw.body ?? '').trim();

  // Auto-extract title from first `# Heading` if not supplied
  let title = String(raw.title || '').trim();
  if (!title && markdown) {
    const m = markdown.match(/^#\s+(.+)$/m);
    if (m) title = m[1].trim();
  }
  if (!title) title = 'Untitled Document';

  const citations = Array.isArray(raw.citations)
    ? raw.citations.map((c) => {
        if (typeof c === 'string') return { label: c, href: /^https?:\/\//i.test(c) ? c : '', kind: /^https?:\/\//i.test(c) ? 'url' : 'file' };
        return {
          label: String(c?.label || c?.path || c?.title || c?.url || '').trim(),
          href: String(c?.href || c?.url || '').trim(),
          kind: c?.kind || (/^https?:\/\//i.test(String(c?.href || c?.url || '')) ? 'url' : 'file'),
          note: String(c?.note || c?.snippet || '').trim(),
        };
      }).filter((c) => c.label)
    : [];

  // Estimate reading time from words
  const words = markdown.split(/\s+/).filter(Boolean).length;
  const readMins = Math.max(1, Math.round(words / 220));

  const meta = Array.isArray(raw.meta) && raw.meta.length
    ? raw.meta.map((m) => ({ label: String(m.label || ''), value: String(m.value || ''), tone: m.tone || '' }))
    : [
        { label: 'Read time', value: `${readMins} min` },
        ...(citations.length ? [{ label: 'Citations', value: `${citations.length} refs` }] : []),
        { label: 'PDF Layout', value: 'A4 / Letter', tone: 'accent' },
      ];

  return {
    version: 1,
    id: String(raw.id || 'DOC-LIVE'),
    title,
    subtitle: String(raw.subtitle || raw.summary || '').trim(),
    kind: String(raw.kind || 'advisory'),
    badge: String(raw.badge || (raw.kind === 'wren_doc' ? 'WREN DOCUMENT' : raw.kind === 'prd' ? 'PRODUCT SPEC' : raw.kind === 'knowledge' ? 'KNOWLEDGE RECORD' : 'BUILDER ADVISORY')).toUpperCase(),
    scope: String(raw.scope || 'GLOBAL'),
    author: String(raw.author || 'Workloom'),
    updatedAt: String(raw.updatedAt || new Date().toISOString().slice(0, 10)),
    verdict: String(raw.verdict || '').trim(),
    killCriteria: String(raw.killCriteria || '').trim(),
    markdown,
    citations,
    meta,
    actions: Array.isArray(raw.actions) ? raw.actions : [],
    theme: {
      mode: raw.theme?.mode === 'dark' ? 'dark' : 'light',
      accent: String(raw.theme?.accent || '#4450BE'),
      money: String(raw.theme?.money || '#A8442C'),
      font: raw.theme?.font === 'mono' ? 'mono' : 'sans',
    },
  };
}

/**
 * Render a complete, self-contained HTML document for `wrkl Docs Artboard v1`.
 * Works both standalone (new browser tab / direct Print-to-PDF) and embedded
 * inside an `<iframe>` in Workloom Studio or Workloom CRM (Wren).
 */
export function renderDocArtboardHtml(input, opts = {}) {
  const doc = normalizeDocArtboard(input);
  const embed = Boolean(opts.embed);
  const autoPrint = Boolean(opts.autoPrint);
  const initialPdfPreview = Boolean(opts.pdfPreview);
  const bootPayload = safeJsonForScript({ doc, embed, autoPrint, initialPdfPreview });

  return `<!doctype html>
<html lang="en" data-theme="${escHtml(doc.theme.mode)}" data-font="${escHtml(doc.theme.font)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escHtml(doc.title)} · wrkl Docs Artboard</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600;700;800&family=IBM+Plex+Mono:wght@400;500;600&display=swap" rel="stylesheet" />
  <style>
    :root {
      --da-ground: #F5F5F7;
      --da-rail: #ECECEF;
      --da-surface: #FFFFFF;
      --da-sunken: #FBFBFD;
      --da-ink: #16181F;
      --da-body: #343746;
      --da-muted: #5D6172;
      --da-line: rgba(22, 24, 31, 0.09);
      --da-line-strong: rgba(22, 24, 31, 0.16);
      --da-accent: ${escHtml(doc.theme.accent)};
      --da-accent-soft: rgba(68, 80, 190, 0.08);
      --da-accent-border: rgba(68, 80, 190, 0.30);
      --da-money: ${escHtml(doc.theme.money)};
      --da-ok: #0F6B48;
      --da-ok-soft: rgba(15, 107, 72, 0.09);
      --da-warn: #A8442C;
      --da-warn-soft: rgba(168, 68, 44, 0.08);
      --da-chip: #EAE4DF;
      --da-code-bg: #16181F;
      --da-code-ink: #E6E8F0;
      --da-font-sans: 'Archivo', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      --da-font-mono: 'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      --da-ease: cubic-bezier(0.23, 1, 0.32, 1);
    }
    html[data-theme="dark"] {
      --da-ground: #111217;
      --da-rail: #171921;
      --da-surface: #1A1C24;
      --da-sunken: #14161D;
      --da-ink: #F2F3F7;
      --da-body: #CDD0DC;
      --da-muted: #8E93A6;
      --da-line: rgba(255, 255, 255, 0.09);
      --da-line-strong: rgba(255, 255, 255, 0.16);
      --da-accent: #7A86F2;
      --da-accent-soft: rgba(122, 134, 242, 0.14);
      --da-accent-border: rgba(122, 134, 242, 0.35);
      --da-ok: #34D399;
      --da-ok-soft: rgba(52, 211, 153, 0.12);
      --da-warn: #F59E84;
      --da-warn-soft: rgba(245, 158, 132, 0.12);
      --da-chip: rgba(234, 228, 223, 0.14);
      --da-code-bg: #0C0D12;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--da-ground);
      color: var(--da-ink);
      font-family: var(--da-font-sans);
      -webkit-font-smoothing: antialiased;
      text-rendering: optimizeLegibility;
      min-height: 100%;
    }
    html[data-font="mono"] .da-prose { font-family: var(--da-font-mono); font-size: 13.5px; }

    /* Top Sticky Artboard Header */
    .da-bar {
      position: sticky;
      top: 0;
      z-index: 40;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 20px;
      background: color-mix(in srgb, var(--da-surface) 92%, transparent);
      backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--da-line);
    }
    .da-bar-left { display: flex; align-items: center; gap: 11px; min-width: 0; }
    .da-logo {
      width: 30px; height: 30px; border-radius: 8px; flex-shrink: 0;
      background: var(--da-accent); color: #fff;
      display: flex; align-items: center; justify-content: center;
      font-weight: 800; font-size: 13px;
    }
    .da-bar-title {
      font-size: 13.5px; font-weight: 700; letter-spacing: -0.015em;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .da-bar-sub {
      font-family: var(--da-font-mono); font-size: 11px; color: var(--da-muted);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .da-bar-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }

    .da-seg {
      display: inline-flex; align-items: center; padding: 2px;
      background: var(--da-rail); border-radius: 8px;
      font-family: var(--da-font-mono); font-size: 11px;
    }
    .da-seg button {
      border: 0; background: transparent; color: var(--da-muted);
      padding: 4px 8px; border-radius: 6px; cursor: pointer; font: inherit;
      transition: all 140ms var(--da-ease);
    }
    .da-seg button.on { background: var(--da-surface); color: var(--da-ink); font-weight: 600; box-shadow: 0 1px 2px rgba(0,0,0,0.08); }

    .da-btn {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 6px 10px; border-radius: 8px;
      border: 1px solid var(--da-line-strong); background: var(--da-surface);
      color: var(--da-ink); font-size: 12px; font-weight: 600;
      font-family: var(--da-font-sans); cursor: pointer;
      transition: transform 140ms var(--da-ease), border-color 140ms var(--da-ease), background 140ms var(--da-ease);
    }
    .da-btn:hover { border-color: var(--da-accent-border); }
    .da-btn:active { transform: scale(0.98); }
    .da-btn.primary { background: var(--da-accent); color: #fff; border-color: transparent; }
    .da-btn.primary:hover { filter: brightness(1.06); }
    .da-btn.active { background: var(--da-accent-soft); color: var(--da-accent); border-color: var(--da-accent-border); }
    .da-ico { width: 14px; height: 14px; stroke: currentColor; fill: none; stroke-width: 1.85; stroke-linecap: round; stroke-linejoin: round; }

    /* Main Workspace Layout */
    .da-shell {
      max-width: 1140px;
      margin: 0 auto;
      padding: 26px 24px 64px;
      display: grid;
      grid-template-columns: minmax(0, 1fr) 248px;
      gap: 24px;
      align-items: start;
      transition: max-width 240ms var(--da-ease);
    }
    body.is-pdf-sheet { background: #DCDFE6; }
    html[data-theme="dark"] body.is-pdf-sheet { background: #0A0B0F; }
    body.is-pdf-sheet .da-shell {
      max-width: 820px;
      grid-template-columns: minmax(0, 1fr);
      padding-top: 24px;
    }
    body.is-pdf-sheet .da-aside { display: none; }
    body.is-pdf-sheet .da-sheet {
      border-radius: 2px;
      padding: 48px 56px;
      box-shadow: 0 22px 48px rgba(15, 23, 42, 0.16);
    }

    /* 68ch Publication Sheet */
    .da-sheet {
      background: var(--da-surface);
      border: 1px solid var(--da-line);
      border-radius: 16px;
      padding: 36px 42px;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
      min-width: 0;
    }
    .da-head-meta {
      display: flex; align-items: center; justify-content: space-between;
      flex-wrap: wrap; gap: 8px;
      padding-bottom: 14px; margin-bottom: 20px;
      border-bottom: 1px solid var(--da-line);
      font-family: var(--da-font-mono); font-size: 11px; color: var(--da-muted);
    }
    .da-badges { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .da-pill {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 3px 8px; border-radius: 6px;
      font-family: var(--da-font-mono); font-size: 10.5px; font-weight: 600;
      letter-spacing: 0.02em;
    }
    .da-pill.accent { background: var(--da-accent-soft); color: var(--da-accent); }
    .da-pill.ok { background: var(--da-ok-soft); color: var(--da-ok); }
    .da-pill.neutral { background: var(--da-rail); color: var(--da-body); }

    .da-title {
      margin: 0 0 8px;
      font-size: clamp(24px, 3vw, 31px);
      font-weight: 800;
      letter-spacing: -0.028em;
      line-height: 1.15;
      color: var(--da-ink);
    }
    .da-subtitle {
      margin: 0 0 24px;
      font-size: 15px;
      line-height: 1.6;
      color: var(--da-muted);
      max-width: 64ch;
    }

    /* Verdict & Kill-Criteria Callouts */
    .da-callout {
      border-radius: 12px;
      padding: 15px 18px;
      margin: 0 0 24px;
      border: 1px solid var(--da-accent-border);
      background: var(--da-accent-soft);
      break-inside: avoid;
    }
    .da-callout.warn { border-color: rgba(168, 68, 44, 0.30); background: var(--da-warn-soft); }
    .da-callout.ok { border-color: rgba(15, 107, 72, 0.30); background: var(--da-ok-soft); }
    .da-callout-label {
      display: flex; align-items: center; gap: 7px;
      font-family: var(--da-font-mono); font-size: 11px; font-weight: 700;
      letter-spacing: 0.04em; text-transform: uppercase;
      color: var(--da-accent); margin-bottom: 6px;
    }
    .da-callout.warn .da-callout-label { color: var(--da-warn); }
    .da-callout.ok .da-callout-label { color: var(--da-ok); }
    .da-callout-body { font-size: 14px; line-height: 1.62; color: var(--da-ink); }

    /* Editorial Prose */
    .da-prose {
      font-size: 14.75px;
      line-height: 1.72;
      color: var(--da-body);
      max-width: 72ch;
    }
    .da-prose h1 { font-size: 24px; font-weight: 800; letter-spacing: -0.022em; color: var(--da-ink); margin: 32px 0 12px; line-height: 1.25; scroll-margin-top: 76px; }
    .da-prose h2 { font-size: 18.5px; font-weight: 700; letter-spacing: -0.018em; color: var(--da-ink); margin: 30px 0 10px; padding-bottom: 6px; border-bottom: 1px solid var(--da-line); line-height: 1.3; scroll-margin-top: 76px; }
    .da-prose h3 { font-size: 15.5px; font-weight: 700; color: var(--da-ink); margin: 22px 0 8px; scroll-margin-top: 76px; }
    .da-prose h4 { font-size: 13.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--da-muted); margin: 18px 0 6px; scroll-margin-top: 76px; }
    .da-prose p { margin: 0 0 14px; }
    .da-prose strong { color: var(--da-ink); font-weight: 700; }
    .da-prose a { color: var(--da-accent); text-decoration: none; border-bottom: 1px solid var(--da-accent-border); }
    .da-prose a:hover { border-bottom-color: var(--da-accent); }
    .da-prose ul, .da-prose ol { margin: 0 0 16px; padding-left: 22px; }
    .da-prose li { margin-bottom: 6px; }
    .da-prose li.da-task { list-style: none; margin-left: -18px; display: flex; align-items: baseline; gap: 8px; }
    .da-prose hr { border: 0; border-top: 1px solid var(--da-line); margin: 24px 0; }
    .da-prose blockquote {
      margin: 0 0 18px; padding: 10px 16px;
      border-left: 3px solid var(--da-accent);
      background: var(--da-sunken);
      border-radius: 0 10px 10px 0;
      color: var(--da-ink);
    }
    .da-prose blockquote p:last-child { margin-bottom: 0; }
    .da-prose code {
      font-family: var(--da-font-mono);
      font-size: 0.86em;
      padding: 2px 6px;
      border-radius: 5px;
      background: var(--da-rail);
      color: var(--da-ink);
      border: 1px solid var(--da-line);
    }
    .da-file-chip {
      display: inline-flex; align-items: center; gap: 4px;
      font-family: var(--da-font-mono); font-size: 0.84em; font-weight: 500;
      padding: 1px 7px; border-radius: 5px;
      background: var(--da-accent-soft); color: var(--da-accent);
      border: 1px solid var(--da-accent-border);
      cursor: pointer; text-decoration: none;
      transition: background 120ms var(--da-ease);
    }
    .da-file-chip:hover { background: rgba(68, 80, 190, 0.16); }

    /* Code Blocks */
    .da-code-wrap {
      margin: 0 0 18px;
      border-radius: 12px;
      background: var(--da-code-bg);
      color: var(--da-code-ink);
      overflow: hidden;
      border: 1px solid rgba(255,255,255,0.08);
      break-inside: avoid;
    }
    .da-code-head {
      display: flex; align-items: center; justify-content: space-between;
      padding: 7px 14px;
      border-bottom: 1px solid rgba(255,255,255,0.09);
      font-family: var(--da-font-mono); font-size: 11px; color: #9BA0B5;
    }
    .da-code-copy {
      background: rgba(255,255,255,0.08); border: 0; color: #E6E8F0;
      font-family: var(--da-font-mono); font-size: 10.5px;
      padding: 3px 8px; border-radius: 5px; cursor: pointer;
    }
    .da-code-copy:hover { background: rgba(255,255,255,0.16); }
    .da-code-wrap pre {
      margin: 0; padding: 14px 16px; overflow-x: auto;
      font-family: var(--da-font-mono); font-size: 12.2px; line-height: 1.62;
    }
    .da-code-wrap code { background: transparent; border: 0; padding: 0; color: inherit; font-size: inherit; }

    /* Tables */
    .da-table-wrap {
      margin: 0 0 20px;
      border: 1px solid var(--da-line);
      border-radius: 12px;
      overflow-x: auto;
      break-inside: avoid;
    }
    .da-prose table { width: 100%; border-collapse: collapse; font-size: 13px; }
    .da-prose th {
      background: var(--da-sunken);
      text-align: left;
      padding: 10px 13px;
      font-family: var(--da-font-mono); font-size: 11px; font-weight: 600;
      text-transform: uppercase; letter-spacing: 0.04em; color: var(--da-muted);
      border-bottom: 1px solid var(--da-line);
    }
    .da-prose td {
      padding: 10px 13px;
      border-bottom: 1px solid var(--da-line);
      vertical-align: top;
      line-height: 1.5;
    }
    .da-prose tr:last-child td { border-bottom: 0; }

    /* Sticky Right Rail (TOC + Meta + Citations) */
    .da-aside {
      position: sticky;
      top: 72px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .da-card {
      background: var(--da-surface);
      border: 1px solid var(--da-line);
      border-radius: 14px;
      padding: 14px 15px;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
    }
    .da-card-label {
      font-family: var(--da-font-mono); font-size: 10.5px; font-weight: 600;
      text-transform: uppercase; letter-spacing: 0.05em; color: var(--da-muted);
      margin-bottom: 10px;
    }
    .da-toc { display: flex; flex-direction: column; gap: 2px; max-height: 300px; overflow-y: auto; }
    .da-toc a {
      display: block; flex-shrink: 0; text-decoration: none; color: var(--da-body);
      font-size: 12.5px; line-height: 1.38; padding: 6px 9px; border-radius: 7px;
      transition: all 140ms var(--da-ease);
    }
    .da-toc a.lvl-3 { padding-left: 18px; font-size: 12px; color: var(--da-muted); }
    .da-toc a:hover { background: var(--da-ground); color: var(--da-ink); }
    .da-toc a.on { background: var(--da-accent-soft); color: var(--da-accent); font-weight: 600; }

    .da-kv {
      margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--da-line);
      display: flex; flex-direction: column; gap: 6px;
      font-family: var(--da-font-mono); font-size: 11.5px;
    }
    .da-kv-row { display: flex; justify-content: space-between; gap: 8px; }
    .da-kv-row span:first-child { color: var(--da-muted); }
    .da-kv-row span:last-child { font-weight: 600; color: var(--da-ink); }
    .da-kv-row.tone-accent span:last-child { color: var(--da-accent); }
    .da-kv-row.tone-ok span:last-child { color: var(--da-ok); }
    .da-kv-row.tone-money span:last-child { color: var(--da-money); }

    .da-cite-list { display: flex; flex-direction: column; gap: 6px; max-height: 240px; overflow-y: auto; }
    .da-cite-item {
      display: block; flex-shrink: 0; font-family: var(--da-font-mono); font-size: 11px;
      color: var(--da-accent); text-decoration: none;
      padding: 5px 8px; border-radius: 7px; background: var(--da-sunken);
      border: 1px solid var(--da-line);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      cursor: pointer; text-align: left;
    }
    .da-cite-item:hover { border-color: var(--da-accent-border); background: var(--da-accent-soft); }

    @media (max-width: 900px) {
      .da-shell { grid-template-columns: minmax(0, 1fr); padding: 14px 12px 48px; }
      .da-sheet { padding: 22px 18px; border-radius: 12px; }
      .da-aside { position: static; }
    }

    /* True Publication A4/Letter Print-to-PDF Stylesheet */
    @page { size: A4; margin: 16mm 15mm 18mm; }
    @media print {
      html, body { background: #FFFFFF !important; color: #111111 !important; }
      .da-bar, .da-aside, .da-code-copy { display: none !important; }
      .da-shell { display: block !important; max-width: none !important; padding: 0 !important; margin: 0 !important; }
      .da-sheet { border: 0 !important; box-shadow: none !important; padding: 0 !important; border-radius: 0 !important; }
      .da-prose { max-width: none !important; font-size: 10.5pt !important; line-height: 1.55 !important; color: #16181F !important; }
      .da-title { font-size: 20pt !important; }
      .da-prose h2, .da-prose h3 { page-break-after: avoid; break-after: avoid; }
      .da-callout, .da-code-wrap, .da-table-wrap, blockquote { page-break-inside: avoid; break-inside: avoid; }
      .da-code-wrap { background: #F5F6FA !important; color: #16181F !important; border: 1px solid #D4D7E2 !important; }
      .da-code-head { color: #5D6172 !important; border-bottom-color: #D4D7E2 !important; }
      a { color: #16181F !important; text-decoration: none !important; border-bottom: 0 !important; }
    }
  </style>
</head>
<body>
  <header class="da-bar" id="da-bar">
    <div class="da-bar-left">
      <div class="da-logo" aria-hidden="true">W</div>
      <div style="min-width:0">
        <div class="da-bar-title" id="da-bar-title"></div>
        <div class="da-bar-sub" id="da-bar-sub"></div>
      </div>
    </div>
    <div class="da-bar-actions">
      <div class="da-seg" role="group" aria-label="Font family">
        <button type="button" id="da-font-sans" class="on">Sans</button>
        <button type="button" id="da-font-mono">Mono</button>
      </div>
      <button type="button" class="da-btn active" id="da-btn-cites" title="Toggle citations sidebar">Citations</button>
      <button type="button" class="da-btn" id="da-btn-copy">Copy MD</button>
      <button type="button" class="da-btn" id="da-btn-dl" title="Download Markdown">.md</button>
      <button type="button" class="da-btn" id="da-btn-theme" title="Toggle Light/Dark">Theme</button>
      <button type="button" class="da-btn" id="da-btn-pdf-view" title="Preview A4 publication sheet">A4 Sheet</button>
      <button type="button" class="da-btn primary" id="da-btn-print" title="Print or Save as PDF">
        <svg class="da-ico" viewBox="0 0 24 24"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
        Print / PDF
      </button>
    </div>
  </header>

  <main class="da-shell">
    <article class="da-sheet" id="da-sheet">
      <div class="da-head-meta">
        <div class="da-badges" id="da-badges"></div>
        <div id="da-meta-right"></div>
      </div>
      <h1 class="da-title" id="da-title"></h1>
      <p class="da-subtitle" id="da-subtitle"></p>
      <div id="da-verdict-slot"></div>
      <div class="da-prose" id="da-prose"></div>
      <div id="da-kill-slot" style="margin-top:24px"></div>
    </article>

    <aside class="da-aside" id="da-aside">
      <div class="da-card">
        <div class="da-card-label">On This Document</div>
        <nav class="da-toc" id="da-toc"></nav>
        <div class="da-kv" id="da-kv"></div>
      </div>
      <div class="da-card" id="da-cite-card" style="display:none">
        <div class="da-card-label" id="da-cite-label">Cited Files &amp; Sources</div>
        <div class="da-cite-list" id="da-cite-list"></div>
      </div>
    </aside>
  </main>

  <script>
    (() => {
      const BOOT = ${bootPayload};
      let doc = BOOT.doc;
      let showCitations = true;

      const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const slugify = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sec';
      const postHost = (msg) => { try { window.parent?.postMessage(msg, '*'); } catch {} };

      function renderInline(raw) {
        let s = esc(raw);
        // Inline code + clickable file:line chips
        s = s.replace(/\`([^\`]+)\`/g, (_, code) => {
          if (/^[A-Za-z0-9_./-]+\.(?:ts|tsx|js|jsx|mjs|cjs|css|html|json|md|sql|py|sh)(?::\d+(?:-\d+)?)?$/.test(code.trim())) {
            return '<button type="button" class="da-file-chip" data-cite="' + esc(code.trim()) + '">' + code + '</button>';
          }
          return '<code>' + code + '</code>';
        });
        // Markdown links [label](url)
        s = s.replace(/\\[([^\\]]+)\\]\\((https?:\\/\\/[^\\s)]+)\\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
        // Bold + italic + strikethrough
        s = s.replace(/\\*\\*([^*]+)\\*\\*/g, '<strong>$1</strong>');
        s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
        s = s.replace(/\\*([^*]+)\\*/g, '<em>$1</em>');
        s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
        return s;
      }

      function parseMarkdown(md) {
        const lines = String(md || '').replace(/\\r\\n/g, '\\n').split('\\n');
        const out = [];
        const headings = [];
        const usedSlugs = new Set();
        let i = 0;

        const nextSlug = (txt) => {
          let base = slugify(txt);
          let slug = base;
          let n = 2;
          while (usedSlugs.has(slug)) { slug = base + '-' + (n++); }
          usedSlugs.add(slug);
          return slug;
        };

        const isTableSep = (line) => /^\\s*\\|?\\s*:?-{3,}:?\\s*(\\|\\s*:?-{3,}:?\\s*)+\\|?\\s*$/.test(line || '');

        while (i < lines.length) {
          const line = lines[i];

          // Fenced code blocks
          const fence = line.match(/^\\s*\`\`\`([A-Za-z0-9_+-]*)(.*)$/);
          if (fence) {
            const lang = (fence[1] || 'text').trim();
            const buf = [];
            i++;
            while (i < lines.length && !/^\\s*\`\`\`\\s*$/.test(lines[i])) {
              buf.push(lines[i]);
              i++;
            }
            if (i < lines.length) i++;
            const codeText = buf.join('\\n');
            out.push(
              '<div class="da-code-wrap"><div class="da-code-head"><span>' + esc(lang) + '</span>'
              + '<button type="button" class="da-code-copy" data-code="' + esc(encodeURIComponent(codeText)) + '">Copy</button></div>'
              + '<pre><code>' + esc(codeText) + '</code></pre></div>'
            );
            continue;
          }

          // Blank line
          if (!line.trim()) { i++; continue; }

          // Horizontal rule
          if (/^\\s*(?:---+|\\*\\*\\*+|___+)\\s*$/.test(line)) {
            out.push('<hr />');
            i++;
            continue;
          }

          // Headings
          const hm = line.match(/^(#{1,4})\\s+(.+)$/);
          if (hm) {
            const lvl = hm[1].length;
            const text = hm[2].trim();
            // Skip duplicate H1 if it matches document title at top
            if (lvl === 1 && out.length === 0 && text.toLowerCase() === doc.title.toLowerCase()) {
              i++;
              continue;
            }
            const slug = nextSlug(text);
            if (lvl <= 3) headings.push({ id: slug, level: lvl, text });
            out.push('<h' + lvl + ' id="' + slug + '">' + renderInline(text) + '</h' + lvl + '>');
            i++;
            continue;
          }

          // GFM Tables
          if (line.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
            const splitRow = (r) => r.trim().replace(/^\\|/, '').replace(/\\|$/, '').split('|').map((c) => c.trim());
            const headers = splitRow(line);
            i += 2;
            const rows = [];
            while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
              rows.push(splitRow(lines[i]));
              i++;
            }
            out.push(
              '<div class="da-table-wrap"><table><thead><tr>'
              + headers.map((h) => '<th>' + renderInline(h) + '</th>').join('')
              + '</tr></thead><tbody>'
              + rows.map((r) => '<tr>' + headers.map((_, ci) => '<td>' + renderInline(r[ci] || '') + '</td>').join('') + '</tr>').join('')
              + '</tbody></table></div>'
            );
            continue;
          }

          // Blockquotes & GitHub-style alerts (> [!VERDICT], > [!WARNING], > [!NOTE])
          if (/^\\s*>/.test(line)) {
            const qLines = [];
            while (i < lines.length && /^\\s*>/.test(lines[i])) {
              qLines.push(lines[i].replace(/^\\s*>\\s?/, ''));
              i++;
            }
            const first = qLines[0] || '';
            const alertMatch = first.match(/^\\[!(VERDICT|IMPORTANT|NOTE|TIP|WARNING|CAUTION)\\]\\s*(.*)$/i);
            if (alertMatch) {
              const kind = alertMatch[1].toUpperCase();
              const tone = (kind === 'WARNING' || kind === 'CAUTION') ? 'warn' : (kind === 'TIP' ? 'ok' : '');
              const bodyText = [alertMatch[2], ...qLines.slice(1)].filter(Boolean).join('\\n');
              out.push('<div class="da-callout ' + tone + '"><div class="da-callout-label">' + esc(kind) + '</div><div class="da-callout-body">' + renderInline(bodyText).replace(/\\n/g, '<br />') + '</div></div>');
            } else {
              out.push('<blockquote><p>' + renderInline(qLines.join('\\n')).replace(/\\n/g, '<br />') + '</p></blockquote>');
            }
            continue;
          }

          // Unordered & task lists
          if (/^\\s*[-*+]\\s+/.test(line)) {
            const items = [];
            while (i < lines.length && /^\\s*[-*+]\\s+/.test(lines[i])) {
              const rawItem = lines[i].replace(/^\\s*[-*+]\\s+/, '');
              const tm = rawItem.match(/^\\[([ xX])\\]\\s+(.*)$/);
              if (tm) {
                const checked = tm[1].toLowerCase() === 'x';
                items.push('<li class="da-task"><input type="checkbox" disabled ' + (checked ? 'checked' : '') + ' /><span>' + renderInline(tm[2]) + '</span></li>');
              } else {
                items.push('<li>' + renderInline(rawItem) + '</li>');
              }
              i++;
            }
            out.push('<ul>' + items.join('') + '</ul>');
            continue;
          }

          // Ordered lists
          if (/^\\s*\\d+\\.\\s+/.test(line)) {
            const items = [];
            while (i < lines.length && /^\\s*\\d+\\.\\s+/.test(lines[i])) {
              items.push('<li>' + renderInline(lines[i].replace(/^\\s*\\d+\\.\\s+/, '')) + '</li>');
              i++;
            }
            out.push('<ol>' + items.join('') + '</ol>');
            continue;
          }

          // Paragraph
          const pLines = [];
          while (i < lines.length && lines[i].trim() && !/^(#{1,4}\\s|\\s*\`\`\`|\\s*>|\\s*[-*+]\\s+|\\s*\\d+\\.\\s+|\\s*(?:---+|\\*\\*\\*+|___+)\\s*$)/.test(lines[i])) {
            if (lines[i].includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) break;
            pLines.push(lines[i]);
            i++;
          }
          out.push('<p>' + renderInline(pLines.join(' ')) + '</p>');
        }

        return { html: out.join('\\n'), headings };
      }

      function renderDoc() {
        document.title = doc.title + ' · wrkl Docs Artboard';
        document.getElementById('da-bar-title').textContent = doc.title;
        document.getElementById('da-bar-sub').textContent = [doc.id, doc.author, doc.updatedAt, doc.citations?.length ? (doc.citations.length + ' citations') : ''].filter(Boolean).join(' · ');

        const badgesEl = document.getElementById('da-badges');
        badgesEl.innerHTML = ''
          + '<span class="da-pill accent">' + esc(doc.badge || 'DOCUMENT') + '</span>'
          + '<span class="da-pill ' + (doc.scope === 'GLOBAL' ? 'neutral' : 'ok') + '">SCOPE: ' + esc(doc.scope || 'GLOBAL') + '</span>';
        document.getElementById('da-meta-right').textContent = [doc.author, doc.updatedAt].filter(Boolean).join(' · ');

        document.getElementById('da-title').textContent = doc.title;
        const subEl = document.getElementById('da-subtitle');
        subEl.textContent = doc.subtitle || '';
        subEl.style.display = doc.subtitle ? '' : 'none';

        const verdictSlot = document.getElementById('da-verdict-slot');
        verdictSlot.innerHTML = doc.verdict
          ? '<div class="da-callout"><div class="da-callout-label">VERDICT · ANSWER FIRST</div><div class="da-callout-body">' + renderInline(doc.verdict) + '</div></div>'
          : '';

        const { html, headings } = parseMarkdown(doc.markdown || '_Empty document._');
        const proseEl = document.getElementById('da-prose');
        proseEl.innerHTML = html;

        const killSlot = document.getElementById('da-kill-slot');
        killSlot.innerHTML = doc.killCriteria
          ? '<div class="da-callout warn"><div class="da-callout-label">VERIFICATION GATE &amp; KILL CRITERIA</div><div class="da-callout-body">' + renderInline(doc.killCriteria) + '</div></div>'
          : '';

        // Outline TOC
        const tocEl = document.getElementById('da-toc');
        tocEl.innerHTML = headings.length
          ? headings.map((h, idx) => '<a href="#' + h.id + '" class="lvl-' + h.level + (idx === 0 ? ' on' : '') + '" data-toc-id="' + h.id + '">' + esc(h.text) + '</a>').join('')
          : '<div style="font-size:12px;color:var(--da-muted)">Single-section document</div>';

        // Meta KV
        const kvEl = document.getElementById('da-kv');
        kvEl.innerHTML = (doc.meta || []).map((m) =>
          '<div class="da-kv-row ' + (m.tone ? 'tone-' + esc(m.tone) : '') + '"><span>' + esc(m.label) + '</span><span>' + esc(m.value) + '</span></div>'
        ).join('');

        // Citations Card
        const citeCard = document.getElementById('da-cite-card');
        const citeList = document.getElementById('da-cite-list');
        if (doc.citations?.length && showCitations) {
          citeCard.style.display = '';
          document.getElementById('da-cite-label').textContent = 'Cited Files & Sources (' + doc.citations.length + ')';
          citeList.innerHTML = doc.citations.map((c, idx) =>
            c.href
              ? '<a class="da-cite-item" href="' + esc(c.href) + '" target="_blank" rel="noopener noreferrer" title="' + esc(c.label) + '">' + esc(c.label) + '</a>'
              : '<button type="button" class="da-cite-item" data-cite-idx="' + idx + '" title="' + esc(c.label) + '">' + esc(c.label) + '</button>'
          ).join('');
        } else {
          citeCard.style.display = 'none';
        }

        // Bind inline code copy & file citation clicks
        proseEl.querySelectorAll('.da-code-copy').forEach((btn) => {
          btn.onclick = async () => {
            const txt = decodeURIComponent(btn.dataset.code || '');
            try { await navigator.clipboard.writeText(txt); } catch {}
            btn.textContent = 'Copied';
            setTimeout(() => { btn.textContent = 'Copy'; }, 1400);
          };
        });
        proseEl.querySelectorAll('.da-file-chip').forEach((btn) => {
          btn.onclick = () => postHost({ type: 'wrkl-doc:citation-click', id: doc.id, citation: { label: btn.dataset.cite, kind: 'file' } });
        });
        citeList.querySelectorAll('button[data-cite-idx]').forEach((btn) => {
          btn.onclick = () => {
            const c = doc.citations[Number(btn.dataset.citeIdx)];
            if (c) postHost({ type: 'wrkl-doc:citation-click', id: doc.id, citation: c });
          };
        });

        // Scroll-spy for TOC
        const tocLinks = [...tocEl.querySelectorAll('a[data-toc-id]')];
        if (tocLinks.length && 'IntersectionObserver' in window) {
          const obs = new IntersectionObserver((entries) => {
            for (const e of entries) {
              if (e.isIntersecting) {
                tocLinks.forEach((a) => a.classList.toggle('on', a.dataset.tocId === e.target.id));
              }
            }
          }, { rootMargin: '-15% 0px -70% 0px' });
          headings.forEach((h) => {
            const el = document.getElementById(h.id);
            if (el) obs.observe(el);
          });
        }
      }

      // Toolbar Controls
      const setFont = (f) => {
        document.documentElement.dataset.font = f;
        document.getElementById('da-font-sans').classList.toggle('on', f !== 'mono');
        document.getElementById('da-font-mono').classList.toggle('on', f === 'mono');
      };
      document.getElementById('da-font-sans').onclick = () => setFont('sans');
      document.getElementById('da-font-mono').onclick = () => setFont('mono');

      document.getElementById('da-btn-cites').onclick = (e) => {
        showCitations = !showCitations;
        e.currentTarget.classList.toggle('active', showCitations);
        renderDoc();
      };

      document.getElementById('da-btn-copy').onclick = async (e) => {
        const btn = e.currentTarget;
        const fullMd = '# ' + doc.title + '\\n\\n' + (doc.verdict ? '> [!VERDICT] ' + doc.verdict + '\\n\\n' : '') + (doc.markdown || '');
        try { await navigator.clipboard.writeText(fullMd); } catch {}
        postHost({ type: 'wrkl-doc:copy-md', id: doc.id });
        btn.textContent = 'Copied ✓';
        setTimeout(() => { btn.textContent = 'Copy MD'; }, 1600);
      };

      document.getElementById('da-btn-dl').onclick = () => {
        const fullMd = '# ' + doc.title + '\\n\\n' + (doc.verdict ? '> [!VERDICT] ' + doc.verdict + '\\n\\n' : '') + (doc.markdown || '');
        const blob = new Blob([fullMd], { type: 'text/markdown;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = slugify(doc.title) + '.md';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      };

      document.getElementById('da-btn-theme').onclick = () => {
        const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset.theme = next;
      };

      const togglePdfSheet = (force) => {
        const next = typeof force === 'boolean' ? force : !document.body.classList.contains('is-pdf-sheet');
        document.body.classList.toggle('is-pdf-sheet', next);
        document.getElementById('da-btn-pdf-view').classList.toggle('active', next);
      };
      document.getElementById('da-btn-pdf-view').onclick = () => togglePdfSheet();
      document.getElementById('da-btn-print').onclick = () => window.print();

      // Host postMessage Bridge (for Wren & Workloom CRM live updates!)
      window.addEventListener('message', (ev) => {
        const msg = ev?.data;
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'wrkl-doc:update' && msg.doc) {
          doc = Object.assign({}, doc, msg.doc);
          renderDoc();
        } else if (msg.type === 'wrkl-doc:set-theme' && (msg.mode === 'light' || msg.mode === 'dark')) {
          document.documentElement.dataset.theme = msg.mode;
        } else if (msg.type === 'wrkl-doc:set-font' && (msg.font === 'sans' || msg.font === 'mono')) {
          setFont(msg.font);
        } else if (msg.type === 'wrkl-doc:toggle-pdf-preview') {
          togglePdfSheet(typeof msg.on === 'boolean' ? msg.on : undefined);
        } else if (msg.type === 'wrkl-doc:print') {
          window.print();
        }
      });

      if (BOOT.initialPdfPreview) togglePdfSheet(true);
      setFont(doc.theme?.font || 'sans');
      renderDoc();
      postHost({ type: 'wrkl-doc:ready', id: doc.id });
      if (BOOT.autoPrint) setTimeout(() => window.print(), 350);
    })();
  </script>
</body>
</html>`;
}
