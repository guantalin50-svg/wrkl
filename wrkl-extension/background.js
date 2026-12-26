/* wrkl Capture Extension — Background Service Worker
 * - Auto-injects into already-open http/https tabs on install/reload (so reload never breaks active tabs)
 * - Captures pixel-accurate native Retina PNG screenshots via chrome.tabs.captureVisibleTab
 * - Proxies Studio API calls from the extension worker (bypasses strict target-site CSP cleanly)
 * - Pluggable Speech-to-Text engine (default: Native Browser; optional BYOK: ElevenLabs Scribe, extensible)
 */
const DEFAULT_STUDIO = 'http://127.0.0.1:4310';

async function getStudioUrl() {
  const res = await chrome.storage.sync.get(['studioUrl']);
  return String(res.studioUrl || DEFAULT_STUDIO).replace(/\/+$/, '');
}

async function getSttConfig({ includeSecret = false } = {}) {
  const res = await chrome.storage.local.get(['sttProvider', 'elevenlabsApiKey']);
  const provider = res.sttProvider === 'elevenlabs' ? 'elevenlabs' : 'browser';
  const apiKey = String(res.elevenlabsApiKey || '').trim();
  const base = { provider, hasApiKey: Boolean(apiKey) };
  if (includeSecret) base.apiKey = apiKey;
  return base;
}

function dataUrlToBlob(dataUrl, fallbackMime = 'audio/webm') {
  const m = String(dataUrl || '').match(/^data:([^;,]+)(?:;[^,]*)?;base64,(.+)$/i);
  if (!m) throw new Error('Invalid audio payload');
  const mime = m[1] || fallbackMime;
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { blob: new Blob([bytes], { type: mime }), mime };
}

function groupWordsIntoSegments(words = []) {
  const segments = [];
  let curText = '';
  let curStartMs = null;
  let wordCount = 0;
  for (const w of words) {
    if (!w || w.type === 'audio_event') continue;
    const tok = String(w.text || '');
    if (curStartMs == null && typeof w.start === 'number') curStartMs = Math.round(w.start * 1000);
    curText += tok;
    if (w.type === 'word') wordCount++;
    const elapsed = curStartMs != null && typeof w.end === 'number' ? (w.end * 1000 - curStartMs) : 0;
    if ((/[.!?]\s*$/.test(curText) && wordCount >= 3) || wordCount >= 16 || elapsed >= 6500) {
      const clean = curText.trim();
      if (clean) segments.push({ tOffsetMs: curStartMs || 0, text: clean });
      curText = '';
      curStartMs = null;
      wordCount = 0;
    }
  }
  if (curText.trim()) segments.push({ tOffsetMs: curStartMs || 0, text: curText.trim() });
  return segments;
}

async function transcribeWithElevenLabs({ audioDataUrl, apiKey }) {
  if (!apiKey) return { ok: false, error: 'ElevenLabs API key not set. Add it in the wrkl Capture extension popup.' };
  const { blob, mime } = dataUrlToBlob(audioDataUrl, 'audio/webm');
  const ext = mime.includes('mp4') ? 'mp4' : (mime.includes('ogg') ? 'ogg' : 'webm');

  // Prefer scribe_v2; automatically fall back to scribe_v1 if account tier rejects v2
  for (const modelId of ['scribe_v2', 'scribe_v1']) {
    const fd = new FormData();
    fd.append('file', blob, `capture-voice.${ext}`);
    fd.append('model_id', modelId);
    fd.append('timestamps_granularity', 'word');

    const res = await fetch('https://api.elevenlabs.io/v1/speech-to-text', {
      method: 'POST',
      headers: { 'xi-api-key': apiKey },
      body: fd,
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      const text = String(data.text || '').trim();
      const segments = Array.isArray(data.words) && data.words.length
        ? groupWordsIntoSegments(data.words)
        : (text ? [{ tOffsetMs: 0, text }] : []);
      return { ok: true, provider: 'elevenlabs', model: modelId, text, segments };
    }
    const detail = data?.detail?.message || data?.detail || data?.message || `HTTP ${res.status}`;
    if (modelId === 'scribe_v2' && (res.status === 400 || res.status === 404 || res.status === 422)) {
      continue;
    }
    return { ok: false, error: `ElevenLabs STT failed: ${String(detail).slice(0, 180)}` };
  }
  return { ok: false, error: 'ElevenLabs STT failed.' };
}

// Pluggable provider registry — add deepgram / openai / etc. here later
const STT_PROVIDERS = {
  elevenlabs: transcribeWithElevenLabs,
};

function isInjectableUrl(url = '') {
  return /^https?:\/\//i.test(String(url));
}

async function injectTab(tabId) {
  try {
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
      const stt = await getSttConfig({ includeSecret: false });
      return sendResponse({ ok: true, studioUrl: String(cfg.studioUrl || DEFAULT_STUDIO).replace(/\/+$/, ''), enabled: cfg.enabled !== false, stt });
    }

    if (msg.type === 'GET_STT_CONFIG') {
      const stt = await getSttConfig({ includeSecret: false });
      return sendResponse({ ok: true, ...stt });
    }

    if (msg.type === 'SET_STT_CONFIG') {
      // Only accept key mutations from our own extension pages/popup, never from target web pages
      const ownOrigin = `chrome-extension://${chrome.runtime.id}/`;
      if (!String(sender?.url || '').startsWith(ownOrigin)) {
        return sendResponse({ ok: false, error: 'Forbidden from non-extension page' });
      }
      const updates = {};
      if (msg.provider === 'browser' || msg.provider === 'elevenlabs') updates.sttProvider = msg.provider;
      if (typeof msg.apiKey === 'string') updates.elevenlabsApiKey = msg.apiKey.trim();
      await chrome.storage.local.set(updates);
      const stt = await getSttConfig({ includeSecret: false });
      return sendResponse({ ok: true, ...stt });
    }

    if (msg.type === 'TRANSCRIBE_AUDIO') {
      try {
        const stt = await getSttConfig({ includeSecret: true });
        const fn = STT_PROVIDERS[stt.provider];
        if (!fn) return sendResponse({ ok: false, error: `Provider '${stt.provider}' runs natively in browser.` });
        const out = await fn({ audioDataUrl: msg.audioDataUrl, apiKey: stt.apiKey });
        return sendResponse(out);
      } catch (err) {
        return sendResponse({ ok: false, error: err?.message || 'Transcription failed' });
      }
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
