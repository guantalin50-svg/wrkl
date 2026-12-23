---
name: wrkl-product
description: Interactive Human-in-the-Loop Product Discovery, Opportunity Solution Tree, User Psychology, CPO Skeptic review, and EARS PRD drafting wired to wl-mcp.
---
# /wrkl-product — Dept 1 Product Management & PRD Session

## Core Rule: Human-Selected Lane Routing
Always confirm the lane with the human first:
- **Full PRD + Design Flow (`full_prd_design`)**: Discovery -> Opportunity Solution Tree -> User Psychology & Synthetic Panel -> Adversarial CPO Skeptic -> Approved PRD -> Dept 2 (Google Stitch / UI Design) -> Engineering.
- **Fast-Track Mode (`fast_track`)**: Even for a small or pre-planned new feature, skip upstream ceremony and create a crisp Engineering Story via `wl_story_create(lane="fast_track")`.

## Full PRD Flow Steps
1. Call `wl_context_get` and `wl_artifact_list(kind="competitor_dossier")` to pull `PRODUCT_BIBLE.md` and grounded market citations.
2. Build an **Opportunity Solution Tree** (Outcome -> Customer Pain Points -> Candidate Solutions -> Riskiest Assumptions) and save via `wl_artifact_upsert(kind="opportunity_tree")`.
3. Run a **User Psychology & Synthetic Panel** check: how does a busy, non-technical customer perceive this in the first 5 seconds? Where are cognitive load, trust, or loss-aversion traps?
4. Run an **Adversarial CPO Skeptic Pass** (max 2 loops): explicitly list what we should **CUT** to keep the feature focused and shippable.
5. Write the PRD with **EARS Acceptance Criteria** (`WHEN ... THE SYSTEM SHALL ...`, `IF ... THEN ...`), non-goals, edge cases (double-click, mid-load, refresh, empty/error states), and citations via `wl_artifact_upsert(kind="prd", status="in_review")`.
6. Pause for explicit Owner approval (`wl_artifact_approve(verdict="approve", actor="owner")`) before handing off to `/wrkl-design` or Engineering.
