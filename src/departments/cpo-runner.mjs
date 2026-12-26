/**
 * Autonomous CPO Orchestrator + CTO Technical Feasibility Gate (80/20 Shared Core).
 *
 * Implements the Lean CPO Hub + Surgical Specialists model:
 *   Pass 1 (Dept 1A · Research Specialist): Live webSearch (Searlo/Serper/Exa/Tavily/Brave)
 *          + Playwright visual webBrowse -> grounded Competitor Dossier (RES-*)
 *   Pass 2 (Dept 1B · CPO Product & Psychology): Holds PRODUCT_BIBLE.md + RES-* ->
 *          Opportunity Solution Tree (OST-*) + EARS PRD (PRD-*) with Options Considered & Rejected
 *   Pass 3 (Dept 2  · Principal Design Engineer): Holds DESIGN.md + PRD-* + craft standards ->
 *          Design Rationale Spec + High-Craft Interactive Artboard (DES-*)
 *   Pass 4 (Dept 3  · CTO Technical Feasibility Review): Fresh codebase-grounded pass ->
 *          Technical Feasibility Report (FEAS-*) delivered to BOTH CEO and CPO
 *   Optional Pass 5 (Reconcile): CEO triggers common-ground reconciliation between CPO & CTO.
 *
 * Uses Azure AI Foundry Entra ID (gpt-6.2-sol) when configured, with OpenAI / Gemini fallback.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { readRepoContracts } from './artifacts.mjs';
import { getAzureEntraToken } from './live-provider.mjs';
import { webSearch, webBrowse } from './web-search.mjs';

async function callLlmJson({ system, user, maxTokens = 4096, temperature = 0.4 }) {
  // 1. Azure AI Foundry (zero-key Entra ID IMDS or AZURE_FOUNDRY_API_KEY, with automatic 429 multi-deployment failover)
  if (process.env.AZURE_FOUNDRY_ENDPOINT) {
    const entra = await getAzureEntraToken();
    const apiKey = process.env.AZURE_FOUNDRY_API_KEY || '';
    if (entra || apiKey) {
      const endpoint = process.env.AZURE_FOUNDRY_ENDPOINT.replace(/\/+$/, '');
      const primary = process.env.AZURE_FOUNDRY_CPO_MODEL || process.env.AZURE_FOUNDRY_QA_MODEL || 'gpt-6.2-sol';
      const candidates = [...new Set(['gpt-6.1-sol', 'gpt-6-sol', 'gpt-6-luna', primary, 'gpt-6.1-terra', 'kimi-k3.1-pro'])];
      const headers = { 'Content-Type': 'application/json' };
      if (entra) headers.Authorization = `Bearer ${entra}`;
      else headers['api-key'] = apiKey;
      let lastErr = null;
      for (const model of candidates) {
        const res = await fetch(`${endpoint}/openai/v1/chat/completions`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model,
            response_format: { type: 'json_object' },
            ...(/^gpt-6|^gpt-5/i.test(model) ? { reasoning_effort: 'low' } : {}),
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: user },
            ],
            max_completion_tokens: Math.max(maxTokens, 16000),
          }),
        });
        const data = await res.json().catch(() => ({}));
        const raw = data?.choices?.[0]?.message?.content;
        if (res.ok && raw) {
          return { ok: true, model: `azure-foundry/${model}`, data: JSON.parse(raw) };
        }
        lastErr = `Azure Foundry LLM error (${model} HTTP ${res.status}): ${JSON.stringify(data?.error || data).slice(0, 220)}`;
        if (res.status !== 200 && res.status !== 429 && res.status !== 404 && res.status < 500) break;
      }
      throw new Error(lastErr || 'Azure Foundry LLM failed across all deployments');
    }
  }

  // 2. OpenAI Direct API fallback
  if (process.env.OPENAI_API_KEY) {
    const model = process.env.WRKL_CPO_MODEL || 'gpt-4.1';
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        response_format: { type: 'json_object' },
        temperature,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        max_tokens: maxTokens,
      }),
    });
    const data = await res.json().catch(() => ({}));
    const raw = data?.choices?.[0]?.message?.content;
    if (res.ok && raw) return { ok: true, model: `openai/${model}`, data: JSON.parse(raw) };
    throw new Error(`OpenAI LLM error (${res.status}): ${JSON.stringify(data?.error || data).slice(0, 220)}`);
  }

  // 3. Gemini API fallback
  if (process.env.GEMINI_API_KEY) {
    const model = process.env.WRKL_GEMINI_CPO_MODEL || 'gemini-2.5-pro';
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ parts: [{ text: user }] }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    });
    const data = await res.json().catch(() => ({}));
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (res.ok && raw) return { ok: true, model: `gemini/${model}`, data: JSON.parse(raw) };
    throw new Error(`Gemini LLM error (${res.status}): ${JSON.stringify(data?.error || data).slice(0, 220)}`);
  }

  throw new Error('No LLM backend configured for CPO runner (needs Azure Foundry Entra ID, OPENAI_API_KEY, or GEMINI_API_KEY).');
}

function summarizeCodebaseForCto(repoDir) {
  if (!repoDir || !existsSync(repoDir)) return 'Repository directory not attached.';
  const lines = [];
  for (const rel of ['package.json', 'wrkl.config.json']) {
    const p = join(repoDir, rel);
    if (existsSync(p)) {
      lines.push(`=== ${rel} ===\n${readFileSync(p, 'utf8').slice(0, 1200)}`);
    }
  }
  for (const dirRel of ['engineering/studio', 'src/studio', 'engineering/departments', 'src/departments']) {
    const full = join(repoDir, dirRel);
    if (existsSync(full)) {
      try {
        lines.push(`=== ${dirRel}/ ===\n${readdirSync(full).join(', ')}`);
      } catch { /* ignore */ }
    }
  }
  return lines.join('\n\n').slice(0, 3500);
}

