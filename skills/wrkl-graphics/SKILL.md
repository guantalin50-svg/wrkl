---
name: wrkl-graphics
description: Design and generate cohesive SVG icons, empty-state illustrations, diagrams, and custom visual assets bound to DESIGN.md palette and saved to wl-mcp Asset Manifests.
---
# /wrkl-graphics — Dept 2 Graphics & Visual Asset Studio

## Scope
Everything visual depending on what is being built: in-app UI accents, custom SVG icons, empty-state illustrations, architecture diagrams, onboarding visuals, and brand graphics.

## Steps
1. Read `DESIGN.md` (colors, ink/surface contrast, line weight, tone, Do's/Don'ts). Never invent clashing neon palettes or off-brand gradients.
2. For vector icons & empty-state illustrations: craft crisp, minimal, accessible SVGs (explicit `viewBox`, `currentColor` or exact `DESIGN.md` tokens, zero `<script>` or inline event handlers) and persist via Studio `POST /api/design/svg` (auto-sanitized).
3. For multi-screen visual concepts or raster art: pair with **Google Stitch MCP** or the configured image generator, save assets under `.wrkl/artifacts/assets/` or the repo's public assets folder.
4. Register all created assets via `wl_artifact_upsert(kind="asset_manifest", media=[...], status="in_review")` for founder sign-off.
