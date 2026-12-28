# `wrkl` v1.0 — The Open-Source Multi-Agent Software Factory

Built by **[Workloom](https://useworkloom.com)** · MIT Licensed · Zero Runtime Dependencies (Node 22+) · Polyglot (JS/TS, Rust, Python, Go, Java, Swift, Ruby)

`wrkl` is a deterministic, provider-agnostic **MCP control plane + Linear-grade Studio** that turns coding agents (**Claude Code, Codex CLI, Cursor, Antigravity, Gemini CLI, OpenCode**) into a coordinated, self-verifying engineering team — running 100% locally on your laptop or scaled out on your own Linux VM.

---

## Real Production Proof (Audited Git & Ledger Data)
Built to ship Workloom CRM — in **11.7 days** with **1 founder + 1 Linux VM**:
- **311 merged PRs** (`foundry/integration`, peaking at **56 merged PRs/day**)
- **216,501 pure-code LOC** shipped (**+174k prod + 41.5k tests** across 574 test files; lockfiles & generated files excluded)
- **300 LOC median / 617 LOC mean per PR** across ~10 files — **97.8% task completion**
- **15.9m median build**, **3.8m median peer review**, **2.7m median merge queue**, **97% prompt cache hit rate** through the built-in virtual-key budget proxy

---

## Studio v1.0 Preview

### Overview · Live Delivery Wave & Project Health Pulses
![wrkl Studio v1.0 Overview](docs/assets/studio-overview.png)

### Anti-Rot To-Dos, Notes & AI Context Injection
![wrkl Studio v1.0 To-Dos & Notes](docs/assets/studio-todos.png)

### System · Telemetry, Watchdog, Budgets & Polyglot Config
![wrkl Studio v1.0 System Telemetry](docs/assets/studio-system.png)

---

## Quickstart (60 Seconds)

### 1. Try Studio v1.0 Instantly (Zero API Keys Required)
```bash
npx github:useworkloom/wrkl demo
```
*(Or `npx @useworkloom/wrkl demo` once published to npm.)*

Opens Studio at `http://127.0.0.1:4310` with seeded agents, draggable Visual PoW comparisons, To-Dos & Project Health Pulses, Knowledge Finder, Lead Terminal, and `/mcp`.

### 2. Initialize in Any Git Repo (Polyglot)
```bash
npx github:useworkloom/wrkl init
npx github:useworkloom/wrkl up
```
`wrkl init` auto-detects your language and verification command (**Turborepo, Nx, pnpm/npm, Rust `Cargo.toml`, Go `go.mod`, Python `pytest`, Java/Kotlin Maven/Gradle, Swift `Package.swift`, Ruby `rspec`**) and scaffolds `wrkl.config.json`, `.env.example`, `.wrkl/registry/`, and `.gitignore` rules (keeping `.wrkl/data/`, `.wrkl/worktrees/`, and `.wrkl/artifacts/` untracked). When `wrkl up` runs, Refinery manages an isolated git worktree at `.wrkl/worktrees/refinery` on `wrkl/integration`.

### 3. Connect Your Coding Agent to `wrkl` MCP (Zero-Friction)
`wrkl` supports **both** live HTTP MCP (`/mcp` while `wrkl up` is running) **and** standalone stdio MCP (`wrkl mcp`, sharing the exact same `.wrkl/data/mcp` store):

- **Claude Code:**
  ```bash
  # Live Studio + HTTP MCP (recommended)
  claude mcp add --transport http wrkl http://127.0.0.1:4310/mcp
  # Or standalone stdio MCP (no background server required)
  claude mcp add wrkl -- npx -y github:useworkloom/wrkl mcp --dir .
  ```
- **Codex CLI (`~/.codex/config.toml`):**
  ```toml
  [mcp_servers.wrkl]
  url = "http://127.0.0.1:4310/mcp"
  ```
- **Cursor / Antigravity / OpenCode (`mcp.json`):**
  ```json
  {
    "mcpServers": {
      "wrkl": { "url": "http://127.0.0.1:4310/mcp" }
    }
  }
  ```

### 4. Access From Your Tablet or Phone (Optional)
```bash
npx github:useworkloom/wrkl share
```
Helps expose your local MacBook/Linux Studio privately via **Tailscale Serve** or **Cloudflare Tunnel**.

---

## What's Inside `wrkl` v1.0

1. **Deterministic Merge Queue & Watchdog**
   - Serialized `git merge --no-ff` onto your integration branch with config-driven verification (`refinery.verifyCommand`), exact `preMergeSha` auto-rollback on failure, and Watchdog recovery for rate limits, stalls, and OOMs.
2. **Embedded Lead Terminal (Desktop + Tablet)**
   - Live WebSocket PTY (`xterm.js` bundled locally — zero CDN) attached to your persisted `tmux` session or local shell, with tablet quick-keys (`Esc`, `Tab`, `Ctrl+C`, `/compact`) and a bottom chat composer.
3. **Anti-Rot To-Dos, Notes & Project Health Pulses (`wl_todo_*`, `wl_project_pulse_*`)**
   - 4 horizons (**Inbox / Triage**, **Now · Short-Lived**, **Later · Long-Lived**, **Personal & Notes**).
   - Private notes stay **100% invisible** to AI agents; top 10 active `Now` items auto-inject into `wl_context_get` so nothing is forgotten across `/compact`, and linked tasks auto-close on Merge Queue integration.
4. **Deep Audits → Interactive Artboards → Build Waves**
   - Fact-checked codebase + web research + Red-Team brief rendered in **Docs & PDF Artboard**, 1-click **Interactive React Design Artboards**, and direct promotion into Build Waves.
5. **Captures & QA (Chrome / Edge / Brave + Firefox Extension)**
   - Download the `wrkl-capture` browser extension directly from **System → Integrations** (`GET /api/extensions/wrkl-capture.zip`) to drop visual bug pins, record 90s DOM replays, HAR/WebSocket traces, and AI-narrated walkthroughs.
6. **System Telemetry, Hard/Soft Budgets & Full Harness Config**
   - Track P50/P90 build & review speed, Watchdog incidents, cost per merged PR, per-model/per-agent spend, Project → Virtual Key mapping, live Hard & Soft daily USD caps, and turn any workflow module ON/OFF from Studio.

---

## Verify Locally
```bash
npm run verify
```
Runs `scripts/public-audit.sh` (ensuring zero secrets, internal hostnames, or `.skip` shortcuts) + the full integration test suite (`node --test`).
