# `wrkl` — The Anti-Slop Monorepo Software Factory

Built by **[Workloom](https://useworkloom.com)** · MIT Licensed · Zero Runtime Dependencies (Node 22+)

`wrkl` is a deterministic, provider-agnostic **MCP control plane and multi-agent engineering harness** that turns parallel coding agents into a disciplined software factory — with exclusive file-path locks, a serialized merge train (**Refinery**), server-side diff integrity audits, active 3-layer memory, and a **Playwright Visual Polish Critic**.

---

## Quickstart (60 Seconds)

### Try the Studio Control Room (Zero API Keys Required)
```bash
npx @useworkloom/wrkl demo
```
Opens the **Obsidian Telemetry** dashboard at `http://127.0.0.1:4310` with a seeded wave, Before/After Visual PoW lightbox, Decision Ledger, owner-locked threaded Inbox, and `/mcp` endpoint.

### Initialize in Your Repo
```bash
npx @useworkloom/wrkl init
npx @useworkloom/wrkl up
```
`wrkl init` verifies Git + Node 22+, auto-detects your monorepo verification command (Turborepo, Nx, pnpm, npm, Go, or pytest), and scaffolds `wrkl.config.json`, `.env.example`, and `.wrkl/registry/`.

*(Python users can also install the CLI shim via `pip install wrkl`.)*

---

## The 4 Core Differentiators

1. **Deterministic Refinery Merge Train**
   - Serialized `git merge --no-ff` onto your integration branch with pre-flight `git merge-tree` conflict detection before review even starts.
   - Config-driven affected-only verification (`refinery.verifyCommand`), warm build cache, exact `preMergeSha` rollback on failure, and instant `WAVE_COMPLETE` push events.
2. **Server-Side Diff Integrity Audit (`wl_task_submit_pow`)**
   - Deterministically blocks empty `0`-file commits and newly introduced `.skip(`, `.only(`, `@ts-ignore`, `@ts-nocheck`, or `eslint-disable` shortcuts at the control plane before a reviewer ever wastes tokens.
3. **Active 3-Layer Operational & Architectural Memory**
   - **Decision Ledger (`decisions.json`):** Hard-capped at `<= 20` crisp rules (`<= 240` chars each), automatically injected into every worker's context pack so agents never reverse architectural rulings.
   - **Auto-Distilled Pitfalls (`pitfalls.json`):** Every rejected review or Refinery rollback appends a path-scoped lesson; repeated mistakes increment `occurrences` and flag `promoteToGuardrail: true`.
   - **Learned Timing Baselines (`baselines.json`):** Tracks rolling `p50` / `p90` durations per `(stage, scope)` so **Deacon** (the external watchdog) proactively detects stalled runs and memory throttling.
4. **Playwright Visual Polish Critic & Before/After Visual PoW**
   - UI tasks attach real Before/After PNG screenshots rendered in Studio's side-by-side lightbox (auto-pruned 48h after merge).
   - Every UI wave can automatically spawn a bounded (`maxReviewRounds: 2`) **Visual Polish Critic** pass that drives real Playwright interactions (`click`, `Escape`, scroll, refresh, mobile + desktop viewports) before closing the wave.

---

## Real Production Proof

Proven internally at **[Workloom](https://useworkloom.com)** on a 100-package production TypeScript monorepo:
- **51 merged tasks in ~12 hours** (`32/32` across 5 strictly-gated waves in **5h 44m** overnight, **487 files**, **+9,184 / -2,252 lines**)
- **0 git merge conflicts** & **0 state clobbers**
- **88% first-pass review acceptance** (`0.41` avg rework rounds/task)
- **57/57 live Playwright E2E green** & **44/44 apps at 0 audit findings**
- **96% prompt-cache hit rate** on Azure AI Foundry (`DeepSeek-V4.1-Flash-1017` via zero-key Entra ID Managed Identity)

---

## ToS & Auth

`wrkl` is strictly a **deterministic orchestration and governance layer** (file-path locks, Refinery merge queue, Diff Integrity Audit, 3-layer memory, Playwright Visual Polish Critic, and optional hard-USD spend circuit breakers).

- **Cloud APIs are the primary parallel engine:** Configure Azure AI Foundry (via Entra ID/OIDC or API key), OpenAI API, Anthropic API, or Gemini API in `wrkl.config.json` with configurable soft/hard daily USD caps.
- **Unmodified local CLIs only:** `wrkl` spawns the user's locally installed official binaries (`claude`, `codex`, `agy`, `opencode`) strictly via supported headless CLI / MCP interfaces, allowing **at most one local runner per provider**.
- **Zero credential harvesting or account pooling:** `wrkl` never proxies OAuth tokens, never reads local CLI credential stores, never calls undocumented internal provider endpoints, and does **not** support multi-account consumer subscription pooling. When a local CLI hits a rate limit, work fails over strictly to a configured Cloud API or another provider.

---

## Built by Workloom

`wrkl` was built to power **[Workloom](https://useworkloom.com)** — the AI-native CRM & workspace OS.
Contributions, issues, and adapters are welcome under the [MIT License](./LICENSE).
