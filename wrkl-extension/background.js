/* wrkl Capture Extension — Background Service Worker
 * - Auto-injects into already-open http/https tabs on install/reload (so reload never breaks active tabs)
 * - Captures pixel-accurate native Retina PNG screenshots via chrome.tabs.captureVisibleTab
 * - Proxies Studio API calls from the extension worker (bypasses strict target-site CSP cleanly)
 */
const DEFAULT_STUDIO = 'http://127.0.0.1:4310';

async function getStudioUrl() {
  const res = await chrome.storage.sync.get(['studioUrl']);
  return String(res.studioUrl || DEFAULT_STUDIO).replace(/\/+$/, '');
}

function isInjectableUrl(url = '') {
  return /^https?:\/\//i.test(String(url));
}

async function injectTab(tabId) {
  try {
    // MAIN-world telemetry hook (non-fatal if a restricted frame rejects it)
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ['page-hook.js'], world: 'MAIN' });
    } catch {}
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'Script injection blocked on this tab.' };
  }
}

async function ensureInjected(tabId) {
  try {
    const res = await chrome.tabs.sendMessage(tabId, { type: 'PING' });
    if (res?.ok) return { ok: true };
  } catch {}
  return injectTab(tabId);
}

async function reinjectAllOpenTabs() {
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (tab.id && isInjectableUrl(tab.url)) {
        await injectTab(tab.id);
      }
    }
  } catch {}
}

chrome.runtime.onInstalled?.addListener(() => { reinjectAllOpenTabs(); });
chrome.runtime.onStartup?.addListener(() => { reinjectAllOpenTabs(); });

chrome.commands?.onCommand?.addListener(async (command) => {
  if (command !== 'start-pin') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !isInjectableUrl(tab.url)) return;
  const inj = await ensureInjected(tab.id);
  if (inj.ok) {
    chrome.tabs.sendMessage(tab.id, { type: 'START_PIN' }).catch(() => {});
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    const base = await getStudioUrl();

    if (msg.type === 'SEND_TO_TAB') {
      const tab = await chrome.tabs.get(msg.tabId).catch(() => null);
      if (!tab || !isInjectableUrl(tab.url)) {
        return sendResponse({ ok: false, error: 'Cannot attach to a Chrome system page — switch to a regular website tab (http/https).' });
      }
      const inj = await ensureInjected(msg.tabId);
      if (!inj.ok) {
        return sendResponse({ ok: false, error: inj.error || 'Could not inject capture overlay into this tab.' });
      }
      try {
        const res = await chrome.tabs.sendMessage(msg.tabId, msg.payload);
        return sendResponse({ ok: true, res });
      } catch (err) {
        return sendResponse({ ok: false, error: err?.message || 'Could not reach tab content script.' });
      }
    }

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