import { injectIconsIntoArtboardHtml } from './design-provider.mjs';

export function createCpoRunner({ mcpPlane, repoDir, artifactsDir, designProvider = null } = {}) {
  const runs = new Map();

  function updateRun(run, patch) {
    Object.assign(run, patch, { updatedAt: new Date().toISOString() });
    runs.set(run.id, run);
  }

  function logStage(run, stage, status, note) {
    run.stages.push({ stage, status, note, at: new Date().toISOString() });
    updateRun(run, {});
  }

  async function executeFullFlow(run, { projectId, goal, searchQueries = [], referenceUrls = [], designBar = '' }) {
    const contracts = readRepoContracts(repoDir);
    const bibleExcerpt = contracts.productBible?.excerpt || '(No PRODUCT_BIBLE.md found)';
    const designExcerpt = contracts.designSystem?.excerpt || '(No DESIGN.md found)';

    try {
      // ─── PASS 1: Dept 1A — Research Specialist (Live Web Search + Playwright Visual Browse) ───
      updateRun(run, { status: 'running', currentStage: 'dept1a_research' });
      logStage(run, 'dept1a_research', 'started', 'Running live web search (Searlo) & visual page captures...');

      const queries = searchQueries.length ? searchQueries : [
        `${goal} UI UX design benchmark Stripe Apple Google AI Studio 2025 2026`,
        `Google AI Studio Google Cloud Console Linear dashboard micro-interactions design system`,
        `best developer console information architecture inspector drawer command palette UX`,
      ];

      const searchOutputs = [];
      const discoveredUrls = new Set(referenceUrls || []);
      for (const q of queries.slice(0, 4)) {
        const sr = await webSearch({ query: q, limit: 5 });
        searchOutputs.push(sr);
        for (const r of (sr.results || []).slice(0, 2)) {
          if (r.url && /^https?:\/\//i.test(r.url)) discoveredUrls.add(r.url);
        }
      }

      const browsedPages = [];
      for (const u of [...discoveredUrls].slice(0, 3)) {
        try {
          const b = await webBrowse({ url: u, screenshot: true, artifactsDir });
          browsedPages.push(b);
        } catch (err) {
          browsedPages.push({ ok: false, url: u, error: err?.message || String(err) });
        }
      }

      const resLlm = await callLlmJson({
        system: [
          'You are Dept 1A: Principal Product & Design Researcher.',
          'Synthesize the live web search results and browsed pages into a deeply analytical Competitor & Craft Research Dossier.',
          'Return strict JSON: {"title":"...","summary":"...","markdown":"(rich markdown dossier with comparative matrix, interaction patterns, psychology insights, and anti-patterns to avoid)","thoughtTrail":{"optionsConsidered":["..."],"rejectedReasons":["..."],"whyChosen":"..."}}',
        ].join(' '),
        user: JSON.stringify({
          goal,
          designBar,
          productBible: bibleExcerpt.slice(0, 1500),
          searchResults: searchOutputs.map((s) => ({ query: s.query, provider: s.provider, results: s.results })),
          browsedPages: browsedPages.map((b) => ({ url: b.url, mode: b.mode, title: b.title, headings: b.headings?.slice(0, 10), textExcerpt: (b.text || '').slice(0, 1000) })),
        }),
        maxTokens: 3200,
      });

      const citations = [];
      for (const s of searchOutputs) {
        for (const r of (s.results || []).slice(0, 3)) {
          citations.push({ source: r.title || r.url, url: r.url, note: `[${s.provider}] ${r.snippet?.slice(0, 140) || ''}` });
        }
      }
      const media = browsedPages
        .filter((b) => b.ok && b.screenshotUrl)
        .map((b) => ({ kind: 'screenshot', label: b.title || b.url, path: b.screenshotPath, url: b.screenshotUrl }));

      const resArt = mcpPlane.callTool('wl_artifact_upsert', {
        projectId,
        kind: 'competitor_dossier',
        title: resLlm.data.title || `Research Dossier: ${goal}`,
        lane: 'full_prd_design',
        summary: resLlm.data.summary || `Live web research across ${queries.length} queries and ${browsedPages.length} pages.`,
        body: resLlm.data.markdown || '',
        citations: citations.slice(0, 12),
        media,
        author: 'dept1a-researcher',
        status: 'approved',
        thoughtTrail: {
          agent: 'Dept 1A · Research Specialist',
          model: resLlm.model,
          searchQueries: queries,
          browsedUrls: browsedPages.map((b) => b.url),
          ...(resLlm.data.thoughtTrail || {}),
        },
        metadata: { runId: run.id },
      }).artifact;
      run.artifacts.dossierId = resArt.id;
      logStage(run, 'dept1a_research', 'done', `Created ${resArt.id} with ${citations.length} live citations & ${media.length} screenshots.`);

      // ─── PASS 2: Dept 1B — CPO Product, User Psychology & EARS PRD (with self-contained Skeptic rigor) ───
      updateRun(run, { currentStage: 'dept1b_cpo_prd' });
      logStage(run, 'dept1b_cpo_prd', 'started', 'CPO synthesizing OST, User Psychology, Scope Cuts & EARS PRD...');

      const prdLlm = await callLlmJson({
        system: [
          'You are the Chief Product Officer (CPO) reporting directly to the CEO.',
          'You hold the full rich customer psychology context, PRODUCT_BIBLE.md, and Dept 1A live research dossier.',
          'Produce BOTH an Opportunity Solution Tree AND a rigorous EARS PRD.',
          'Crucially, expose your COMPLETE THOUGHT PROCESS: list every major architectural/UX option you considered, explicitly explain WHY weak/generic options were rejected, what scope you CUT to keep craft extraordinary, and WHY the final direction wins.',
          'Return strict JSON: {"ostTitle":"...","ostSummary":"...","ostMarkdown":"...","prdTitle":"...","prdSummary":"...","prdMarkdown":"...","thoughtTrail":{"optionsConsidered":["..."],"rejectedReasons":["..."],"skepticNotes":"...","whyChosen":"..."}}',
        ].join(' '),
        user: JSON.stringify({
          goal,
          designBar,
          productBible: bibleExcerpt,
          designSystem: designExcerpt.slice(0, 1800),
          researchDossier: { id: resArt.id, summary: resArt.summary, body: (resArt.body || '').slice(0, 4500) },
        }),
        maxTokens: 4500,
      });

      const ostArt = mcpPlane.callTool('wl_artifact_upsert', {
        projectId,
        kind: 'opportunity_tree',
        title: prdLlm.data.ostTitle || `OST: ${goal}`,
        lane: 'full_prd_design',
        parentArtifactId: resArt.id,
        summary: prdLlm.data.ostSummary || 'Opportunity Solution Tree mapping customer pain points to high-craft solutions.',
        body: prdLlm.data.ostMarkdown || '',
        author: 'cpo-orchestrator',
        status: 'approved',
        thoughtTrail: {
          agent: 'CPO · Opportunity Solution Tree',
          model: prdLlm.model,
          ...(prdLlm.data.thoughtTrail || {}),
        },
        metadata: { runId: run.id },
      }).artifact;
      run.artifacts.ostId = ostArt.id;

      const prdArt = mcpPlane.callTool('wl_artifact_upsert', {
        projectId,
        kind: 'prd',
        title: prdLlm.data.prdTitle || `PRD: ${goal}`,
        lane: 'full_prd_design',
        parentArtifactId: ostArt.id,
        summary: prdLlm.data.prdSummary || '',
        body: prdLlm.data.prdMarkdown || '',
        citations: [
          { source: `Research Dossier ${resArt.id}`, note: resArt.summary },
          { source: `Opportunity Tree ${ostArt.id}`, note: ostArt.summary },
        ],
        author: 'cpo-orchestrator',
        status: 'in_review',
        thoughtTrail: {
          agent: 'CPO · Product & Psychology Lead',
          model: prdLlm.model,
          ...(prdLlm.data.thoughtTrail || {}),
        },
        metadata: { runId: run.id },
      }).artifact;
      run.artifacts.prdId = prdArt.id;
      logStage(run, 'dept1b_cpo_prd', 'done', `Created ${ostArt.id} and ${prdArt.id} with full CPO Thought Trail.`);

      // ─── PASS 3: Dept 2 — Principal Design Engineer (Google Stitch Live Sync + Stripe × Apple Craft) ───
      updateRun(run, { currentStage: 'dept2_design' });
      const dpStatus = designProvider?.getStatus?.() || {};
      const useLiveStitch = dpStatus.activeProvider === 'stitch' && dpStatus.stitch?.configured;
      logStage(run, 'dept2_design', 'started', useLiveStitch
        ? 'Principal Design Engineer generating Design Rationale & syncing live screen to Google Stitch...'
        : 'Principal Design Engineer crafting Design Rationale & interactive Artboard...');

      const desLlm = await callLlmJson({
        system: [
          'You are a Principal Design Engineer (Stripe Dashboard craft × Apple HIG spatial restraint & fluid physics × Google AI Studio clarity).',
          'NEVER produce generic wireframes or AI-slop neon gradients.',
          'First articulate your complete Design Rationale (surface luminance ladder, optical typography scale, hairline border physics, smooth cubic-bezier motion curves — never bouncy, micro-interactions, and every cliché you rejected).',
          'Second, output a structured `artboardDoc` (wrkl Artboards v1) with 3 real interactive React 18 + Tailwind CSS + `lucide-react` screens: (1) `desktop` main flow (working search/filters, clickable rows opening an Inspector drawer, real Lucide icons imported from `lucide-react`), (2) `mobile` responsive screen, and (3) `empty` or `error` recovery state screen.',
          'Return strict JSON: {"title":"...","summary":"...","rationaleMarkdown":"...","stitchPrompt":"...","artboardDoc":{"domain":"ui_design","theme":{"mode":"light","accent":"#4450BE"},"screens":[{"id":"desktop","title":"Desktop · Main Flow","viewport":"desktop","stateTag":"default","format":"react","code":"import React, { useState } from \'react\';\\nimport { Search, Sparkles } from \'lucide-react\';\\nexport default function Screen() { ... }"}]},"thoughtTrail":{"optionsConsidered":["..."],"rejectedReasons":["..."],"whyChosen":"..."}}',
        ].join(' '),
        user: JSON.stringify({
          goal,
          designBar: designBar || 'Stripe precision + Apple spatial restraint & smooth fluid motion + Google AI Studio / Cloud Console clarity',
          designMd: designExcerpt,
          prd: { id: prdArt.id, title: prdArt.title, body: (prdArt.body || '').slice(0, 4500) },
          researchInsights: (resArt.body || '').slice(0, 2200),
        }),
        maxTokens: 12000,
      });

      let stitchMeta = null;
      let finalHtml = injectIconsIntoArtboardHtml(desLlm.data.htmlPreview || '');
      const artboardDoc = desLlm.data.artboardDoc && Array.isArray(desLlm.data.artboardDoc.screens) && desLlm.data.artboardDoc.screens.length
        ? { title: desLlm.data.title || `Design Pack: ${goal}`, summary: desLlm.data.summary || goal, ...desLlm.data.artboardDoc }
        : null;
      if (designProvider && (useLiveStitch || dpStatus.activeProvider === 'figma')) {
        try {
          const gen = await designProvider.generateArtboard({
            title: desLlm.data.title || `Design Pack: ${goal}`,
            prompt: desLlm.data.stitchPrompt || `${goal}\n\n${desLlm.data.summary || ''}\n\n${(desLlm.data.rationaleMarkdown || '').slice(0, 1500)}`,
            summary: desLlm.data.summary || goal,
          });
          if (gen?.liveStitch) {
            stitchMeta = {
              provider: 'stitch',
              liveStitch: true,
              stitchProjectId: gen.stitchProjectId,
              stitchProjectUrl: gen.stitchProjectUrl,
              stitchScreenId: gen.stitchScreenId,
              stitchScreenshotUrl: gen.stitchScreenshotUrl,
            };
            if (artboardDoc) {
              artboardDoc.externalLink = gen.stitchProjectUrl;
              artboardDoc.externalLabel = 'Open in Google Stitch ↗';
            } else if (gen.htmlPreview) {
              finalHtml = injectIconsIntoArtboardHtml(gen.htmlPreview);
            }
          } else if (gen?.figmaFileUrl) {
            stitchMeta = { provider: 'figma', figmaFileKey: gen.figmaFileKey, figmaFileUrl: gen.figmaFileUrl };
          }
        } catch {}
      }

      const stitchBannerMd = stitchMeta?.stitchProjectUrl
        ? `> **Live Google Stitch Screen:** [Open in Google Stitch ↗](${stitchMeta.stitchProjectUrl})${stitchMeta.stitchScreenId ? ` (Screen \`${stitchMeta.stitchScreenId}\`)` : ''}\n\n`
        : (stitchMeta?.figmaFileUrl ? `> **Linked Figma Design:** [Open in Figma ↗](${stitchMeta.figmaFileUrl})\n\n` : '');

      const desArt = mcpPlane.callTool('wl_artifact_upsert', {
        projectId,
        kind: 'design_pack',
        title: desLlm.data.title || `Design Pack: ${goal}`,
        lane: 'full_prd_design',
        parentArtifactId: prdArt.id,
        summary: desLlm.data.summary || 'Principal Design Engineer rationale + live React/Tailwind/Lucide multi-screen artboard.',
        body: `${stitchBannerMd}${desLlm.data.rationaleMarkdown || ''}`,
        artboardDoc: artboardDoc || undefined,
        htmlPreview: artboardDoc ? undefined : (finalHtml || null),
        author: 'dept2-principal-designer',
        status: 'in_review',
        thoughtTrail: {
          agent: 'Dept 2 · Principal Design Engineer',
          model: desLlm.model,
          ...(desLlm.data.thoughtTrail || {}),
        },
        metadata: { runId: run.id, ...(stitchMeta || { provider: artboardDoc ? 'artboards' : (dpStatus.activeProvider || 'artboards') }) },
      }).artifact;
      run.artifacts.designId = desArt.id;
      logStage(run, 'dept2_design', 'done', stitchMeta?.liveStitch
        ? `Created ${desArt.id} synced LIVE to Google Stitch (${stitchMeta.stitchProjectUrl}).`
        : `Created ${desArt.id} with Design Rationale & interactive Artboard.`);

      // ─── PASS 4: Dept 3 — Independent CTO Technical Feasibility Review (Fresh Codebase-Grounded Context) ───
      updateRun(run, { currentStage: 'dept3_cto_feasibility' });
      logStage(run, 'dept3_cto_feasibility', 'started', 'CTO evaluating technical feasibility, architecture, effort & 80/20 OSS parity...');

      const codebaseSummary = summarizeCodebaseForCto(repoDir);
      const feasLlm = await callLlmJson({
        system: [
          'You are the Chief Technology Officer (CTO) running an independent Technical Feasibility Review on the CPO\'s PRD and Design Pack BEFORE the CEO signs off.',
          'Be brutally honest, grounded in the real codebase summary provided.',
          'Evaluate: (1) Feasibility verdict ("feasible" | "feasible_with_adjustments" | "high_risk"), (2) Exact files/APIs touched & missing endpoints, (3) Estimated engineering effort & wave slicing, (4) Performance, security, and 80/20 wrkl OSS parity constraints, (5) Concrete counter-proposals if anything in the CPO report should be trimmed or phased.',
          'Return strict JSON: {"verdict":"feasible"|"feasible_with_adjustments"|"high_risk","title":"...","summary":"...","markdown":"...","recommendedAdjustments":["..."],"thoughtTrail":{"optionsConsidered":["..."],"rejectedReasons":["..."],"whyChosen":"..."}}',
        ].join(' '),
        user: JSON.stringify({
          goal,
          codebaseSummary,
          prd: { id: prdArt.id, title: prdArt.title, body: (prdArt.body || '').slice(0, 4000) },
          designPack: { id: desArt.id, title: desArt.title, rationale: (desArt.body || '').slice(0, 2500) },
        }),
        maxTokens: 3500,
      });

      const feasArt = mcpPlane.callTool('wl_artifact_upsert', {
        projectId,
        kind: 'feasibility_report',
        title: feasLlm.data.title || `CTO Feasibility Report: ${goal} (${String(feasLlm.data.verdict || 'feasible').toUpperCase()})`,
        lane: 'full_prd_design',
        parentArtifactId: desArt.id,
        summary: feasLlm.data.summary || `CTO verdict: ${feasLlm.data.verdict}`,
        body: feasLlm.data.markdown || '',
        citations: [
          { source: `PRD ${prdArt.id}`, note: prdArt.title },
          { source: `Design Pack ${desArt.id}`, note: desArt.title },
        ],
        author: 'cto-feasibility-reviewer',
        status: 'in_review',
        thoughtTrail: {
          agent: 'CTO · Independent Technical Feasibility Review',
          model: feasLlm.model,
          verdict: feasLlm.data.verdict,
          recommendedAdjustments: feasLlm.data.recommendedAdjustments || [],
          ...(feasLlm.data.thoughtTrail || {}),
        },
        metadata: { runId: run.id, verdict: feasLlm.data.verdict, prdId: prdArt.id, designId: desArt.id },
      }).artifact;
      run.artifacts.feasibilityId = feasArt.id;
      logStage(run, 'dept3_cto_feasibility', 'done', `CTO Feasibility Report ${feasArt.id} ready (${feasLlm.data.verdict}). Both reports awaiting CEO decision!`);

      updateRun(run, { status: 'awaiting_ceo', currentStage: 'ceo_common_ground_gate' });
    } catch (err) {
      logStage(run, run.currentStage || 'error', 'failed', err?.message || String(err));
      updateRun(run, { status: 'failed', error: err?.message || String(err) });
    }
  }

  async function reconcileWithFeasibility({ prdId, feasibilityId, ceoNotes = '', projectId = null }) {
    const prd = mcpPlane.callTool('wl_artifact_get', { id: prdId }).artifact;
    const feas = mcpPlane.callTool('wl_artifact_get', { id: feasibilityId }).artifact;
    const rec = await callLlmJson({
      system: [
        'You are the CPO reconciling your PRD with the CTO\'s Technical Feasibility Report and the CEO\'s common-ground direction.',
        'Revise the PRD cleanly so Engineering can build it without hidden surprises while preserving the core Stripe/Apple/Google visual craft.',
        'Return strict JSON: {"summary":"...","markdown":"...","thoughtTrail":{"optionsConsidered":["..."],"rejectedReasons":["..."],"whyChosen":"..."}}',
      ].join(' '),
      user: JSON.stringify({
        ceoNotes,
        originalPrd: { id: prd.id, title: prd.title, body: prd.body },
        ctoFeasibility: { id: feas.id, summary: feas.summary, body: feas.body },
      }),
      maxTokens: 4500,
    });
    const updated = mcpPlane.callTool('wl_artifact_upsert', {
      id: prd.id,
      projectId: projectId || prd.projectId,
      kind: 'prd',
      title: prd.title,
      summary: rec.data.summary || prd.summary,
      body: rec.data.markdown || prd.body,
      status: 'in_review',
      thoughtTrail: {
        agent: 'CPO · Reconciled With CTO Feasibility & CEO Direction',
        model: rec.model,
        reconciledAgainst: feasibilityId,
        ceoNotes,
        ...(rec.data.thoughtTrail || {}),
      },
    });
    return { ok: true, artifact: updated.artifact };
  }

  return {
    startRun({ projectId = null, goal, searchQueries = [], referenceUrls = [], designBar = '' } = {}) {
      if (!goal || !String(goal).trim()) throw new Error('Initiative goal is required.');
      const run = {
        id: `CPO-${randomBytes(3).toString('hex')}`,
        projectId: projectId || 'v3-orchestrator',
        goal: String(goal).trim(),
        status: 'queued',
        currentStage: 'queued',
        stages: [],
        artifacts: {},
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      runs.set(run.id, run);
      // Run asynchronously in background while exposing live stage status via GET /api/cpo/runs
      executeFullFlow(run, { projectId: run.projectId, goal: run.goal, searchQueries, referenceUrls, designBar }).catch(() => {});
      return run;
    },

    startFullFlow({ projectId = null, goal, contextHint = '', designBar = '', searchQueries = [], referenceUrls = [] } = {}) {
      const run = this.startRun({
        projectId,
        goal,
        searchQueries,
        referenceUrls,
        designBar: designBar || contextHint || '',
      });
      return { ok: true, run, runId: run.id };
    },

    listRuns() {
      return [...runs.values()].reverse().slice(0, 20);
    },

    getRun(id) {
      return runs.get(id) || null;
    },

    reconcileWithFeasibility,
  };
}
