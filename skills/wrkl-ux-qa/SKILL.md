---
name: wrkl-ux-qa
description: Run Loop B autonomous Playwright video/keyframe Customer-First UX QA against Nielsen 10 Heuristics + DESIGN.md + PRD, and auto-draft Release Docs & Changelogs.
---
# /wrkl-ux-qa — Dept 4 Loop B Product & UX QA + Release Docs

## Philosophy
Dev QA checks "does code compile and pass assertions?" Product & UX QA checks **"would a busy, non-technical customer understand, trust, and enjoy this?"**

## Steps
1. Trigger Loop B via Studio `POST /api/qa/evaluate` or `wl_qa_video_evaluate(targetUrl, prdArtifactId, generateReleaseDocs=true)`.
2. Inspect the captured **Desktop (1440x900) + Mobile (390x844)** walkthrough video (`.webm`), keyframes, console/network errors, reload recovery, horizontal overflow, and plain-language copy check.
3. Score against **Nielsen's 10 Usability Heuristics**, `DESIGN.md`, and the linked PRD's EARS acceptance criteria.
4. For any **P0/P1 UX defect**: attach timestamped keyframes and file a focused Engineering rework task via `wl_story_create(lane="fast_track")`.
5. On Pass: review the auto-generated `release_docs` artifact (Changelog + Customer Guide) and feed any observed customer friction back into Dept 1's Opportunity Tree.
