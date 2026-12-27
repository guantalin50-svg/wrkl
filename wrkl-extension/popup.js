const DEFAULT_STUDIO = 'http://127.0.0.1:4310';
const urlInput = document.getElementById('url');
const cntEl = document.getElementById('cnt');
const statusEl = document.getElementById('status');
const openLink = document.getElementById('btn-open');
const sttSelect = document.getElementById('stt-provider');
const elWrap = document.getElementById('elevenlabs-key-wrap');
const elKeyInput = document.getElementById('el-key');
const elHint = document.getElementById('el-hint');
const aiSelect = document.getElementById('ai-provider');
const aiWrap = document.getElementById('ai-key-wrap');
const aiKeyInput = document.getElementById('ai-key');
const aiHint = document.getElementById('ai-hint');

function setStatus(msg, isErr = false) {
  statusEl.textContent = msg;
  statusEl.classList.toggle('err', isErr);
}

function renderSttUi(stt) {
  const provider = stt?.provider === 'elevenlabs' ? 'elevenlabs' : 'browser';
  sttSelect.value = provider;
  elWrap.style.display = provider === 'elevenlabs' ? 'block' : 'none';
  if (stt?.hasApiKey) {
    elKeyInput.placeholder = '•••••••••••• (key saved — paste new to replace)';
    elHint.textContent = 'ElevenLabs Scribe v3 active (stored locally in chrome.storage.local).';
    elHint.classList.add('ok');
  } else {
    elKeyInput.placeholder = 'sk_… ElevenLabs API key';
    elHint.textContent = 'Add your ElevenLabs API key for Scribe v3 STT (falls back to native browser if empty).';
    elHint.classList.remove('ok');
  }
}

function renderAiUi(ai) {
  const provider = ['gemini', 'openai'].includes(ai?.provider) ? ai.provider : 'studio';
  aiSelect.value = provider;
  aiWrap.style.display = provider === 'studio' ? 'none' : 'block';
  const lbl = provider === 'gemini' ? 'Gemini' : 'OpenAI';
  if (ai?.hasApiKey) {
    aiKeyInput.placeholder = '•••••••••••• (key saved — paste new to replace)';
    aiHint.textContent = `BYOK ${lbl} Vision active (stored locally only — never saved on Studio server).`;
    aiHint.classList.add('ok');
  } else {
    aiKeyInput.placeholder = provider === 'gemini' ? 'AIza… Gemini API key' : 'sk-… OpenAI API key';
    aiHint.textContent = `Paste your ${lbl} API key above (or switch to Studio Built-In AI).`;
    aiHint.classList.remove('ok');
  }
}

async function loadState() {
  const cfg = await chrome.storage.sync.get(['studioUrl']);
  const base = String(cfg.studioUrl || DEFAULT_STUDIO).replace(/\/+$/, '');
  urlInput.value = base;
  openLink.href = `${base}/#captures`;

  const [stt, ai] = await Promise.all([
    chrome.runtime.sendMessage({ type: 'GET_STT_CONFIG' }).catch(() => ({ provider: 'browser', hasApiKey: false })),
    chrome.runtime.sendMessage({ type: 'GET_AI_CONFIG' }).catch(() => ({ provider: 'studio', hasApiKey: false })),
  ]);
  renderSttUi(stt);
  renderAiUi(ai);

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

sttSelect.addEventListener('change', async () => {
  elWrap.style.display = sttSelect.value === 'elevenlabs' ? 'block' : 'none';
  const stt = await chrome.runtime.sendMessage({ type: 'SET_STT_CONFIG', provider: sttSelect.value }).catch(() => null);
  if (stt?.ok) {
    renderSttUi(stt);
    setStatus(stt.provider === 'elevenlabs'
      ? (stt.hasApiKey ? 'Mic set to ElevenLabs Scribe' : 'Paste your ElevenLabs API key above and click Save')
      : 'Mic set to Native Browser (Free)');
  }
});

async function saveElevenLabsKey() {
  const key = elKeyInput.value.trim();
  if (!key) { elKeyInput.focus(); return; }
  const stt = await chrome.runtime.sendMessage({ type: 'SET_STT_CONFIG', provider: 'elevenlabs', apiKey: key }).catch(() => null);
  elKeyInput.value = '';
  if (stt?.ok) {
    renderSttUi(stt);
    setStatus('ElevenLabs API key saved locally ✓');
  }
}

document.getElementById('btn-save-el').onclick = saveElevenLabsKey;
elKeyInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); saveElevenLabsKey(); } });
document.getElementById('btn-clear-el').onclick = async () => {
  const stt = await chrome.runtime.sendMessage({ type: 'SET_STT_CONFIG', provider: 'browser', apiKey: '' }).catch(() => null);
  elKeyInput.value = '';
  if (stt?.ok) {
    renderSttUi(stt);
    setStatus('Removed ElevenLabs key — switched to Native Browser mic');
  }
};

aiSelect.addEventListener('change', async () => {
  aiWrap.style.display = aiSelect.value === 'studio' ? 'none' : 'block';
  const ai = await chrome.runtime.sendMessage({ type: 'SET_AI_CONFIG', provider: aiSelect.value }).catch(() => null);
  if (ai?.ok) {
    renderAiUi(ai);
    setStatus(ai.provider === 'studio'
      ? 'AI Agent set to Studio Built-In AI'
      : (ai.hasApiKey ? `AI Agent set to BYOK ${ai.provider}` : `Paste your ${ai.provider} API key above and click Save`));
  }
});

async function saveAiKey() {
  const key = aiKeyInput.value.trim();
  if (!key) { aiKeyInput.focus(); return; }
  const ai = await chrome.runtime.sendMessage({ type: 'SET_AI_CONFIG', provider: aiSelect.value, apiKey: key }).catch(() => null);
  aiKeyInput.value = '';
  if (ai?.ok) {
    renderAiUi(ai);
    setStatus(`BYOK ${ai.provider} API key saved locally ✓`);
  }
}

document.getElementById('btn-save-ai').onclick = saveAiKey;
aiKeyInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); saveAiKey(); } });
document.getElementById('btn-clear-ai').onclick = async () => {
  const ai = await chrome.runtime.sendMessage({ type: 'SET_AI_CONFIG', provider: 'studio', apiKey: '' }).catch(() => null);
  aiKeyInput.value = '';
  if (ai?.ok) {
    renderAiUi(ai);
    setStatus('Removed BYOK AI key — using Studio Built-In AI');
  }
};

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

document.getElementById('btn-walkthrough').onclick = () => sendToActiveTab({ type: 'START_WALKTHROUGH' });
document.getElementById('btn-pin').onclick = () => sendToActiveTab({ type: 'START_PIN' });
document.getElementById('btn-area').onclick = () => sendToActiveTab({ type: 'START_AREA' });
document.getElementById('btn-replay').onclick = () => sendToActiveTab({ type: 'START_REPLAY' });
document.getElementById('btn-video').onclick = () => sendToActiveTab({ type: 'START_VIDEO' });
document.getElementById('btn-freeze').onclick = () => sendToActiveTab({ type: 'TOGGLE_FREEZE' });
document.getElementById('btn-journey').onclick = () => sendToActiveTab({ type: 'START_JOURNEY' });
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
