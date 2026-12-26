# `wrkl Artboards` — Standalone Embeddable React + Tailwind + Lucide Multi-Screen Canvas

Zero-dependency, Claude Artifacts / v0-grade interactive artboard runtime. Designed to run both inside **`wrkl` / Workloom Studio** and inside **Workloom CRM Builders** (Help Center, Frontdesk Widget, Form Builder, Newsletter Designer, Landing Pages).

## Universal Document Contract (`ArtboardDocument v1`)

```json
{
  "version": 1,
  "title": "Help Center Home",
  "domain": "help_center",
  "theme": {
    "mode": "light",
    "accent": "#4450BE",
    "ground": "#F5F5F7",
    "surface": "#FFFFFF",
    "ink": "#16181F",
    "radius": "10px"
  },
  "screens": [
    {
      "id": "desktop",
      "title": "Desktop · Knowledge Base",
      "viewport": "desktop",
      "stateTag": "default",
      "format": "react",
      "code": "import { Search, BookOpen, MessageSquare } from 'lucide-react';\nexport default function Screen() { ... }"
    }
  ]
}
```

### Supported Domains & Viewport Presets
- **Domains:** `ui_design`, `help_center`, `frontdesk`, `form`, `newsletter`, `landing_page`
- **Viewports:** `desktop` (1280px), `tablet` (820px), `mobile` (390px), `email` (600px), `widget` (400px)

### Embedding in Workloom CRM (`apps/web`)
1. Import `renderArtboardCanvasHtml(doc, { embed: true })` (or POST to `/api/artboards/render`).
2. Render inside `<iframe sandbox="allow-scripts allow-forms" srcDoc={html} />`.
3. Live-update customer branding without reloading via `postMessage`:
   - `iframe.contentWindow.postMessage({ type: 'wrkl-artboard:update-tokens', tokens: { accent: '#0F6B48', radius: '14px' } }, '*')`
   - `iframe.contentWindow.postMessage({ type: 'wrkl-artboard:set-theme', mode: 'dark' }, '*')`
   - `iframe.contentWindow.postMessage({ type: 'wrkl-artboard:select-screen', screenId: 'mobile' }, '*')`
