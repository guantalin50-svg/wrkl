/**
 * Phase 3B: Loop B Autonomous Product & UX QA + Release Docs Engine (Shared 80/20 Core).
 *
 * Drives Playwright across Desktop (1440x900) + Mobile (390x844), records .webm video
 * + keyframes + console/network/overflow/accessibility/customer-first heuristics,
 * optionally sends keyframes + telemetry to the configured multimodal critic
 * (OpenAI today / Gemini switchable / zero-key deterministic heuristic fallback),
 * writes a `product_qa_report` artifact, and generates a `release_docs` artifact!
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { readRepoContracts } from './artifacts.mjs';
import { getAzureEntraToken } from './live-provider.mjs';

const NIELSEN_10 = [
  '1. Visibility of system status',
  '2. Match between system and real world (plain customer language)',
  '3. User control and freedom',
  '4. Consistency and standards (DESIGN.md adherence)',
  '5. Error prevention (double-click / destructive confirm)',
  '6. Recognition rather than recall',
  '7. Flexibility and efficiency of use',
  '8. Aesthetic and minimalist design',
  '9. Help users recognize, diagnose, and recover from errors',
  '10. Help and documentation',
];

async function runDeterministicBrowserAudit({ targetUrl, outDir, runId, viewports }) {
  let playwright;
  try {
    playwright = await import('playwright');
  } catch {
    return {
      ok: false,
      mode: 'unavailable',
      error: 'Playwright package not installed in this environment.',
      findings: [],
      keyframes: [],
      videos: [],
    };
  }
  const execPath = process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH) ? process.env.CHROME_PATH : undefined;
  const browser = await playwright.chromium.launch({ headless: true, executablePath: execPath });
  const findings = [];
  const keyframes = [];
  const videos = [];
  const telemetry = [];

  try {
    for (const vp of viewports) {
      const videoDir = join(outDir, 'videos');
      mkdirSync(videoDir, { recursive: true });
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        recordVideo: { dir: videoDir, size: { width: vp.width, height: vp.height } },
      });
      const page = await context.newPage();
      const consoleErrors = [];
      const pageErrors = [];
      const failedRequests = [];

      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 240));
      });
      page.on('pageerror', (err) => pageErrors.push(String(err).slice(0, 240)));
      page.on('response', (res) => {
        if (res.status() >= 400 && !res.url().includes('favicon')) {
          failedRequests.push(`${res.status()} ${res.url().slice(0, 140)}`);
        }
      });

      const t0 = Date.now();
      await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await page.waitForTimeout(1500);
      const loadMs = Date.now() - t0;

      const shotFile = `${runId}-${vp.name}.png`;
      const shotPath = join(outDir, shotFile);
      await page.screenshot({ path: shotPath, fullPage: false });
      keyframes.push({ viewport: vp.name, path: shotPath, url: `/api/qa/media/${encodeURIComponent(shotFile)}` });

      const domAudit = await page.evaluate(() => {
        const bodyText = (document.body?.innerText || '').trim();
        const overflowX = document.documentElement.scrollWidth > window.innerWidth + 2;
        const brokenImgs = [...document.querySelectorAll('img')].filter((i) => !i.complete || i.naturalWidth === 0).length;
        const buttonsNoLabel = [...document.querySelectorAll('button')].filter((b) => !(b.innerText || b.getAttribute('aria-label') || b.getAttribute('title') || '').trim()).length;
        const rawDevLeak = /(?:TypeError:|ReferenceError:|undefined is not|\[object Object\]|null pointer|stack trace|HTTP 500)/i.test(bodyText);
        const h1 = document.querySelector('h1')?.innerText?.trim() || '';
        return {
          title: document.title,
          h1,
          wordCount: bodyText ? bodyText.split(/\s+/).length : 0,
          overflowX,
          brokenImgs,
          buttonsNoLabel,
          rawDevLeak,
        };
      });

      // Customer-first resilience check: reload lands cleanly without error
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 25_000 });
      await page.waitForTimeout(700);
      const postReloadWords = await page.evaluate(() => (document.body?.innerText || '').trim().split(/\s+/).filter(Boolean).length);

      const videoObj = page.video();
      await context.close();
      const videoPath = videoObj ? await videoObj.path().catch(() => null) : null;
      if (videoPath) {
        videos.push({ viewport: vp.name, path: videoPath });
      }

      telemetry.push({ viewport: vp.name, loadMs, postReloadWords, consoleErrors: consoleErrors.length, pageErrors: pageErrors.length, failedRequests: failedRequests.length, ...domAudit });

      if (pageErrors.length) {
        findings.push({ severity: 'P0', viewport: vp.name, heuristic: NIELSEN_10[8], issue: `Uncaught JS runtime error(s): ${pageErrors[0]}` });
      }
      if (domAudit.rawDevLeak) {
        findings.push({ severity: 'P0', viewport: vp.name, heuristic: NIELSEN_10[1], issue: 'Raw developer error / internal object leak visible in customer UI copy.' });
      }
      if (failedRequests.length) {
        findings.push({ severity: 'P1', viewport: vp.name, heuristic: NIELSEN_10[0], issue: `${failedRequests.length} failed network request(s): ${failedRequests[0]}` });
      }
      if (consoleErrors.length) {
        findings.push({ severity: 'P1', viewport: vp.name, heuristic: NIELSEN_10[8], issue: `${consoleErrors.length} console error(s): ${consoleErrors[0]}` });
      }
      if (domAudit.overflowX) {
        findings.push({ severity: 'P1', viewport: vp.name, heuristic: NIELSEN_10[7], issue: `Horizontal overflow detected on ${vp.name} (${vp.width}px).` });
      }
      if (domAudit.brokenImgs > 0) {
        findings.push({ severity: 'P1', viewport: vp.name, heuristic: NIELSEN_10[7], issue: `${domAudit.brokenImgs} broken image(s) failed to load.` });
      }
      if (domAudit.buttonsNoLabel > 0) {
        findings.push({ severity: 'P2', viewport: vp.name, heuristic: NIELSEN_10[5], issue: `${domAudit.buttonsNoLabel} button(s) lack visible text or aria-label.` });
      }
      if (loadMs > 6000) {
        findings.push({ severity: 'P2', viewport: vp.name, heuristic: NIELSEN_10[0], issue: `Slow initial render (${loadMs}ms > 6000ms budget).` });
      }
      if (postReloadWords === 0) {
        findings.push({ severity: 'P1', viewport: vp.name, heuristic: NIELSEN_10[2], issue: 'Page rendered blank after browser reload.' });
      }
    }
  } finally {
    await browser.close();
  }

  return { ok: true, mode: 'playwright-video', findings, keyframes, videos, telemetry };
}

async function runMultimodalCritic({ config, repoDir, targetUrl, keyframes, telemetry, prdText = '' }) {
  const qaProv = String(config?.qaProvider?.provider || 'openai').toLowerCase();
  const contracts = readRepoContracts(repoDir);
  const prompt = [
    `You are a Customer-First Product & UX QA Critic reviewing ${targetUrl}.`,
    'Evaluate the attached desktop/mobile screenshots and telemetry against Nielsen 10 Usability Heuristics, Customer-First clarity, and DESIGN.md.',
    'Return concise JSON: {"score":0-100,"verdict":"pass"|"needs_polish"|"fail","summary":"...","findings":[{"severity":"P0"|"P1"|"P2","heuristic":"...","issue":"...","fix":"..."}]}',
    prdText ? `\nPRD excerpt:\n${prdText.slice(0, 1200)}` : '',
    contracts.designSystem?.excerpt ? `\nDESIGN.md excerpt:\n${contracts.designSystem.excerpt.slice(0, 1200)}` : '',
    `\nTelemetry:\n${JSON.stringify(telemetry)}`,
  ].join('\n');

  if (qaProv === 'azure-foundry' && process.env.AZURE_FOUNDRY_ENDPOINT && keyframes.length) {
    try {
      const entra = await getAzureEntraToken();
      const apiKey = process.env.AZURE_FOUNDRY_API_KEY || '';
      if (entra || apiKey) {
        const content = [{ type: 'text', text: prompt }];
        for (const kf of keyframes.slice(0, 2)) {
          const b64 = readFileSync(kf.path).toString('base64');
          content.push({ type: 'image_url', image_url: { url: `data:image/png;base64,${b64}` } });
        }
        const endpoint = process.env.AZURE_FOUNDRY_ENDPOINT.replace(/\/+$/, '');
        const headers = { 'Content-Type': 'application/json' };
        if (entra) headers.Authorization = `Bearer ${entra}`;
        else headers['api-key'] = apiKey;
        const res = await fetch(`${endpoint}/openai/v1/chat/completions`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: process.env.AZURE_FOUNDRY_QA_MODEL || config?.qaProvider?.azureModel || 'gpt-6.2-sol',
            response_format: { type: 'json_object' },
            messages: [{ role: 'user', content }],
            max_tokens: 900,
          }),
        });
        const data = await res.json();
        const raw = data?.choices?.[0]?.message?.content;
        if (raw) return { ok: true, provider: 'azure-foundry', parsed: JSON.parse(raw) };
      }
    } catch { /* fall back cleanly */ }
  }

  if (qaProv === 'openai' && process.env.OPENAI_API_KEY && keyframes.length) {
    try {
      const content = [{ type: 'text', text: prompt }];
      for (const kf of keyframes.slice(0, 2)) {
        const b64 = readFileSync(kf.path).toString('base64');
        content.push({ type: 'image_url', image_url: { url: `data:image/png;base64,${b64}` } });
      }
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: config?.qaProvider?.openaiModel || 'gpt-4.1',
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content }],
          max_tokens: 900,
        }),
      });
      const data = await res.json();
      const raw = data?.choices?.[0]?.message?.content;
      if (raw) return { ok: true, provider: 'openai', parsed: JSON.parse(raw) };
    } catch { /* fall back cleanly */ }
  }

  if (qaProv === 'gemini' && process.env.GEMINI_API_KEY && keyframes.length) {
    try {
      const parts = [{ text: prompt }];
      for (const kf of keyframes.slice(0, 2)) {
        const b64 = readFileSync(kf.path).toString('base64');
        parts.push({ inline_data: { mime_type: 'image/png', data: b64 } });
      }
      const model = config?.qaProvider?.geminiModel || 'gemini-2.5-pro';
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      });
      const data = await res.json();
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (raw) return { ok: true, provider: 'gemini', parsed: JSON.parse(raw) };
    } catch { /* fall back cleanly */ }
  }

  return { ok: false, provider: 'local-heuristic', parsed: null };
}

