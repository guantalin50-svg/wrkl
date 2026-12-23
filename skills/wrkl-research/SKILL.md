---
name: wrkl-research
description: Run live competitor, market, and user-psychology research with real citations and screenshots, saving a grounded Competitor Dossier into wl-mcp.
---
# /wrkl-research — Dept 1 Competitor & Market Research

## Purpose
Ground product decisions in **real market evidence** (competitor pages, pricing, changelogs, docs, user reviews) rather than LLM assumptions.

## Steps
1. Call `wl_context_get` and inspect `PRODUCT_BIBLE.md` (if present) to understand our positioning, ICP, and existing features.
2. Ask the founder which competitors, market segment, or user problem to examine (or propose the top 3-5 competitors first).
3. Capture live public evidence via Studio `POST /api/research/capture` (or web search + Playwright capture) — record exact URLs, pricing signals, onboarding friction, and screenshots.
4. Synthesize a **Comparative Gap Matrix** highlighting:
   - What competitors do better (UX psychology, speed, clarity, pricing)
   - Where competitors frustrate users (real review complaints / complexity traps)
   - Where we have a clear unfair advantage
5. Save the dossier via `wl_artifact_upsert(kind="competitor_dossier", citations=[...])` and ask the founder if they want to move into `/wrkl-product` (Full PRD Flow) or Fast-Track directly to Engineering.
