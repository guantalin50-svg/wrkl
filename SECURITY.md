# Security Policy

## Local-First Security Model

- **Loopback by default:** `wrkl up` binds strictly to `127.0.0.1:4310` (never `0.0.0.0`) so Studio, `/mcp`, the Virtual-Key Proxy, and the Embedded Lead Terminal are never exposed to the public internet unless you explicitly tunnel them (e.g., via private Tailscale Serve).
- **Zero-trust privacy for Personal Notes:** Items in `Personal & Notes` (`visibility: "private"`) are strictly excluded from all MCP tools (`wl_todo_list`, `wl_context_get`) unless explicitly shared by the user.
- **No secrets in git or prompts:** `wrkl` redacts bearer tokens, JWTs, API keys, and password inputs in Browser Captures, HAR traces, and DOM replays.
- **Hard & Soft Budget Caps:** The Virtual-Key Proxy enforces hard daily UTC USD limits to prevent runaway agent spend.
- **Browser Extension Permissions (`<all_urls>`):** `wrkl-capture` requests `<all_urls>` solely so developers can pin visual bugs and capture local/staging HAR & console traces on any localhost port or staging domain they test. Captures are transmitted **only** to the Studio URL explicitly configured in the extension popup (default `http://127.0.0.1:4310`), with zero third-party telemetry or cloud uploads.

## Reporting a Vulnerability

Please email **security@useworkloom.com** with reproduction details. Do not open public GitHub issues for undisclosed security vulnerabilities. We aim to acknowledge reports within 48 hours.
