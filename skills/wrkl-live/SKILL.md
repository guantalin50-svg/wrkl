---
name: wrkl-live
description: Launch a pre-scoped Loop A Studio Live Room session (WebRTC voice + screen share + live wl-mcp tool calls) using GPT-1.2 Live (default) or Gemini Live Duplex.
---
# /wrkl-live — Loop A Live Co-Design Room (Voice + Screen Share)

## Steps
1. Ask the founder (if not already stated):
   - **Partner Role**: `product_manager`, `ui_ux_designer`, or `product_qa`
   - **Routing Lane**: `full_prd_design` or `fast_track`
   - **Live Provider**: defaults to **OpenAI GPT-1.2 Live** (`openai-realtime`); switchable to **Gemini Live Duplex** (`gemini-live`) or `custom`.
2. Call `wl_live_session_start(role, lane, provider, artifactId, goal)`.
3. Give the founder the returned `roomUrl` so they can open Studio's **Live Room** tab, share their screen, and speak naturally while live `wl-mcp` tool calls save PRDs, decisions, and UX issues in real time.
