/**
 * Dept 1: Live Competitor & Market Research Engine (Loop B public web capture).
 *
 * Captures real, timestamped evidence from public competitor URLs (landing pages,
 * pricing pages, changelogs, docs, public review pages) using Playwright when
 * available (full-page PNG screenshot + DOM extraction) with an automatic HTTP fetch
 * fallback so it works cleanly in any Node >=22 environment with zero credentials.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

function sanitizeSlug(urlStr) {
  try {
    const u = new URL(urlStr);
    return `${u.hostname}${u.pathname}`.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 48) || 'page';
  } catch {
    return 'page';
  }
}

function extractTextSignalsFromHtml(html) {
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/\s+/g, ' ').trim();
  const metaDesc = (html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] || '').trim();
  const headings = [...html.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)]
    .map((m) => m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 18);
  const plain = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const priceMatches = [...new Set((plain.match(/(?:\$|€|£|₹)\s?\d[\d,]*(?:\.\d{1,2})?(?:\s*\/\s*(?:mo|month|yr|year|seat|user))?/gi) || []).slice(0, 12))];
  return {
    title,
    metaDescription: metaDesc,
    headings,
    pricingSignals: priceMatches,
    excerpt: plain.slice(0, 2400),
  };
}

async function captureWithPlaywright(urlStr, screenshotPath) {
  let playwright;
  try {
    playwright = await import('playwright');
  } catch {
    return null;
  }
  const execPath = process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH) ? process.env.CHROME_PATH : undefined;
  const browser = await playwright.chromium.launch({ headless: true, executablePath: execPath });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const start = Date.now();
    await page.goto(urlStr, { waitUntil: 'domcontentloaded', timeout: 25_000 });
    await page.waitForTimeout(1200);
    const loadMs = Date.now() - start;
    await page.screenshot({ path: screenshotPath, fullPage: false });
    const html = await page.content();
    const signals = extractTextSignalsFromHtml(html);
    return { mode: 'playwright', loadMs, screenshotPath, ...signals };
  } finally {
    await browser.close();
  }
}

async function captureWithFetch(urlStr) {
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(urlStr, {
      signal: controller.signal,
      headers: { 'User-Agent': 'wrkl-researcher/2.0 (+https://useworkloom.com)' },
    });
    const html = await res.text();
    const loadMs = Date.now() - start;
    return {
      mode: 'http-fetch',
      httpStatus: res.status,
      loadMs,
      screenshotPath: null,
      ...extractTextSignalsFromHtml(html),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function runCompetitorCapture({ urls = [], artifactsDir, topic = 'Competitor Research', preferBrowser = true } = {}) {
  const outDir = join(artifactsDir || '/tmp/wrkl-artifacts', 'research');
  mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString();
  const runId = `res-${randomBytes(3).toString('hex')}`;
  const results = [];

  for (const rawUrl of (urls || []).slice(0, 8)) {
    const urlStr = String(rawUrl || '').trim();
    if (!/^https?:\/\//i.test(urlStr)) continue;
    const slug = sanitizeSlug(urlStr);
    const shotPath = join(outDir, `${runId}-${slug}.png`);
    try {
      let captured = null;
      if (preferBrowser) {
        try {
          captured = await captureWithPlaywright(urlStr, shotPath);
        } catch {
          captured = null;
        }
      }
      if (!captured) {
        captured = await captureWithFetch(urlStr);
      }
      results.push({ ok: true, url: urlStr, capturedAt: stamp, ...captured });
    } catch (err) {
      results.push({ ok: false, url: urlStr, capturedAt: stamp, error: err?.message || String(err) });
    }
  }

  const citations = results
    .filter((r) => r.ok)
    .map((r) => ({
      source: r.title || r.url,
      url: r.url,
      note: `Captured via ${r.mode} (${r.loadMs}ms)${r.pricingSignals?.length ? ` · Pricing: ${r.pricingSignals.slice(0, 4).join(', ')}` : ''}`,
      screenshotPath: r.screenshotPath || undefined,
    }));

  const md = [
    `# Competitor & Market Research Dossier: ${topic}`,
    '',
    `Captured: ${stamp} · Sources analyzed: ${results.length}`,
    '',
    ...results.flatMap((r) => {
      if (!r.ok) return [`## ${r.url}`, `> Capture failed: ${r.error}`, ''];
      return [
        `## ${r.title || r.url}`,
        `- **URL:** ${r.url}`,
        `- **Capture Mode:** ${r.mode} (${r.loadMs}ms)`,
        r.metaDescription ? `- **Positioning / Meta:** ${r.metaDescription}` : null,
        r.pricingSignals?.length ? `- **Pricing Signals:** ${r.pricingSignals.join(' · ')}` : null,
        r.screenshotPath ? `- **Screenshot:** \`${r.screenshotPath}\`` : null,
        r.headings?.length ? `\n### Key Messaging & Feature Headings\n${r.headings.map((h) => `- ${h}`).join('\n')}` : null,
        r.excerpt ? `\n### Grounded Copy Excerpt\n> ${r.excerpt.slice(0, 800)}…` : null,
        '',
      ].filter(Boolean);
    }),
  ].join('\n');

  const reportPath = join(outDir, `${runId}.md`);
  writeFileSync(reportPath, md, 'utf8');
  return { ok: true, runId, reportPath, citations, results, markdown: md };
}