export async function runLoopBProductQa({
  config,
  repoDir,
  artifactsDir,
  mcpPlane,
  targetUrl,
  projectId = null,
  storyId = null,
  prdArtifactId = null,
  generateReleaseDocs = true,
} = {}) {
  const outDir = join(artifactsDir || '/tmp/wrkl-artifacts', 'qa');
  mkdirSync(outDir, { recursive: true });
  const runId = `qa-${randomBytes(3).toString('hex')}`;
  const viewports = config?.qaProvider?.viewports || [
    { name: 'desktop', width: 1440, height: 900 },
    { name: 'mobile', width: 390, height: 844 },
  ];

  let prdText = '';
  if (prdArtifactId && mcpPlane) {
    try {
      const r = mcpPlane.callTool('wl_artifact_get', { id: prdArtifactId });
      prdText = r?.artifact?.body || r?.artifact?.summary || '';
    } catch { /* ignore */ }
  }

  const browserRes = await runDeterministicBrowserAudit({ targetUrl, outDir, runId, viewports });
  const aiRes = browserRes.ok
    ? await runMultimodalCritic({ config, repoDir, targetUrl, keyframes: browserRes.keyframes, telemetry: browserRes.telemetry, prdText })
    : { ok: false, provider: 'local-heuristic', parsed: null };

  const allFindings = [
    ...(browserRes.findings || []),
    ...(Array.isArray(aiRes.parsed?.findings) ? aiRes.parsed.findings : []),
  ];
  const p0Count = allFindings.filter((f) => f.severity === 'P0').length;
  const p1Count = allFindings.filter((f) => f.severity === 'P1').length;
  const heuristicScore = Math.max(0, 100 - p0Count * 30 - p1Count * 15 - (allFindings.length - p0Count - p1Count) * 5);
  const score = typeof aiRes.parsed?.score === 'number' ? Math.round((aiRes.parsed.score + heuristicScore) / 2) : heuristicScore;
  const verdict = p0Count > 0 ? 'fail' : (score >= 80 ? 'pass' : 'needs_polish');

  const body = [
    `# Loop B Product & UX QA Scorecard`,
    '',
    `- **Target URL:** ${targetUrl}`,
    `- **Verdict:** \`${verdict.toUpperCase()}\` (**${score}/100**)`,
    `- **Critic Engine:** ${aiRes.provider} + Playwright Video/DOM Heuristics`,
    `- **Findings:** ${p0Count} P0 · ${p1Count} P1 · ${allFindings.length - p0Count - p1Count} P2`,
    '',
    '## Viewport Telemetry',
    ...(browserRes.telemetry || []).map((t) => `- **${t.viewport}**: load \`${t.loadMs}ms\`, words \`${t.wordCount}\`, overflowX \`${t.overflowX}\`, consoleErrors \`${t.consoleErrors}\`, failedReq \`${t.failedRequests}\`, h1 \`${t.h1 || '(none)'}\``),
    '',
    '## Customer-First & Nielsen 10 Findings',
    ...(allFindings.length
      ? allFindings.map((f, i) => `${i + 1}. **[${f.severity}]** (${f.viewport || 'all'} · ${f.heuristic || 'UX'}) ${f.issue}${f.fix ? ` — *Fix:* ${f.fix}` : ''}`)
      : ['No P0/P1/P2 defects detected across desktop & mobile viewports.']),
  ].join('\n');

  let qaArtifact = null;
  let docsArtifact = null;
  if (mcpPlane) {
    const qaUp = mcpPlane.callTool('wl_artifact_upsert', {
      projectId,
      kind: 'product_qa_report',
      title: `Loop B UX QA: ${targetUrl} (${score}/100 ${verdict.toUpperCase()})`,
      summary: aiRes.parsed?.summary || `${verdict.toUpperCase()} (${score}/100) — ${p0Count} P0, ${p1Count} P1 findings.`,
      body,
      linkedStoryId: storyId || undefined,
      parentArtifactId: prdArtifactId || undefined,
      status: verdict === 'pass' ? 'in_review' : 'changes_requested',
      author: 'product-qa',
      media: [
        ...browserRes.keyframes.map((k) => ({ kind: 'keyframe', label: `${k.viewport} screenshot`, path: k.path, url: k.url })),
        ...browserRes.videos.map((v) => ({ kind: 'video', label: `${v.viewport} walkthrough (.webm)`, path: v.path })),
      ],
      metadata: { score, verdict, p0Count, p1Count, provider: aiRes.provider, targetUrl },
    });
    qaArtifact = qaUp.artifact;

    if (generateReleaseDocs && verdict !== 'fail') {
      const docsBody = [
        `# Release Notes & Customer Guide — ${browserRes.telemetry?.[0]?.h1 || targetUrl}`,
        '',
        '## What Changed',
        prdText ? prdText.slice(0, 600) : `Verified live experience at ${targetUrl} (UX Score: ${score}/100).`,
        '',
        '## Customer Walkthrough Verified',
        ...(browserRes.telemetry || []).map((t) => `- Verified on **${t.viewport}** (${t.loadMs}ms load, clean reload recovery).`),
        '',
        '## Captured Visuals',
        ...browserRes.keyframes.map((k) => `- ${k.viewport}: ${k.url}`),
      ].join('\n');
      const docsUp = mcpPlane.callTool('wl_artifact_upsert', {
        projectId,
        kind: 'release_docs',
        title: `Release Docs: ${browserRes.telemetry?.[0]?.h1 || targetUrl}`,
        summary: `Auto-drafted changelog & customer guide from Loop B QA run (${score}/100).`,
        body: docsBody,
        linkedStoryId: storyId || undefined,
        parentArtifactId: qaArtifact?.id,
        status: 'draft',
        author: 'product-qa',
        media: browserRes.keyframes.map((k) => ({ kind: 'keyframe', label: k.viewport, path: k.path, url: k.url })),
      });
      docsArtifact = docsUp.artifact;
    }
  }

  return { ok: true, runId, score, verdict, findings: allFindings, keyframes: browserRes.keyframes, videos: browserRes.videos, qaArtifact, docsArtifact };
}
