const DEFAULT_STUDIO = 'http://127.0.0.1:4310';
const urlInput = document.getElementById('url');
const cntEl = document.getElementById('cnt');
const statusEl = document.getElementById('status');
const openLink = document.getElementById('btn-open');

function setStatus(msg, isErr = false) {
  statusEl.textContent = msg;
  statusEl.classList.toggle('err', isErr);
}

async function loadState() {
  const cfg = await chrome.storage.sync.get(['studioUrl']);
  const base = String(cfg.studioUrl || DEFAULT_STUDIO).replace(/\/+$/, '');
  urlInput.value = base;
  openLink.href = `${base}/#captures`;
  const res = await chrome.runtime.sendMessage({ type: 'API_REQUEST', path: '/api/captures?status=open&limit=1' }).catch(() => null);
  if (res?.ok && res.data?.counts) {
    cntEl.textContent = `${res.data.counts.open} open`;
    cntEl.classList.remove('offline');
    setStatus(`Connected to ${base}`);
  } else {
    cntEl.textContent = 'offline';
    cntEl.classList.add('offline');
    setStatus(`Cannot reach ${base} — check URL and click Connect`, true);
  }
}

async function saveUrlAndConnect() {
  const clean = urlInput.value.trim().replace(/\/+$/, '') || DEFAULT_STUDIO;
  urlInput.value = clean;
  setStatus(`Connecting to ${clean}…`);
  await chrome.storage.sync.set({ studioUrl: clean });
  await loadState();
}

urlInput.addEventListener('change', saveUrlAndConnect);
urlInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); saveUrlAndConnect(); } });
document.getElementById('btn-save-url')?.addEventListener('click', saveUrlAndConnect);

async function sendToActiveTab(payload) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    setStatus('No active browser tab found.', true);
    return;
  }
  const r = await chrome.runtime.sendMessage({ type: 'SEND_TO_TAB', tabId: tab.id, payload }).catch((e) => ({ ok: false, error: e.message }));
  if (r?.ok) {
    window.close();
  } else {
    setStatus(r?.error || 'Open a regular http/https tab to pin elements.', true);
  }
}

document.getElementById('btn-pin').onclick = () => sendToActiveTab({ type: 'START_PIN' });
document.getElementById('btn-area').onclick = () => sendToActiveTab({ type: 'START_AREA' });
document.getElementById('btn-replay').onclick = () => sendToActiveTab({ type: 'START_REPLAY' });
document.getElementById('btn-video').onclick = () => sendToActiveTab({ type: 'START_VIDEO' });
document.getElementById('btn-freeze').onclick = () => sendToActiveTab({ type: 'TOGGLE_FREEZE' });
document.getElementById('btn-toggle').onclick = () => sendToActiveTab({ type: 'TOGGLE_OVERLAY' });
document.getElementById('btn-send').onclick = async () => {
  setStatus('Sending open batch…');
  const res = await chrome.runtime.sendMessage({ type: 'API_REQUEST', method: 'POST', path: '/api/captures/send-batch', body: {} }).catch(() => null);
  if (res?.ok && res.data?.ok) {
    setStatus(`Sent ${res.data.count} item(s) (${res.data.batchId})`);
    loadState();
  } else {
    setStatus(res?.data?.error || res?.error || 'No open captures to send.', true);
  }
};

loadState();
