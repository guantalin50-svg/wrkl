/**
 * Dept 2: Pluggable UI/UX & Graphics DesignProvider Adapter (Shared 80/20 Core).
 *
 * Supports:
 *  - v1 Default: Google Stitch MCP (`https://stitch.googleapis.com/mcp`, X-Goog-Api-Key)
 *    Exposes list_projects, create_project, generate_screen_from_text, edit_screens,
 *    fetch_screen_code, fetch_screen_image, extract_design_context.
 *  - v2 Ready:   Figma MCP (`https://mcp.figma.com/mcp`, FIGMA_ACCESS_TOKEN)
 *  - Zero-Key:   LocalArtboardProvider — generates DESIGN.md-bound interactive HTML/CSS
 *    artboards & sanitized SVG icons/empty-state art so open-source wrkl works offline.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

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
    font: "Archivo, system-ui, -apple-system, 'Segoe UI', sans-serif",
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

export function buildLocalArtboardHtml({ title, summary = '', sections = [], tokens = {}, designMdNote = '' }) {
  const t = { ...extractDesignTokensFromMd(null), ...tokens };
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cards = (sections.length ? sections : [
    { heading: 'Primary User Flow', copy: summary || 'Interactive artboard bound to DESIGN.md tokens.' },
    { heading: 'Empty & Loading States', copy: 'Explicit loading skeleton, clear empty state copy, and one primary CTA.' },
    { heading: 'Error & Recovery', copy: 'Plain-language error banner with single-click retry (never raw JSON or stack traces).' },
  ]).map((sec) => `
    <article class="card">
      <h3>${esc(sec.heading || sec.title || 'Section')}</h3>
      <p>${esc(sec.copy || sec.body || '')}</p>
      ${sec.cta ? `<button class="btn" type="button">${esc(sec.cta)}</button>` : ''}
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
  .frame { display: grid; grid-template-columns: 220px 1fr; min-height: 100vh; }
  .rail { background: var(--rail); padding: 20px 16px; border-right: 1px solid #1A1C2414; }
  .rail h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .06em; color: var(--dim); margin: 0 0 14px; }
  .nav-item { padding: 8px 10px; border-radius: 8px; font-size: 14px; margin-bottom: 4px; color: var(--body); }
  .nav-item.active { background: var(--panel); color: var(--action); font-weight: 600; }
  .main { padding: 28px 32px; max-width: 1040px; }
  .eyebrow { font-family: ${t.mono}; font-size: 11px; text-transform: uppercase; color: var(--action); letter-spacing: .08em; }
  h1 { font-size: 24px; margin: 6px 0 8px; }
  .lead { color: var(--body); font-size: 14px; margin: 0 0 22px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; }
  .card { background: var(--panel); border: 1px solid #1A1C2414; border-radius: 12px; padding: 18px; }
  .card h3 { font-size: 16px; margin: 0 0 8px; }
  .card p { font-size: 13px; color: var(--body); margin: 0 0 12px; }
  .btn { background: var(--action); color: #fff; border: 0; border-radius: 8px; padding: 8px 14px; font-size: 13px; font-weight: 500; cursor: pointer; }
  .meta { margin-top: 24px; font-family: ${t.mono}; font-size: 11px; color: var(--dim); }
  @media (max-width: 720px) { .frame { grid-template-columns: 1fr; } .rail { border-right: 0; border-bottom: 1px solid #1A1C2414; } }
</style>
</head>
<body>
  <div class="frame">
    <aside class="rail">
      <h2>Design System Preview</h2>
      <div class="nav-item active">${esc(title)}</div>
      <div class="nav-item">Empty State</div>
      <div class="nav-item">Mobile View</div>
      <div class="nav-item">Error Recovery</div>
    </aside>
    <main class="main">
      <div class="eyebrow">DESIGN.md Bound Artboard</div>
      <h1>${esc(title)}</h1>
      <p class="lead">${esc(summary)}</p>
      <section class="grid">${cards}</section>
      <div class="meta">${esc(designMdNote || 'Generated by wrkl DesignProvider · Responsive Desktop + Mobile')}</div>
    </main>
  </div>
</body>
</html>`;
}

export function createDesignProvider({ config, repoDir, artifactsDir } = {}) {
  const dpCfg = config?.designProvider || { provider: 'stitch' };
  const provider = String(dpCfg.provider || 'stitch').toLowerCase();
  const stitchCfg = dpCfg.stitch || { endpoint: 'https://stitch.googleapis.com/mcp', apiKeyEnv: 'STITCH_API_KEY', projectIdEnv: 'STITCH_PROJECT_ID' };
  const figmaCfg = dpCfg.figma || { endpoint: 'https://mcp.figma.com/mcp', apiKeyEnv: 'FIGMA_ACCESS_TOKEN' };
  const designMdPath = repoDir ? join(repoDir, config?.contracts?.designSystemPath || 'DESIGN.md') : null;

  async function callStitchTool(toolName, args = {}) {
    const apiKey = process.env[stitchCfg.apiKeyEnv || 'STITCH_API_KEY'] || '';
    if (!apiKey) {
      return {
        ok: false,
        fallbackAvailable: true,
        provider: 'stitch',
        reason: `Set ${stitchCfg.apiKeyEnv || 'STITCH_API_KEY'} (from stitch.withgoogle.com -> Stitch Settings -> API Keys) to call Google Stitch MCP live.`,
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
    if (!res.ok || parsed.error) {
      return { ok: false, provider: 'stitch', httpStatus: res.status, error: parsed.error || parsed };
    }
    return { ok: true, provider: 'stitch', result: parsed.result || parsed };
  }

  return {
    getStatus() {
      const stitchKeySet = Boolean(process.env[stitchCfg.apiKeyEnv || 'STITCH_API_KEY']);
      const figmaKeySet = Boolean(process.env[figmaCfg.apiKeyEnv || 'FIGMA_ACCESS_TOKEN']);
      return {
        activeProvider: provider,
        supportedProviders: ['stitch', 'figma', 'local-html'],
        designMdPresent: Boolean(designMdPath && existsSync(designMdPath)),
        designMdPath: designMdPath || 'DESIGN.md',
        stitch: {
          endpoint: stitchCfg.endpoint,
          apiKeyEnv: stitchCfg.apiKeyEnv,
          configured: stitchKeySet,
        },
        figma: {
          endpoint: figmaCfg.endpoint,
          apiKeyEnv: figmaCfg.apiKeyEnv,
          configured: figmaKeySet,
          phase: 'v2-ready',
        },
      };
    },

    async callStitch(toolName, args = {}) {
      return callStitchTool(toolName, args);
    },

    async generateArtboard({ title, prompt, summary = '', sections = [], providerOverride = null, stitchProjectId = null } = {}) {
      const chosen = String(providerOverride || provider).toLowerCase();
      const tokens = extractDesignTokensFromMd(designMdPath);
      const designExcerpt = designMdPath && existsSync(designMdPath)
        ? readFileSync(designMdPath, 'utf8').slice(0, 2000)
        : '';

      if (chosen === 'stitch') {
        const pid = stitchProjectId || process.env[stitchCfg.projectIdEnv || 'STITCH_PROJECT_ID'];
        const stitchPrompt = `${title}\n\n${prompt || summary}\n\nDesign system rules (DESIGN.md):\n${designExcerpt}`;
        const stitchRes = await callStitchTool('generate_screen_from_text', {
          ...(pid ? { projectId: pid } : {}),
          prompt: stitchPrompt,
        });
        if (stitchRes.ok) {
          return {
            ok: true,
            provider: 'stitch',
            liveStitch: true,
            stitchResult: stitchRes.result,
            htmlPreview: buildLocalArtboardHtml({
              title,
              summary: summary || prompt,
              sections,
              tokens,
              designMdNote: 'Generated via Google Stitch MCP + DESIGN.md',
            }),
          };
        }
        // Graceful fallback to DESIGN.md-bound interactive HTML artboard when Stitch key is unset
        return {
          ok: true,
          provider: 'local-html',
          requestedProvider: 'stitch',
          stitchFallbackReason: stitchRes.reason || stitchRes.error,
          htmlPreview: buildLocalArtboardHtml({
            title,
            summary: summary || prompt,
            sections,
            tokens,
            designMdNote: 'Local DESIGN.md HTML Artboard (add STITCH_API_KEY to sync live with Google Stitch MCP)',
          }),
        };
      }

      if (chosen === 'figma') {
        return {
          ok: true,
          provider: 'local-html',
          requestedProvider: 'figma',
          note: 'Figma MCP adapter is reserved for v2; rendered DESIGN.md-bound local HTML artboard.',
          htmlPreview: buildLocalArtboardHtml({ title, summary: summary || prompt, sections, tokens }),
        };
      }

      return {
        ok: true,
        provider: 'local-html',
        htmlPreview: buildLocalArtboardHtml({ title, summary: summary || prompt, sections, tokens }),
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
