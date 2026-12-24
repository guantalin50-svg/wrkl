/**
 * Pluggable 2-Stage Web Research Engine (80/20 Shared Core — Workloom Studio + wrkl OSS).
 *
 * Stage A — `webSearch({ query, limit, provider })`:
 *   Supports:
 *     - `searlo` (SEARLO_API_KEY -> https://api.searlo.tech/api/v1/search/web)
 *     - `serper` (SERPER_API_KEY -> https://google.serper.dev/search)
 *     - `tavily` (TAVILY_API_KEY -> https://api.tavily.com/search)
 *     - `exa`    (EXA_API_KEY    -> https://api.exa.ai/search)
 *     - `brave`  (BRAVE_API_KEY  -> https://api.search.brave.com/res/v1/web/search)
 *   Auto-selects the first configured provider in priority order unless overridden.
 *
 * Stage B — `webBrowse({ url, screenshot, artifactsDir })`:
 *   Opens the real page via Playwright headless Chromium (capturing a real PNG
 *   screenshot + clean readable text/headings/pricing signals) with automatic
 *   HTTP fetch fallback if Playwright is unavailable.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

export const WEB_SEARCH_PROVIDERS = ['searlo', 'serper', 'tavily', 'exa', 'brave'];

function detectConfiguredProvider(preferred = null) {
  const keyMap = {
    searlo: 'SEARLO_API_KEY',
    serper: 'SERPER_API_KEY',
    tavily: 'TAVILY_API_KEY',
    exa: 'EXA_API_KEY',
    brave: 'BRAVE_API_KEY',
  };
  if (preferred && keyMap[preferred] && process.env[keyMap[preferred]]) return preferred;
  for (const id of WEB_SEARCH_PROVIDERS) {
    if (process.env[keyMap[id]]) return id;
  }
  return null;
}

export function getWebSearchStatus() {
  const keyMap = {
    searlo: 'SEARLO_API_KEY',
    serper: 'SERPER_API_KEY',
    tavily: 'TAVILY_API_KEY',
    exa: 'EXA_API_KEY',
    brave: 'BRAVE_API_KEY',
  };
  const providers = {};
  for (const [id, envName] of Object.entries(keyMap)) {
    providers[id] = { envName, configured: Boolean(process.env[envName]) };
  }
  return {
    activeProvider: detectConfiguredProvider(),
    providers,
  };
}

export async function webSearch({ query, limit = 8, provider = null } = {}) {
  const q = String(query || '').trim();
  if (!q) throw new Error('Search query is required.');
  const lim = Math.max(1, Math.min(20, Number(limit) || 8));
  const chosen = detectConfiguredProvider(provider ? String(provider).toLowerCase() : null);
  if (!chosen) {
    return {
      ok: false,
      provider: null,
      query: q,
      results: [],
      error: 'No web search API key configured (set SEARLO_API_KEY, SERPER_API_KEY, TAVILY_API_KEY, EXA_API_KEY, or BRAVE_API_KEY).',
    };
  }

  const t0 = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    if (chosen === 'searlo') {
      const res = await fetch(
        `https://api.searlo.tech/api/v1/search/web?q=${encodeURIComponent(q)}&limit=${lim}&page=1`,
        { headers: { 'x-api-key': process.env.SEARLO_API_KEY }, signal: controller.signal }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`Searlo HTTP ${res.status}: ${JSON.stringify(data).slice(0, 180)}`);
      const items = (data.organic || data.results || []).slice(0, lim).map((o) => ({
        title: String(o.title || ''),
        url: String(o.link || o.url || ''),
        snippet: String(o.snippet || o.description || ''),
      }));
      return { ok: true, provider: 'searlo', query: q, elapsedMs: Date.now() - t0, count: items.length, results: items };
    }

    if (chosen === 'serper') {
      const res = await fetch('https://google.serper.dev/search', {
        method: 'POST',
        headers: { 'X-API-KEY': process.env.SERPER_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ q, num: lim }),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`Serper HTTP ${res.status}`);
      const items = (data.organic || []).slice(0, lim).map((o) => ({
        title: String(o.title || ''),
        url: String(o.link || ''),
        snippet: String(o.snippet || ''),
      }));
      return { ok: true, provider: 'serper', query: q, elapsedMs: Date.now() - t0, count: items.length, results: items };
    }

    if (chosen === 'tavily') {
      const res = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: process.env.TAVILY_API_KEY, query: q, max_results: lim, search_depth: 'advanced' }),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`Tavily HTTP ${res.status}`);
      const items = (data.results || []).slice(0, lim).map((o) => ({
        title: String(o.title || ''),
        url: String(o.url || ''),
        snippet: String(o.content || ''),
      }));
      return { ok: true, provider: 'tavily', query: q, elapsedMs: Date.now() - t0, count: items.length, results: items };
    }

    if (chosen === 'exa') {
      const res = await fetch('https://api.exa.ai/search', {
        method: 'POST',
        headers: { 'x-api-key': process.env.EXA_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, numResults: lim, contents: { text: { maxCharacters: 600 } } }),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`Exa HTTP ${res.status}`);
      const items = (data.results || []).slice(0, lim).map((o) => ({
        title: String(o.title || ''),
        url: String(o.url || ''),
        snippet: String(o.text || o.summary || ''),
      }));
      return { ok: true, provider: 'exa', query: q, elapsedMs: Date.now() - t0, count: items.length, results: items };
    }

    if (chosen === 'brave') {
      const res = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=${lim}`, {
        headers: { 'X-Subscription-Token': process.env.BRAVE_API_KEY, Accept: 'application/json' },
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`Brave HTTP ${res.status}`);
      const items = (data.web?.results || []).slice(0, lim).map((o) => ({
        title: String(o.title || ''),
        url: String(o.url || ''),
        snippet: String(o.description || ''),
      }));
      return { ok: true, provider: 'brave', query: q, elapsedMs: Date.now() - t0, count: items.length, results: items };
    }

    throw new Error(`Unsupported provider: ${chosen}`);
  } finally {
    clearTimeout(timer);
  }
}

function htmlToCleanExtract(html) {
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/\s+/g, ' ').trim();
  const metaDesc = (html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] || '').trim();
  const headings = [...html.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)]
    .map((m) => m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 20);
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return { title, metaDescription: metaDesc, headings, text: text.slice(0, 5000) };
}

export async function webBrowse({ url, screenshot = true, artifactsDir = null } = {}) {
  const urlStr = String(url || '').trim();
  if (!/^https?:\/\//i.test(urlStr)) throw new Error('Valid http(s) URL is required.');
  const outDir = join(artifactsDir || '/tmp/wrkl-artifacts', 'research');
  mkdirSync(outDir, { recursive: true });
  const shotName = `browse-${randomBytes(3).toString('hex')}.png`;
  const shotPath = join(outDir, shotName);

  // Try Playwright first for rendered SPA content + real visual screenshot
  try {
    const playwright = await import('playwright');
    const execPath = process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH) ? process.env.CHROME_PATH : undefined;
    const browser = await playwright.chromium.launch({ headless: true, executablePath: execPath });
    try {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      const t0 = Date.now();
      await page.goto(urlStr, { waitUntil: 'domcontentloaded', timeout: 22_000 });
      await page.waitForTimeout(1200);
      if (screenshot) await page.screenshot({ path: shotPath, fullPage: false });
      const html = await page.content();
      const ex = htmlToCleanExtract(html);
      return {
        ok: true,
        mode: 'playwright',
        url: urlStr,
        loadMs: Date.now() - t0,
        screenshotPath: screenshot ? shotPath : null,
        screenshotUrl: screenshot ? `/api/research/media/${encodeURIComponent(shotName)}` : null,
        ...ex,
      };
    } finally {
      await browser.close();
    }
  } catch { /* fallback to fetch */ }

  const t0 = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(urlStr, {
      signal: controller.signal,
      headers: { 'User-Agent': 'wrkl-web-browse/2.0 (+https://useworkloom.com)' },
    });
    const html = await res.text();
    const ex = htmlToCleanExtract(html);
    return {
      ok: true,
      mode: 'http-fetch',
      httpStatus: res.status,
      url: urlStr,
      loadMs: Date.now() - t0,
      screenshotPath: null,
      screenshotUrl: null,
      ...ex,
    };
  } finally {
    clearTimeout(timer);
  }
}
