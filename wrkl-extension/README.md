# wrkl Capture · Chrome & Firefox Extension

Pin React and DOM elements, freeze hover states, record 90-second rolling DOM replays, capture redacted console/HAR/GraphQL/WebSocket telemetry, and record AI-narrated multi-step walkthroughs — streaming straight into your local **`wrkl` Studio** (`http://127.0.0.1:4310`) and **MCP**.

> **Pre-packaged downloads (while Chrome Web Store verification is in progress):**
> - **Chrome / Edge / Brave:** [wrkl-capture-chrome-v1.0.0.zip](https://github.com/useworkloom/wrkl/releases/download/v1.0.0/wrkl-capture-chrome-v1.0.0.zip)
> - **Firefox:** [wrkl-capture-firefox-v1.0.0.zip](https://github.com/useworkloom/wrkl/releases/download/v1.0.0/wrkl-capture-firefox-v1.0.0.zip)

## Install Unpacked in 30 Seconds

### Chrome / Edge / Brave
1. Download and unzip `wrkl-capture-chrome-v1.0.0.zip` (or use this `wrkl-extension/` folder directly from a git clone).
2. Open `chrome://extensions` (or `edge://extensions` / `brave://extensions`).
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the unzipped folder.
5. Click the **wrkl Capture** icon, verify the Studio URL (`http://127.0.0.1:4310` or your private Tailscale URL), and press **`Alt+Shift+B`** on any tab to pin bugs or **`Alt+Shift+W`** to start an AI-narrated walkthrough.

### Firefox
1. Download and unzip `wrkl-capture-firefox-v1.0.0.zip` (has `manifest.firefox.json` promoted to `manifest.json`).
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on...** and select `manifest.json` from the unzipped folder.

## Shortcuts & Features
- **`Alt+Shift+B`** — Pin a DOM/React element or screen area (with hover/animation freeze + annotation editor).
- **`Alt+Shift+W`** — Start or finish a multi-page AI-narrated walkthrough (browser mic or optional ElevenLabs BYOK key).
- **90-second Instant Replay** — Rolling DOM snapshots + console errors + failed `fetch`/XHR/GraphQL/WebSocket payloads with automatic redaction of passwords, cookies, JWTs, and API keys.
- **2-Way Studio & MCP Sync** — Captures appear inside **Studio → Captures & QA** and expose structured bug bundles to Claude Code, Codex, and Cursor via MCP.
