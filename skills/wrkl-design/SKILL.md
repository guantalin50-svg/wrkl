---
name: wrkl-design
description: Upstream UI/UX design session grounded in DESIGN.md and component REFERENCE.md, generating interactive multi-screen artboards via Google Stitch MCP (v1) or local HTML previews.
---
# /wrkl-design — Dept 2 Upstream UI/UX & Google Stitch Artboards

## Grounding Rules (Zero Design-System Orphans)
1. Read `DESIGN.md` and any component references (e.g. `packages/ui/REFERENCE.md`, `packages/blocks/REFERENCE.md`) FIRST.
2. Read the approved PRD via `wl_artifact_get`.
3. Reuse existing components and tokens wherever possible; explicitly declare any **New Component Requests** and **Asset Requests** (`/wrkl-graphics`).

## Workflow
1. Propose 2-3 clear UX directions covering desktop + mobile, loading, empty, error, and mid-action states.
2. Generate interactive artboards via **Google Stitch MCP** (`POST /api/design/artboard` with `provider="stitch"` or Stitch MCP tools `generate_screen_from_text`, `edit_screens`, `fetch_screen_code`, `fetch_screen_image`), falling back cleanly to `DESIGN.md`-bound HTML/CSS artboards when offline.
3. Save the complete `design_pack` via `wl_artifact_upsert(kind="design_pack", htmlPreview=..., parentArtifactId=prdId, status="in_review")`.
4. Point the founder to the Studio **Product & Design** tab to preview Desktop & Mobile artboards and click **Approve** (`wl_artifact_approve`) before Engineering slices code tasks.
