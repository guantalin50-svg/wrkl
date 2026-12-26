const DEFAULT_STUDIO = 'http://127.0.0.1:4310';
const urlInput = document.getElementById('url');
const cntEl = document.getElementById('cnt');
const statusEl = document.getElementById('status');
const openLink = document.getElementById('btn-open');

async function loadState() {
  const cfg = await chrome.storage.sync.get(['studioUrl']);
  const base = String(cfg.studioUrl || DEFAULT_STUDIO).replace(/\/+$/, '');
  urlInput.value = base;
  openLink.href = `${base}/#captures`;
  const res = await chrome.runtime.sendMessage({ type: 'API_REQUEST', path: '/api/captures?status=open&limit=1' }).catch(() => null);
  if (res?.ok && res.data?.counts) {
    cntEl.textContent = `${res.data.counts.open} open`;
    statusEl.textContent = `Connected to ${base}`;
  } else {
    cntEl.textContent = 'offline';
    statusEl.textContent = `Cannot reach ${base} — check URL`;
  }
}

async function saveUrlAndConnect() {
  const clean = urlInput.value.trim().replace(/\/+$/, '') || DEFAULT_STUDIO;
  urlInput.value = clean;
  statusEl.textContent = `Connecting to ${clean}…`;
  await chrome.storage.sync.set({ studioUrl: clean });
  await loadState();
}

urlInput.addEventListener('change', saveUrlAndConnect);
urlInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); saveUrlAndConnect(); } });
document.getElementById('btn-save-url')?.addEventListener('click', saveUrlAndConnect);

async function sendToActiveTab(payload) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  const r = await chrome.runtime.sendMessage({ type: 'SEND_TO_TAB', tabId: tab.id, payload }).catch(() => null);
  if (r?.ok) {
    window.close();
  } else {
    statusEl.textContent = r?.error || 'Open a regular http/https tab to pin elements.';
  }
}

document.getElementById('btn-pin').onclick = () => sendToActiveTab({ type: 'START_PIN' });
document.getElementById('btn-toggle').onclick = () => sendToActiveTab({ type: 'TOGGLE_OVERLAY' });
document.getElementById('btn-send').onclick = async () => {
  statusEl.textContent = 'Sending open batch…';
  const res = await chrome.runtime.sendMessage({ type: 'API_REQUEST', method: 'POST', path: '/api/captures/send-batch', body: {} }).catch(() => null);
  if (res?.ok && res.data?.ok) {
    statusEl.textContent = `Sent ${res.data.count} item(s) (${res.data.batchId})`;
    loadState();
  } else {
    statusEl.textContent = res?.data?.error || res?.error || 'No open captures to send.';
  }
};

loadState();
