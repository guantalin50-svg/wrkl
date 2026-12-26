/* wrkl Capture Extension — Background Service Worker
 * - Captures pixel-accurate native Retina PNG screenshots via chrome.tabs.captureVisibleTab
 * - Proxies Studio API calls from the extension worker (bypasses strict target-site CSP cleanly!)
 */
const DEFAULT_STUDIO = 'http://127.0.0.1:4310';

async function getStudioUrl() {
  const res = await chrome.storage.sync.get(['studioUrl']);
  return String(res.studioUrl || DEFAULT_STUDIO).replace(/\/+$/, '');
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    const base = await getStudioUrl();

    if (msg.type === 'GET_CONFIG') {
      const cfg = await chrome.storage.sync.get(['studioUrl', 'enabled']);
      return sendResponse({ ok: true, studioUrl: String(cfg.studioUrl || DEFAULT_STUDIO).replace(/\/+$/, ''), enabled: cfg.enabled !== false });
    }

    if (msg.type === 'CAPTURE_SCREENSHOT') {
      try {
        const winId = sender?.tab?.windowId ?? null;
        const dataUrl = await chrome.tabs.captureVisibleTab(winId, { format: 'png' });
        return sendResponse({ ok: true, dataUrl });
      } catch (err) {
        return sendResponse({ ok: false, error: err?.message || 'Screenshot capture failed' });
      }
    }

    if (msg.type === 'API_REQUEST') {
      try {
        const res = await fetch(`${base}${msg.path}`, {
          method: msg.method || 'GET',
          headers: msg.body ? { 'Content-Type': 'application/json' } : undefined,
          body: msg.body ? JSON.stringify(msg.body) : undefined,
        });
        const data = await res.json().catch(() => ({}));
        return sendResponse({ ok: res.ok, status: res.status, data });
      } catch (err) {
        return sendResponse({ ok: false, status: 0, error: err?.message || `Cannot reach Studio at ${base}` });
      }
    }
  })();
  return true;
});
